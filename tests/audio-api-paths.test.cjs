const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForAudioPathTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class FakeSound {
    constructor(listener) {
        this.listener = listener;
        this.userData = {};
        this.isPlaying = false;
        this.loop = false;
        this.playCount = 0;
        this.stopCount = 0;
        this.position = { set: (x, y, z) => { this.offset = { x, y, z }; } };
    }
    setBuffer(buffer) { this.buffer = buffer; return this; }
    setVolume(value) { this.volume = value; return this; }
    setLoop(value) { this.loop = value; return this; }
    setPlaybackRate(value) { this.playbackRate = value; return this; }
    setRefDistance(value) { this.refDistance = value; return this; }
    setMaxDistance(value) { this.maxDistance = value; return this; }
    setRolloffFactor(value) { this.rolloffFactor = value; return this; }
    setDistanceModel(value) { this.distanceModel = value; return this; }
    setDirectionalCone(inner, outer, gain) { this.cone = { inner, outer, gain }; return this; }
    play() { this.playCount += 1; this.isPlaying = true; return this; }
    stop() { this.stopCount += 1; this.isPlaying = false; return this; }
    disconnect() {}
    removeFromParent() { if (this.parent) this.parent.remove(this); }
}

const THREE = { Audio: FakeSound, PositionalAudio: FakeSound };
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) { return String(value || '').trim(); }
function normalizeScriptExecutionMode() { return 'Start'; }
function resolveScriptAttachmentMethod() { return ''; }
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

async function loadAudioApiForTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/AudioAPI.js'), 'utf8');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
}

