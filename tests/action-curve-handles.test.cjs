const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeCurvedTrack() {
    return {
        name: '.position',
        type: 'number',
        interpolation: 2302,
        times: [0, 1],
        values: [0, 1],
        edgeBezierHandles: [
            { in: [null], out: [{ time: 1 / 3, value: 1 }] },
            { in: [{ time: -1 / 3, value: 0 }], out: [null] }
        ]
    };
}

test('Action curve handles sample free cubic Bezier values', async () => {
    const { hasActionCurveHandles, sampleActionCurveSegment } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const track = makeCurvedTrack();

    assert.equal(hasActionCurveHandles(track), true);
    assert.ok(sampleActionCurveSegment(track, 0, 1, 0.5, 0) > 0.8);
});

test('Free Bezier handles past the next key are shortened without changing tangent', async () => {
    const { getActionCurveControlPoint } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const track = makeCurvedTrack();
    track.edgeBezierHandles[0].out[0] = { time: 2, value: 2 };
    assert.deepEqual(getActionCurveControlPoint(track, 0, 0, 'out'), { time: 1, value: 1 });
});

test('Automatic Bezier handles keep velocity through ordinary keys and clamp real extrema', async () => {
    const {
        getActionCurveHandleOffset,
        getAutomaticActionCurveSlope,
        sampleActionCurveSegment
    } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const monotonic = {
        times: [0, 1, 2],
        values: [0, 1, 2]
    };

    assert.equal(getAutomaticActionCurveSlope(monotonic, 1, 0), 1);
    assert.deepEqual(getActionCurveHandleOffset(monotonic, 1, 0, 'in'), {
        time: -1 / 2.5614,
        value: -1 / 2.5614
    });
    assert.deepEqual(getActionCurveHandleOffset(monotonic, 1, 0, 'out'), {
        time: 1 / 2.5614,
        value: 1 / 2.5614
    });
    assert.ok(sampleActionCurveSegment(monotonic, 0, 1, 0.99, 0) < 1);
    assert.ok(sampleActionCurveSegment(monotonic, 1, 2, 1.01, 0) > 1);

    const extremum = {
        times: [0, 1, 2],
        values: [0, 1, 0]
    };
    assert.equal(getAutomaticActionCurveSlope(extremum, 1, 0), 0);
    assert.ok(Math.abs(getActionCurveHandleOffset(extremum, 1, 0, 'in').value) < 1e-12);
    assert.ok(Math.abs(getActionCurveHandleOffset(extremum, 1, 0, 'out').value) < 1e-12);
});

test('Automatic Bezier handles ease at curve ends and cross a pasted cycle join', async () => {
    const {
        getActionCurveHandleOffset,
        getAutomaticActionCurveSlope
    } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const cycle = {
        times: [0, 0.25, 0.5, 0.75, 1],
        values: [0, 1, 0, -1, 0]
    };

    assert.equal(getAutomaticActionCurveSlope(cycle, 0, 0), 0);
    assert.equal(getAutomaticActionCurveSlope(cycle, 4, 0), 0);
    const repeated = {
        times: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
        values: [0, 1, 0, -1, 0, 1, 0, -1, 0]
    };
    assert.equal(getAutomaticActionCurveSlope(repeated, 4, 0), 4);
    assert.ok(getActionCurveHandleOffset(repeated, 4, 0, 'in').value < 0);
    assert.ok(getActionCurveHandleOffset(repeated, 4, 0, 'out').value > 0);
});

test('Automatic Bezier handles follow Blender adjacent secants and clamp overshoot', async () => {
    const { getAutomaticActionCurveSlope, getActionCurveHandleOffset } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const uneven = { times: [0, 1, 2], values: [0, 1, 5] };
    assert.equal(getAutomaticActionCurveSlope(uneven, 1, 0), 2.5);
    assert.equal(getActionCurveHandleOffset(uneven, 1, 0, 'in').value, -2.5 / 2.5614);
    const steep = { times: [0, 1, 2], values: [0, 1, 100] };
    assert.equal(getActionCurveHandleOffset(steep, 1, 0, 'in').value, -1);
    const unevenTiming = { times: [0, 10, 11], values: [0, 10, 11] };
    assert.equal(getActionCurveHandleOffset(unevenTiming, 1, 0, 'in').time, -5 / 2.5614);
});

