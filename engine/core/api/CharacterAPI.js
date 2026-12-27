import * as THREE from 'three';
import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';
import { getCameraCollisionService } from "../services/CameraCollisionService.js?v=3";
import { setCharacterRootMotionBone } from '../character/CharacterRootMotion.js?v=10';

const DEGREES_TO_RADIANS = Math.PI / 180;

function readOrbitLimits(limits, minDefault, maxDefault) {
    const minValue = Number.parseFloat(limits?.x);
    const maxValue = Number.parseFloat(limits?.y);
    const min = Number.isFinite(minValue) ? Math.max(-180, Math.min(180, minValue)) : minDefault;
    const max = Number.isFinite(maxValue) ? Math.max(-180, Math.min(180, maxValue)) : maxDefault;
    return [Math.min(min, max), Math.max(min, max)];
}

export class CharacterAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _resolveTarget(reference) {
        if (!reference) return null;
        if (typeof reference !== 'string') return reference;

        const engine = this.engine;
        if (!engine) return null;

        const trimmed = String(reference).trim();
        if (!trimmed) return null;

        if (trimmed === '@camera') {
            if (typeof engine._resolveActiveCameraReference === 'function') {
                const activeRef = engine._resolveActiveCameraReference(engine.camera);
                if (activeRef && activeRef.gameObject) return activeRef.gameObject;
            }
            if (!engine._apiCameraProxy) engine._apiCameraProxy = { name: '@camera', mesh: engine.camera };
            engine._apiCameraProxy.mesh = engine.camera;
            return engine._apiCameraProxy;
        }

