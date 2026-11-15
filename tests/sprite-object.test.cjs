const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');

function loadSpriteModule() {
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/SpriteObj.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '')
        .replace('export function normalizeSpriteAnimations', 'function normalizeSpriteAnimations')
        .replace('export class SpriteObj', 'class SpriteObj');
    class Group {
        constructor() { this.children = []; this.userData = {}; this.position = { x: 0, y: 0, z: 0 }; this.rotation = { y: 0 }; }
        add(child) { this.children.push(child); }
        remove(child) { this.children = this.children.filter(item => item !== child); }
        getWorldPosition(target) { return Object.assign(target, this.position); }
    }
    class GameObject {
        constructor(name, uuid) {
            this.name = name;
            this.uuid = uuid || 'sprite-id';
            this.mesh = new Group();
            this.materialSlots = [];
        }
        bindEngine(engine) { this._engine = engine; return this; }
        toJSON() { return { name: this.name, uuid: this.uuid, type: this.type }; }
        fromJSON(data) { this.name = data.name; this.uuid = data.uuid; }
    }
    class Material {
        constructor(options = {}) { Object.assign(this, options); }
        clone() { return new Material(); }
        dispose() {}
    }
    class Texture {
        constructor() {
            this.repeat = { set: (x, y) => { this.repeat.x = x; this.repeat.y = y; } };
            this.offset = { set: (x, y) => { this.offset.x = x; this.offset.y = y; } };
        }
        dispose() {}
    }
    class Mesh {
        constructor(geometry, material) { this.geometry = geometry; this.material = material; this.position = {}; this.scale = { x: 1, y: 1, z: 1 }; this.userData = {}; }
    }
    const THREE = {
        TextureLoader: class { loadAsync(url) { const texture = new Texture(); texture.url = url; return Promise.resolve(texture); } },
        MeshStandardMaterial: Material,
        PlaneGeometry: class { dispose() {} },
        Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
        Mesh,
        SRGBColorSpace: 'srgb', ClampToEdgeWrapping: 1, DoubleSide: 2,
        NearestFilter: 3
    };
    const context = { THREE, GameObject };
    vm.runInNewContext(`${source}\nglobalThis.result = { SpriteObj, normalizeSpriteAnimations };`, context);
    return context.result;
}

test('Sprite object switches one animation and addresses layers by name or index', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([
        { name: 'idle', columns: 2, rows: 1, directions: 1, fps: 2,
            ranges: [{ start: 1, end: 2 }], layers: [{ name: 'Body', path: 'body.png' }] },
        { name: 'walk', columns: 2, rows: 1, directions: 1, fps: 2,
            ranges: [{ start: 1, end: 2 }], layers: [{ name: 'Sword', path: 'sword.png' }] }
    ]);
    sprite.bindEngine({ absolutizePath: value => value });
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 1);
    assert.equal(sprite._spriteMeshes[0].material.name, 'Sprite Default');
    assert.equal(sprite._spriteMeshes[0].castShadow, true);
    assert.equal(sprite._spriteMeshes[0].material.alphaTest, 0.5);
    sprite.animation.walk.visible = true;
    await sprite.refreshSprite();
    assert.equal(sprite.spriteActiveAnimation, 'walk');
    assert.equal(sprite.animation.idle.visible, false);
    assert.equal(sprite._spriteMeshes.length, 1);
    sprite.animation.walk.layer.Sword = false;
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 0);
    sprite.animation.walk.layer[0] = true;
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 1);
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 2);
    assert.equal(sprite._spriteMeshes[0].material.map.offset.x, 0.5);
});

