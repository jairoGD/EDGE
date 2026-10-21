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

test('Action targets match bone channels by name and report unmatched tracks', async () => {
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

test('armature actions apply matching bones and ignore extra bone tracks', async () => {
    const {
        applyActionTargetPreview,
        buildActionTargetChannels,
        validateActionTargetCompatibility
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const head = transformNode('Head', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [head] }));
    const descriptor = { kind: 'object', label: 'Hero', object: { mesh: armature } };
    const clip = { tracks: [
        { name: 'Head.position', type: 'vector', times: [0], values: [4, 5, 6] },
        { name: 'neutral_bone.position', type: 'vector', times: [0], values: [7, 8, 9] },
        { name: 'neutral_bone.quaternion', type: 'quaternion', times: [0], values: [0, 0, 0, 1] },
        { name: 'neutral_bone.scale', type: 'vector', times: [0], values: [1, 1, 1] }
    ] };

    assert.deepEqual(validateActionTargetCompatibility(clip, descriptor), {
        compatible: true,
        missingTracks: ['neutral_bone.position', 'neutral_bone.quaternion', 'neutral_bone.scale']
    });
    const applied = applyActionTargetPreview(clip, buildActionTargetChannels(descriptor, clip));
    assert.deepEqual(applied.map((channel) => channel.name), ['Head.position']);
    assert.deepEqual(head.position, { x: 4, y: 5, z: 6 });
});

test('a disabled IK constraint does not prevent its rig action from being assigned and keyed', async () => {
    const { buildActionTargetChannels, validateActionTargetCompatibility } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const foot = transformNode('foot_L', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [foot] }));
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: {
            mesh: armature,
            editorBoneIK: [{ boneName: 'foot_L', enabled: false }]
        },
        getEditorIKHandles: () => []
    };
    const clip = {
        tracks: [
            { name: 'foot_L.position', type: 'vector', times: [0], values: [0, 0, 0] },
            { name: '.ik[foot_L][target].position', type: 'vector', times: [0], values: [1, 2, 3] }
        ]
    };

    assert.deepEqual(validateActionTargetCompatibility(clip, descriptor), {
        compatible: true,
        missingTracks: []
    });
    const channels = buildActionTargetChannels(descriptor, clip);
    assert.ok(channels.some((channel) => channel.name === 'foot_L.position'));
    const inactiveIKChannel = channels.find((channel) => channel.name === '.ik[foot_L][target].position');
    assert.equal(inactiveIKChannel?.inactiveIK, true);
    assert.equal(inactiveIKChannel?.write([4, 5, 6]), false);

    descriptor.object.editorBoneIK[0].enabled = true;
    descriptor.getEditorIKHandles = () => [{
        uuid: 'foot-handle', isEditorIKHandle: true, editorIKBoneName: 'foot_L',
        editorIKHandleType: 'target', mesh: transformNode('FootIKTarget')
    }];
    assert.equal(buildActionTargetChannels(descriptor, clip)
        .find((channel) => channel.name === '.ik[foot_L][target].position')?.inactiveIK, undefined);

    const wrongRig = {
        ...descriptor,
        object: { mesh: withTraverse(transformNode('OtherRig')), editorBoneIK: descriptor.object.editorBoneIK },
        getEditorIKHandles: () => []
    };
    assert.deepEqual(validateActionTargetCompatibility(clip, wrongRig).missingTracks, [
        'foot_L.position',
        '.ik[foot_L][target].position'
    ]);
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

