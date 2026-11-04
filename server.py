import http.server
import socketserver
import json
import os
import mimetypes
import urllib.parse
import shutil
import subprocess
import sys
import ctypes
import base64
import hashlib
import time
import re
import tempfile
import struct
import uuid
import importlib
import threading
import urllib.error
import urllib.request
import zipfile
import platform
from xml.sax.saxutils import escape as xml_escape
from pathlib import Path

# The Windows embeddable Python distribution starts in isolated path mode and
# does not add the script directory to sys.path. Register the engine root before
# importing editor modules so the bundled interpreter can launch this server.
ENGINE_ROOT = Path(__file__).resolve().parent
if str(ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(ENGINE_ROOT))

from engine.editor import python_compiler as _python_compiler_module
from engine.editor.script.python_language_server import PythonLanguageServer
from engine.editor.web_build_packager import build_edgepack
from engine.editor.asset_package import (
    collect_asset_dependencies,
    build_prefab_package,
    read_project_input_mappings,
    write_prefab_package,
    inspect_prefab_package,
    import_prefab_package,
)


_python_compiler_module_mtime_ns = None
_python_compiler_reload_lock = threading.Lock()
_python_language_server = PythonLanguageServer(ENGINE_ROOT)


def _get_python_compiler_module():
    """Keep editor compile routes in sync without requiring a server restart."""
    global _python_compiler_module, _python_compiler_module_mtime_ns
    module_path = Path(_python_compiler_module.__file__).resolve()
    current_mtime_ns = module_path.stat().st_mtime_ns
    if current_mtime_ns == _python_compiler_module_mtime_ns:
        return _python_compiler_module

    with _python_compiler_reload_lock:
        current_mtime_ns = module_path.stat().st_mtime_ns
        if current_mtime_ns != _python_compiler_module_mtime_ns:
            importlib.invalidate_caches()
            _python_compiler_module = importlib.reload(_python_compiler_module)
            _python_compiler_module_mtime_ns = current_mtime_ns
    return _python_compiler_module


def compile_project_python_assets(*args, **kwargs):
    return _get_python_compiler_module().compile_project_python_assets(*args, **kwargs)


def compile_python_asset(*args, **kwargs):
    return _get_python_compiler_module().compile_python_asset(*args, **kwargs)


def delete_python_asset(*args, **kwargs):
    return _get_python_compiler_module().delete_python_asset(*args, **kwargs)


def get_asset_status(*args, **kwargs):
    return _get_python_compiler_module().get_asset_status(*args, **kwargs)


def rename_python_asset(*args, **kwargs):
    return _get_python_compiler_module().rename_python_asset(*args, **kwargs)

PORT = 8080
WINDOWS_BUILD_TEMPLATE_DIR = ENGINE_ROOT / 'engine' / 'windows-build-template'
WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR = WINDOWS_BUILD_TEMPLATE_DIR / 'win-unpacked'
WINDOWS_BUILD_TEMPLATE_MANIFEST = WINDOWS_BUILD_TEMPLATE_DIR / 'template-manifest.json'
ELECTRON_RELEASE_BASE_URL = 'https://github.com/electron/electron/releases/download'
WINDOWS_BUILD_TEMPLATE_REPAIR_LOCK = threading.Lock()
ANDROID_BUILD_TEMPLATE_DIR = ENGINE_ROOT / 'engine' / 'android-build-template'
ANDROID_BUILD_GRADLE_VERSION = '9.5.0'
ANDROID_BUILD_MAX_COMPILE_SDK = 36
ANDROID_ADAPTIVE_ICON_CANVAS_DP = 108
ANDROID_ADAPTIVE_ICON_SAFE_DP = 66
ANDROID_LEGACY_ICON_CANVAS_DP = 48
ANDROID_LEGACY_ICON_SAFE_DP = 32

REQUIRED_PROJECT_ROOT_FOLDERS = {
    'actions',
    'logics',
    'materials',
    'models',
    'others',
    'prefabs',
    'scenes',
    'scripts',
    'sounds',
    'textures',
}

WATCH_IGNORED_DIR_NAMES = {
    '.git',
    'node_modules',
    '__pycache__',
}

UUID_BEARING_ASSET_SUFFIXES = {
    '.action',
    '.actionsrc',
    '.logic',
    '.mat',
    '.model',
    '.particle',
    '.prefab',
    '.scene',
    '.vv',
}


def _collect_declared_asset_uuids(value, replacements):
    if isinstance(value, dict):
        for key, item in value.items():
            if str(key).lower() == 'uuid' and isinstance(item, str) and item.strip():
                replacements.setdefault(item, str(uuid.uuid4()))
            _collect_declared_asset_uuids(item, replacements)
    elif isinstance(value, list):
        for item in value:
            _collect_declared_asset_uuids(item, replacements)


def _replace_asset_uuid_references(value, replacements):
    if isinstance(value, dict):
        return {
            key: _replace_asset_uuid_references(item, replacements)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_replace_asset_uuid_references(item, replacements) for item in value]
    if isinstance(value, str):
        return replacements.get(value, value)
    return value


def regenerate_copied_asset_uuids(destination_path):
    destination = Path(destination_path)
    candidates = sorted(destination.rglob('*')) if destination.is_dir() else [destination]
    updated_files = []

    for candidate in candidates:
        if not candidate.is_file() or candidate.suffix.lower() not in UUID_BEARING_ASSET_SUFFIXES:
            continue

        try:
            original_text = candidate.read_text(encoding='utf-8')
            document = json.loads(original_text)
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            continue

        replacements = {}
        _collect_declared_asset_uuids(document, replacements)
        if not replacements:
            continue

        updated_document = _replace_asset_uuid_references(document, replacements)
        use_pretty_format = '\n' in original_text[:256]
        serialized = json.dumps(
            updated_document,
            ensure_ascii=False,
            indent=2 if use_pretty_format else None,
            separators=None if use_pretty_format else (',', ':')
        )
        temporary_path = candidate.with_name(candidate.name + '.uuid-tmp')
        temporary_path.write_text(serialized + ('\n' if use_pretty_format else ''), encoding='utf-8')
        os.replace(temporary_path, candidate)
        updated_files.append(str(candidate))

    return updated_files


def sanitize_windows_file_name(value, fallback='EDGE Game'):
    name = str(value or '').strip()
    name = re.sub(r'[<>:"/\\|?*\x00-\x1F]', '-', name)
    name = re.sub(r'\s+', ' ', name).strip(' .')
    return name or fallback


def get_electron_dist_dir():
    return ENGINE_ROOT / 'node_modules' / 'electron' / 'dist'


def _read_json_object(path):
    try:
        value = json.loads(Path(path).read_text(encoding='utf-8'))
        return value if isinstance(value, dict) else {}
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return {}


def _normalize_electron_version(value):
    version = str(value or '').strip()
    if version.lower().startswith('v'):
        version = version[1:]
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?', version):
        return ''
    return version


def get_required_electron_version():
    """Resolve the exact Electron version that the editor is currently using."""
    installed_package = _read_json_object(ENGINE_ROOT / 'node_modules' / 'electron' / 'package.json')
    template_manifest = _read_json_object(WINDOWS_BUILD_TEMPLATE_MANIFEST)
    package_lock = _read_json_object(ENGINE_ROOT / 'package-lock.json')
    lock_packages = package_lock.get('packages') if isinstance(package_lock.get('packages'), dict) else {}
    locked_package = lock_packages.get('node_modules/electron', {})
    root_package = _read_json_object(ENGINE_ROOT / 'package.json')
    dev_dependencies = root_package.get('devDependencies') if isinstance(root_package.get('devDependencies'), dict) else {}

    candidates = (
        os.environ.get('EDGE_ELECTRON_VERSION'),
        installed_package.get('version'),
        locked_package.get('version') if isinstance(locked_package, dict) else None,
        template_manifest.get('electronVersion'),
        dev_dependencies.get('electron'),
    )
    for candidate in candidates:
        version = _normalize_electron_version(candidate)
        if version:
            return version

    raise RuntimeError(
        'Could not determine the Electron version required by this EDGE installation. '
        'Restart the editor so it can provide its runtime version.'
    )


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
    request = urllib.request.Request(url, headers={'User-Agent': 'EDGE-Engine/Electron-template-repair'})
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

    if not (destination / 'electron.exe').is_file() or not (destination / 'resources').is_dir():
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


def _replace_windows_build_template(staging_runtime):
    backup_runtime = WINDOWS_BUILD_TEMPLATE_DIR / f'.win-unpacked-backup-{uuid.uuid4().hex}'
    had_existing_runtime = WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR.exists()
    if had_existing_runtime:
        os.replace(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR, backup_runtime)
    try:
        os.replace(staging_runtime, WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR)
    except Exception:
        if had_existing_runtime and backup_runtime.exists() and not WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR.exists():
            os.replace(backup_runtime, WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR)
        raise
    finally:
        if backup_runtime.exists():
            shutil.rmtree(backup_runtime, ignore_errors=True)


def windows_build_template_is_ready():
    return (
        WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR.is_dir()
        and (WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR / 'electron.exe').is_file()
        and (WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR / 'resources').is_dir()
    )


def ensure_windows_build_template(repair=True):
    with WINDOWS_BUILD_TEMPLATE_REPAIR_LOCK:
        if windows_build_template_is_ready():
            return {'ready': True, 'repaired': False, 'path': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR)}

        if not repair:
            raise FileNotFoundError('Windows build template is missing.')

        electron_dist_dir = get_electron_dist_dir()
        WINDOWS_BUILD_TEMPLATE_DIR.mkdir(parents=True, exist_ok=True)
        staging_runtime = WINDOWS_BUILD_TEMPLATE_DIR / f'.win-unpacked-staging-{uuid.uuid4().hex}'
        source_info = {}
        try:
            if (electron_dist_dir / 'electron.exe').is_file() and (electron_dist_dir / 'resources').is_dir():
                shutil.copytree(electron_dist_dir, staging_runtime)
                source_info = {
                    'source': normalize_fs_path(electron_dist_dir),
                    'electronVersion': get_required_electron_version(),
                    'architecture': get_required_electron_architecture(),
                }
            else:
                version = get_required_electron_version()
                architecture = get_required_electron_architecture()
                source_info = download_electron_windows_runtime(version, architecture, staging_runtime)

            if not (staging_runtime / 'electron.exe').is_file() or not (staging_runtime / 'resources').is_dir():
                raise RuntimeError('Repaired Electron runtime is incomplete.')
            _replace_windows_build_template(staging_runtime)
        finally:
            if staging_runtime.exists():
                shutil.rmtree(staging_runtime, ignore_errors=True)

        manifest = {
            'name': 'EDGE Windows Build Template',
            'description': 'Offline Electron runtime used by Build > For Windows.',
            'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            **source_info,
            'runtime': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR)
        }
        WINDOWS_BUILD_TEMPLATE_MANIFEST.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
        return {
            'ready': True,
            'repaired': True,
            'path': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR),
            'electronVersion': source_info.get('electronVersion'),
            'architecture': source_info.get('architecture'),
        }


