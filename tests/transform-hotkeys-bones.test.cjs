const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(other) { return this.set(other.x, other.y, other.z); }
    clone() { return new Vector3(this.x, this.y, this.z); }
}

class Euler extends Vector3 {}

class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.set(x, y, z, w); }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(other) { return this.set(other.x, other.y, other.z, other.w); }
    clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
}

function createKeyEvent(code, timeStamp, overrides = {}) {
    return {
        code,
        key: code.slice(3).toLowerCase(),
        timeStamp,
        repeat: false,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...overrides
    };
}

function createHotkeyHarness(options = {}) {
    const listeners = [];
    const windowRef = {
        editorPreferences: {},
        addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
        removeEventListener() {},
        ...options.windowRef
    };
    const documentRef = { activeElement: null, getElementById() { return null; } };
    return {
        windowRef,
        documentRef,
        getKeydown() {
            return listeners.find((entry) => entry.type === 'keydown' && entry.capture !== true)?.listener;
        },
        getKeydownCapture() {
            return listeners.find((entry) => entry.type === 'keydown' && entry.capture === true)?.listener;
        }
    };
}

test('mesh edit captures selection, duplication, and loop cut shortcuts before object actions', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const actions = [];
    let loopPhase = 0;
    let bevelActive = false;
    let slideActive = false;
    let moveActive = false;
    let inflateActive = false;
    let knifeActive = false;
    const meshEdit = {
        isActive: () => true,
        isKnifeActive: () => knifeActive,
        knife: () => { knifeActive = true; actions.push('knife'); },
        newKnifeStroke: () => actions.push('knife-stroke'),
        toggleKnifeThrough: () => actions.push('knife-through'),
        confirmKnife: () => { knifeActive = false; actions.push('confirm-knife'); },
        cancelKnife: () => { knifeActive = false; actions.push('cancel-knife'); },
        isInflateActive: () => inflateActive,
        inflateSelection: () => { inflateActive = true; actions.push('inflate'); },
        inputInflate: event => actions.push(`inflate-${event.code}`),
        cancelInflate: () => { inflateActive = false; actions.push('cancel-inflate'); },
        isLoopCutActive: () => loopPhase > 0,
        isBevelActive: () => bevelActive,
        isSlideActive: () => slideActive,
        slideSelection: () => { actions.push('slide-selection'); slideActive = true; },
        confirmSlide: () => { actions.push('confirm-slide'); slideActive = false; },
        cancelSlide: () => { actions.push('cancel-slide'); slideActive = false; },
        toggleSelectAll: () => actions.push('toggle-all'),
        selectLinked: () => actions.push('select-linked'),
        invertSelection: () => actions.push('invert-selection'),
        growSelection: () => actions.push('grow-selection'),
        shrinkSelection: () => actions.push('shrink-selection'),
        hideSelection: () => actions.push('hide-mesh'),
        revealHidden: () => actions.push('reveal-mesh'),
        clearSelection: () => actions.push('clear'),
        duplicateSelection: () => actions.push('duplicate-mesh'),
        loopCut: () => { actions.push('loop-cut'); loopPhase = 1; },
        confirmLoopCut: () => {
            actions.push('confirm-loop'); loopPhase = 0;
        },
        cancelLoopCut: () => { actions.push('cancel-loop'); loopPhase = 0; },
        deleteSelection: () => actions.push('delete-mesh'),
        connectSelection: () => actions.push('connect-vertices'),
        focusSelection: () => actions.push('focus-mesh'),
        bevel: () => { actions.push('bevel'); bevelActive = true; },
        confirmBevel: () => { actions.push('confirm-bevel'); bevelActive = false; },
        cancelBevel: () => { actions.push('cancel-bevel'); bevelActive = false; }
    };
    const harness = createHotkeyHarness({ windowRef: {
        layoutMgr: { hoveredPanel: { type: 'viewport' } }, __meshEditController: meshEdit,
        startViewportModalTransform: () => { moveActive = true; actions.push('move'); },
        isViewportModalTransformActive: () => moveActive,
        cancelViewportModalTransform: () => { moveActive = false; actions.push('cancel-move'); }
    } });
    createEditorHotkeysController({ windowRef: harness.windowRef, documentRef: harness.documentRef, THREE: {} });
    const capture = harness.getKeydownCapture();
    for (const [code, modifiers] of [
        ['KeyA', {}], ['KeyA', { ctrlKey: true }], ['KeyA', { altKey: true }],
        ['KeyD', { shiftKey: true }], ['KeyR', { ctrlKey: true }], ['Enter', {}], ['Delete', {}],
        ['KeyR', { ctrlKey: true }], ['Escape', {}], ['KeyF', {}],
        ['KeyB', { ctrlKey: true }], ['Enter', {}], ['KeyB', { ctrlKey: true }], ['Escape', {}],
        ['KeyG', {}], ['KeyG', { repeat: true }], ['KeyG', {}], ['Enter', {}], ['KeyJ', {}],
        ['KeyS', { altKey: true }], ['Digit2', {}], ['Escape', {}],
        ['KeyK', {}], ['KeyE', {}], ['KeyZ', {}], ['Enter', {}], ['KeyK', {}], ['Escape', {}],
        ['KeyL', {}], ['KeyI', { ctrlKey: true }],
        ['Equal', {ctrlKey:true,shiftKey:true}], ['NumpadAdd', {ctrlKey:true}],
        ['Minus', {ctrlKey:true}], ['NumpadSubtract', {ctrlKey:true}],
        ['Equal', {ctrlKey:true,repeat:true}], ['KeyH', {}], ['KeyH', {altKey:true}]
    ]) {
        const event = createKeyEvent(code, 100, modifiers);
        capture(event);
        assert.equal(event.defaultPrevented, true, code);
    }
    assert.deepEqual(actions, ['toggle-all', 'toggle-all', 'clear', 'duplicate-mesh', 'loop-cut',
        'confirm-loop', 'delete-mesh', 'loop-cut', 'cancel-loop', 'focus-mesh',
        'bevel', 'confirm-bevel', 'bevel', 'cancel-bevel', 'move', 'cancel-move', 'slide-selection', 'confirm-slide', 'connect-vertices',
        'inflate', 'inflate-Digit2', 'cancel-inflate', 'knife', 'knife-stroke', 'confirm-knife', 'knife', 'cancel-knife', 'select-linked', 'invert-selection',
        'grow-selection','grow-selection','shrink-selection','shrink-selection','hide-mesh','reveal-mesh']);
});

