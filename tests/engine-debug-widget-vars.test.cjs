const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForDebugTest() {
    const sourcePath = path.join(REPO_ROOT, 'engine/core/Engine.js');
    const source = await fs.readFile(sourcePath, 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('Engine debug stats include GUI widget variables marked for debug', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalLogicHost = {
        vars: [{ name: 'globalVisible', type: 'String', value: 'ok', debugEnabled: true }]
    };
    engine.gameObjects = [
        { name: 'Player', vars: [{ name: 'hp', type: 'Int', value: 20, debugEnabled: true }] }
    ];
    engine.guiManager = {
        asset: {
            interfaces: [{
                name: 'HUD',
                widgets: [{
                    id: 'slot_1',
                    logicName: 'slotOne',
                    name: 'Slot 1',
                    vars: [
                        { name: 'count', type: 'Int', value: 3, debugEnabled: true },
                        { name: 'hidden', type: 'String', value: 'nope', debugEnabled: false },
                        { name: 'meta', type: 'Object', value: { rarity: 'rare' }, debugEnabled: true }
                    ]
                }]
            }]
        }
    };

    const rows = engine._collectDebugStatsVariableRows();

    assert.deepEqual(rows.map((row) => `${row.owner}:${row.name}=${row.value}`), [
        'Global:globalVisible=ok',
        'Player:hp=20',
        'GUI/HUD/slotOne:count=3',
        'GUI/HUD/slotOne:meta={"rarity":"rare"}'
    ]);
});
