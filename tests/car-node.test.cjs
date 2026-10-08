const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const ROOT = path.resolve(__dirname, '..');

test('Car node exposes four wheel markers, driving controls, and automatic gears by default', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry();
    const config = registry.configs['EDGE-car'];
    assert.equal(config.title, 'CAR');
    for (const id of ['chassis', 'frontLeft', 'frontRight', 'rearLeft', 'rearRight', 'horizontal', 'vertical', 'handbrake', 'automatic']) {
        assert.ok(config.inputs.some((port) => port.id === id), id);
    }
    assert.equal(config.inputs.find((port) => port.id === 'automatic').defaultValue, true);
    assert.equal(config.inputs.find((port) => port.id === 'chassis').selfFallback, true);
    assert.equal(config.inputs.find((port) => port.id === 'horizontal').defaultValue, 'horizontal');
    assert.equal(config.inputs.find((port) => port.id === 'vertical').defaultValue, 'vertical');
    assert.equal(config.inputs.find((port) => port.id === 'forwardAxis').defaultValue, '-Z');
    assert.equal(config.inputs.find((port) => port.id === 'rollStrength').defaultValue, 3);
    for (const id of ['speed', 'speedKmh', 'actualAcceleration', 'throttle', 'engineRPM', 'gear', 'slipAngle', 'grounded', 'wheelContacts']) {
        assert.ok(config.outputs.some((port) => port.id === id), id);
    }
    const portIds = [...config.inputs, ...config.outputs].map((port) => port.id);
    assert.equal(new Set(portIds).size, portIds.length, 'Car input and output port IDs must be unique');
    assert.equal(config.inputs.find((port) => port.id === 'grip').label, 'Wheel Grip');
    for (const base of ['Documentation/types', 'tests/fixtures/python/types']) {
        const [javascriptStub, pythonStub] = await Promise.all([
            fs.readFile(path.join(ROOT, base, 'edge.d.ts'), 'utf8'),
            fs.readFile(path.join(ROOT, base, 'edge.pyi'), 'utf8')
        ]);
        assert.match(javascriptStub, /Car: EdgeCarAPI/);
        assert.match(javascriptStub, /drive\(\s*chassis: EdgeTargetRef,[\s\S]*?frontLeft\?: EdgeTargetRef[\s\S]*?rollStrength\?: number[\s\S]*?steerSpeed\?: number/);
        assert.doesNotMatch(javascriptStub, /EdgeCarOptions/);
        assert.match(pythonStub, /Car: EdgeCarAPI/);
        assert.match(pythonStub, /def drive\(\s*self, chassis: EdgeTargetRef,[\s\S]*?frontLeft: Optional\[EdgeTargetRef\][\s\S]*?rollStrength: float[\s\S]*?steerSpeed: float/);
        assert.doesNotMatch(pythonStub, /EdgeCarOptions/);
    }

    const { CarNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/CarNodeExecutionService.js');
    let call;
    const service = new CarNodeExecutionService({ logic: { Car: {
        drive: (...args) => { call = args; return true; },
        bindTelemetry: (_chassis, data) => { data.speed = 12; }
    } } });
    const values = { chassis: 'CarBody', frontLeft: 'FL', horizontal: 'horizontal', automatic: true, rollStrength: 4 };
    let followed = false;
    const node = { type: 'EDGE-car' };
    service.handleNode(node, {
        resolveData: (_node, id) => values[id],
        resolveTargetFromInput: (_node, id, value) => value,
        followExec: () => { followed = true; }
    });
    assert.equal(call[0], 'CarBody');
    assert.equal(call[1], 'FL');
    assert.equal(call[8], true);
    assert.equal(call[16], 4);
    assert.equal(node.data.speed, 12);
    assert.equal(followed, true);
});

test('Car API creates one Rapier vehicle and applies steering, acceleration, and handbrake', async () => {
    const source = await fs.readFile(path.join(ROOT, 'engine/core/api/CarAPI.js'), 'utf8');
    const [{ Vector3 }, { Quaternion }] = await Promise.all([
        loadEsmModuleFromRepo('engine/math/Vector3.js'),
        loadEsmModuleFromRepo('engine/math/Quaternion.js')
    ]);
    const CarAPI = new Function('THREE', `${source.replace(/^import \* as THREE from 'three';\s*/, '').replace('export class CarAPI', 'class CarAPI')}\nreturn CarAPI;`)({ Vector3, Quaternion });
    const calls = { engine: [], steering: [], brake: [], grip: [], lateralGrip: [], updates: [] };
    const controller = {
        addWheel(...args) { (calls.wheels ||= []).push(args); },
        setWheelRadius() {}, setWheelSuspensionRestLength() {}, setWheelChassisConnectionPointCs() {},
        setWheelSuspensionStiffness() {}, setWheelSuspensionCompression() {},
        setWheelSuspensionRelaxation() {}, setWheelFrictionSlip(index, value) { calls.grip[index] = value; },
        setWheelSideFrictionStiffness(index, value) { calls.lateralGrip[index] = value; },
        setWheelSteering(index, value) { calls.steering[index] = value; },
        setWheelEngineForce(index, value) { calls.engine[index] = value; },
        setWheelBrake(index, value) { calls.brake[index] = value; },
        updateVehicle(...args) { calls.updates.push(args); }
    };
    let created = 0;
    const world = { createVehicleController() { created++; return controller; }, removeVehicleController() {} };
    let bodyVelocity = { x: 0, y: 0, z: 0 };
    const body = {
        translation: () => ({ x: 0, y: 1, z: 0 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
        linvel: () => bodyVelocity,
        mass: () => 100
    };
    const chassis = { mesh: {}, physicsType: 'NONE', physicsSize: { x: 2, y: 1, z: 4 }, initPhysicsBody() { this.body = body; } };
    let brakePressed = false;
    let shiftPressed = false;
    let throttle = 1;
    const engine = {
        physicsWorld: world,
        input: {
            axis: (name) => name === 'vertical' ? throttle : 0.5,
            down: () => false,
            keyboardDown: (key) => (key === ' ' && brakePressed) || (key === 'e' && shiftPressed)
        }
    };
    const api = new CarAPI(engine);
    assert.equal(api.drive(chassis, null, null, null, null, 'horizontal', 'vertical', '', true,
        '', '', '-Z', 0.4, 0.3, 80, 8, 3, 3), true);
    assert.equal(chassis.physicsType, 'DYNAMIC');
    assert.equal(calls.wheels.length, 4);
    assert.deepEqual(calls.grip, [3, 3, 3, 3]);
    assert.deepEqual(calls.lateralGrip, [1, 1, 3, 3]);
    api.beforePhysics(1 / 60);
    assert.equal(created, 1);
    assert.ok(calls.steering[0] < 0);
    assert.equal(calls.steering[2], 0);
    assert.equal(calls.engine[0], 0);
    assert.ok(calls.engine[2] > 0);
    assert.equal(calls.updates.length, 1);

    throttle = 0;
    api.beforePhysics(1 / 60);
    assert.deepEqual(calls.engine, [0, 0, 0, 0], 'releasing throttle must stop propulsion');
    assert.deepEqual(calls.brake, [0, 0, 0, 0], 'releasing throttle must not apply brakes');

    brakePressed = true;
    api.beforePhysics(1 / 60);
    assert.equal(calls.engine[2], 0);
    assert.ok(calls.brake[2] > calls.brake[0]);
    assert.equal(api.drive(chassis, null, null, null, null, 'horizontal', 'vertical', '', false), true);
    assert.equal(created, 1);
    brakePressed = false;
    shiftPressed = true;
    api.beforePhysics(1 / 60);
    assert.equal(api.cars.get(chassis).gear, 2);
    api.beforePhysics(1 / 60);
    assert.equal(api.cars.get(chassis).gear, 2, 'holding shift must not repeat');

    const telemetry = {};
    assert.equal(api.drive(chassis, null, null, null, null, 'horizontal', 'vertical', '', false), true);
    assert.equal(api.bindTelemetry(chassis, telemetry), true);
    bodyVelocity = { x: 0, y: 0, z: -12 };
    const record = api.cars.get(chassis);
    record.lastThrottle = 1;
    record.lastStepDt = 1 / 60;
    for (let frame = 0; frame < 90; frame++) api.afterPhysics();
    assert.ok(telemetry.engineRPM > 4000, 'manual gear should couple engine RPM to wheel speed');
    record.lastThrottle = 0;
    for (let frame = 0; frame < 12; frame++) api.afterPhysics();
    assert.ok(telemetry.engineRPM > 4000, 'manual engine RPM should stay coupled without a clutch input');

    assert.equal(api.drive(chassis), true);
    record.engineRPM = 4000;
    bodyVelocity = { x: 0, y: 0, z: -24 };
    api.beforePhysics(1 / 60);
    assert.ok(calls.engine[2] < 0, 'automatic coasting should apply gentle engine braking');
    for (let frame = 0; frame < 12; frame++) api.afterPhysics();
    const highSpeedCoastRPM = telemetry.engineRPM;
    assert.equal(telemetry.gear, 5);

    record.engineRPM = 4000;
    bodyVelocity = { x: 0, y: 0, z: -2 };
    api.beforePhysics(1 / 60);
    for (let frame = 0; frame < 12; frame++) api.afterPhysics();
    const lowSpeedCoastRPM = telemetry.engineRPM;
    assert.ok(highSpeedCoastRPM > lowSpeedCoastRPM + 800,
        `coasting RPM should fall more slowly at high road speed (${highSpeedCoastRPM} vs ${lowSpeedCoastRPM})`);

    const descendingGears = [];
    for (const speed of [24, 18, 12, 6, 0]) {
        bodyVelocity = { x: 0, y: 0, z: -speed };
        api.beforePhysics(1 / 60);
        api.afterPhysics();
        descendingGears.push(telemetry.gear);
    }
    assert.deepEqual(descendingGears, [5, 4, 3, 2, 1], 'automatic transmission should downshift as road speed falls');
});

test('Car drives toward the configured forward axis with the bundled Rapier runtime', async () => {
    const RAPIER = await import(pathToFileURL(path.join(ROOT, 'engine/libs/rapier.js')).href);
    await RAPIER.init();
    const source = await fs.readFile(path.join(ROOT, 'engine/core/api/CarAPI.js'), 'utf8');
    const [{ Vector3 }, { Quaternion }] = await Promise.all([
        loadEsmModuleFromRepo('engine/math/Vector3.js'),
        loadEsmModuleFromRepo('engine/math/Quaternion.js')
    ]);
    const CarAPI = new Function('THREE', `${source.replace(/^import \* as THREE from 'three';\s*/, '').replace('export class CarAPI', 'class CarAPI')}\nreturn CarAPI;`)({ Vector3, Quaternion });
    for (const forwardAxis of ['-Z', '+Z']) {
        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        try {
            const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.2, 0));
            const groundCollider = world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.2, 200), ground);
            const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1.2, 0));
            world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.25, 1.8), body);
            const chassis = { mesh: {}, body, physicsType: 'DYNAMIC', physicsSize: { x: 2, y: 0.5, z: 3.6 } };
            let throttle = 1;
            let steering = 0.35;
            const engine = { physicsWorld: world, input: { axis: (name) => name === 'vertical' ? throttle : steering, down: () => false, keyboardDown: () => false } };
            const api = new CarAPI(engine);
            const telemetry = {};
            assert.equal(api.drive(chassis, null, null, null, null, 'horizontal', 'vertical', '', true,
                '', '', forwardAxis), true);
            assert.equal(api.bindTelemetry(chassis, telemetry), true);
            let previousGear = 1;
            let previousRPM = telemetry.engineRPM;
            let shiftFrame = -1;
            let rpmBeforeShift = 0;
            let rpmAfterShift = 0;
            for (let frame = 0; frame < 120; frame++) {
                api.beforePhysics(1 / 60);
                world.step();
                api.afterPhysics();
                if (shiftFrame < 0 && telemetry.gear > previousGear) {
                    shiftFrame = frame;
                    rpmBeforeShift = previousRPM;
                }
                if (shiftFrame >= 0 && frame === shiftFrame + 12) rpmAfterShift = telemetry.engineRPM;
                previousGear = telemetry.gear;
                previousRPM = telemetry.engineRPM;
            }
            assert.ok(shiftFrame >= 0, 'automatic transmission should change gears');
            assert.ok(rpmAfterShift < rpmBeforeShift,
                `engine RPM should fall after shifting (${forwardAxis}, ${rpmBeforeShift} to ${rpmAfterShift})`);
            const traveled = body.translation().z * (forwardAxis === '-Z' ? -1 : 1);
            assert.ok(traveled > 0.1, `positive throttle should travel toward local ${forwardAxis}`);
            assert.ok(body.translation().x > 0.1, 'positive horizontal input should steer to the right');
            assert.ok(telemetry.speed > 1);
            assert.ok(Math.abs(telemetry.speedKmh - telemetry.speed * 3.6) < 1e-5);
            assert.ok(telemetry.engineRPM > 850);
            assert.ok(Number.isFinite(telemetry.actualAcceleration));
            assert.equal(telemetry.throttle, 1);
            assert.ok(telemetry.gear >= 1);
            assert.equal(telemetry.grounded, true);
            assert.ok(telemetry.wheelContacts >= 1 && telemetry.wheelContacts <= 4);
            assert.ok(Math.abs(telemetry.slipAngle) < 90);
            const rotation = body.rotation();
            const localRight = new Vector3(1, 0, 0)
                .applyQuaternion(new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
            assert.ok(localRight.y > 0.02, `the chassis should lean outward during a right turn (${forwardAxis}, rise ${localRight.y})`);
            const controller = api.cars.get(chassis).controller;
            assert.ok(controller.wheelSuspensionLength(0) < controller.wheelSuspensionLength(1),
                'the outer-left suspension should compress more during a right turn');
            const velocity = body.linvel();
            const angularVelocity = body.angvel();
            const rearZ = api.cars.get(chassis).positions[2].z;
            const rearOffsetX = 2 * (rotation.x * rotation.z + rotation.y * rotation.w) * rearZ;
            const rearOffsetZ = (1 - 2 * (rotation.x ** 2 + rotation.y ** 2)) * rearZ;
            const rightX = 1 - 2 * (rotation.y ** 2 + rotation.z ** 2);
            const rightZ = 2 * (rotation.x * rotation.z - rotation.y * rotation.w);
            const centerSideSpeed = velocity.x * rightX + velocity.z * rightZ;
            const rearSideSpeed = (velocity.x + angularVelocity.y * rearOffsetZ) * rightX
                + (velocity.z - angularVelocity.y * rearOffsetX) * rightZ;
            assert.ok(Math.abs(rearSideSpeed) < Math.abs(centerSideSpeed) * 0.25,
                `rear axle should resist sideways sliding in a turn (${forwardAxis}, rear ${rearSideSpeed}, center ${centerSideSpeed})`);
            const releasePosition = body.translation();
            const rpmAtRelease = telemetry.engineRPM;
            const speedAtRelease = telemetry.speed;
            throttle = 0;
            steering = 0;
            for (let frame = 0; frame < 12; frame++) {
                api.beforePhysics(1 / 60);
                world.step();
                api.afterPhysics();
            }
            const coastPosition = body.translation();
            const coastDistance = Math.hypot(coastPosition.x - releasePosition.x, coastPosition.z - releasePosition.z);
            assert.ok(coastDistance > 0.05, `the car should keep moving after releasing throttle (${forwardAxis}, distance ${coastDistance})`);
            assert.ok(telemetry.speed > speedAtRelease * 0.5, 'the car should retain speed while coasting');
            assert.ok(telemetry.engineRPM < rpmAtRelease && telemetry.engineRPM > 2500,
                `automatic engine RPM should fall gradually at road speed (${forwardAxis})`);
            assert.equal(telemetry.throttle, 0);
            const gearAtRelease = telemetry.gear;
            for (let frame = 0; frame < 720 && telemetry.gear >= gearAtRelease; frame++) {
                api.beforePhysics(1 / 60);
                world.step();
                api.afterPhysics();
            }
            assert.ok(telemetry.gear < gearAtRelease,
                `automatic transmission should eventually downshift while coasting (${forwardAxis})`);
            const heading = body.rotation();
            const right = new Vector3(1, 0, 0).applyQuaternion(new Quaternion(heading.x, heading.y, heading.z, heading.w));
            body.setLinvel({ x: right.x * 5, y: 0, z: right.z * 5 }, true);
            api.afterPhysics();
            assert.ok(telemetry.slipAngle > 80, `sideways sliding should produce a large positive slip angle (${forwardAxis})`);
            const forward = new Vector3(0, 0, forwardAxis === '-Z' ? -1 : 1)
                .applyQuaternion(new Quaternion(heading.x, heading.y, heading.z, heading.w));
            body.setLinvel({ x: -forward.x * 5, y: 0, z: -forward.z * 5 }, true);
            api.afterPhysics();
            assert.ok(Math.abs(telemetry.slipAngle) < 1, 'straight reverse should not count as sideways sliding');
            assert.equal(telemetry.gear, -1);
            world.removeCollider(groundCollider, true);
            api.beforePhysics(1 / 60);
            world.step();
            api.afterPhysics();
            assert.equal(telemetry.grounded, false);
            assert.equal(telemetry.wheelContacts, 0);
        } finally {
            world.free();
        }
    }
});

