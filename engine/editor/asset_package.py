"""Project asset dependency discovery and portable prefab packages.

The dependency collector is independent of the HTTP routes so asset-browser
refresh and other editor features can reuse it.
"""

import ast
import errno
import io
import json
import os
import re
import tempfile
import zipfile
from pathlib import Path


PACKAGE_VERSION = 1
MANIFEST_NAME = 'edge-package.json'
ASSET_EXTENSIONS = frozenset({
    '.prefab', '.model', '.mat', '.logic', '.js', '.py', '.action', '.actionsrc', '.anmtr',
    '.anim', '.animation', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp',
    '.tga', '.hdr', '.exr', '.ktx2', '.glb', '.gltf', '.fbx', '.obj', '.mtl',
    '.wav', '.mp3', '.ogg', '.flac', '.mp4', '.webm', '.gui', '.font', '.ttf',
    '.otf', '.db', '.dialogue', '.json', '.svg',
})
TEXT_EXTENSIONS = frozenset({
    '.prefab', '.model', '.mat', '.logic', '.js', '.py', '.action', '.actionsrc', '.anmtr',
    '.anim', '.animation', '.gltf', '.mtl', '.gui', '.db', '.dialogue', '.json',
})
INPUT_MAPPING_GROUPS = ('actions', 'axes', 'axis2')
PATH_LITERAL = re.compile(r'["\'`]([^"\'`\r\n]+)["\'`]')


def project_relative_path(project_root, asset_path):
    """Return a safe POSIX project path, accepting project-relative references."""
    root = Path(project_root).resolve()
    value = str(asset_path or '').strip().replace('\\', '/')
    if not value or '\x00' in value or '?' in value or '#' in value:
        return None
    value = value.removeprefix('file://')
    candidate = Path(value)
    if candidate.is_absolute() and (not value.startswith('/') or candidate.resolve().is_relative_to(root)):
        resolved = candidate.resolve()
    else:
        resolved = (root / value.lstrip('/')).resolve()
    try:
        relative = resolved.relative_to(root).as_posix()
    except ValueError:
        return None
    if not relative or relative == '.' or relative.startswith('../'):
        return None
    return relative


def delete_asset_hierarchy_files(project_root, selected_paths, required_folders, clean_python_asset):
    """Delete the chosen files, then prune empty folders below their asset category roots."""
    if not isinstance(selected_paths, list) or not selected_paths or not all(
        isinstance(path, str) and path for path in selected_paths
    ):
        raise ValueError('Choose at least one asset to delete.')

    deleted, failed = [], []
    affected_folders = set()
    for relative in dict.fromkeys(selected_paths):
        relative_path = Path(relative)
        if relative_path.anchor or '..' in relative_path.parts:
            failed.append(relative)
            continue
        asset = project_root / relative_path
        try:
            if not asset.is_relative_to(project_root) or asset.resolve() != asset or not asset.is_file():
                failed.append(relative)
                continue
            if asset.suffix.lower() == '.py':
                clean_python_asset(str(asset))
            asset.unlink()
        except (OSError, ValueError, RuntimeError):
            failed.append(relative)
            continue
        deleted.append(relative)
        parts = asset.relative_to(project_root).parts
        if parts[0].casefold() in required_folders:
            category = project_root / parts[0]
            affected_folders.update(parent for parent in asset.parents if category in parent.parents)

    removed_folders, failed_folders = [], []
    for folder in sorted(affected_folders, key=lambda path: (-len(path.parts), path.as_posix())):
        relative = folder.relative_to(project_root).as_posix()
        try:
            if folder.resolve() != folder:
                continue
            folder.rmdir()
        except FileNotFoundError:
            continue
        except OSError as error:
            if error.errno not in (errno.ENOTEMPTY, errno.EEXIST):
                failed_folders.append(relative)
        except RuntimeError:
            failed_folders.append(relative)
        else:
            removed_folders.append(relative)

    return {
        'deleted': deleted,
        'failed': failed,
        'removedFolders': removed_folders,
        'failedFolders': failed_folders,
    }


def _candidate_paths(value, source_path):
    value = str(value or '').strip().replace('\\', '/')
    if not value or value.startswith(('data:', 'http:', 'https:', 'blob:')):
        return []
    if Path(value.split('?', 1)[0]).suffix.lower() not in ASSET_EXTENSIONS:
        return []
    if value.startswith('./') or value.startswith('../'):
        return [str(Path(source_path).parent / value)]
    return [value]


