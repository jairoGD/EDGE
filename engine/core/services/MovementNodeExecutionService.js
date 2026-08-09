export class MovementNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleApplyMovement(node, runtime) {
        const vx = runtime.resolveData(node, 'vec3', 'x');
        const vy = runtime.resolveData(node, 'vec3', 'y');
        const vz = runtime.resolveData(node, 'vec3', 'z');
        const targetName = runtime.resolveData(node, 'targetName');
        const isLocal = runtime.resolveData(node, 'isGlobal');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target) {
            const mvx = parseFloat(vx) || 0;
            const mvz = parseFloat(vz) || 0;
            if (Math.abs(mvx) > 0.001 || Math.abs(mvz) > 0.001) {
                target._rotationLockYRequested = true;
            }
            if (this.engine && this.engine.logic) this.engine.logic._objects.applyMovement(target, vx, vy, vz, !isLocal);
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleMoveTo(node, runtime) {
        const THREERef = runtime.three;
        if (!THREERef) return { handled: true, stop: true };

        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const x = Number(runtime.resolveData(node, 'location', 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'location', 'y')) || 0;
        const z = Number(runtime.resolveData(node, 'location', 'z')) || 0;
        const moveAsDynamic = !!runtime.resolveData(node, 'moveAsDynamic');
        const speed = Math.max(0.001, Number(runtime.resolveData(node, 'speed')) || 1);
        const stopDistance = Math.max(0, Number(runtime.resolveData(node, 'stopDistance')) || 0);
        const dt = (this.engine && this.engine.time) ? (Number(this.engine.time.deltaTime) || 0) : 0;

        let reached = false;
        if (target && target.mesh) {
            const current = runtime.getWorldPositionVector(target);
            const destination = new THREERef.Vector3(x, y, z);
            const delta = destination.clone().sub(current);
            const distance = delta.length();

            if (distance <= stopDistance) {
                reached = true;
                if (moveAsDynamic && target.body && this.engine && this.engine.logic) {
                    this.engine.logic._objects.setVelocity(target, 0, 0, 0, true);
                }
            } else {
                const direction = delta.normalize();
                if (moveAsDynamic && target.body && this.engine && this.engine.logic) {
                    this.engine.logic._objects.setVelocity(
                        target,
                        direction.x * speed,
                        direction.y * speed,
                        direction.z * speed,
                        true
                    );
                } else {
                    const nextStep = Math.max(0, speed * dt);
                    const travel = Math.min(nextStep, Math.max(0, distance - stopDistance));
                    const nextPos = current.addScaledVector(direction, travel);
                    runtime.setWorldPositionVector(target, nextPos);
                }
            }
        }

        if (reached) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleIsGround(node, runtime) {
        const targetName = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetName, true);
        const targetMap = runtime.getTargetMap(node);
        const hasDistanceInput = !!(targetMap && targetMap.get('distance'))
            || !!(node.data && Object.prototype.hasOwnProperty.call(node.data, 'distance'));
        const rawDistance = hasDistanceInput ? runtime.resolveData(node, 'distance') : 0.1;
        const parsedDistance = parseFloat(rawDistance);
        const distance = Number.isFinite(parsedDistance) ? parsedDistance : 0.1;
        const isGrounded = (target && this.engine && this.engine.logic)
            ? this.engine.logic.isGrounded(target, distance)
            : false;
        const data = this._ensureNodeData(node);
        data.output = isGrounded;
        return { handled: true, stop: true };
    }

    _handleSetVelocity(node, runtime) {
        const vx = runtime.resolveData(node, 'velocity', 'x');
        const vy = runtime.resolveData(node, 'velocity', 'y');
        const vz = runtime.resolveData(node, 'velocity', 'z');
        const targetName = runtime.resolveData(node, 'targetName');
        const isLocal = runtime.resolveData(node, 'isLocal');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target && this.engine && this.engine.logic) this.engine.logic._objects.setVelocity(target, vx, vy, vz, !isLocal);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleJump(node, runtime) {
        const targetName = runtime.resolveData(node, 'target');
        const force = runtime.resolveData(node, 'jumpForce');
        const maxJumps = runtime.resolveData(node, 'maxJumps');
        const target = runtime.resolveTargetFromInput(node, 'target', targetName, true);
        if (target && this.engine && this.engine.logic) this.engine.logic._objects.jump(target, force, maxJumps);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetAngularVelocity(node, runtime) {
        const ax = runtime.resolveData(node, 'velocity', 'x');
        const ay = runtime.resolveData(node, 'velocity', 'y');
        const az = runtime.resolveData(node, 'velocity', 'z');
        const targetName = runtime.resolveData(node, 'targetName');
        const isLocal = runtime.resolveData(node, 'isLocal');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target && this.engine && this.engine.logic) this.engine.logic._objects.setAngularVelocity(target, ax, ay, az, !isLocal);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleApplyImpulse(node, runtime) {
        const THREERef = runtime.three;
        if (!THREERef) return { handled: true, stop: true };

        const ix = runtime.resolveData(node, 'impulse', 'x');
        const iy = runtime.resolveData(node, 'impulse', 'y');
        const iz = runtime.resolveData(node, 'impulse', 'z');
        const isLocal = runtime.resolveData(node, 'isLocal');
        const targetName = runtime.resolveData(node, 'targetName');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target && this.engine && this.engine.logic) {
            let impX = parseFloat(ix) || 0;
            let impY = parseFloat(iy) || 0;
            let impZ = parseFloat(iz) || 0;
            if (isLocal) {
                const q = target.mesh.quaternion;
                const v = new THREERef.Vector3(impX, impY, impZ).applyQuaternion(q);
                impX = v.x;
                impY = v.y;
                impZ = v.z;
            }
            this.engine.logic._objects.applyImpulse(target, impX, impY, impZ);
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleAddForce(node, runtime) {
        const THREERef = runtime.three;
        if (!THREERef) return { handled: true, stop: true };

        const fx = runtime.resolveData(node, 'force', 'x');
        const fy = runtime.resolveData(node, 'force', 'y');
        const fz = runtime.resolveData(node, 'force', 'z');
        const isLocal = runtime.resolveData(node, 'isLocal');
        const targetName = runtime.resolveData(node, 'targetName');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target && this.engine && this.engine.logic) {
            let forceX = parseFloat(fx) || 0;
            let forceY = parseFloat(fy) || 0;
            let forceZ = parseFloat(fz) || 0;
            if (isLocal) {
                const q = target.mesh ? target.mesh.quaternion : new THREERef.Quaternion();
                const v = new THREERef.Vector3(forceX, forceY, forceZ).applyQuaternion(q);
                forceX = v.x;
                forceY = v.y;
                forceZ = v.z;
            }
            this.engine.logic._objects.applyForce(target, forceX, forceY, forceZ);
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleRotate(node, runtime) {
        const vx = runtime.resolveData(node, 'vec3', 'x');
        const vy = runtime.resolveData(node, 'vec3', 'y');
        const vz = runtime.resolveData(node, 'vec3', 'z');
        const targetName = runtime.resolveData(node, 'targetName');
        const isLocal = runtime.resolveData(node, 'isGlobal');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        if (target) {
            target._rotationLockYRequested = true;
            if (this.engine && this.engine.logic) this.engine.logic._objects.rotate(target, vx, vy, vz, !isLocal);
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-apply-movement') return this._handleApplyMovement(node, runtime);
        if (node.type === 'EDGE-move-to') return this._handleMoveTo(node, runtime);
        if (node.type === 'EDGE-is-ground') return this._handleIsGround(node, runtime);
        if (node.type === 'EDGE-set-velocity') return this._handleSetVelocity(node, runtime);
        if (node.type === 'EDGE-jump') return this._handleJump(node, runtime);
        if (node.type === 'EDGE-set-angular-velocity') return this._handleSetAngularVelocity(node, runtime);
        if (node.type === 'EDGE-apply-impulse') return this._handleApplyImpulse(node, runtime);
        if (node.type === 'EDGE-add-force') return this._handleAddForce(node, runtime);
        if (node.type === 'EDGE-rotate') return this._handleRotate(node, runtime);

        return { handled: false, stop: false };
    }
}