test('pressing W, E, or R twice starts its cursor-bound transform without key-repeat activation', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const selectedModes = [];
    const modalModes = [];
    const harness = createHotkeyHarness({
        windowRef: {
            startViewportModalTransform(mode) { modalModes.push(mode); return true; }
        }
    });
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        setMode(mode) { selectedModes.push(mode); }
    });
    const keydown = harness.getKeydown();

    keydown(createKeyEvent('KeyW', 100));
    keydown(createKeyEvent('KeyW', 350));
    assert.deepEqual(selectedModes, ['translate']);
    assert.deepEqual(modalModes, ['translate']);

    keydown(createKeyEvent('KeyE', 1000));
    keydown(createKeyEvent('KeyE', 1050, { repeat: true }));
    assert.deepEqual(modalModes, ['translate']);
    keydown(createKeyEvent('KeyE', 1250));
    assert.deepEqual(modalModes, ['translate', 'rotate']);

    keydown(createKeyEvent('KeyR', 2000));
    keydown(createKeyEvent('KeyR', 2600));
    assert.deepEqual(modalModes, ['translate', 'rotate']);
});

test('Dynamic mode replaces W/E/R modes with Blender-style G/R/S modal transforms', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const modalModes = [];
    const constrainedAxes = [];
    const excludedAxes = [];
    const rawAxes = [];
    let modalActive = false;
    let activeMode = null;
    let confirms = 0;
    let cancels = 0;
    const harness = createHotkeyHarness({
        windowRef: {
            isDynamicTransformMode: true,
            startViewportModalTransform(mode) {
                modalModes.push(mode);
                modalActive = true;
                activeMode = mode;
                return true;
            },
            isViewportModalTransformActive() { return modalActive; },
            getViewportModalTransformMode() { return activeMode; },
            setViewportModalTransformAxisRaw(axis) { rawAxes.push(axis); return true; },
            setViewportModalTransformAxis(axis) { constrainedAxes.push(axis); },
            setViewportModalTransformAxisExclusion(axis) { excludedAxes.push(axis); },
            confirmViewportModalTransform() { confirms += 1; modalActive = false; activeMode = null; },
            cancelViewportModalTransform() { cancels += 1; modalActive = false; activeMode = null; }
        }
    });
    const standardModes = [];
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        setMode(mode) { standardModes.push(mode); }
    });
    const keydown = harness.getKeydown();

    const moveEvent = createKeyEvent('KeyG', 100);
    keydown(moveEvent);
    keydown(createKeyEvent('KeyX', 110));
    keydown(createKeyEvent('KeyY', 120, { shiftKey: true }));
    keydown(createKeyEvent('Enter', 130));
    keydown(createKeyEvent('KeyR', 200));
    keydown(createKeyEvent('KeyR', 205));
    keydown(createKeyEvent('Escape', 210));
    keydown(createKeyEvent('KeyS', 300));
    keydown(createKeyEvent('Enter', 310));
    const legacyMove = createKeyEvent('KeyW', 400);
    const legacyRotate = createKeyEvent('KeyE', 410);
    keydown(legacyMove);
    keydown(legacyRotate);

    assert.deepEqual(modalModes, ['translate', 'rotate', 'scale']);
    assert.deepEqual(constrainedAxes, ['X']);
    assert.deepEqual(excludedAxes, ['Z']);
    assert.deepEqual(rawAxes, ['ROTATE_TRACKBALL']);
    assert.equal(confirms, 2);
    assert.equal(cancels, 1);
    assert.deepEqual(standardModes, []);
    assert.equal(moveEvent.defaultPrevented, true);
    assert.equal(legacyMove.defaultPrevented, true);
    assert.equal(legacyRotate.defaultPrevented, true);
});