def extract_asset_references(project_root, source_path):
    """Find path references in an asset, including nested JSON and script literals."""
    relative = project_relative_path(project_root, source_path)
    if relative is None or Path(relative).suffix.lower() not in TEXT_EXTENSIONS:
        return set()
    file_path = Path(project_root).resolve() / relative
    try:
        text = file_path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeError):
        return set()
    values = []
    try:
        def walk(value, key=''):
            if isinstance(value, str):
                if key.lower() not in {'name', 'filename', 'label', 'title'} and not key.startswith('_'):
                    values.append(value)
            elif isinstance(value, list):
                for item in value:
                    walk(item)
            elif isinstance(value, dict):
                for item_key, item in value.items():
                    walk(item, item_key)
        walk(json.loads(text))
    except (ValueError, RecursionError):
        values.extend(match.group(1) for match in PATH_LITERAL.finditer(text))
    references = set()
    for value in values:
        for candidate in _candidate_paths(value, relative):
            path = project_relative_path(project_root, candidate)
            if path and path != relative:
                references.add(path)
    if file_path.suffix.lower() == '.py':
        try:
            tree = ast.parse(text)
            modules = []
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    modules.extend(alias.name for alias in node.names)
                elif isinstance(node, ast.ImportFrom) and node.module:
                    modules.append(node.module)
            for module in modules:
                module_path = module.replace('.', '/') + '.py'
                for base in (Path(relative).parent, Path('scripts')):
                    candidate = project_relative_path(project_root, base / module_path)
                    if candidate and (Path(project_root) / candidate).is_file():
                        references.add(candidate)
        except (SyntaxError, ValueError):
            pass
    return references


def collect_asset_dependencies(project_root, root_asset):
    """Return a transitive dependency graph with existing and missing assets."""
    root = Path(project_root).resolve()
    root_path = project_relative_path(root, root_asset)
    if not root_path or not (root / root_path).is_file():
        raise ValueError('The selected asset is outside the project or does not exist.')
    pending = [root_path]
    seen = set()
    missing = set()
    edges = {}
    action_sources = None
    while pending:
        relative = pending.pop()
        if relative in seen:
            continue
        seen.add(relative)
        if not (root / relative).is_file():
            missing.add(relative)
            continue
        refs = extract_asset_references(root, relative)
        if Path(relative).suffix.lower() == '.action':
            source = Path(relative).with_suffix('.actionsrc').as_posix()
            if (root / source).is_file():
                refs.add(source)
            if action_sources is None:
                action_sources = {}
                actions_root = root / 'actions'
                if actions_root.is_dir():
                    for candidate in actions_root.rglob('*'):
                        if candidate.is_file() and candidate.suffix.lower() == '.actionsrc':
                            action_sources.setdefault(candidate.stem.casefold(), set()).add(
                                candidate.relative_to(root).as_posix())
            refs.update(action_sources.get(Path(relative).stem.casefold(), set()))
        edges[relative] = sorted(refs)
        pending.extend(refs - seen)
    return {
        'root': root_path,
        'assets': sorted(seen - missing),
        'missing': sorted(missing),
        'references': edges,
    }


def build_prefab_package(project_root, prefab_path, selected_paths):
    graph = collect_asset_dependencies(project_root, prefab_path)
    if not graph['root'].lower().endswith('.prefab'):
        raise ValueError('The package root must be a prefab.')
    allowed = set(graph['assets'])
    selected = set(selected_paths)
    if graph['root'] not in selected or not selected <= allowed:
        raise ValueError('Package selection contains missing assets or omits the prefab.')
    manifest = {'format': 'EDGEPrefabPackage', 'version': PACKAGE_VERSION,
                'root': graph['root'], 'assets': sorted(selected),
                'inputMappings': read_project_input_mappings(project_root)}
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(MANIFEST_NAME, json.dumps(manifest, indent=2))
        for relative in sorted(selected):
            source = Path(project_root).resolve() / relative
            if source.suffix.lower() in TEXT_EXTENSIONS:
                archive.writestr(f'assets/{relative}', _portable_asset_bytes(project_root, source))
            else:
                archive.write(source, f'assets/{relative}')
    return output.getvalue()


def read_project_input_mappings(project_root):
    """Read only the three Input Mapping groups from gameController.json."""
    path = Path(project_root).resolve() / 'gameController.json'
    if not path.is_file():
        return {group: [] for group in INPUT_MAPPING_GROUPS}
    data = json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(data, dict):
        raise ValueError('The source gameController.json is invalid.')
    return {group: data.get(group, []) if isinstance(data.get(group), list) else []
            for group in INPUT_MAPPING_GROUPS}


