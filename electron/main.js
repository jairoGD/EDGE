const { app, BrowserWindow, dialog, Menu, ipcMain, nativeImage } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const originalFs = require('original-fs');

const SERVER_URL = process.env.EDGE_ENGINE_URL || 'http://127.0.0.1:8080';
const SERVER_HEALTH_PATH = '/api/health';
const SERVER_START_TIMEOUT_MS = 25000;
const ICON_RELATIVE_PATH = path.join('engine', 'editor', 'ui', 'icons', 'edge.png');
const WINDOWS_TEMPLATE_RESOURCE_PATH = path.join('windows-build-template', 'win-unpacked');
const DEVELOPMENT_PYTHON_RELATIVE_PATH = path.join('vendor', 'python', 'win-x64', 'python.exe');
const PACKAGED_PYTHON_RELATIVE_PATH = path.join('python-runtime', 'python.exe');

let mainWindow = null;
let serverProcess = null;
let serverManagedByElectron = false;
let packagedRuntimeRootDir = null;
const windowedBoundsByWindow = new WeakMap();

app.commandLine.appendSwitch('disable-http-cache');

function normalizeDisplayMode(mode) {
    const normalized = String(mode || '').trim().toLowerCase();
    if (normalized === 'fullscreen') return 'fullscreen';
    if (normalized === 'borderless') return 'borderless';
    return 'windowed';
}

function applyNativeDisplayMode(windowRef, requestedMode) {
    if (!windowRef || windowRef.isDestroyed()) {
        return { success: false, mode: normalizeDisplayMode(requestedMode), reason: 'window-unavailable' };
    }

    const mode = normalizeDisplayMode(requestedMode);
    const wasFullscreen = windowRef.isFullScreen();
    if (mode === 'fullscreen') {
        if (!wasFullscreen) {
            windowedBoundsByWindow.set(windowRef, windowRef.getNormalBounds());
            windowRef.setFullScreen(true);
        }
        return { success: true, mode };
    }

    const applyWindowedState = () => {
        if (!windowRef || windowRef.isDestroyed()) return;
        if (mode === 'borderless') {
            windowRef.maximize();
            return;
        }
        if (windowRef.isMaximized()) windowRef.unmaximize();
        const bounds = windowedBoundsByWindow.get(windowRef) || windowRef.getNormalBounds();
        if (bounds) windowRef.setBounds(bounds);
    };

    if (wasFullscreen) windowRef.once('leave-full-screen', applyWindowedState);
    windowRef.setFullScreen(false);
    if (!wasFullscreen) applyWindowedState();
    return { success: true, mode };
}

ipcMain.handle('edge-host:set-display-mode', (event, mode) => (
    applyNativeDisplayMode(BrowserWindow.fromWebContents(event.sender), mode)
));

function sanitizeSavePathSegment(value, fallback = 'edge-game') {
    const sanitized = String(value || '').trim()
        .replace(/\.save$/i, '')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return sanitized || fallback;
}

