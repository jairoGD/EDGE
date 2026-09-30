const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const REPO_ROOT = path.resolve(__dirname, '..');

test('editor uses only the bundled Python and Transcrypt runtime', async () => {
    const [electronMain, compiler, packageJson, launcher, electronLauncher, runtimePreparer, server, gitignore, runtimeArchive] = await Promise.all([
        fs.promises.readFile(path.join(REPO_ROOT, 'electron/main.js'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, 'engine/editor/python_compiler.py'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, 'package.json'), 'utf8').then(JSON.parse),
        fs.promises.readFile(path.join(REPO_ROOT, 'start_editor(web).bat'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, 'start_editor.bat'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, 'scripts/prepare-python-runtime.ps1'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, 'server.py'), 'utf8'),
        fs.promises.readFile(path.join(REPO_ROOT, '.gitignore'), 'utf8'),
        fs.promises.stat(path.join(REPO_ROOT, 'vendor/python/edge-python-runtime-win-x64.zip'))
    ]);

    assert.match(electronMain, /resolveBundledPythonCommand/);
    assert.match(electronMain, /PACKAGED_PYTHON_RELATIVE_PATH/);
    assert.doesNotMatch(electronMain, /command:\s*'py'|command:\s*'python3?'/);
    assert.doesNotMatch(compiler, /shutil\.which\('uv'\)|\['python3'\]|\['python'\]/);
    assert.match(packageJson.scripts['build:editor'], /prepare:python/);
    assert.equal(packageJson.build.extraResources[0].to, 'python-runtime');
    assert.match(launcher, /vendor\\python\\win-x64\\python\.exe/);
    assert.doesNotMatch(launcher, /where py|where python/);
    assert.match(electronLauncher, /scripts\\prepare-python-runtime\.ps1/);
    assert.match(runtimePreparer, /edge-python-runtime-win-x64\.zip/);
    assert.ok(server.indexOf('sys.path.insert(0, str(ENGINE_ROOT))') < server.indexOf('from engine.editor import python_compiler'));
    assert.doesNotMatch(gitignore, /edge-python-runtime-win-x64\.zip/);
    assert.ok(runtimeArchive.size > 0 && runtimeArchive.size < 100 * 1024 * 1024);
    const preparer = await fs.promises.readFile(path.join(REPO_ROOT, 'scripts/prepare-python-runtime.ps1'), 'utf8');
    assert.match(preparer, /edge-python-runtime-win-x64\.zip/);
    assert.match(preparer, /BundledRuntimeArchiveSha256/);
    assert.match(preparer, /Expand-Archive/);
    assert.doesNotMatch(preparer, /Invoke-WebRequest|pip install/);
    assert.match(launcher, /call :ensurePythonRuntime/);
    assert.doesNotMatch(launcher, /if exist "%EDGE_PYTHON%" exit \/b 0/);
});