def build_windows_player_main_js():
    return r"""const { app, BrowserWindow, ipcMain, protocol, net, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([
    {
        scheme: 'edge-game',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            stream: true
        }
    }
]);

const APP_ROOT = __dirname;
const GAME_ROOT = path.join(APP_ROOT, 'game');
const CONFIG_PATH = path.join(GAME_ROOT, 'build-config.json');
const ICON_PATHS = [
    path.join(APP_ROOT, 'app-icon.ico'),
    path.join(APP_ROOT, 'app-icon.png'),
    path.join(APP_ROOT, 'app-icon.jpg'),
    path.join(APP_ROOT, 'app-icon.jpeg')
];

function readConfig() {
    try {
        return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (_error) {
        return {};
    }
}

function findIconPath() {
    for (const iconPath of ICON_PATHS) {
        if (fs.existsSync(iconPath)) return iconPath;
    }
    return undefined;
}

function safeGamePath(requestPath) {
    const decodedPath = decodeURIComponent(String(requestPath || '/'));
    const withoutLeadingSlash = decodedPath.replace(/^\/+/, '') || 'index.html';
    const normalizedPath = path.normalize(withoutLeadingSlash);
    const absolutePath = path.resolve(GAME_ROOT, normalizedPath);
    const relativePath = path.relative(GAME_ROOT, absolutePath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        return null;
    }
    return absolutePath;
}

function sanitizeSavePathSegment(value, fallback = 'edge-game') {
    const sanitized = String(value || '').trim()
        .replace(/\.save$/i, '')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return sanitized || fallback;
}

function resolveSaveFilePath(request = {}) {
    const location = String(request.location || 'user').trim().toLowerCase();
    const namespace = sanitizeSavePathSegment(request.namespace, 'edge-game');
    let directory = '';

    if (location === 'user') {
        directory = path.join(app.getPath('appData'), 'EDGE Games', namespace, 'saves');
    } else if (location === 'executable') {
        directory = path.dirname(process.execPath);
    } else if (location === 'project') {
        const projectRoot = String(request.projectRoot || 'project').trim();
        const resolvedProjectRoot = path.resolve(GAME_ROOT, projectRoot);
        const relativeProjectRoot = path.relative(GAME_ROOT, resolvedProjectRoot);
        if (relativeProjectRoot.startsWith('..') || path.isAbsolute(relativeProjectRoot)) {
            throw new Error('Project save location is outside the packaged game.');
        }
        directory = path.join(resolvedProjectRoot, 'saves');
    } else if (location === 'custom') {
        const requestedDirectory = String(request.directory || '').trim();
        if (!requestedDirectory) throw new Error('Custom save location requires a directory.');
        directory = path.resolve(requestedDirectory);
    } else {
        throw new Error('Unsupported native save location: ' + location);
    }

    const fileName = sanitizeSavePathSegment(request.fileName, 'savegame');
    const parsedSlot = Number.parseInt(request.slot, 10);
    const slot = Number.isFinite(parsedSlot) && parsedSlot >= 0 ? parsedSlot : 0;
    return path.join(directory, fileName + '_' + slot + '.save');
}

function registerGameProtocol() {
    protocol.handle('edge-game', (request) => {
        const url = new URL(request.url);
        let filePath = safeGamePath(url.pathname);
        if (!filePath) {
            return new Response('Forbidden', { status: 403 });
        }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath)) {
            return new Response('Not found', { status: 404 });
        }
        return net.fetch(pathToFileURL(filePath).toString());
    });
}

function createWindow() {
    const config = readConfig();
    const render = config.render || {};
    const iconPath = findIconPath();
    const width = Number.isFinite(Number(render.windowWidth)) ? Number(render.windowWidth) : 1280;
    const height = Number.isFinite(Number(render.windowHeight)) ? Number(render.windowHeight) : 720;

    const windowRef = new BrowserWindow({
        width,
        height,
        minWidth: 320,
        minHeight: 240,
        fullscreen: !!config.fullscreen,
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        show: false,
        icon: iconPath,
        webPreferences: {
            preload: path.join(APP_ROOT, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    });

    windowRef.setMenuBarVisibility(false);
    windowRef.once('ready-to-show', () => windowRef.show());
    windowRef.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/i.test(url)) shell.openExternal(url).catch(() => undefined);
        return { action: 'deny' };
    });
    windowRef.loadURL('edge-game://game/index.html');
}

ipcMain.handle('edge-game:write-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveSaveFilePath(request);
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(filePath, String(request.content || ''), 'utf8');
        return { ok: true, path: filePath };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

ipcMain.handle('edge-game:read-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveSaveFilePath(request);
        const content = await fs.promises.readFile(filePath, 'utf8');
        return { ok: true, path: filePath, content };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

app.whenReady().then(() => {
    const config = readConfig();
    const appId = String(config.appId || 'com.edge.exported-game');
    const gameName = String(config.gameName || 'EDGE Game');
    app.setName(gameName);
    if (process.platform === 'win32') app.setAppUserModelId(appId);
    registerGameProtocol();
    createWindow();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
"""


def build_windows_player_preload_js():
    return r"""const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('edgeDesktop', {
    platform: process.platform,
    writeSaveFile: (request) => ipcRenderer.invoke('edge-game:write-save-file', request),
    readSaveFile: (request) => ipcRenderer.invoke('edge-game:read-save-file', request),
    versions: {
        chrome: process.versions.chrome,
        electron: process.versions.electron,
        node: process.versions.node
    }
});
"""


def write_windows_player_app(output_root, metadata, icon_source_path=None):
    resources_dir = output_root / 'resources'
    app_dir = resources_dir / 'app'
    app_dir.mkdir(parents=True, exist_ok=True)

    app_package = {
        'name': 'edge-exported-game',
        'version': str(metadata.get('version') or '1.0.0'),
        'private': True,
        'main': 'main.js'
    }
    (app_dir / 'package.json').write_text(json.dumps(app_package, indent=2), encoding='utf-8')
    (app_dir / 'main.js').write_text(build_windows_player_main_js(), encoding='utf-8')
    (app_dir / 'preload.js').write_text(build_windows_player_preload_js(), encoding='utf-8')

    if icon_source_path:
        source = Path(icon_source_path)
        if source.is_file():
            suffix = source.suffix.lower()
            if suffix in {'.ico', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg'}:
                shutil.copy2(str(source), str(app_dir / ('app-icon' + suffix)))

    metadata_path = app_dir / 'windows-build-metadata.json'
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding='utf-8')