test('Sprite keeps the previous frame visible until the next sheet loads and reuses loaded sheets', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    const pending = new Map();
    let loads = 0;
    sprite._spriteTextureLoader = {
        loadAsync(url) {
            loads++;
            return new Promise(resolve => pending.set(url, resolve));
        }
    };
    sprite.bindEngine({ absolutizePath: value => value });
    sprite.setAnimations([
        { name: 'idle', layers: [{ name: 'Body', path: 'idle.png' }] },
        { name: 'run', layers: [{ name: 'Body', path: 'run.png' }] }
    ]);
    const idleUrl = '/fs/read?path=idle.png';
    const runUrl = '/fs/read?path=run.png';
    const makeTexture = url => ({ url, repeat: { set() {} }, offset: { set() {} }, dispose() {} });
    pending.get(idleUrl)(makeTexture(idleUrl));
    await sprite.refreshSprite();
    const idleMesh = sprite._spriteMeshes[0];
    assert.equal(idleMesh.material.map.url, idleUrl);

    sprite.play('run');
    await Promise.resolve();
    assert.equal(sprite._spriteMeshes[0], idleMesh);
    assert.equal(sprite.mesh.children.includes(idleMesh), true);
    pending.get(runUrl)(makeTexture(runUrl));
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes[0].material.map.url, runUrl);
    sprite.play('idle');
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes[0].material.map.url, idleUrl);
    assert.equal(loads, 2);
});

test('Every visible sprite layer casts an alpha-cutout shadow from the current frame', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 2, rows: 1, directions: 1, fps: 2,
        ranges: [{ start: 1, end: 2 }], layers: [
            { name: 'Body', path: 'textures/body.png' },
            { name: 'Sword', path: 'textures/sword.png' }
        ] }]);
    sprite.bindEngine({ absolutizePath: value => value });
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 2);
    for (const plane of sprite._spriteMeshes) {
        assert.equal(plane.castShadow, true);
        assert.equal(plane.material.alphaTest, 0.5);
    }
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 2);
    assert.equal(sprite._spriteMeshes[0].material.map.offset.x, 0.5);
    assert.equal(sprite._spriteMeshes[1].material.map.offset.x, 0.5);
});

test('Sprite sheets use nearest filtering when Game Controller mipmaps are disabled', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'idle', layers: [{ name: 'Body', path: 'textures/body.png' }] }]);
    sprite.bindEngine({ absolutizePath: value => value, useMipmaps: false });
    await sprite.refreshSprite();
    const texture = sprite._spriteMeshes[0].material.map;
    assert.equal(texture.generateMipmaps, false);
    assert.equal(texture.minFilter, 3);
    assert.equal(texture.magFilter, 3);
});

test('Sprite layers receive the scene lighting override when created or switched', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([
        { name: 'idle', layers: [{ name: 'Body', path: 'body.png' }, { name: 'Sword', path: 'sword.png' }] },
        { name: 'empty', layers: [] }
    ]);
    const patched = [];
    sprite.bindEngine({ absolutizePath: value => value,
        ensureMaterialLightingOverride(material, options) {
            patched.push({ material, options });
            material.unlitReady = true;
        } });
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 2);
    assert.ok(sprite._spriteMeshes.every(plane => plane.material.unlitReady));
    assert.ok(patched.every(entry => entry.options.force === true));

    sprite.play('empty');
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 1);
    assert.equal(sprite._spriteMeshes[0].material.unlitReady, true);
});

test('Repeated Set Animation calls keep the current frame and avoid reloading its sheet', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 2, rows: 1, fps: 2,
        ranges: [{ start: 1, end: 2 }], layers: [{ name: 'Body', path: 'walk.png' }] }]);
    sprite.bindEngine({ absolutizePath: value => value });
    await sprite.refreshSprite();
    sprite.updateSprite(0.5);
    const texture = sprite._spriteMeshes[0].material.map;
    assert.equal(sprite.spriteFrame, 2);
    for (let index = 0; index < 10; index++) assert.equal(sprite.play('walk'), true);
    assert.equal(sprite.spriteFrame, 2);
    assert.equal(sprite._spriteMeshes[0].material.map, texture);
    assert.notEqual(texture.needsUpdate, true);
});

