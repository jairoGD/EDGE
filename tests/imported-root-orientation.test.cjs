const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');

const modules = Promise.all([
    import('../engine/Core.js'),
    import('../engine/shared/ImportedRootOrientation.js')
]);

function close(actual, expected, epsilon = 1e-6) {
    assert.equal(actual.length, expected.length);
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < epsilon,
        `component ${index}: ${value} != ${expected[index]}`));
}

function fixture(THREE, degrees) {
    const scene = new THREE.Group();
    const armature = new THREE.Group();
    armature.name = 'Armature';
    armature.rotation.set(0.1, -0.3, 0.2);
    armature.scale.set(0.01, 0.02, 0.03);
    scene.add(armature);
    const root = new THREE.Bone();
    root.name = 'Root';
    root.position.set(2, 3, -4);
    root.rotation.set(degrees * Math.PI / 180, 0.05, -0.02);
    root.scale.set(1, 1.2, 0.8);
    const child = new THREE.Bone();
    child.name = 'Spine';
    child.position.set(0, 2, 1);
    child.rotation.set(0.2, 0.1, -0.1);
    root.add(child);
    armature.add(root);
    scene.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton([root, child]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([1, 0, 0, 0, 2, 0, 0, 0, 3], 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0], 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.name = 'Body';
    armature.add(mesh);
    scene.updateMatrixWorld(true);
    mesh.bind(skeleton);
    return { scene, armature, root, child, mesh, skeleton };
}

function pose(THREE, { root, child, mesh }) {
    return [
        ...root.matrixWorld.elements,
        ...child.matrixWorld.elements,
        ...Array.from({ length: 3 }, (_, index) => mesh.getVertexPosition(index, new THREE.Vector3()).toArray()).flat()
    ];
}

for (const degrees of [179.5, 89.5]) {
    test(`imported root at ${degrees} degrees becomes zero without moving the rig or skinned vertices`, async () => {
        const [THREE, { stabilizeImportedRootOrientation }] = await modules;
        const rig = fixture(THREE, degrees);
        const before = pose(THREE, rig);
        const inverses = rig.skeleton.boneInverses.map((matrix) => matrix.toArray());
        const binding = rig.mesh.bindMatrix.toArray();
        const childLocal = rig.child.matrix.toArray();
        const originalPosition = rig.root.position.toArray();
        stabilizeImportedRootOrientation(rig.scene);
        close(rig.root.rotation.toArray().slice(0, 3), [0, 0, 0], 1e-12);
        close(rig.root.position.toArray(), originalPosition);
        close(pose(THREE, rig), before);
        close(rig.child.matrix.toArray(), childLocal);
        assert.deepEqual(rig.skeleton.boneInverses.map((matrix) => matrix.toArray()), inverses);
        assert.deepEqual(rig.mesh.bindMatrix.toArray(), binding);
        // Repeated stabilization must never accumulate parents or remap tracks twice.
        const parent = rig.root.parent;
        stabilizeImportedRootOrientation(rig.scene);
        assert.equal(rig.root.parent, parent);
        close(pose(THREE, rig), before);
        rig.root.rotation.set(1, 0.5, -0.2);
        rig.skeleton.pose();
        rig.scene.updateMatrixWorld(true);
        close(rig.root.rotation.toArray().slice(0, 3), [0, 0, 0], 1e-12);
        close(pose(THREE, rig), before);
        // A literal inspector reset has the same effect as a bind-pose reset.
        rig.root.rotation.set(0, 0, 0);
        rig.scene.updateMatrixWorld(true);
        close(pose(THREE, rig), before);
    });
}

test('root animation keeps its world motion and interpolation after rest orientation is separated', async () => {
    const [THREE, { stabilizeImportedRootOrientation }] = await modules;
    for (const target of ['Root', 'uuid', 'Body.bones[Root]']) {
        const rig = fixture(THREE, 179.5);
        const initial = rig.root.quaternion.clone();
        const name = target === 'uuid' ? rig.root.uuid : target;
        const rotations = [0, 0.6, -0.3].flatMap((angle) => initial.clone().multiply(
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle)).toArray());
        const clip = new THREE.AnimationClip('Walk', 2, [
            new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0, 1, 2], rotations),
            new THREE.VectorKeyframeTrack(`${name}.position`, [0, 1, 2], [2, 3, -4, 4, 5, -3, 1, 3, -6]),
            new THREE.VectorKeyframeTrack('Root.scale', [0, 1, 2], [1, 1.2, 0.8, 1.1, 1.3, 0.7, 1, 1.2, 0.8])
        ]);
        const times = [0, 0.25, 0.7, 1.2, 1.8];
        const mixer = new THREE.AnimationMixer(rig.scene);
        mixer.clipAction(clip).play();
        const before = times.map((time) => {
            mixer.setTime(time);
            rig.scene.updateMatrixWorld(true);
            return pose(THREE, rig);
        });
        mixer.stopAllAction();
        const converted = clip.clone();
        stabilizeImportedRootOrientation(rig.scene, [converted]);
        const nextMixer = new THREE.AnimationMixer(rig.scene);
        nextMixer.clipAction(converted).play();
        times.forEach((time, index) => {
            nextMixer.setTime(time);
            rig.scene.updateMatrixWorld(true);
            close(pose(THREE, rig), before[index], 2e-5);
        });
        nextMixer.stopAllAction();
    }
});