def convert_icon_source_to_ico(icon_source_path):
    if not icon_source_path:
        return None, None

    source_path = Path(icon_source_path).resolve()
    if not source_path.is_file():
        raise FileNotFoundError('Icon file does not exist.')

    if source_path.suffix.lower() == '.ico':
        return source_path, None

    try:
        from PIL import Image
    except Exception as error:
        raise RuntimeError('Pillow is required to convert image icons to .ico.') from error

    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.ico')
    temp_file.close()
    temp_icon_path = Path(temp_file.name)

    try:
        with Image.open(source_path) as image:
            if getattr(image, 'is_animated', False):
                image.seek(0)

            image = image.convert('RGBA')
            side = max(image.width, image.height, 1)
            canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
            canvas.alpha_composite(image, ((side - image.width) // 2, (side - image.height) // 2))
            canvas.save(
                temp_icon_path,
                format='ICO',
                sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
            )
    except Exception:
        try:
            temp_icon_path.unlink(missing_ok=True)
        except Exception:
            pass
        raise

    return temp_icon_path, temp_icon_path


def find_windows_csharp_compiler():
    windows_root = Path(os.environ.get('WINDIR') or 'C:/Windows')
    candidates = [
        windows_root / 'Microsoft.NET' / 'Framework64' / 'v4.0.30319' / 'csc.exe',
        windows_root / 'Microsoft.NET' / 'Framework' / 'v4.0.30319' / 'csc.exe',
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def create_web_build_launcher_executable(build_root, game_name, icon_source_path):
    root = Path(build_root).resolve()
    if not root.is_dir():
        raise FileNotFoundError('Web build folder does not exist.')

    batch_path = root / 'run.bat'
    if not batch_path.is_file():
        raise FileNotFoundError('run.bat was not found in the web build folder.')

    compiler_path = find_windows_csharp_compiler()
    if not compiler_path:
        raise FileNotFoundError('Windows C# compiler was not found.')

    converted_icon_path, temporary_icon_path = convert_icon_source_to_ico(icon_source_path)
    if not converted_icon_path:
        raise ValueError('A launcher icon is required.')

    executable_name = sanitize_windows_file_name(game_name, 'EDGE Web Game') + '.exe'
    executable_path = root / executable_name
    source_file = tempfile.NamedTemporaryFile(delete=False, suffix='.cs', mode='w', encoding='utf-8')
    source_path = Path(source_file.name)
    source_file.write(r'''using System;
using System.Diagnostics;
using System.IO;

internal static class EdgeWebLauncher
{
    [STAThread]
    private static int Main()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string batchPath = Path.Combine(root, "run.bat");
            if (!File.Exists(batchPath)) return 2;
            Process.Start(new ProcessStartInfo
            {
                FileName = batchPath,
                WorkingDirectory = root,
                UseShellExecute = true
            });
            return 0;
        }
        catch
        {
            return 1;
        }
    }
}
''')
    source_file.close()

    try:
        result = subprocess.run(
            [
                str(compiler_path),
                '/nologo',
                '/target:winexe',
                '/optimize+',
                f'/win32icon:{converted_icon_path}',
                f'/out:{executable_path}',
                str(source_path),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            timeout=60,
            shell=False,
        )
        if result.returncode != 0 or not executable_path.is_file():
            raise RuntimeError('Web launcher compilation failed:\n' + (result.stdout or '').strip())
    finally:
        try:
            source_path.unlink(missing_ok=True)
        except Exception:
            pass
        if temporary_icon_path:
            try:
                Path(temporary_icon_path).unlink(missing_ok=True)
            except Exception:
                pass

    notify_windows_shell_item_changed(executable_path)
    return {
        'status': 'success',
        'executablePath': normalize_fs_path(executable_path),
        'executableName': executable_name,
        'target': 'run.bat'
    }


def read_ico_resources(ico_path):
    data = Path(ico_path).read_bytes()
    if len(data) < 6:
        raise ValueError('Invalid .ico file.')

    reserved, icon_type, count = struct.unpack_from('<HHH', data, 0)
    if reserved != 0 or icon_type != 1 or count <= 0:
        raise ValueError('Invalid .ico file header.')

    entries = []
    offset = 6
    for index in range(count):
        if offset + 16 > len(data):
            raise ValueError('Invalid .ico directory entry.')

        width, height, color_count, reserved_byte, planes, bit_count, bytes_in_res, image_offset = struct.unpack_from('<BBBBHHII', data, offset)
        offset += 16
        image_end = image_offset + bytes_in_res
        if image_offset < 0 or image_end > len(data):
            raise ValueError('Invalid .ico image data.')

        entries.append({
            'width': width,
            'height': height,
            'color_count': color_count,
            'reserved': reserved_byte,
            'planes': planes,
            'bit_count': bit_count,
            'bytes_in_res': bytes_in_res,
            'image_data': data[image_offset:image_end],
            'resource_id': index + 1
        })

    return entries


def apply_ico_to_windows_executable(exe_path, ico_path):
    if os.name != 'nt':
        raise RuntimeError('Windows executable icon editing is only available on Windows.')

    entries = read_ico_resources(ico_path)
    kernel32 = ctypes.windll.kernel32

    BeginUpdateResourceW = kernel32.BeginUpdateResourceW
    BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_bool]
    BeginUpdateResourceW.restype = ctypes.c_void_p

    UpdateResourceW = kernel32.UpdateResourceW
    UpdateResourceW.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_ushort,
        ctypes.c_void_p,
        ctypes.c_uint
    ]
    UpdateResourceW.restype = ctypes.c_bool

    EndUpdateResourceW = kernel32.EndUpdateResourceW
    EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_bool]
    EndUpdateResourceW.restype = ctypes.c_bool

    RT_ICON = ctypes.c_void_p(3)
    RT_GROUP_ICON = ctypes.c_void_p(14)
    language_english_us = 0x0409

    handle = BeginUpdateResourceW(str(Path(exe_path)), False)
    if not handle:
        raise ctypes.WinError()

    discard_changes = True
    try:
        group_data = bytearray(struct.pack('<HHH', 0, 1, len(entries)))
        for entry in entries:
            resource_id = entry['resource_id']
            image_data = entry['image_data']
            image_buffer = ctypes.create_string_buffer(image_data)
            if not UpdateResourceW(
                handle,
                RT_ICON,
                ctypes.c_void_p(resource_id),
                language_english_us,
                image_buffer,
                len(image_data)
            ):
                raise ctypes.WinError()

            group_data.extend(struct.pack(
                '<BBBBHHIH',
                entry['width'],
                entry['height'],
                entry['color_count'],
                entry['reserved'],
                entry['planes'],
                entry['bit_count'],
                entry['bytes_in_res'],
                resource_id
            ))

        group_buffer = ctypes.create_string_buffer(bytes(group_data))
        if not UpdateResourceW(
            handle,
            RT_GROUP_ICON,
            ctypes.c_void_p(1),
            language_english_us,
            group_buffer,
            len(group_data)
        ):
            raise ctypes.WinError()

        discard_changes = False
    finally:
        if not EndUpdateResourceW(handle, discard_changes):
            raise ctypes.WinError()


def utf16le_null(value):
    return str(value or '').encode('utf-16le') + b'\x00\x00'


def pad_resource_bytes(data):
    remainder = len(data) % 4
    if remainder:
        data += b'\x00' * (4 - remainder)
    return data


def build_version_block(key, value=b'', children=b'', value_length=0, value_type=1):
    key_bytes = utf16le_null(key)
    header = struct.pack('<HHH', 0, value_length, value_type) + key_bytes
    data = pad_resource_bytes(header) + value
    data = pad_resource_bytes(data) + children
    return struct.pack('<H', len(data)) + data[2:]


def parse_windows_version(value):
    parts = [int(part) for part in re.findall(r'\d+', str(value or ''))[:4]]
    if not parts:
        parts = [1, 0, 0, 0]
    while len(parts) < 4:
        parts.append(0)
    return [max(0, min(65535, part)) for part in parts[:4]]


def build_string_version_block(key, value):
    text = str(value or '')
    value_bytes = utf16le_null(text)
    return build_version_block(key, value_bytes, value_length=len(text) + 1, value_type=1)


def build_windows_version_info_resource(metadata, exe_path):
    game_name = sanitize_windows_file_name(metadata.get('gameName'), 'EDGE Game')
    author = str(metadata.get('author') or '').strip()
    description = str(metadata.get('description') or '').strip()
    version_text = str(metadata.get('version') or '1.0.0').strip() or '1.0.0'
    original_filename = Path(exe_path).name
    copyright_text = f'Copyright (C) {time.strftime("%Y")} {author}' if author else ''
    numeric_version = parse_windows_version(version_text)
    version_fixed_string = '.'.join(str(part) for part in numeric_version)

    fixed_file_info = struct.pack(
        '<13I',
        0xFEEF04BD,
        0x00010000,
        (numeric_version[0] << 16) | numeric_version[1],
        (numeric_version[2] << 16) | numeric_version[3],
        (numeric_version[0] << 16) | numeric_version[1],
        (numeric_version[2] << 16) | numeric_version[3],
        0x0000003F,
        0x00000000,
        0x00040004,
        0x00000001,
        0x00000000,
        0x00000000,
        0x00000000
    )

    string_values = {
        'CompanyName': author,
        'FileDescription': description or game_name,
        'FileVersion': version_fixed_string,
        'InternalName': Path(original_filename).stem,
        'LegalCopyright': copyright_text,
        'OriginalFilename': original_filename,
        'ProductName': game_name,
        'ProductVersion': version_text,
        'Comments': description,
        'Authors': author,
        'Studio': author
    }

    string_table_children = b''.join(
        build_string_version_block(key, value)
        for key, value in string_values.items()
        if value
    )
    string_table = build_version_block('040904B0', children=string_table_children, value_length=0, value_type=1)
    string_file_info = build_version_block('StringFileInfo', children=string_table, value_length=0, value_type=1)
    translation = struct.pack('<HH', 0x0409, 0x04B0)
    var = build_version_block('Translation', translation, value_length=len(translation), value_type=0)
    var_file_info = build_version_block('VarFileInfo', children=var, value_length=0, value_type=1)

    return build_version_block(
        'VS_VERSION_INFO',
        fixed_file_info,
        children=string_file_info + var_file_info,
        value_length=len(fixed_file_info),
        value_type=0
    )


def apply_version_info_to_windows_executable(exe_path, metadata):
    if os.name != 'nt':
        raise RuntimeError('Windows executable metadata editing is only available on Windows.')

    kernel32 = ctypes.windll.kernel32
    BeginUpdateResourceW = kernel32.BeginUpdateResourceW
    BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_bool]
    BeginUpdateResourceW.restype = ctypes.c_void_p

    UpdateResourceW = kernel32.UpdateResourceW
    UpdateResourceW.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_ushort,
        ctypes.c_void_p,
        ctypes.c_uint
    ]
    UpdateResourceW.restype = ctypes.c_bool

    EndUpdateResourceW = kernel32.EndUpdateResourceW
    EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_bool]
    EndUpdateResourceW.restype = ctypes.c_bool

    RT_VERSION = ctypes.c_void_p(16)
    language_english_us = 0x0409
    version_info = build_windows_version_info_resource(metadata or {}, exe_path)
    version_buffer = ctypes.create_string_buffer(version_info)

    handle = BeginUpdateResourceW(str(Path(exe_path)), False)
    if not handle:
        raise ctypes.WinError()

    discard_changes = True
    try:
        if not UpdateResourceW(
            handle,
            RT_VERSION,
            ctypes.c_void_p(1),
            language_english_us,
            version_buffer,
            len(version_info)
        ):
            raise ctypes.WinError()

        discard_changes = False
    finally:
        if not EndUpdateResourceW(handle, discard_changes):
            raise ctypes.WinError()


def notify_windows_shell_item_changed(path):
    if os.name != 'nt':
        return

    try:
        shell32 = ctypes.windll.shell32
        SHCNE_UPDATEITEM = 0x00002000
        SHCNE_ASSOCCHANGED = 0x08000000
        SHCNF_IDLIST = 0x0000
        SHCNF_PATHW = 0x0005
        shell32.SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW, ctypes.c_wchar_p(str(Path(path))), None)
        shell32.SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None)
    except Exception:
        pass


def try_edit_windows_executable_resources(exe_path, metadata, icon_source_path=None):
    if os.name != 'nt' or not Path(exe_path).is_file():
        return {'attempted': False, 'success': False, 'reason': 'Windows executable resource editing unavailable.'}

    temp_icon_path = None
    applied = []
    errors = []
    try:
        apply_version_info_to_windows_executable(exe_path, metadata or {})
        applied.append('metadata')
    except Exception as error:
        errors.append('metadata: ' + str(error))

    icon_path = None
    if icon_source_path:
        try:
            icon_path, temp_icon_path = convert_icon_source_to_ico(icon_source_path)
        except Exception as error:
            errors.append('icon: ' + str(error))

        if icon_path and icon_path.is_file():
            try:
                apply_ico_to_windows_executable(exe_path, icon_path)
                applied.append('icon')
            except Exception as error:
                errors.append('icon: ' + str(error))

    notify_windows_shell_item_changed(exe_path)
    if temp_icon_path:
        try:
            Path(temp_icon_path).unlink(missing_ok=True)
        except Exception:
            pass

    if errors:
        return {'attempted': True, 'success': False, 'applied': applied, 'reason': '; '.join(errors)}
    return {'attempted': True, 'success': True, 'applied': applied}


def copy_windows_template_to_output(output_root, game_name, metadata, icon_source_path=None, repair_template=True):
    template_info = ensure_windows_build_template(repair=repair_template)
    output_root = Path(output_root).resolve()

    if output_root.exists() and any(output_root.iterdir()):
        raise FileExistsError('Windows build output folder already exists and is not empty.')
    if output_root.exists():
        shutil.rmtree(output_root)

    shutil.copytree(str(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR), str(output_root))

    electron_exe = output_root / 'electron.exe'
    exe_path = output_root / 'electron.exe'
    if electron_exe.is_file():
        exe_name = sanitize_windows_file_name(game_name, 'EDGE Game') + '.exe'
        exe_path = output_root / exe_name
        electron_exe.rename(exe_path)

    write_windows_player_app(output_root, metadata, icon_source_path)
    resource_edit = try_edit_windows_executable_resources(exe_path, metadata, icon_source_path)
    return {
        'status': 'success',
        'path': normalize_fs_path(output_root),
        'exePath': normalize_fs_path(exe_path),
        'resourceEdit': resource_edit,
        'template': template_info
    }


def sanitize_android_application_id(value, fallback='com.edge.exportedgame'):
    raw = str(value or '').strip().lower()
    segments = []
    for segment in raw.split('.'):
        cleaned = re.sub(r'[^a-z0-9_]+', '_', segment).strip('_')
        if cleaned and not cleaned[0].isalpha():
            cleaned = 'game_' + cleaned
        if cleaned:
            segments.append(cleaned)
    return '.'.join(segments) if len(segments) >= 2 else fallback


def _is_android_application_id(value):
    return bool(re.fullmatch(
        r'[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+',
        str(value or '').strip()
    ))


def _find_android_java_home():
    candidates = []
    configured = os.environ.get('JAVA_HOME')
    if configured:
        candidates.append(Path(configured))
    program_files = os.environ.get('ProgramFiles') or 'C:/Program Files'
    candidates.extend([
        Path(program_files) / 'Android' / 'Android Studio' / 'jbr',
        Path(program_files) / 'Android' / 'Android Studio' / 'jre',
    ])
    java_command = shutil.which('java')
    if java_command:
        candidates.append(Path(java_command).resolve().parent.parent)

    seen = set()
    for candidate in candidates:
        try:
            resolved = candidate.expanduser().resolve()
        except Exception:
            continue
        key = str(resolved).lower()
        if key in seen:
            continue
        seen.add(key)
        executable = resolved / 'bin' / ('java.exe' if os.name == 'nt' else 'java')
        java_version = _android_java_major_version(resolved)
        if executable.is_file() and 17 <= java_version <= 26:
            return resolved
    return None


