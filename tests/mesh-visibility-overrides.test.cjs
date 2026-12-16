const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('H toggles primitive visibility across editor frames', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        const getRuntimeConsoleBridge = () => null;
        const createDefaultPostProcessConfig = () => ({});
        ${sourceWithoutImports}
        //# sourceURL=engine/core/Engine.js
    `;
    const { Engine } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
    const engine = Object.create(Engine.prototype);
    const mesh = {
        isMesh: true,
        geometry: {},
        uuid: 'primitive-mesh',
        visible: true,
        traverse(visit) { visit(this); }
    };
    const primitive = { uuid: 'primitive', mesh, children: [], invisible: false, enabled: true };
    engine.gameObjects = [primitive];
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const hotkeys = createEditorHotkeysController({
        windowRef: { addEventListener() {} },
        documentRef: { activeElement: null },
        THREE: {},
        getEngine: () => engine,
        getLayoutManager: () => ({ hoveredPanel: { type: 'viewport' } }),
        getSelectedObjectUUIDs: () => [primitive.uuid]
    });
    const pressH = () => hotkeys.handleKeyDown({ code: 'KeyH', key: 'h', preventDefault() {} });

    pressH();
    assert.equal(primitive.invisible, true);
    engine._applyGameObjectVisibilityForCurrentMode(primitive);
    assert.equal(mesh.visible, false);
    assert.equal(mesh.userData.__edgeRuntimeMeshVisible, true);

    pressH();
    assert.equal(primitive.invisible, false);
    engine._applyGameObjectVisibilityForCurrentMode(primitive);
    assert.equal(mesh.visible, true);

    primitive.enabled = false;
    engine._applyGameObjectVisibilityForCurrentMode(primitive);
    assert.equal(mesh.visible, false);

    primitive.enabled = true;
    primitive.meshVisibilityOverrides = [{ uuid: mesh.uuid, visible: false }];
    engine._applyGameObjectVisibilityForCurrentMode(primitive);
    assert.equal(mesh.visible, false);
});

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