        if (typeof engine.getGameObjectByUUID === 'function') {
            const byUuid = engine.getGameObjectByUUID(trimmed);
            if (byUuid) return byUuid;
        }
        if (typeof engine.getGameObjectByName === 'function') {
            const byName = engine.getGameObjectByName(trimmed);
            if (byName) return byName;
        }
        return null;
    }

    _readAxisValue(axisInput, fallbackAxisName = '') {
        let input = axisInput;
        if (input === undefined || input === null || input === '') {
            input = fallbackAxisName;
        }

        if (typeof input === 'string') {
            const engineInput = this.engine && this.engine.input;
            return engineInput && typeof engineInput.axis === 'function'
                ? Number(engineInput.axis(input)) || 0
                : 0;
        }

        return Number(input) || 0;
    }

    isGround(targetReference, distance = 0.1) {
        const target = this._resolveTarget(targetReference);
        const api = this.engine && this.engine.logic ? this.engine.logic._objects : null;
        if (!target || !api) return false;

        const parsedDistance = Number(distance);
        const safeDistance = Number.isFinite(parsedDistance) ? parsedDistance : 0.1;
        return !!api.isGrounded(target, safeDistance);
    }

    jump(targetReference, jumpForce = 5, maxJumps = 1) {
        const target = this._resolveTarget(targetReference);
        const api = this.engine && this.engine.logic ? this.engine.logic._objects : null;
        if (!target || !api) return false;

        const force = Number(jumpForce);
        const jumps = Number(maxJumps);
        api.jump(target, Number.isFinite(force) ? force : 5, Number.isFinite(jumps) ? jumps : 1);
        return true;
    }

    controller(targetReference, options = {}) {
        const ctrlGo = this._resolveTarget(targetReference);
        if (!ctrlGo || !ctrlGo.mesh || !ctrlGo.body) return false;

        const opts = options && typeof options === 'object' ? options : {};
        if (opts.rootMotionBone || ctrlGo._rootMotionBoneName) {
            this.setRootMotionBone(ctrlGo, opts.rootMotionBone);
        }

        if (!ctrlGo._ctrlState) {
            ctrlGo._ctrlState = { grounded: false, lastYPos: ctrlGo.mesh.position.y };
        }

        const hAx = this._readAxisValue(opts.horizontal, 'Horizontal');
        const vAx = this._readAxisValue(opts.vertical, 'Vertical');
        const speedRaw = Number(opts.moveSpeed);
        const speed = Number.isFinite(speedRaw) ? speedRaw : 5.0;
        const fwdAxis = String(opts.forwardAxis || '+Z');
        const relTo = this._resolveTarget(opts.relativeBy || null);

        const moveVector = new THREE.Vector3();

        if (relTo && relTo.mesh && (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001)) {
            const camFwd = new THREE.Vector3();
            relTo.mesh.getWorldDirection(camFwd);

            const fwd2d = camFwd.clone();
            fwd2d.y = 0;

            if (fwd2d.lengthSq() < 0.001) {
                const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(relTo.mesh.quaternion);
                fwd2d.copy(camUp);
                fwd2d.y = 0;
            }
            fwd2d.normalize();

            const right2d = new THREE.Vector3().crossVectors(fwd2d, new THREE.Vector3(0, 1, 0)).normalize();
            moveVector.addScaledVector(fwd2d, vAx);
            moveVector.addScaledVector(right2d, hAx);
        } else if (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001) {
            moveVector.set(hAx, 0, -vAx);
        }

        if (moveVector.lengthSq() > 1.0) moveVector.normalize();
        if (moveVector.lengthSq() > 0.001) ctrlGo._rotationLockYRequested = true;
        if (!ctrlGo._kccDesiredVelocity) ctrlGo._kccDesiredVelocity = new THREE.Vector3();
        ctrlGo._kccDesiredVelocity.set(moveVector.x * speed, 0, moveVector.z * speed);

        if (moveVector.lengthSq() > 0.001) {
            let rotationOffset = 0;
            if (fwdAxis === '+Z') rotationOffset = 0;
            else if (fwdAxis === '-Z') rotationOffset = Math.PI;
            else if (fwdAxis === '+X') rotationOffset = -Math.PI / 2;
            else if (fwdAxis === '-X') rotationOffset = Math.PI / 2;
            else if (fwdAxis === '+Y') rotationOffset = 0;
            else if (fwdAxis === '-Y') rotationOffset = Math.PI;

            const targetAngle = Math.atan2(moveVector.x, moveVector.z) - rotationOffset;

            ctrlGo.mesh.rotation.order = 'YXZ';
            ctrlGo.mesh.rotation.x = 0;
            ctrlGo.mesh.rotation.z = 0;

            const turnSpeedRaw = Number(opts.turnSpeed);
            const turnSpeed = Number.isFinite(turnSpeedRaw) ? turnSpeedRaw : 10.0;
            const dt = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0.016 : 0.016;

            let currentYValue = ctrlGo.mesh.rotation.y;
            let diff = targetAngle - currentYValue;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;

            ctrlGo.mesh.rotation.y += diff * Math.min(1.0, turnSpeed * dt);

            if (ctrlGo.body) {
                const q = ctrlGo.mesh.quaternion;
                if (typeof ctrlGo.body.setNextKinematicRotation === 'function') {
                    ctrlGo.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
                } else {
                    ctrlGo.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
                }
            }
        }

        ctrlGo._ctrlState.grounded = !!ctrlGo._kccGrounded;
        ctrlGo._ctrlState.lastYPos = ctrlGo.mesh.position.y;

        return true;
    }

    characterController(targetReference, options = {}) {
        return this.controller(targetReference, options);
    }

    setRootMotionBone(targetReference, name = '') {
        const target = this._resolveTarget(targetReference);
        if (!target) return false;
        setCharacterRootMotionBone(target, name);
        return true;
    }

    _resetPlayerCameraStates() {
        const objects = this.engine && typeof this.engine.getAllGameObjects === 'function'
            ? this.engine.getAllGameObjects({ includeRemoved: true })
            : (Array.isArray(this.engine?.gameObjects) ? this.engine.gameObjects : []);
        let resetCount = 0;
        objects.forEach((gameObject) => {
            if (!gameObject || !Object.prototype.hasOwnProperty.call(gameObject, '_camState')) return;
            delete gameObject._camState;
            resetCount += 1;
        });
        if (this.engine?._apiCameraProxy && Object.prototype.hasOwnProperty.call(this.engine._apiCameraProxy, '_camState')) {
            delete this.engine._apiCameraProxy._camState;
            resetCount += 1;
        }
        return resetCount;
    }

    playerCamera(cameraReference, playerReference, options = {}) {
        const opts = options && typeof options === 'object' ? options : {};
        const rawCamGo = this._resolveTarget(cameraReference) || cameraReference;
        const camGo = this.engine && typeof this.engine.resolveCameraGameObject === 'function'
            ? (this.engine.resolveCameraGameObject(rawCamGo) || rawCamGo)
            : rawCamGo;
        const playerGo = this._resolveTarget(playerReference);
        if (!camGo || !playerGo || !camGo.mesh || !playerGo.mesh) return false;

        if (this.engine && typeof this.engine.setActiveCamera === 'function') {
            const cameraObject = camGo.cameraComponent || (camGo.mesh && camGo.mesh.isCamera ? camGo.mesh : null);
            const controlId = String(opts.controlId || opts.controllerId || 'script:playerCamera');
            const canAutoActivate = typeof this.engine.canCameraControllerAutoActivate === 'function'
                ? this.engine.canCameraControllerAutoActivate(controlId, camGo)
                : true;
            if (cameraObject && this.engine.camera !== cameraObject && canAutoActivate) {
                this.engine.setActiveCamera(camGo, {
                    source: 'camera-controller',
                    controlId,
                    explicit: false
                });
            }
        }

        const heightRaw = Number(opts.height);
        const yOffsetRaw = Number(opts.yOffset);
        const height = Number.isFinite(heightRaw)
            ? heightRaw
            : (Number.isFinite(yOffsetRaw) ? yOffsetRaw : 1.0);

        const camOffset = opts.camOffset && typeof opts.camOffset === 'object' ? opts.camOffset : { x: 0, y: 0 };
        const camOffsetH = Number(camOffset.x) || 0;
        const camOffsetV = Number(camOffset.y) || 0;

        const rawPos = playerGo.mesh.position;
        const pPos = new THREE.Vector3(rawPos.x, rawPos.y + height, rawPos.z);
        const startAngle = opts.startAngle && typeof opts.startAngle === 'object' ? opts.startAngle : null;
        const startAngleIsSequence = Array.isArray(startAngle);
        const startAngleValues = startAngle
            ? [
                Number(startAngleIsSequence ? startAngle[0] : startAngle.x),
                Number(startAngleIsSequence ? startAngle[1] : startAngle.y),
                Number(startAngleIsSequence ? startAngle[2] : startAngle.z)
            ]
            : [];
        const hasStartAngle = startAngleValues.some((value) => Number.isFinite(value));
        const startAngleSignature = hasStartAngle
            ? startAngleValues.map((value) => Number.isFinite(value) ? value : '').join('|')
            : '';
        const startAngleChanged = !!startAngleSignature && camGo._camState?.startAngleSignature !== startAngleSignature;
        const mode = String(opts.mode || 'Dynamic').trim().toLowerCase() === 'fixed angle' ? 'Fixed Angle' : 'Dynamic';
        const lookAtPlayer = opts.lookAtPlayer !== false;

        if (!camGo._camState || startAngleChanged) {
            const initialQuaternion = camGo._camState?.initialQuaternion?.clone() || camGo.mesh.quaternion.clone();
            const cPos = camGo.mesh.position;
            const dx = cPos.x - pPos.x;
            const dy = cPos.y - pPos.y;
            const dz = cPos.z - pPos.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 5.0;
            const inferredPitch = Math.asin(Math.max(-1, Math.min(1, dy / dist)));
            const inferredYaw = Math.atan2(dx, dz);
            const startPitchDegrees = startAngleValues[0];
            const startYawDegrees = startAngleValues[1];
            const startRollDegrees = startAngleValues[2];
            const initialYaw = Number.isFinite(startYawDegrees) ? startYawDegrees * DEGREES_TO_RADIANS : inferredYaw;
            camGo._camState = {
                yaw: initialYaw,
                initialYaw,
                pitch: Number.isFinite(startPitchDegrees) ? startPitchDegrees * DEGREES_TO_RADIANS : inferredPitch,
                roll: Number.isFinite(startRollDegrees) ? startRollDegrees * DEGREES_TO_RADIANS : 0,
                distance: dist,
                startAngleSignature,
                initialQuaternion
            };
        }

        let ax = 0;
        let ay = 0;
        if (mode === 'Dynamic') {
            ax = this._readAxisValue(opts.axisX, 'mouseX');
            ay = this._readAxisValue(opts.axisY, 'mouseY');
        }

        const baseD = Number.isFinite(Number(opts.baseDist)) ? Number(opts.baseDist) : 5.0;
        const sx = Number.isFinite(Number(opts.sensX)) ? Number(opts.sensX) : 1.0;
        const sy = Number.isFinite(Number(opts.sensY)) ? Number(opts.sensY) : 1.0;
        const invX = !!opts.invX;
        const invY = !!opts.invY;
        const colTag = String(opts.colTag || '').trim();
        const collisionDistanceRaw = Number(opts.collisionDistance);
        const collisionDistance = Number.isFinite(collisionDistanceRaw) ? Math.max(0, collisionDistanceRaw) : 0.3;

        if (invX) ax = -ax;
        if (invY) ay = -ay;

        const dt = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0.016 : 0.016;

        const smoothValue = Number(opts.smooth);
        const smoothSeconds = Number.isFinite(smoothValue) ? Math.max(0, smoothValue) : 0;
        if (!camGo._camState.followPosition || camGo._camState.followTarget !== playerGo) {
            camGo._camState.followPosition = pPos.clone();
        } else if (smoothSeconds > 0) {
            const blend = 1 - Math.exp(-Math.max(0, dt) / smoothSeconds);
            camGo._camState.followPosition.addScaledVector(
                new THREE.Vector3().subVectors(pPos, camGo._camState.followPosition), blend
            );
        } else {
            camGo._camState.followPosition.copy(pPos);
        }
        camGo._camState.followTarget = playerGo;
        const followPos = camGo._camState.followPosition;

        const dynamic = mode === 'Dynamic';
        const [minYaw, maxYaw] = readOrbitLimits(dynamic ? opts.yawLimits : null, -180, 180);
        const [minPitch, maxPitch] = readOrbitLimits(dynamic ? opts.pitchLimits : null, -90, 90);
        const yaw = camGo._camState.yaw - ax * (sx * 50.0) * dt;
        const pitch = camGo._camState.pitch + ay * (sy * 50.0) * dt;
        const centerYaw = camGo._camState.initialYaw;
        const defaultPitchLimits = minPitch === -90 && maxPitch === 90;
        const pitchSafety = defaultPitchLimits ? 0.02 : 0;
        const pitchFloor = minPitch * DEGREES_TO_RADIANS + pitchSafety;
        const pitchCeiling = maxPitch * DEGREES_TO_RADIANS - pitchSafety;

        camGo._camState.yaw = maxYaw - minYaw === 360 ? yaw : Math.max(
            centerYaw + minYaw * DEGREES_TO_RADIANS,
            Math.min(centerYaw + maxYaw * DEGREES_TO_RADIANS, yaw)
        );
        camGo._camState.pitch = maxPitch - minPitch === 360 ? pitch : Math.max(pitchFloor, Math.min(pitchCeiling, pitch));
        camGo._camState.distance = Math.max(0, baseD);

        const cy = Math.cos(camGo._camState.yaw);
        const syYaw = Math.sin(camGo._camState.yaw);
        const cp = Math.cos(camGo._camState.pitch);
        const sp = Math.sin(camGo._camState.pitch);

        const d = camGo._camState.distance;
        const offset = {
            x: d * cp * syYaw,
            y: d * sp,
            z: d * cp * cy
        };

        const targetPos = new THREE.Vector3(followPos.x + offset.x, followPos.y + offset.y, followPos.z + offset.z);

        if (colTag) {
            getCameraCollisionService(this.engine, THREE).resolve({
                originPosition: followPos,
                targetPosition: targetPos,
                cameraMesh: camGo.mesh,
                collisionTag: colTag,
                collisionDistance,
                excludedObjects: [camGo, playerGo]
            });
        }

        camGo.mesh.position.copy(targetPos);
        if (camGo.body && typeof camGo.syncPhysicsToMesh === 'function') {
            camGo.syncPhysicsToMesh();
        }

        if (lookAtPlayer) {
            const lookTarget = followPos.clone();
            // Use the orbit's up direction when the camera can travel over the poles.
            const reachesPole = !defaultPitchLimits && (minPitch <= -90 || maxPitch >= 90);
            const orbitUp = reachesPole ? new THREE.Vector3(-sp * syYaw, cp, -sp * cy) : null;
            if (camOffsetH !== 0 || camOffsetV !== 0) {
                const forwardVec = new THREE.Vector3().subVectors(followPos, targetPos).normalize();
                const up = orbitUp || new THREE.Vector3(0, 1, 0);
                const rightVec = new THREE.Vector3().crossVectors(forwardVec, up);
                if (rightVec.lengthSq() < 1e-6) rightVec.set(1, 0, 0);
                rightVec.normalize();
                const upVec = new THREE.Vector3().crossVectors(rightVec, forwardVec).normalize();
                lookTarget.addScaledVector(rightVec, camOffsetH);
                lookTarget.addScaledVector(upVec, camOffsetV);
            }

            const originalUp = orbitUp && camGo.mesh.up?.clone();
            if (originalUp) camGo.mesh.up.copy(orbitUp);
            camGo.mesh.lookAt(lookTarget.x, lookTarget.y, lookTarget.z);
            if (originalUp) camGo.mesh.up.copy(originalUp);
            if (
                Number.isFinite(camGo._camState.roll)
                && Math.abs(camGo._camState.roll) > 1e-8
                && typeof camGo.mesh.rotateZ === 'function'
            ) {
                camGo.mesh.rotateZ(camGo._camState.roll);
            }
        } else {
            camGo.mesh.quaternion.copy(camGo._camState.initialQuaternion);
        }
        return true;
    }

}

if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(CharacterAPI.prototype, {
    signatures: {
        isGround: [['target', 'targetReference'], 'distance'],
        jump: [['target', 'targetReference'], 'jumpForce', 'maxJumps'],
        controller: [['target', 'targetReference'], 'options'],
        characterController: [['target', 'targetReference'], 'options'],
        playerCamera: [
            ['camera', 'cameraReference'],
            ['player', 'playerReference'],
            'options'
        ]
    }
});

