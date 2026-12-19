import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path, PurePosixPath

from .python_source_dependencies import hash_complete_python_source_tree, hash_python_dependency_tree


MANIFEST_RELATIVE_PATH = Path('.edge') / 'python-assets.json'
OUTPUT_RELATIVE_DIR = Path('.edge') / 'python'
MANIFEST_VERSION = 1
PYTHON_BUNDLE_FORMAT_VERSION = 7
EDGE_RUNTIME_RESERVED_GLOBALS = {'input'}
LEGACY_OWNER_PROXY_MARKERS = (
    '__edgeScriptObject',
    'Object.defineProperty(__edgeScriptObject'
)
SUPPORTED_TRANSCRYPT_PYTHON_MAX = (3, 12)
ENGINE_ROOT = Path(__file__).resolve().parents[2]
TYPE_STUB_SOURCE = ENGINE_ROOT / 'Documentation' / 'types' / 'edge.pyi'
JAVASCRIPT_TYPE_STUB_SOURCE = ENGINE_ROOT / 'Documentation' / 'types' / 'edge.d.ts'
GLOBAL_BUILTINS_DECLARATIONS_SOURCE = ENGINE_ROOT / 'Documentation' / 'types' / 'edge_builtins.pyi'
EDGE_BUILTINS_BEGIN = '# --- EDGE GLOBAL SCRIPT UTILITIES BEGIN ---'
EDGE_BUILTINS_END = '# --- EDGE GLOBAL SCRIPT UTILITIES END ---'


def normalize_path(path):
    return str(Path(path).resolve()).replace('\\', '/')


def find_project_root(path):
    current = Path(path).resolve()
    if current.is_file() or current.suffix:
        current = current.parent
    for candidate in (current, *current.parents):
        if (candidate / 'projectData.vv').is_file():
            return candidate
    return None


def project_relative_path(project_root, path):
    return Path(path).resolve().relative_to(Path(project_root).resolve()).as_posix()


def empty_manifest():
    return {'version': MANIFEST_VERSION, 'assets': {}}


def load_manifest(project_root):
    manifest_path = Path(project_root) / MANIFEST_RELATIVE_PATH
    if not manifest_path.is_file():
        return empty_manifest()
    try:
        data = json.loads(manifest_path.read_text(encoding='utf-8'))
    except Exception:
        return empty_manifest()
    if not isinstance(data, dict):
        return empty_manifest()
    assets = data.get('assets')
    if not isinstance(assets, dict):
        assets = {}
    return {'version': MANIFEST_VERSION, 'assets': assets}


def save_manifest(project_root, manifest):
    manifest_path = Path(project_root) / MANIFEST_RELATIVE_PATH
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding='utf-8')
    return manifest_path


def _load_json_object(path):
    if not path.is_file():
        return {}
    try:
        value = json.loads(path.read_text(encoding='utf-8'))
    except Exception:
        return None
    return value if isinstance(value, dict) else None


def _write_json_object(path, value):
    serialized = json.dumps(value, indent=2, ensure_ascii=False) + '\n'
    if path.is_file() and path.read_text(encoding='utf-8') == serialized:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(serialized, encoding='utf-8')
    return True


def _append_unique_path(values, path):
    result = list(values) if isinstance(values, list) else []
    if path not in result:
        result.append(path)
    return result


def _pylance_version_from_path(path):
    match = re.search(r'ms-python\.vscode-pylance-([0-9]+(?:\.[0-9]+)*)', str(path), re.IGNORECASE)
    if not match:
        return ()
    return tuple(int(part) for part in match.group(1).split('.'))