def _android_java_major_version(java_home):
    if not java_home:
        return 0
    executable = Path(java_home) / 'bin' / ('java.exe' if os.name == 'nt' else 'java')
    if not executable.is_file():
        return 0
    try:
        result = subprocess.run(
            [str(executable), '-version'],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding='utf-8',
            errors='replace',
            timeout=5,
            check=False,
        )
        match = re.search(r'version\s+"(?:1\.)?(\d+)', result.stdout or '')
        return int(match.group(1)) if match else 0
    except Exception:
        return 0


def _find_android_sdk_root():
    candidates = []
    for variable_name in ('ANDROID_HOME', 'ANDROID_SDK_ROOT'):
        configured = os.environ.get(variable_name)
        if configured:
            candidates.append(Path(configured))
    local_app_data = os.environ.get('LOCALAPPDATA')
    if local_app_data:
        candidates.append(Path(local_app_data) / 'Android' / 'Sdk')
    user_profile = os.environ.get('USERPROFILE')
    if user_profile:
        candidates.append(Path(user_profile) / 'AppData' / 'Local' / 'Android' / 'Sdk')

    seen = set()
    for candidate in candidates:
        try:
            resolved = candidate.expanduser().resolve()
        except Exception:
            continue
        key = str(resolved).lower()
        if key in seen:
            continue
        seen.add(key)
        if (resolved / 'platforms').is_dir() and (resolved / 'build-tools').is_dir():
            return resolved
    return None


def _version_sort_key(value):
    parts = re.findall(r'\d+', str(value or ''))
    return tuple(int(part) for part in parts) if parts else (0,)


def get_android_build_toolchain_status():
    java_home = _find_android_java_home()
    java_version = _android_java_major_version(java_home)
    sdk_root = _find_android_sdk_root()
    installed_platforms = []
    installed_build_tools = []

    if sdk_root:
        platforms_root = sdk_root / 'platforms'
        for directory in platforms_root.iterdir() if platforms_root.is_dir() else []:
            match = re.fullmatch(r'android-(\d+)', directory.name)
            if directory.is_dir() and match and (directory / 'android.jar').is_file():
                installed_platforms.append(int(match.group(1)))

        build_tools_root = sdk_root / 'build-tools'
        for directory in build_tools_root.iterdir() if build_tools_root.is_dir() else []:
            aapt2_name = 'aapt2.exe' if os.name == 'nt' else 'aapt2'
            if directory.is_dir() and (directory / aapt2_name).is_file():
                installed_build_tools.append(directory.name)

    supported_platforms = [
        api_level for api_level in installed_platforms
        if 35 <= api_level <= ANDROID_BUILD_MAX_COMPILE_SDK
    ]
    compile_sdk = max(supported_platforms) if supported_platforms else None
    installed_build_tools.sort(key=_version_sort_key)
    template_ready = (
        ANDROID_BUILD_TEMPLATE_DIR.is_dir()
        and (ANDROID_BUILD_TEMPLATE_DIR / 'gradlew.bat').is_file()
        and (ANDROID_BUILD_TEMPLATE_DIR / 'app' / 'build.gradle.kts').is_file()
        and (ANDROID_BUILD_TEMPLATE_DIR / 'app' / 'src' / 'main' / 'AndroidManifest.xml').is_file()
    )

    missing = []
    if not template_ready:
        missing.append('EDGE Android template')
    if not java_home:
        missing.append('JDK 17-26 / Android Studio JBR')
    if not sdk_root:
        missing.append('Android SDK')
    elif not compile_sdk:
        missing.append('Android SDK Platform 35 or 36')
    if sdk_root and not installed_build_tools:
        missing.append('Android SDK Build-Tools')

    return {
        'ready': not missing,
        'templateReady': template_ready,
        'templatePath': normalize_fs_path(ANDROID_BUILD_TEMPLATE_DIR),
        'javaHome': normalize_fs_path(java_home) if java_home else '',
        'javaVersion': java_version,
        'sdkRoot': normalize_fs_path(sdk_root) if sdk_root else '',
        'compileSdk': compile_sdk or 0,
        'targetSdk': compile_sdk or 0,
        'minSdk': 24,
        'installedPlatforms': sorted(installed_platforms),
        'installedBuildTools': installed_build_tools,
        'gradleVersion': ANDROID_BUILD_GRADLE_VERSION,
        'gradleBootstrap': 'verified-download',
        'missing': missing,
    }


def _validate_android_color(value, fallback):
    text = str(value or '').strip().upper()
    return text if re.fullmatch(r'#[0-9A-F]{6}', text) else fallback


def _android_bitmap_foreground_xml(inset_dp):
    inset = max(0, int(inset_dp))
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f'<inset xmlns:android="http://schemas.android.com/apk/res/android" android:inset="{inset}dp">\n'
        '    <bitmap android:antialias="true" android:filter="true"\n'
        '        android:gravity="fill" android:src="@drawable/edge_icon_source" />\n'
        '</inset>\n'
    )


def _android_legacy_launcher_xml(round_icon=False):
    background = (
        '    <item>\n'
        '        <shape android:shape="oval">\n'
        '            <solid android:color="@color/edge_icon_background" />\n'
        '        </shape>\n'
        '    </item>\n'
        if round_icon
        else '    <item android:drawable="@drawable/edge_icon_legacy_background" />\n'
    )
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n'
        f'{background}'
        '    <item android:drawable="@drawable/edge_icon_foreground_legacy" android:gravity="center" />\n'
        '</layer-list>\n'
    )


def _write_android_generated_resources(project_root, metadata, icon_source_path=None):
    resources_root = project_root / 'app' / 'src' / 'main' / 'res'
    values_root = resources_root / 'values'
    drawable_root = resources_root / 'drawable'
    drawable_nodpi_root = resources_root / 'drawable-nodpi'
    values_root.mkdir(parents=True, exist_ok=True)
    drawable_root.mkdir(parents=True, exist_ok=True)

    game_name = str(metadata.get('gameName') or 'EDGE Game')
    description = str(metadata.get('description') or 'Built with EDGE')
    icon_background = _validate_android_color(metadata.get('iconBackground'), '#0B1020')
    splash_background = _validate_android_color(metadata.get('splashBackground'), '#070A12')

    (values_root / 'strings.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        f'    <string name="app_name">{xml_escape(game_name)}</string>\n'
        f'    <string name="app_description">{xml_escape(description)}</string>\n'
        '</resources>\n',
        encoding='utf-8'
    )
    (values_root / 'colors.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        f'    <color name="edge_icon_background">{icon_background}</color>\n'
        f'    <color name="edge_splash_background">{splash_background}</color>\n'
        '</resources>\n',
        encoding='utf-8'
    )

    if not icon_source_path:
        return {'custom': False, 'source': ''}

    source = Path(icon_source_path).resolve()
    if not source.is_file():
        raise FileNotFoundError('Android icon file does not exist.')
    suffix = source.suffix.lower()
    if suffix not in {'.png', '.jpg', '.jpeg', '.webp'}:
        raise ValueError('Android icon must be PNG, JPG, JPEG, or WebP.')

    drawable_nodpi_root.mkdir(parents=True, exist_ok=True)
    normalized_suffix = '.jpg' if suffix == '.jpeg' else suffix
    destination = drawable_nodpi_root / ('edge_icon_source' + normalized_suffix)
    shutil.copy2(str(source), str(destination))
    adaptive_inset_dp = (ANDROID_ADAPTIVE_ICON_CANVAS_DP - ANDROID_ADAPTIVE_ICON_SAFE_DP) // 2
    legacy_inset_dp = (ANDROID_LEGACY_ICON_CANVAS_DP - ANDROID_LEGACY_ICON_SAFE_DP) // 2
    (drawable_root / 'edge_icon_foreground.xml').write_text(
        _android_bitmap_foreground_xml(adaptive_inset_dp),
        encoding='utf-8'
    )
    (drawable_root / 'edge_icon_foreground_legacy.xml').write_text(
        _android_bitmap_foreground_xml(legacy_inset_dp),
        encoding='utf-8'
    )

    # API 26+ uses the 108dp adaptive-icon canvas above. The fallback launcher
    # resources are only 48dp, so they need their own inset instead of reusing
    # the adaptive foreground and accidentally shrinking it to nothing.
    legacy_mipmap_root = resources_root / 'mipmap-anydpi'
    legacy_mipmap_root.mkdir(parents=True, exist_ok=True)
    (legacy_mipmap_root / 'ic_launcher.xml').write_text(
        _android_legacy_launcher_xml(round_icon=False),
        encoding='utf-8'
    )
    (legacy_mipmap_root / 'ic_launcher_round.xml').write_text(
        _android_legacy_launcher_xml(round_icon=True),
        encoding='utf-8'
    )
    return {
        'custom': True,
        'source': normalize_fs_path(source),
        'adaptiveSafeZoneDp': ANDROID_ADAPTIVE_ICON_SAFE_DP,
    }


def _write_android_build_properties(project_root, metadata, toolchain):
    properties = {
        'edge.applicationId': metadata['applicationId'],
        'edge.compileSdk': str(toolchain['compileSdk']),
        'edge.targetSdk': str(toolchain['targetSdk']),
        'edge.minSdk': str(toolchain['minSdk']),
        'edge.versionCode': str(metadata['versionCode']),
        'edge.versionName': str(metadata['versionName']),
        'edge.orientation': str(metadata['orientation']),
    }
    (project_root / 'edge-build.properties').write_text(
        '\n'.join(f'{key}={value}' for key, value in properties.items()) + '\n',
        encoding='utf-8'
    )


def _android_readme(metadata, artifact_name, toolchain):
    build_type = str(metadata.get('buildType') or 'debug').lower()
    signing_line = (
        '- Signed with the selected release keystore.'
        if build_type == 'release'
        else '- Signed automatically with the Android debug key; intended for testing and direct installation.'
    )
    return '\n'.join([
        f"{metadata.get('gameName') or 'EDGE Game'} - Android Build",
        '',
        'This APK was generated by EDGE Editor using its native Kotlin/WebView player.',
        '',
        'Install:',
        f'- Copy {artifact_name} to the Android device and open it.',
        '- Allow installation from the file manager/browser when Android asks.',
        f'- Or use: adb install "{artifact_name}"',
        '',
        'Build:',
        f"- Installed package ID: {metadata.get('installedApplicationId') or metadata['applicationId']}",
        f"- Version: {metadata['versionName']} ({metadata['versionCode']})",
        f"- Type: {build_type}",
        f"- Android API: min {toolchain['minSdk']}, target {toolchain['targetSdk']}",
        signing_line,
        '',
        'Notes:',
        '- The game player and project assets are embedded in the APK.',
        '- Keep the same package ID and release signing key to install future updates over this app.',
    ]) + '\n'