function resolveHostedSaveFilePath(request = {}) {
    const location = String(request.location || 'user').trim().toLowerCase();
    const namespace = sanitizeSavePathSegment(request.namespace, 'edge-game');
    let directory = '';

    if (location === 'user') {
        directory = path.join(app.getPath('appData'), 'EDGE Games', namespace, 'saves');
    } else if (location === 'executable') {
        directory = path.dirname(process.execPath);
    } else if (location === 'project') {
        const projectRoot = String(request.projectRoot || '').trim();
        if (!projectRoot) throw new Error('Project save location requires a project root.');
        directory = path.join(path.resolve(projectRoot), 'saves');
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

ipcMain.handle('edge-host:write-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveHostedSaveFilePath(request);
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(filePath, String(request.content || ''), 'utf8');
        return { ok: true, path: filePath };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

ipcMain.handle('edge-host:read-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveHostedSaveFilePath(request);
        const content = await fs.promises.readFile(filePath, 'utf8');
        return { ok: true, path: filePath, content };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

const PACKAGED_RUNTIME_ITEMS = [
    'index.html',
    'game.html',
    'editor-main.js',
    'editor-orchestrator.js',
    'server.py',
    'requirements-editor.txt',
    path.join('engine'),
    path.join('Documentation', 'types'),
    path.join('Documentation', 'site', 'docs', '.vitepress', 'dist')
];
const PACKAGED_RUNTIME_REVISION = 'android-kotlin-v1-embedded-python-v1-windows-electron-repair-v2-scene-profiles-v1-script-monaco-pyright-v1-external-windows-template-asset-hierarchy-delete';

function copyDirectoryRecursive(sourceDir, targetDir) {
    fs.mkdirSync(targetDir, { recursive: true });
    const entries = fs.readdirSync(sourceDir, { withFileTypes: true });

    for (const entry of entries) {
        const sourcePath = path.join(sourceDir, entry.name);
        const targetPath = path.join(targetDir, entry.name);

        if (entry.isDirectory()) {
            copyDirectoryRecursive(sourcePath, targetPath);
            continue;
        }

        if (!entry.isFile()) continue;
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.copyFileSync(sourcePath, targetPath);
    }
}

function copyRuntimeItemIfExists(sourceRootDir, targetRootDir, relativePath) {
    const sourcePath = path.join(sourceRootDir, relativePath);
    if (!fs.existsSync(sourcePath)) return;

    const targetPath = path.join(targetRootDir, relativePath);
    const stats = fs.statSync(sourcePath);

    if (stats.isDirectory()) {
        copyDirectoryRecursive(sourcePath, targetPath);
        return;
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourcePath, targetPath);
}

function ensurePackagedRuntimeReady() {
    if (!app.isPackaged) return path.resolve(__dirname, '..');
    if (packagedRuntimeRootDir) return packagedRuntimeRootDir;

    const runtimeRootDir = path.join(app.getPath('userData'), 'runtime');
    const runtimeVersionMarker = path.join(runtimeRootDir, '.runtime-version');
    const expectedVersion = `${String(app.getVersion() || '0')}:${PACKAGED_RUNTIME_REVISION}`;

    let hasValidRuntime = false;
    try {
        hasValidRuntime = fs.existsSync(path.join(runtimeRootDir, 'server.py'))
            && fs.existsSync(runtimeVersionMarker)
            && fs.readFileSync(runtimeVersionMarker, 'utf8').trim() === expectedVersion;
    } catch {
        hasValidRuntime = false;
    }

    if (!hasValidRuntime) {
        fs.rmSync(runtimeRootDir, { recursive: true, force: true });
        fs.mkdirSync(runtimeRootDir, { recursive: true });

        const packagedSourceRootDir = app.getAppPath();
        for (const relativePath of PACKAGED_RUNTIME_ITEMS) {
            copyRuntimeItemIfExists(packagedSourceRootDir, runtimeRootDir, relativePath);
        }

        const windowsTemplate = path.join(process.resourcesPath, WINDOWS_TEMPLATE_RESOURCE_PATH);
        if (originalFs.existsSync(windowsTemplate)) {
            // Copy the export template's own ASAR as a regular file.
            originalFs.cpSync(windowsTemplate, path.join(runtimeRootDir, 'engine', WINDOWS_TEMPLATE_RESOURCE_PATH), {
                recursive: true
            });
        }
        fs.writeFileSync(runtimeVersionMarker, expectedVersion, 'utf8');
    }

    packagedRuntimeRootDir = runtimeRootDir;
    return packagedRuntimeRootDir;
}

function getRuntimeRootDir() {
    if (app.isPackaged) return ensurePackagedRuntimeReady();
    return path.resolve(__dirname, '..');
}

function parseServerUrl(urlString) {
    const parsed = new URL(urlString);
    return {
        host: parsed.hostname,
        port: Number(parsed.port || 80),
        protocol: parsed.protocol
    };
}

function buildNoCacheUrl(urlString) {
    const parsed = new URL(urlString);
    parsed.searchParams.set('v', String(Date.now()));
    return parsed.toString();
}

async function clearRendererCaches(windowRef) {
    if (!windowRef || !windowRef.webContents || !windowRef.webContents.session) return;

    const ses = windowRef.webContents.session;
    try {
        await ses.clearCache();
    } catch (error) {
        console.warn('[electron] Failed to clear HTTP cache:', error);
    }

    try {
        await ses.clearStorageData({
            storages: ['serviceworkers', 'cachestorage']
        });
    } catch (error) {
        console.warn('[electron] Failed to clear storage caches:', error);
    }
}

function resolveBundledPythonCommand() {
    if (process.platform !== 'win32') return null;

    const command = app.isPackaged
        ? path.join(process.resourcesPath, PACKAGED_PYTHON_RELATIVE_PATH)
        : path.resolve(__dirname, '..', DEVELOPMENT_PYTHON_RELATIVE_PATH);

    if (!fs.existsSync(command)) return null;
    const probe = spawnSync(command, ['-c', 'import transcrypt, sys; assert sys.version_info[:2] == (3, 12)'], {
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, PYTHONNOUSERSITE: '1', PYTHONUTF8: '1' }
    });
    return probe.status === 0 ? { command, args: [] } : null;
}

function checkServerHealth() {
    return new Promise((resolve) => {
        const { host, port, protocol } = parseServerUrl(SERVER_URL);
        if (protocol !== 'http:') {
            resolve(false);
            return;
        }

        const req = http.request(
            {
                host,
                port,
                path: SERVER_HEALTH_PATH,
                method: 'GET',
                timeout: 1200
            },
            (res) => {
                resolve(res.statusCode === 200);
            }
        );

        req.on('error', () => resolve(false));
        req.on('timeout', () => {
            req.destroy();
            resolve(false);
        });
        req.end();
    });
}

async function waitForServerReady(timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await checkServerHealth()) {
            return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 300));
    }

    return false;
}

