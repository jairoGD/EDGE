const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function round(value, digits = 5) {
    const factor = 10 ** digits;
    return Math.round(Number(value) * factor) / factor;
}

function position(object, THREE) {
    return object.getWorldPosition(new THREE.Vector3()).toArray().map((value) => round(value));
}

function expectPosition(actual, expected, message) {
    assert.deepEqual(actual, expected.map((value) => round(value)), message);
}

async function createRigScene(THREE, ik, { constraints, bones = [{ name: 'Hand', position: [0, 1, 0] }], targets = [{ id: 'driver', position: [5, 0, 0] }] }) {
    const rigMesh = new THREE.Group();
    const rigRoot = new THREE.Bone();
    rigRoot.name = 'Root';
    rigMesh.add(rigRoot);
    let parent = rigRoot;
    const bonesByName = new Map();
    bones.forEach((definition) => {
        const bone = new THREE.Bone();
        bone.name = definition.name;
        bone.position.set(...definition.position);
        parent.add(bone);
        bonesByName.set(definition.name, bone);
        if (definition.nestChildren !== false) parent = bone;
    });
    const rig = {
        uuid: 'rig-under-test',
        mesh: rigMesh,
        editorBoneIK: [],
        editorBoneChildOf: constraints
    };
    const targetObjects = targets.map((definition) => {
        const mesh = new THREE.Group();
        mesh.name = definition.id;
        mesh.position.set(...definition.position);
        return { uuid: definition.id, name: definition.id, mesh, children: [], meshRef: mesh };
    });
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [rig, ...targetObjects],
        gizmoScene: new THREE.Group(),
        camera: new THREE.PerspectiveCamera()
    };
    const windowRef = { markSceneDirty() {} };
    const controller = ik.createEditorIKController({
        windowRef,
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });
    return { rig, rigMesh, rigRoot, bonesByName, targetObjects, engine, windowRef, controller };
}

test('Child Of solver is a no-op at the captured pose and keeps matrix comparison tolerant', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const solver = await loadEsmModuleFromRepo('engine/shared/ChildOfSolver.js');

    const base = new THREE.Matrix4().compose(
        new THREE.Vector3(1, 2, 3),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7),
        new THREE.Vector3(1, 1, 1)
    );
    const driverLocal = new THREE.Matrix4().compose(
        new THREE.Vector3(4, 0, -2),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.2),
        new THREE.Vector3(1, 1, 1)
    );
    const inverse = solver.computeChildOfInverseMatrix(THREE, driverLocal);

    const atCapture = solver.evaluateChildOfLocalMatrix(THREE, {
        driverLocalMatrix: driverLocal,
        inverseMatrix: inverse,
        baseLocalMatrix: base,
        influence: 1
    });
    assert.ok(solver.matrixAlmostEqual(atCapture, base), 'capturing the inverse must not move the element');

    // A decompose/compose round trip must not read as an external edit.
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    base.decompose(position, rotation, scale);
    const roundTripped = new THREE.Matrix4().compose(position, rotation, scale);
    assert.equal(solver.matrixAlmostEqual(base, roundTripped), true);

    // Influence 0 keeps the element's own transform, influence 1 fully applies it.
    const driverMoved = new THREE.Matrix4().compose(
        new THREE.Vector3(9, 0, -2),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.2),
        new THREE.Vector3(1, 1, 1)
    );
    const kept = solver.evaluateChildOfLocalMatrix(THREE, {
        driverLocalMatrix: driverMoved,
        inverseMatrix: inverse,
        baseLocalMatrix: base,
        influence: 0
    });
    assert.ok(solver.matrixAlmostEqual(kept, base));
    const applied = solver.evaluateChildOfLocalMatrix(THREE, {
        driverLocalMatrix: driverMoved,
        inverseMatrix: inverse,
        baseLocalMatrix: base,
        influence: 1
    });
    assert.equal(solver.matrixAlmostEqual(applied, base), false);

    // "auto" only drives the IK handle when the bone owns an enabled IK constraint.
    assert.equal(solver.resolveChildOfAffect('auto', false), 'bone');
    assert.equal(solver.resolveChildOfAffect('auto', true), 'ikTarget');
    assert.equal(solver.resolveChildOfAffect('bone', true), 'bone');

    // The inverse key changes whenever the solved space changes.
    const key = (patch) => solver.buildChildOfInverseKey({
        ownerId: 'rig', boneName: 'Hand', direction: 'ownerFollowsTarget', affect: 'bone',
        controlledId: 'hand', driverId: 'driver', driverBoneName: '', spaceParentId: 'root',
        ...patch
    });
    assert.notEqual(key({}), key({ driverId: 'other-driver' }));
    assert.notEqual(key({}), key({ direction: 'targetFollowsOwner' }));
    assert.notEqual(key({}), key({ affect: 'ikTarget' }));
    assert.equal(key({}), key({}));
});

test('Child Of keeps a constant offset in the driver frame while the driver rotates', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-driver-rotation`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-follows-driver',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const driverMesh = scene.targetObjects[0].meshRef;

    scene.controller.update();
    expectPosition(position(hand, THREE), [0, 1, 0]);

    // Rotating the driver 90 degrees around Y must carry the offset with it:
    // offset (-5, 1, 0) becomes (0, 1, 5) around the driver at (5, 0, 0).
    driverMesh.rotation.y = Math.PI / 2;
    driverMesh.updateMatrix();
    scene.controller.update();
    expectPosition(position(hand, THREE), [5, 1, 5]);

    const worldRotation = hand.getWorldQuaternion(new THREE.Quaternion());
    const expectedRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    assert.ok(worldRotation.angleTo(expectedRotation) < 1e-6);

    // Re-running the solver must not accumulate any error.
    scene.controller.update();
    scene.controller.update();
    expectPosition(position(hand, THREE), [5, 1, 5]);
    assert.equal(scene.rig.editorBoneChildOf[0].inverseMatrix.length, 16);
    assert.ok(scene.rig.editorBoneChildOf[0].inverseSpaceKey.length > 0);
    scene.controller.dispose();
});

test('Child Of can make a hand follow a head bone in the same armature', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-same-rig`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-follows-head', boneName: 'Hand', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'bone',
            targetObjectId: 'rig-under-test', targetBoneName: 'Head', influence: 1
        }],
        bones: [
            { name: 'Hand', position: [0, 1, 0], nestChildren: false },
            { name: 'Head', position: [0, 2, 0], nestChildren: false }
        ]
    });
    const hand = scene.bonesByName.get('Hand');
    const head = scene.bonesByName.get('Head');
    scene.controller.update();
    head.position.x = 2;
    scene.controller.update();
    expectPosition(position(hand, THREE), [2, 1, 0]);
    scene.controller.dispose();
});

