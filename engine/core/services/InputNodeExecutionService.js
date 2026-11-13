import { getCameraCollisionService } from "./CameraCollisionService.js?v=3";

export class InputNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeApi() {
        return this.engine && this.engine.logic ? this.engine.logic : null;
    }

    _getGuiApi() {
        return this._getEdgeApi()?.gui || null;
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

    _applyCameraCollisionByTag(options = {}) {
        const THREERef = options.three || null;
        if (!THREERef || typeof THREERef.Vector3 !== 'function') return false;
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

        const correctedWorldPos = desiredCameraPos.clone();
        const collisionService = getCameraCollisionService(this.engine, THREERef);
        const collided = collisionService.resolve({
            originPosition: fromPos,
            targetPosition: correctedWorldPos,
            cameraMesh,
            collisionTag,
            collisionDistance: options.collisionDistance,
            excludedObjects: [options.pivotObject, options.cameraObject]
        });
        if (collided) this._setWorldPosition(cameraMesh, correctedWorldPos, THREERef);
        return collided;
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
        const startAngle = runtime.resolveData(node, 'startAngle');
        const setAngle = runtime.resolveData(node, '_setAngle');
        const collisionTag = String(runtime.resolveData(node, 'colTag') || '').trim();
        const collisionDistance = Math.max(0, this._coerceNumber(runtime.resolveData(node, 'collisionDistance'), 0.3));
        const lowerPitch = Math.min(minPitch, maxPitch);
        const upperPitch = Math.max(minPitch, maxPitch);

        const stateKey = '_mouseLookState';
        const currentTargetId = `${this._getTargetId(pivotObject)}::${this._getTargetId(cameraObject)}`;
        const startAngleIsSequence = Array.isArray(startAngle);
        const startAngleValues = startAngle && typeof startAngle === 'object'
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
        const setAngleIsSequence = Array.isArray(setAngle);
        const setAngleValues = setAngle && typeof setAngle === 'object'
            ? [
                Number(setAngleIsSequence ? setAngle[0] : setAngle.x),
                Number(setAngleIsSequence ? setAngle[1] : setAngle.y),
                Number(setAngleIsSequence ? setAngle[2] : setAngle.z)
            ]
            : [];
        const hasSetAngle = setAngleValues.length === 3
            && setAngleValues.every((value) => Number.isFinite(value));
        let state = data[stateKey];
        const startAngleChanged = !!startAngleSignature && state?.startAngleSignature !== startAngleSignature;
        if (!state || typeof state !== 'object' || state.targetId !== currentTargetId || resetRequested || startAngleChanged || hasSetAngle) {
            const yawSource = pivotMesh || cameraMesh;
            const pitchSource = (pivotMesh && cameraMesh && pivotMesh !== cameraMesh) ? cameraMesh : (targetMesh || cameraMesh);
            const initialPitch = this._coerceNumber(pitchSource && pitchSource.rotation && pitchSource.rotation.x, 0);
            const initialYaw = this._coerceNumber(yawSource && yawSource.rotation && yawSource.rotation.y, 0);
            const degreesToRadians = Math.PI / 180;
            const configuredPitchDegrees = hasSetAngle ? setAngleValues[0] : startAngleValues[0];
            const configuredYawDegrees = hasSetAngle ? setAngleValues[1] : startAngleValues[1];
            const configuredRollDegrees = hasSetAngle ? setAngleValues[2] : startAngleValues[2];
            state = {
                targetId: currentTargetId,
                yaw: Number.isFinite(configuredYawDegrees) ? configuredYawDegrees * degreesToRadians : initialYaw,
                pitch: Number.isFinite(configuredPitchDegrees) ? configuredPitchDegrees * degreesToRadians : initialPitch,
                roll: Number.isFinite(configuredRollDegrees) ? configuredRollDegrees * degreesToRadians : 0,
                startAngleSignature
            };
            data[stateKey] = state;
        }
        if (!Number.isFinite(Number(state.roll))) state.roll = 0;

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
                if (Number.isFinite(pivotMesh.rotation.z)) pivotMesh.rotation.z = state.roll;
            }
        }

        if (cameraMesh && cameraMesh.rotation) {
            cameraMesh.rotation.order = 'YXZ';
            if (!pivotMesh || cameraMesh === pivotMesh) {
                cameraMesh.rotation.y = state.yaw;
            }
            cameraMesh.rotation.x = state.pitch;
            if (Number.isFinite(cameraMesh.rotation.z)) cameraMesh.rotation.z = state.roll;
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
            collisionDistance,
            state
        });

        data.yaw = state.yaw;
        data.pitch = state.pitch;
        data.roll = state.roll;
        data.deltaX = deltaX;
        data.deltaY = deltaY;
        data.active = resetRequested || Math.abs(deltaX) > 0.000001 || Math.abs(deltaY) > 0.000001;
        data.collision = !!collisionApplied;

        if (!runtime.skipFollow) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    applyMouseLook(pivotObject, cameraObject = null, options = {}, stateData = {}, THREERef = null) {
        if (!pivotObject && !cameraObject) return null;

        const data = {
            ...(options && typeof options === 'object' ? options : {}),
            _mouseLookState: stateData && stateData._mouseLookState
        };
        const node = { type: 'EDGE-mouse-look', data };
        const runtime = {
            skipFollow: true,
            three: THREERef,
            resolveData: (targetNode, fieldId) => targetNode.data[fieldId],
            resolveTargetFromInput: (_targetNode, fieldId) => (
                fieldId === 'camera' ? cameraObject : pivotObject
            ),
            getDeltaTime: () => Math.max(0, Number(this.engine?.time?.deltaTime) || 0),
            followExec: () => {}
        };

        this._handleMouseLook(node, runtime);
        if (stateData && typeof stateData === 'object') {
            stateData._mouseLookState = data._mouseLookState;
        }
        return {
            yaw: Number(data.yaw) || 0,
            pitch: Number(data.pitch) || 0,
            roll: Number(data.roll) || 0,
            deltaX: Number(data.deltaX) || 0,
            deltaY: Number(data.deltaY) || 0,
            active: data.active === true,
            collision: data.collision === true
        };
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

    _handleGetNormalizedScreenPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const position = this._getEdgeApi()?.getNormalizedScreenPosition(target);
        const data = this._ensureNodeData(node);
        data.x = position ? position.x : 0;
        data.y = position ? position.y : 0;
        return { handled: true, stop: true };
    }

    _handleSetNormalizedScreenPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const x = runtime.resolveData(node, 'x');
        const y = runtime.resolveData(node, 'y');
        this._getEdgeApi()?.setNormalizedScreenPosition(target, x, y);
        runtime.followExec('execOut');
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
        const gui = this._getGuiApi();
        const mousePos = gui ? gui.getMousePosition() : { x: 0, y: 0 };
        const data = this._ensureNodeData(node);
        data.x = Number(mousePos && mousePos.x) || 0;
        data.y = Number(mousePos && mousePos.y) || 0;
        return { handled: true, stop: false };
    }

    _handleSetCursorVisible(node, runtime) {
        const gui = this._getGuiApi();
        const visible = runtime.resolveData(node, 'visible');
        if (gui) gui.setCursorVisible(this._coerceBoolean(visible));
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetCursor(node, runtime) {
        const gui = this._getGuiApi();
        const texturePath = runtime.resolveData(node, 'texture');
        if (gui) gui.setCursor(texturePath);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetMousePosition(node, runtime) {
        const gui = this._getGuiApi();
        const x = Number(runtime.resolveData(node, 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'y')) || 0;
        if (gui) gui.setMousePosition(x, y);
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
        if (node.type === 'EDGE-get-normalized-screen-position') return this._handleGetNormalizedScreenPosition(node, runtime);
        if (node.type === 'EDGE-set-normalized-screen-position') return this._handleSetNormalizedScreenPosition(node, runtime);
        if (node.type === 'EDGE-on-screen') return this._handleOnScreen(node, runtime);
        if (node.type === 'EDGE-get-mouse-position') return this._handleGetMousePosition(node);
        if (node.type === 'EDGE-set-cursor-visible') return this._handleSetCursorVisible(node, runtime);
        if (node.type === 'EDGE-set-cursor') return this._handleSetCursor(node, runtime);
        if (node.type === 'EDGE-set-mouse-position') return this._handleSetMousePosition(node, runtime);

        return { handled: false, stop: false };
    }
}
