const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

class FakeVector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.set(x, y, z);
    }

    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }

    clone() {
        return new FakeVector3(this.x, this.y, this.z);
    }

    copy(other) {
        return this.set(other.x, other.y, other.z);
    }

    lengthSq() {
        return (this.x * this.x) + (this.y * this.y) + (this.z * this.z);
    }

    normalize() {
        const length = Math.sqrt(this.lengthSq());
        if (length > 0) this.set(this.x / length, this.y / length, this.z / length);
        return this;
    }

    crossVectors(a, b) {
        return this.set(
            (a.y * b.z) - (a.z * b.y),
            (a.z * b.x) - (a.x * b.z),
            (a.x * b.y) - (a.y * b.x)
        );
    }

    addScaledVector(vector, scale) {
        this.x += vector.x * scale;
        this.y += vector.y * scale;
        this.z += vector.z * scale;
        return this;
    }

    applyQuaternion() {
        return this;
    }
}

async function loadCharacterAPI() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = { Vector3: ${FakeVector3.toString()} };
const getCameraCollisionService = () => ({ resolve() {} });
const setCharacterRootMotionBone = (character, name) => { character._rootMotionBoneName = String(name || '').trim(); };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

function createControllerFixture() {
    const character = {
        mesh: {
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0, order: 'XYZ' },
            quaternion: { x: 0, y: 0, z: 0, w: 1 }
        },
        body: {
            setNextKinematicRotation() {}
        }
    };
    const activeCamera = {
        mesh: {
            quaternion: { x: 0, y: 0, z: 0, w: 1 },
            getWorldDirection(target) {
                // EDGE camera wrappers face +Z because their camera component is rotated 180 degrees.
                return target.set(0, 0, 1);
            }
        }
    };
    const engine = { time: { deltaTime: 1 / 60 } };
    return { character, activeCamera, engine };
}

test('Character Controller logic node accepts zero Move Speed during root motion', async () => {
    const { ControllerCameraNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/ControllerCameraNodeExecutionService.js'
    );
    const { character } = createControllerFixture();
    const values = { target: character, rootMotionBone: 'Root', horizontal: 1, vertical: 0,
        moveSpeed: 0, relativeBy: '', forwardAxis: '+Z', turnSpeed: 10 };
    const engine = { time: { deltaTime: 1 / 60 }, logic: { _character: { setRootMotionBone() {} } } };
    const runtime = {
        three: { Vector3: FakeVector3 },
        resolveData: (_node, key) => values[key],
        resolveTargetFromInput: (_node, key, value) => key === 'target' ? character : null,
        followExec() {}
    };
    new ControllerCameraNodeExecutionService(engine).handleNode({ type: 'EDGE-character-controller' }, runtime);
    assert.equal(Math.abs(character._kccDesiredVelocity.x), 0);
    assert.equal(Math.abs(character._kccDesiredVelocity.z), 0);
});

test('camera-relative character controls preserve forward, backward, left, and right directions', async () => {
    const { CharacterAPI } = await loadCharacterAPI();
    const { character, activeCamera, engine } = createControllerFixture();
    const api = new CharacterAPI(engine);

    api.controller(character, { horizontal: 1, vertical: 0, moveSpeed: 5, relativeBy: activeCamera });
    assert.equal(character._kccDesiredVelocity.x, -5, 'right input must move to camera-right');
    assert.equal(character._kccDesiredVelocity.z, 0);

    api.controller(character, { horizontal: -1, vertical: 0, moveSpeed: 5, relativeBy: activeCamera });
    assert.equal(character._kccDesiredVelocity.x, 5, 'left input must move to camera-left');
    assert.equal(character._kccDesiredVelocity.z, 0);

    api.controller(character, { horizontal: 0, vertical: 1, moveSpeed: 5, relativeBy: activeCamera });
    assert.equal(character._kccDesiredVelocity.x, 0);
    assert.equal(character._kccDesiredVelocity.z, 5, 'forward input must follow the camera direction');

    api.controller(character, { horizontal: 0, vertical: -1, moveSpeed: 5, relativeBy: activeCamera });
    assert.equal(character._kccDesiredVelocity.x, 0);
    assert.equal(character._kccDesiredVelocity.z, -5, 'backward input must oppose the camera direction');
});

test('characterController accepts an optional root motion bone name', async () => {
    const { CharacterAPI } = await loadCharacterAPI();
    const { character, engine } = createControllerFixture();
    const api = new CharacterAPI(engine);
    assert.equal(api.characterController(character, { rootMotionBone: 'Root' }), true);
    assert.equal(character._rootMotionBoneName, 'Root');
    assert.equal(api.characterController(character, { rootMotionBone: '' }), true);
    assert.equal(character._rootMotionBoneName, '');
});
