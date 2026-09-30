const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('sendMessage uses message, optional content, then optional target', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const sender = { uuid: 'sender-id', name: 'Player' };
    const target = { uuid: 'target-id', name: 'Door' };
    const calls = [];
    const engine = {
        logic: { _activeScriptOwner: sender },
        sendLogicMessage(object, name, content, options) {
            calls.push({ object, name, content, options });
            return { id: calls.length, name, content, sender: options.sender, target: object };
        }
    };
    const system = new SystemAPI(engine);

    const targeted = system._sendMessage('open', { key: 2 }, target);
    assert.equal(targeted.success, true);
    assert.equal(targeted.broadcast, false);
    assert.equal(calls[0].object, target);
    assert.equal(calls[0].name, 'open');
    assert.deepEqual(calls[0].content, { key: 2 });
    assert.equal(calls[0].options.sender, sender);

    const broadcast = system._sendMessage('startDialog');
    assert.equal(broadcast.broadcast, true);
    assert.equal(calls[1].object, null);
    assert.equal(calls[1].options.broadcast, true);
});

test('receiveMessage polls and consumes the current script queue', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const player = { uuid: 'player-id', name: 'Player' };
    const npc = { uuid: 'npc-id', name: 'NPC' };
    const script = {
        _pendingLogicMessages: [
            { id: 1, name: 'damage', content: 10, sender: npc, senderUuid: npc.uuid, senderName: npc.name },
            { id: 2, name: 'endDialog', content: null, sender: player, senderUuid: player.uuid, senderName: player.name }
        ]
    };
    const engine = {
        logic: { _activeScriptRuntime: script },
        getGameObjectByUUID(uuid) {
            return uuid === npc.uuid ? npc : (uuid === player.uuid ? player : null);
        },
        getGameObjectByName(name) {
            return name === npc.name ? npc : (name === player.name ? player : null);
        }
    };
    const system = new SystemAPI(engine);

    assert.equal(system._receiveMessage('damage', 20), false);
    assert.equal(system._receiveMessage('damage', 10, player), false);
    assert.equal(script._pendingLogicMessages.length, 2);
    assert.equal(system._receiveMessage('DAMAGE', 10, npc), true);
    assert.equal(system._getReceivedMessageContent(), 10);
    assert.equal(script._pendingLogicMessages.length, 1);
    assert.equal(system._receiveMessage('damage'), false);
    assert.equal(system._getReceivedMessageContent(), 10);
    assert.equal(system._receiveMessage('endDialog'), true);
    assert.equal(system._getReceivedMessageContent(), null);
    assert.equal(script._pendingLogicMessages.length, 0);
});

test('receiveMessage can match structured content and sender references', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const sender = { uuid: 'npc-id', name: 'Guide' };
    const script = {
        _pendingLogicMessages: [
            { id: 3, name: 'quest', content: { id: 4, active: true }, sender, senderUuid: sender.uuid, senderName: sender.name }
        ]
    };
    const system = new SystemAPI({ logic: { _activeScriptRuntime: script } });

    assert.equal(system._receiveMessage('quest', { id: 4, active: true }, 'guide'), true);
    assert.equal(script._pendingLogicMessages.length, 0);
});

test('runtime and stubs expose the positional polling contract', async () => {
    const [logicSource, engineSource, typeScriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(logicSource, /sendMessage\(messageName, content = undefined, targetReference = undefined/);
    assert.match(logicSource, /receiveMessage\(messageName, content = undefined, senderReference = undefined/);
    assert.match(logicSource, /getReceivedMessageContent\(\)/);
    assert.match(engineSource, /this\.logic\._activeScriptRuntime = script/);
    assert.match(typeScriptStub, /receiveMessage\(\s*messageName: string,\s*content\?: any,\s*sender\?: EdgeTargetRef \| null/s);
    assert.match(pythonStub, /def receiveMessage\(self, messageName: str, content: Any = \.\.\., sender: Optional\[EdgeTargetRef\] = \.\.\.\) -> bool/);
    assert.match(pythonStub, /def getReceivedMessageContent\(self\) -> Any/);
});