test('Rapid animation changes discard stale material loads and display the latest sheet', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.materialSlots = ['materials/character.mat'];
    sprite.setAnimations([
        { name: 'idle', layers: [{ name: 'Body', path: 'idle.png' }] },
        { name: 'walk', layers: [{ name: 'Body', path: 'walk.png' }] },
        { name: 'jump', layers: [{ name: 'Body', path: 'jump.png' }] }
    ]);
    await sprite.refreshSprite();
    const pending = [];
    sprite.bindEngine({ absolutizePath: value => value,
        loadMaterial: () => new Promise(resolve => pending.push(resolve)) });
    sprite.play('walk');
    sprite.play('jump');
    assert.equal(sprite.spriteActiveAnimation, 'jump');
    pending[1]({ clone: () => ({ dispose() {} }) });
    await Promise.resolve();
    assert.equal(sprite._spriteMeshes.length, 1);
    assert.match(sprite._spriteMeshes[0].material.map.url, /idle\.png/);
    pending[2]({ clone: () => ({ dispose() {} }) });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sprite._spriteMeshes.length, 1);
    assert.match(sprite._spriteMeshes[0].material.map.url, /jump\.png/);
    pending[0]({ clone: () => ({ dispose() {} }) });
    await new Promise(resolve => setImmediate(resolve));
    assert.match(sprite._spriteMeshes[0].material.map.url, /jump\.png/);
    assert.equal(sprite._spriteMeshes[0].material.map.needsUpdate, undefined);
});