test('Dynamic modal transforms accept numeric keypad values before viewport shortcuts', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const numericKeys = [];
    let modalActive = false;
    const harness = createHotkeyHarness({
        windowRef: {
            isDynamicTransformMode: true,
            startViewportModalTransform() { modalActive = true; return true; },
            isViewportModalTransformActive() { return modalActive; },
            inputViewportModalTransformNumber(key) { numericKeys.push(key); return true; }
        }
    });
    createEditorHotkeysController({ windowRef: harness.windowRef, documentRef: harness.documentRef, THREE: {} });
    const keydown = harness.getKeydown();
    keydown(createKeyEvent('KeyR', 100));
    const keys = ['Numpad9', 'Numpad0', 'NumpadDecimal', 'Numpad5', 'Backspace', 'NumpadSubtract'];
    keys.forEach((code, index) => {
        const event = createKeyEvent(code, 110 + index);
        keydown(event);
        assert.equal(event.defaultPrevented, true, `${code} should be used by the active transform`);
    });
    assert.deepEqual(numericKeys, ['9', '0', '.', '5', 'Backspace', '-']);
});

test('Viewport display digits and Shift+N yield to transform input and text fields', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const renderModes = [], numbers = [];
    let modal = false, editing = true, recalculations = 0;
    const engine = { isPlaying: false };
    const layoutMgr = { hoveredPanel: { type: 'viewport' } };
    const harness = createHotkeyHarness({ windowRef: {
        engineRef: engine,
        layoutMgr,
        setViewportDisplayMode: mode => renderModes.push(mode),
        __meshEditController: {
            isActive: () => editing,
            recalculateNormalsSelection: () => recalculations++
        },
        isDynamicTransformMode: true,
        startViewportModalTransform(mode) { modal = mode === 'rotate'; return modal; },
        isViewportModalTransformActive: () => modal,
        inputViewportModalTransformNumber(key) { numbers.push(key); return true; },
        confirmViewportModalTransform() { modal = false; }
    } });
    createEditorHotkeysController({ windowRef: harness.windowRef, documentRef: harness.documentRef, THREE: {} });
    const dispatch = (code, overrides) => {
        const event = createKeyEvent(code, 100, overrides);
        harness.getKeydownCapture()(event);
        if (!event.defaultPrevented) harness.getKeydown()(event);
        return event;
    };

    dispatch('KeyN');
    dispatch('KeyN', { shiftKey: true });
    dispatch('KeyN', { shiftKey: true, repeat: true });
    assert.equal(recalculations, 1);
    for (const code of ['Digit1', 'Digit2', 'Digit3']) {
        assert.equal(dispatch(code).defaultPrevented, true);
    }
    assert.deepEqual(renderModes, ['shaded', 'solid', 'wireframe']);

    dispatch('KeyR');
    for (const code of ['Digit1', 'Digit2', 'Digit3']) dispatch(code);
    dispatch('KeyN', { shiftKey: true });
    dispatch('Enter');
    assert.deepEqual(numbers, ['1', '2', '3']);
    assert.equal(recalculations, 1);
    assert.equal(renderModes.length, 3);

    dispatch('Numpad1');
    dispatch('Digit2', { ctrlKey: true });
    harness.documentRef.activeElement = { tagName: 'INPUT' };
    dispatch('Digit3');
    dispatch('KeyN', { shiftKey: true });
    harness.documentRef.activeElement = null;
    layoutMgr.hoveredPanel.type = 'outliner';
    dispatch('Digit2');
    dispatch('KeyN', { shiftKey: true });
    layoutMgr.hoveredPanel.type = 'viewport';
    editing = false;
    dispatch('KeyN', { shiftKey: true });
    assert.equal(recalculations, 1);
    assert.equal(renderModes.length, 3);
    engine.isPlaying = true;
    dispatch('Digit1');
    assert.equal(renderModes.length, 3);
});

