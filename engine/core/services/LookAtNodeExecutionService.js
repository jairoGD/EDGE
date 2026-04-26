export class LookAtNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getThree(runtime) {
        return runtime && runtime.three ? runtime.three : null;
    }

    _handleLookAt(node, runtime) {
        const THREERef = this._getThree(runtime);
        if (!THREERef) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const targetInput = runtime.resolveData(node, 'target');
        const lookObjectInput = runtime.resolveData(node, 'atObject');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const lookObject = runtime.resolveTargetFromInput(node, 'atObject', lookObjectInput, false);
        const hasExplicitLookObject = runtime.hasInputLink(node, 'atObject') || runtime.hasExplicitTargetValue(lookObjectInput);
        const weightRaw = Number(runtime.resolveData(node, 'weight'));
        const weight = THREERef.MathUtils.clamp(Number.isFinite(weightRaw) ? weightRaw : 1, 0, 1);
        const turnSpeed = Math.max(0, Number(runtime.resolveData(node, 'turnSpeed')) || 0);
        const rotAxis = String(runtime.resolveData(node, 'rotAxis') || 'All Axis').trim();
        const frontAxis = String(runtime.resolveData(node, 'front') || '-Z Axis').trim();

        const targetObject3D = runtime.getTargetObject3D(target);
        if (!targetObject3D) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const focus = hasExplicitLookObject
            ? (lookObject ? runtime.getWorldPositionVector(lookObject) : null)
            : new THREERef.Vector3(
                Number(runtime.resolveData(node, 'position', 'x')) || 0,
                Number(runtime.resolveData(node, 'position', 'y')) || 0,
                Number(runtime.resolveData(node, 'position', 'z')) || 0
            );

        if (!focus) {
            if (!hasExplicitLookObject) {
                runtime.emitLogicDiagnostic('warn', 'logic.lookAt.invalidFocus', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const worldPos = runtime.getWorldPositionVector(target);
        const lookDirection = focus.clone().sub(worldPos);
        if (lookDirection.lengthSq() <= 1e-10) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const rawFrontVector = runtime.resolveAxisVector(frontAxis, null);
        const frontVector = new THREERef.Vector3(
            Number(rawFrontVector && rawFrontVector.x) || 0,
            Number(rawFrontVector && rawFrontVector.y) || 0,
            Number(rawFrontVector && rawFrontVector.z) || 0
        );
        if (frontVector.lengthSq() <= 1e-10) frontVector.set(0, 0, -1);
        else frontVector.normalize();
        const tempObject = new THREERef.Object3D();
        tempObject.position.copy(worldPos);
        tempObject.lookAt(focus);

        const desiredWorldQuat = tempObject.quaternion.clone();
        const frontOffset = new THREERef.Quaternion().setFromUnitVectors(frontVector, new THREERef.Vector3(0, 0, -1));
        desiredWorldQuat.multiply(frontOffset).normalize();

        const parent = targetObject3D.parent || null;
        const desiredLocalQuat = desiredWorldQuat.clone();
        const parentWorldQuat = new THREERef.Quaternion();
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            parent.getWorldQuaternion(parentWorldQuat);
            desiredLocalQuat.premultiply(parentWorldQuat.invert()).normalize();
        } else {
            parentWorldQuat.identity();
        }

        const maxStep = turnSpeed > 0 && this.engine && this.engine.time
            ? THREERef.MathUtils.degToRad(turnSpeed) * Math.max(0, Number(this.engine.time.deltaTime) || 0)
            : Infinity;
        const lookAtState = targetObject3D.userData && typeof targetObject3D.userData === 'object'
            ? targetObject3D.userData
            : (targetObject3D.userData = {});
        const previousSmoothedQuat = lookAtState._EDGELookAtSmoothedQuat instanceof THREERef.Quaternion
            ? lookAtState._EDGELookAtSmoothedQuat.clone()
            : null;
        const baseLocalQuat = targetObject3D.quaternion.clone();
        const blendedDesiredQuat = baseLocalQuat.clone().slerp(desiredLocalQuat, weight).normalize();
        const currentLocalQuat = previousSmoothedQuat || targetObject3D.quaternion.clone();

        if (rotAxis === 'All Axis') {
            if (Number.isFinite(maxStep)) currentLocalQuat.rotateTowards(blendedDesiredQuat, maxStep);
            else currentLocalQuat.copy(blendedDesiredQuat);
            targetObject3D.quaternion.copy(currentLocalQuat);
            lookAtState._EDGELookAtSmoothedQuat = targetObject3D.quaternion.clone();
        } else {
            const normalizeAngle = (value) => {
                let angle = Number(value) || 0;
                while (angle > Math.PI) angle -= Math.PI * 2;
                while (angle < -Math.PI) angle += Math.PI * 2;
                return angle;
            };
            const axisVector = rotAxis === 'X Axis'
                ? new THREERef.Vector3(1, 0, 0)
                : (rotAxis === 'Y Axis' ? new THREERef.Vector3(0, 1, 0) : new THREERef.Vector3(0, 0, 1));

            const currentFrontProjected = frontVector.clone()
                .applyQuaternion(currentLocalQuat)
                .projectOnPlane(axisVector);
            const desiredProjected = frontVector.clone()
                .applyQuaternion(blendedDesiredQuat)
                .projectOnPlane(axisVector);

            if (currentFrontProjected.lengthSq() > 1e-10 && desiredProjected.lengthSq() > 1e-10) {
                currentFrontProjected.normalize();
                desiredProjected.normalize();

                let deltaAngle = Math.atan2(
                    axisVector.dot(currentFrontProjected.clone().cross(desiredProjected)),
                    currentFrontProjected.dot(desiredProjected)
                );
                deltaAngle = normalizeAngle(deltaAngle);

                if (Number.isFinite(maxStep)) {
                    const limitedStep = Math.min(Math.abs(deltaAngle), maxStep);
                    deltaAngle = Math.sign(deltaAngle) * limitedStep;
                }

                const deltaQuat = new THREERef.Quaternion().setFromAxisAngle(axisVector, deltaAngle);
                targetObject3D.quaternion.copy(currentLocalQuat.multiply(deltaQuat).normalize());
                lookAtState._EDGELookAtSmoothedQuat = targetObject3D.quaternion.clone();
            }
        }

        if (!Number.isFinite(maxStep)) {
            lookAtState._EDGELookAtSmoothedQuat = targetObject3D.quaternion.clone();
        }

        targetObject3D.updateMatrixWorld(true);
        if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleFaceTarget(node, runtime) {
        const THREERef = this._getThree(runtime);
        if (!THREERef) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const targetInput = runtime.resolveData(node, 'target');
        const lookObjectInput = runtime.resolveData(node, 'atObject');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const lookObject = runtime.resolveTargetFromInput(node, 'atObject', lookObjectInput, false);
        const hasExplicitLookObject = runtime.hasInputLink(node, 'atObject') || runtime.hasExplicitTargetValue(lookObjectInput);
        const influence = Number(runtime.resolveData(node, 'influence'));
        const turnSpeed = Number(runtime.resolveData(node, 'turnSpeed'));
        const frontAxis = String(runtime.resolveData(node, 'front') || '-Z Axis').trim();

        const focus = hasExplicitLookObject
            ? (lookObject ? runtime.getWorldPositionVector(lookObject) : null)
            : new THREERef.Vector3(
                Number(runtime.resolveData(node, 'position', 'x')) || 0,
                Number(runtime.resolveData(node, 'position', 'y')) || 0,
                Number(runtime.resolveData(node, 'position', 'z')) || 0
            );

        if (target && focus) {
            runtime.faceTarget2D(target, focus, {
                influence,
                turnSpeed,
                frontAxis
            });
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-look-at') return this._handleLookAt(node, runtime);
        if (node.type === 'EDGE-face-target') return this._handleFaceTarget(node, runtime);
        return { handled: false, stop: false };
    }
}