test('root rest orientation survives model JSON, cloning, and transformed owners', async () => {
    const [THREE, { stabilizeImportedRootOrientation }] = await modules;
    const rig = fixture(THREE, 89.5);
    stabilizeImportedRootOrientation(rig.scene);
    const loaded = new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(rig.scene.toJSON())));
    const copied = loaded.clone(true);
    for (const scene of [loaded, copied]) {
        const root = scene.getObjectByName('Root');
        const child = scene.getObjectByName('Spine');
        const mesh = scene.getObjectByName('Body');
        // Object3D.clone shares a skeleton, so test a separate skeleton for the cloned hierarchy.
        if (scene === copied) mesh.skeleton = new THREE.Skeleton([root, child], rig.skeleton.boneInverses.map((m) => m.clone()));
        scene.position.set(10, -3, 7);
        scene.rotation.set(0.4, 0.8, -0.2);
        scene.scale.setScalar(3);
        scene.updateMatrixWorld(true);
        const before = pose(THREE, { root, child, mesh });
        root.rotation.set(-0.7, 1.2, 0.5);
        child.rotation.set(1, 2, 3);
        mesh.skeleton.pose();
        scene.updateMatrixWorld(true);
        close(root.rotation.toArray().slice(0, 3), [0, 0, 0], 1e-12);
        close(pose(THREE, { root, child, mesh }), before);
    }
});

test('cubic root tracks rotate derivatives without translating or normalizing tangents', async () => {
    const [THREE, { stabilizeImportedRootOrientation }] = await modules;
    const rig = fixture(THREE, 89.5);
    const rotation = rig.root.quaternion.clone();
    const pivot = rig.root.position.clone();
    const positions = [1, 2, 3, ...pivot.toArray(), -3, 2, 1];
    const quaternions = [1, 2, 3, 4, ...rotation.toArray(), 4, 3, 2, 1];
    const cubic = () => {};
    cubic.isInterpolantFactoryMethodGLTFCubicSpline = true;
    const tracks = [
        { name: 'Root.position', values: new Float32Array(positions), createInterpolant: cubic },
        { name: 'Root.quaternion', values: new Float32Array(quaternions), createInterpolant: cubic }
    ];
    const clip = { tracks };
    stabilizeImportedRootOrientation(rig.scene, [clip, clip]);
    const inverse = rotation.clone().invert();
    close(Array.from(tracks[0].values.slice(0, 3)), new THREE.Vector3(1, 2, 3).applyQuaternion(inverse).toArray());
    close(Array.from(tracks[0].values.slice(3, 6)), pivot.toArray());
    close(Array.from(tracks[1].values.slice(0, 4)), new THREE.Quaternion(1, 2, 3, 4).premultiply(inverse).toArray());
    close(Array.from(tracks[1].values.slice(4, 8)), [0, 0, 0, 1]);
});