test('Changing a sprite frame invalidates the directional shadow caster signature', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/DirectionalShadowCasterState.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.collectDirectionalShadowCasters = collectDirectionalShadowCasters;`, context);
    const vector = values => ({ values, toArray() { return this.values; } });
    const texture = { id: 1, version: 0, offset: vector([0, 0]), repeat: vector([0.5, 1]),
        center: vector([0, 0]), rotation: 0, wrapS: 1, wrapT: 1, flipY: true };
    const material = { id: 2, version: 0, visible: true, userData: {}, side: 2,
        shadowSide: null, alphaTest: 0.5, opacity: 1, map: texture };
    const node = { id: 3, isMesh: true, castShadow: true, layers: { test: () => true },
        matrixWorld: { elements: Array(16).fill(0) }, geometry: { id: 4, drawRange: { start: 0, count: 6 }, attributes: {}, groups: [] },
        material, userData: {} };
    const scene = { traverseVisible: callback => callback(node) };
    const camera = { layers: {} };
    const optimizer = { _getWorldSphere: () => null };
    const before = context.collectDirectionalShadowCasters(scene, camera, optimizer)[0].signature;
    texture.offset.values = [0.5, 0];
    const after = context.collectDirectionalShadowCasters(scene, camera, optimizer)[0].signature;
    assert.notEqual(before, after);
});

test('A new Sprite object displays a plane with the built-in Standard material', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.bindEngine({ absolutizePath: value => value });
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes.length, 1);
    assert.equal(sprite._spriteMeshes[0].material.name, 'Sprite Default');
    assert.equal(sprite._spriteMeshes[0].material.side, 2);
    assert.equal(sprite._spriteMeshes[0].material.map, null);
    sprite.updateSprite(0.25);
});

test('Sprite object retains animation grid, ranges, and layers in scene data', async () => {
    const { SpriteObj } = loadSpriteModule();
    const original = new SpriteObj();
    original.setAnimations([{ name: 'run', columns: 4, rows: 2, directions: 2, fps: 12,
        ranges: [{ start: 1, end: 4 }, { start: 5, end: 8 }],
        layers: [{ name: 'Body', path: 'body.png', visible: true }, { name: 'Sword', path: 'sword.png', visible: false }] }]);
    original.play('run');
    original.setDirection(1);
    const restored = new SpriteObj();
    restored.fromJSON(original.toJSON());
    assert.equal(restored.type, 'SpriteObj');
    assert.equal(restored.spriteDirection, 1);
    assert.equal(restored.spriteAnimations[0].ranges[1].start, 5);
    assert.equal(restored.animation.run.layer.Sword, false);
});

test('Per-animation Flip mirrors visual layers only for horizontal movement', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([
        { name: 'idle', columns: 1, rows: 1, directions: 1, fps: 0, flip: true,
            ranges: [{ start: 1, end: 1 }], layers: [{ name: 'Body', path: 'body.png' }, { name: 'Sword', path: 'sword.png' }] },
        { name: 'walk', columns: 1, rows: 1, directions: 1, fps: 8, flip: false,
            ranges: [{ start: 1, end: 1 }], layers: [{ name: 'Body', path: 'body.png' }] }
    ]);
    sprite.bindEngine({ absolutizePath: value => value });
    await sprite.refreshSprite();
    sprite.updateSprite(0.1);
    sprite.mesh.position.y = 2;
    sprite.updateSprite(0.1);
    assert.equal(sprite.spriteFacing, 1);
    sprite.mesh.position.x = -2;
    sprite.updateSprite(0.1);
    assert.equal(sprite.spriteFacing, -1);
    assert.equal(sprite.mesh.rotation.y, 0);
    assert.equal(sprite._spriteMeshes.length, 2);
    assert.equal(sprite._spriteMeshes.every(plane => plane.scale.x === -1), true);
    sprite.mesh.position.z = 5;
    sprite.updateSprite(0.1);
    assert.equal(sprite.spriteFacing, -1);
    sprite.play('walk');
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes[0].scale.x, 1);
    sprite.play('idle');
    await sprite.refreshSprite();
    assert.equal(sprite._spriteMeshes[0].scale.x, -1);
    sprite.mesh.position.x = 3;
    sprite.updateSprite(0.1);
    assert.equal(sprite.spriteFacing, 1);
    assert.equal(sprite._spriteMeshes.every(plane => plane.scale.x === 1), true);
    const restored = new SpriteObj();
    restored.fromJSON(sprite.toJSON());
    assert.equal(restored.spriteAnimations[0].flip, true);
    assert.equal(restored.spriteAnimations[1].flip, false);
});

test('Sprite animation speed multiplies frame rate and survives scene serialization', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 4, rows: 1, directions: 1, fps: 2, speed: 2,
        ranges: [{ start: 1, end: 4 }], layers: [] }]);
    sprite.updateSprite(0.25);
    assert.equal(sprite.spriteFrame, 2);
    sprite.animation.walk.speed = 0;
    sprite.updateSprite(1);
    assert.equal(sprite.spriteFrame, 2);
    assert.equal(sprite.toJSON().spriteAnimations[0].speed, 0);
    assert.equal(sprite.setAnimationSpeed('walk', -1), true);
    assert.equal(sprite.animation.walk.speed, -1);
    assert.equal(sprite.toJSON().spriteAnimations[0].speed, -1);
    assert.equal(sprite.setAnimationSpeed('walk', Number.NaN), false);
});

test('Negative sprite speed plays backward, wraps, and restarts from the direction end', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 4, rows: 2, directions: 2, fps: 2, speed: -1,
        ranges: [{ start: 1, end: 4 }, { start: 5, end: 8 }], layers: [] }]);
    assert.equal(sprite.spriteFrame, 4);
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 3);
    sprite.updateSprite(1.5);
    assert.equal(sprite.spriteFrame, 4);
    sprite.setDirection(1);
    assert.equal(sprite.spriteFrame, 8);
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 7);
    sprite.play('walk', true);
    assert.equal(sprite.spriteFrame, 8);
    const restored = new SpriteObj();
    restored.fromJSON(sprite.toJSON());
    assert.equal(restored.animation.walk.speed, -1);
    assert.equal(restored.spriteFrame, 8);
});

test('Non-looping reverse playback stops at the first frame and speed changes retain a middle frame', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 4, rows: 1, directions: 1, fps: 2, speed: -1,
        loop: false, ranges: [{ start: 1, end: 4 }], layers: [] }]);
    sprite.updateSprite(2);
    assert.equal(sprite.spriteFrame, 1);
    sprite.play('walk', true);
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 3);
    sprite.setAnimationSpeed('walk', 1);
    assert.equal(sprite.spriteFrame, 3);
    sprite.updateSprite(0.5);
    assert.equal(sprite.spriteFrame, 4);
    sprite.play('walk', true);
    assert.equal(sprite.spriteFrame, 1);
});

test('Editing the active animation to a negative speed starts reverse playback at its end', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'idle', columns: 3, rows: 1, directions: 1, fps: 3, speed: -1,
        ranges: [{ start: 1, end: 3 }], layers: [] }]);
    assert.equal(sprite.spriteFrame, 3);
    sprite.updateSprite(1 / 3);
    assert.equal(sprite.spriteFrame, 2);
});

test('Sprite loop and frame controls affect only the active direction range', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 4, rows: 2, directions: 2, fps: 2,
        ranges: [{ start: 1, end: 4 }, { start: 5, end: 8 }], layers: [] }]);
    sprite.setDirection(1);
    assert.equal(sprite.setSpriteFrame(99), true);
    assert.equal(sprite.spriteFrame, 8);
    assert.equal(sprite.setSpriteLoop('walk', false), true);
    assert.equal(sprite.animation.walk.speed, 1);
    assert.equal(sprite.spriteAnimations[0].loop, false);
    assert.equal(sprite.setSpriteLoop('missing', true), false);
    assert.equal(sprite.setSpriteFrame(Number.NaN), false);
    sprite.setSpriteFrame(6);
    assert.equal(sprite.spriteFrame, 6);
});

test('Sprite completion becomes true at a non-looping end and resets on restart', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 3, rows: 1, directions: 1, fps: 2, loop: false,
        ranges: [{ start: 1, end: 3 }], layers: [] }]);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    sprite.updateSprite(0.5);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    sprite.updateSprite(0.5);
    assert.equal(sprite.getSpriteCompletion().finished, true);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, true);
    sprite.updateSprite(1);
    assert.equal(sprite.getSpriteCompletion().finished, true);
    sprite.play('walk', true);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, false);
});

test('Looping sprites report the last frame without finishing; reverse playback finishes at the first frame', () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'walk', columns: 3, rows: 1, directions: 1, fps: 2, loop: true,
        ranges: [{ start: 1, end: 3 }], layers: [] }]);
    sprite.updateSprite(1);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, true);
    sprite.updateSprite(0.5);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, false);
    sprite.setSpriteLoop('walk', false);
    sprite.setAnimationSpeed('walk', -1);
    sprite.play('walk', true);
    assert.equal(sprite.getSpriteCompletion().finished, false);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, true);
    sprite.updateSprite(1);
    assert.equal(sprite.getSpriteCompletion().finished, true);
    assert.equal(sprite.getSpriteCompletion().atLastFrame, false);
    sprite.setSpriteFrame(2);
    assert.equal(sprite.getSpriteCompletion().finished, false);
});

test('Sprite sheet picker opens inside the Textures category and stores its relative path', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.bindSpriteInspectorControls = bindSpriteInspectorControls;`, context);
    const button = { dataset: { spriteAction: 'pick-layer', index: '0' }, addEventListener(_event, handler) { this.click = handler; } };
    const root = { querySelectorAll(selector) { return selector === '[data-sprite-action]' ? [button] : []; } };
    const object = {
        type: 'SpriteObj', _spriteEditorIndex: 0, materialSlots: [],
        spriteAnimations: [{ name: 'idle', layers: [{ name: 'Body', path: '', visible: true }] }],
        setAnimations(value) { this.spriteAnimations = value; }
    };
    let picker;
    context.bindSpriteInspectorControls(object, {
        documentRef: { getElementById: () => root },
        projectRoot: 'C:/project',
        relativizePath: () => '/textures/hero.png',
        showPicker(...args) { picker = args; }
    });
    button.click();
    assert.equal(picker[1], 'C:/project/textures');
    assert.equal(picker[4].rootPath, 'C:/project/textures');
    assert.equal(picker[4].rootLabel, 'Textures');
    picker[2]('C:/project/textures/hero.png');
    assert.equal(object.spriteAnimations[0].layers[0].path, 'textures/hero.png');
});