test('reverse Child Of can drive another bone in the same armature', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-same-rig-reverse`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-drives-head', boneName: 'Hand', enabled: true,
            direction: 'targetFollowsOwner', affect: 'bone',
            targetObjectId: 'rig-under-test', targetBoneName: 'Head', influence: 1
        }],
        bones: [
            { name: 'Hand', position: [0, 1, 0], nestChildren: false },
            { name: 'Head', position: [0, 2, 0], nestChildren: false }
        ]
    });
    const hand = scene.bonesByName.get('Hand');
    const head = scene.bonesByName.get('Head');
    scene.controller.update();
    hand.position.x = 2;
    scene.controller.update();
    expectPosition(position(head, THREE), [2, 2, 0]);
    scene.controller.dispose();
});

test('Child Of ignores a descendant target that would feed back into its own bone', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-same-rig-cycle`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'head-follows-child', boneName: 'Head', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'bone',
            targetObjectId: 'rig-under-test', targetBoneName: 'Hand', influence: 1
        }],
        bones: [
            { name: 'Head', position: [0, 2, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ]
    });
    const head = scene.bonesByName.get('Head');
    const hand = scene.bonesByName.get('Hand');
    scene.controller.update();
    hand.position.x = 2;
    scene.controller.update();
    expectPosition(position(head, THREE), [0, 2, 0]);
    scene.controller.dispose();
});

test('Child Of carries the element own animation inside the driver frame', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-own-animation`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-follows-driver',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const driverMesh = scene.targetObjects[0].meshRef;
    scene.controller.update();

    // The element's own animated rotation must survive and then be carried by
    // the driver's delta instead of being applied on world axes.
    scene.controller.beginAuthoredWrite();
    hand.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    hand.updateMatrix();
    driverMesh.rotation.y = Math.PI / 2;
    driverMesh.updateMatrix();
    scene.controller.update();
    scene.controller.endAuthoredWrite();

    const expected = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2))
        .normalize();
    const worldRotation = hand.getWorldQuaternion(new THREE.Quaternion());
    assert.ok(worldRotation.angleTo(expected) < 1e-6, 'own animation must ride the driver frame');
    scene.controller.dispose();
});

test('retargeting a Child Of re-anchors instead of applying the previous target offset', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-retarget`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-follows-driver',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }],
        targets: [
            { id: 'driver', position: [5, 0, 0] },
            { id: 'driver-b', position: [0, 0, 4] }
        ]
    });
    const hand = scene.bonesByName.get('Hand');
    const firstDriver = scene.targetObjects[0].meshRef;
    scene.controller.update();
    const anchored = position(hand, THREE);
    expectPosition(anchored, [0, 1, 0]);

    firstDriver.position.x = 9;
    firstDriver.updateMatrix();
    scene.controller.update();
    expectPosition(position(hand, THREE), [4, 1, 0]);

    // Switching drivers must keep the pose that is currently on screen.
    scene.rig.editorBoneChildOf[0].targetObjectId = 'driver-b';
    scene.rig.editorBoneChildOf[0].inverseMatrix = null;
    scene.rig.editorBoneChildOf[0].inverseSpaceKey = '';
    scene.controller.update();
    expectPosition(position(hand, THREE), [4, 1, 0]);

    // And it must follow the new driver from that anchored pose.
    const secondDriver = scene.targetObjects[1].meshRef;
    secondDriver.position.z = 10;
    secondDriver.updateMatrix();
    scene.controller.update();
    expectPosition(position(hand, THREE), [4, 1, 6]);
    scene.controller.dispose();
});

test('flipping Child Of direction never moves the newly controlled element', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-direction-flip`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'hand-follows-driver',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const driver = scene.targetObjects[0];
    scene.controller.update();
    driver.meshRef.position.x = 9;
    driver.meshRef.updateMatrix();
    scene.controller.update();
    expectPosition(position(hand, THREE), [4, 1, 0]);

    // Now the target follows the bone: the prop's pose must not jump.
    scene.rig.editorBoneChildOf[0].direction = 'targetFollowsOwner';
    scene.controller.update();
    expectPosition(position(driver.meshRef, THREE), [9, 0, 0]);
    scene.controller.dispose();
});

test('Child Of instances on the same element compose in stack order', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-stack`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [
            {
                id: 'stack-a',
                boneName: 'Hand',
                enabled: true,
                direction: 'ownerFollowsTarget',
                affect: 'bone',
                targetObjectId: 'driver-a',
                influence: 1
            },
            {
                id: 'stack-b',
                boneName: 'Hand',
                enabled: true,
                direction: 'ownerFollowsTarget',
                affect: 'bone',
                targetObjectId: 'driver-b',
                influence: 1
            }
        ],
        targets: [
            { id: 'driver-a', position: [5, 0, 0] },
            { id: 'driver-b', position: [9, 0, 0] }
        ]
    });
    const hand = scene.bonesByName.get('Hand');
    scene.controller.update();
    expectPosition(position(hand, THREE), [0, 1, 0]);

    scene.targetObjects[0].meshRef.position.x = 6;
    scene.targetObjects[0].meshRef.updateMatrix();
    scene.targetObjects[1].meshRef.position.x = 10;
    scene.targetObjects[1].meshRef.updateMatrix();
    scene.controller.update();
    // Each constraint adds its own driver delta on top of the previous result.
    expectPosition(position(hand, THREE), [2, 1, 0]);
    scene.controller.dispose();
});