function startServer() {
    if (serverProcess) {
        return true;
    }

    const python = resolveBundledPythonCommand();
    if (!python) {
        console.error('[electron] Bundled Python/Transcrypt runtime not found or invalid.');
        return false;
    }

    const runtimeRoot = getRuntimeRootDir();
    const serverScript = path.join(runtimeRoot, 'server.py');
    if (!fs.existsSync(serverScript)) {
        console.error(`[electron] server.py not found at ${serverScript}`);
        return false;
    }

    serverManagedByElectron = true;
    serverProcess = spawn(python.command, [...python.args, serverScript], {
        cwd: runtimeRoot,
        env: {
            ...process.env,
            EDGE_ELECTRON_VERSION: process.versions.electron,
            EDGE_ELECTRON_ARCH: process.arch,
            EDGE_TRANSCRYPT_PYTHON: python.command,
            EDGE_NODE_EXECUTABLE: process.execPath,
            PYTHONNOUSERSITE: '1',
            PYTHONUNBUFFERED: '1',
            PYTHONUTF8: '1'
        },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
    });

    serverProcess.stdout.on('data', (chunk) => {
        process.stdout.write(`[server] ${chunk}`);
    });

    serverProcess.stderr.on('data', (chunk) => {
        process.stderr.write(`[server] ${chunk}`);
    });

    serverProcess.on('exit', (code) => {
        console.log(`[electron] server.py exited with code ${code ?? 'unknown'}.`);
        serverProcess = null;
    });

    serverProcess.on('error', (error) => {
        console.error('[electron] Failed to start server.py:', error);
    });

    return true;
}