test('viewport numpad shortcuts switch axis views, orbit by 15 degrees, and toggle projection', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const axisViews = [];
    const orbitSteps = [];
    let projectionToggles = 0;
    const activeCamera = {};
    const editorCamera = {
        camera: activeCamera,
        setAxisView(view) { axisViews.push(view); return true; },
        orbitByDegrees(horizontal, vertical) { orbitSteps.push([horizontal, vertical]); return true; },
        toggleProjection() { projectionToggles += 1; return true; }
    };
    const engine = { camera: activeCamera, editorCamera };
    const harness = createHotkeyHarness();
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        getEngine: () => engine,
        getLayoutManager: () => ({ hoveredPanel: { type: 'viewport' } })
    });
    const keydown = harness.getKeydown();

    keydown(createKeyEvent('Numpad1', 100));
    keydown(createKeyEvent('Numpad1', 110, { ctrlKey: true }));
    keydown(createKeyEvent('Numpad3', 120));
    keydown(createKeyEvent('Numpad3', 130, { ctrlKey: true }));
    keydown(createKeyEvent('Numpad7', 140));
    keydown(createKeyEvent('Numpad7', 150, { ctrlKey: true }));
    keydown(createKeyEvent('Numpad2', 160));
    keydown(createKeyEvent('Numpad8', 170));
    keydown(createKeyEvent('Numpad4', 180));
    keydown(createKeyEvent('Numpad6', 190));
    keydown(createKeyEvent('Numpad5', 200));

    assert.deepEqual(axisViews, ['front', 'back', 'right', 'left', 'top', 'bottom']);
    assert.deepEqual(orbitSteps, [[0, 15], [0, -15], [-15, 0], [15, 0]]);
    assert.equal(projectionToggles, 1);

    harness.documentRef.activeElement = { tagName: 'INPUT', isContentEditable: false };
    keydown(createKeyEvent('Numpad1', 300));
    keydown(createKeyEvent('Numpad5', 310));
    assert.equal(axisViews.length, 6);
    assert.equal(projectionToggles, 1);
});