def _find_pylance_builtins_stub():
    explicit_path = str(os.environ.get('EDGE_PYLANCE_BUILTINS', '')).strip()
    if explicit_path:
        candidate = Path(explicit_path).expanduser()
        if candidate.is_file():
            return candidate.resolve()

    bundled_stub = (ENGINE_ROOT / 'engine' / 'vendor' / 'pyright' / 'dist'
                    / 'typeshed-fallback' / 'stdlib' / 'builtins.pyi')
    if bundled_stub.is_file():
        return bundled_stub

    extension_roots = []
    explicit_extensions_root = str(os.environ.get('VSCODE_EXTENSIONS', '')).strip()
    if explicit_extensions_root:
        extension_roots.append(Path(explicit_extensions_root).expanduser())
    home = Path.home()
    extension_roots.extend([
        home / '.vscode' / 'extensions',
        home / '.vscode-insiders' / 'extensions',
        home / '.cursor' / 'extensions',
        home / '.windsurf' / 'extensions'
    ])

    candidates = []
    for extension_root in extension_roots:
        if not extension_root.is_dir():
            continue
        candidates.extend(extension_root.glob(
            'ms-python.vscode-pylance-*/dist/typeshed-fallback/stdlib/builtins.pyi'
        ))

    site_packages_candidates = [
        Path(sys.prefix) / 'Lib' / 'site-packages' / 'pyright' / 'dist' / 'typeshed-fallback' / 'stdlib' / 'builtins.pyi',
        Path(sys.prefix) / 'lib' / 'python' / 'site-packages' / 'pyright' / 'dist' / 'typeshed-fallback' / 'stdlib' / 'builtins.pyi'
    ]
    candidates.extend(path for path in site_packages_candidates if path.is_file())
    candidates = [path.resolve() for path in candidates if path.is_file()]
    if not candidates:
        return None
    candidates.sort(
        key=lambda path: (_pylance_version_from_path(path), path.stat().st_mtime_ns),
        reverse=True
    )
    return candidates[0]


def _strip_edge_builtins_block(source_text):
    pattern = re.compile(
        rf'\n?{re.escape(EDGE_BUILTINS_BEGIN)}[\s\S]*?{re.escape(EDGE_BUILTINS_END)}\n?',
        re.MULTILINE
    )
    return pattern.sub('\n', str(source_text or '')).rstrip()


