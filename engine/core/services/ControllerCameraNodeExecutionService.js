export class ControllerCameraNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _handleCharacterController(node, runtime) {
        const THREERef = runtime.three;
        if (!THREERef) return { handled: true, stop: true };

        const targetStr = runtime.resolveData(node, 'target');
        const ctrlGo = runtime.resolveTargetFromInput(node, 'target', targetStr, true);

        if (ctrlGo && ctrlGo.mesh && ctrlGo.body) {
            if (!ctrlGo._ctrlState) {
                ctrlGo._ctrlState = { grounded: false, lastYPos: ctrlGo.mesh.position.y };
            }

            let hAxData = runtime.resolveData(node, 'horizontal');
            let vAxData = runtime.resolveData(node, 'vertical');
            let hAx = typeof hAxData === 'string' ? (this.engine.input ? this.engine.input.axis(hAxData) : 0) : hAxData;
            let vAx = typeof vAxData === 'string' ? (this.engine.input ? this.engine.input.axis(vAxData) : 0) : vAxData;
            hAx = parseFloat(hAx) || 0;
            vAx = parseFloat(vAx) || 0;

            const speed = parseFloat(runtime.resolveData(node, 'moveSpeed')) || 5.0;
            const fwdAxis = runtime.resolveData(node, 'forwardAxis') || '+Z';

            const moveVector = new THREERef.Vector3();

            const relObjStr = runtime.resolveData(node, 'relativeBy');
            const relTo = runtime.resolveTargetFromInput(node, 'relativeBy', relObjStr, false);
            const relObject3D = runtime && typeof runtime.getTargetObject3D === 'function'
                ? runtime.getTargetObject3D(relTo)
                : (relTo && relTo.mesh ? relTo.mesh : (relTo && relTo.isObject3D ? relTo : null));

            if (relObject3D && (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001)) {
                const camFwd = new THREERef.Vector3();
                relObject3D.getWorldDirection(camFwd);
                camFwd.negate();

                const fwd2d = camFwd.clone();
                fwd2d.y = 0;

                if (fwd2d.lengthSq() < 0.001) {
                    const camUp = new THREERef.Vector3(0, 1, 0).applyQuaternion(relObject3D.quaternion);
                    fwd2d.copy(camUp);
                    fwd2d.y = 0;
                }
                fwd2d.normalize();

                const right2d = new THREERef.Vector3().crossVectors(fwd2d, new THREERef.Vector3(0, 1, 0)).normalize();

                moveVector.addScaledVector(fwd2d, vAx);
                moveVector.addScaledVector(right2d, hAx);
            } else if (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001) {
                moveVector.set(hAx, 0, -vAx);
            }

            if (moveVector.lengthSq() > 1.0) moveVector.normalize();

            if (moveVector.lengthSq() > 0.001) {
                ctrlGo._rotationLockYRequested = true;
            }
            if (!ctrlGo._kccDesiredVelocity) ctrlGo._kccDesiredVelocity = new THREERef.Vector3();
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

                ctrlGo.mesh.rotation.order = "YXZ";
                ctrlGo.mesh.rotation.x = 0;
                ctrlGo.mesh.rotation.z = 0;

                const turnSpeed = parseFloat(runtime.resolveData(node, 'turnSpeed')) || 10.0;
                const delta = this.engine.time ? this.engine.time.deltaTime : 0.016;

                let currentYVal = ctrlGo.mesh.rotation.y;
                let diff = targetAngle - currentYVal;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;

                ctrlGo.mesh.rotation.y += diff * Math.min(1.0, turnSpeed * delta);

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
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleThirdPersonCamera(node, runtime) {
        const THREERef = runtime.three;
        if (!THREERef) return { handled: true, stop: true };

        const camTargetStr = runtime.resolveData(node, 'target');
        const playerTargetStr = runtime.resolveData(node, 'player');
        const rawCamGo = runtime.resolveTargetFromInput(node, 'target', camTargetStr, true);
        const camGo = this.engine && typeof this.engine.resolveCameraGameObject === 'function'
            ? (this.engine.resolveCameraGameObject(rawCamGo || camTargetStr) || rawCamGo)
            : rawCamGo;
        const playerGo = runtime.resolveTargetFromInput(node, 'player', playerTargetStr, true);

        if (camGo && playerGo && camGo.mesh && playerGo.mesh) {
            if (this.engine && typeof this.engine.setActiveCamera === 'function') {
                const cameraObject = camGo.cameraComponent || (camGo.mesh && camGo.mesh.isCamera ? camGo.mesh : null);
                const controlId = `logic-node:${node && node.id ? node.id : '3rd-person-camera'}`;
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

            const yOffset = parseFloat(runtime.resolveData(node, 'yOffset'));
            const camOffsetH = parseFloat(runtime.resolveData(node, 'camOffset', 'x')) || 0;
            const camOffsetV = parseFloat(runtime.resolveData(node, 'camOffset', 'y')) || 0;
            const rawPos = playerGo.mesh.position;
            const pPos = new THREERef.Vector3(rawPos.x, rawPos.y + (isNaN(yOffset) ? 1.0 : yOffset), rawPos.z);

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

            let axData = runtime.resolveData(node, 'axisX');
            let ayData = runtime.resolveData(node, 'axisY');

            let ax = typeof axData === 'string' ? (this.engine.input ? this.engine.input.axis(axData) : 0) : axData;
            let ay = typeof ayData === 'string' ? (this.engine.input ? this.engine.input.axis(ayData) : 0) : ayData;
            ax = parseFloat(ax) || 0;
            ay = parseFloat(ay) || 0;

            const minD = parseFloat(runtime.resolveData(node, 'minDist'));
            const maxD = parseFloat(runtime.resolveData(node, 'maxDist'));
            const baseD = parseFloat(runtime.resolveData(node, 'baseDist'));
            const sx = parseFloat(runtime.resolveData(node, 'sensX'));
            const sy = parseFloat(runtime.resolveData(node, 'sensY'));
            const invX = runtime.resolveData(node, 'invX');
            const invY = runtime.resolveData(node, 'invY');
            const colTag = runtime.resolveData(node, 'colTag');

            if (invX) ax = -ax;
            if (invY) ay = -ay;

            const dt = this.engine.time ? this.engine.time.deltaTime : 0.016;

            camGo._camState.yaw -= ax * (sx * 50.0) * dt;
            camGo._camState.pitch += ay * (sy * 50.0) * dt;

            const maxPitch = (Math.PI / 2) - 0.02;
            camGo._camState.pitch = Math.max(-maxPitch, Math.min(maxPitch, camGo._camState.pitch));
            camGo._camState.distance = Math.max(minD, Math.min(maxD, isNaN(baseD) ? 5.0 : baseD));

            const cy = Math.cos(camGo._camState.yaw);
            const sy_ = Math.sin(camGo._camState.yaw);
            const cp = Math.cos(camGo._camState.pitch);
            const sp = Math.sin(camGo._camState.pitch);

            const d = camGo._camState.distance;
            const offset = {
                x: d * cp * sy_,
                y: d * sp,
                z: d * cp * cy
            };

            const targetPos = new THREERef.Vector3(pPos.x + offset.x, pPos.y + offset.y, pPos.z + offset.z);

            const collisionTag = String(colTag || '').trim();
            if (collisionTag) {
                const baseDir = new THREERef.Vector3().subVectors(targetPos, pPos);
                const baseDistance = baseDir.length();

                if (baseDistance > 1e-6) {
                    baseDir.divideScalar(baseDistance);

                    const collidableMeshes = [];
                    const allObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
                        ? this.engine.getAllGameObjects()
                        : (Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : []);
                    for (let i = 0; i < allObjects.length; i++) {
                        const go = allObjects[i];
                        if (go !== camGo && go !== playerGo && go && go.mesh && Array.isArray(go.tags) && go.tags.some((t) => String(t || '').trim() === collisionTag)) {
                            collidableMeshes.push(go.mesh);
                        }
                    }

                    if (collidableMeshes.length > 0) {
                        const raycaster = new THREERef.Raycaster();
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

                        const worldUp = new THREERef.Vector3(0, 1, 0);
                        const castRight = new THREERef.Vector3().crossVectors(baseDir, worldUp);
                        if (castRight.lengthSq() < 1e-6) castRight.set(1, 0, 0);
                        else castRight.normalize();
                        const castUp = new THREERef.Vector3().crossVectors(castRight, baseDir).normalize();

                        const sampleOffsets = [
                            [0, 0],
                            [1, 0], [-1, 0], [0, 1], [0, -1],
                            [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
                        ];

                        let allowedDistance = baseDistance;
                        const sampleOffset = new THREERef.Vector3();
                        const sampleOrigin = new THREERef.Vector3();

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
            if (camGo.body && this.engine.logic) {
                this.engine.logic._objects.move(camGo, targetPos.x, targetPos.y, targetPos.z, true);
            }

            const lookTarget = pPos.clone();
            if (camOffsetH !== 0 || camOffsetV !== 0) {
                const forwardVec = new THREERef.Vector3().subVectors(pPos, targetPos).normalize();
                const worldUp = new THREERef.Vector3(0, 1, 0);
                const rightVec = new THREERef.Vector3().crossVectors(forwardVec, worldUp);
                if (rightVec.lengthSq() < 1e-6) rightVec.set(1, 0, 0);
                rightVec.normalize();
                const upVec = new THREERef.Vector3().crossVectors(rightVec, forwardVec).normalize();
                lookTarget.addScaledVector(rightVec, camOffsetH);
                lookTarget.addScaledVector(upVec, camOffsetV);
            }

            camGo.mesh.lookAt(lookTarget.x, lookTarget.y, lookTarget.z);
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-character-controller') return this._handleCharacterController(node, runtime);
        if (node.type === 'EDGE-3rd-person-camera') return this._handleThirdPersonCamera(node, runtime);
        return { handled: false, stop: false };
    }
}