def build_android_apk(payload_root, output_root, metadata, icon_source_path=None, signing=None):
    payload = Path(payload_root).resolve()
    output = Path(output_root).resolve()
    if not payload.is_dir() or not (payload / 'index.html').is_file():
        raise FileNotFoundError('Android web player payload is missing index.html.')
    if not ANDROID_BUILD_TEMPLATE_DIR.is_dir():
        raise FileNotFoundError('EDGE Android build template is missing.')

    try:
        payload.relative_to(output)
    except ValueError as error:
        raise ValueError('Android payload must be inside the selected build output folder.') from error

    toolchain = get_android_build_toolchain_status()
    if not toolchain['ready']:
        raise RuntimeError('Android build tools are not ready: ' + ', '.join(toolchain['missing']))

    application_id = str(metadata.get('applicationId') or '').strip()
    if not _is_android_application_id(application_id):
        raise ValueError('Invalid Android package ID.')
    version_code = int(metadata.get('versionCode') or 1)
    if version_code < 1 or version_code > 2100000000:
        raise ValueError('Android version code must be between 1 and 2100000000.')
    version_name = str(metadata.get('versionName') or '1.0.0').strip()
    if not re.fullmatch(r'[0-9A-Za-z][0-9A-Za-z._+\-]{0,39}', version_name):
        raise ValueError('Android version name must use 1-40 letters, numbers, dots, underscores, +, or -.')

    orientation = str(metadata.get('orientation') or 'unspecified')
    if orientation not in {'unspecified', 'landscape', 'portrait', 'sensorLandscape', 'sensorPortrait'}:
        raise ValueError('Unsupported Android screen orientation.')
    build_type = str(metadata.get('buildType') or 'debug').strip().lower()
    if build_type not in {'debug', 'release'}:
        raise ValueError('Android build type must be debug or release.')

    signing = signing if isinstance(signing, dict) else {}
    if build_type == 'release':
        required_signing_fields = ('keystorePath', 'storePassword', 'keyAlias', 'keyPassword')
        missing_signing = [
            field for field in required_signing_fields
            if not str(signing.get(field) or '').strip()
        ]
        if missing_signing:
            raise ValueError('Release signing is incomplete: ' + ', '.join(missing_signing))
        if not Path(str(signing['keystorePath'])).resolve().is_file():
            raise FileNotFoundError('Release keystore file does not exist.')

    output.mkdir(parents=True, exist_ok=True)
    build_error_log = output / 'android-build-error.log'
    if build_error_log.is_file():
        build_error_log.unlink()
    project_root = output / '.edge-android-project'
    if project_root.exists():
        try:
            project_root.relative_to(output)
        except ValueError as error:
            raise RuntimeError('Unsafe Android staging path.') from error
        shutil.rmtree(project_root)
    shutil.copytree(str(ANDROID_BUILD_TEMPLATE_DIR), str(project_root))

    web_assets_root = project_root / 'app' / 'src' / 'main' / 'assets' / 'www'
    web_assets_root.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(str(payload), str(web_assets_root))

    normalized_metadata = dict(metadata)
    normalized_metadata.update({
        'applicationId': application_id,
        'installedApplicationId': application_id + '.debug' if build_type == 'debug' else application_id,
        'versionCode': version_code,
        'versionName': version_name,
        'orientation': orientation,
        'buildType': build_type,
        'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
    })
    _write_android_build_properties(project_root, normalized_metadata, toolchain)
    icon_result = _write_android_generated_resources(
        project_root,
        normalized_metadata,
        icon_source_path
    )

    environment = os.environ.copy()
    environment['JAVA_HOME'] = str(Path(toolchain['javaHome']))
    environment['ANDROID_HOME'] = str(Path(toolchain['sdkRoot']))
    environment['ANDROID_SDK_ROOT'] = str(Path(toolchain['sdkRoot']))
    if build_type == 'release':
        environment.update({
            'EDGE_ANDROID_KEYSTORE_PATH': str(Path(str(signing['keystorePath'])).resolve()),
            'EDGE_ANDROID_KEYSTORE_PASSWORD': str(signing['storePassword']),
            'EDGE_ANDROID_KEY_ALIAS': str(signing['keyAlias']),
            'EDGE_ANDROID_KEY_PASSWORD': str(signing['keyPassword']),
        })

    gradle_script = project_root / ('gradlew.bat' if os.name == 'nt' else 'gradlew')
    if not gradle_script.is_file():
        raise FileNotFoundError('Android Gradle bootstrap script is missing.')
    task = 'assembleRelease' if build_type == 'release' else 'assembleDebug'
    command = [str(gradle_script), '--no-daemon', '--stacktrace', task]
    result = subprocess.run(
        command,
        cwd=str(project_root),
        env=environment,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding='utf-8',
        errors='replace',
        timeout=1800,
        check=False,
    )
    if result.returncode != 0:
        build_error_log.write_text(result.stdout or '', encoding='utf-8')
        output_tail = '\n'.join((result.stdout or '').splitlines()[-120:])
        raise RuntimeError(
            'Android Gradle build failed. The generated project was kept at '
            + normalize_fs_path(project_root)
            + '\nFull build log: '
            + normalize_fs_path(build_error_log)
            + ('\n\n' + output_tail if output_tail else '')
        )

    artifact_source = (
        project_root / 'app' / 'build' / 'outputs' / 'apk'
        / build_type / f'app-{build_type}.apk'
    )
    if not artifact_source.is_file():
        raise FileNotFoundError('Gradle completed but the expected APK was not found.')

    safe_game_name = sanitize_windows_file_name(
        normalized_metadata.get('gameName'),
        'EDGE-Game'
    )
    artifact_name = f'{safe_game_name}-Android-{build_type}.apk'
    artifact_path = output / artifact_name
    shutil.copy2(str(artifact_source), str(artifact_path))

    public_metadata = dict(normalized_metadata)
    public_metadata.update({
        'apk': artifact_name,
        'icon': icon_result,
        'toolchain': {
            'compileSdk': toolchain['compileSdk'],
            'targetSdk': toolchain['targetSdk'],
            'minSdk': toolchain['minSdk'],
            'gradleVersion': toolchain['gradleVersion'],
        },
    })
    (output / 'android-build-metadata.json').write_text(
        json.dumps(public_metadata, indent=2, ensure_ascii=False),
        encoding='utf-8'
    )
    (output / 'README.txt').write_text(
        _android_readme(normalized_metadata, artifact_name, toolchain),
        encoding='utf-8'
    )

    shutil.rmtree(project_root)
    if payload.exists():
        shutil.rmtree(payload)

    return {
        'success': True,
        'apkPath': normalize_fs_path(artifact_path),
        'apkName': artifact_name,
        'apkBytes': artifact_path.stat().st_size,
        'buildType': build_type,
        'applicationId': application_id,
        'installedApplicationId': normalized_metadata['installedApplicationId'],
        'versionCode': version_code,
        'versionName': normalized_metadata['versionName'],
        'compileSdk': toolchain['compileSdk'],
        'minSdk': toolchain['minSdk'],
        'projectRetained': False,
    }


def is_edge_project_root(path):
    try:
        return os.path.isfile(os.path.join(os.path.abspath(path), 'projectData.vv'))
    except Exception:
        return False


def is_protected_project_root_folder(path):
    try:
        full_path = os.path.abspath(path)
        if not os.path.isdir(full_path):
            return False
        parent_path = os.path.dirname(full_path)
        folder_name = os.path.basename(full_path).lower()
        return folder_name in REQUIRED_PROJECT_ROOT_FOLDERS and is_edge_project_root(parent_path)
    except Exception:
        return False


def normalize_fs_path(path):
    return os.path.abspath(path).replace('\\', '/')


def build_file_watch_snapshot(root_path):
    snapshot = {}
    safe_root = os.path.abspath(root_path)

    try:
        for current_root, dir_names, file_names in os.walk(safe_root):
            dir_names[:] = [name for name in dir_names if name not in WATCH_IGNORED_DIR_NAMES]
            for file_name in file_names:
                full_path = os.path.join(current_root, file_name)
                try:
                    stat_info = os.stat(full_path)
                except OSError:
                    continue

                mtime_ns = getattr(stat_info, 'st_mtime_ns', int(stat_info.st_mtime * 1_000_000_000))
                snapshot[normalize_fs_path(full_path)] = (mtime_ns, stat_info.st_size)
    except Exception:
        return snapshot

    return snapshot


def diff_file_watch_snapshots(previous_snapshot, current_snapshot):
    changes = []
    prev = previous_snapshot or {}
    curr = current_snapshot or {}

    for path, meta in curr.items():
        if path not in prev:
            changes.append({'type': 'created', 'path': path})
        elif prev[path] != meta:
            changes.append({'type': 'modified', 'path': path})

    for path in prev.keys():
        if path not in curr:
            changes.append({'type': 'deleted', 'path': path})

    return changes