test('Changing sprite sheet through the picker replaces the rendered plane texture', async () => {
    const { SpriteObj } = loadSpriteModule();
    const sprite = new SpriteObj();
    sprite.setAnimations([{ name: 'idle', columns: 1, rows: 1, directions: 1, fps: 8,
        ranges: [{ start: 1, end: 1 }], layers: [{ name: 'Body', path: 'textures/first.png' }] }]);
    sprite.bindEngine({ absolutizePath: value => `C:/project/${value}` });
    await sprite.refreshSprite();
    assert.match(sprite._spriteMeshes[0].material.map.url, /first\.png/);
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.bindSpriteInspectorControls = bindSpriteInspectorControls;`, context);
    const button = { dataset: { spriteAction: 'pick-layer', index: '0' }, addEventListener(_event, handler) { this.click = handler; } };
    const root = { querySelectorAll(selector) { return selector === '[data-sprite-action]' ? [button] : []; } };
    let picker;
    context.bindSpriteInspectorControls(sprite, {
        documentRef: { getElementById: () => root }, projectRoot: 'C:/project',
        relativizePath: () => '/textures/second.png', showPicker(...args) { picker = args; }
    });
    button.click();
    picker[2]('C:/project/textures/second.png');
    await sprite.refreshSprite();
    assert.match(sprite._spriteMeshes[0].material.map.url, /second\.png/);
});

test('Selecting an animation and direction updates the 3D View preview', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.bindSpriteInspectorControls = bindSpriteInspectorControls;`, context);
    const selectButton = { dataset: { spriteAction: 'select', index: '1' }, addEventListener(_event, handler) { this.click = handler; } };
    const directionButton = { dataset: { spriteAction: 'preview-direction', index: '1' }, addEventListener(_event, handler) { this.click = handler; } };
    const previewInput = { dataset: { spriteField: 'editor-preview' }, checked: false, addEventListener(_event, handler) { this.change = handler; } };
    const root = { querySelectorAll(selector) { return selector === '[data-sprite-action]' ? [selectButton, directionButton] : [previewInput]; } };
    const object = {
        type: 'SpriteObj', spriteAnimations: [{ name: 'idle' }, { name: 'walk' }], spriteActiveAnimation: 'idle',
        play(name) { this.spriteActiveAnimation = name; }, setDirection(index) { this.spriteDirection = index; }
    };
    context.bindSpriteInspectorControls(object, { documentRef: { getElementById: () => root }, rebuildInspector() {} });
    selectButton.click();
    assert.equal(object.spriteActiveAnimation, 'walk');
    directionButton.click();
    assert.equal(object.spriteDirection, 1);
    previewInput.change();
    assert.equal(object.editorPreviewPlaying, false);
});