test('IK handlers expose stable bone-like action channels and key with selected bones', async () => {
    const {
        applyActionTargetPreview,
        buildActionTargetChannels,
        filterActionTargetKeyingChannels,
        getActionKeyingTargetLabelsForSelection,
        validateActionTargetCompatibility
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const hand = transformNode('Hand', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [hand] }));
    let targetSyncs = 0;
    let ikUpdates = 0;
    const targetHandle = {
        uuid: 'editor-ik-handle:hero-id:Hand:target',
        isEditorIKHandle: true,
        editorIKBoneName: 'Hand',
        editorIKHandleType: 'target',
        mesh: transformNode('EditorIKTargetHandle'),
        syncEditorTransform() { targetSyncs += 1; }
    };
    const poleHandle = {
        uuid: 'editor-ik-handle:hero-id:Hand:pole',
        isEditorIKHandle: true,
        editorIKBoneName: 'Hand',
        editorIKHandleType: 'pole',
        mesh: transformNode('EditorIKPoleHandle'),
        syncEditorTransform() {}
    };
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: { uuid: 'hero-id', mesh: armature },
        getEditorIKHandles: () => [targetHandle, poleHandle],
        updateEditorIK() { ikUpdates += 1; }
    };
    const clip = {
        tracks: [
            { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [4, 5, 6] },
            { name: '.ik[Hand][target].quaternion', type: 'quaternion', times: [0], values: [0, 1, 0, 0] }
        ]
    };
    const channels = buildActionTargetChannels(descriptor, clip);
    const selectedLabels = getActionKeyingTargetLabelsForSelection(descriptor, [
        'hero-id_node_Hand',
        targetHandle.uuid
    ]);

    assert.deepEqual(selectedLabels, ['Hand', 'Hand IK Target']);
    assert.deepEqual(
        filterActionTargetKeyingChannels(channels, 'location_rotation_scale', selectedLabels).map((channel) => channel.name),
        [
            '.ik[Hand][target].position',
            '.ik[Hand][target].quaternion',
            'Hand.position',
            'Hand.quaternion',
            'Hand.scale'
        ]
    );
    assert.equal(validateActionTargetCompatibility(clip, descriptor).compatible, true);
    assert.equal(applyActionTargetPreview(clip, channels, 0).length, 2);
    assert.deepEqual(targetHandle.mesh.position, { x: 4, y: 5, z: 6 });
    assert.deepEqual(targetHandle.mesh.quaternion, { x: 0, y: 1, z: 0, w: 0 });
    assert.equal(targetSyncs, 1);
    assert.equal(ikUpdates, 1);
});

test('Action keying records every selected IK handler even when only one is the active target', async () => {
    const {
        buildActionTargetChannels,
        filterActionTargetKeyingChannelsForSelection
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const hand = transformNode('Hand', { isBone: true });
    const foot = transformNode('Foot', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [hand, foot] }));
    const handHandle = {
        uuid: 'editor-ik-handle:hero-id:Hand:target',
        isEditorIKHandle: true,
        editorIKBoneName: 'Hand',
        editorIKHandleType: 'target',
        mesh: transformNode('HandIKTarget'),
        syncEditorTransform() {}
    };
    const footHandle = {
        uuid: 'editor-ik-handle:hero-id:Foot:target',
        isEditorIKHandle: true,
        editorIKBoneName: 'Foot',
        editorIKHandleType: 'target',
        mesh: transformNode('FootIKTarget'),
        syncEditorTransform() {}
    };
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: { uuid: 'hero-id', mesh: armature },
        getEditorIKHandles: () => [handHandle, footHandle],
        updateEditorIK() {}
    };
    const channels = buildActionTargetChannels(descriptor, { tracks: [] });
    const keyedChannels = filterActionTargetKeyingChannelsForSelection(
        channels,
        'location_rotation_scale',
        ['Hand IK Target'],
        [handHandle.uuid, footHandle.uuid]
    );

    assert.deepEqual(
        keyedChannels.filter((channel) => channel.editorSelectionId).map((channel) => channel.name),
        [
            '.ik[Hand][target].position',
            '.ik[Hand][target].quaternion',
            '.ik[Foot][target].position',
            '.ik[Foot][target].quaternion'
        ]
    );
});

test('Action preview synchronizes every IK handler before recalculating the constraints', async () => {
    const {
        applyActionTargetPreview,
        buildActionTargetChannels
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const hand = transformNode('Hand', { isBone: true });
    const foot = transformNode('Foot', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [hand, foot] }));
    const storedPositions = new Map();
    let ikUpdates = 0;
    const makeHandle = (boneName, x) => {
        const mesh = transformNode(`${boneName}IKTarget`);
        mesh.position = { x, y: 0, z: 0 };
        const handle = {
            uuid: `editor-ik-handle:hero-id:${boneName}:target`,
            isEditorIKHandle: true,
            editorIKBoneName: boneName,
            editorIKHandleType: 'target',
            mesh,
            syncEditorTransform() {
                storedPositions.set(handle.uuid, [mesh.position.x, mesh.position.y, mesh.position.z]);
            }
        };
        storedPositions.set(handle.uuid, [x, 0, 0]);
        return handle;
    };
    const handHandle = makeHandle('Hand', 1);
    const footHandle = makeHandle('Foot', 2);
    const handles = [handHandle, footHandle];
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: { uuid: 'hero-id', mesh: armature },
        getEditorIKHandles: () => handles,
        updateEditorIK() {
            ikUpdates += 1;
            handles.forEach((handle) => {
                const [x, y, z] = storedPositions.get(handle.uuid);
                Object.assign(handle.mesh.position, { x, y, z });
            });
        }
    };
    const clip = {
        tracks: [
            { name: '.ik[Hand][target].position', type: 'vector', times: [1], values: [10, 1, 0] },
            { name: '.ik[Foot][target].position', type: 'vector', times: [1], values: [-10, 2, 0] }
        ]
    };
    const channels = buildActionTargetChannels(descriptor, clip);

    assert.equal(applyActionTargetPreview(clip, channels, 1).length, 2);
    assert.deepEqual(handHandle.mesh.position, { x: 10, y: 1, z: 0 });
    assert.deepEqual(footHandle.mesh.position, { x: -10, y: 2, z: 0 });
    assert.equal(ikUpdates, 1);
});