async function loadLogicApiForTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
class ObjectAPI {}
class AudioAPI {}
class CameraAPI {}
class SystemAPI {}
class CharacterAPI {}
class GuiAPI {}
const GUI_API_METHODS = [];
class InputNodeExecutionService {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('playSound resolves paths relative to the project sounds folder', async () => {
    const { Engine } = await loadEngineForAudioPathTest();
    const engine = Object.create(Engine.prototype);
    engine.absolutizePath = (assetPath) => `C:/project/${assetPath}`;

    const relative = engine._normalizeSoundPath('ambience/wind.mp3');
    const rooted = engine._normalizeSoundPath('sounds/ambience/wind.mp3');
    const slashRooted = engine._normalizeSoundPath('/sounds/ambience/wind.mp3');

    assert.equal(relative.cacheKey, 'C:/project/sounds/ambience/wind.mp3');
    assert.equal(rooted.cacheKey, relative.cacheKey);
    assert.equal(slashRooted.cacheKey, relative.cacheKey);
});

test('playSound stubs and docs show project-relative sound paths', async () => {
    const [javascriptStub, pythonStub, audioDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-audio.md'), 'utf8')
    ]);

    assert.match(javascriptStub, /logic\.playSound\('ambience\/wind\.mp3'/);
    assert.match(pythonStub, /logic\.playSound\("ambience\/wind\.mp3"/);
    assert.match(audioDocs, /sounds\/ambience\/wind\.mp3/);
    assert.match(audioDocs, /logic\.playSound\('ambience\/wind\.mp3'\)/);
    assert.doesNotMatch(audioDocs, /logic\.playSound\([^;]*\{/s);
    assert.doesNotMatch(javascriptStub, /options\?: EdgeSoundOptions/);
    assert.doesNotMatch(pythonStub, /options: Optional\[EdgeSoundOptions\]/);
    for (const source of [javascriptStub, pythonStub, audioDocs]) {
        assert.doesNotMatch(source, /fellatio1\.mp3/i);
        assert.match(source, /loop end/i);
    }
});

test('logic playSound positional arguments map to the internal audio request', async () => {
    const { AudioAPI } = await loadAudioApiForTest();
    const origin = createAudioHost('player');
    let request = null;
    const audio = new AudioAPI({
        getGameObjectByName(name) {
            return name === 'Player' ? origin : null;
        },
        playSound(options) {
            request = options;
            return 'sound-handle';
        }
    });

    const result = audio._play(
        'ambience/wind.mp3', 'loop end', 'Player', false, 0.8,
        1.25, 3, 50, 1.5, 'linear', 180, 270, 0.25,
        { x: 1, y: 2, z: 3 }, true
    );

    assert.equal(result, 'sound-handle');
    assert.deepEqual(request, {
        path: 'ambience/wind.mp3',
        origin,
        mode: 'loop end',
        spatial: false,
        volume: 0.8,
        playbackRate: 1.25,
        refDistance: 3,
        maxDistance: 50,
        rolloffFactor: 1.5,
        distanceModel: 'linear',
        coneInner: 180,
        coneOuter: 270,
        coneOuterGain: 0.25,
        offset: { x: 1, y: 2, z: 3 },
        ignoreMissing: true
    });
});

test('Python keyword arguments preserve loop end and spatial false', async () => {
    const { LogicAPI } = await loadLogicApiForTest();
    const logic = Object.create(LogicAPI.prototype);
    const calls = [];
    logic.Audio = {
        _play(...args) {
            calls.push(args);
            return 'sound-handle';
        }
    };
    const pythonKeywords = {
        mode: 'loop end',
        spatial: false,
        __kwargtrans__: null
    };

    assert.equal(logic.playSound('BGM.mp3', pythonKeywords), 'sound-handle');
    assert.deepEqual(calls[0].slice(0, 5), [
        'BGM.mp3', 'loop end', null, false, 1.0
    ]);
    assert.equal(pythonKeywords.__kwargtrans__, null);
});

test('compiled Python update calls keep one non-spatial loop end BGM', async () => {
    const engine = await createAudioEngine();
    const [{ LogicAPI }, { AudioAPI }] = await Promise.all([
        loadLogicApiForTest(),
        loadAudioApiForTest()
    ]);
    const logic = Object.create(LogicAPI.prototype);
    logic.Audio = new AudioAPI(engine);

    const calls = Array.from({ length: 500 }, () => logic.playSound('BGM.mp3', {
        mode: 'loop end',
        spatial: false,
        __kwargtrans__: null
    }));
    const sounds = await Promise.all(calls);
    const first = sounds[0];

    assert.ok(sounds.every((sound) => sound === first));
    assert.equal(first.loop, true);
    assert.equal(first.playCount, 1);
    assert.equal(first.parent, engine.scene);
    assert.equal(first.userData.__EDGEAudioMeta.spatial, false);
    assert.deepEqual(Array.from(engine.activeAudioNodes), [first]);

    const updated = await logic.playSound(
        'BGM.mp3', 'loop end', null, false,
        { volume: 0.25, playbackRate: 1.5, __kwargtrans__: null }
    );
    assert.equal(updated, first);
    assert.equal(first.volume, 0.25);
    assert.equal(first.playbackRate, 1.5);
    assert.equal(first.playCount, 1);
});

test('former origin-spatial positional calls remain non-spatial one-shots', async () => {
    const { LogicAPI } = await loadLogicApiForTest();
    const logic = Object.create(LogicAPI.prototype);
    let call = null;
    logic.Audio = {
        _play(...args) {
            call = args;
            return null;
        }
    };

    logic.playSound('GUI/over.wav', null, false);
    assert.deepEqual(call.slice(0, 5), [
        'GUI/over.wav', 'play', null, false, 1.0
    ]);
});

test('loop end reserves one request before loading and survives update-rate pulses', async () => {
    const engine = await createAudioEngine();
    const { AudioAPI } = await loadAudioApiForTest();
    const audio = new AudioAPI(engine);
    const origin = createAudioHost('player');
    let resolveBuffer = null;
    const pendingBuffer = new Promise((resolve) => {
        resolveBuffer = resolve;
    });
    engine.audioBufferCache.clear();
    engine._loadSoundBuffer = () => pendingBuffer;

    const requests = Array.from({ length: 499 }, () => (
        audio._play('ambience/wind.mp3', 'loop end', origin, true, 0.2)
    ));
    requests.push(audio._play(
        'ambience/wind.mp3', 'loop end', origin, true, 0.75,
        1.5, 4, 80, 2, 'linear', 90, 180, 0.4,
        { x: 1, y: 2, z: 3 }
    ));

    assert.equal(engine._getLoopEndAudioRequests().size, 1);
    assert.equal(engine.activeAudioNodes.size, 0);
    resolveBuffer({ duration: 1 });
    const sounds = await Promise.all(requests);
    const first = sounds[0];

    assert.ok(sounds.every((sound) => sound === first));
    assert.equal(first.playCount, 1);
    assert.equal(first.volume, 0.75);
    assert.equal(first.playbackRate, 1.5);
    assert.equal(first.refDistance, 4);
    assert.equal(first.maxDistance, 80);
    assert.equal(first.rolloffFactor, 2);
    assert.equal(first.distanceModel, 'linear');
    assert.deepEqual(first.cone, { inner: 90, outer: 180, gain: 0.4 });
    assert.deepEqual(first.offset, { x: 1, y: 2, z: 3 });
    assert.deepEqual(Array.from(engine.activeAudioNodes), [first]);
    assert.equal(engine._getLoopEndAudioRequests().size, 1);
});

test('stopping a pending loop end prevents it from starting after loading', async () => {
    const engine = await createAudioEngine();
    const origin = createAudioHost('player');
    let resolveBuffer = null;
    const pendingBuffer = new Promise((resolve) => {
        resolveBuffer = resolve;
    });
    engine.audioBufferCache.clear();
    engine._loadSoundBuffer = () => pendingBuffer;

    const request = engine.playSound({
        path: 'ambience/wind.mp3',
        origin,
        mode: 'loop end'
    });
    engine.stopSounds({ origin, path: 'ambience/wind.mp3' });
    resolveBuffer({ duration: 1 });

    assert.equal(await request, null);
    assert.equal(engine.activeAudioNodes.size, 0);
    assert.equal(engine._getLoopEndAudioRequests().size, 0);
});

function createAudioHost(uuid) {
    return {
        uuid,
        isObject3D: true,
        children: [],
        add(child) {
            if (child.parent && child.parent !== this) child.parent.remove(child);
            child.parent = this;
            if (!this.children.includes(child)) this.children.push(child);
        },
        remove(child) {
            this.children = this.children.filter((entry) => entry !== child);
            if (child.parent === this) child.parent = null;
        }
    };
}

async function createAudioEngine() {
    const { Engine } = await loadEngineForAudioPathTest();
    const engine = Object.create(Engine.prototype);
    engine.absolutizePath = (assetPath) => `C:/project/${assetPath}`;
    engine.audioBufferCache = new Map();
    engine.pendingAudioBufferLoads = new Map();
    engine.activeAudioNodes = new Set();
    engine.camera = createAudioHost('camera');
    engine.scene = createAudioHost('scene');
    engine.audioListener = { context: { state: 'running' }, parent: null };
    engine.camera.add(engine.audioListener);
    engine.audioLoader = {};
    engine.audioBufferCache.set('C:/project/sounds/ambience/wind.mp3', { duration: 1 });
    engine.audioBufferCache.set('C:/project/sounds/BGM.mp3', { duration: 1 });
    return engine;
}

test('playSound mode play creates a complete one-shot for every pulse', async () => {
    const engine = await createAudioEngine();
    const origin = createAudioHost('player');

    const first = await engine.playSound({ path: 'ambience/wind.mp3', origin, mode: 'play' });
    const second = await engine.playSound({ path: 'ambience/wind.mp3', origin, mode: 'play' });

    assert.notEqual(first, second);
    assert.equal(first.loop, false);
    assert.equal(second.loop, false);
    assert.equal(first.isPlaying, true);
    assert.equal(engine.activeAudioNodes.size, 2);
});

test('playSound mode loop restarts the loop on every new pulse', async () => {
    const engine = await createAudioEngine();
    const origin = createAudioHost('player');

    const first = await engine.playSound({ path: 'ambience/wind.mp3', origin, mode: 'loop' });
    const second = await engine.playSound({ path: 'ambience/wind.mp3', origin, mode: 'loop' });

    assert.notEqual(first, second);
    assert.equal(first.isPlaying, false);
    assert.equal(first.stopCount, 1);
    assert.equal(second.loop, true);
    assert.deepEqual(Array.from(engine.activeAudioNodes), [second]);
});

test('playSound mode loop end reuses the current loop across continuous pulses', async () => {
    const engine = await createAudioEngine();
    const origin = createAudioHost('player');

    const repeated = await Promise.all(Array.from({ length: 10 }, () => (
        engine.playSound({ path: 'ambience/wind.mp3', origin, mode: 'Loop End' })
    )));
    const first = repeated[0];

    assert.ok(repeated.every((sound) => sound === first));
    assert.equal(first.loop, true);
    assert.equal(first.playCount, 1);
    assert.deepEqual(Array.from(engine.activeAudioNodes), [first]);

    const updated = await engine.playSound({
        path: 'ambience/wind.mp3',
        origin,
        mode: 'loop end',
        volume: 0.35,
        playbackRate: 1.25,
        refDistance: 5,
        maxDistance: 70,
        rolloffFactor: 1.75,
        distanceModel: 'exponential',
        coneInner: 120,
        coneOuter: 240,
        coneOuterGain: 0.2,
        offset: { x: 3, y: 2, z: 1 }
    });
    assert.equal(updated, first);
    assert.equal(first.playCount, 1);
    assert.equal(first.volume, 0.35);
    assert.equal(first.playbackRate, 1.25);
    assert.equal(first.refDistance, 5);
    assert.equal(first.maxDistance, 70);
    assert.equal(first.rolloffFactor, 1.75);
    assert.equal(first.distanceModel, 'exponential');
    assert.deepEqual(first.cone, { inner: 120, outer: 240, gain: 0.2 });
    assert.deepEqual(first.offset, { x: 3, y: 2, z: 1 });
});

test('non-spatial loop end survives active camera changes without overlapping', async () => {
    const engine = await createAudioEngine();

    const first = await engine.playSound({
        path: 'BGM.mp3',
        mode: 'loop end',
        spatial: false,
        volume: 0.8
    });
    const firstCamera = engine.camera;
    engine.camera = createAudioHost('game-camera');
    engine.camera.add(engine.audioListener);

    const afterCameraChange = await engine.playSound({
        path: 'BGM.mp3',
        mode: 'loop end',
        spatial: false,
        volume: 0.35
    });

    assert.equal(afterCameraChange, first);
    assert.equal(first.playCount, 1);
    assert.equal(first.volume, 0.35);
    assert.equal(first.parent, engine.scene);
    assert.equal(firstCamera.children.includes(first), false);
    assert.deepEqual(Array.from(engine.activeAudioNodes), [first]);
    assert.equal(engine._getLoopEndAudioRequests().size, 1);
});

test('PLAY SOUND node and both execution paths expose the three playback modes', async () => {
    const [registry, service, runner, logicApi] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/NodeRegistry.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/services/AudioNodeExecutionService.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8')
    ]);

    const playSoundNode = registry.slice(
        registry.indexOf("'EDGE-play-sound': {"),
        registry.indexOf("'EDGE-stop-sound': {")
    );
    assert.match(playSoundNode, /options: \['Play', 'Loop', 'Loop End'\]/);
    assert.doesNotMatch(playSoundNode, /id: 'loop', label: 'Loop'/);
    assert.match(service, /mode,\s*origin,\s*!!spatial,/);
    assert.match(runner, /\$\{mode\},\s*originTarget,\s*!!\$\{spatial\},/);
    assert.match(logicApi, /playSound\(\s*soundPath,\s*mode = 'play',\s*origin = null,\s*spatial = true,\s*volume = 1\.0,/);
    assert.match(logicApi, /if \(!isPlaybackMode\(mode\) && isPlaybackMode\(origin\)\)/);
    assert.doesNotMatch(logicApi, /playSound\(soundPath, origin = null, options = \{\}\)/);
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