test('identity and reflected roots reset to exactly zero under a rotated armature', async () => {
    const [THREE, { stabilizeImportedRootOrientation }] = await modules;
    for (const reflected of [false, true]) {
        const rig = fixture(THREE, 89.5);
        rig.root.quaternion.identity();
        if (reflected) rig.root.scale.y *= -1;
        rig.scene.updateMatrixWorld(true);
        rig.skeleton.calculateInverses();
        const before = pose(THREE, rig);
        const scale = rig.root.scale.toArray();
        stabilizeImportedRootOrientation(rig.scene);
        rig.root.rotation.set(0.5, -0.3, 1);
        rig.root.scale.set(3, 4, 5);
        rig.skeleton.pose();
        rig.scene.updateMatrixWorld(true);
        close(rig.root.rotation.toArray().slice(0, 3), [0, 0, 0], 1e-12);
        close(rig.root.scale.toArray(), scale);
        close(pose(THREE, rig), before);
        const loaded = new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(rig.scene.toJSON())));
        const loadedRoot = loaded.getObjectByName('Root');
        close(loadedRoot.rotation.toArray().slice(0, 3), [0, 0, 0], 1e-12);
        close(loadedRoot.scale.toArray(), scale);
        // Saving an edited pose must keep its actual rotation, too.
        rig.root.rotation.set(0.3, -0.2, 0.4);
        const posed = new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(rig.scene.toJSON())));
        close(posed.getObjectByName('Root').quaternion.toArray(), rig.root.quaternion.toArray());
    }
});

test('independent rig roots retain their rest orientation when exported to FBX', async () => {
    const [THREE, { stabilizeImportedRootOrientation }] = await modules;
    const { captureActionFbxRestPose, buildActionFbxAscii } = await import('../engine/editor/animation/ActionFbxExport.js');
    const rig = fixture(THREE, 179.5);
    const second = new THREE.Bone();
    second.name = 'SecondRoot';
    second.position.set(-2, 3, 1);
    second.rotation.set(0.3, -0.5, 1);
    rig.armature.add(second);
    rig.skeleton.bones.push(second);
    rig.scene.updateMatrixWorld(true);
    rig.skeleton.calculateInverses();
    const bones = rig.skeleton.bones;
    const before = new Map(bones.map((bone) => [bone, bone.matrix.toArray()]));
    stabilizeImportedRootOrientation(rig.scene);
    const rest = captureActionFbxRestPose(rig.scene, bones, rig.armature);
    for (const bone of [rig.root, second]) {
        const transform = rest.bones.get(bone);
        const rotation = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(...transform.rotation.map((value) => value * Math.PI / 180), 'ZYX'));
        const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...transform.position), rotation,
            new THREE.Vector3(...transform.scale));
        close(matrix.toArray(), before.get(bone));
    }
    const ascii = buildActionFbxAscii({ armatureObject: rig.armature, bones, restPose: rest,
        duration: 0, sampleAtTime() {} });
    assert.ok(ascii.includes('Model::Root'));
    assert.ok(ascii.includes('Model::SecondRoot'));
    assert.ok(!ascii.includes('__EDGE_Rest_'));
    const { buildActionTargetChannels } = await import('../engine/editor/animation/ActionTargetBinding.js');
    const channels = buildActionTargetChannels({ kind: 'object', object: { mesh: rig.scene }, label: 'Character' });
    assert.ok(channels.some((channel) => channel.groupLabel === 'Armature'));
    assert.ok(channels.every((channel) => !String(channel.groupLabel).includes('__EDGE_Rest_')));
});