def _ensure_python_global_builtins_stub(root):
    target = root / 'types' / 'builtins.pyi'
    declarations = GLOBAL_BUILTINS_DECLARATIONS_SOURCE.read_text(encoding='utf-8').strip() \
        if GLOBAL_BUILTINS_DECLARATIONS_SOURCE.is_file() else ''
    if not declarations:
        return None

    source = _find_pylance_builtins_stub()
    if source:
        base_text = source.read_text(encoding='utf-8')
    elif target.is_file() and EDGE_BUILTINS_BEGIN in target.read_text(encoding='utf-8'):
        base_text = target.read_text(encoding='utf-8')
    elif target.is_file():
        base_text = target.read_text(encoding='utf-8')
    else:
        return None

    base_text = _strip_edge_builtins_block(base_text)
    combined = (
        f'{base_text}\n\n'
        f'{EDGE_BUILTINS_BEGIN}\n'
        f'{declarations}\n'
        f'{EDGE_BUILTINS_END}\n'
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.is_file() or target.read_text(encoding='utf-8') != combined:
        target.write_text(combined, encoding='utf-8')
    return target


def ensure_python_editor_support(project_root):
    root = Path(project_root).resolve()
    stub_target = root / 'types' / 'edge.pyi'
    legacy_stub_target = root / 'types' / 'edge_api.pyi'
    javascript_stub_target = root / 'types' / 'edge.d.ts'
    legacy_javascript_stub_target = root / 'types' / 'edge-api.d.ts'
    global_builtins_stub_target = _ensure_python_global_builtins_stub(root)
    if TYPE_STUB_SOURCE.is_file():
        stub_target.parent.mkdir(parents=True, exist_ok=True)
        source_bytes = TYPE_STUB_SOURCE.read_bytes()
        if not stub_target.is_file() or stub_target.read_bytes() != source_bytes:
            stub_target.write_bytes(source_bytes)
        legacy_stub_target.unlink(missing_ok=True)
    if JAVASCRIPT_TYPE_STUB_SOURCE.is_file():
        javascript_stub_target.parent.mkdir(parents=True, exist_ok=True)
        source_bytes = JAVASCRIPT_TYPE_STUB_SOURCE.read_bytes()
        if not javascript_stub_target.is_file() or javascript_stub_target.read_bytes() != source_bytes:
            javascript_stub_target.write_bytes(source_bytes)
        legacy_javascript_stub_target.unlink(missing_ok=True)

    settings_path = root / '.vscode' / 'settings.json'
    settings = _load_json_object(settings_path)
    if settings is not None:
        workspace_types = '${workspaceFolder}/types'
        settings['python.analysis.extraPaths'] = _append_unique_path(
            settings.get('python.analysis.extraPaths'),
            workspace_types
        )
        settings.setdefault('python.analysis.stubPath', workspace_types)
        settings['python.analysis.typeCheckingMode'] = 'off'
        diagnostic_overrides = settings.get('python.analysis.diagnosticSeverityOverrides')
        if not isinstance(diagnostic_overrides, dict):
            diagnostic_overrides = {}
        diagnostic_overrides.setdefault('reportMissingModuleSource', 'none')
        settings['python.analysis.diagnosticSeverityOverrides'] = diagnostic_overrides
        _write_json_object(settings_path, settings)

    pyright_path = root / 'pyrightconfig.json'
    pyright = _load_json_object(pyright_path)
    if pyright is not None:
        pyright.setdefault('include', ['scripts'])
        pyright['extraPaths'] = _append_unique_path(pyright.get('extraPaths'), 'types')
        pyright.setdefault('stubPath', 'types')
        pyright.setdefault('pythonVersion', '3.12')
        pyright['typeCheckingMode'] = 'off'
        pyright.setdefault('reportMissingModuleSource', 'none')
        _write_json_object(pyright_path, pyright)

    return {
        'stubPath': normalize_path(stub_target),
        'globalBuiltinsStubPath': normalize_path(global_builtins_stub_target) if global_builtins_stub_target else '',
        'javascriptStubPath': normalize_path(javascript_stub_target),
        'settingsPath': normalize_path(settings_path),
        'pyrightConfigPath': normalize_path(pyright_path)
    }


def strip_edge_type_imports(source_text):
    pattern = re.compile(
        r'^[ \t]*(?:from[ \t]+edge[ \t]+import[ \t]+(?:\([^)]*\)|[^\r\n]+)'
        r'|import[ \t]+edge(?:[ \t]*\#[^\r\n]*)?)[ \t]*(?:\r?\n|$)',
        re.MULTILINE
    )
    return pattern.sub('', str(source_text or ''))


def stage_transcrypt_source_tree(source, temp_dir, pragmas=''):
    """Stage local script modules after removing runtime-only ``edge`` imports.

    Transcrypt resolves imports from disk itself. Previously only the entry script
    was sanitized, so ``import language`` failed as soon as language.py contained
    ``from edge import gui``. Staging the complete local script tree keeps normal
    Python module imports working while runtime globals remain factory parameters.
    """
    source = Path(source).resolve()
    project_root = find_project_root(source)
    scripts_root = (project_root / 'scripts') if project_root else source.parent
    try:
        source_relative = source.relative_to(scripts_root)
    except ValueError:
        scripts_root = source.parent
        source_relative = Path(source.name)

    staged_root = Path(temp_dir) / 'project-scripts'
    for candidate in scripts_root.rglob('*'):
        if not candidate.is_file() or candidate.suffix.lower() not in {'.py', '.js'}:
            continue
        relative = candidate.relative_to(scripts_root)
        if any(part.startswith('.') or part == '__pycache__' for part in relative.parts[:-1]):
            continue
        staged_path = staged_root / relative
        staged_path.parent.mkdir(parents=True, exist_ok=True)
        if candidate.suffix.lower() == '.py':
            prepared = strip_edge_type_imports(candidate.read_text(encoding='utf-8'))
            if candidate == source:
                prepared = pragmas + prepared
            staged_path.write_text(prepared, encoding='utf-8')
        else:
            shutil.copy2(candidate, staged_path)

    staged_source = staged_root / source_relative
    if not staged_source.is_file():
        staged_source.parent.mkdir(parents=True, exist_ok=True)
        staged_source.write_text(
            pragmas + strip_edge_type_imports(source.read_text(encoding='utf-8')),
            encoding='utf-8'
        )
    return staged_source, staged_root


def hash_transcrypt_source_tree(source):
    """Hash only the local modules used by this Transcrypt entry script."""
    source = Path(source).resolve()
    project_root = find_project_root(source)
    scripts_root = (project_root / 'scripts') if project_root else source.parent
    return hash_python_dependency_tree(source, scripts_root)


def _python_version(command):
    try:
        result = subprocess.run(
            [*command, '-c', 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")'],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=8,
            shell=False
        )
        if result.returncode != 0:
            return None
        major, minor = result.stdout.strip().split('.', 1)
        return int(major), int(minor)
    except Exception:
        return None


def _has_transcrypt(command):
    version = _python_version(command)
    if not version or version > SUPPORTED_TRANSCRYPT_PYTHON_MAX:
        return False
    try:
        result = subprocess.run(
            [*command, '-c', 'import transcrypt'],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=8,
            shell=False
        )
        return result.returncode == 0
    except Exception:
        return False


def find_transcrypt_command():
    configured_python = os.environ.get('EDGE_TRANSCRYPT_PYTHON', '').strip()
    candidates = []
    if configured_python:
        candidates.append([configured_python])
    candidates.append([sys.executable])

    seen = set()
    for command in candidates:
        key = tuple(command)
        if key in seen:
            continue
        seen.add(key)
        if _has_transcrypt(command):
            return {
                'command': [*command, '-m', 'transcrypt'],
                'label': f'EDGE Transcrypt via {command[0]}',
                'managed': True
            }
    return None


def compiler_availability():
    command = find_transcrypt_command()
    if command:
        return {'available': True, 'compiler': command['label'], 'error': ''}
    return {
        'available': False,
        'compiler': 'Transcrypt',
        'error': 'The bundled EDGE Python/Transcrypt runtime is unavailable or damaged. Reinstall EDGE or run "npm run prepare:python" from the engine source tree.'
    }


def _resolve_import_path(module_name, specifier, available_modules):
    normalized_specifier = str(specifier or '').replace('\\', '/')
    if normalized_specifier.startswith('.'):
        resolved = str(PurePosixPath(module_name).parent.joinpath(normalized_specifier))
        resolved = str(PurePosixPath(os.path.normpath(resolved).replace('\\', '/')))
    else:
        resolved = normalized_specifier
    if not resolved.endswith('.js'):
        resolved += '.js'
    if resolved in available_modules:
        return resolved
    basename = PurePosixPath(resolved).name
    matches = [name for name in available_modules if PurePosixPath(name).name == basename]
    return matches[0] if len(matches) == 1 else resolved


def _parse_named_imports(raw_names):
    bindings = []
    for raw_name in str(raw_names or '').split(','):
        token = raw_name.strip()
        if not token:
            continue
        parts = re.split(r'\s+as\s+', token, maxsplit=1)
        imported = parts[0].strip()
        local = parts[1].strip() if len(parts) > 1 else imported
        bindings.append((imported, local))
    return bindings


def _transform_module(module_name, source, available_modules):
    import_lines = []
    dependencies = []

    named_import_pattern = re.compile(
        r'^\s*import\s*\{([^}]*)\}\s*from\s*[\'\"]([^\'\"]+)[\'\"]\s*;?\s*$',
        re.MULTILINE
    )
    namespace_import_pattern = re.compile(
        r'^\s*import\s*\*\s*as\s*([A-Za-z_$][\w$]*)\s*from\s*[\'\"]([^\'\"]+)[\'\"]\s*;?\s*$',
        re.MULTILINE
    )

    def replace_named_import(match):
        dependency = _resolve_import_path(module_name, match.group(2), available_modules)
        dependencies.append(dependency)
        bindings = [
            (imported, local)
            for imported, local in _parse_named_imports(match.group(1))
            if local not in EDGE_RUNTIME_RESERVED_GLOBALS
        ]
        destructured = ', '.join(
            imported if imported == local else f'{imported}: {local}'
            for imported, local in bindings
        )
        import_lines.append(f'const {{{destructured}}} = __edgePythonModules[{json.dumps(dependency)}];')
        return ''

    def replace_namespace_import(match):
        dependency = _resolve_import_path(module_name, match.group(2), available_modules)
        dependencies.append(dependency)
        import_lines.append(f'const {match.group(1)} = __edgePythonModules[{json.dumps(dependency)}];')
        return ''

    transformed = named_import_pattern.sub(replace_named_import, source)
    transformed = namespace_import_pattern.sub(replace_namespace_import, transformed)

    exports = {}

    def replace_declaration(match):
        declaration = match.group(1)
        name = match.group(2)
        exports[name] = name
        return f'{declaration} {name}'

    transformed = re.sub(
        r'\bexport\s+(var|let|const|function|class)\s+([A-Za-z_$][\w$]*)',
        replace_declaration,
        transformed
    )

    def replace_export_list(match):
        for raw_name in match.group(1).split(','):
            token = raw_name.strip()
            if not token:
                continue
            parts = re.split(r'\s+as\s+', token, maxsplit=1)
            local = parts[0].strip()
            exported = parts[1].strip() if len(parts) > 1 else local
            exports[exported] = local
        return ''

    transformed = re.sub(r'\bexport\s*\{([^}]*)\}\s*;?', replace_export_list, transformed)
    transformed = re.sub(r'\n?\s*//# sourceMappingURL=.*$', '', transformed, flags=re.MULTILINE)
    return {
        'code': transformed.strip(),
        'imports': import_lines,
        'dependencies': dependencies,
        'exports': exports
    }


def repair_transcrypt_runtime_iterators(source):
    """Repair invalid dict iterators emitted by the bundled Transcrypt runtime.

    Transcrypt 3.9.2 installs ``dict.__iter__`` and ``dict[Symbol.iterator]``
    callbacks that construct an iterator without returning it. Native
    ``for ... of`` loops then receive ``undefined`` and throw
    ``Result of the Symbol.iterator method is not an object``. Keep this fix in
    the compiler pipeline so every generated Python bundle gets valid Python
    dictionary iteration, including dictionaries created from engine API data.
    """
    replacements = (
        (
            "function () {new __PyIterator__ (this.py_keys ());}",
            "function () {return new __PyIterator__ (this.py_keys ());}",
        ),
        (
            "function () {new __JsIterator__ (this.py_keys ());}",
            "function () {return new __JsIterator__ (this.py_keys ());}",
        ),
        (
            "this.index < this.iterable.py_keys.length",
            "this.index < this.iterable.length",
        ),
        (
            "{value: this.index++, done: false}",
            "{value: this.iterable [this.index++], done: false}",
        ),
    )
    repaired = source
    for broken, fixed in replacements:
        repaired = repaired.replace(broken, fixed)
    return repaired


def bundle_transcrypt_output(output_dir, main_module_name):
    output_path = Path(output_dir)
    module_files = {
        path.relative_to(output_path).as_posix(): path
        for path in output_path.rglob('*.js')
    }
    if main_module_name not in module_files:
        raise RuntimeError(f'Transcrypt did not generate {main_module_name}.')

    transformed_modules = {}
    for module_name, module_path in module_files.items():
        source = module_path.read_text(encoding='utf-8')
        source = repair_transcrypt_runtime_iterators(source)
        transformed_modules[module_name] = _transform_module(module_name, source, set(module_files))

    ordered = []
    visiting = set()
    visited = set()

    def visit(module_name):
        if module_name in visited:
            return
        if module_name in visiting:
            raise RuntimeError(f'Circular Transcrypt module dependency involving {module_name}.')
        if module_name not in transformed_modules:
            raise RuntimeError(f'Generated module dependency not found: {module_name}.')
        visiting.add(module_name)
        for dependency in transformed_modules[module_name]['dependencies']:
            visit(dependency)
        visiting.remove(module_name)
        visited.add(module_name)
        ordered.append(module_name)

    visit(main_module_name)

    lines = [
        '"use strict";',
        'const __edgePythonModules = Object.create(null);'
    ]
    for module_name in ordered:
        module = transformed_modules[module_name]
        lines.append(f'__edgePythonModules[{json.dumps(module_name)}] = (() => {{')
        lines.extend(f'    {line}' for line in module['imports'])
        lines.append(module['code'])
        export_pairs = ', '.join(
            f'{json.dumps(exported)}: {local}'
            for exported, local in module['exports'].items()
        )
        lines.append(f'    return {{{export_pairs}}};')
        lines.append('})();')

    lines.append(f'return __edgePythonModules[{json.dumps(main_module_name)}];')
    return '\n'.join(lines) + '\n'


def _find_asset_entry(manifest, source_path='', asset_id=''):
    assets = manifest.get('assets', {})
    if asset_id and asset_id in assets:
        return assets[asset_id]
    normalized_source = str(source_path or '').replace('\\', '/').lstrip('/')
    for entry in assets.values():
        if str(entry.get('sourcePath', '')).replace('\\', '/').lstrip('/').lower() == normalized_source.lower():
            return entry
    return None


def _status_payload(entry, project_root, availability=None):
    availability = availability or compiler_availability()
    if not entry:
        return {
            'id': '',
            'sourcePath': '',
            'outputPath': '',
            'status': 'not-compiled',
            'error': '',
            'compiledAt': '',
            'compiler': availability.get('compiler', 'Transcrypt'),
            'compilerAvailable': availability.get('available', False)
        }
    payload = dict(entry)
    payload['compilerAvailable'] = availability.get('available', False)
    payload['projectRoot'] = normalize_path(project_root)
    return payload


def _is_current_bundle_file(output_path):
    if not output_path.is_file():
        return False
    try:
        bundle_source = output_path.read_text(encoding='utf-8')
    except OSError:
        return False
    return not any(marker in bundle_source for marker in LEGACY_OWNER_PROXY_MARKERS)


def get_asset_status(source_path=None, asset_id=''):
    root_hint = source_path or os.getcwd()
    project_root = find_project_root(root_hint)
    if not project_root:
        return {
            'id': asset_id or '',
            'status': 'error',
            'error': 'Python asset is not inside an EDGE project.',
            'compiler': 'Transcrypt',
            'compilerAvailable': False
        }
    ensure_python_editor_support(project_root)
    manifest = load_manifest(project_root)
    relative_source = ''
    if source_path:
        try:
            relative_source = project_relative_path(project_root, source_path)
        except Exception:
            relative_source = str(source_path).replace('\\', '/').lstrip('/')
    entry = _find_asset_entry(manifest, relative_source, asset_id)
    return _status_payload(entry, project_root)


def compile_python_asset(source_path, force=True, on_compile_start=None, ensure_support=True):
    source = Path(source_path).resolve()
    project_root = find_project_root(source)
    if not project_root:
        raise RuntimeError('Python asset is not inside an EDGE project.')
    if source.suffix.lower() != '.py':
        raise RuntimeError('Only .py project assets can be compiled.')
    if not source.is_file():
        raise FileNotFoundError(f'Python asset not found: {source}')

    if ensure_support:
        ensure_python_editor_support(project_root)

    manifest = load_manifest(project_root)
    source_relative = project_relative_path(project_root, source)
    entry = _find_asset_entry(manifest, source_relative)
    if not entry:
        asset_id = str(uuid.uuid4())
        entry = {
            'id': asset_id,
            'sourcePath': source_relative,
            'outputPath': (OUTPUT_RELATIVE_DIR / f'{asset_id}.js').as_posix(),
            'status': 'pending',
            'error': '',
            'compiledAt': '',
            'compiler': 'Transcrypt',
            'sourceHash': '',
            'sourceHashKind': 'dependencies-v1',
            'bundleVersion': PYTHON_BUNDLE_FORMAT_VERSION
        }
        manifest['assets'][asset_id] = entry

    # A Transcrypt entry bundle contains its imported local modules. Hash the
    # entry and those dependencies so unrelated scripts stay cached.
    source_hash = hash_transcrypt_source_tree(source)
    output_path = project_root / entry['outputPath']
    if not force and entry.get('status') == 'compiled' and entry.get('bundleVersion') == PYTHON_BUNDLE_FORMAT_VERSION:
        matches_current_hash = entry.get('sourceHash') == source_hash
        matches_previous_hash = (
            not matches_current_hash
            and entry.get('sourceHashKind') != 'dependencies-v1'
            and entry.get('sourceHash') == hash_complete_python_source_tree(project_root / 'scripts')
        )
        if (matches_current_hash or matches_previous_hash) and _is_current_bundle_file(output_path):
            if entry.get('sourceHashKind') != 'dependencies-v1':
                entry['sourceHash'] = source_hash
                entry['sourceHashKind'] = 'dependencies-v1'
                save_manifest(project_root, manifest)
            payload = _status_payload(entry, project_root, {
                'available': True,
                'compiler': entry.get('compiler', 'Transcrypt')
            })
            payload['cached'] = True
            return payload

    if on_compile_start:
        on_compile_start()
    availability = compiler_availability()
    entry['sourcePath'] = source_relative
    entry['sourceHashKind'] = 'dependencies-v1'
    entry['bundleVersion'] = PYTHON_BUNDLE_FORMAT_VERSION
    entry['status'] = 'compiling'
    entry['error'] = ''
    entry['compiler'] = availability.get('compiler', 'Transcrypt')
    save_manifest(project_root, manifest)

    command_info = find_transcrypt_command()
    if not command_info:
        entry['status'] = 'error'
        entry['error'] = availability['error']
        save_manifest(project_root, manifest)
        return {**_status_payload(entry, project_root, availability), 'cached': False}

    try:
        with tempfile.TemporaryDirectory(prefix='edge-transcrypt-') as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            pragmas = "__pragma__('noalias', 'name')\n__pragma__('noalias', 'update')\n"
            temp_source, staged_source_root = stage_transcrypt_source_tree(source, temp_dir, pragmas)
            generated_dir = temp_dir / 'generated'
            generated_dir.mkdir(parents=True, exist_ok=True)
            command = [
                *command_info['command'],
                '-b',
                '-n',
                '-e',
                '6',
                '-p',
                '.none',
                '-xp',
                str(staged_source_root),
                '-od',
                str(generated_dir),
                str(temp_source)
            ]
            result = subprocess.run(
                command,
                cwd=str(temp_dir),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding='utf-8',
                errors='replace',
                timeout=180,
                shell=False
            )
            if result.returncode != 0:
                raise RuntimeError((result.stdout or 'Transcrypt compilation failed.').strip())
            bundle = bundle_transcrypt_output(generated_dir, source.stem + '.js')

        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(bundle, encoding='utf-8')
        entry['status'] = 'compiled'
        entry['error'] = ''
        entry['compiledAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        entry['compiler'] = command_info['label']
        entry['sourceHash'] = source_hash
    except Exception as error:
        entry['status'] = 'error'
        entry['error'] = str(error)
        entry['compiledAt'] = ''
        entry['sourceHash'] = source_hash

    save_manifest(project_root, manifest)
    return {**_status_payload(entry, project_root, availability), 'cached': False}


def compile_project_python_assets(project_root, on_progress=None):
    root = Path(project_root).resolve()
    ensure_python_editor_support(root)
    scripts_root = root / 'scripts'
    results = []
    sources = []
    if scripts_root.is_dir():
        for source in sorted(scripts_root.rglob('*.py')):
            if any(part.startswith('.') for part in source.relative_to(scripts_root).parts[:-1]):
                continue
            sources.append(source)
    total = len(sources)
    cached = 0
    compiled = 0
    if on_progress:
        on_progress({'completed': 0, 'total': total, 'current': '', 'phase': 'checking'})
    for source in sources:
        current = source.relative_to(root).as_posix()
        if on_progress:
            on_progress({'completed': len(results), 'total': total, 'current': current, 'phase': 'checking'})
        result = compile_python_asset(
            source,
            force=False,
            ensure_support=False,
            on_compile_start=(lambda current=current: on_progress({
                'completed': len(results), 'total': total, 'current': current, 'phase': 'compiling'
            })) if on_progress else None
        )
        results.append(result)
        if result.get('cached'):
            cached += 1
        elif result.get('status') == 'compiled':
            compiled += 1
        if on_progress:
            on_progress({
                'completed': len(results), 'total': total, 'current': current,
                'phase': 'cached' if result.get('cached') else result.get('status', 'error')
            })
    errors = [entry for entry in results if entry.get('status') != 'compiled']
    return {
        'status': 'error' if errors else 'compiled',
        'compiled': compiled,
        'cached': cached,
        'failed': len(errors),
        'assets': results,
        'errors': errors
    }


def rename_python_asset(old_path, new_path):
    old_source = Path(old_path).resolve()
    project_root = find_project_root(old_source)
    if not project_root:
        return None
    manifest = load_manifest(project_root)
    try:
        old_relative = project_relative_path(project_root, old_source)
        new_relative = project_relative_path(project_root, new_path)
    except Exception:
        return None
    entry = _find_asset_entry(manifest, old_relative)
    if not entry:
        return None
    entry['sourcePath'] = new_relative
    save_manifest(project_root, manifest)
    return _status_payload(entry, project_root)


def delete_python_asset(source_path):
    source = Path(source_path).resolve()
    project_root = find_project_root(source)
    if not project_root:
        return False
    manifest = load_manifest(project_root)
    try:
        relative = project_relative_path(project_root, source)
    except Exception:
        return False
    entry = _find_asset_entry(manifest, relative)
    if not entry:
        return False
    output_path = project_root / str(entry.get('outputPath', ''))
    try:
        output_path.unlink(missing_ok=True)
    except Exception:
        pass
    manifest['assets'].pop(entry['id'], None)
    save_manifest(project_root, manifest)
    return True
