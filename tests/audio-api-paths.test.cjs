const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForAudioPathTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) { return String(value || '').trim(); }
function normalizeScriptExecutionMode() { return 'Start'; }
function resolveScriptAttachmentMethod() { return ''; }
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('playSound resolves paths relative to the project sounds folder', async () => {
    const { Engine } = await loadEngineForAudioPathTest();
    const engine = Object.create(Engine.prototype);
    engine.absolutizePath = (assetPath) => `C:/project/${assetPath}`;

    const relative = engine._normalizeSoundPath('voice/fellatio1.mp3');
    const rooted = engine._normalizeSoundPath('sounds/voice/fellatio1.mp3');
    const slashRooted = engine._normalizeSoundPath('/sounds/voice/fellatio1.mp3');

    assert.equal(relative.cacheKey, 'C:/project/sounds/voice/fellatio1.mp3');
    assert.equal(rooted.cacheKey, relative.cacheKey);
    assert.equal(slashRooted.cacheKey, relative.cacheKey);
});

test('playSound stubs and docs show project-relative sound paths', async () => {
    const [javascriptStub, pythonStub, audioDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-audio.md'), 'utf8')
    ]);

    assert.match(javascriptStub, /logic\.playSound\('voice\/fellatio1\.mp3'/);
    assert.match(pythonStub, /logic\.playSound\("voice\/fellatio1\.mp3"/);
    assert.match(audioDocs, /sounds\/voice\/fellatio1\.mp3/);
    assert.match(audioDocs, /logic\.playSound\('voice\/fellatio1\.mp3'\)/);
});

test('playSound can silently ignore missing dynamically generated sounds', async () => {
    const { Engine } = await loadEngineForAudioPathTest();
    const engine = Object.create(Engine.prototype);
    engine.absolutizePath = (assetPath) => `C:/project/${assetPath}`;
    engine.audioBufferCache = new Map();
    engine.pendingAudioBufferLoads = new Map();
    engine.audioLoader = {
        load(_url, _onLoad, _onProgress, onError) {
            onError(new Error('missing'));
        }
    };

    const originalConsoleError = console.error;
    let errorCount = 0;
    console.error = () => {
        errorCount += 1;
    };
    try {
        const buffer = await engine._loadSoundBuffer('voice/missing.mp3', {
            ignoreMissing: true
        });
        assert.equal(buffer, null);
        assert.equal(errorCount, 0);
    } finally {
        console.error = originalConsoleError;
    }
});
