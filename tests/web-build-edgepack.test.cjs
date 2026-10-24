const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');
const runtimePath = path.join(root, 'engine', 'core', 'EdgePackRuntime.js');
const workflowPath = path.join(root, 'engine', 'editor', 'project', 'ProjectWorkflowBootstrapController.js');
const serverPath = path.join(root, 'server.py');

async function importRuntimeModule() {
    const source = fs.readFileSync(runtimePath, 'utf8');
    return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

function createEdgePack(files, xorKeyHex) {
    const key = Buffer.from(xorKeyHex, 'hex');
    const entries = [];
    const encryptedFiles = [];
    let offset = 0;

    Object.entries(files).forEach(([filePath, fileDefinition]) => {
        const bytes = Buffer.from(fileDefinition.content);
        const encrypted = Buffer.alloc(bytes.length);
        for (let index = 0; index < bytes.length; index++) {
            encrypted[index] = bytes[index] ^ key[index % key.length];
        }
        entries.push({
            path: filePath,
            offset,
            size: bytes.length,
            contentType: fileDefinition.contentType
        });
        encryptedFiles.push(encrypted);
        offset += bytes.length;
    });

    const manifest = Buffer.from(JSON.stringify({
        format: 'EDGE Pack',
        version: 1,
        protection: 'xor',
        entries
    }));
    const header = Buffer.alloc(12);
    header.write('EDGEPK01', 0, 'ascii');
    header.writeUInt32LE(manifest.length, 8);
    return Buffer.concat([header, manifest, ...encryptedFiles]);
}

function toArrayBuffer(buffer) {
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

test('EDGE pack runtime decodes packaged files and preserves metadata', async () => {
    const { parseEdgePack } = await importRuntimeModule();
    const xorKey = '00112233445566778899aabbccddeeff';
    const packageBuffer = createEdgePack({
        'project/gameController.json': {
            content: '{"initialScene":"scenes/main.scene"}',
            contentType: 'application/json'
        },
        'project/textures/pixel.bin': {
            content: Buffer.from([4, 8, 15, 16, 23, 42]),
            contentType: 'application/octet-stream'
        }
    }, xorKey);

    const edgePack = parseEdgePack(toArrayBuffer(packageBuffer), xorKey);
    assert.equal(edgePack.entries.size, 2);
    assert.equal(
        Buffer.from(edgePack.read('PROJECT/gameController.json')).toString('utf8'),
        '{"initialScene":"scenes/main.scene"}'
    );
    assert.deepEqual(Array.from(edgePack.read('project/textures/pixel.bin')), [4, 8, 15, 16, 23, 42]);
    assert.equal(edgePack.getEntry('project/gameController.json').contentType, 'application/json');
});

test('Web build bridge serves project requests from EDGE pack', async () => {
    const { installWebBuildFsBridge } = await importRuntimeModule();
    const xorKey = 'deadbeef10203040';
    const packageBuffer = createEdgePack({
        'project/scenes/main.scene': {
            content: '{"objects":[]}',
            contentType: 'application/json'
        },
        'project/textures/GUI/upper.png': {
            content: Buffer.from([137, 80, 78, 71]),
            contentType: 'image/png'
        }
    }, xorKey);
    const originalRequests = [];
    const createdObjectUrls = [];
    const TestURL = class extends URL {
        static createObjectURL(blob) {
            createdObjectUrls.push(blob);
            return 'blob:edge-gui-texture';
        }

        static revokeObjectURL() {}
    };
    const windowRef = {
        location: { href: 'http://localhost:8081/index.html' },
        URL: TestURL,
        Request,
        Response,
        Blob,
        fetch: async (input) => {
            const url = String(input && input.url ? input.url : input);
            originalRequests.push(url);
            if (url.startsWith('project.edgepack')) return new Response(toArrayBuffer(packageBuffer), { status: 200 });
            return new Response('fallback', { status: 200 });
        }
    };

    const bridge = await installWebBuildFsBridge({
        projectRoot: 'project',
        projectAbsoluteRoot: 'C:/Games/MyProject',
        package: {
            enabled: true,
            file: 'project.edgepack',
            xorKey
        }
    }, { windowRef });

    const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent('C:/Games/MyProject/scenes/main.scene'));
    assert.equal(await response.text(), '{"objects":[]}');
    assert.equal(response.headers.get('X-EDGE-Pack'), '1');
    assert.equal(bridge.packaged, true);
    assert.equal(bridge.fileCount, 2);
    assert.equal(originalRequests.length, 1);

    const textureUrl = bridge.resolveAssetUrl('./project/textures/GUI/upper.png?v=build-1');
    assert.equal(textureUrl, 'blob:edge-gui-texture');
    assert.equal(createdObjectUrls.length, 1);
    assert.equal(createdObjectUrls[0].type, 'image/png');
    assert.equal(
        bridge.resolveAssetRequest('http://localhost:8081/project/textures/GUI/upper.png?v=build-1').assetKey,
        'project/textures/GUI/upper.png'
    );
});

test('Web build bridge preserves static project folders when packaging is disabled', async () => {
    const { installWebBuildFsBridge } = await importRuntimeModule();
    const originalRequests = [];
    const windowRef = {
        location: { href: 'http://localhost:8081/index.html' },
        URL,
        Request,
        Response,
        Blob,
        fetch: async (input) => {
            originalRequests.push(String(input && input.url ? input.url : input));
            return new Response('static asset', { status: 200 });
        }
    };

    const bridge = await installWebBuildFsBridge({
        projectRoot: 'project',
        projectAbsoluteRoot: 'C:/Games/MyProject',
        assetCacheKey: 'build-1',
        package: { enabled: false }
    }, { windowRef });

    const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent('C:/Games/MyProject/textures/test.png'));
    assert.equal(await response.text(), 'static asset');
    assert.equal(bridge.packaged, false);
    assert.equal(originalRequests[0], './project/textures/test.png?v=build-1');
});