test('Child Of influence blends without drifting across repeated evaluations', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-influence`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'half-follow',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 0.5
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const driverMesh = scene.targetObjects[0].meshRef;
    scene.controller.update();
    driverMesh.position.x = 9;
    driverMesh.updateMatrix();
    scene.controller.update();

    const blended = position(hand, THREE);
    // Halfway between the element's own pose (0,1,0) and the full follow (4,1,0).
    expectPosition(blended, [2, 1, 0]);
    for (let index = 0; index < 4; index += 1) scene.controller.update();
    expectPosition(position(hand, THREE), blended);
    scene.controller.dispose();
});

test('Child Of drives the IK handle when the constrained bone owns an enabled IK constraint', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-ik-handle`);
    const scene = await createRigScene(THREE, ik, {
        bones: [
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        constraints: [{
            id: 'handle-follows-driver',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'auto',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    // "auto" resolves to the IK handle only when the bone owns an enabled IK entry.
    scene.rig.editorBoneIK = [{
        boneName: 'Hand',
        enabled: true,
        parentDepth: 2,
        referenceBoneName: 'Root'
    }];
    scene.rig.editorShowBones = true;
    const hand = scene.bonesByName.get('Hand');
    const driverMesh = scene.targetObjects[0].meshRef;

    const readHandleWorldPosition = () => {
        const helpers = scene.engine.gizmoScene.getObjectByName('EditorIKHelpers');
        const group = helpers?.children?.find((child) => String(child.name).startsWith('EditorIKConstraint_'));
        const handle = group?.getObjectByName('EditorIKTargetHandle');
        if (!handle) return null;
        handle.updateWorldMatrix(true, false);
        return position(handle, THREE);
    };

    scene.controller.update();
    expectPosition(readHandleWorldPosition(), [0, 2, 0]);
    expectPosition(position(hand, THREE), [0, 2, 0]);

    driverMesh.position.x = 9;
    driverMesh.updateMatrix();
    scene.controller.update();
    // The handle is carried by the driver's delta inside the IK reference space.
    expectPosition(readHandleWorldPosition(), [4, 2, 0]);
    // The chain is posed toward the moved handle instead of ignoring the constraint.
    const solved = new THREE.Vector3(...position(hand, THREE));
    assert.ok(solved.x > 0.1, `expected the IK chain to follow the handle, got x=${solved.x}`);
    assert.ok(solved.length() <= 2.0001, `chain reach must be preserved, effector at ${JSON.stringify(solved.toArray())}`);
    assert.ok(
        solved.clone().normalize().angleTo(new THREE.Vector3(4, 2, 0).normalize()) < 1e-3,
        `chain should extend toward the moved handle, effector at ${JSON.stringify(solved.toArray())}`
    );
    scene.controller.dispose();
});

test('dragging an IK handle under a rotated Child Of driver follows the gizmo direction', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-ik-drag-space`);
    const scene = await createRigScene(THREE, ik, {
        bones: [
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        targets: [{ id: 'driver', position: [0, 0, 0] }],
        constraints: [{
            id: 'hand-follows-driver', boneName: 'Hand', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'auto',
            targetObjectId: 'driver', influence: 1
        }]
    });
    scene.rig.editorBoneIK = [{
        boneName: 'Hand', enabled: true, parentDepth: 2, referenceBoneName: 'Root'
    }];
    scene.rig.editorShowBones = true;
    scene.controller.update();
    const driver = scene.targetObjects[0].meshRef;
    driver.rotation.z = Math.PI / 2;
    driver.updateMatrix();
    scene.controller.update();
    const handle = scene.windowRef.getEditorIKSelectionObjectsForOwner(scene.rig)
        .find((entry) => entry.editorIKHandleType === 'target');
    assert.ok(handle);
    expectPosition(position(handle.mesh, THREE), [-2, 0, 0]);

    handle.mesh.position.x += 0.2;
    handle.syncEditorTransform();
    scene.controller.update();
    expectPosition(position(handle.mesh, THREE), [-1.8, 0, 0]);
    const authoredPosition = handle.readEditorAnimationProperty('position');
    assert.deepEqual(authoredPosition.map((value) => round(value)), [0, 1.8, 0]);
    scene.controller.update();
    expectPosition(position(handle.mesh, THREE), [-1.8, 0, 0]);
    assert.equal(handle.writeEditorAnimationProperty('position', [0, 1.6, 0]), true);
    const authoredRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
    assert.equal(handle.writeEditorAnimationProperty('quaternion', authoredRotation.toArray()), true);
    handle.syncEditorTransform();
    scene.controller.update();
    expectPosition(position(handle.mesh, THREE), [-1.6, 0, 0]);
    assert.ok(new THREE.Quaternion(...handle.readEditorAnimationProperty('quaternion'))
        .angleTo(authoredRotation) < 1e-5);
    scene.controller.dispose();
});

test('Action timeline can capture and scrub IK target and pole channels with Child Of', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-ik-timeline`);
    const { buildActionTargetChannels, captureActionTargetState, applyActionTargetPreview } =
        await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const scene = await createRigScene(THREE, ik, {
        bones: [
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        constraints: [{
            id: 'hand-follows-driver', boneName: 'Hand', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'auto',
            targetObjectId: 'driver', influence: 1
        }]
    });
    scene.rig.editorBoneIK = [{
        boneName: 'Hand', enabled: true, parentDepth: 2, referenceBoneName: 'Root'
    }];
    scene.rig.editorShowBones = true;
    scene.controller.update();
    const descriptor = {
        kind: 'object', label: 'Rig', object: scene.rig,
        getEditorIKHandles: () => scene.windowRef.getEditorIKAnimationObjectsForOwner(scene.rig),
        updateEditorIK: () => scene.controller.update()
    };
    const clip = { tracks: [
        { name: '.ik[Hand][target].position', type: 'vector', times: [0, 1], values: [0, 2, 0, 0.2, 1.9, 0] },
        { name: '.ik[Hand][pole].quaternion', type: 'quaternion', times: [0, 1], values: [0, 0, 0, 1, 0, 0, 0, 1] }
    ] };
    const channels = buildActionTargetChannels(descriptor, clip);
    const snapshot = captureActionTargetState(channels);
    assert.equal(snapshot.length, channels.length);
    assert.equal(applyActionTargetPreview(clip, channels, 1).length, 2);
    assert.equal(applyActionTargetPreview(clip, channels, 0).length, 2);
    scene.controller.dispose();
});

test('Child Of targets the IK handle when a hip bone in the same armature drives the hand', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-same-rig-ik`);
    const scene = await createRigScene(THREE, ik, {
        bones: [
            { name: 'Hip', position: [0, 1, 0] },
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        targets: [],
        constraints: [{
            id: 'hip-drives-hand-handle', boneName: 'Hand', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'auto',
            targetObjectId: 'rig-under-test', targetBoneName: 'Hip', influence: 1
        }]
    });
    scene.rig.editorBoneIK = [{
        boneName: 'Hand', enabled: true, parentDepth: 2, referenceBoneName: 'Root'
    }];
    scene.rig.editorShowBones = true;
    const hand = scene.bonesByName.get('Hand');
    const hip = scene.bonesByName.get('Hip');
    const handlePosition = () => {
        const helpers = scene.engine.gizmoScene.getObjectByName('EditorIKHelpers');
        const group = helpers?.children?.find((child) => String(child.name).startsWith('EditorIKConstraint_'));
        const handle = group?.getObjectByName('EditorIKTargetHandle');
        return handle ? position(handle, THREE) : null;
    };

    scene.controller.update();
    expectPosition(handlePosition(), [0, 3, 0]);
    assert.notEqual(hand.parent?.userData?.isEditorConstraintProxy, true);
    hip.position.x = 2;
    hip.updateMatrix();
    scene.controller.update();
    expectPosition(handlePosition(), [2, 3, 0]);
    assert.notEqual(hand.parent?.userData?.isEditorConstraintProxy, true);
    scene.controller.dispose();
});

test('reverse Child Of drives the target bone IK handle instead of moving its solved bone', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?reverse-child-of-ik-target`);
    const scene = await createRigScene(THREE, ik, {
        bones: [
            { name: 'Control', position: [0, 0, 0], nestChildren: false },
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        targets: [],
        constraints: [{
            id: 'control-drives-hand', boneName: 'Control', enabled: true,
            direction: 'targetFollowsOwner', affect: 'auto',
            targetObjectId: 'rig-under-test', targetBoneName: 'Hand', influence: 1
        }]
    });
    scene.rig.editorBoneIK = [{ boneName: 'Hand', enabled: true, parentDepth: 2, referenceBoneName: 'Root' }];
    scene.rig.editorShowBones = true;
    const control = scene.bonesByName.get('Control');
    const hand = scene.bonesByName.get('Hand');
    const handlePosition = () => {
        const helpers = scene.engine.gizmoScene.getObjectByName('EditorIKHelpers');
        const group = helpers?.children?.find((child) => String(child.name).startsWith('EditorIKConstraint_'));
        const handle = group?.getObjectByName('EditorIKTargetHandle');
        return handle ? position(handle, THREE).map((value) => Object.is(value, -0) ? 0 : value) : null;
    };

    scene.controller.update();
    expectPosition(handlePosition(), [0, 2, 0]);
    const initialInverse = scene.rig.editorBoneChildOf[0].inverseMatrix.slice();
    control.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    control.updateMatrix();
    scene.controller.update();
    expectPosition(handlePosition(), [-2, 0, 0]);
    control.quaternion.identity();
    control.updateMatrix();
    scene.controller.update();
    control.position.x = 1;
    control.updateMatrix();
    scene.controller.update();
    expectPosition(handlePosition(), [1, 2, 0]);
    assert.ok(position(hand, THREE)[0] > 0.1);
    assert.deepEqual(scene.rig.editorBoneChildOf[0].inverseMatrix, initialInverse);
    assert.notEqual(hand.parent?.userData?.isEditorConstraintProxy, true);

    assert.equal(scene.controller.setChildOfInverse(scene.rig, 'control-drives-hand'), true);
    expectPosition(handlePosition(), [0, 2, 0]);
    control.position.x = 2;
    control.updateMatrix();
    scene.controller.update();
    expectPosition(handlePosition(), [1, 2, 0]);
    scene.rig.editorBoneIK[0].enabled = false;
    scene.controller.update();
    const boneBefore = position(hand, THREE)[0];
    control.position.x = 3;
    control.updateMatrix();
    scene.controller.update();
    assert.ok(position(hand, THREE)[0] > boneBefore + 0.5,
        'with IK disabled, reverse Child Of must control the target bone directly');
    scene.rig.editorBoneIK[0].enabled = true;
    scene.controller.update();
    const handleBefore = handlePosition()[0];
    control.position.x = 4;
    control.updateMatrix();
    scene.controller.update();
    assert.ok(handlePosition()[0] > handleBefore + 0.5,
        're-enabling IK must redirect the Child Of back to the helper');
    scene.controller.dispose();
});

test('a constrained element always displays the solved pose, re-applied after an external write', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-key-recording`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'ball-follows-hand',
            boneName: 'Hand',
            enabled: true,
            direction: 'targetFollowsOwner',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const ballMesh = scene.targetObjects[0].meshRef;
    scene.controller.update();

    hand.position.x = 2;
    hand.updateMatrix();
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [7, 0, 0]);

    // An Action writing the element's own pose (what the timeline does before the
    // constraint pass runs in the same frame) must be carried by the driver, not
    // left raw in the viewport.
    scene.controller.beginAuthoredWrite();
    ballMesh.position.set(0, 1, 0);
    ballMesh.updateMatrix();
    ballMesh.updateWorldMatrix(true, false);
    scene.controller.update();
    scene.controller.endAuthoredWrite();
    expectPosition(position(ballMesh, THREE), [2, 1, 0]);

    // And it must be stable across repeated passes in the same frame.
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [2, 1, 0]);
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [2, 1, 0]);
    scene.controller.dispose();
});

async function buildCarryScene(THREE, ik, history = null, recordInverse = null) {
    const heroMesh = new THREE.Group();
    const hand = new THREE.Bone();
    hand.name = 'hand_R';
    hand.position.set(0, 1, 0);
    heroMesh.add(hand);
    const ballMesh = new THREE.Group();
    const ball = {
        uuid: 'carried-ball',
        name: 'Ball',
        mesh: ballMesh,
        position: ballMesh.position.clone(),
        rotation: ballMesh.rotation.clone(),
        scale: ballMesh.scale.clone(),
        children: []
    };
    const hero = {
        uuid: 'carrier',
        name: 'Hero',
        mesh: heroMesh,
        editorBoneIK: [],
        editorBoneChildOf: [{
            id: 'ball-follows-hand',
            boneName: 'hand_R',
            enabled: true,
            direction: 'targetFollowsOwner',
            affect: 'bone',
            targetObjectId: 'carried-ball',
            influence: 1
        }]
    };
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [hero, ball],
        gizmoScene: new THREE.Group(),
        camera: new THREE.PerspectiveCamera()
    };
    const controller = ik.createEditorIKController({
        windowRef: { markSceneDirty() {}, historyRef: history, uiActionEditorRecordChildOfInverse: recordInverse },
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });
    return { hand, ballMesh, hero, engine, controller };
}

function applyDriverPose(THREE, hand, position, quaternion) {
    hand.position.copy(position);
    hand.quaternion.copy(quaternion);
    hand.updateMatrix();
    hand.updateWorldMatrix(true, true);
}

test('Set Inverse and Clear Inverse survive the next update while a proxy is attached', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-set-inverse-proxy`);
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
    ballMesh.position.set(5, 0, 0);
    controller.update();
    hand.position.x = 2;
    controller.update();
    expectPosition(position(ballMesh, THREE), [7, 0, 0]);

    assert.equal(controller.setChildOfInverse(hero, 'ball-follows-hand', true), true);
    const clearedKey = hero.editorBoneChildOf[0].inverseSpaceKey;
    expectPosition(position(ballMesh, THREE), [7, 1, 0]);
    controller.update();
    assert.equal(hero.editorBoneChildOf[0].inverseSpaceKey, clearedKey);
    expectPosition(position(ballMesh, THREE), [7, 1, 0]);

    assert.equal(controller.setChildOfInverse(hero, 'ball-follows-hand', false), true);
    const setKey = hero.editorBoneChildOf[0].inverseSpaceKey;
    expectPosition(position(ballMesh, THREE), [5, 0, 0]);
    controller.update();
    assert.equal(hero.editorBoneChildOf[0].inverseSpaceKey, setKey);
    expectPosition(position(ballMesh, THREE), [5, 0, 0]);
    controller.dispose();
});