test('Shift+W/E/R resets every selected bone component to bind pose in one history command', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const makeBone = (name, values) => ({
        name,
        isBone: true,
        position: new Vector3(...values.position),
        rotation: new Euler(...values.rotation),
        quaternion: new Quaternion(),
        scale: new Vector3(...values.scale),
        parent: null,
        updateMatrixWorld() {}
    });
    const root = makeBone('Root', { position: [9, 8, 7], rotation: [0.9, 0.8, 0.7], scale: [2, 2, 2] });
    const child = makeBone('Child', { position: [6, 5, 4], rotation: [0.6, 0.5, 0.4], scale: [3, 3, 3] });
    child.parent = root;
    const bindPose = new Map([
        [root, { position: [1, 2, 3], rotation: [0.1, 0.2, 0.3], scale: [1, 1, 1] }],
        [child, { position: [0, 4, 0], rotation: [0.4, 0.5, 0.6], scale: [1, 1, 1] }]
    ]);
    const skeleton = {
        bones: [root, child],
        pose() {
            this.bones.forEach((bone) => {
                const rest = bindPose.get(bone);
                bone.position.set(...rest.position);
                bone.rotation.set(...rest.rotation);
                bone.scale.set(...rest.scale);
            });
        }
    };
    const skinnedMesh = { isSkinnedMesh: true, skeleton };
    const owner = {
        uuid: 'hero',
        mesh: {
            traverse(callback) { callback(skinnedMesh); },
            updateMatrixWorld() {}
        }
    };
    const selected = [root, child].map((bone) => ({
        uuid: `hero_node_${bone.name}`,
        type: 'Bone',
        isVirtual: true,
        parent: owner,
        mesh: bone
    }));
    const objectsByUuid = new Map(selected.map((object) => [object.uuid, object]));

    class SetTransformCommand {
        constructor(_engine, uuid, before, after) {
            this.uuid = uuid;
            this.before = before;
            this.after = after;
        }
        apply(transform) {
            const target = objectsByUuid.get(this.uuid).mesh;
            target.position.copy(transform.position);
            target.rotation.copy(transform.rotation);
            target.scale.copy(transform.scale);
        }
        execute() { this.apply(this.after); }
        undo() { this.apply(this.before); }
    }
    class CompositeCommand {
        constructor(label, commands) { this.label = label; this.commands = commands; }
        execute() { this.commands.forEach((command) => command.execute()); }
        undo() { [...this.commands].reverse().forEach((command) => command.undo()); }
    }
    const history = {
        commands: [],
        execute(command) { command.execute(); this.commands.push(command); }
    };
    const harness = createHotkeyHarness();
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        getEngine: () => ({ gameObjects: [owner] }),
        getHistory: () => history,
        getSelectedObjects: () => selected,
        captureTransform: (object) => ({
            position: object.mesh.position.clone(),
            rotation: object.mesh.rotation.clone(),
            scale: object.mesh.scale.clone()
        }),
        SetTransformCommand,
        CompositeCommand
    });

    const keydown = harness.getKeydown();
    keydown(createKeyEvent('KeyW', 100, { shiftKey: true }));
    assert.deepEqual([root.position.x, root.position.y, root.position.z], [1, 2, 3]);
    assert.deepEqual([child.position.x, child.position.y, child.position.z], [0, 4, 0]);
    assert.deepEqual([root.rotation.x, root.rotation.y, root.rotation.z], [0.9, 0.8, 0.7]);
    assert.deepEqual([child.rotation.x, child.rotation.y, child.rotation.z], [0.6, 0.5, 0.4]);
    assert.deepEqual([root.scale.x, root.scale.y, root.scale.z], [2, 2, 2]);
    assert.deepEqual([child.scale.x, child.scale.y, child.scale.z], [3, 3, 3]);

    keydown(createKeyEvent('KeyE', 200, { shiftKey: true }));
    assert.deepEqual([root.rotation.x, root.rotation.y, root.rotation.z], [0.1, 0.2, 0.3]);
    assert.deepEqual([child.rotation.x, child.rotation.y, child.rotation.z], [0.4, 0.5, 0.6]);

    keydown(createKeyEvent('KeyR', 300, { shiftKey: true }));
    assert.deepEqual([root.scale.x, root.scale.y, root.scale.z], [1, 1, 1]);
    assert.deepEqual([child.scale.x, child.scale.y, child.scale.z], [1, 1, 1]);
    assert.deepEqual([root.position.x, root.position.y, root.position.z], [1, 2, 3]);
    assert.deepEqual([child.position.x, child.position.y, child.position.z], [0, 4, 0]);
    assert.equal(history.commands.length, 3);
    history.commands.forEach((command) => {
        assert.equal(command.label, 'Reset Multiple Transforms');
        assert.equal(command.commands.length, 2);
    });

    history.commands[2].undo();
    assert.deepEqual([root.scale.x, root.scale.y, root.scale.z], [2, 2, 2]);
    assert.deepEqual([child.scale.x, child.scale.y, child.scale.z], [3, 3, 3]);
});

