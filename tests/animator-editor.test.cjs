const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Animator editor remaps an open asset after file or parent folder rename', async () => {
    const { remapOpenAnimatorPath } = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorEditorPanel.js');
    assert.equal(
        remapOpenAnimatorPath('C:\\project\\actions\\Hero.anmtr', 'C:/project/actions/Hero.anmtr', 'C:/project/actions/Player.anmtr'),
        'C:/project/actions/Player.anmtr'
    );
    assert.equal(
        remapOpenAnimatorPath('C:/project/actions/combat/Hero.anmtr', 'C:/project/actions/combat', 'C:/project/actions/fight'),
        'C:/project/actions/fight/Hero.anmtr'
    );
    assert.equal(remapOpenAnimatorPath('C:/project/actions/Hero.anmtr', 'C:/project/actions/Other.anmtr', 'C:/project/actions/Renamed.anmtr'), '');
    assert.equal(remapOpenAnimatorPath('C:/project/actions/Hero.anmtr', 'C:/project/actions/Hero.anmtr', 'C:/project/actions/Hero.action'), '');
});

test('Animator asset preserves action states, transition blend timing, and parameter conditions', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    const document = animator.createAnimatorDocument('Character');
    const idle = animator.createAnimatorState('Idle', 40, 60);
    const run = animator.createAnimatorState('Run', 300, 60);
    idle.actionPath = 'actions/idle.action';
    run.actionPath = 'actions/run.action';
    document.layers[0].states.push(idle, run);
    document.layers[0].defaultStateId = idle.id;
    const speed = animator.createAnimatorParameter('Speed', 'float');
    document.parameters.push(speed);
    const transition = animator.createAnimatorTransition(idle.id, run.id);
    transition.hasExitTime = false;
    transition.duration = 0.35;
    transition.conditions.push({ ...animator.createAnimatorCondition(speed), operator: 'greater', value: 0.2 });
    document.layers[0].transitions.push(transition);

    const loaded = animator.normalizeAnimatorDocument(JSON.parse(JSON.stringify(document)));
    assert.equal(animator.validateAnimatorDocument(loaded), '');
    assert.equal(loaded.layers[0].defaultStateId, idle.id);
    assert.equal(loaded.layers[0].states[1].actionPath, 'actions/run.action');
    assert.equal(loaded.layers[0].transitions[0].duration, 0.35);
    assert.deepEqual(loaded.layers[0].transitions[0].conditions.map((condition) => [condition.parameterId, condition.operator, condition.value]), [
        [speed.id, 'greater', 0.2]
    ]);
});

test('Animator rejects a transition with neither Exit Time nor a condition', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    const document = animator.createAnimatorDocument();
    const first = animator.createAnimatorState('A');
    const second = animator.createAnimatorState('B');
    document.layers[0].states.push(first, second);
    document.layers[0].defaultStateId = first.id;
    const transition = animator.createAnimatorTransition(first.id, second.id);
    transition.hasExitTime = false;
    document.layers[0].transitions.push(transition);
    assert.match(animator.validateAnimatorDocument(document), /needs at least one condition/);
    assert.throws(() => animator.normalizeAnimatorDocument({ assetType: 'edge-action-source', version: 1 }), /not an EDGE Animator/);
});

test('Animator numeric conditions start with the equals operator', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    for (const type of ['int', 'float']) {
        const condition = animator.createAnimatorCondition(animator.createAnimatorParameter('Value', type));
        assert.equal(condition.operator, 'equal');
        assert.equal(condition.value, 0);
    }
    const boolCondition = animator.createAnimatorCondition(animator.createAnimatorParameter('Active', 'bool'));
    assert.equal(boolCondition.operator, 'true');
    const stringCondition = animator.createAnimatorCondition(animator.createAnimatorParameter('State', 'string'));
    assert.equal(stringCondition.operator, 'equal');
    assert.equal(stringCondition.value, '');
});