test('Frame ranges place each preview direction button beside its frame fields', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.buildSpriteInspectorContent = buildSpriteInspectorContent;`, context);
    const html = context.buildSpriteInspectorContent({
        type: 'SpriteObj', materialSlots: [], spriteActiveAnimation: 'walk', spriteDirection: 1,
        spriteAnimations: [{ name: 'walk', rows: 2, columns: 7, directions: 2, fps: 8, speed: 1.5, loop: true,
            layers: [], ranges: [{ start: 1, end: 6 }, { start: 7, end: 12 }] }]
    }, (_title, content) => content);
    assert.match(html, /sprite-range-row">\s*<button[^>]*data-sprite-action="preview-direction"[^>]*data-index="0"/);
    assert.match(html, /sprite-range-row">\s*<button[^>]*data-sprite-action="preview-direction"[^>]*data-index="1"/);
    assert.match(html, /data-sprite-field="editor-preview"[^>]*> Preview/);
    assert.match(html, /data-sprite-field="speed" value="1\.5"/);
    assert.doesNotMatch(html, /type="number" min="0"[^>]*data-sprite-field="speed"/);
    assert.match(html, /sprite-range-heading[\s\S]*sprite-range-preview[\s\S]*sprite-range-list/);
    assert.doesNotMatch(html, /sprite-preview-controls|sprite-direction-name/);
});

test('Inspector speed edit changes only the selected sprite animation', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.bindSpriteInspectorControls = bindSpriteInspectorControls;`, context);
    const speedInput = { dataset: { spriteField: 'speed' }, value: '-1.5',
        addEventListener(_event, handler) { this.change = handler; } };
    const root = { querySelectorAll(selector) { return selector === '[data-sprite-field]' ? [speedInput] : []; } };
    const object = {
        type: 'SpriteObj', _spriteEditorIndex: 1, spriteActiveAnimation: 'idle',
        spriteAnimations: [{ name: 'idle', speed: 1 }, { name: 'walk', speed: 1 }],
        setAnimationSpeed(name, value) {
            const animation = this.spriteAnimations.find(item => item.name === name);
            animation.speed = Number(value);
            return true;
        }
    };
    context.bindSpriteInspectorControls(object, { documentRef: { getElementById: () => root } });
    speedInput.change();
    assert.equal(object.spriteAnimations[0].speed, 1);
    assert.equal(object.spriteAnimations[1].speed, -1.5);
});