class ProjectRequestHandler(http.server.SimpleHTTPRequestHandler):

    def end_headers(self):
        # Dev editor should always serve fresh files (avoid stale inspector/module cache).
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_HEAD(self):
        print(f"DEBUG: HEAD request for {self.path}")
        if self.path.startswith('/fs/read?path='):
            self.handle_fs_read(head_only=True)
        else:
            super().do_HEAD()

    def do_GET(self):
        print(f"DEBUG: GET request for {self.path}")
        # 1. FS API: List Directory
        if self.path.startswith('/fs/list?path='):
            self.handle_fs_list()
        # 1.5. FS API: List System Drives
        elif self.path.startswith('/fs/drives'):
            self.handle_fs_drives()
        elif self.path.startswith('/fs/special_dirs'):
            self.handle_fs_special_dirs()
        # 2. FS API: Read File
        elif self.path.startswith('/fs/read?path='):
            self.handle_fs_read()
        # 3. FS API: Import Script (serves as JS module)
        elif self.path.startswith('/fs/import?path='):
            self.handle_fs_import()
        # 4. FS API: Search
        elif self.path.startswith('/fs/search?'):
            self.handle_fs_search()
        # 5. FS API: Search Content (UUID)
        elif self.path.startswith('/fs/search_content?'):
            self.handle_fs_search_content()
        elif self.path.startswith('/api/asset_events'):
            self.handle_asset_events_stream()
        # 6. GAME ROUTE
        elif self.path.startswith('/game') or self.path.startswith('/game.html'):
            self.serve_game_html()
        elif self.path == '/api/health':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"status": "ok", "version": "v1.3_texture_binary_upload"}')
        elif self.path.startswith('/api/windows_build_template_status'):
            self.handle_windows_build_template_status()
        elif self.path.startswith('/api/android_build_toolchain_status'):
            self.handle_android_build_toolchain_status()
        elif self.path.startswith('/api/python/status'):
            self.handle_python_status()
        else:
            # Default behavior (serve editor files)
            super().do_GET()

    def do_POST(self):
        print(f"DEBUG: Received POST request for {self.path}")
        parsed_path = urllib.parse.urlparse(self.path).path.rstrip('/')
        if parsed_path == '/api/save':
            self.handle_save()
        elif parsed_path == '/api/prefab_package/preview':
            self.handle_prefab_package_preview()
        elif parsed_path == '/api/prefab_package/export':
            self.handle_prefab_package_export()
        elif parsed_path == '/api/prefab_package/inspect':
            self.handle_prefab_package_inspect()
        elif parsed_path == '/api/prefab_package/import':
            self.handle_prefab_package_import()
        elif parsed_path == '/api/asset_hierarchy/preview':
            self.handle_asset_hierarchy_preview()
        elif parsed_path == '/api/save_base64':
            self.handle_save_base64()
        elif parsed_path == '/api/save_binary':
            self.handle_save_binary()
        elif parsed_path == '/api/save_base64_chunk':
            self.handle_save_base64_chunk()
        elif parsed_path == '/api/create_folder':
            self.handle_create_folder()
        elif parsed_path == '/api/rename':
            self.handle_rename()
        elif parsed_path == '/api/copy':
            self.handle_copy()
        elif parsed_path == '/api/build_edgepack':
            self.handle_build_edgepack()
        elif parsed_path == '/api/create_web_build_launcher':
            self.handle_create_web_build_launcher()
        elif parsed_path == '/api/delete':
            self.handle_delete()
        elif parsed_path == '/api/show_in_explorer':
            self.handle_show_in_explorer()
        elif parsed_path == '/api/open_asset':
            self.handle_open_asset()
        elif parsed_path == '/api/repair_windows_build_template':
            self.handle_repair_windows_build_template()
        elif parsed_path == '/api/prepare_windows_build':
            self.handle_prepare_windows_build()
        elif parsed_path == '/api/edit_windows_executable_resources':
            self.handle_edit_windows_executable_resources()
        elif parsed_path == '/api/build_android_apk':
            self.handle_build_android_apk()
        elif parsed_path == '/api/python/compile':
            self.handle_python_compile()
        elif parsed_path == '/api/python/completion':
            self.handle_python_completion()
        elif parsed_path == '/api/python/signature_help':
            self.handle_python_signature_help()
        elif parsed_path == '/api/python/compile_project':
            self.handle_python_compile_project()
        elif parsed_path == '/api/python/compile_project_stream':
            self.handle_python_compile_project_stream()
        elif parsed_path == '/api/health':
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"status": "ok", "version": "v1.3_texture_binary_upload"}')
        else:
            self.send_error(404, f"API Endpoint not found: {parsed_path} (Original: {self.path})")

    def get_query_param(self, param):
        query = urllib.parse.urlparse(self.path).query
        params = urllib.parse.parse_qs(query)
        return params.get(param, [None])[0]

    def send_json(self, payload, status_code=200):
        self.send_response(status_code)
        self.send_header('Content-type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode('utf-8'))

    def read_json_body(self):
        content_length = int(self.headers.get('Content-Length', '0') or 0)
        post_data = self.rfile.read(content_length) if content_length > 0 else b'{}'
        return json.loads(post_data.decode('utf-8'))

    def handle_python_status(self):
        try:
            source_path = self.get_query_param('path')
            asset_id = self.get_query_param('id') or ''
            if not source_path and not asset_id:
                self.send_error(400, 'path or id is required')
                return
            self.send_json(get_asset_status(source_path, asset_id))
        except Exception as error:
            self.send_json({'status': 'error', 'error': str(error)}, 500)

    def handle_python_compile(self):
        try:
            data = self.read_json_body()
            source_path = data.get('path')
            if not source_path:
                self.send_json({'status': 'error', 'error': 'path is required'}, 400)
                return
            self.send_json(compile_python_asset(source_path, force=True))
        except Exception as error:
            self.send_json({'status': 'error', 'error': str(error)}, 500)

    def handle_python_completion(self):
        try:
            data = self.read_json_body()
            items = _python_language_server.complete(
                data.get('projectRoot', ''), data.get('path', ''),
                str(data.get('content', '')),
                int(data.get('line', 0)), int(data.get('character', 0))
            )
            self.send_json({'items': items})
        except ValueError as error:
            self.send_json({'error': str(error)}, 400)
        except Exception as error:
            self.send_json({'error': str(error)}, 500)

    def handle_python_signature_help(self):
        try:
            data = self.read_json_body()
            result = _python_language_server.signature_help(
                data.get('projectRoot', ''), data.get('path', ''),
                str(data.get('content', '')),
                int(data.get('line', 0)), int(data.get('character', 0))
            )
            self.send_json(result or {'signatures': []})
        except ValueError as error:
            self.send_json({'error': str(error)}, 400)
        except Exception as error:
            self.send_json({'error': str(error)}, 500)

    def handle_python_compile_project(self):
        try:
            data = self.read_json_body()
            project_root = data.get('projectRoot') or data.get('path')
            if not project_root:
                self.send_json({'status': 'error', 'error': 'projectRoot is required'}, 400)
                return
            result = compile_project_python_assets(project_root)
            self.send_json(result, 200 if result.get('status') == 'compiled' else 422)
        except Exception as error:
            self.send_json({'status': 'error', 'error': str(error)}, 500)

    def handle_python_compile_project_stream(self):
        try:
            data = self.read_json_body()
        except Exception as error:
            self.send_json({'status': 'error', 'error': str(error)}, 400)
            return
        project_root = data.get('projectRoot') or data.get('path')
        if not project_root:
            self.send_json({'status': 'error', 'error': 'projectRoot is required'}, 400)
            return

        self.send_response(200)
        self.send_header('Content-Type', 'application/x-ndjson; charset=utf-8')
        self.end_headers()

        def emit(event):
            self.wfile.write((json.dumps(event) + '\n').encode('utf-8'))
            self.wfile.flush()

        try:
            result = compile_project_python_assets(
                project_root,
                on_progress=lambda progress: emit({'event': 'progress', **progress})
            )
            emit({'event': 'done', 'result': result})
        except (BrokenPipeError, ConnectionResetError):
            # The editor stopped reading after the Play request was cancelled.
            return
        except Exception as error:
            try:
                emit({'event': 'error', 'error': str(error)})
            except (BrokenPipeError, ConnectionResetError):
                pass

    def handle_open_asset(self):
        allowed_asset_extensions = {
            '.js', '.py',
            '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tga', '.svg', '.avif', '.hdr', '.exr',
            '.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac', '.opus', '.weba',
            '.mp4', '.webm', '.ogv', '.m4v', '.mov'
        }
        try:
            data = self.read_json_body()
            asset_path = Path(data.get('path') or '').expanduser().resolve()
            program_path = str(data.get('programPath') or '').strip()
            if not asset_path.is_file():
                self.send_json({'error': 'Asset file does not exist.'}, 404)
                return
            if asset_path.suffix.lower() not in allowed_asset_extensions:
                self.send_json({'error': 'This asset type cannot be opened externally.'}, 400)
                return
            if not any(is_edge_project_root(parent) for parent in [asset_path.parent, *asset_path.parents]):
                self.send_json({'error': 'Asset must belong to an EDGE project.'}, 403)
                return

            if program_path:
                executable_path = Path(program_path).expanduser().resolve()
                if not executable_path.is_file() or executable_path.suffix.lower() != '.exe':
                    self.send_json({'error': 'Selected application must be an existing .exe file.'}, 400)
                    return
                subprocess.Popen([str(executable_path), str(asset_path)], cwd=str(executable_path.parent), shell=False)
                self.send_json({'openedWith': normalize_fs_path(executable_path)})
                return

            if os.name == 'nt':
                os.startfile(str(asset_path))
            elif sys.platform == 'darwin':
                subprocess.Popen(['open', str(asset_path)], shell=False)
            else:
                subprocess.Popen(['xdg-open', str(asset_path)], shell=False)
            self.send_json({'openedWith': 'system-default'})
        except Exception as error:
            self.send_json({'error': str(error)}, 500)

    def handle_fs_list(self):
        path = self.get_query_param('path')
        if not path: 
            path = os.getcwd() # Default to current dir
        
        try:
            # Normalize path
            path = os.path.abspath(path)
            
            items = []
            if os.path.isdir(path):
                for name in os.listdir(path):
                    full_path = os.path.join(path, name)
                    items.append({
                        'name': name,
                        'isDir': os.path.isdir(full_path),
                        'path': full_path
                    })
            
            # Sort: Directories first
            items.sort(key=lambda x: (not x['isDir'], x['name'].lower()))

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            self.end_headers()
            self.wfile.write(json.dumps({'path': path, 'items': items}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_drives(self):
        try:
            drives = []

            if os.name == 'nt':
                kernel32 = ctypes.windll.kernel32
                for letter in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
                    drive_root = f'{letter}:/'
                    if os.path.exists(drive_root):
                        volume_label_buf = ctypes.create_unicode_buffer(261)
                        file_system_name_buf = ctypes.create_unicode_buffer(261)
                        serial_num = ctypes.c_ulong()
                        max_component_len = ctypes.c_ulong()
                        file_system_flags = ctypes.c_ulong()

                        label = ''
                        ok = kernel32.GetVolumeInformationW(
                            ctypes.c_wchar_p(drive_root),
                            volume_label_buf,
                            len(volume_label_buf),
                            ctypes.byref(serial_num),
                            ctypes.byref(max_component_len),
                            ctypes.byref(file_system_flags),
                            file_system_name_buf,
                            len(file_system_name_buf)
                        )
                        if ok:
                            label = (volume_label_buf.value or '').strip()

                        display_name = f'{label} ({letter}:)' if label else f'Local Disk ({letter}:)'
                        drives.append({
                            'name': display_name,
                            'path': drive_root,
                            'letter': letter
                        })
            else:
                drives.append({
                    'name': 'Root (/)',
                    'path': '/'
                })

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': drives}).encode())
        except Exception as e:
            self.send_error(500, str(e))


    def handle_fs_special_dirs(self):
        try:
            items = []
            home_path = Path.home()

            def add_if_exists(label, candidate_path):
                if not candidate_path:
                    return
                try:
                    resolved = Path(candidate_path).expanduser()
                except Exception:
                    return
                if resolved.exists() and resolved.is_dir():
                    items.append({
                        'name': label,
                        'path': str(resolved)
                    })

            if os.name == 'nt':
                shell32 = ctypes.windll.shell32

                def add_known_folder(label, csidl):
                    buffer = ctypes.create_unicode_buffer(260)
                    if shell32.SHGetFolderPathW(None, csidl, None, 0, buffer) == 0:
                        add_if_exists(label, buffer.value)

                add_known_folder('Desktop', 0x0010)
                add_known_folder('Documents', 0x0005)
            else:
                xdg_dirs = {}
                user_dirs_file = home_path / '.config' / 'user-dirs.dirs'
                if user_dirs_file.exists():
                    try:
                        with open(user_dirs_file, 'r', encoding='utf-8', errors='ignore') as handle:
                            for raw_line in handle:
                                line = raw_line.strip()
                                if not line or line.startswith('#') or '=' not in line:
                                    continue
                                key, value = line.split('=', 1)
                                key = key.strip()
                                value = value.strip().strip('"')
                                value = value.replace('$HOME', str(home_path))
                                xdg_dirs[key] = value
                    except Exception:
                        xdg_dirs = {}

                add_if_exists('Desktop', xdg_dirs.get('XDG_DESKTOP_DIR') or (home_path / 'Desktop'))
                add_if_exists('Documents', xdg_dirs.get('XDG_DOCUMENTS_DIR') or (home_path / 'Documents'))

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': items}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_search(self):
        query = self.get_query_param('query')
        root_path = self.get_query_param('root')
        if not root_path:
            root_path = os.getcwd()
        
        if not query:
            self.send_error(400, "Query parameter is required")
            return
        
        try:
            root_path = os.path.abspath(root_path)
            results = []
            query = query.lower()

            for root, dirs, files in os.walk(root_path):
                # Filter directories (in-place modification of dirs to skip them)
                dirs[:] = [d for d in dirs if not (d.startswith('.') or d in ['node_modules', '.git', 'engine', '.gemini'])]
                
                for name in files:
                    if name.startswith('.') or name in ['projectData.vv', 'gameController.json']:
                        continue
                    
                    if query in name.lower():
                        full_path = os.path.join(root, name)
                        results.append({
                            'name': name,
                            'isDir': False,
                            'path': full_path
                        })

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': results}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_search_content(self):
        query = self.get_query_param('query')
        root_path = self.get_query_param('root')
        if not root_path:
            root_path = os.getcwd()

        if not query:
            self.send_error(400, "Query parameter is required")
            return

        try:
            root_path = os.path.abspath(root_path)
            results = []
            
            # Simple content search in text-based asset files
            # We limit extensions to avoid reading huge binaries
            allowed_extensions = {'.mat', '.model', '.json', '.vv'}

            for root, dirs, files in os.walk(root_path):
                # Filter directories
                dirs[:] = [d for d in dirs if not (d.startswith('.') or d in ['node_modules', '.git', 'engine', '.gemini'])]

                for name in files:
                    ext = os.path.splitext(name)[1].lower()
                    if ext in allowed_extensions:
                        full_path = os.path.join(root, name)
                        try:
                            # Read file content efficiently (maybe limit size?)
                            # For now, just read distinct text files
                            with open(full_path, 'r', encoding='utf-8', errors='ignore') as f:
                                content = f.read()
                                if query in content:
                                    results.append({
                                        'name': name,
                                        'isDir': False,
                                        'path': full_path
                                    })
                                    # Optimization: If searching for UUID, maybe stop at first match?
                                    # But user might want to find duplicates. Let's return all.
                        except Exception:
                            continue # Skip unreadable files

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'items': results}).encode())
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_read(self, head_only=False):
        path = self.get_query_param('path')
        if not path or not os.path.exists(path):
            self.send_error(404, "File not found")
            return
            
        try:
            mime_type, _ = mimetypes.guess_type(path)
            if mime_type is None:
                mime_type = 'application/octet-stream'
            file_size = os.path.getsize(path)
            range_header = self.headers.get('Range')
            start = 0
            end = file_size - 1
            status_code = 200

            if range_header and range_header.startswith('bytes='):
                try:
                    requested_range = range_header.split('=', 1)[1].split(',', 1)[0].strip()
                    start_str, end_str = requested_range.split('-', 1)

                    if start_str == '':
                        # Suffix-byte-range-spec: bytes=-N (last N bytes)
                        suffix_length = int(end_str)
                        if suffix_length <= 0:
                            raise ValueError('Invalid suffix range')
                        start = max(file_size - suffix_length, 0)
                    else:
                        start = int(start_str)
                        if end_str != '':
                            end = int(end_str)

                    if start < 0 or start >= file_size:
                        raise ValueError('Range start out of bounds')

                    end = min(end, file_size - 1)
                    if end < start:
                        raise ValueError('Invalid range bounds')

                    status_code = 206
                except Exception:
                    self.send_response(416)
                    self.send_header('Content-Range', f'bytes */{file_size}')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Accept-Ranges', 'bytes')
                    self.end_headers()
                    return

            content_length = (end - start) + 1 if file_size > 0 else 0

            self.send_response(status_code)
            self.send_header('Content-type', mime_type)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(content_length))
            if status_code == 206:
                self.send_header('Content-Range', f'bytes {start}-{end}/{file_size}')
            self.end_headers()

            if head_only:
                return

            with open(path, 'rb') as f:
                if start > 0:
                    f.seek(start)
                remaining = content_length
                chunk_size = 64 * 1024
                while remaining > 0:
                    data = f.read(min(chunk_size, remaining))
                    if not data:
                        break
                    self.wfile.write(data)
                    remaining -= len(data)
        except Exception as e:
            self.send_error(500, str(e))

    def handle_fs_import(self):
        path = self.get_query_param('path')
        if not path or not os.path.exists(path):
            self.send_error(404, "File not found")
            return
            
        try:
            with open(path, 'rb') as f:
                content = f.read()
                
            self.send_response(200)
            self.send_header('Content-type', 'application/javascript')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, str(e))

    def serve_game_html(self):
        try:
            path = os.path.join(os.getcwd(), 'game.html')
            if not os.path.exists(path):
                 self.send_error(404, "game.html not found")
                 return

            with open(path, 'rb') as f:
                content = f.read()

            self.send_response(200)
            self.send_header('Content-type', 'text/html')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, str(e))

    def handle_asset_hierarchy_preview(self):
        try:
            data = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
            self.send_json(collect_asset_dependencies(data['projectRoot'], data['assetPath']))
        except (KeyError, ValueError, OSError) as error:
            self.send_json({'error': str(error)}, 400)

    def handle_prefab_package_preview(self):
        try:
            data = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
            graph = collect_asset_dependencies(data['projectRoot'], data['prefabPath'])
            if not graph['root'].lower().endswith('.prefab'):
                raise ValueError('The selected asset is not a prefab.')
            mappings = read_project_input_mappings(data['projectRoot'])
            graph['inputMappingCount'] = sum(len(group) for group in mappings.values())
            self.send_json(graph)
        except (KeyError, ValueError, OSError) as error:
            self.send_json({'error': str(error)}, 400)

    def handle_prefab_package_export(self):
        try:
            data = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
            payload = build_prefab_package(
                data['projectRoot'], data['prefabPath'], data['selectedPaths'])
            saved_path = write_prefab_package(data['outputPath'], payload, data.get('overwrite'))
            self.send_json({'path': saved_path, 'assetCount': len(data['selectedPaths'])})
        except FileExistsError as error:
            self.send_json({'error': str(error)}, 409)
        except (KeyError, ValueError, OSError) as error:
            self.send_json({'error': str(error)}, 400)

    def handle_prefab_package_inspect(self):
        try:
            project_root = self.get_query_param('projectRoot')
            payload = self.rfile.read(int(self.headers.get('Content-Length', '0')))
            self.send_json(inspect_prefab_package(project_root, payload))
        except (KeyError, ValueError, OSError, zipfile.BadZipFile) as error:
            self.send_json({'error': str(error)}, 400)

    def handle_prefab_package_import(self):
        try:
            project_root = self.get_query_param('projectRoot')
            overwrite = self.get_query_param('overwrite') == 'true'
            payload = self.rfile.read(int(self.headers.get('Content-Length', '0')))
            result = import_prefab_package(project_root, payload, overwrite)
            for relative in result['assets']:
                if relative.lower().endswith('.py'):
                    compile_python_asset(str(Path(project_root) / relative), force=True)
            self.send_json(result)
        except FileExistsError as error:
            self.send_json({'error': str(error)}, 409)
        except (KeyError, ValueError, OSError, zipfile.BadZipFile) as error:
            self.send_json({'error': str(error)}, 400)

    def handle_save(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content = data.get('content')

            if not file_path or content is None:
                self.send_response(400)
                self.end_headers()
                return

            # Allow absolute paths now!
            full_path = os.path.abspath(file_path)
            target_dir = os.path.dirname(full_path)
            os.makedirs(target_dir, exist_ok=True)

            # Write complete asset contents before replacing the destination. This
            # prevents file watchers and readers from observing a half-written JSON
            # document while an imported asset is being replaced.
            temp_fd, temp_path = tempfile.mkstemp(prefix='.edge-save-', suffix='.tmp', dir=target_dir)
            try:
                with os.fdopen(temp_fd, 'w', encoding='utf-8') as f:
                    f.write(content)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(temp_path, full_path)
            except Exception:
                try:
                    os.close(temp_fd)
                except OSError:
                    pass
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
                raise

            payload = {'status': 'success', 'path': full_path}
            if Path(full_path).suffix.lower() == '.py':
                payload['compilation'] = compile_python_asset(full_path, force=True)
            self.send_json(payload)
            print(f"Saved: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_base64(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content_base64 = data.get('contentBase64')

            if not file_path or content_base64 is None:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            binary_data = base64.b64decode(content_base64)
            with open(full_path, 'wb') as f:
                f.write(binary_data)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Saved binary: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_base64_chunk(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            file_path = data.get('path')
            content_base64_chunk = data.get('contentBase64Chunk')
            append = bool(data.get('append', False))

            if not file_path or content_base64_chunk is None:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            binary_data = base64.b64decode(content_base64_chunk)
            write_mode = 'ab' if append else 'wb'
            with open(full_path, write_mode) as f:
                f.write(binary_data)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path, 'append': append}).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_save_binary(self):
        try:
            parsed = urllib.parse.urlparse(self.path)
            query_params = urllib.parse.parse_qs(parsed.query or '')
            file_path = query_params.get('path', [None])[0] or self.headers.get('X-File-Path')
            content_length = int(self.headers.get('Content-Length', '0') or 0)

            if not file_path or content_length <= 0:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(file_path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)

            remaining = content_length
            with open(full_path, 'wb') as f:
                while remaining > 0:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        break
                    f.write(chunk)
                    remaining -= len(chunk)

            if remaining > 0:
                raise IOError(f"Incomplete upload. Missing {remaining} bytes")

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Saved binary stream: {full_path}")
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_copy(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            src_path = data.get('sourcePath')
            dst_path = data.get('destinationPath')
            regenerate_asset_uuids = data.get('regenerateAssetUUIDs') is True

            if not src_path or not dst_path:
                self.send_response(400)
                self.end_headers()
                return

            src_full_path = os.path.abspath(src_path)
            dst_full_path = os.path.abspath(dst_path)

            if os.path.isdir(src_full_path):
                shutil.copytree(str(src_full_path), str(dst_full_path))
            else:
                shutil.copy2(str(src_full_path), str(dst_full_path))

            regenerated_uuid_files = []
            if regenerate_asset_uuids:
                regenerated_uuid_files = regenerate_copied_asset_uuids(dst_full_path)

            compilation = None
            if os.path.isdir(dst_full_path):
                python_files = sorted(Path(dst_full_path).rglob('*.py'))
                if python_files:
                    compilation = [compile_python_asset(path, force=True) for path in python_files]
            elif Path(dst_full_path).suffix.lower() == '.py':
                compilation = compile_python_asset(dst_full_path, force=True)

            payload = {'status': 'success', 'sourcePath': src_full_path, 'destinationPath': dst_full_path}
            if regenerate_asset_uuids:
                payload['regeneratedUUIDFiles'] = regenerated_uuid_files
            if compilation is not None:
                payload['compilation'] = compilation
            self.send_json(payload)
            print(f"Copied: {src_full_path} -> {dst_full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_build_edgepack(self):
        try:
            data = self.read_json_body()
            project_root = data.get('projectRoot')
            destination_path = data.get('destinationPath')
            xor_key = data.get('xorKey')

            if not project_root or not destination_path or not xor_key:
                self.send_json({
                    'status': 'error',
                    'error': 'projectRoot, destinationPath, and xorKey are required.'
                }, 400)
                return

            result = build_edgepack(project_root, destination_path, xor_key)
            self.send_json(result)
            print(
                f"Built EDGE pack: {result['path']} "
                f"({result['fileCount']} files, {result['packageBytes']} bytes)"
            )
        except Exception as e:
            self.send_json({'status': 'error', 'error': str(e)}, 500)

    def handle_create_web_build_launcher(self):
        try:
            data = self.read_json_body()
            build_root = data.get('buildRoot')
            game_name = data.get('gameName')
            icon_path = data.get('iconPath')

            if not build_root or not game_name or not icon_path:
                self.send_json({
                    'status': 'error',
                    'error': 'buildRoot, gameName, and iconPath are required.'
                }, 400)
                return

            icon_full_path = Path(icon_path).resolve()
            if not icon_full_path.is_file():
                self.send_json({'status': 'error', 'error': 'Icon file does not exist.'}, 400)
                return
            if icon_full_path.suffix.lower() not in {'.ico', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg'}:
                self.send_json({'status': 'error', 'error': 'Unsupported icon file type.'}, 400)
                return

            result = create_web_build_launcher_executable(build_root, game_name, icon_full_path)
            self.send_json(result)
        except Exception as e:
            self.send_json({'status': 'error', 'error': str(e)}, 500)

    def handle_rename(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            old_path = data.get('oldPath')
            new_path = data.get('newPath')

            if not old_path or not new_path:
                self.send_response(400)
                self.end_headers()
                return

            old_full_path = os.path.abspath(old_path)
            new_full_path = os.path.abspath(new_path)

            if is_protected_project_root_folder(old_full_path):
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b'Cannot rename default project folders. These folders are required by the engine.')
                return

            os.rename(old_full_path, new_full_path)

            python_asset = None
            if Path(old_full_path).suffix.lower() == '.py' and Path(new_full_path).suffix.lower() == '.py':
                python_asset = rename_python_asset(old_full_path, new_full_path)

            payload = {'status': 'success', 'oldPath': old_full_path, 'newPath': new_full_path}
            if python_asset:
                payload['pythonAsset'] = python_asset
            self.send_json(payload)
            print(f"Renamed: {old_full_path} -> {new_full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_create_folder(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            folder_path = data.get('path')

            if not folder_path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(folder_path)
            if os.path.isdir(full_path):
                self.send_json({
                    'status': 'success',
                    'path': full_path,
                    'alreadyExists': True,
                })
                return
            if os.path.exists(full_path):
                self.send_response(409)
                self.send_header('Content-type', 'text/plain; charset=utf-8')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(b'A folder or file with this name already exists.')
                return

            os.makedirs(full_path, exist_ok=False)

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Created folder: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_delete(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            path = data.get('path')

            if not path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(path)

            if is_protected_project_root_folder(full_path):
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b'Cannot delete default project folders. These folders are required by the engine.')
                return

            if Path(full_path).suffix.lower() == '.py':
                delete_python_asset(full_path)

            if os.path.isdir(full_path):
                shutil.rmtree(full_path)
            elif os.path.isfile(full_path):
                os.remove(full_path)
            else:
                self.send_error(404, "File/Folder not found")
                return

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success', 'path': full_path}).encode())
            print(f"Deleted: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_windows_build_template_status(self):
        try:
            electron_dist_dir = get_electron_dist_dir()
            payload = {
                'ready': windows_build_template_is_ready(),
                'templatePath': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR),
                'templateRoot': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_DIR),
                'localElectronRuntimeReady': (electron_dist_dir / 'electron.exe').is_file(),
                'localElectronRuntimePath': normalize_fs_path(electron_dist_dir)
            }
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(payload).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_android_build_toolchain_status(self):
        try:
            self.send_json(get_android_build_toolchain_status())
        except Exception as e:
            self.send_json({'ready': False, 'error': str(e)}, status_code=500)

    def handle_build_android_apk(self):
        try:
            content_length = int(self.headers.get('Content-Length') or 0)
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            payload_root = data.get('payloadRoot')
            output_root = data.get('outputRoot')
            metadata = data.get('metadata') if isinstance(data.get('metadata'), dict) else {}
            signing = data.get('signing') if isinstance(data.get('signing'), dict) else {}
            icon_path = str(data.get('iconPath') or '').strip()

            if not payload_root or not output_root:
                self.send_json(
                    {'success': False, 'error': 'payloadRoot and outputRoot are required.'},
                    status_code=400
                )
                return

            result = build_android_apk(
                payload_root,
                output_root,
                metadata,
                icon_source_path=icon_path or None,
                signing=signing,
            )
            self.send_json(result)
        except (ValueError, FileNotFoundError) as e:
            self.send_json({'success': False, 'error': str(e)}, status_code=400)
        except subprocess.TimeoutExpired:
            self.send_json({
                'success': False,
                'error': 'Android build exceeded the 30 minute timeout. The staging project was kept for diagnostics.'
            }, status_code=504)
        except Exception as e:
            self.send_json({'success': False, 'error': str(e)}, status_code=500)

    def handle_repair_windows_build_template(self):
        try:
            template_info = ensure_windows_build_template(repair=True)
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(template_info).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_prepare_windows_build(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            output_root = data.get('outputRoot')
            game_name = sanitize_windows_file_name(data.get('gameName'), 'EDGE Game')
            icon_path = data.get('iconPath') or ''
            repair_template = data.get('repairTemplate') is not False

            if not output_root:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(b'outputRoot is required.')
                return

            if icon_path:
                icon_full_path = Path(icon_path).resolve()
                if not icon_full_path.is_file():
                    self.send_response(400)
                    self.end_headers()
                    self.wfile.write(b'Icon file does not exist.')
                    return
                if icon_full_path.suffix.lower() not in {'.ico', '.png', '.jpg', '.jpeg'}:
                    self.send_response(400)
                    self.end_headers()
                    self.wfile.write(b'Icon must be .ico, .png, .jpg, or .jpeg.')
                    return
                icon_path = str(icon_full_path)

            metadata = data.get('metadata') if isinstance(data.get('metadata'), dict) else {}
            metadata.update({
                'gameName': game_name,
                'version': str(data.get('version') or metadata.get('version') or '1.0.0'),
                'author': str(data.get('author') or metadata.get('author') or ''),
                'description': str(data.get('description') or metadata.get('description') or ''),
                'fullscreen': bool(data.get('fullscreen')),
                'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                'windowsBuildTemplatePath': normalize_fs_path(WINDOWS_BUILD_TEMPLATE_RUNTIME_DIR)
            })

            result = copy_windows_template_to_output(
                Path(output_root),
                game_name,
                metadata,
                icon_source_path=icon_path or None,
                repair_template=repair_template
            )

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(result).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_edit_windows_executable_resources(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            exe_path = data.get('exePath')
            icon_path = data.get('iconPath') or ''
            metadata = data.get('metadata') if isinstance(data.get('metadata'), dict) else {}

            if not exe_path:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(b'exePath is required.')
                return

            exe_full_path = Path(exe_path).resolve()
            if not exe_full_path.is_file():
                self.send_response(404)
                self.end_headers()
                self.wfile.write(b'Executable file does not exist.')
                return

            icon_full_path = None
            if icon_path:
                icon_full_path = Path(icon_path).resolve()
                if not icon_full_path.is_file():
                    self.send_response(400)
                    self.end_headers()
                    self.wfile.write(b'Icon file does not exist.')
                    return

            result = try_edit_windows_executable_resources(
                exe_full_path,
                metadata,
                icon_source_path=str(icon_full_path) if icon_full_path else None
            )

            status = 200 if result.get('success') else 500
            self.send_response(status)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(result).encode())
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def handle_show_in_explorer(self):
        try:
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            path = data.get('path')
            if not path:
                self.send_response(400)
                self.end_headers()
                return

            full_path = os.path.abspath(path)
            if not os.path.exists(full_path):
                self.send_error(404, "File/Folder not found")
                return

            notify_windows_shell_item_changed(full_path)

            # Open explorer with file selected
            # /select, ensures it opens the parent folder and highlights the file
            subprocess.run(['explorer', '/select,', os.path.normpath(full_path)])

            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'success'}).encode())
            print(f"Show in explorer: {full_path}")

        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def _write_sse_event(self, event_name, payload):
        data = json.dumps(payload, separators=(',', ':'))
        self.wfile.write(f"event: {event_name}\n".encode('utf-8'))
        self.wfile.write(f"data: {data}\n\n".encode('utf-8'))
        self.wfile.flush()

    def handle_asset_events_stream(self):
        root = self.get_query_param('root')
        if not root:
            self.send_error(400, "Missing required 'root' query parameter")
            return

        root_abs = os.path.abspath(root)
        if not os.path.isdir(root_abs):
            self.send_error(400, f"Invalid root path: {root}")
            return

        interval_ms_raw = self.get_query_param('intervalMs')
        try:
            interval_ms = int(interval_ms_raw) if interval_ms_raw is not None else 450
        except Exception:
            interval_ms = 450
        interval_ms = max(150, min(5000, interval_ms))
        interval_seconds = interval_ms / 1000.0

        self.send_response(200)
        self.send_header('Content-type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Connection', 'keep-alive')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()

        normalized_root = normalize_fs_path(root_abs)
        previous_snapshot = build_file_watch_snapshot(normalized_root)
        keepalive_deadline = time.time() + 15.0

        try:
            self._write_sse_event('ready', {
                'root': normalized_root,
                'timestamp': int(time.time() * 1000),
                'initialCount': len(previous_snapshot)
            })
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            return

        while True:
            time.sleep(interval_seconds)

            current_snapshot = build_file_watch_snapshot(normalized_root)
            changes = diff_file_watch_snapshots(previous_snapshot, current_snapshot)
            previous_snapshot = current_snapshot

            if changes:
                payload = {
                    'root': normalized_root,
                    'timestamp': int(time.time() * 1000),
                    'changes': changes
                }
                try:
                    self._write_sse_event('asset-change-batch', payload)
                except (BrokenPipeError, ConnectionResetError):
                    break
                except Exception:
                    break
            else:
                now = time.time()
                if now >= keepalive_deadline:
                    try:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError):
                        break
                    except Exception:
                        break
                    keepalive_deadline = now + 15.0

class ThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    print(f"Starting UNRESTRICTED Game Engine Server at http://localhost:{PORT}")
    with ThreadingTCPServer(("", PORT), ProjectRequestHandler) as httpd:
        httpd.serve_forever()