test('Web and Windows builds expose optional packaging without removing normal export', () => {
    const workflowSource = fs.readFileSync(workflowPath, 'utf8');
    const serverSource = fs.readFileSync(serverPath, 'utf8');
    const guiManagerSource = fs.readFileSync(path.join(root, 'engine', 'core', 'GUIManager.js'), 'utf8');
    const windowsBuildSource = workflowSource.slice(
        workflowSource.indexOf('async function uiBuildForWindows()'),
        workflowSource.indexOf('windowRef.uiBuildForWeb = uiBuildForWeb;')
    );

    assert.match(workflowSource, /id="web-build-package-project"/);
    assert.match(workflowSource, /id="windows-build-package-project"/);
    assert.match(workflowSource, />\s*Pack project files\s*</);
    assert.doesNotMatch(workflowSource, /Pack project files into project\.edgepack/);
    assert.doesNotMatch(workflowSource, /class="web-build-hint"/);
    assert.match(workflowSource, /id="web-build-icon-path"/);
    assert.match(workflowSource, /createWebBuildLauncher\(finalBuildRoot, dialogData\.gameName, dialogData\.iconPath\)/);
    assert.match(workflowSource, /name: 'run\.bat'/);
    assert.doesNotMatch(workflowSource, /Run-Web-Build\.bat/);
    assert.match(workflowSource, /TcpListener/);
    assert.match(workflowSource, /set "EDGE_URL=http:\/\/127\.0\.0\.1:%EDGE_PORT%\/\?v=/);
    assert.match(workflowSource, /Start-Sleep -Milliseconds 750/);
    assert.match(workflowSource, /python -m http\.server %EDGE_PORT% --bind 127\.0\.0\.1/);
    assert.match(workflowSource, /if \(dialogData\.packageProject\)/);
    assert.match(workflowSource, /edge\.webBuild\.packageProject/);
    assert.match(workflowSource, /edge\.windowsBuild\.packageProject/);
    assert.match(workflowSource, /copyProjectContentsForWebBuild/);
    assert.match(workflowSource, /buildProjectEdgePack/);
    assert.match(workflowSource, /await installWebBuildFsBridge\(buildConfig\)/);
    assert.doesNotMatch(workflowSource, /function installStaticFsBridge/);
    assert.match(serverSource, /parsed_path == '\/api\/build_edgepack'/);
    assert.match(serverSource, /build_edgepack\(project_root, destination_path, xor_key\)/);
    assert.match(serverSource, /parsed_path == '\/api\/create_web_build_launcher'/);
    assert.match(serverSource, /create_web_build_launcher_executable\(build_root, game_name, icon_full_path\)/);
    assert.match(serverSource, /batch_path = root \/ 'run\.bat'/);
    assert.doesNotMatch(serverSource, /Run-Web-Build\.bat/);
    assert.match(guiManagerSource, /buildBridge\.resolveAssetUrl\(url\)/);
    assert.match(windowsBuildSource, /if \(dialogData\.packageProject\)/);
    assert.match(
        windowsBuildSource,
        /buildBakedProjectEdgePack\(\s*projectRoot,\s*gameBuildRoot,\s*joinPath\(gameBuildRoot,\s*'project\.edgepack'\)/
    );
    assert.match(
        windowsBuildSource,
        /copyProjectContentsForWebBuild\(projectRoot,\s*joinPath\(gameBuildRoot,\s*'project'\)/
    );
    assert.match(windowsBuildSource, /package:\s*\{ enabled: false \}/);
    assert.match(windowsBuildSource, /buildConfig\.package = \{/);
});
