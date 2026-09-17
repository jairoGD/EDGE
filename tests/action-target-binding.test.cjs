const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function transformNode(name, options = {}) {
    return {
        name,
        uuid: options.uuid || name,
        type: options.isBone ? 'Bone' : 'Group',
        isBone: options.isBone === true,
        position: { x: 1, y: 2, z: 3 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 },
        visible: true,
        children: options.children || []
    };
}

function withTraverse(root) {
    root.traverse = (callback) => {
        const visit = (node) => {
            callback(node);
            (node.children || []).forEach(visit);
        };
        visit(root);
    };
    return root;
}

test('Action targets expose reusable root transform channels for simple objects', async () => {
    const { buildActionTargetChannels, validateActionTargetCompatibility } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const root = withTraverse(transformNode('DifferentCube'));
    const descriptor = { kind: 'object', label: 'Different Cube', object: { mesh: root } };
    const clip = {
        tracks: [{ name: '.position', type: 'vector', times: [0], values: [0, 0, 0] }]
    };
    const channels = buildActionTargetChannels(descriptor, clip);

    assert.equal(validateActionTargetCompatibility(clip, descriptor).compatible, true);
    assert.ok(channels.some((channel) => channel.name === '.position'));
    assert.deepEqual(channels.find((channel) => channel.name === '.position').read(), [1, 2, 3]);
});

test('Action targets require matching bone channels for armature actions', async () => {
    const { buildActionTargetChannels, validateActionTargetCompatibility } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const head = transformNode('Head', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [head] }));
    const descriptor = { kind: 'object', label: 'Hero', object: { mesh: armature } };
    const clip = {
        tracks: [{ name: '.bones[Head].quaternion', type: 'quaternion', times: [0], values: [0, 0, 0, 1] }]
    };

    assert.equal(validateActionTargetCompatibility(clip, descriptor).compatible, true);
    assert.ok(buildActionTargetChannels(descriptor, clip).some((channel) => channel.name === '.bones[Head].quaternion'));

    const cubeDescriptor = { kind: 'object', label: 'Cube', object: { mesh: withTraverse(transformNode('Cube')) } };
    assert.deepEqual(validateActionTargetCompatibility(clip, cubeDescriptor), {
        compatible: false,
        missingTracks: ['.bones[Head].quaternion']
    });
});

test('Armature channels share one collapsed hierarchy root named after the armature', async () => {
    const { buildActionTargetChannels } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const { buildActionHierarchy } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const head = transformNode('Head', { isBone: true });
    const hand = transformNode('Hand', { isBone: true });
    const armature = withTraverse(transformNode('HeroArmature', { children: [head, hand] }));
    const clip = {
        tracks: [
            { name: '.bones[Head].quaternion', type: 'quaternion', times: [0], values: [0, 0, 0, 1] },
            { name: '.bones[Hand].position', type: 'vector', times: [0], values: [0, 0, 0] }
        ]
    };
    const channels = buildActionTargetChannels(
        { kind: 'object', label: 'Hero', object: { mesh: armature } },
        clip
    );
    const hierarchy = buildActionHierarchy(clip, channels);

    assert.equal(hierarchy.length, 1);
    assert.equal(hierarchy[0].name, 'HeroArmature');
    assert.deepEqual(hierarchy[0].tracks.slice(0, 2).map((track) => track.name), [
        'Head · Rotation',
        'Hand · Position'
    ]);
    assert.ok(hierarchy[0].tracks.every((track) => !track.name.startsWith('HeroArmature ·')));
});

test('Action keying sets filter transform channels for only the active object or bone', async () => {
    const {
        ACTION_KEYING_SETS,
        buildActionTargetChannels,
        filterActionTargetKeyingChannels
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const head = transformNode('Head', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [head] }));
    const channels = buildActionTargetChannels(
        { kind: 'object', label: 'Hero', object: { mesh: armature } },
        { tracks: [] }
    );

    assert.equal(ACTION_KEYING_SETS.at(-1).value, 'location_rotation_scale');
    assert.deepEqual(
        filterActionTargetKeyingChannels(channels, 'location_rotation_scale', ['Hero']).map((channel) => channel.property),
        ['position', 'quaternion', 'scale']
    );
    assert.deepEqual(
        filterActionTargetKeyingChannels(channels, 'rotation', ['Head']).map((channel) => channel.name),
        ['Head.quaternion']
    );
});

