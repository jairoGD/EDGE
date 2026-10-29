// Run with the bundled Electron executable. Uses local sources and an invisible window.
const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const output = path.join(root, '.codex-work/directional-shadows');
const materialGroups = process.argv[2] === 'material-shadow-groups';
const fixture = materialGroups ? 'material-shadow-groups-smoke.html' : 'directional-shadow-smoke.html';
const runFunction = materialGroups ? 'runMaterialShadowGroupsSmoke' : 'runDirectionalShadowSmoke';
const outputPrefix = materialGroups ? 'material-shadow-groups-' : '';
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(output, 'profile'));
app.setPath('crashDumps', path.join(output, 'crashes'));
app.commandLine.appendSwitch('log-file', path.join(output, 'chromium.log'));
const server = http.createServer((req, res) => {
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
        if (error) { res.writeHead(404).end(); return; }
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
        res.end(data);
    });
});
app.whenReady().then(async () => {
    let win;
    try {
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        win = new BrowserWindow({ show: false, width: 960, height: 640, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
        await win.loadURL(`http://127.0.0.1:${server.address().port}/tests/fixtures/${fixture}`);
        const result = await win.webContents.executeJavaScript(`window.${runFunction}()`);
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(path.join(output, `${outputPrefix}preview.png`), Buffer.from(result.screenshot.split(',')[1], 'base64'));
        delete result.screenshot;
        fs.writeFileSync(path.join(output, `${outputPrefix}result.json`), JSON.stringify(result, null, 2));
        console.log(JSON.stringify(result));
        app.exit(0);
    } catch (error) {
        console.error(error.stack || error);
        app.exit(1);
    } finally {
        server.close();
        win?.destroy();
    }
});
setTimeout(() => { console.error('Directional shadow GPU smoke timed out'); app.exit(1); }, 60000).unref();