test('Action curve handles install matching runtime interpolants', async () => {
    const { applyActionCurveHandlesToClip } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    class Interpolant {
        constructor(parameterPositions, sampleValues, valueSize, resultBuffer) {
            this.parameterPositions = parameterPositions;
            this.sampleValues = sampleValues;
            this.valueSize = valueSize;
            this.resultBuffer = resultBuffer || new Float32Array(valueSize);
        }
    }
    const runtimeTrack = {
        times: new Float32Array([0, 1]),
        values: new Float32Array([0, 1]),
        getValueSize: () => 1
    };
    const sourceTrack = makeCurvedTrack();
    applyActionCurveHandlesToClip({ Interpolant }, { tracks: [runtimeTrack] }, { tracks: [sourceTrack] });
    const interpolant = runtimeTrack.createInterpolant();

    assert.ok(interpolant.interpolate_(1, 0, 0.5, 1)[0] > 0.8);
});

test('runtime interpolation keeps unselected vector axes at their original times', async () => {
    const { applyActionCurveHandlesToClip } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    class Interpolant {
        constructor(parameterPositions, sampleValues, valueSize, resultBuffer) {
            this.parameterPositions = parameterPositions;
            this.sampleValues = sampleValues;
            this.resultBuffer = resultBuffer || new Float32Array(valueSize);
        }
    }
    const sourceTrack = {
        name: 'Arm.position', type: 'vector', times: [0, 0.5, 0.75, 1],
        values: [0, 0, 0, 0, 2, 3, 1, 2, 3, 4, 5, 6],
        edgeComponentKeyMask: [
            [true, true, true], [false, true, true], [true, false, false], [true, true, true]
        ]
    };
    const runtimeTrack = {
        times: new Float32Array(sourceTrack.times),
        values: new Float32Array(sourceTrack.values),
        getValueSize: () => 3
    };
    applyActionCurveHandlesToClip({ Interpolant }, { tracks: [runtimeTrack] }, { tracks: [sourceTrack] });
    const sample = runtimeTrack.createInterpolant().interpolate_(3, 0.75, 0.75, 1);
    assert.deepEqual(Array.from(sample), [1, 3.5, 4.5]);
});

test('Action curve runtime installs default Bezier interpolation and normalizes quaternions', async () => {
    const { applyActionCurveHandlesToClip } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    class Interpolant {
        constructor(parameterPositions, sampleValues, valueSize, resultBuffer) {
            this.parameterPositions = parameterPositions;
            this.sampleValues = sampleValues;
            this.valueSize = valueSize;
            this.resultBuffer = resultBuffer || new Float32Array(valueSize);
        }
    }
    const runtimeTrack = {
        times: new Float32Array([0, 1]),
        values: new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]),
        getValueSize: () => 4
    };
    const sourceTrack = {
        name: '.bones[Arm.L].quaternion',
        type: 'quaternion',
        interpolation: 2302,
        times: [0, 1],
        values: [0, 0, 0, 1, 0, 1, 0, 0]
    };

    applyActionCurveHandlesToClip({ Interpolant }, { tracks: [runtimeTrack] }, { tracks: [sourceTrack] });
    const result = runtimeTrack.createInterpolant().interpolate_(1, 0, 0.25, 1);

    assert.ok(Math.abs(Math.hypot(...result) - 1) < 1e-6);
    assert.ok(result[1] < 0.25);
    assert.ok(result[3] > 0.95);
});

test('Bezier quaternion stays unit length when sampled through AnimationMixer', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { applyActionCurveHandlesToClip } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const sourceTrack = {
        name: 'Band.quaternion', type: 'quaternion', interpolation: 2302,
        times: [0, 1], values: [0, 0, 0, 1, 0, Math.SQRT1_2, 0, Math.SQRT1_2]
    };
    const track = new THREE.QuaternionKeyframeTrack(sourceTrack.name, sourceTrack.times, sourceTrack.values);
    const clip = new THREE.AnimationClip('test', 1, [track]);
    applyActionCurveHandlesToClip(THREE, clip, { tracks: [sourceTrack] });
    const expected = new THREE.Quaternion(...track.createInterpolant(new Float64Array(4)).evaluate(0.25));
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Band';
    root.add(bone);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.update(0.25);
    assert.ok(Math.abs(bone.quaternion.length() - 1) < 1e-6);
    assert.ok(bone.quaternion.angleTo(expected) < 1e-5);
});

