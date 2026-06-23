import * as THREE from 'three';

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
        const api = this.engine && this.engine.EDGE;
        if (!target || !api || typeof api.isGrounded !== 'function') return false;

        const parsedDistance = Number(distance);
        const safeDistance = Number.isFinite(parsedDistance) ? parsedDistance : 0.1;
        return !!api.isGrounded(target, safeDistance);
    }

    jump(targetReference, jumpForce = 5, maxJumps = 1) {
        const target = this._resolveTarget(targetReference);
        const api = this.engine && this.engine.EDGE;
        if (!target || !api || typeof api.jump !== 'function') return false;

        const force = Number(jumpForce);
        const jumps = Number(maxJumps);
        api.jump(target, Number.isFinite(force) ? force : 5, Number.isFinite(jumps) ? jumps : 1);
        return true;
    }

    controller(targetReference, options = {}) {
        const ctrlGo = this._resolveTarget(targetReference);
        if (!ctrlGo || !ctrlGo.mesh || !ctrlGo.body) return false;

        const opts = options && typeof options === 'object' ? options : {};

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
            camFwd.negate();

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

    thirdPersonCamera(cameraReference, playerReference, options = {}) {
        const rawCamGo = this._resolveTarget(cameraReference) || cameraReference;
        const camGo = this.engine && typeof this.engine.resolveCameraGameObject === 'function'
            ? (this.engine.resolveCameraGameObject(rawCamGo) || rawCamGo)
            : rawCamGo;
        const playerGo = this._resolveTarget(playerReference);
        if (!camGo || !playerGo || !camGo.mesh || !playerGo.mesh) return false;

        if (this.engine && typeof this.engine.setActiveCamera === 'function') {
            const cameraObject = camGo.cameraComponent || (camGo.mesh && camGo.mesh.isCamera ? camGo.mesh : null);
            const controlId = String(options && (options.controlId || options.controllerId) || 'script:thirdPersonCamera');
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

        const opts = options && typeof options === 'object' ? options : {};
        const yOffsetRaw = Number(opts.yOffset);
        const yOffset = Number.isFinite(yOffsetRaw) ? yOffsetRaw : 1.0;

        const camOffset = opts.camOffset && typeof opts.camOffset === 'object' ? opts.camOffset : { x: 0, y: 0 };
        const camOffsetH = Number(camOffset.x) || 0;
        const camOffsetV = Number(camOffset.y) || 0;

        const rawPos = playerGo.mesh.position;
        const pPos = new THREE.Vector3(rawPos.x, rawPos.y + yOffset, rawPos.z);

        if (!camGo._camState) {
            const cPos = camGo.mesh.position;
            const dx = cPos.x - pPos.x;
            const dy = cPos.y - pPos.y;
            const dz = cPos.z - pPos.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 5.0;
            const pitch = Math.asin(Math.max(-1, Math.min(1, dy / dist)));
            const yaw = Math.atan2(dx, dz);
            camGo._camState = { yaw, pitch, distance: dist };
        }

        let ax = this._readAxisValue(opts.axisX, 'Mouse X');
        let ay = this._readAxisValue(opts.axisY, 'Mouse Y');

        const minD = Number.isFinite(Number(opts.minDist)) ? Number(opts.minDist) : 2.0;
        const maxD = Number.isFinite(Number(opts.maxDist)) ? Number(opts.maxDist) : 10.0;
        const baseD = Number.isFinite(Number(opts.baseDist)) ? Number(opts.baseDist) : 5.0;
        const sx = Number.isFinite(Number(opts.sensX)) ? Number(opts.sensX) : 1.0;
        const sy = Number.isFinite(Number(opts.sensY)) ? Number(opts.sensY) : 1.0;
        const invX = !!opts.invX;
        const invY = !!opts.invY;
        const colTag = String(opts.colTag || '').trim();

        if (invX) ax = -ax;
        if (invY) ay = -ay;

        const dt = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0.016 : 0.016;

        camGo._camState.yaw -= ax * (sx * 50.0) * dt;
        camGo._camState.pitch += ay * (sy * 50.0) * dt;

        const maxPitch = (Math.PI / 2) - 0.02;
        camGo._camState.pitch = Math.max(-maxPitch, Math.min(maxPitch, camGo._camState.pitch));
        camGo._camState.distance = Math.max(minD, Math.min(maxD, baseD));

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

        const targetPos = new THREE.Vector3(pPos.x + offset.x, pPos.y + offset.y, pPos.z + offset.z);

        if (colTag) {
            const baseDir = new THREE.Vector3().subVectors(targetPos, pPos);
            const baseDistance = baseDir.length();

            if (baseDistance > 1e-6) {
                baseDir.divideScalar(baseDistance);

                const collidableMeshes = [];
                const allObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
                    ? this.engine.getAllGameObjects()
                    : (Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : []);
                for (let i = 0; i < allObjects.length; i++) {
                    const go = allObjects[i];
                    if (!go || go === camGo || go === playerGo || !go.mesh || !Array.isArray(go.tags)) continue;
                    if (go.tags.some((tag) => String(tag || '').trim() === colTag)) {
                        collidableMeshes.push(go.mesh);
                    }
                }

                if (collidableMeshes.length > 0) {
                    const raycaster = new THREE.Raycaster();
                    const camObj = camGo.mesh;
                    const camNear = (camObj && Number.isFinite(camObj.near)) ? Math.max(0.01, camObj.near) : 0.1;
                    const camFovDeg = (camObj && Number.isFinite(camObj.fov)) ? Math.max(1, camObj.fov) : 60;
                    const camAspect = (camObj && Number.isFinite(camObj.aspect) && camObj.aspect > 0) ? camObj.aspect : (16 / 9);
                    const halfFovRad = (camFovDeg * Math.PI / 180) * 0.5;
                    const nearHalfHeight = Math.tan(halfFovRad) * camNear;
                    const nearHalfWidth = nearHalfHeight * camAspect;
                    const nearClipRadius = Math.sqrt((nearHalfWidth * nearHalfWidth) + (nearHalfHeight * nearHalfHeight));
                    const castRadius = Math.max(0.2, nearClipRadius + 0.05);
                    const safetyPadding = Math.max(0.12, castRadius + camNear);

                    const worldUp = new THREE.Vector3(0, 1, 0);
                    const castRight = new THREE.Vector3().crossVectors(baseDir, worldUp);
                    if (castRight.lengthSq() < 1e-6) castRight.set(1, 0, 0);
                    else castRight.normalize();
                    const castUp = new THREE.Vector3().crossVectors(castRight, baseDir).normalize();

                    const sampleOffsets = [
                        [0, 0],
                        [1, 0], [-1, 0], [0, 1], [0, -1],
                        [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
                    ];

                    let allowedDistance = baseDistance;
                    const sampleOffset = new THREE.Vector3();
                    const sampleOrigin = new THREE.Vector3();

                    for (let s = 0; s < sampleOffsets.length; s++) {
                        const sample = sampleOffsets[s];
                        sampleOffset.copy(castRight).multiplyScalar(sample[0] * castRadius)
                            .addScaledVector(castUp, sample[1] * castRadius);
                        sampleOrigin.copy(pPos).add(sampleOffset);

                        raycaster.set(sampleOrigin, baseDir);
                        raycaster.far = baseDistance;
                        const intersects = raycaster.intersectObjects(collidableMeshes, true);
                        if (intersects.length > 0) {
                            const hitDistance = Math.max(0, intersects[0].distance - safetyPadding);
                            if (hitDistance < allowedDistance) allowedDistance = hitDistance;
                        }
                    }

                    if (allowedDistance < baseDistance) {
                        targetPos.copy(pPos).addScaledVector(baseDir, allowedDistance);
                    }
                }
            }
        }

        camGo.mesh.position.copy(targetPos);
        if (camGo.body && typeof camGo.syncPhysicsToMesh === 'function') {
            camGo.syncPhysicsToMesh();
        }

        const lookTarget = pPos.clone();
        if (camOffsetH !== 0 || camOffsetV !== 0) {
            const forwardVec = new THREE.Vector3().subVectors(pPos, targetPos).normalize();
            const worldUp = new THREE.Vector3(0, 1, 0);
            const rightVec = new THREE.Vector3().crossVectors(forwardVec, worldUp);
            if (rightVec.lengthSq() < 1e-6) rightVec.set(1, 0, 0);
            rightVec.normalize();
            const upVec = new THREE.Vector3().crossVectors(rightVec, forwardVec).normalize();
            lookTarget.addScaledVector(rightVec, camOffsetH);
            lookTarget.addScaledVector(upVec, camOffsetV);
        }

        camGo.mesh.lookAt(lookTarget.x, lookTarget.y, lookTarget.z);
        return true;
    }

    thirdPerson(cameraReference, playerReference, options = {}) {
        return this.thirdPersonCamera(cameraReference, playerReference, options);
    }
}

