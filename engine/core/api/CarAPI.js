import * as THREE from 'three';

const WHEEL_NAMES = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];
const FORWARD_GEARS = [1, 0.82, 0.66, 0.53, 0.43];

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback, min = -Infinity) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(min, parsed) : fallback;
}

function coastCoupling(speed, maxSpeed) {
    // Keep the converter partly coupled at road speed and let it slip near idle.
    return 0.8 * clamp((speed - 1) / (maxSpeed * 0.3), 0, 1);
}

function readAxis(input, value, fallbackName) {
    if (typeof value === 'number') return clamp(value, -1, 1);
    const name = String(value ?? fallbackName).trim();
    return clamp(Number(input?.axis?.(name)) || 0, -1, 1);
}

function readButton(input, value, fallbackKey) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value > 0.5;
    const name = String(value ?? '').trim();
    if (name && input?.down?.(name)) return true;
    if (name && input?.keyboardDown?.(name)) return true;
    return !name && !!input?.keyboardDown?.(fallbackKey);
}

export class CarAPI {
    constructor(engine) {
        this.engine = engine;
        this.world = null;
        this.cars = new Map();
    }

    _clear() {
        if (this.world) {
            for (const record of this.cars.values()) {
                this._restoreVisuals(record);
                try { this.world.removeVehicleController(record.controller); } catch (_) { /* World may already be freed. */ }
            }
        }
        this.cars.clear();
    }

    clear() {
        this._clear();
        this.world = null;
    }

    _removeRecord(chassis, record) {
        if (!record) return;
        this._restoreVisuals(record);
        try { this.world?.removeVehicleController(record.controller); } catch (_) { /* Body may have been removed. */ }
        this.cars.delete(chassis);
    }

    _restoreVisuals(record) {
        for (const visual of record.initialVisuals || []) {
            if (!visual) continue;
            visual.mesh.position.copy(visual.position);
            visual.mesh.quaternion.copy(visual.quaternion);
        }
    }

    _syncWorld() {
        const world = this.engine?.physicsWorld || null;
        if (this.world !== world) {
            this._clear();
            this.world = world;
        }
        return world;
    }