test('Dynamic Alt+G/R/S resets IK handles through their bone-like reset transform', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const mesh = {
        position: new Vector3(8, 7, 6),
        rotation: new Euler(0.8, 0.7, 0.6),
        scale: new Vector3(3, 2, 4),
        updateMatrixWorld() {}
    };
    let syncCount = 0;
    const handle = {
        uuid: 'editor-ik-handle:hero:hand.L:target',
        type: 'IKHandle',
        isVirtual: true,
        isEditorIKHandle: true,
        mesh,
        getEditorResetTransform() {
            return {
                position: new Vector3(1, 2, 3),
                rotation: new Euler(0.1, 0.2, 0.3),
                scale: new Vector3(1, 1, 1)
            };
        },
        syncEditorTransform() { syncCount += 1; }
    };
    class SetTransformCommand {
        constructor(_engine, _uuid, before, after) { this.before = before; this.after = after; }
        apply(transform) {
            mesh.position.copy(transform.position);
            mesh.rotation.copy(transform.rotation);
            mesh.scale.copy(transform.scale);
            handle.syncEditorTransform();
        }
        execute() { this.apply(this.after); }
        undo() { this.apply(this.before); }
    }
    const history = { commands: [], execute(command) { command.execute(); this.commands.push(command); } };
    const harness = createHotkeyHarness({ windowRef: { isDynamicTransformMode: true } });
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        getEngine: () => ({ gameObjects: [] }),
        getHistory: () => history,
        getSelectedObjects: () => [handle],
        captureTransform: (object) => ({
            position: object.mesh.position.clone(),
            rotation: object.mesh.rotation.clone(),
            scale: object.mesh.scale.clone()
        }),
        SetTransformCommand
    });

    const keydown = harness.getKeydown();
    keydown(createKeyEvent('KeyG', 100, { altKey: true }));
    assert.deepEqual([mesh.position.x, mesh.position.y, mesh.position.z], [1, 2, 3]);
    assert.deepEqual([mesh.rotation.x, mesh.rotation.y, mesh.rotation.z], [0.8, 0.7, 0.6]);
    keydown(createKeyEvent('KeyR', 200, { altKey: true }));
    assert.deepEqual([mesh.rotation.x, mesh.rotation.y, mesh.rotation.z], [0.1, 0.2, 0.3]);
    keydown(createKeyEvent('KeyS', 300, { altKey: true }));
    assert.deepEqual([mesh.scale.x, mesh.scale.y, mesh.scale.z], [1, 1, 1]);
    assert.equal(history.commands.length, 3);
    assert.ok(syncCount >= 6);
});