def merge_project_input_mappings(project_root, incoming):
    """Add mappings with new names while preserving all destination settings."""
    path = Path(project_root).resolve() / 'gameController.json'
    data = json.loads(path.read_text(encoding='utf-8-sig')) if path.is_file() else {}
    if not isinstance(data, dict):
        raise ValueError('The destination gameController.json is invalid.')
    existing_names = {
        str(mapping.get('name', '')).strip().casefold()
        for group in INPUT_MAPPING_GROUPS
        for mapping in (data.get(group) if isinstance(data.get(group), list) else [])
        if isinstance(mapping, dict) and str(mapping.get('name', '')).strip()
    }
    added = 0
    for group in INPUT_MAPPING_GROUPS:
        values = data.get(group)
        if not isinstance(values, list):
            values = []
            data[group] = values
        for mapping in incoming.get(group, []):
            name = str(mapping.get('name', '')).strip().casefold()
            if not name or name in existing_names:
                continue
            values.append(mapping)
            existing_names.add(name)
            added += 1
    if added:
        path.parent.mkdir(parents=True, exist_ok=True)
        temp_fd, temp_path = tempfile.mkstemp(prefix='.edge-input-', suffix='.tmp', dir=path.parent)
        try:
            with os.fdopen(temp_fd, 'w', encoding='utf-8') as output:
                json.dump(data, output, ensure_ascii=False, indent=2)
            os.replace(temp_path, path)
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)
    return added


def write_prefab_package(output_path, package_bytes, overwrite=False):
    """Write a package to the chosen location without leaving a partial file."""
    target = Path(output_path).resolve()
    if target.suffix.lower() != '.package':
        raise ValueError('Choose a .package file name.')
    if target.exists() and not overwrite:
        raise FileExistsError('A package already exists at this location.')
    target.parent.mkdir(parents=True, exist_ok=True)
    temp_fd, temp_path = tempfile.mkstemp(prefix='.edge-package-', suffix='.tmp', dir=target.parent)
    try:
        with os.fdopen(temp_fd, 'wb') as output:
            output.write(package_bytes)
        os.replace(temp_path, target)
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)
    return str(target)


def _portable_asset_bytes(project_root, source):
    """Replace absolute in-project references with portable project paths."""
    content = source.read_bytes()
    try:
        text = content.decode('utf-8-sig')
    except UnicodeError:
        return content

    def portable(value):
        if isinstance(value, str):
            path = Path(value.replace('\\', '/'))
            if path.is_absolute():
                relative = project_relative_path(project_root, value)
                if relative and path.suffix.lower() in ASSET_EXTENSIONS:
                    return '/' + relative
        elif isinstance(value, list):
            return [portable(item) for item in value]
        elif isinstance(value, dict):
            return {key: portable(item) for key, item in value.items()}
        return value

    try:
        original = json.loads(text)
        rewritten = portable(original)
        return json.dumps(rewritten, ensure_ascii=False).encode('utf-8') if rewritten != original else content
    except (ValueError, RecursionError):
        return content


def inspect_prefab_package(project_root, package_bytes):
    with zipfile.ZipFile(io.BytesIO(package_bytes)) as archive:
        manifest = json.loads(archive.read(MANIFEST_NAME))
        assets = manifest.get('assets')
        mappings = manifest.get('inputMappings', {})
        if (manifest.get('format') != 'EDGEPrefabPackage'
                or manifest.get('version') != PACKAGE_VERSION
                or not isinstance(assets, list) or not assets
                or manifest.get('root') not in assets
                or not str(manifest.get('root')).lower().endswith('.prefab')):
            raise ValueError('Invalid EDGE prefab package manifest.')
        if (not isinstance(mappings, dict)
                or any(not isinstance(mappings.get(group, []), list)
                       or any(not isinstance(item, dict) for item in mappings.get(group, []))
                       for group in INPUT_MAPPING_GROUPS)):
            raise ValueError('Package contains invalid Input Mappings.')
        if sum(item.file_size for item in archive.infolist()) > 1024 * 1024 * 1024:
            raise ValueError('Package exceeds the 1 GB import limit.')
        clean = []
        for name in assets:
            relative = project_relative_path(project_root, name)
            if relative != name or f'assets/{name}' not in archive.namelist():
                raise ValueError('Package contains an unsafe or missing asset path.')
            clean.append(name)
        if len(set(clean)) != len(clean):
            raise ValueError('Package contains duplicate asset paths.')
        if archive.testzip() is not None:
            raise ValueError('Package contains a damaged asset.')
    root = Path(project_root).resolve()
    return {'root': manifest['root'], 'assets': clean,
            'conflicts': [name for name in clean if (root / name).exists()],
            'inputMappingCount': sum(len(mappings.get(group, [])) for group in INPUT_MAPPING_GROUPS)}


def import_prefab_package(project_root, package_bytes, overwrite=False):
    info = inspect_prefab_package(project_root, package_bytes)
    if info['conflicts'] and not overwrite:
        raise FileExistsError('Package assets already exist in this project.')
    root = Path(project_root).resolve()
    with zipfile.ZipFile(io.BytesIO(package_bytes)) as archive:
        mappings = json.loads(archive.read(MANIFEST_NAME)).get('inputMappings', {})
        for relative in info['assets']:
            target = root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(f'assets/{relative}') as source, target.open('wb') as destination:
                while chunk := source.read(1024 * 1024):
                    destination.write(chunk)
    info['inputMappingsAdded'] = (merge_project_input_mappings(root, mappings)
                                  if info['inputMappingCount'] else 0)
    return info