test('Action keying targets follow selected bones and only use the object when its root is selected', async () => {
    const {
        buildActionTargetChannels,
        filterActionTargetKeyingChannels,
        getActionKeyingTargetLabelsForSelection
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const head = transformNode('Head', { isBone: true });
    const hand = transformNode('Hand', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [head, hand] }));
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: { uuid: 'hero-id', mesh: armature }
    };
    const selectedBoneLabels = getActionKeyingTargetLabelsForSelection(descriptor, [
        'hero-id_node_Head',
        'hero-id_node_Hand'
    ]);
    const keyedChannels = filterActionTargetKeyingChannels(
        buildActionTargetChannels(descriptor, { tracks: [] }),
        'location_rotation_scale',
        selectedBoneLabels
    );

    assert.deepEqual(selectedBoneLabels, ['Head', 'Hand']);
    assert.deepEqual(keyedChannels.map((channel) => channel.name), [
        'Head.position',
        'Head.quaternion',
        'Head.scale',
        'Hand.position',
        'Hand.quaternion',
        'Hand.scale'
    ]);
    assert.ok(keyedChannels.every((channel) => !channel.name.startsWith('.')));
    assert.deepEqual(
        getActionKeyingTargetLabelsForSelection(descriptor, [
            'hero-id',
            'hero-id_node_Head'
        ]),
        ['Head']
    );
    assert.deepEqual(getActionKeyingTargetLabelsForSelection(descriptor, ['hero-id']), ['Hero']);
    assert.deepEqual(getActionKeyingTargetLabelsForSelection(descriptor, ['other-id_node_Head']), []);
});

test('Action targets expose editable GUI widget channels', async () => {
    const { buildActionTargetChannels, validateActionTargetCompatibility } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const widget = {
        x: 20,
        y: 30,
        width: 200,
        height: 40,
        rotation: 15,
        scaleX: 1,
        scaleY: 1,
        opacity: 0.75,
        visible: true,
        enabled: true,
        value: 5
    };
    const descriptor = { kind: 'widget', label: 'HUD / Health', widget };
    const clip = { tracks: [{ name: '.opacity', type: 'number', times: [0], values: [1] }] };
    const channels = buildActionTargetChannels(descriptor, clip);

    assert.equal(validateActionTargetCompatibility(clip, descriptor).compatible, true);
    assert.equal(channels.find((channel) => channel.name === '.opacity').read()[0], 0.75);
    assert.ok(channels.some((channel) => channel.name === '.x'));
    assert.ok(channels.some((channel) => channel.name === '.value'));
});

test('Action widget channels follow the live widget after editor updates replace its object', async () => {
    const { buildActionTargetChannels } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const initialWidget = {
        id: 'widget-1',
        x: 20,
        y: 30,
        width: 200,
        height: 40,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        enabled: true
    };
    let liveWidget = initialWidget;
    const descriptor = {
        kind: 'widget',
        label: 'HUD / Button',
        interfaceId: 'hud',
        widgetId: initialWidget.id,
        widget: initialWidget,
        guiEditor: {
            getWidgetById(interfaceId, widgetId) {
                return interfaceId === 'hud' && widgetId === 'widget-1' ? liveWidget : null;
            }
        }
    };
    const channels = buildActionTargetChannels(descriptor, { tracks: [] });
    const xChannel = channels.find((channel) => channel.name === '.x');

    liveWidget = { ...initialWidget, x: 96 };
    assert.deepEqual(xChannel.read(), [96]);
    assert.equal(xChannel.write([144]), true);
    assert.equal(liveWidget.x, 144);
    assert.equal(initialWidget.x, 20);
});