test('Inspector Flip checkbox edits only the selected animation', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/SpriteInspector.js'), 'utf8')
        .replace(/export function /g, 'function ');
    const context = {};
    vm.runInNewContext(`${source}\nglobalThis.spriteInspector = { buildSpriteInspectorContent, bindSpriteInspectorControls };`, context);
    const object = {
        type: 'SpriteObj', _spriteEditorIndex: 1, spriteActiveAnimation: 'idle', spriteDirection: 0,
        materialSlots: [], spriteAnimations: [
            { name: 'idle', flip: false, layers: [], ranges: [{ start: 1, end: 1 }], directions: 1 },
            { name: 'walk', flip: false, layers: [], ranges: [{ start: 1, end: 1 }], directions: 1 }
        ],
        setAnimations(value) { this.spriteAnimations = value; }
    };
    const html = context.spriteInspector.buildSpriteInspectorContent(object, (_title, content) => content);
    assert.match(html, /data-sprite-field="flip"[^>]*> Flip/);
    const flipInput = { dataset: { spriteField: 'flip' }, checked: true,
        addEventListener(_event, handler) { this.change = handler; } };
    const root = { querySelectorAll(selector) { return selector === '[data-sprite-field]' ? [flipInput] : []; } };
    context.spriteInspector.bindSpriteInspectorControls(object, { documentRef: { getElementById: () => root } });
    flipInput.change();
    assert.equal(object.spriteAnimations[0].flip, false);
    assert.equal(object.spriteAnimations[1].flip, true);
});

test('Sprite objects expose the same physics controls as GameObjects', () => {
    const controllerSource = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/PhysicsInspectorController.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '').replace('export function ', 'function ');
    const bindingSource = fs.readFileSync(path.join(__dirname, '../engine/editor/inspector/PhysicsInspectorBindingController.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '').replace('export function ', 'function ');
    const typeInput = { addEventListener(_event, handler) { this.change = handler; } };
    const context = {
        setEditorContextValue() {},
        buildCollisionLayersControl: () => '<div id="inspector-collisionGroup"></div><div id="inspector-collisionMask"></div>',
        bindCollisionLayersControl() {},
        document: { getElementById: id => id === 'inspector-physics-type' ? typeInput : null }
    };
    vm.runInNewContext(`${controllerSource}\n${bindingSource}\nglobalThis.physicsFactories = { createPhysicsInspectorController, createPhysicsInspectorBindingController };`, context);
    const windowRef = {};
    const ui = {
        row: (_label, content) => content, select: id => `<select id="${id}"></select>`,
        input: id => `<input id="${id}">`, checkbox: id => `<input id="${id}">`, header: label => label
    };
    const controller = context.physicsFactories.createPhysicsInspectorController({
        windowRef, createInspectorSection: (_title, content) => content, getEditorUI: () => ui
    });
    const sprite = { type: 'SpriteObj', physicsType: 'NONE', colliderType: 'BOX',
        colliderScale: { x: 1, y: 1, z: 1 }, colliderOffset: { x: 0, y: 0, z: 0 } };
    assert.match(controller.buildPhysicsInspectorContent(sprite), /inspector-physics-type/);
    const binding = context.physicsFactories.createPhysicsInspectorBindingController({
        windowRef, THREE: {}, PropertyChangeCommand: class {}, CompositeCommand: class {}
    });
    binding.bindPhysicsInspectorControls(sprite);
    assert.equal(typeof typeInput.change, 'function');
});
