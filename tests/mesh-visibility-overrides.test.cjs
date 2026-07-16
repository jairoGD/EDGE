const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Model mesh visibility overrides persist and drive the geometry inspector', async () => {
    const [gameObjectSource, engineSource, inspectorSource, bindingSource, commandsSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/ModelMaterialRenderInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/RenderInspectorBindingController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/history/Commands.js'), 'utf8')
    ]);

    assert.match(gameObjectSource, /this\.meshVisibilityOverrides = \[\]/);
    assert.match(gameObjectSource, /meshVisibilityOverrides: Array\.isArray\(this\.meshVisibilityOverrides\)/);
    assert.match(gameObjectSource, /data\.meshVisibilityOverrides/);
    assert.match(engineSource, /_getConfiguredMeshVisibility\(go, node\)/);
    assert.match(engineSource, /applyGameObjectMeshVisibilityOverrides\(go\)/);
    assert.match(engineSource, /this\.applyGameObjectMeshVisibilityOverrides\(gameObject\)/);
    assert.match(inspectorSource, /inspector-model-mesh-visible/);
    assert.match(inspectorSource, /inspector-model-mesh-copy/);
    assert.match(inspectorSource, /hide\.svg/);
    assert.match(inspectorSource, /show\.svg/);
    assert.match(inspectorSource, /copy\.svg/);
    assert.match(inspectorSource, /inspector-model-mesh-list/);
    assert.match(inspectorSource, /inspector-model-mesh-list-toggle/);
    assert.match(inspectorSource, /display:none/);
    assert.match(bindingSource, /meshVisibilityOverrides/);
    assert.match(bindingSource, /navigator\.clipboard/);
    assert.match(bindingSource, /updateMeshVisibilityButton/);
    assert.match(bindingSource, /meshListToggle/);
    assert.match(commandsSource, /this\.propertyPath === 'meshVisibilityOverrides'/);
});
