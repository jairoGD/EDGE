const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const spriteNodeTypes = [
    'EDGE-sprite-set-animation', 'EDGE-sprite-set-direction',
    'EDGE-sprite-set-speed', 'EDGE-sprite-set-loop', 'EDGE-sprite-set-frame',
    'EDGE-sprite-set-layer-visible', 'EDGE-sprite-get-state', 'EDGE-sprite-get-layer-visible',
    'EDGE-sprite-check-end'
];

test('Sprite object nodes appear in their own category with Self fallback and signed speed', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry();
    for (const type of spriteNodeTypes) {
        const config = registry.getConfig(type);
        assert.equal(config.category, 'Sprite object', type);
        assert.equal(config.inputs.find(port => port.id === 'target').selfFallback, true, type);
    }
    const setAnimation = registry.getConfig('EDGE-sprite-set-animation');
    assert.equal(setAnimation.title, 'SET ANIMATION');
    assert.equal(setAnimation.inputs.some(port => port.id === 'visible'), false);
    assert.equal(setAnimation.inputs.some(port => port.id === 'restart'), false);
    assert.equal(registry.getConfig('EDGE-sprite-set-visible'), undefined);
    assert.equal(registry.getConfig('EDGE-sprite-play'), undefined);
    const speed = registry.getConfig('EDGE-sprite-set-speed').inputs.find(port => port.id === 'speed');
    assert.equal(speed.min, undefined);
    assert.ok(registry.getConfig('EDGE-sprite-get-state').outputs.some(port => port.id === 'frame'));
    assert.ok(registry.getConfig('EDGE-sprite-check-end').outputs.some(port => port.id === 'finished'));
    assert.ok(registry.getConfig('EDGE-sprite-check-end').outputs.some(port => port.id === 'atLastFrame'));
    const runnerSource = fs.readFileSync(path.join(__dirname, '../engine/core/LogicRunner.js'), 'utf8');
    assert.match(runnerSource, /this\._executeSpriteNode\(node, logicData, index\)/);
    assert.match(runnerSource, /'EDGE-sprite-get-state', 'EDGE-sprite-get-layer-visible'/);
});

test('Sprite nodes call the Sprite API for playback, reverse speed, layers, and state queries', async () => {
    const [{ SpriteAPI }, { SpriteNodeExecutionService }] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/api/SpriteAPI.js'),
        loadEsmModuleFromRepo('engine/core/services/SpriteNodeExecutionService.js')
    ]);
    const sprite = {
        type: 'SpriteObj', spriteActiveAnimation: 'idle', spriteDirection: 0, spriteFrame: 1,
        spriteAnimations: [
            { name: 'idle', speed: 1, loop: true, layers: [{ name: 'Body', visible: true }] },
            { name: 'walk', speed: 1, loop: true, layers: [{ name: 'Body', visible: true }, { name: 'Sword', visible: true }] }
        ],
        play(name, restart) { if (!this.spriteAnimations.some(item => item.name === name)) return false; this.spriteActiveAnimation = name; this.restarted = restart; return true; },
        setDirection(index) { this.spriteDirection = index; return true; },
        setAnimationSpeed(name, speed) { this.spriteAnimations.find(item => item.name === name).speed = Number(speed); return true; },
        setSpriteLoop(name, loop) { this.spriteAnimations.find(item => item.name === name).loop = loop; return true; },
        setSpriteFrame(frame) { this.spriteFrame = frame; return true; },
        getSpriteCompletion() { return { finished: false, atLastFrame: this.spriteFrame === 4 }; },
        setLayerVisible(name, layer, visible) { this.spriteAnimations.find(item => item.name === name).layers[Number(layer)].visible = visible; return true; }
    };
    sprite.animation = new Proxy({}, { get: (_target, name) => ({
        set visible(value) { if (value) sprite.play(name, false); else if (sprite.spriteActiveAnimation === name) sprite.spriteActiveAnimation = ''; }
    }) });
    const engine = { logic: {} };
    engine.logic.Sprite = new SpriteAPI(engine);
    const service = new SpriteNodeExecutionService(engine);
    let followed = 0;
    const run = (type, values) => {
        const node = { type, data: {} };
        const result = service.handleNode(node, {
            resolveData: (_node, field) => values[field],
            resolveTargetFromInput: (_node, _field, target) => target || sprite,
            followExec: () => { followed++; }
        });
        assert.equal(result.stop, true);
        return node.data;
    };
    assert.equal(run('EDGE-sprite-set-animation', { animationName: 'walk', restart: true }).success, true);
    assert.equal(sprite.spriteActiveAnimation, 'walk');
    assert.equal(sprite.restarted, false);
    assert.equal(run('EDGE-sprite-set-speed', { speed: -1.5 }).success, true);
    assert.equal(sprite.spriteAnimations[1].speed, -1.5);
    assert.equal(run('EDGE-sprite-set-direction', { direction: 1 }).success, true);
    assert.equal(run('EDGE-sprite-set-frame', { frame: 4 }).success, true);
    assert.equal(run('EDGE-sprite-set-loop', { loop: false }).success, true);
    assert.equal(run('EDGE-sprite-set-layer-visible', { layer: '1', visible: false }).success, true);
    assert.equal(run('EDGE-sprite-get-layer-visible', { layer: 'Sword' }).visible, false);
    assert.deepEqual(run('EDGE-sprite-get-state', {}), {
        animation: 'walk', visible: true, direction: 1, frame: 4, speed: -1.5, loop: false
    });
    assert.deepEqual(run('EDGE-sprite-check-end', {}), {
        animation: 'walk', finished: false, atLastFrame: true
    });
    assert.equal(run('EDGE-sprite-set-animation', { animationName: 'missing' }).success, false);
    assert.equal(run('EDGE-sprite-set-speed', { target: { type: 'GameObject' }, speed: 2 }).success, false);
    assert.equal(followed, 8);
});