test('Action preview applies the root pose before reference-space IK channels', async () => {
    const {
        applyActionTargetPreview,
        buildActionTargetChannels,
        captureActionTargetState,
        restoreActionTargetState
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const events = [];
    let expectedRoot = 10;
    const hand = transformNode('Hand', { isBone: true });
    const armature = withTraverse(transformNode('Armature', { children: [hand] }));
    armature.position = { x: 0, y: 0, z: 0 };
    armature.updateMatrixWorld = () => events.push('root-matrix');
    const targetHandle = {
        uuid: 'editor-ik-handle:hero-id:Hand:target',
        isEditorIKHandle: true,
        editorIKBoneName: 'Hand',
        editorIKHandleType: 'target',
        mesh: transformNode('EditorIKTargetHandle'),
        readEditorAnimationProperty(property) {
            return property === 'position' ? [2, 0, 0] : [0, 0, 0, 1];
        },
        writeEditorAnimationProperty(property, values) {
            assert.equal(armature.position.x, expectedRoot);
            events.push(`ik-${property}`);
            this.lastValues = values.slice();
            return true;
        },
        syncEditorTransform() { events.push('ik-sync'); }
    };
    const descriptor = {
        kind: 'object',
        label: 'Hero',
        object: { uuid: 'hero-id', mesh: armature },
        getEditorIKHandles: () => [targetHandle],
        updateEditorIK() { events.push('ik-solve'); }
    };
    const clip = {
        tracks: [
            { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [4, 0, 0] },
            { name: '.position', type: 'vector', times: [0], values: [10, 0, 0] }
        ]
    };
    const channels = buildActionTargetChannels(descriptor, clip);
    const ikChannel = channels.find((channel) => channel.name === '.ik[Hand][target].position');
    const snapshot = captureActionTargetState(channels).filter((entry) => (
        entry.channel.name === '.ik[Hand][target].position' || entry.channel.name === '.position'
    ));

    assert.deepEqual(ikChannel.read(), [2, 0, 0]);
    assert.equal(applyActionTargetPreview(clip, channels, 0).length, 2);
    assert.deepEqual(targetHandle.lastValues, [4, 0, 0]);
    assert.deepEqual(events, ['root-matrix', 'ik-position', 'ik-sync', 'ik-solve']);

    events.length = 0;
    expectedRoot = 0;
    assert.equal(restoreActionTargetState(snapshot), snapshot.length);
    assert.deepEqual(targetHandle.lastValues, [2, 0, 0]);
    assert.deepEqual(events, ['root-matrix', 'ik-position', 'ik-sync', 'ik-solve']);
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

test('Action target preview respects interpolation on individual keyframe segments', async () => {
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const track = {
        name: '.position[x]',
        type: 'number',
        interpolation: 2302,
        times: [0, 1, 2, 3],
        values: [0, 2, 4, 6],
        edgeKeyInterpolations: [2300, 2301, 2302, null]
    };

    assert.deepEqual(sampleActionTrack(track, 0.5), [0]);
    assert.deepEqual(sampleActionTrack(track, 1.5), [3]);
    const bezierValue = sampleActionTrack(track, 2.5)[0];
    assert.ok(bezierValue > 4 && bezierValue < 6);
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

test('Action target preview removes antipodal quaternion flips before Smooth sampling', async () => {
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const halfRootThree = Math.sqrt(3) / 2;
    const track = {
        name: '.bones[Root].quaternion',
        type: 'quaternion',
        interpolation: 2302,
        times: [0, 1, 2, 3],
        values: [
            0, 0, 0, 1,
            0, halfRootThree, 0, 0.5,
            0, -halfRootThree, 0, 0.5,
            0, 0, 0, 1
        ]
    };

    const sample = sampleActionTrack(track, 2.5);
    assert.ok(Math.abs(Math.hypot(...sample) - 1) < 1e-6);
    assert.ok(sample[1] > 0);
    assert.ok(sample[3] < 0);
    assert.equal(track.values[15], -1);
});
