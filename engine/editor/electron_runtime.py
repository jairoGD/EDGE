import hashlib
import json
import os
import platform
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ELECTRON_RELEASE_BASE_URL = 'https://github.com/electron/electron/releases/download'


def read_json_object(path):
    try:
        value = json.loads(Path(path).read_text(encoding='utf-8'))
        return value if isinstance(value, dict) else {}
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return {}


def normalize_electron_version(value):
    version = str(value or '').strip()
    if version.lower().startswith('v'):
        version = version[1:]
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?', version):
        return ''
    return version


def get_locked_electron_version(repository_root):
    lock = read_json_object(repository_root / 'package-lock.json')
    try:
        return normalize_electron_version(lock['packages']['node_modules/electron']['version'])
    except (KeyError, TypeError):
        return ''


def get_required_electron_architecture():
    architecture = str(os.environ.get('EDGE_ELECTRON_ARCH') or platform.machine() or '').strip().lower()
    aliases = {
        'amd64': 'x64',
        'x86_64': 'x64',
        'x64': 'x64',
        'aarch64': 'arm64',
        'arm64': 'arm64',
        'x86': 'ia32',
        'i386': 'ia32',
        'i686': 'ia32',
        'ia32': 'ia32',
    }
    resolved = aliases.get(architecture)
    if not resolved:
        raise RuntimeError(f'Unsupported Windows Electron architecture: {architecture or "unknown"}.')
    return resolved


def _download_file(url, destination):
    request = urllib.request.Request(url, headers={'User-Agent': 'EDGE-Engine/Electron-runtime'})
    try:
        with urllib.request.urlopen(request, timeout=60) as response, Path(destination).open('wb') as output:
            shutil.copyfileobj(response, output, length=1024 * 1024)
    except (OSError, urllib.error.URLError) as error:
        raise RuntimeError(f'Failed to download {url}: {error}') from error


def _electron_archive_checksum(checksums_path, archive_name):
    try:
        lines = Path(checksums_path).read_text(encoding='utf-8').splitlines()
    except (OSError, UnicodeDecodeError) as error:
        raise RuntimeError(f'Could not read Electron checksums: {error}') from error

    for line in lines:
        parts = line.strip().split()
        if len(parts) >= 2 and parts[-1].lstrip('*') == archive_name:
            checksum = parts[0].lower()
            if re.fullmatch(r'[0-9a-f]{64}', checksum):
                return checksum
    raise RuntimeError(f'Electron checksum was not published for {archive_name}.')


def _sha256_file(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def is_windows_electron_runtime_ready(directory):
    return (directory / 'electron.exe').is_file() and (directory / 'resources').is_dir()


def _extract_electron_archive(archive_path, destination):
    destination = Path(destination).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    try:
        with zipfile.ZipFile(archive_path) as archive:
            for member in archive.infolist():
                member_path = (destination / member.filename).resolve()
                try:
                    member_path.relative_to(destination)
                except ValueError as error:
                    raise RuntimeError(f'Unsafe path in Electron archive: {member.filename}') from error
            damaged_member = archive.testzip()
            if damaged_member:
                raise RuntimeError(f'Electron archive is damaged at {damaged_member}.')
            archive.extractall(destination)
    except (OSError, zipfile.BadZipFile) as error:
        raise RuntimeError(f'Could not extract Electron runtime: {error}') from error

    if not is_windows_electron_runtime_ready(destination):
        raise RuntimeError('Downloaded Electron archive does not contain a complete Windows runtime.')


def download_electron_windows_runtime(version, architecture, destination):
    archive_name = f'electron-v{version}-win32-{architecture}.zip'
    release_url = f'{ELECTRON_RELEASE_BASE_URL}/v{version}'
    archive_url = f'{release_url}/{archive_name}'
    checksums_url = f'{release_url}/SHASUMS256.txt'

    with tempfile.TemporaryDirectory(prefix='edge-electron-download-') as temporary_directory:
        temporary_root = Path(temporary_directory)
        archive_path = temporary_root / archive_name
        checksums_path = temporary_root / 'SHASUMS256.txt'
        _download_file(checksums_url, checksums_path)
        _download_file(archive_url, archive_path)

        expected_checksum = _electron_archive_checksum(checksums_path, archive_name)
        actual_checksum = _sha256_file(archive_path)
        if actual_checksum != expected_checksum:
            raise RuntimeError(
                f'Electron download checksum mismatch for {archive_name}: '
                f'expected {expected_checksum}, got {actual_checksum}.'
            )

        _extract_electron_archive(archive_path, destination)

    return {
        'source': archive_url,
        'electronVersion': version,
        'architecture': architecture,
        'sha256': expected_checksum,
    }


def prepare_electron_runtime(repository_root):
    electron_package = repository_root / 'node_modules' / 'electron'
    runtime = electron_package / 'dist'
    if is_windows_electron_runtime_ready(runtime):
        return

    installed_package = read_json_object(electron_package / 'package.json')
    installed_version = normalize_electron_version(installed_package.get('version'))
    version = installed_version or get_locked_electron_version(repository_root)
    if not version:
        raise RuntimeError('Could not find the Electron version in package-lock.json.')

    architecture = get_required_electron_architecture()
    print(f'Downloading Electron {version} for Windows {architecture}...', flush=True)
    electron_package.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.edge-electron-', dir=electron_package) as temporary_directory:
        staging = Path(temporary_directory) / 'dist'
        backup = Path(temporary_directory) / 'previous-dist'
        download_electron_windows_runtime(version, architecture, staging)

        # Publish only after download, checksum verification and extraction have succeeded.
        if is_windows_electron_runtime_ready(runtime):
            return
        try:
            if runtime.exists():
                runtime.rename(backup)
            staging.rename(runtime)
        except OSError:
            if not is_windows_electron_runtime_ready(runtime):
                if backup.exists() and not runtime.exists():
                    backup.rename(runtime)
                raise

    if installed_version:
        (electron_package / 'path.txt').write_text('electron.exe', encoding='utf-8')
    print(f'Electron {version} is ready.')


if __name__ == '__main__':
    try:
        prepare_electron_runtime(Path(__file__).resolve().parents[2])
    except (OSError, RuntimeError) as error:
        sys.exit(str(error))