test('Action widget layout channels update anchored layout through GUI editor APIs', async () => {
    const { applyActionTargetPreview, buildActionTargetChannels } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const widget = {
        id: 'widget-layout',
        x: 10,
        y: 20,
        width: 100,
        height: 50,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        enabled: true
    };
    const layoutState = {
        offset: { x: 10, y: 20 },
        localRect: { x: 10, y: 20, width: 100, height: 50 }
    };
    const guiEditor = {
        getWidgetById: () => widget,
        getWidgetOffset: () => ({ ...layoutState.offset }),
        getWidgetLocalLayout: () => ({ localRect: { ...layoutState.localRect } }),
        setWidgetOffset(_interfaceId, _widgetId, x, y) {
            layoutState.offset = { x, y };
            layoutState.localRect.x = x;
            layoutState.localRect.y = y;
            widget.x = x;
            widget.y = y;
            return widget;
        },
        setWidgetSizeKeepingOffset(_interfaceId, _widgetId, width, height) {
            layoutState.localRect.width = width;
            layoutState.localRect.height = height;
            widget.width = width;
            widget.height = height;
            return widget;
        }
    };
    const descriptor = {
        kind: 'widget',
        label: 'HUD / Animated',
        interfaceId: 'hud',
        widgetId: widget.id,
        widget,
        guiEditor
    };
    const clip = {
        tracks: [
            { name: '.x', type: 'number', times: [0, 1], values: [10, 110] },
            { name: '.y', type: 'number', times: [0, 1], values: [20, 220] },
            { name: '.width', type: 'number', times: [0, 1], values: [100, 200] },
            { name: '.height', type: 'number', times: [0, 1], values: [50, 90] },
            { name: '.rotation', type: 'number', times: [0, 1], values: [0, 90] },
            { name: '.scaleX', type: 'number', times: [0, 1], values: [1, 2] },
            { name: '.scaleY', type: 'number', times: [0, 1], values: [1, 3] },
            { name: '.opacity', type: 'number', times: [0, 1], values: [1, 0.5] }
        ]
    };
    const channels = buildActionTargetChannels(descriptor, clip);

    assert.equal(applyActionTargetPreview(clip, channels, 0.5).length, clip.tracks.length);
    assert.deepEqual(layoutState.offset, { x: 60, y: 120 });
    assert.deepEqual(layoutState.localRect, { x: 60, y: 120, width: 150, height: 70 });
    assert.equal(widget.rotation, 45);
    assert.equal(widget.scaleX, 1.5);
    assert.equal(widget.scaleY, 2);
    assert.equal(widget.opacity, 0.75);
});

test('Action target preview samples tracks and restores object state', async () => {
    const {
        applyActionTargetPreview,
        buildActionTargetChannels,
        captureActionTargetState,
        restoreActionTargetState,
        sampleActionTrack
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const root = withTraverse(transformNode('PreviewCube'));
    let matrixUpdates = 0;
    root.updateMatrixWorld = () => { matrixUpdates += 1; };
    const descriptor = { kind: 'object', label: 'Preview Cube', object: { mesh: root } };
    const clip = {
        tracks: [{
            name: '.position',
            type: 'vector',
            times: [0, 1],
            values: [0, 0, 0, 10, 20, 30]
        }]
    };
    const channels = buildActionTargetChannels(descriptor, clip);
    const snapshot = captureActionTargetState(channels);

    assert.deepEqual(sampleActionTrack(clip.tracks[0], 0.25), [2.5, 5, 7.5]);
    assert.equal(applyActionTargetPreview(clip, channels, 0.25).length, 1);
    assert.deepEqual(root.position, { x: 2.5, y: 5, z: 7.5 });
    assert.ok(matrixUpdates > 0);

    assert.ok(restoreActionTargetState(snapshot) > 0);
    assert.deepEqual(root.position, { x: 1, y: 2, z: 3 });
});

test('Action target preview respects constant and quaternion interpolation', async () => {
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const constantTrack = {
        name: '.visible',
        type: 'bool',
        times: [0, 1],
        values: [true, false]
    };
    const quaternionTrack = {
        name: '.quaternion',
        type: 'quaternion',
        times: [0, 1],
        values: [0, 0, 0, 1, 0, 1, 0, 0]
    };

    assert.deepEqual(sampleActionTrack(constantTrack, 0.75), [true]);
    const quaternion = sampleActionTrack(quaternionTrack, 0.5);
    assert.ok(Math.abs(quaternion[1] - Math.SQRT1_2) < 1e-6);
    assert.ok(Math.abs(quaternion[3] - Math.SQRT1_2) < 1e-6);
});

test('Action target preview samples normalized Bezier quaternion curves', async () => {
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const quaternionTrack = {
        name: '.bones[Arm.L].quaternion',
        type: 'quaternion',
        interpolation: 2302,
        times: [0, 1],
        values: [0, 0, 0, 1, 0, 1, 0, 0]
    };

    const quaternion = sampleActionTrack(quaternionTrack, 0.25);
    assert.ok(Math.abs(Math.hypot(...quaternion) - 1) < 1e-6);
    assert.ok(quaternion[1] < 0.25);
    assert.ok(quaternion[3] > 0.95);
});
