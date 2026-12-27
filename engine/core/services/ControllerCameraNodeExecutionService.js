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
            this.engine.logic?._character?.setRootMotionBone(ctrlGo, runtime.resolveData(node, 'rootMotionBone'));
            if (!ctrlGo._ctrlState) {
                ctrlGo._ctrlState = { grounded: false, lastYPos: ctrlGo.mesh.position.y };
            }

            let hAxData = runtime.resolveData(node, 'horizontal');
            let vAxData = runtime.resolveData(node, 'vertical');
            let hAx = typeof hAxData === 'string' ? (this.engine.input ? this.engine.input.axis(hAxData) : 0) : hAxData;
            let vAx = typeof vAxData === 'string' ? (this.engine.input ? this.engine.input.axis(vAxData) : 0) : vAxData;
            hAx = parseFloat(hAx) || 0;
            vAx = parseFloat(vAx) || 0;

            const speedValue = parseFloat(runtime.resolveData(node, 'moveSpeed'));
            const speed = Number.isFinite(speedValue) ? speedValue : 5.0;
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
        const cameraInput = runtime.resolveData(node, 'target');
        const playerInput = runtime.resolveData(node, 'player');
        const camera = runtime.resolveTargetFromInput(node, 'target', cameraInput, true);
        const player = runtime.resolveTargetFromInput(node, 'player', playerInput, true);
        if (camera && player && this.engine?.logic?.playerCamera) {
            this.engine.logic.playerCamera(camera, player, {
                axisX: runtime.resolveData(node, 'axisX'),
                axisY: runtime.resolveData(node, 'axisY'),
                mode: runtime.resolveData(node, 'mode'),
                lookAtPlayer: runtime.resolveData(node, 'lookAtPlayer'),
                baseDist: runtime.resolveData(node, 'baseDist'),
                smooth: runtime.resolveData(node, 'smooth'),
                sensX: runtime.resolveData(node, 'sensX'),
                sensY: runtime.resolveData(node, 'sensY'),
                yOffset: runtime.resolveData(node, 'yOffset'),
                camOffset: {
                    x: runtime.resolveData(node, 'camOffset', 'x'),
                    y: runtime.resolveData(node, 'camOffset', 'y')
                },
                pitchLimits: runtime.resolveData(node, 'pitchLimits'),
                yawLimits: runtime.resolveData(node, 'yawLimits'),
                invX: runtime.resolveData(node, 'invX'),
                invY: runtime.resolveData(node, 'invY'),
                colTag: runtime.resolveData(node, 'colTag'),
                collisionDistance: runtime.resolveData(node, 'collisionDistance'),
                controlId: `logic-node:${node?.id || '3rd-person-camera'}`
            });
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
