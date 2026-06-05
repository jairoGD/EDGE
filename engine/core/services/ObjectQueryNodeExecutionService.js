export class ObjectQueryNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _getGameObjects() {
        if (this.engine && typeof this.engine.getAllGameObjects === 'function') {
            return this.engine.getAllGameObjects();
        }
        return Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : [];
    }

    _normalizeTag(tag) {
        return String(tag == null ? '' : tag).trim().toLowerCase();
    }

    _hasTag(target, normalizedTag) {
        if (!target || !Array.isArray(target.tags) || !normalizedTag) return false;
        return target.tags.some((entry) => this._normalizeTag(entry) === normalizedTag);
    }

    _distanceBetween(a, b, is2D) {
        const ax = Number(a && a.x) || 0;
        const ay = Number(a && a.y) || 0;
        const az = Number(a && a.z) || 0;
        const bx = Number(b && b.x) || 0;
        const by = Number(b && b.y) || 0;
        const bz = Number(b && b.z) || 0;
        const dx = ax - bx;
        const dy = ay - by;
        const dz = az - bz;
        if (is2D) return Math.sqrt((dx * dx) + (dz * dz));
        return Math.sqrt((dx * dx) + (dy * dy) + (dz * dz));
    }

    _getTargetLinearSpeed(target) {
        if (!target || !target.body || typeof target.body.linvel !== 'function') return null;
        const velocity = target.body.linvel();
        const vx = Number(velocity && velocity.x) || 0;
        const vy = Number(velocity && velocity.y) || 0;
        const vz = Number(velocity && velocity.z) || 0;
        return Math.sqrt((vx * vx) + (vy * vy) + (vz * vz));
    }

    _isTargetMovingByTransform(target, node, runtime = {}, speedThreshold = 0.01) {
        if (!target || !runtime || typeof runtime.getWorldPositionVector !== 'function') return false;

        const worldPos = runtime.getWorldPositionVector(target);
        if (!worldPos) return false;

        const data = this._ensureNodeData(node);
        const px = Number(worldPos.x) || 0;
        const py = Number(worldPos.y) || 0;
        const pz = Number(worldPos.z) || 0;

        const previous = data.__isMovingPrevPos || null;
        data.__isMovingPrevPos = { x: px, y: py, z: pz };

        if (!previous) return false;

        const dx = px - (Number(previous.x) || 0);
        const dy = py - (Number(previous.y) || 0);
        const dz = pz - (Number(previous.z) || 0);
        const distance = Math.sqrt((dx * dx) + (dy * dy) + (dz * dz));

        const dtRaw = runtime && typeof runtime.getDeltaTime === 'function'
            ? Number(runtime.getDeltaTime())
            : 0;
        const dt = Number.isFinite(dtRaw) && dtRaw > 0 ? dtRaw : (1 / 60);
        const minDistance = Math.max(0, Number(speedThreshold) || 0) * dt;
        return distance >= minDistance;
    }

    _isTargetMoving(target, node, runtime = {}, speedThreshold = 0.01) {
        const linearSpeed = this._getTargetLinearSpeed(target);
        if (linearSpeed !== null) return linearSpeed >= speedThreshold;
        return this._isTargetMovingByTransform(target, node, runtime, speedThreshold);
    }

    _findBone(object3d, boneName) {
        if (!object3d || !boneName) return null;

        let bone = null;
        object3d.traverse((child) => {
            if (bone) return;
            if (!child || child.isBone !== true) return;
            if (String(child.name || '').trim() === boneName) bone = child;
        });

        if (bone) return bone;

        const lowered = boneName.toLowerCase();
        object3d.traverse((child) => {
            if (bone) return;
            if (!child || child.isBone !== true) return;
            if (String(child.name || '').trim().toLowerCase() === lowered) bone = child;
        });

        return bone;
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        runtime.node = node;

        if (node.type === 'EDGE-get-objects') {
            const data = this._ensureNodeData(node);
            data.output = this._getGameObjects().slice();
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-object-by-tag') {
            const normalizedTag = this._normalizeTag(runtime.resolveData(node, 'tag'));
            const data = this._ensureNodeData(node);
            data.output = this._getGameObjects().find((go) => (
                go && go.enabled !== false && this._hasTag(go, normalizedTag)
            )) || null;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-objects-by-tag') {
            const normalizedTag = this._normalizeTag(runtime.resolveData(node, 'tag'));
            const data = this._ensureNodeData(node);
            data.output = this._getGameObjects().filter((go) => (
                go && go.enabled !== false && this._hasTag(go, normalizedTag)
            ));
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-check-tag') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const normalizedTag = this._normalizeTag(runtime.resolveData(node, 'tag'));
            const hasTag = this._hasTag(target, normalizedTag);
            const data = this._ensureNodeData(node);
            data.output = hasTag;
            data.object = hasTag ? target : null;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-name') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = target ? String(target.name || '') : '';
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-visibility') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const object3d = runtime.getTargetObject3D(target);
            const data = this._ensureNodeData(node);
            data.output = !!(
                object3d &&
                (target && Object.prototype.hasOwnProperty.call(target, 'enabled') ? target.enabled !== false : true) &&
                object3d.visible !== false &&
                !(target && (
                    (Object.prototype.hasOwnProperty.call(target, 'runtimeInvisible') && target.runtimeInvisible)
                    || (Object.prototype.hasOwnProperty.call(target, 'invisible') && target.invisible)
                ))
            );
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-child') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = target && Array.isArray(target.children) && target.children.length > 0
                ? target.children[0]
                : null;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-child-at') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const childIndex = Math.max(0, parseInt(runtime.resolveData(node, 'index'), 10) || 0);
            const data = this._ensureNodeData(node);
            data.output = target && Array.isArray(target.children) && childIndex < target.children.length
                ? target.children[childIndex]
                : null;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-child-count') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = target && Array.isArray(target.children)
                ? target.children.length
                : 0;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-child-list') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = target && Array.isArray(target.children)
                ? target.children.slice()
                : [];
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-current-scene') {
            const data = this._ensureNodeData(node);
            data.scenePath = runtime.getCurrentScenePathForLogic();
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-active-camera') {
            const data = this._ensureNodeData(node);
            const cameraApi = this.engine && this.engine.EDGE ? this.engine.EDGE.Camera : null;
            data.output = (cameraApi && typeof cameraApi.getActive === 'function')
                ? cameraApi.getActive()
                : null;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-delta-time') {
            const data = this._ensureNodeData(node);
            const systemApi = this.engine && this.engine.EDGE ? this.engine.EDGE.System : null;
            data.output = (systemApi && typeof systemApi.getDeltaTime === 'function')
                ? (Number(systemApi.getDeltaTime()) || 0)
                : 0;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-time-scale') {
            const data = this._ensureNodeData(node);
            const systemApi = this.engine && this.engine.EDGE ? this.engine.EDGE.System : null;
            data.output = (systemApi && typeof systemApi.getTimeScale === 'function')
                ? (Number(systemApi.getTimeScale()) || 1.0)
                : 1.0;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-parent') {
            const childInput = runtime.resolveData(node, 'child');
            const child = runtime.resolveTargetFromInput(node, 'child', childInput, true);
            let parentObject = null;

            if (child && child.mesh && child.mesh.parent) {
                const parentMesh = child.mesh.parent;
                if (parentMesh.userData && parentMesh.userData.gameObject) {
                    parentObject = parentMesh.userData.gameObject;
                } else {
                    parentObject = this._getGameObjects().find((go) => go && go.mesh === parentMesh) || null;
                }
            }

            const data = this._ensureNodeData(node);
            data.output = parentObject;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-axis-vector') {
            const axisName = runtime.resolveData(node, 'axis') || '+X Axis';
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.vector = runtime.resolveAxisVector(axisName, target);
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-motion-sensor') {
            const targetName = runtime.resolveData(node, 'target');
            const legacyAxis = String(runtime.resolveData(node, 'axis') || 'All axis').trim();
            const boolOrFallback = (value, fallback) => (value === undefined || value === null) ? !!fallback : !!value;
            const dirAny = boolOrFallback(runtime.resolveData(node, 'dirAny'), legacyAxis === 'All axis');
            const dirPosX = boolOrFallback(runtime.resolveData(node, 'dirPosX'), legacyAxis === '+X axis');
            const dirNegX = boolOrFallback(runtime.resolveData(node, 'dirNegX'), legacyAxis === '-X axis');
            const dirPosY = boolOrFallback(runtime.resolveData(node, 'dirPosY'), legacyAxis === '+Y axis');
            const dirNegY = boolOrFallback(runtime.resolveData(node, 'dirNegY'), legacyAxis === '-Y axis');
            const dirPosZ = boolOrFallback(runtime.resolveData(node, 'dirPosZ'), legacyAxis === '+Z axis');
            const dirNegZ = boolOrFallback(runtime.resolveData(node, 'dirNegZ'), legacyAxis === '-Z axis');
            const threshold = parseFloat(runtime.resolveData(node, 'threshold')) || 0.1;
            const target = runtime.resolveTargetFromInput(node, 'target', targetName, true);

            let isMoving = false;
            if (target && target.body && typeof target.body.linvel === 'function') {
                const vel = target.body.linvel();
                const vx = Number(vel && vel.x) || 0;
                const vy = Number(vel && vel.y) || 0;
                const vz = Number(vel && vel.z) || 0;
                const safeThreshold = Math.max(0, Number(threshold) || 0.1);
                const selectedCount =
                    (dirAny ? 1 : 0) +
                    (dirPosX ? 1 : 0) +
                    (dirNegX ? 1 : 0) +
                    (dirPosY ? 1 : 0) +
                    (dirNegY ? 1 : 0) +
                    (dirPosZ ? 1 : 0) +
                    (dirNegZ ? 1 : 0);
                const useAny = dirAny || selectedCount === 0;
                const speed = Math.sqrt((vx * vx) + (vy * vy) + (vz * vz));
                isMoving =
                    (useAny && speed >= safeThreshold) ||
                    (dirPosX && vx >= safeThreshold) ||
                    (dirNegX && vx <= -safeThreshold) ||
                    (dirPosY && vy >= safeThreshold) ||
                    (dirNegY && vy <= -safeThreshold) ||
                    (dirPosZ && vz >= safeThreshold) ||
                    (dirNegZ && vz <= -safeThreshold);
            }

            const data = this._ensureNodeData(node);
            data.moving = isMoving;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-is-moving') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = this._isTargetMoving(target, node, runtime, 0.01);
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-2d-current-frame') {
            const materialName = runtime.resolveData(node, 'materialName');
            const animationName = runtime.resolveData(node, 'animationName');
            const ownerObject = runtime.resolve2DAnimationOwner(node);
            const data = this._ensureNodeData(node);
            data.frame = runtime.read2DAnimationCurrentFrame(materialName, animationName, 0, ownerObject);
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-owner') {
            const owner = runtime.gameObject || null;
            const data = this._ensureNodeData(node);
            data.owner = owner;
            data.output = owner;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-bone') {
            const targetInput = runtime.resolveData(node, 'target');
            const boneName = String(runtime.resolveData(node, 'boneName') || '').trim();
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const object3d = runtime.getTargetObject3D(target);
            const data = this._ensureNodeData(node);
            data.output = this._findBone(object3d, boneName);
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-is-valid') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, false);
            const data = this._ensureNodeData(node);
            data.output = runtime.isGameObjectReferenceValid(target);
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-distance') {
            const aInput = runtime.resolveData(node, 'a');
            const bInput = runtime.resolveData(node, 'b');
            const a = runtime.resolveTargetFromInput(node, 'a', aInput, true);
            const b = runtime.resolveTargetFromInput(node, 'b', bInput, true);
            const is2D = !!runtime.resolveData(node, 'is2D');
            const data = this._ensureNodeData(node);
            if (a && b) {
                const posA = runtime.getWorldPositionVector(a);
                const posB = runtime.getWorldPositionVector(b);
                data.output = this._distanceBetween(posA, posB, is2D);
            } else {
                data.output = 0;
            }
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-var' || node.type === 'EDGE-get-object-var') {
            const targetName = runtime.resolveData(node, 'target');
            const varName = runtime.resolveData(node, 'varName');
            const target = runtime.resolveTargetFromInput(node, 'target', targetName, true);
            let value = 0;
            if (target && Array.isArray(target.vars)) {
                const entry = target.vars.find((variable) => variable && variable.name === varName);
                value = entry ? entry.value : 0;
                if (entry && typeof runtime.registerVariableValueOwner === 'function') {
                    runtime.registerVariableValueOwner(value, {
                        scope: 'object',
                        varName,
                        variable: entry,
                        target
                    });
                }
            }
            const data = this._ensureNodeData(node);
            data.value = value;
            data.output = value;
            return { handled: true, stop: false };
        }

        if (node.type === 'EDGE-get-global-var') {
            const varName = runtime.resolveData(node, 'varName');
            const value = runtime.getGlobalVariableValue(varName);
            const data = this._ensureNodeData(node);
            data.value = value;
            data.output = value;
            return { handled: true, stop: false };
        }

        return { handled: false, stop: false };
    }
}