test('Set Inverse and Clear Inverse undo and redo their exact Child Of offsets', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-inverse-history`);
    const { ActionHistory } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/editor/history/ActionHistory.js')).href);
    const history = new ActionHistory();
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik, history);
    ballMesh.position.set(5, 0, 0);
    controller.update();
    hand.position.x = 2;
    controller.update();
    const initialInverse = hero.editorBoneChildOf[0].inverseMatrix.slice();
    const initialSpaceKey = hero.editorBoneChildOf[0].inverseSpaceKey;

    assert.equal(controller.setChildOfInverse(hero, 'ball-follows-hand', true), true);
    const clearedInverse = hero.editorBoneChildOf[0].inverseMatrix.slice();
    assert.equal(history.undoStack.length, 1);
    expectPosition(position(ballMesh, THREE), [7, 1, 0]);
    history.undo();
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, initialInverse);
    assert.equal(hero.editorBoneChildOf[0].inverseSpaceKey, initialSpaceKey);
    expectPosition(position(ballMesh, THREE), [7, 0, 0]);
    history.redo();
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, clearedInverse);
    expectPosition(position(ballMesh, THREE), [7, 1, 0]);

    assert.equal(controller.setChildOfInverse(hero, 'ball-follows-hand', false), true);
    const setInverse = hero.editorBoneChildOf[0].inverseMatrix.slice();
    assert.equal(history.undoStack.length, 2);
    expectPosition(position(ballMesh, THREE), [5, 0, 0]);
    history.undo();
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, clearedInverse);
    expectPosition(position(ballMesh, THREE), [7, 1, 0]);
    history.redo();
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, setInverse);
    expectPosition(position(ballMesh, THREE), [5, 0, 0]);
    controller.dispose();
});

test('Set Inverse writes to the active Action Source without adding scene history', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-action-source-inverse`);
    const { ActionHistory } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/editor/history/ActionHistory.js')).href);
    const history = new ActionHistory();
    const recorded = [];
    const { hero, controller } = await buildCarryScene(THREE, ik, history, (owner, constraintId, inverse) => {
        recorded.push({ owner, constraintId, inverse });
        return true;
    });
    controller.update();
    assert.equal(controller.setChildOfInverse(hero, 'ball-follows-hand', true), true);
    assert.equal(history.undoStack.length, 0);
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].owner, hero);
    assert.equal(recorded[0].constraintId, 'ball-follows-hand');
    assert.deepEqual(recorded[0].inverse.inverseMatrix, hero.editorBoneChildOf[0].inverseMatrix);
    controller.dispose();
});

