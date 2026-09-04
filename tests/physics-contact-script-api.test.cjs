const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('physics contact state supports non-consuming collision and trigger queries with normal parameters', async () => {
    const { PhysicsContactState } = await loadEsmModuleFromRepo(
        'engine/core/services/PhysicsContactState.js'
    );
    const contacts = new PhysicsContactState();
    const player = { uuid: 'player-uuid', name: 'Player', tags: ['Player'] };
    const enemy = { uuid: 'enemy-uuid', name: 'Enemy_01', tags: ['Enemy', 'Damageable'] };
    const floor = { uuid: 'floor-uuid', name: 'Floor', tags: ['World'] };

    contacts.beginFrame();
    const enter = contacts.record('collision', 'enter', player, enemy);
    contacts.record('collision', 'stay', player, enemy);
    contacts.record('collision', 'stay', player, floor);
    contacts.record('trigger', 'enter', player, floor);

    assert.equal(contacts.query(player, 'collision', 'enter'), enter);
    assert.equal(contacts.query(player, 'collision', 'enter'), enter, 'queries must not consume events');
    assert.equal(contacts.query(player, 'collision', 'enter', enemy), enter);
    assert.equal(contacts.query(player, 'collision', 'enter', 'Enemy_01'), enter);
    assert.equal(contacts.query(player, 'collision', 'enter', 'enemy-uuid'), enter);
    assert.equal(contacts.query(player, 'collision', 'enter', 'Enemy'), enter);
    assert.equal(contacts.query(player, 'collision', 'enter', enemy, 'Damageable'), enter);
    assert.equal(contacts.query(player, 'collision', 'enter', enemy, 'World'), null);
    assert.equal(contacts.query(player, 'trigger', 'enter', floor).other, floor);
    assert.equal(contacts.query(enemy, 'collision', 'enter'), null, 'contacts are directional per self object');

    contacts.beginFrame();
    assert.equal(contacts.query(player, 'collision', 'enter'), null, 'enter only lasts for one physics frame');
    assert.equal(contacts.query(player, 'collision', 'stay'), null);
});

test('physics contact state removes contacts involving destroyed objects', async () => {
    const { PhysicsContactState } = await loadEsmModuleFromRepo(
        'engine/core/services/PhysicsContactState.js'
    );
    const contacts = new PhysicsContactState();
    const trigger = { uuid: 'trigger', name: 'Trigger', tags: [] };
    const player = { uuid: 'player', name: 'Player', tags: ['Player'] };

    contacts.beginFrame();
    contacts.record('trigger', 'stay', trigger, player);
    assert.ok(contacts.query(trigger, 'trigger', 'stay'));
    contacts.removeObject(player);
    assert.equal(contacts.query(trigger, 'trigger', 'stay'), null);
});

test('GameObject physics queries decode Python target and tag keyword arguments', async () => {
    const { wrapPythonKeywordCallable } = await loadEsmModuleFromRepo(
        'engine/core/PythonKeywordArguments.js'
    );
    const triggerEnter = wrapPythonKeywordCallable(
        (target = null, tag = '') => ({ target, tag }),
        ['target', 'tag'],
        'triggerEnter'
    );
    const player = { uuid: 'player', tags: ['Player'] };

    const tagOnly = triggerEnter({ __kwargtrans__: true, tag: 'Player' });
    assert.equal(tagOnly.target, null);
    assert.equal(tagOnly.tag, 'Player');

    const targetAndTag = triggerEnter(player, {
        __kwargtrans__: true,
        tag: 'Damageable'
    });
    assert.equal(targetAndTag.target, player);
    assert.equal(targetAndTag.tag, 'Damageable');

    const namedTarget = triggerEnter({ __kwargtrans__: true, target: player });
    assert.equal(namedTarget.target, player);
    assert.equal(namedTarget.tag, '');
});

test('engine and GameObject expose collision polling from the existing physics event pass', async () => {
    const [engineSource, objectApiSource, gameObjectSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8')
    ]);

    assert.match(engineSource, /this\.physicsContacts\.beginFrame\(\)/);
    assert.match(engineSource, /record\('collision', 'enter', go1, go2\)/);
    assert.match(engineSource, /record\('collision', 'stay', go2, go1\)/);
    assert.match(engineSource, /record\('collision', 'exit', go1, go2\)/);
    assert.match(engineSource, /record\('trigger', 'enter'/);
    assert.match(engineSource, /record\('trigger', 'stay'/);
    assert.match(engineSource, /record\('trigger', 'exit'/);
    assert.match(objectApiSource, /checkCollision\(selfReference, target = null, tag = ''\)/);

    for (const method of [
        'collisionEnter', 'collisionStay', 'checkCollision', 'collisionExit',
        'triggerEnter', 'triggerStay', 'triggerExit'
    ]) {
        assert.match(gameObjectSource, new RegExp(`${method}\\(target = null, tag = ''\\)`));
    }
});

test('collision callbacks and polling methods are documented in JavaScript and Python stubs', async () => {
    const [typeScriptStub, pythonStub, documentation] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-collisions.md'), 'utf8')
    ]);

    assert.match(typeScriptStub, /collisionEnter\(target\?: EdgeTargetRef \| null, tag\?: string\): EdgePhysicsContact \| null/);
    assert.match(typeScriptStub, /triggerStay\(target\?: EdgeTargetRef \| null, tag\?: string\): EdgePhysicsContact \| null/);
    assert.doesNotMatch(typeScriptStub, /EdgePhysicsContactQuery/);
    assert.match(typeScriptStub, /function onCollisionEnter\(other: EdgeGameObject\): void/);
    assert.match(typeScriptStub, /function onTriggerExit\(other: EdgeGameObject\): void/);
    assert.match(pythonStub, /def collisionEnter\(self, target: Optional\[EdgeTargetRef\] = \.\.\., tag: str = \.\.\.\)/);
    assert.match(pythonStub, /def triggerStay\(self, target: Optional\[EdgeTargetRef\] = \.\.\., tag: str = \.\.\.\)/);
    assert.doesNotMatch(pythonStub, /EdgePhysicsContactQuery/);
    assert.match(pythonStub, /def onCollisionEnter\(other: EdgeGameObject\) -> None/);
    assert.match(pythonStub, /def onTriggerExit\(other: EdgeGameObject\) -> None/);
    assert.match(documentation, /self\.checkCollision\(target, tag\)/);
    assert.doesNotMatch(documentation, /collisionEnter\(\{/);
    assert.match(documentation, /No additional raycast or physics-world scan/);
});