test('Quaternion tracks preserve winding across 360 degrees by keeping adjacent keys in one hemisphere', async () => {
    const {
        applyActionCurveHandlesToClip,
        stabilizeActionQuaternionTrack
    } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const halfRootThree = Math.sqrt(3) / 2;
    const track = {
        name: '.bones[Root].quaternion',
        type: 'quaternion',
        interpolation: 2302,
        times: [0, 1, 2, 3],
        // The final two orientations use the equivalent, but discontinuous,
        // quaternion sign commonly emitted when Euler rotation crosses 180/360.
        values: [
            0, 0, 0, 1,
            0, halfRootThree, 0, 0.5,
            0, -halfRootThree, 0, 0.5,
            0, 0, 0, 1
        ],
        edgeBezierHandles: [
            null,
            null,
            { in: [null, { time: -0.1, value: 0.2 }, null, { time: -0.1, value: -0.1 }], out: [] },
            null
        ]
    };

    assert.equal(stabilizeActionQuaternionTrack(track), true);
    assert.ok(track.values[9] > 0);
    assert.ok(track.values[11] < 0);
    assert.equal(track.values[15], -1);
    assert.equal(track.edgeBezierHandles[2].in[1].value, -0.2);
    assert.equal(track.edgeBezierHandles[2].in[3].value, 0.1);

    class Interpolant {}
    const runtimeValues = new Float32Array([
        0, 0, 0, 1,
        0, halfRootThree, 0, 0.5,
        0, -halfRootThree, 0, 0.5,
        0, 0, 0, 1
    ]);
    const runtimeTrack = { times: new Float32Array(track.times), values: runtimeValues };
    applyActionCurveHandlesToClip({ Interpolant }, { tracks: [runtimeTrack] }, { tracks: [{ ...track, values: [
        0, 0, 0, 1,
        0, halfRootThree, 0, 0.5,
        0, -halfRootThree, 0, 0.5,
        0, 0, 0, 1
    ] }] });
    assert.ok(runtimeTrack.values[9] > 0);
    assert.ok(runtimeTrack.values[11] < 0);
    assert.equal(runtimeTrack.values[15], -1);
});

test('Action curve runtime ignores stored handles outside Smooth mode', async () => {
    const { applyActionCurveHandlesToClip } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const runtimeTrack = {
        times: new Float32Array([0, 1]),
        values: new Float32Array([0, 1]),
        getValueSize: () => 1
    };
    const sourceTrack = { ...makeCurvedTrack(), interpolation: 2301 };
    applyActionCurveHandlesToClip({ Interpolant: class {} }, { tracks: [runtimeTrack] }, { tracks: [sourceTrack] });

    assert.equal(runtimeTrack.createInterpolant, undefined);
});

test('Action curve runtime respects interpolation assigned to individual keyframes', async () => {
    const { applyActionCurveHandlesToClip, getActionKeyInterpolation } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    class Interpolant {
        constructor(parameterPositions, sampleValues, valueSize, resultBuffer) {
            this.parameterPositions = parameterPositions;
            this.sampleValues = sampleValues;
            this.valueSize = valueSize;
            this.resultBuffer = resultBuffer || new Float32Array(valueSize);
        }
    }
    const runtimeTrack = {
        times: new Float32Array([0, 1, 2, 3]),
        values: new Float32Array([0, 1, 3, 4]),
        getValueSize: () => 1
    };
    const sourceTrack = {
        name: '.position[x]',
        type: 'number',
        interpolation: 2302,
        times: [0, 1, 2, 3],
        values: [0, 1, 3, 4],
        edgeKeyInterpolations: [2300, 2301, 2302, null]
    };

    assert.equal(getActionKeyInterpolation(sourceTrack, 0), 'constant');
    assert.equal(getActionKeyInterpolation(sourceTrack, 1), 'linear');
    assert.equal(getActionKeyInterpolation(sourceTrack, 2), 'smooth');
    applyActionCurveHandlesToClip({ Interpolant }, { tracks: [runtimeTrack] }, { tracks: [sourceTrack] });
    const interpolant = runtimeTrack.createInterpolant();

    assert.equal(interpolant.interpolate_(1, 0, 0.5, 1)[0], 0);
    assert.equal(interpolant.interpolate_(2, 1, 1.5, 2)[0], 2);
    assert.ok(interpolant.interpolate_(3, 2, 2.5, 3)[0] > 3 && interpolant.resultBuffer[0] < 4);
});

test('All runtime action loading paths install free curve handles', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '..');
    ['engine/core/GameObject.js', 'engine/core/AssetPreloader.js', 'engine/core/Engine.js'].forEach((file) => {
        const source = fs.readFileSync(path.join(root, file), 'utf8');
        assert.match(source, /applyActionCurveHandlesToClip/);
    });
});