test('a saved inverse survives transient mesh and Scene UUID changes on project reload', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-reloaded-inverse`);
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
    const sceneRoot = new THREE.Scene();
    sceneRoot.add(ballMesh);
    ballMesh.position.set(0.5, 0, 0);
    hero.editorBoneChildOf[0].inverseMatrix = new THREE.Matrix4().toArray();
    hero.editorBoneChildOf[0].inverseSpaceKey = [
        'carrier', 'hand_R', 'targetFollowsOwner', 'bone',
        'mesh-uuid-from-previous-session', 'carried-ball', '',
        'scene-uuid-from-previous-session'
    ].join('|');

    controller.update();
    expectPosition(position(ballMesh, THREE), [0.5, 1, 0]);
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, new THREE.Matrix4().toArray());
    assert.equal(
        hero.editorBoneChildOf[0].inverseSpaceKey,
        'v2|carrier|hand_R|targetFollowsOwner|bone|carried-ball|carried-ball||scene'
    );
    hand.position.x = 2;
    controller.update();
    expectPosition(position(ballMesh, THREE), [2.5, 1, 0]);
    controller.dispose();
});

test('a bone Child Of keeps its saved inverse when the model bones are recreated', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-reloaded-bones`);
    const settings = [{
        id: 'saved-hand-follow',
        boneName: 'Hand',
        enabled: true,
        direction: 'ownerFollowsTarget',
        affect: 'bone',
        targetObjectId: 'driver',
        influence: 1
    }];
    const first = await createRigScene(THREE, ik, { constraints: settings });
    first.controller.update();
    const saved = JSON.parse(JSON.stringify(first.rig.editorBoneChildOf));
    first.controller.dispose();

    const reloaded = await createRigScene(THREE, ik, { constraints: saved });
    const hand = reloaded.bonesByName.get('Hand');
    const driver = reloaded.targetObjects[0].meshRef;
    assert.notEqual(hand.uuid, first.bonesByName.get('Hand').uuid);
    driver.position.x = 7;
    driver.updateMatrix();
    reloaded.controller.update();
    expectPosition(position(hand, THREE), [2, 1, 0], 'the saved offset must survive a new bone UUID');
    assert.deepEqual(reloaded.rig.editorBoneChildOf[0].inverseMatrix, saved[0].inverseMatrix);
    reloaded.controller.dispose();
});

