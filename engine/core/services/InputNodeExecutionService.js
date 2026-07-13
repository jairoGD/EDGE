export class InputNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeApi() {
        return this.engine && this.engine.logic ? this.engine.logic : null;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _coerceBoolean(value, fallback = false) {
        if (value === undefined || value === null) return !!fallback;
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : !!fallback;
        if (typeof value === 'string') {
            const token = value.trim().toLowerCase();
            if (!token) return !!fallback;
            if (token === 'true' || token === 'yes' || token === 'on') return true;
            if (token === 'false' || token === 'no' || token === 'off' || token === 'null' || token === 'undefined') return false;
            const numeric = Number(token);
            if (Number.isFinite(numeric)) return numeric !== 0;
        }
        return !!value;
    }

    _coerceNumber(value, fallback = 0) {
        const numeric = Number(value);
        return Number.isFinite(numeric) ? numeric : fallback;
    }

    _readAxisInput(value, fallback = 0) {
        if (typeof value === 'string') {
            const axisName = value.trim();
            if (!axisName) return fallback;
            const input = this.engine && this.engine.input ? this.engine.input : null;
            if (input && typeof input.axis === 'function') {
                return this._coerceNumber(input.axis(axisName), fallback);
            }
            return fallback;
        }
        return this._coerceNumber(value, fallback);
    }

    _applyDeadzone(value, deadzone) {
        const numeric = this._coerceNumber(value, 0);
        const safeDeadzone = Math.max(0, Math.min(0.99, this._coerceNumber(deadzone, 0)));
        const magnitude = Math.abs(numeric);
        if (magnitude <= safeDeadzone) return 0;
        return ((magnitude - safeDeadzone) / (1 - safeDeadzone)) * Math.sign(numeric);
    }

    _getObjectMesh(target) {
        if (!target) return null;
        if (target.mesh) return target.mesh;
        if (target.cameraComponent) return target.cameraComponent;
        if (target.isBone) return target;
        if (target.isObject3D || target.isCamera) return target;
        return null;
    }

    _getTargetId(target) {
        if (!target) return '';
        return String(target.uuid || target.name || (target.mesh && (target.mesh.uuid || target.mesh.name)) || '').trim();
    }

    _findCameraMeshInTargetHierarchy(target) {
        if (!target) return null;
        if (target.cameraComponent && target.cameraComponent.isCamera) return target.cameraComponent;
        if (target.mesh && target.mesh.isCamera) return target.mesh;
        const children = Array.isArray(target.children) ? target.children : [];
        for (let i = 0; i < children.length; i++) {
            const childCamera = this._findCameraMeshInTargetHierarchy(children[i]);
            if (childCamera) return childCamera;
        }
        const rootMesh = target.mesh || (target.isObject3D ? target : null);
        if (rootMesh && typeof rootMesh.traverse === 'function') {
            let found = null;
            rootMesh.traverse((child) => {
                if (!found && child && child.isCamera) found = child;
            });
            if (found) return found;
        }
        return null;
    }

    _getWorldPosition(object3D, THREERef) {
        if (!object3D || !THREERef || typeof THREERef.Vector3 !== 'function') return null;
        const out = new THREERef.Vector3();
        if (typeof object3D.getWorldPosition === 'function') {
            object3D.getWorldPosition(out);
            return out;
        }
        if (object3D.position) {
            out.copy(object3D.position);
            return out;
        }
        return null;
    }

    _setWorldPosition(object3D, worldPosition, THREERef) {
        if (!object3D || !worldPosition || !object3D.position || !THREERef) return false;
        const next = worldPosition.clone ? worldPosition.clone() : new THREERef.Vector3(worldPosition.x || 0, worldPosition.y || 0, worldPosition.z || 0);
        const parent = object3D.parent || null;
        if (parent && typeof parent.worldToLocal === 'function') {
            parent.updateMatrixWorld?.(true);
            parent.worldToLocal(next);
        }
        object3D.position.copy(next);
        object3D.updateMatrixWorld?.(true);
        return true;
    }

    _matchesTag(gameObject, tag) {
        const normalizedTag = String(tag || '').trim();
        if (!normalizedTag || !gameObject || !Array.isArray(gameObject.tags)) return false;
        return gameObject.tags.some((entry) => String(entry || '').trim() === normalizedTag);
    }

    _applyCameraCollisionByTag(options = {}) {
        const THREERef = options.three || null;
        if (!THREERef || typeof THREERef.Vector3 !== 'function' || typeof THREERef.Raycaster !== 'function') return false;
        const pivotMesh = options.pivotMesh || null;
        const cameraMesh = options.cameraMesh || null;
        const collisionTag = String(options.collisionTag || '').trim();
        const state = options.state || null;
        if (!pivotMesh || !cameraMesh || !collisionTag || !state) return false;

        if (!state.collisionRestLocal || !state.collisionRestLocal.isVector3) {
            state.collisionRestLocal = cameraMesh.position && cameraMesh.position.clone
                ? cameraMesh.position.clone()
                : new THREERef.Vector3();
        }

        if (cameraMesh.position && state.collisionRestLocal) {
            cameraMesh.position.copy(state.collisionRestLocal);
            cameraMesh.updateMatrixWorld?.(true);
        }
        pivotMesh.updateMatrixWorld?.(true);

        const fromPos = this._getWorldPosition(pivotMesh, THREERef);
        const desiredCameraPos = this._getWorldPosition(cameraMesh, THREERef);
        if (!fromPos || !desiredCameraPos) return false;

        const baseDir = new THREERef.Vector3().subVectors(desiredCameraPos, fromPos);
        const baseDistance = baseDir.length();
        if (!(baseDistance > 1e-6)) return false;
        baseDir.divideScalar(baseDistance);

        const collidableMeshes = [];
        const allObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
            ? this.engine.getAllGameObjects()
            : (Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : []);
        for (let i = 0; i < allObjects.length; i++) {
            const gameObject = allObjects[i];
            if (!gameObject || gameObject === options.pivotObject || gameObject === options.cameraObject) continue;
            if (!gameObject.mesh || !this._matchesTag(gameObject, collisionTag)) continue;
            collidableMeshes.push(gameObject.mesh);
        }
        if (collidableMeshes.length === 0) return false;

        const raycaster = new THREERef.Raycaster();
        const camNear = (cameraMesh && Number.isFinite(cameraMesh.near)) ? Math.max(0.01, cameraMesh.near) : 0.1;
        const camFovDeg = (cameraMesh && Number.isFinite(cameraMesh.fov)) ? Math.max(1, cameraMesh.fov) : 60;
        const camAspect = (cameraMesh && Number.isFinite(cameraMesh.aspect) && cameraMesh.aspect > 0) ? cameraMesh.aspect : (16 / 9);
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
        for (let sampleIndex = 0; sampleIndex < sampleOffsets.length; sampleIndex++) {
            const sample = sampleOffsets[sampleIndex];
            sampleOffset.copy(castRight).multiplyScalar(sample[0] * castRadius)
                .addScaledVector(castUp, sample[1] * castRadius);
            sampleOrigin.copy(fromPos).add(sampleOffset);

            raycaster.set(sampleOrigin, baseDir);
            raycaster.far = baseDistance;
            const intersects = raycaster.intersectObjects(collidableMeshes, true);
            if (intersects.length > 0) {
                const hitDistance = Math.max(0, intersects[0].distance - safetyPadding);
                if (hitDistance < allowedDistance) allowedDistance = hitDistance;
            }
        }

        if (allowedDistance < baseDistance) {
            const correctedWorldPos = fromPos.clone().addScaledVector(baseDir, allowedDistance);
            this._setWorldPosition(cameraMesh, correctedWorldPos, THREERef);
            return true;
        }

        return false;
    }

    _handleKey(node, runtime) {
        runtime.calculateKeyResult(node);
        return { handled: true, stop: true };
    }

    _handleOnInput(node, runtime) {
        const result = runtime.calculateKeyResult(node);
        if (result && result.triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleMouse(node, runtime) {
        const result = runtime.calculateMouseResult(node);
        if (result && result.triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleMouseLook(node, runtime) {
        const data = this._ensureNodeData(node);
        const targetInput = runtime.resolveData(node, 'target');
        const cameraInput = runtime.resolveData(node, 'camera');
        const pivotObject = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const cameraObject = runtime.resolveTargetFromInput(node, 'camera', cameraInput, false);
        const pivotMesh = this._getObjectMesh(pivotObject);
        const cameraMesh = this._getObjectMesh(cameraObject);
        const targetMesh = pivotMesh || cameraMesh;

        const mouseEnabled = this._coerceBoolean(runtime.resolveData(node, 'mouseEnabled'), true);
        const requireLock = this._coerceBoolean(runtime.resolveData(node, 'requireLock'), true);
        const stickEnabled = this._coerceBoolean(runtime.resolveData(node, 'stickEnabled'), true);
        const resetRequested = this._coerceBoolean(runtime.resolveData(node, 'reset'), false);

        const axisXRaw = runtime.resolveData(node, 'axisX');
        const axisYRaw = runtime.resolveData(node, 'axisY');
        const legacyLookXRaw = runtime.resolveData(node, 'lookX');
        const legacyLookYRaw = runtime.resolveData(node, 'lookY');
        const lookX = this._readAxisInput(axisXRaw !== undefined ? axisXRaw : legacyLookXRaw, 0);
        const lookY = this._readAxisInput(axisYRaw !== undefined ? axisYRaw : legacyLookYRaw, 0);
        const mouseSensitivity = this._coerceNumber(runtime.resolveData(node, 'mouseSensitivity'), 0.002);
        const stickSensitivity = this._coerceNumber(runtime.resolveData(node, 'stickSensitivity'), 3.0);
        const deadzone = this._coerceNumber(runtime.resolveData(node, 'deadzone'), 0.05);
        const invertX = this._coerceBoolean(runtime.resolveData(node, 'invertX'), false);
        const invertY = this._coerceBoolean(runtime.resolveData(node, 'invertY'), false);
        const minPitch = this._coerceNumber(runtime.resolveData(node, 'minPitch'), -1.2);
        const maxPitch = this._coerceNumber(runtime.resolveData(node, 'maxPitch'), 1.2);
        const collisionTag = String(runtime.resolveData(node, 'colTag') || '').trim();
        const lowerPitch = Math.min(minPitch, maxPitch);
        const upperPitch = Math.max(minPitch, maxPitch);

        const stateKey = '_mouseLookState';
        const currentTargetId = `${this._getTargetId(pivotObject)}::${this._getTargetId(cameraObject)}`;
        let state = data[stateKey];
        if (!state || typeof state !== 'object' || state.targetId !== currentTargetId || resetRequested) {
            const yawSource = pivotMesh || cameraMesh;
            const pitchSource = (pivotMesh && cameraMesh && pivotMesh !== cameraMesh) ? cameraMesh : (targetMesh || cameraMesh);
            state = {
                targetId: currentTargetId,
                yaw: this._coerceNumber(yawSource && yawSource.rotation && yawSource.rotation.y, 0),
                pitch: this._coerceNumber(pitchSource && pitchSource.rotation && pitchSource.rotation.x, 0)
            };
            data[stateKey] = state;
        }

        const input = this.engine && this.engine.input ? this.engine.input : null;
        const mouse = input && input.mouse ? input.mouse : null;
        let deltaX = 0;
        let deltaY = 0;

        if (mouseEnabled && mouse && (!requireLock || mouse.locked === true)) {
            deltaX += (this._coerceNumber(mouse.dx, 0) * mouseSensitivity);
            deltaY += (this._coerceNumber(mouse.dy, 0) * mouseSensitivity);
        }

        if (stickEnabled) {
            const dt = typeof runtime.getDeltaTime === 'function' ? runtime.getDeltaTime() : (this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0 : 0);
            deltaX += this._applyDeadzone(lookX, deadzone) * stickSensitivity * Math.max(0, dt);
            deltaY += this._applyDeadzone(lookY, deadzone) * stickSensitivity * Math.max(0, dt);
        }

        if (invertX) deltaX = -deltaX;
        if (invertY) deltaY = -deltaY;

        state.yaw += deltaX;
        state.pitch -= deltaY;
        state.pitch = Math.max(lowerPitch, Math.min(upperPitch, state.pitch));

        if (pivotMesh && pivotMesh.rotation) {
            pivotMesh.rotation.order = 'YXZ';
            pivotMesh.rotation.y = state.yaw;
            if (!cameraMesh || cameraMesh === pivotMesh) {
                pivotMesh.rotation.x = state.pitch;
                if (Number.isFinite(pivotMesh.rotation.z)) pivotMesh.rotation.z = 0;
            }
        }

        if (cameraMesh && cameraMesh.rotation) {
            cameraMesh.rotation.order = 'YXZ';
            if (!pivotMesh || cameraMesh === pivotMesh) {
                cameraMesh.rotation.y = state.yaw;
            }
            cameraMesh.rotation.x = state.pitch;
            if (Number.isFinite(cameraMesh.rotation.z)) cameraMesh.rotation.z = 0;
        }

        if (targetMesh && typeof targetMesh.updateMatrixWorld === 'function') {
            targetMesh.updateMatrixWorld(true);
        }
        if (cameraMesh && cameraMesh !== targetMesh && typeof cameraMesh.updateMatrixWorld === 'function') {
            cameraMesh.updateMatrixWorld(true);
        }

        const collisionCameraMesh = cameraMesh || this._findCameraMeshInTargetHierarchy(pivotObject);
        const collisionApplied = this._applyCameraCollisionByTag({
            three: runtime.three || null,
            pivotObject,
            cameraObject,
            pivotMesh,
            cameraMesh: collisionCameraMesh,
            collisionTag,
            state
        });

        data.yaw = state.yaw;
        data.pitch = state.pitch;
        data.deltaX = deltaX;
        data.deltaY = deltaY;
        data.active = resetRequested || Math.abs(deltaX) > 0.000001 || Math.abs(deltaY) > 0.000001;
        data.collision = !!collisionApplied;

        if (!runtime.skipFollow) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleMouseOver(node, runtime) {
        runtime.calculateMouseResult(node);
        return { handled: true, stop: true };
    }

    _handleGetScreenPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const screenPosition = runtime.getScreenPositionForTarget(target);
        const data = this._ensureNodeData(node);
        data.x = screenPosition ? screenPosition.x : 0;
        data.y = screenPosition ? screenPosition.y : 0;
        return { handled: true, stop: true };
    }

    _handleOnScreen(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const checkType = runtime.resolveData(node, 'checkType');
        const mode = runtime.resolveData(node, 'mode');
        const data = this._ensureNodeData(node);
        data.output = runtime.isTargetOnScreen(target, checkType, mode);
        return { handled: true, stop: true };
    }

    _handleGetMousePosition(node) {
        const edge = this._getEdgeApi();
        const mousePos = edge ? edge.getMousePosition() : { x: 0, y: 0 };
        const data = this._ensureNodeData(node);
        data.x = Number(mousePos && mousePos.x) || 0;
        data.y = Number(mousePos && mousePos.y) || 0;
        return { handled: true, stop: false };
    }

    _handleSetCursorVisible(node, runtime) {
        const edge = this._getEdgeApi();
        const visible = runtime.resolveData(node, 'visible');
        if (edge) edge.setCursorVisible(!!visible);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetCursor(node, runtime) {
        const edge = this._getEdgeApi();
        const texturePath = runtime.resolveData(node, 'texture');
        if (edge) edge.setCursor(texturePath);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetMousePosition(node, runtime) {
        const edge = this._getEdgeApi();
        const x = Number(runtime.resolveData(node, 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'y')) || 0;
        if (edge) edge.setMousePosition(x, y);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-key') return this._handleKey(node, runtime);
        if (node.type === 'EDGE-on-input') return this._handleOnInput(node, runtime);
        if (node.type === 'EDGE-mouse') return this._handleMouse(node, runtime);
        if (node.type === 'EDGE-mouse-look') return this._handleMouseLook(node, runtime);
        if (node.type === 'EDGE-mouse-over') return this._handleMouseOver(node, runtime);
        if (node.type === 'EDGE-get-screen-position') return this._handleGetScreenPosition(node, runtime);
        if (node.type === 'EDGE-on-screen') return this._handleOnScreen(node, runtime);
        if (node.type === 'EDGE-get-mouse-position') return this._handleGetMousePosition(node);
        if (node.type === 'EDGE-set-cursor-visible') return this._handleSetCursorVisible(node, runtime);
        if (node.type === 'EDGE-set-cursor') return this._handleSetCursor(node, runtime);
        if (node.type === 'EDGE-set-mouse-position') return this._handleSetMousePosition(node, runtime);

        return { handled: false, stop: false };
    }
}
