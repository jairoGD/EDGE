// node tests/helpers/animator-layers-smoke.cjs, then open the printed URL and click Run.
// The fixture mounts the real editor modules; all project reads/writes are virtual.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const output = path.join(root, '.codex-work/animator-layers');
fs.mkdirSync(output, { recursive:true });
const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/smoke-result') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
            const result = JSON.parse(body);
            fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result,null,2));
            console.log(JSON.stringify(result));
            res.writeHead(200).end('ok');
        });
        return;
    }
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (error, data) => {
        if (error) { res.writeHead(404).end(); return; }
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        res.end(data);
    });
});
server.listen(0, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/tests/fixtures/animator-layers-smoke.html`));