test('an IK handle Child Of keeps its saved inverse when its reference bone is recreated', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-reloaded-ik-reference`);
    const options = {
        bones: [
            { name: 'Hip', position: [0, 1, 0] },
            { name: 'Arm', position: [0, 1, 0] },
            { name: 'Hand', position: [0, 1, 0] }
        ],
        targets: [],
        constraints: [{
            id: 'hand-follows-hip', boneName: 'Hand', enabled: true,
            direction: 'ownerFollowsTarget', affect: 'auto',
            targetObjectId: 'rig-under-test', targetBoneName: 'Hip', influence: 1
        }]
    };
    const first = await createRigScene(THREE, ik, options);
    first.rig.editorBoneIK = [{
        boneName: 'Hand', enabled: true, parentDepth: 2, referenceBoneName: 'Root'
    }];
    first.controller.update();
    const saved = JSON.parse(JSON.stringify(first.rig.editorBoneChildOf));
    const oldKey = saved[0].inverseSpaceKey.split('|');
    assert.match(oldKey[5], /^ik-handle:/);
    oldKey[5] = first.rigRoot.uuid;
    oldKey[8] = 'rig-under-test';
    saved[0].inverseSpaceKey = oldKey.join('|');
    first.controller.dispose();

    const reloaded = await createRigScene(THREE, ik, { ...options, constraints: saved });
    reloaded.rig.editorBoneIK = first.rig.editorBoneIK;
    assert.notEqual(reloaded.rigRoot.uuid, first.rigRoot.uuid);
    reloaded.controller.update();
    assert.deepEqual(reloaded.rig.editorBoneChildOf[0].inverseMatrix, saved[0].inverseMatrix);
    assert.match(reloaded.rig.editorBoneChildOf[0].inverseSpaceKey,
        /\|ik-handle:rig-under-test:Hand\|rig-under-test\|Hip\|ik-reference:rig-under-test:Root$/);
    reloaded.controller.dispose();
});

test('a saved bone inverse with transient v2 UUIDs migrates without losing its offset', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-old-bone-key`);
    const first = await createRigScene(THREE, ik, { constraints: [{
        id: 'saved-hand-follow', boneName: 'Hand', enabled: true,
        direction: 'ownerFollowsTarget', affect: 'bone',
        targetObjectId: 'driver', influence: 1
    }] });
    first.controller.update();
    const saved = JSON.parse(JSON.stringify(first.rig.editorBoneChildOf));
    first.controller.dispose();
    const oldKey = saved[0].inverseSpaceKey.split('|');
    oldKey[5] = 'bone-uuid-from-previous-session';
    oldKey[8] = 'parent-bone-uuid-from-previous-session';
    saved[0].inverseSpaceKey = oldKey.join('|');

    const reloaded = await createRigScene(THREE, ik, { constraints: saved });
    reloaded.targetObjects[0].meshRef.position.x = 7;
    reloaded.controller.update();
    expectPosition(position(reloaded.bonesByName.get('Hand'), THREE), [2, 1, 0]);
    assert.deepEqual(reloaded.rig.editorBoneChildOf[0].inverseMatrix, saved[0].inverseMatrix);
    assert.match(reloaded.rig.editorBoneChildOf[0].inverseSpaceKey, /\|bone:rig-under-test:Root\/Hand\|/);
    reloaded.controller.dispose();
});

test('Child Of reconnects its proxy when scene loading reparents the controlled object', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-scene-reparent`);
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
    const sceneRoot = new THREE.Scene();
    ballMesh.position.set(5, 0, 0);
    controller.update();
    const savedInverse = hero.editorBoneChildOf[0].inverseMatrix.slice();

    // Engine.fromJSON adds loaded meshes to the scene after asynchronous model loading.
    sceneRoot.add(ballMesh);
    hand.position.x = 2;
    controller.update();
    expectPosition(position(ballMesh, THREE), [7, 0, 0]);
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, savedInverse);
    controller.dispose();
});

test('Global Action bake keeps the carried ball trajectory after Child Of is removed', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-global-bake`);
    const { readGlobalActionBakeTransform } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSelectionBake.js'
    );
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
    new THREE.Scene().add(ballMesh);
    ballMesh.position.set(0.5, 0, 0);
    const samples = [0, 1, 2, 3].map((handX) => {
        hand.position.x = handX;
        controller.update();
        return {
            world: position(ballMesh, THREE),
            baked: readGlobalActionBakeTransform(THREE, ballMesh)
        };
    });
    hero.editorBoneChildOf = [];
    controller.update();
    samples.forEach(({ world, baked }) => {
        ballMesh.position.fromArray(baked.position);
        ballMesh.quaternion.fromArray(baked.quaternion);
        ballMesh.scale.fromArray(baked.scale);
        expectPosition(position(ballMesh, THREE), world);
    });
    controller.dispose();
});

test('replacing a Child Of controlled mesh releases its old proxy and binds the new mesh', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-mesh-replacement`);
    const { hand, ballMesh, hero, engine, controller } = await buildCarryScene(THREE, ik);
    const sceneRoot = new THREE.Scene();
    sceneRoot.add(ballMesh);
    ballMesh.position.set(0.5, 0, 0);
    controller.update();
    const originalProxy = ballMesh.parent;
    const savedInverse = hero.editorBoneChildOf[0].inverseMatrix.slice();

    assert.equal(controller.releaseControlledMeshForReplacement(ballMesh), true);
    assert.equal(originalProxy.parent, null);
    sceneRoot.remove(ballMesh);
    const replacement = new THREE.Group();
    replacement.position.copy(ballMesh.position);
    engine.gameObjects[1].mesh = replacement;
    sceneRoot.add(replacement);
    hand.position.x = 2;
    controller.update();

    assert.equal(replacement.parent?.userData?.isEditorConstraintProxy, true);
    assert.equal(ballMesh.parent, null);
    expectPosition(position(replacement, THREE), [2.5, 0, 0]);
    assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, savedInverse);
    controller.dispose();
});

test('an inactive Child Of captures its inverse before playback or a direct seek', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-inactive-anchor`);
    const run = async (seekDirectly, inactiveProperty) => {
        const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
        if (inactiveProperty === 'enabled') hero.editorBoneChildOf[0].enabled = false;
        else hero.editorBoneChildOf[0].influence = 0;
        ballMesh.position.set(0.5, 0, 0);
        controller.update();
        const inverseAtStart = hero.editorBoneChildOf[0].inverseMatrix.slice();
        assert.equal(ballMesh.parent?.userData?.isEditorConstraintProxy, true);
        if (!seekDirectly) {
            hand.position.x = 1;
            controller.update();
        }
        hand.position.x = 3;
        hero.editorBoneChildOf[0].enabled = true;
        hero.editorBoneChildOf[0].influence = 1;
        controller.update();
        assert.deepEqual(hero.editorBoneChildOf[0].inverseMatrix, inverseAtStart);
        const result = position(ballMesh, THREE);
        controller.dispose();
        return result;
    };
    for (const property of ['enabled', 'influence']) {
        expectPosition(await run(false, property), [3.5, 0, 0]);
        expectPosition(await run(true, property), [3.5, 0, 0]);
    }
});