function stopServer() {
    if (!serverProcess || !serverManagedByElectron) {
        return;
    }

    try {
        if (process.platform === 'win32') {
            spawnSync('taskkill', ['/pid', String(serverProcess.pid), '/t', '/f'], {
                windowsHide: true
            });
        } else {
            serverProcess.kill('SIGTERM');
        }
    } catch (error) {
        console.warn('[electron] Failed to stop server.py cleanly:', error);
    }
}

function createMainWindow() {
    const iconPath = path.join(app.getAppPath(), ICON_RELATIVE_PATH);
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromBuffer(fs.readFileSync(iconPath)) : undefined;
    if (process.platform === 'darwin' && app.dock && icon) {
        app.dock.setIcon(icon);
    }
    mainWindow = new BrowserWindow({
        width: 1600,
        height: 980,
        minWidth: 1200,
        minHeight: 720,
        backgroundColor: '#111111',
        show: false,
        autoHideMenuBar: true,
        icon,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    });

    mainWindow.setMenuBarVisibility(false);
    mainWindow.webContents.setWindowOpenHandler(() => ({
        action: 'allow',
        overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            backgroundColor: '#000000',
            icon,
            webPreferences: {
                preload: path.join(__dirname, 'preload.js'),
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: false
            }
        }
    }));

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function loadFailurePage(message) {
    if (!mainWindow) return;

    const escapedMessage = message
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;');

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>EDGE (Easy Design Game Engine) Boot Error</title>
  <style>
    body { background:#0f1115; color:#e6e6e6; font-family:Segoe UI, sans-serif; margin:0; padding:40px; }
    .card { max-width:900px; margin:0 auto; border:1px solid #2f3846; border-radius:10px; padding:24px; background:#181c24; }
    h1 { margin:0 0 12px 0; font-size:22px; }
    p { line-height:1.4; color:#cfd7e3; }
    code { display:block; white-space:pre-wrap; margin-top:14px; color:#ff9292; background:#11151c; padding:12px; border-radius:8px; border:1px solid #303a4a; }
  </style>
</head>
<body>
  <div class="card">
    <h1>EDGE (Easy Design Game Engine) could not start</h1>
    <p>Electron opened correctly, but the local server did not answer in time.</p>
    <code>${escapedMessage}</code>
  </div>
</body>
</html>`;

    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

async function bootstrap() {
    createMainWindow();

    const alreadyRunning = await waitForServerReady(1500);
    if (!alreadyRunning) {
        const started = startServer();
        if (!started) {
            const message = app.isPackaged
                ? 'The bundled Python/Transcrypt runtime is missing or damaged. Reinstall EDGE.'
                : 'The bundled Python/Transcrypt runtime is not ready. Run "npm run prepare:python" and try again.';
            dialog.showErrorBox('EDGE (Easy Design Game Engine)', message);
            loadFailurePage(message);
            return;
        }
    }

    const ready = await waitForServerReady(SERVER_START_TIMEOUT_MS);
    if (!ready) {
        const message = 'server.py did not respond on http://127.0.0.1:8080/api/health';
        dialog.showErrorBox('EDGE (Easy Design Game Engine)', message);
        loadFailurePage(message);
        return;
    }

    await clearRendererCaches(mainWindow);
    await mainWindow.loadURL(buildNoCacheUrl(SERVER_URL), {
        extraHeaders: 'Cache-Control: no-cache, no-store, must-revalidate\nPragma: no-cache\nExpires: 0\n'
    });
}

app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    app.setName('EDGE (Easy Design Game Engine)');
    if (process.platform === 'win32') {
        app.setAppUserModelId('com.edge.engine');
    }

    return bootstrap();
}).catch((error) => {
    const message = `Unexpected startup error: ${String(error)}`;
    console.error(message);
    dialog.showErrorBox('EDGE (Easy Design Game Engine)', message);
    loadFailurePage(message);
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', () => {
    stopServer();
});

app.on('activate', () => {
    if (!mainWindow) {
        bootstrap().catch((error) => {
            console.error('[electron] Failed to reactivate app:', error);
        });
    }
});









