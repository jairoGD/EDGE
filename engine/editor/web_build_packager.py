import json
import mimetypes
import os
import struct
import tempfile
from pathlib import Path


EDGE_PACK_MAGIC = b'EDGEPK01'
EDGE_PACK_VERSION = 1
EDGE_PACK_HEADER_SIZE = len(EDGE_PACK_MAGIC) + 4
EDGE_PACK_CHUNK_SIZE = 1024 * 1024
EDGE_PACK_IGNORED_DIRECTORIES = {
    '.edge-editor',
    '.git',
    '.vscode',
    '__pycache__',
    'node_modules',
}
EDGE_PACK_XOR_TABLES = tuple(
    bytes(value ^ key_value for value in range(256))
    for key_value in range(256)
)


def _is_relative_to(path, parent):
    try:
        path.relative_to(parent)
        return True
    except ValueError:
        return False


def _is_generated_web_build_directory(directory):
    try:
        names = {entry.name.lower(): entry for entry in directory.iterdir()}
    except OSError:
        return False

    has_runtime = 'engine' in names and names['engine'].is_dir()
    has_index = 'index.html' in names and names['index.html'].is_file()
    has_config = 'build-config.json' in names and names['build-config.json'].is_file()
    has_project = (
        ('project' in names and names['project'].is_dir())
        or ('project.edgepack' in names and names['project.edgepack'].is_file())
    )
    return has_runtime and has_index and has_config and has_project


def _should_skip_file(path):
    lower_name = path.name.lower()
    return (
        lower_name.endswith('.py')
        or lower_name.endswith('.pyi')
        or lower_name == 'pyrightconfig.json'
    )


def _collect_project_files(source_root):
    files = []
    skipped_build_directories = 0

    for current_root, directory_names, file_names in os.walk(source_root, followlinks=False):
        current_directory = Path(current_root)
        kept_directories = []
        for directory_name in sorted(directory_names):
            directory = current_directory / directory_name
            if directory_name.lower() in EDGE_PACK_IGNORED_DIRECTORIES or directory.is_symlink():
                continue
            if _is_generated_web_build_directory(directory):
                skipped_build_directories += 1
                continue
            kept_directories.append(directory_name)
        directory_names[:] = kept_directories

        for file_name in sorted(file_names):
            file_path = current_directory / file_name
            if file_path.is_symlink() or _should_skip_file(file_path):
                continue
            relative_path = file_path.relative_to(source_root).as_posix()
            files.append((file_path, relative_path))

    files.sort(key=lambda entry: entry[1].lower())
    return files, skipped_build_directories


def _decode_xor_key(xor_key_hex):
    try:
        key = bytes.fromhex(str(xor_key_hex or '').strip())
    except ValueError as error:
        raise ValueError('xorKey must be a hexadecimal string.') from error
    if not key:
        raise ValueError('xorKey must contain at least one byte.')
    if len(key) > 256:
        raise ValueError('xorKey must not exceed 256 bytes.')
    return key


def _xor_chunk(data, key, key_offset=0):
    if not data:
        return b''
    key_length = len(key)
    encrypted = bytearray(len(data))
    for lane_index in range(key_length):
        key_value = key[(key_offset + lane_index) % key_length]
        encrypted[lane_index::key_length] = data[lane_index::key_length].translate(
            EDGE_PACK_XOR_TABLES[key_value]
        )
    return bytes(encrypted)


def build_edgepack(source_root, destination_path, xor_key_hex):
    source = Path(source_root).resolve()
    destination = Path(destination_path).resolve()
    if not source.is_dir():
        raise FileNotFoundError(f'Project directory not found: {source}')
    if _is_relative_to(destination, source):
        raise ValueError('EDGE pack destination must stay outside the project directory.')

    xor_key = _decode_xor_key(xor_key_hex)
    files, skipped_build_directories = _collect_project_files(source)
    entries = []
    data_offset = 0

    for file_path, relative_path in files:
        file_size = file_path.stat().st_size
        content_type = mimetypes.guess_type(relative_path)[0] or 'application/octet-stream'
        entries.append({
            'path': f'project/{relative_path}',
            'offset': data_offset,
            'size': file_size,
            'contentType': content_type,
        })
        data_offset += file_size

    manifest = {
        'format': 'EDGE Pack',
        'version': EDGE_PACK_VERSION,
        'protection': 'xor',
        'entries': entries,
    }
    manifest_bytes = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    destination.parent.mkdir(parents=True, exist_ok=True)

    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode='wb',
            prefix=destination.name + '.',
            suffix='.tmp',
            dir=str(destination.parent),
            delete=False,
        ) as output:
            temporary_path = Path(output.name)
            output.write(EDGE_PACK_MAGIC)
            output.write(struct.pack('<I', len(manifest_bytes)))
            output.write(manifest_bytes)

            for (file_path, relative_path), entry in zip(files, entries):
                key_offset = 0
                written_size = 0
                with file_path.open('rb') as source_file:
                    while True:
                        chunk = source_file.read(EDGE_PACK_CHUNK_SIZE)
                        if not chunk:
                            break
                        output.write(_xor_chunk(chunk, xor_key, key_offset))
                        written_size += len(chunk)
                        key_offset = (key_offset + len(chunk)) % len(xor_key)
                if written_size != entry['size']:
                    raise RuntimeError(f'Project file changed while packaging: {relative_path}')

        os.replace(temporary_path, destination)
        temporary_path = None
    finally:
        if temporary_path and temporary_path.exists():
            temporary_path.unlink()

    return {
        'status': 'success',
        'path': str(destination),
        'formatVersion': EDGE_PACK_VERSION,
        'protection': 'xor',
        'fileCount': len(entries),
        'sourceBytes': data_offset,
        'packageBytes': destination.stat().st_size,
        'manifestBytes': len(manifest_bytes),
        'skippedBuildDirs': skipped_build_directories,
    }