test('Action samples preserve local motion and release through playback and random seeks', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-action-seeks`);
    const binding = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/editor/animation/ActionTargetBinding.js')).href);
    const { hand, ballMesh, hero, controller } = await buildCarryScene(THREE, ik);
    const ball = { uuid: 'carried-ball', mesh: ballMesh };
    const heroClip = { tracks: [{ name: 'hand_R.position', type: 'vector', times: [0, 1, 2, 3], values: [0, 1, 0, 2, 1, 0, 4, 1, 0, 6, 1, 0] }] };
    const ballClip = { tracks: [{ name: '.position', type: 'vector', times: [0, 1, 2, 3], values: [0.5, 0, 0, 1, 0.3, 0, 1.5, -0.2, 0, 7.5, -0.2, 0] }] };
    const heroChannels = binding.buildActionTargetChannels({ kind: 'object', object: hero, label: 'Hero' }, heroClip);
    const ballChannels = binding.buildActionTargetChannels({ kind: 'object', object: ball, label: 'Ball' }, ballClip);
    const sample = (time) => {
        controller.beginAuthoredWrite();
        try {
            binding.applyActionTargetPreview(heroClip, heroChannels, time);
            binding.applyActionTargetPreview(ballClip, ballChannels, time);
            hero.editorBoneChildOf[0].enabled = time < 3;
            controller.update();
        } finally {
            controller.endAuthoredWrite();
        }
        return ballMesh.getWorldPosition(new THREE.Vector3()).toArray();
    };
    controller.update();
    const forward = [0, 0.5, 1, 1.5, 2, 2.5, 3].map(sample);
    assert.ok(forward[2][0] > forward[0][0]);
    assert.ok(Math.abs(forward[3][1] - 0.05) < 1e-6);
    assert.ok(Math.abs(forward[6][0] - 7.5) < 1e-6);
    [6, 0, 4, 2, 5, 1, 3].forEach((index) => {
        const sought = sample(index * 0.5);
        sought.forEach((value, axis) => assert.ok(Math.abs(value - forward[index][axis]) < 1e-6));
    });
    controller.dispose();
});

test('Child Of reproduces object parenting, including the element own local animation', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-parenting`);

    const driverPose = (time) => ({
        position: new THREE.Vector3(0.2 + time * 2, 1 + Math.sin(time * Math.PI) * 0.5, 0),
        quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), time * Math.PI)
    });
    // The animation a parented ball would play in its own local space.
    const childPose = (time) => ({
        position: new THREE.Vector3(0.5, 0, 0),
        quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), time * Math.PI)
    });

    // Reference: a real parented child.
    const parentHand = new THREE.Group();
    const parentedBall = new THREE.Group();
    parentedBall.position.set(0.5, 0, 0);
    parentHand.add(parentedBall);

    const scene = await buildCarryScene(THREE, ik);
    const anchor = driverPose(0);

    for (let frame = 0; frame <= 30; frame += 3) {
        const time = frame / 30;
        applyDriverPose(THREE, parentHand, driverPose(time).position, driverPose(time).quaternion);
        parentedBall.position.copy(childPose(time).position);
        parentedBall.quaternion.copy(childPose(time).quaternion);
        parentedBall.updateMatrix();
        parentedBall.updateWorldMatrix(true, true);

        applyDriverPose(THREE, scene.hand, driverPose(time).position, driverPose(time).quaternion);
        // The constrained element authors its own pose: the held pose at the
        // anchor with the same local animation applied on top.
        const local = childPose(time);
        scene.controller.beginAuthoredWrite();
        scene.ballMesh.position.copy(
            local.position.clone().applyQuaternion(anchor.quaternion).add(anchor.position)
        );
        scene.ballMesh.quaternion.copy(anchor.quaternion.clone().multiply(local.quaternion));
        scene.ballMesh.updateMatrix();
        scene.ballMesh.updateWorldMatrix(true, false);
        scene.controller.update();
        scene.controller.endAuthoredWrite();

        const parentedPosition = parentedBall.getWorldPosition(new THREE.Vector3());
        const constraintPosition = scene.ballMesh.getWorldPosition(new THREE.Vector3());
        const parentedRotation = parentedBall.getWorldQuaternion(new THREE.Quaternion());
        const constraintRotation = scene.ballMesh.getWorldQuaternion(new THREE.Quaternion());
        assert.ok(
            parentedPosition.distanceTo(constraintPosition) < 1e-6,
            `frame ${frame}: position diverged from parenting by ${parentedPosition.distanceTo(constraintPosition)}`
        );
        assert.ok(
            parentedRotation.angleTo(constraintRotation) < 1e-6,
            `frame ${frame}: rotation diverged from parenting by ${parentedRotation.angleTo(constraintRotation)}`
        );
    }
    scene.controller.dispose();
});

test('a carried element is a real child: keying stores its local transform and it stays glued', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-keying-space`);
    const driverPose = (time) => ({
        position: new THREE.Vector3(time * 3, 1 + time, 0),
        quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), time * Math.PI)
    });

    const run = async (writeMode) => {
        const scene = await buildCarryScene(THREE, ik);
        const anchor = driverPose(0);
        applyDriverPose(THREE, scene.hand, anchor.position, anchor.quaternion);
        scene.ballMesh.position.set(0.4, 1, 0);
        scene.ballMesh.updateMatrix();
        scene.ballMesh.updateWorldMatrix(true, false);
        scene.controller.update();

        let recorded = null;
        let distance = 0;
        for (let frame = 0; frame <= 30; frame += 1) {
            const pose = driverPose(frame / 30);
            applyDriverPose(THREE, scene.hand, pose.position, pose.quaternion);
            scene.controller.beginAuthoredWrite();
            if (recorded) {
                recorded.decompose(scene.ballMesh.position, scene.ballMesh.quaternion, scene.ballMesh.scale);
                scene.ballMesh.updateMatrix();
                scene.ballMesh.updateWorldMatrix(true, false);
            }
            scene.controller.update();
            scene.controller.endAuthoredWrite();
            if (frame === 15) {
                // Keying reads the element's own (local) transform, exactly like a
                // parented GameObject: that is what the curve stores.
                recorded = scene.ballMesh.matrix.clone();
                assert.ok(
                    matrixFromAuthored(scene.controller, scene.ballMesh, THREE).equals(recorded),
                    'the exposed authored transform must be the element own transform'
                );
            }
            if (frame === 30) {
                distance = scene.ballMesh.getWorldPosition(new THREE.Vector3())
                    .distanceTo(scene.hand.getWorldPosition(new THREE.Vector3()));
            }
        }
        scene.controller.dispose();
        return distance;
    };

    const heldDistance = 0.4;
    // The element keeps exactly the offset it was held with, no drift.
    assert.ok(Math.abs(await run('authored') - heldDistance) < 1e-6, 'authored keying must keep the offset');
});

function matrixFromAuthored(controller, object, THREE) {
    const authored = controller.resolveChildOfAuthoredTransform(object);
    assert.ok(authored, 'a constrained element must expose its authored transform');
    return new THREE.Matrix4().compose(
        new THREE.Vector3().fromArray(authored.position),
        new THREE.Quaternion().fromArray(authored.quaternion),
        new THREE.Vector3().fromArray(authored.scale)
    );
}

test('editing a carried element composes with the carry like a parented child', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-visible-edit`);
    const scene = await createRigScene(THREE, ik, {
        constraints: [{
            id: 'ball-follows-hand',
            boneName: 'Hand',
            enabled: true,
            direction: 'targetFollowsOwner',
            affect: 'bone',
            targetObjectId: 'driver',
            influence: 1
        }]
    });
    const hand = scene.bonesByName.get('Hand');
    const ballMesh = scene.targetObjects[0].meshRef;
    scene.controller.update();

    // Move the driver so the constraint holds the ball away from its own pose.
    hand.position.x = 3;
    hand.updateMatrix();
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [8, 0, 0]);

    // A parent-aware gizmo converts the pose the user drags to into the element's
    // local space, so it lands exactly where it was put.
    const desiredWorld = new THREE.Vector3(-2, 1, 0);
    ballMesh.parent.updateWorldMatrix(true, false);
    const localTarget = desiredWorld.clone();
    ballMesh.parent.worldToLocal(localTarget);
    ballMesh.position.copy(localTarget);
    ballMesh.updateMatrix();
    ballMesh.updateWorldMatrix(true, false);
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [-2, 1, 0]);

    // And from there it keeps following the driver one to one: the element moved by
    // exactly the driver's delta, without amplifying the edit.
    hand.position.x = 4;
    hand.updateMatrix();
    scene.controller.update();
    expectPosition(position(ballMesh, THREE), [-1, 1, 0]);
    scene.controller.dispose();
});