    _wheelPosition(chassis, wheel, index, forwardSign) {
        const body = chassis.body;
        const bodyPosition = body.translation();
        const rotation = body.rotation();
        const inverse = new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w).invert();
        const mesh = this._wheelMesh(wheel);
        if (mesh) {
            const worldPosition = new THREE.Vector3();
            mesh.updateWorldMatrix(true, false);
            mesh.getWorldPosition(worldPosition);
            return worldPosition.sub(new THREE.Vector3(bodyPosition.x, bodyPosition.y, bodyPosition.z))
                .applyQuaternion(inverse);
        }
        const size = chassis.physicsSize || { x: 2, y: 1, z: 4 };
        return new THREE.Vector3(
            (index % 2 === 0 ? -1 : 1) * Math.max(0.4, Number(size.x) * 0.42 || 0.8),
            -Math.max(0.25, Number(size.y) * 0.45 || 0.45),
            (index < 2 ? forwardSign : -forwardSign) * Math.max(0.7, Number(size.z) * 0.38 || 1.4)
        );
    }

    _resolveObject(reference) {
        if (!reference || typeof reference !== 'string') return reference;
        return this.engine?.getGameObjectByUUID?.(reference)
            || this.engine?.getGameObjectByName?.(reference)
            || null;
    }

    _wheelMesh(wheel) {
        return wheel?.mesh || (wheel?.isObject3D ? wheel : null);
    }

    _createRecord(chassis, wheels, options) {
        const controller = this.world.createVehicleController(chassis.body);
        controller.indexUpAxis = 1;
        controller.setIndexForwardAxis = 2;
        const restLength = numberOr(options.suspensionLength, 0.3, 0.01);
        const radius = numberOr(options.wheelRadius, 0.4, 0.01);
        const forwardSign = options.forwardAxis === '+Z' ? 1 : -1;
        const positions = wheels.map((wheel, index) => this._wheelPosition(chassis, wheel, index, forwardSign));
        const chassisRotation = chassis.body.rotation();
        const inverseRotation = new THREE.Quaternion(chassisRotation.x, chassisRotation.y, chassisRotation.z, chassisRotation.w).invert();
        const visualRotations = wheels.map((wheel) => {
            const mesh = this._wheelMesh(wheel);
            if (!mesh) return new THREE.Quaternion();
            const worldRotation = new THREE.Quaternion();
            mesh.getWorldQuaternion(worldRotation);
            return inverseRotation.clone().multiply(worldRotation);
        });
        const initialVisuals = wheels.map((wheel) => {
            const mesh = this._wheelMesh(wheel);
            return mesh ? { mesh, position: mesh.position.clone(), quaternion: mesh.quaternion.clone() } : null;
        });
        for (const position of positions) {
            controller.addWheel(
                { x: position.x, y: position.y + restLength, z: position.z },
                { x: 0, y: -1, z: 0 },
                { x: 1, y: 0, z: 0 },
                restLength,
                radius
            );
        }
        return {
            chassis, body: chassis.body, controller, wheels, positions, visualRotations, initialVisuals, forwardSign,
            options: {}, gear: 1, steering: 0, previousShiftUp: false, previousShiftDown: false,
            telemetryTargets: new Set(), telemetry: null, engineRPM: 850,
            previousForwardSpeed: null, lastThrottle: 0, lastStepDt: 0
        };
    }

    /** Configure a four-wheel car. Call once or every logic frame; the controller is reused. */
    drive(
        chassis,
        frontLeft = null, frontRight = null, rearLeft = null, rearRight = null,
        horizontal = 'horizontal', vertical = 'vertical', handbrake = '', automatic = true,
        shiftUp = '', shiftDown = '', forwardAxis = '-Z',
        wheelRadius = 0.4, suspensionLength = 0.3,
        suspensionStiffness = 80, suspensionDamping = 8, rollStrength = 3, grip = 10,
        maxSpeed = 30, acceleration = 8, brakeForce = 1200, handbrakeForce = 2500,
        maxSteering = 0.55, steerSpeed = 4
    ) {
        return this._configure(chassis, {
            frontLeft, frontRight, rearLeft, rearRight,
            horizontal, vertical, handbrake, automatic, shiftUp, shiftDown, forwardAxis,
            wheelRadius, suspensionLength, suspensionStiffness, suspensionDamping,
            rollStrength, grip, maxSpeed, acceleration, brakeForce, handbrakeForce,
            maxSteering, steerSpeed
        });
    }

    /** Used by the visual node to keep its output values current after each physics step. */
    bindTelemetry(chassis, target) {
        chassis = this._resolveObject(chassis);
        const record = this.cars.get(chassis);
        if (!record || !target || typeof target !== 'object') return false;
        record.telemetryTargets.add(target);
        if (!record.telemetry) this._updateTelemetry(record, 0);
        else Object.assign(target, record.telemetry);
        return true;
    }

    _configure(chassis, options) {
        const world = this._syncWorld();
        chassis = this._resolveObject(chassis);
        if (!world || !chassis?.mesh || typeof world.createVehicleController !== 'function') return false;
        const wheels = WHEEL_NAMES.map((name) => this._resolveObject(options[name]) || null);
        let record = this.cars.get(chassis);
        if (!chassis.body || chassis.physicsType !== 'DYNAMIC') {
            if (record) {
                this._removeRecord(chassis, record);
                record = null;
            }
            chassis.physicsType = 'DYNAMIC';
            chassis.initPhysicsBody?.(this.engine);
        }
        if (!chassis.body) return false;
        const forwardSign = options.forwardAxis === '+Z' ? 1 : -1;
        if (record && (record.body !== chassis.body || record.forwardSign !== forwardSign
            || wheels.some((wheel, index) => wheel !== record.wheels[index]))) {
            this._removeRecord(chassis, record);
            record = null;
        }
        if (!record) {
            record = this._createRecord(chassis, wheels, options);
            this.cars.set(chassis, record);
        }
        record.options = { ...options };
        const controller = record.controller;
        for (let index = 0; index < 4; index++) {
            controller.setWheelRadius(index, numberOr(options.wheelRadius, 0.4, 0.01));
            controller.setWheelSuspensionRestLength(index, numberOr(options.suspensionLength, 0.3, 0.01));
            const position = record.positions[index];
            controller.setWheelChassisConnectionPointCs(index, {
                x: position.x,
                y: position.y + numberOr(options.suspensionLength, 0.3, 0.01),
                z: position.z
            });
            controller.setWheelSuspensionStiffness(index, numberOr(options.suspensionStiffness, 80, 0));
            controller.setWheelSuspensionCompression(index, numberOr(options.suspensionDamping, 8, 0));
            controller.setWheelSuspensionRelaxation(index, numberOr(options.suspensionDamping, 8, 0));
            controller.setWheelFrictionSlip(index, numberOr(options.grip, 10, 0));
            // Keep the non-steering rear axle from sliding sideways around the chassis center.
            controller.setWheelSideFrictionStiffness(index, index >= 2 ? 3 : 1);
        }
        return true;
    }

    _updateTelemetry(record, dt) {
        const velocity = record.body.linvel();
        const rotation = record.body.rotation();
        const bodyRotation = new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
        const forward = new THREE.Vector3(0, 0, record.forwardSign).applyQuaternion(bodyRotation);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(bodyRotation);
        const planarLength = Math.hypot(forward.x, forward.z) || 1;
        const forwardX = forward.x / planarLength;
        const forwardZ = forward.z / planarLength;
        const forwardSpeed = velocity.x * forwardX + velocity.z * forwardZ;
        const rightLength = Math.hypot(right.x, right.z) || 1;
        const sideSpeed = (velocity.x * right.x + velocity.z * right.z) / rightLength;
        const speed = Math.hypot(velocity.x, velocity.z);
        const slipAngle = speed > 0.25 ? Math.atan2(sideSpeed, Math.abs(forwardSpeed)) * 180 / Math.PI : 0;
        const acceleration = dt > 0 && record.previousForwardSpeed !== null
            ? (forwardSpeed - record.previousForwardSpeed) / dt : 0;
        record.previousForwardSpeed = forwardSpeed;

        const maxSpeed = numberOr(record.options.maxSpeed, 30, 0.1);
        const gear = forwardSpeed < -0.5 || (Math.abs(forwardSpeed) < 0.5 && record.lastThrottle < -0.1)
            ? -1 : record.gear;
        const gearSpeed = maxSpeed * (gear < 0 ? 1 : record.gear) / FORWARD_GEARS.length;
        const wheelRPM = 4500 * Math.abs(forwardSpeed) / gearSpeed;
        const coasting = record.options.automatic !== false && Math.abs(record.lastThrottle) < 0.05;
        const coupling = coastCoupling(Math.abs(forwardSpeed), maxSpeed);
        const coastRPM = 850 + Math.max(0, wheelRPM - 850) * coupling;
        const targetRPM = coasting ? coastRPM
            : clamp(Math.max(850 + Math.abs(record.lastThrottle) * 1600, wheelRPM), 850, 6500);
        const coastDecayRate = 4 - 2.4 * clamp(Math.abs(forwardSpeed) / maxSpeed, 0, 1);
        const responseRate = coasting
            ? (targetRPM > record.engineRPM ? 7 : coastDecayRate)
            : (targetRPM > record.engineRPM ? 5 : 9);
        record.engineRPM += (targetRPM - record.engineRPM) * (1 - Math.exp(-Math.max(0, dt) * responseRate));

        let wheelContacts = 0;
        if (record.controller.wheelIsInContact) {
            for (let index = 0; index < 4; index++) {
                if (record.controller.wheelIsInContact(index)) wheelContacts++;
            }
        }
        record.telemetry = {
            speed, speedKmh: speed * 3.6, actualAcceleration: acceleration,
            throttle: record.lastThrottle, engineRPM: record.engineRPM,
            gear, slipAngle, grounded: wheelContacts > 0, wheelContacts
        };
        for (const target of record.telemetryTargets) Object.assign(target, record.telemetry);
    }

    beforePhysics(dt) {
        const world = this._syncWorld();
        if (!world) return;
        const input = this.engine?.input;
        for (const [chassis, record] of this.cars) {
            if (chassis.body !== record.body) {
                this._removeRecord(chassis, record);
                continue;
            }
            if (chassis.enabled === false) continue;
            const { controller, options } = record;
            const horizontal = readAxis(input, options.horizontal, 'horizontal');
            const vertical = readAxis(input, options.vertical, 'vertical');
            record.lastThrottle = vertical;
            record.lastStepDt = dt;
            const handbrake = readButton(input, options.handbrake, ' ');
            const shiftUp = readButton(input, options.shiftUp, 'e');
            const shiftDown = readButton(input, options.shiftDown, 'q');
            const automatic = options.automatic !== false;
            const maxSpeed = numberOr(options.maxSpeed, 30, 0.1);
            const acceleration = numberOr(options.acceleration, 8, 0);
            const brakeForce = numberOr(options.brakeForce, 1200, 0);
            const handbrakeForce = numberOr(options.handbrakeForce, 2500, 0);
            const maxSteering = numberOr(options.maxSteering, 0.55, 0);
            const steerSpeed = numberOr(options.steerSpeed, 4, 0);
            const forwardSign = options.forwardAxis === '+Z' ? 1 : -1;
            const rotation = record.body.rotation();
            const forward = new THREE.Vector3(0, 0, forwardSign)
                .applyQuaternion(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w));
            const velocity = record.body.linvel();
            const forwardSpeed = velocity.x * forward.x + velocity.y * forward.y + velocity.z * forward.z;

            if (automatic) {
                const gearSpan = maxSpeed / FORWARD_GEARS.length;
                const roadSpeed = Math.abs(forwardSpeed);
                while (record.gear < FORWARD_GEARS.length && roadSpeed >= gearSpan * record.gear) record.gear++;
                // Downshift below the upshift point to avoid hunting around a boundary.
                while (record.gear > 1 && roadSpeed < gearSpan * (record.gear - 1) * 0.85) record.gear--;
            } else {
                if (shiftUp && !record.previousShiftUp) record.gear = Math.min(FORWARD_GEARS.length, record.gear + 1);
                if (shiftDown && !record.previousShiftDown) record.gear = Math.max(1, record.gear - 1);
            }
            record.previousShiftUp = shiftUp;
            record.previousShiftDown = shiftDown;

            const speedLimit = maxSpeed * (automatic ? 1 : record.gear / FORWARD_GEARS.length);
            const oppositeMotion = vertical && forwardSpeed && Math.sign(vertical) !== Math.sign(forwardSpeed) && Math.abs(forwardSpeed) > 0.6;
            const overspeed = Math.abs(forwardSpeed) >= speedLimit && Math.sign(vertical) === Math.sign(forwardSpeed);
            const mass = Math.max(1, Number(record.body.mass?.()) || 1);
            const coasting = automatic && Math.abs(vertical) < 0.05 && Math.abs(forwardSpeed) > 0.2;
            const coastForce = coasting
                ? -Math.sign(forwardSpeed) * -forwardSign * mass
                    * coastCoupling(Math.abs(forwardSpeed), maxSpeed) * 0.5
                : 0;
            const engineForce = (oppositeMotion || overspeed || handbrake) ? 0
                : vertical * -forwardSign * acceleration * mass * FORWARD_GEARS[record.gear - 1] * 0.5
                    + coastForce;
            const regularBrake = oppositeMotion ? brakeForce : 0;
            const steeringTarget = horizontal * forwardSign * maxSteering * clamp(1 - Math.abs(forwardSpeed) / (maxSpeed * 1.5), 0.35, 1);
            record.steering += clamp(steeringTarget - record.steering, -steerSpeed * dt, steerSpeed * dt);

            for (let index = 0; index < 4; index++) {
                controller.setWheelSteering(index, index < 2 ? record.steering : 0);
                controller.setWheelEngineForce(index, index >= 2 ? engineForce : 0);
                controller.setWheelBrake(index, regularBrake + (handbrake && index >= 2 ? handbrakeForce : 0));
            }
            const flags = globalThis.RAPIER?.QueryFilterFlags?.EXCLUDE_DYNAMIC || 0;
            controller.updateVehicle(dt, flags);
            const rollStrength = numberOr(options.rollStrength, 3, 0);
            const supportedOnBothSides = controller.wheelIsInContact
                && (controller.wheelIsInContact(0) || controller.wheelIsInContact(2))
                && (controller.wheelIsInContact(1) || controller.wheelIsInContact(3));
            if (rollStrength > 0 && record.body.applyTorqueImpulse && supportedOnBothSides) {
                const angularVelocity = record.body.angvel();
                const bodyRotation = new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
                const up = new THREE.Vector3(0, 1, 0).applyQuaternion(bodyRotation);
                const rollAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(bodyRotation);
                const yawRate = angularVelocity.x * up.x + angularVelocity.y * up.y + angularVelocity.z * up.z;
                const lateralAcceleration = clamp(forwardSpeed * yawRate * forwardSign, -15, 15);
                const rollLeverArm = Math.max(numberOr(options.wheelRadius, 0.4, 0.01),
                    Math.abs((record.positions[0].y + record.positions[1].y + record.positions[2].y + record.positions[3].y) * 0.25));
                // Tire side forces alone produce little chassis roll in Rapier's raycast vehicle.
                // Apply a lateral load-transfer moment; the four springs provide its restoring force.
                const rollImpulse = lateralAcceleration * mass * rollLeverArm * rollStrength * dt;
                record.body.applyTorqueImpulse({
                    x: rollAxis.x * rollImpulse,
                    y: rollAxis.y * rollImpulse,
                    z: rollAxis.z * rollImpulse
                }, true);
            }
        }
    }

    afterPhysics() {
        for (const record of this.cars.values()) {
            const body = record.chassis.body;
            if (body !== record.body) continue;
            this._updateTelemetry(record, record.lastStepDt);
            const translation = body.translation();
            const rotation = body.rotation();
            const bodyPosition = new THREE.Vector3(translation.x, translation.y, translation.z);
            const bodyRotation = new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
            record.wheels.forEach((wheel, index) => {
                const mesh = this._wheelMesh(wheel);
                if (!mesh) return;
                const point = record.positions[index].clone();
                point.y += numberOr(record.options.suspensionLength, 0.3, 0.01)
                    - record.controller.wheelSuspensionLength(index);
                const worldPosition = point.applyQuaternion(bodyRotation).add(bodyPosition);
                mesh.parent?.updateWorldMatrix(true, false);
                mesh.position.copy(mesh.parent ? mesh.parent.worldToLocal(worldPosition) : worldPosition);
                const visualRotation = bodyRotation.clone()
                    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), record.controller.wheelSteering(index)))
                    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), record.controller.wheelRotation(index)))
                    .multiply(record.visualRotations[index]);
                if (mesh.parent) {
                    const parentRotation = new THREE.Quaternion();
                    mesh.parent.getWorldQuaternion(parentRotation);
                    visualRotation.premultiply(parentRotation.invert());
                }
                mesh.quaternion.copy(visualRotation);
            });
        }
    }
}