test('direct bone resets notify Anim Offset and skip transform history when handled', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const mesh = {
        position: new Vector3(4, 5, 6),
        rotation: new Euler(0.2, 0.3, 0.4),
        scale: new Vector3(2, 3, 4),
        updateMatrixWorld() {}
    };
    const owner = { uuid: 'hero', mesh: { updateMatrixWorld() {} } };
    const bone = { uuid: 'hero_node_arm', type: 'Bone', isVirtual: true, parent: owner, mesh };
    const events = [];
    const history = { commands: [], execute(command) { this.commands.push(command); } };
    const harness = createHotkeyHarness({ windowRef: {
        isDynamicTransformMode: true,
        dispatchEvent(event) {
            events.push({ type: event.type, objects: event.detail.objects.map((object) => object.uuid) });
            event.detail.handled = true;
        }
    } });
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        getEngine: () => ({ gameObjects: [owner] }),
        getHistory: () => history,
        getSelectedObjects: () => [bone],
        captureTransform: (object) => ({
            position: object.mesh.position.clone(),
            rotation: object.mesh.rotation.clone(),
            scale: object.mesh.scale.clone()
        }),
        SetTransformCommand: class {}
    });

    const keydown = harness.getKeydown();
    keydown(createKeyEvent('KeyG', 100, { altKey: true }));
    keydown(createKeyEvent('KeyR', 200, { altKey: true }));
    keydown(createKeyEvent('KeyS', 300, { altKey: true }));
    assert.deepEqual(events, Array.from({ length: 3 }, () => ({
        type: 'edge-animation-transform-commit', objects: ['hero_node_arm']
    })));
    assert.deepEqual(history.commands, []);
    assert.deepEqual([mesh.position.x, mesh.rotation.x, mesh.scale.x], [0, 0, 1]);
});

test('cursor-bound modal transforms keep using viewport drag math with standard gizmos installed', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'),
        'utf8'
    );
    assert.match(source, /if \(usesStandardTransformControls\(\) && !modalTransformState\.active\) return;/);
    assert.match(source, /rotate: 'ROTATE_CENTER'/);
    assert.match(source, /getViewportOrbitPointerAngle\(/);
    assert.match(source, /computeViewportOrbitAngleDelta\(/);
    assert.match(source, /centerRotateState\.accumulatedAngle \+= frameAngle/);
    assert.match(source, /camera\.getWorldDirection\(viewForwardWorld\)\.normalize\(\)/);
    assert.match(source, /setFromAxisAngle\(viewForwardWorld, rotationAngle\)/);
    assert.match(source, /return !!window\.isSnapEnabled \|\| !!\(event && event\.ctrlKey\)/);
    assert.match(source, /VIEWPORT_TRANSFORM_PRECISION_FACTOR = 0\.1/);
    assert.match(source, /centerRotateState\.accumulatedAngle \+= frameAngle \* precisionFactor/);
    assert.match(source, /moveVector\.multiplyScalar\(precisionFactor\)/);
    assert.match(source, /sort\(\(a, b\) => a\.hierarchyDepth - b\.hierarchyDepth\)/);
    assert.match(source, /parentWorldQuat\.clone\(\)\.invert\(\)\.multiply\(nextWorldQuat\)/);
    assert.match(source, /if \(window\.isDynamicTransformMode === true\) confirmModalTransform\(\);/);
    assert.match(source, /numericStartEntries = captureWorldTransformEntries\(\)/);
    assert.match(source, /THREE\.MathUtils\.degToRad\(amount\)/);
});

