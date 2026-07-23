const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForToonLineTest() {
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

test('Toon Line invert excludes listed materials instead of inverting final pixels', async () => {
    const { Engine } = await loadEngineForToonLineTest();
    const engine = Object.create(Engine.prototype);
    const bodyMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { name: 'BodyMat', opacity: 1, transparent: false }
    };
    const weaponMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { name: 'WeaponMat', opacity: 1, transparent: false }
    };
    engine.scene = {
        traverse(callback) {
            [bodyMesh, weaponMesh].forEach(callback);
        }
    };

    const selectedOnlyHidden = engine._collectPostProcessHiddenNodes({
        materialNames: ['BodyMat']
    });
    assert.deepEqual(selectedOnlyHidden, [weaponMesh]);
    engine._restorePostProcessHiddenNodes(selectedOnlyHidden);

    const invertedHidden = engine._collectPostProcessHiddenNodes({
        materialNames: ['BodyMat'],
        invertMaterialFilter: true
    });
    assert.deepEqual(invertedHidden, [bodyMesh]);
    engine._restorePostProcessHiddenNodes(invertedHidden);

    const [effectSource, shaderSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/shaders/ToonLinePostShader.js'), 'utf8')
    ]);
    assert.match(effectSource, /label: 'Invert Materials'/);
    assert.match(effectSource, /invertMaterialFilter: config\.toonLineInvert === true && materialNames\.length > 0/);
    assert.doesNotMatch(shaderSource, /uniform float invert/);
    assert.doesNotMatch(shaderSource, /lineFactor = edgeMask/);
});
