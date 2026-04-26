const { app, BrowserWindow, dialog, Menu } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_URL = process.env.EDGE_ENGINE_URL || 'http://127.0.0.1:8080';
const SERVER_HEALTH_PATH = '/api/health';
const SERVER_START_TIMEOUT_MS = 25000;
const ICON_RELATIVE_PATH = path.join('engine', 'editor', 'ui', 'icons', 'edge.png');
const ICON_ABSOLUTE_PATH = path.join(ROOT_DIR, ICON_RELATIVE_PATH);

let mainWindow = null;
let serverProcess = null;
let serverManagedByElectron = false;

app.commandLine.appendSwitch('disable-http-cache');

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

function detectPythonCommand() {
    const candidates = process.platform === 'win32'
        ? [
            { command: 'py', args: ['-3'] },
            { command: 'python', args: [] },
            { command: 'python3', args: [] }
        ]
        : [
            { command: 'python3', args: [] },
            { command: 'python', args: [] }
        ];

    for (const candidate of candidates) {
        const probe = spawnSync(candidate.command, [...candidate.args, '--version'], {
            stdio: 'ignore',
            windowsHide: true
        });

        if (probe.status === 0) {
            return candidate;
        }
    }

    return null;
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

    const python = detectPythonCommand();
    if (!python) {
        console.error('[electron] Python interpreter not found.');
        return false;
    }

    const serverScript = path.join(ROOT_DIR, 'server.py');
    serverManagedByElectron = true;
    serverProcess = spawn(python.command, [...python.args, serverScript], {
        cwd: ROOT_DIR,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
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
    mainWindow = new BrowserWindow({
        width: 1600,
        height: 980,
        minWidth: 1200,
        minHeight: 720,
        backgroundColor: '#111111',
        show: false,
        autoHideMenuBar: true,
        icon: fs.existsSync(ICON_ABSOLUTE_PATH) ? ICON_ABSOLUTE_PATH : undefined,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    });

    mainWindow.setMenuBarVisibility(false);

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
            const message = 'Python not found. Install Python 3 and run again.';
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

    if (process.platform === 'darwin' && app.dock && fs.existsSync(ICON_ABSOLUTE_PATH)) {
        app.dock.setIcon(ICON_ABSOLUTE_PATH);
    }

    bootstrap().catch((error) => {
        const message = `Unexpected startup error: ${String(error)}`;
        console.error(message);
        dialog.showErrorBox('EDGE (Easy Design Game Engine)', message);
        loadFailurePage(message);
    });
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