test('Car moves a visual wheel with suspension travel', async () => {
    const [{ Vector3 }, { Quaternion }] = await Promise.all([
        loadEsmModuleFromRepo('engine/math/Vector3.js'),
        loadEsmModuleFromRepo('engine/math/Quaternion.js')
    ]);
    const source = await fs.readFile(path.join(ROOT, 'engine/core/api/CarAPI.js'), 'utf8');
    const CarAPI = new Function('THREE', `${source.replace(/^import \* as THREE from 'three';\s*/, '').replace('export class CarAPI', 'class CarAPI')}\nreturn CarAPI;`)({ Vector3, Quaternion });
    const controller = {
        addWheel() {}, setWheelRadius() {}, setWheelSuspensionRestLength() {},
        setWheelChassisConnectionPointCs() {}, setWheelSuspensionStiffness() {},
        setWheelSuspensionCompression() {}, setWheelSuspensionRelaxation() {}, setWheelFrictionSlip() {}, setWheelSideFrictionStiffness() {},
        wheelSuspensionLength: () => 0.2, wheelSteering: () => 0, wheelRotation: () => 0
    };
    const body = { translation: () => ({ x: 0, y: 1, z: 0 }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }), linvel: () => ({ x: 0, y: 0, z: 0 }) };
    const parent = {
        updateWorldMatrix() {}, worldToLocal: (point) => point,
        getWorldQuaternion: (result) => result.identity()
    };
    const wheelMesh = {
        parent, position: new Vector3(), quaternion: new Quaternion(),
        updateWorldMatrix() {},
        getWorldPosition: (result) => result.set(-1, 0.5, -1),
        getWorldQuaternion: (result) => result.identity()
    };
    const chassis = { mesh: {}, body, physicsType: 'DYNAMIC' };
    const api = new CarAPI({ physicsWorld: { createVehicleController: () => controller } });
    assert.equal(api.drive(chassis, { mesh: wheelMesh }), true);
    api.afterPhysics();
    assert.ok(Math.abs(wheelMesh.position.y - 0.6) < 1e-6);
    assert.equal(wheelMesh.position.x, -1);
    assert.equal(wheelMesh.position.z, -1);
    api.clear();
    assert.equal(wheelMesh.position.y, 0);
});