test('Action Editor re-solves constraints and marks authored writes in its preview pass', async () => {
    const fs = require('node:fs/promises');
    const [panel, service] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/animation/ActionEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/animation/ActionEditorSceneAnimationService.js'), 'utf8')
    ]);
    // Both preview paths must mark the write window AND re-solve inside it. Solving
    // outside the window makes the timeline's own values look like viewport edits,
    // which cancels the constraint (the animation then appears to overwrite the
    // parenting) and makes the visible pose depend on rAF ordering.
    const windowed = /beginAuthoredWrite\(\)[\s\S]{0,1400}?controller\?\.update\?\.\([^;]*?\)[\s\S]{0,500}?endAuthoredWrite\(\)/;
    assert.match(panel, windowed);
    assert.match(service, windowed);
    assert.doesNotMatch(panel, /endAuthoredWrite\(\);[\s\S]{0,400}?controller\?\.update\?\.\([^;]*?\)/);
    assert.doesNotMatch(service, /endAuthoredWrite\(\);[\s\S]{0,400}?controller\?\.update\?\.\([^;]*?\)/);
});

test('timeline playback adds the element animation on top of the carry and keeps the release key', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-playback-release`);
    const scene = await buildCarryScene(THREE, ik);
    const { hand, ballMesh, hero, controller } = scene;

    const driverPose = (frame) => ({
        // The hand walks in a straight line.
        position: new THREE.Vector3(frame * 0.06, 1, 0),
        quaternion: new THREE.Quaternion()
    });
    // The element's own animation: a vertical zigzag the user keys during the carry.
    const zigzag = (frame) => (frame >= 30 && frame <= 34 ? (frame % 2 === 0 ? 0.4 : -0.4) : 0);
    const authoredPosition = new THREE.Vector3(0.4, 1, 0);

    const step = (frame, enabled, authored = authoredPosition) => {
        const pose = driverPose(frame);
        applyDriverPose(THREE, hand, pose.position, pose.quaternion);
        // Exactly what the Action Editor preview does: mark the write window, write
        // the channels, then re-solve the constraints INSIDE that window.
        controller.beginAuthoredWrite();
        ballMesh.position.copy(authored);
        ballMesh.updateMatrix();
        ballMesh.updateWorldMatrix(true, false);
        // The settings array is replaced on every normalize, so always re-read it.
        hero.editorBoneChildOf[0].enabled = enabled;
        controller.update();
        controller.endAuthoredWrite();
    };

    // Establish the anchor with the ball held in the hand.
    step(0, true);
    const heldDistance = ballMesh.getWorldPosition(new THREE.Vector3())
        .distanceTo(hand.getWorldPosition(new THREE.Vector3()));

    for (let frame = 1; frame < 30; frame += 1) {
        step(frame, true);
        const distance = ballMesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(hand.getWorldPosition(new THREE.Vector3()));
        assert.ok(Math.abs(distance - heldDistance) < 1e-6, `frame ${frame}: element left the driver`);
    }

    // Key the element during the carry: the authored value must be the element's
    // own transform, so the animation adds on top of the carry instead of
    // replacing it.
    const keyedOwned = [];
    let currentAuthored = authoredPosition.clone();
    for (let frame = 30; frame <= 34; frame += 1) {
        step(frame, true, currentAuthored);
        // A viewport drag edits the pose on screen: no authored-write marker.
        ballMesh.position.y = 1 + zigzag(frame);
        ballMesh.updateMatrix();
        ballMesh.updateWorldMatrix(true, false);
        controller.update();
        const authored = controller.resolveChildOfAuthoredTransform(ballMesh);
        keyedOwned.push(new THREE.Vector3().fromArray(authored.position));
        currentAuthored = keyedOwned[keyedOwned.length - 1].clone();
    }

    // Replay the recorded keys: the ball must follow the straight line AND the
    // zigzag at the same time.
    for (let frame = 30; frame <= 34; frame += 1) {
        const authored = keyedOwned[frame - 30];
        step(frame, true, authored);
        const actual = ballMesh.getWorldPosition(new THREE.Vector3());
        const pose = driverPose(frame);
        assert.ok(
            Math.abs(actual.x - pose.position.x - 0.4) < 1e-6,
            `frame ${frame}: straight-line carry lost (x=${actual.x})`
        );
        assert.ok(
            Math.abs(actual.y - (pose.position.y + zigzag(frame))) < 1e-6,
            `frame ${frame}: zigzag not added (y=${actual.y})`
        );
    }

    // Author the release pose the way the workflow does: the element is keyed
    // with the pose it shows on screen at the moment the constraint lets go.
    step(35, true);
    const releasePose = ballMesh.getWorldPosition(new THREE.Vector3()).clone();
    const releaseAuthoring = releasePose.clone();
    for (let frame = 35; frame <= 40; frame += 1) {
        step(frame, false, releaseAuthoring);
        expectPosition(position(ballMesh, THREE), releasePose.toArray());
    }
    controller.dispose();
});