test('viewport orbital rotation follows clockwise cursor motion and crosses the angle seam continuously', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`;
    const {
        getViewportOrbitPointerAngle,
        computeViewportOrbitAngleDelta
    } = await import(moduleUrl);

    const pivotX = 100;
    const pivotY = 100;
    const right = getViewportOrbitPointerAngle(200, 100, pivotX, pivotY);
    const down = getViewportOrbitPointerAngle(100, 200, pivotX, pivotY);
    const up = getViewportOrbitPointerAngle(100, 0, pivotX, pivotY);

    assert.ok(computeViewportOrbitAngleDelta(right, down) > 0, 'clockwise must be positive');
    assert.ok(computeViewportOrbitAngleDelta(right, up) < 0, 'counter-clockwise must be negative');

    const seamDelta = computeViewportOrbitAngleDelta(
        (179 * Math.PI) / 180,
        (-179 * Math.PI) / 180
    );
    assert.ok(Math.abs(seamDelta - ((2 * Math.PI) / 180)) < 1e-10);
});

test('local bone roll axes use the complete world hierarchy and the visible bone span', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`;
    const {
        orientViewportAxisToTargetWorld,
        getBoneRollWorldDirection
    } = await import(moduleUrl);

    class TestQuaternion {}
    const localQuaternion = { space: 'local' };
    const direction = {
        appliedQuaternion: null,
        applyQuaternion(quaternion) {
            this.appliedQuaternion = quaternion;
            return this;
        }
    };
    let worldMatrixUpdated = false;
    const target = {
        quaternion: localQuaternion,
        updateWorldMatrix(updateParents, updateChildren) {
            worldMatrixUpdated = updateParents === true && updateChildren === false;
        },
        getWorldQuaternion(quaternion) {
            quaternion.space = 'world';
            return quaternion;
        }
    };

    orientViewportAxisToTargetWorld(direction, target, TestQuaternion);
    assert.equal(worldMatrixUpdated, true);
    assert.equal(direction.appliedQuaternion.space, 'world');
    assert.notEqual(direction.appliedQuaternion, localQuaternion);

    class TestVector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
        lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; }
        normalize() {
            const length = Math.sqrt(this.lengthSq());
            this.x /= length;
            this.y /= length;
            this.z /= length;
            return this;
        }
    }
    const bone = {
        isBone: true,
        getWorldPosition(out) { Object.assign(out, { x: 2, y: 3, z: 4 }); return out; }
    };
    const child = {
        getWorldPosition(out) { Object.assign(out, { x: 5, y: 7, z: 4 }); return out; }
    };
    const rollAxis = getBoneRollWorldDirection(bone, child, TestVector3);
    assert.ok(Math.abs(rollAxis.x - 0.6) < 1e-10);
    assert.ok(Math.abs(rollAxis.y - 0.8) < 1e-10);
    assert.ok(Math.abs(rollAxis.z) < 1e-10);

    assert.match(source, /findBoneShapeChild\(localTarget\)/);
    assert.match(source, /window\.dragRotationAxisWorld = createActiveAxisDirection\(axis, useLocalAxis\)/);
});

test('double-click bone hierarchy collection includes every parented descendant', async () => {
    const rawSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'),
        'utf8'
    );
    assert.match(rawSource, /window\.addEventListener\('dblclick', handleBoneDoubleClick, true\)/);
    assert.match(rawSource, /isPriorityBoneDoubleClick\(event, bone\)/);
    const source = rawSource.replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`;
    const { collectBoneDescendantSelectionUUIDs } = await import(moduleUrl);

    const distantGrandchild = { name: 'DistantTip', isBone: true, position: { y: 100 }, children: [] };
    const child = { name: 'Child', isBone: true, position: { y: 40 }, children: [distantGrandchild] };
    const intermediary = { name: 'BoneContainer', isBone: false, children: [child] };
    const root = { name: 'Root', isBone: true, children: [intermediary] };

    assert.deepEqual(
        collectBoneDescendantSelectionUUIDs('hero', root),
        ['hero_node_Root', 'hero_node_Child', 'hero_node_DistantTip']
    );
});