test('Animator preserves string variables and transition values when saved and reopened', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    const document = animator.createAnimatorDocument();
    const idle = animator.createAnimatorState('Idle');
    const attack = animator.createAnimatorState('Attack');
    const state = animator.createAnimatorParameter('State', 'string');
    document.parameters.push(state);
    document.layers[0].states.push(idle, attack);
    document.layers[0].defaultStateId = idle.id;
    const transition = animator.createAnimatorTransition(idle.id, attack.id);
    transition.hasExitTime = false;
    transition.conditions.push({ ...animator.createAnimatorCondition(state), value: 'Attack 3' });
    document.layers[0].transitions.push(transition);
    const restored = animator.normalizeAnimatorDocument(JSON.parse(JSON.stringify(document)));
    assert.equal(animator.validateAnimatorDocument(restored), '');
    assert.equal(restored.parameters[0].type, 'string');
    assert.equal(restored.layers[0].transitions[0].conditions[0].value, 'Attack 3');
});

test('Animator always restores the movable Start entry and supports parallel transitions', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    const document = animator.createAnimatorDocument();
    assert.deepEqual(document.layers[0].start, { x: 40, y: 130 });
    const first = animator.createAnimatorState('Idle');
    const second = animator.createAnimatorState('Run');
    document.layers[0].states.push(first, second);
    document.layers[0].defaultStateId = first.id;
    document.layers[0].start = { x: -50, y: 80 };
    document.layers[0].transitions.push(animator.createAnimatorTransition(first.id, second.id));
    document.layers[0].transitions.push(animator.createAnimatorTransition(first.id, second.id));
    const restored = animator.normalizeAnimatorDocument(JSON.parse(JSON.stringify(document)));
    assert.deepEqual(restored.layers[0].start, { x: -50, y: 80 });
    assert.equal(restored.layers[0].defaultStateId, first.id);
    assert.equal(restored.layers[0].transitions.length, 2);
    assert.deepEqual(animator.normalizeAnimatorDocument({ ...document, layers: [{ ...document.layers[0], start: undefined }] }).layers[0].start, { x: 40, y: 130 });
});

test('Animator connection paths attach to node edges and separate parallel arrows', async () => {
    const { animatorConnectionGeometry } = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorGraphView.js');
    const from = { x: 20, y: 30 };
    const to = { x: 330, y: 140 };
    const first = animatorConnectionGeometry(from, to, 1);
    const second = animatorConnectionGeometry(from, to, 2);
    assert.match(first.d, /^M 194 /);
    assert.notEqual(first.d, second.d);
    assert.notDeepEqual(first.midpoint, second.midpoint);
    const reverse = animatorConnectionGeometry(to, from, -10);
    const forward = animatorConnectionGeometry(from, to, 10);
    const coordinates = (path) => path.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const outgoing = coordinates(forward);
    const incoming = coordinates(reverse);
    assert.notDeepEqual(outgoing.slice(0, 2), incoming.slice(-2));
    assert.notDeepEqual(outgoing.slice(-2), incoming.slice(0, 2));
});

test('Animator variable bindings use local object names or existing typed Game Controller globals', async () => {
    const animator = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorDocument.js');
    const globals = animator.getAnimatorGlobalVariables({ globalVars: [
        { name: 'Running', type: 'Boolean' }, { name: 'Score', type: 'Int' },
        { name: 'Speed', type: 'Float' }, { name: 'Caption', type: 'String' }
    ] });
    assert.deepEqual(globals, [
        { name: 'Caption', type: 'string' }, { name: 'Running', type: 'bool' },
        { name: 'Score', type: 'int' }, { name: 'Speed', type: 'float' }
    ]);
    const document = animator.createAnimatorDocument();
    const local = animator.createAnimatorParameter('Jumping', 'bool');
    const global = animator.createAnimatorParameter('Speed', 'float');
    global.scope = 'global';
    document.parameters.push(local, global);
    assert.equal(animator.validateAnimatorDocument(document, globals), '');
    const restored = animator.normalizeAnimatorDocument(JSON.parse(JSON.stringify(document)));
    assert.deepEqual(restored.parameters.map((entry) => [entry.scope, entry.name, entry.type]), [
        ['local', 'Jumping', 'bool'], ['global', 'Speed', 'float']
    ]);
    assert.match(animator.validateAnimatorDocument(document, []), /Missing global variable/);
    assert.match(animator.validateAnimatorDocument(document, [{ name: 'Speed', type: 'int' }]), /type changed/);
});
