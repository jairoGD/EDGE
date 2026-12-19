
import * as THREE from 'three';
import { SceneObject } from './SceneObject.js?v=19';
import { normalizeFisheyeResolution } from './camera/fisheyeResolution.js?v=1';

export class Camera extends SceneObject {
    constructor(name = 'Camera', uuid = null) {
        super();
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'Camera';
        this.invisible = false;
        this.editorUnpickable = false;
        this.meshPath = null;
        this.materialSlots = [];
        this._showFOV = false;
        this.lockViewToCamera = false;
        this._projectionType = 'perspective';
        this._orthographicSize = 10;
        this._perspectiveFov = 75;
        this._perspectiveFocalLength = null;
        this._cameraZoom = 1;
        this._fisheyeFov = 180;
        this._fisheyeZoom = 1;
        this._fisheyeEdgeFeather = 0.015;
        this._fisheyeResolution = 512;
        this._editorHelperCamera = null;
        this._editorViewportSuppressed = false;
        this._editorViewportHideDistance = 1.0;
        this._editorPilotViewSuppressed = false;

        this._fixedAspect = false;
        this._resolutionWidth = 1920; // Fallback
        this._resolutionHeight = 1080; // Fallback

        // Try to inherit from Game Controller if available
        if (typeof window !== 'undefined' && window.gcData && window.gcData.windowWidth && window.gcData.windowHeight) {
            this.resolutionWidth = window.gcData.windowWidth;
            this.resolutionHeight = window.gcData.windowHeight;
        }

        // Parent-child hierarchy
        this.parent = null;
        this.parentBoneName = null;
        this.children = [];

        // Main Container (Invisible)
        this.mesh = new THREE.Group();
        this.mesh.userData.gameObject = this; // Link back

        // Internal Component
        this.cameraComponent = null;
        this._assignCameraComponent(this._createCameraComponent(this._projectionType), false);
        this._perspectiveFocalLength = this.cameraComponent.getFocalLength();

        // Editor visual representation
        if (window.engineRef && window.engineRef.isEditorMode) {
            this._refreshEditorHelper();

            // Selection Proxy: Invisible box to make clicking easier
            const proxyGeo = new THREE.BoxGeometry(0.6, 0.6, 1.2);
            const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
            this.pickingProxy = new THREE.Mesh(proxyGeo, proxyMat);
            this.pickingProxy.userData.isHelper = true;
            this.pickingProxy.layers.set(1); // GIZMO_LAYER
            this.mesh.add(this.pickingProxy);
        }

        // Default Transform (managed by getters/setters below)

        // Tag System
        this.tags = [];

        // Scripts System
        this.scripts = []; // { path, enabled, instance, state, _started }

        // Variable System (Blender-style)
        this.vars = []; // { name, type, value }
    }

    _normalizeProjectionType(value) {
        if (value === 1) return 'orthographic';
        if (value === 2) return 'fisheye';
        if (value === 0) return 'perspective';

        const normalizedValue = String(value ?? '')
            .trim()
            .toLowerCase()
            .replace(/[\s_-]+/g, '');
        if (normalizedValue === '1' || normalizedValue === 'orthographic' || normalizedValue === 'ortho') {
            return 'orthographic';
        }
        if (normalizedValue === '2' || normalizedValue === 'fisheye' || normalizedValue === 'fish') {
            return 'fisheye';
        }
        return 'perspective';
    }

    _getTargetAspect(fallback = 1) {
        if (this.fixedAspect && this.resolutionHeight) {
            return this.resolutionWidth / this.resolutionHeight;
        }
        if (this.cameraComponent && this.cameraComponent.isOrthographicCamera) {
            const height = this.cameraComponent.top - this.cameraComponent.bottom;
            if (height !== 0) {
                return (this.cameraComponent.right - this.cameraComponent.left) / height;
            }
        }
        if (this.cameraComponent && Number.isFinite(this.cameraComponent.aspect) && this.cameraComponent.aspect > 0) {
            return this.cameraComponent.aspect;
        }
        return fallback;
    }

    _createCameraComponent(type, options = {}) {
        const normalizedType = this._normalizeProjectionType(type);
        const aspect = Number.isFinite(options.aspect) && options.aspect > 0
            ? options.aspect
            : this._getTargetAspect(1);
        const near = Number.isFinite(options.near) ? options.near : 0.1;
        const far = Number.isFinite(options.far) ? options.far : 1000;
        let camera = null;

        if (normalizedType === 'orthographic') {
            const halfHeight = Math.max(0.01, this._orthographicSize * 0.5);
            const halfWidth = halfHeight * aspect;
            camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, near, far);
        } else {
            const fov = Number.isFinite(this._perspectiveFov) ? this._perspectiveFov : 75;
            camera = new THREE.PerspectiveCamera(fov, aspect, near, far);
            if (Number.isFinite(this._perspectiveFocalLength) && this._perspectiveFocalLength > 0) {
                camera.setFocalLength(this._perspectiveFocalLength);
            }
        }

        camera.zoom = Number.isFinite(this._cameraZoom) && this._cameraZoom > 0
            ? this._cameraZoom
            : 1;
        camera.updateProjectionMatrix();
        camera.rotation.y = Math.PI; // Flip to look at +Z
        camera.userData.gameObject = this;
        return camera;
    }

    _refreshEditorHelper() {
        const wasVisible = this.editorHelper ? this.editorHelper.visible : true;

        if (this.editorHelper && this.editorHelper.parent) {
            this.editorHelper.parent.remove(this.editorHelper);
        }

        this.editorHelper = null;

        if (!window.engineRef || !window.engineRef.isEditorMode || !this.cameraComponent) {
            return;
        }

        const helperCamera = this._getEditorHelperCamera();
        this.editorHelper = new THREE.CameraHelper(helperCamera);
        this.editorHelper.matrix = this.cameraComponent.matrixWorld;
        this.editorHelper.visible = wasVisible;
        this.editorHelper.frustumVisible = this.showFOV;
        this.editorHelper.userData.isHelper = true;
        this.editorHelper.userData.gameObject = this;
        this.editorHelper.traverse((node) => {
            node.layers.set(1);
        });
        this._updateEditorHelper();

        if (window.engineRef.scene) {
            window.engineRef.scene.add(this.editorHelper);
        }
        this._applyEditorViewportSuppression();
    }

    _shouldUseStableOrthographicHelper() {
        return this._projectionType === 'orthographic' && !this._showFOV;
    }

    _getEditorHelperCamera() {
        if (!this._shouldUseStableOrthographicHelper()) {
            this._editorHelperCamera = this.cameraComponent;
            return this.cameraComponent;
        }

        if (!this._editorHelperCamera || !this._editorHelperCamera.isPerspectiveCamera) {
            const aspect = this._getTargetAspect(1);
            this._editorHelperCamera = new THREE.PerspectiveCamera(this._perspectiveFov || 50, aspect, this.near, this.far);
            this._editorHelperCamera.matrixAutoUpdate = false;
            this._editorHelperCamera.userData.gameObject = this;
        }

        return this._editorHelperCamera;
    }

    _syncEditorHelperCamera() {
        if (!this._editorHelperCamera || this._editorHelperCamera === this.cameraComponent || !this.cameraComponent) {
            return;
        }

        const helperCamera = this._editorHelperCamera;
        const sourceCamera = this.cameraComponent;
        const aspect = this._getTargetAspect(1);

        helperCamera.near = sourceCamera.near;
        helperCamera.far = sourceCamera.far;
        helperCamera.aspect = aspect;
        helperCamera.fov = this._perspectiveFov || helperCamera.fov || 50;
        helperCamera.updateProjectionMatrix();

        sourceCamera.updateMatrixWorld(true);
        helperCamera.matrixWorld.copy(sourceCamera.matrixWorld);
        helperCamera.matrixWorldInverse.copy(sourceCamera.matrixWorldInverse);
    }

    _updateEditorHelper() {
        if (!this.editorHelper) return;
        this._syncEditorHelperCamera();
        this.editorHelper.frustumVisible = this.showFOV;
        this._applyEditorViewportSuppression();
        this.editorHelper.update();
    }

    _applyEditorViewportSuppression() {
        const shouldHide = this._editorViewportSuppressed || this._editorPilotViewSuppressed;
        if (this.editorHelper) {
            this.editorHelper.visible = !shouldHide;
        }
        if (this.pickingProxy) {
            this.pickingProxy.visible = !shouldHide;
        }
    }

    updateEditorViewportSuppression(engine) {
        if (!engine || !engine.isEditorMode || !engine.camera || !this.mesh) {
            if (this._editorViewportSuppressed) {
                this._editorViewportSuppressed = false;
                this._applyEditorViewportSuppression();
            }
            return;
        }

        this.mesh.updateMatrixWorld(true);
        const sceneCameraPosition = this.mesh.getWorldPosition(
            this._editorViewportSceneCameraPosition || (this._editorViewportSceneCameraPosition = new THREE.Vector3())
        );
        const editorCameraPosition = engine.camera.position;
        const hideDistance = Math.max(0.05, Number(this._editorViewportHideDistance) || 1.0);
        const shouldSuppress = sceneCameraPosition.distanceToSquared(editorCameraPosition) <= (hideDistance * hideDistance);

        if (this._editorViewportSuppressed === shouldSuppress) return;

        this._editorViewportSuppressed = shouldSuppress;
        this._applyEditorViewportSuppression();
    }

    setEditorPilotViewSuppressed(value) {
        const shouldSuppress = value === true;
        if (this._editorPilotViewSuppressed === shouldSuppress) return;
        this._editorPilotViewSuppressed = shouldSuppress;
        this._applyEditorViewportSuppression();
    }

    _assignCameraComponent(nextCamera, refreshHelper = true) {
        const previousCamera = this.cameraComponent;
        const engine = typeof window !== 'undefined' ? window.engineRef : null;
        const wasActiveCamera = !!(engine && previousCamera && engine.camera === previousCamera);

        if (previousCamera) {
            nextCamera.position.copy(previousCamera.position);
            nextCamera.quaternion.copy(previousCamera.quaternion);
            nextCamera.scale.copy(previousCamera.scale);
            this.mesh.remove(previousCamera);
        }

        this.cameraComponent = nextCamera;
        this.mesh.add(nextCamera);

        if (wasActiveCamera) {
            engine.camera = nextCamera;
            if (typeof engine._syncActiveCameraDependencies === 'function') {
                engine._syncActiveCameraDependencies();
            }
            if (engine.postProcessComposer && engine.postProcessRenderPass
                && typeof engine._rebuildPostProcessPassChain === 'function') {
                engine._rebuildPostProcessPassChain();
            }
            if (typeof engine.onResize === 'function') {
                engine.onResize();
            }
        }

        if (refreshHelper) {
            this._refreshEditorHelper();
        }
    }

    applyProjectionAspect(aspect) {
        const targetAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : this._getTargetAspect(1);
        if (!this.cameraComponent) return;

        if (this.cameraComponent.isOrthographicCamera) {
            const halfHeight = Math.max(0.01, this._orthographicSize * 0.5);
            const halfWidth = halfHeight * targetAspect;
            this.cameraComponent.left = -halfWidth;
            this.cameraComponent.right = halfWidth;
            this.cameraComponent.top = halfHeight;
            this.cameraComponent.bottom = -halfHeight;
        } else {
            this.cameraComponent.aspect = targetAspect;
        }

        this.cameraComponent.updateProjectionMatrix();
        this._updateEditorHelper();
    }

    captureProjectionState() {
        if (!this.cameraComponent) return null;

        if (this.cameraComponent.isOrthographicCamera) {
            return {
                type: 'orthographic',
                left: this.cameraComponent.left,
                right: this.cameraComponent.right,
                top: this.cameraComponent.top,
                bottom: this.cameraComponent.bottom
            };
        }

        return {
            type: 'perspective',
            aspect: this.cameraComponent.aspect
        };
    }

    restoreProjectionState(state) {
        if (!this.cameraComponent || !state) return;

        if (this.cameraComponent.isOrthographicCamera && state.type === 'orthographic') {
            this.cameraComponent.left = state.left;
            this.cameraComponent.right = state.right;
            this.cameraComponent.top = state.top;
            this.cameraComponent.bottom = state.bottom;
            this.cameraComponent.updateProjectionMatrix();
            this._updateEditorHelper();
            return;
        }

        if (this.cameraComponent.isPerspectiveCamera && state.type === 'perspective' && Number.isFinite(state.aspect) && state.aspect > 0) {
            this.cameraComponent.aspect = state.aspect;
            this.cameraComponent.updateProjectionMatrix();
            this._updateEditorHelper();
            return;
        }

        this.applyProjectionAspect(this._getTargetAspect(1));
    }

    // --- TRANSFORM ACCESSORS ---
    // --- SCRIPTING ---
    addScript(path, assetId = '') {
        const script = {
            path: path,
            assetId: assetId || '',
            enabled: true,
            functionName: '',
            executionMode: 'Start',
            instance: null,
            state: {},
            _started: false
        };
        this.scripts.push(script);
        return script;
    }

    removeScript(path, scriptIndex = -1) {
        const index = Number.isInteger(scriptIndex) && scriptIndex >= 0 && scriptIndex < this.scripts.length
            ? scriptIndex
            : this.scripts.findIndex(s => s.path === path);
        if (index > -1) {
            const script = this.scripts[index];
            if (!script.functionName && script.instance && script.instance.onDestroy) {
                try {
                    script.instance.onDestroy({ gameObject: this, state: script.state });
                } catch (e) {
                    console.error(`Error in onDestroy for ${script.path}:`, e);
                }
            }
            this.scripts.splice(index, 1);
        }
    }

    get position() { return this.mesh.position; }
    set position(v) { if (v && v.isVector3) this.mesh.position.copy(v); else if (v) this.mesh.position.set(v.x || 0, v.y || 0, v.z || 0); }

    get rotation() { return this.mesh.rotation; }
    set rotation(v) { if (v && (v.isEuler || v.isQuaternion)) this.mesh.rotation.copy(v); else if (v) this.mesh.rotation.set(v.x || 0, v.y || 0, v.z || 0); }

    get scale() { return this.mesh.scale; }
    set scale(v) { if (v && v.isVector3) this.mesh.scale.copy(v); else if (v) this.mesh.scale.set(v.x || 1, v.y || 1, v.z || 1); }

    get projectionType() { return this._projectionType; }
    set projectionType(value) {
        const normalizedType = this._normalizeProjectionType(value);
        if (this._projectionType === normalizedType && this.cameraComponent) return;

        const previousCamera = this.cameraComponent;
        if (previousCamera && previousCamera.isPerspectiveCamera) {
            this._perspectiveFov = previousCamera.fov;
            this._perspectiveFocalLength = previousCamera.getFocalLength();
        }
        if (previousCamera && Number.isFinite(previousCamera.zoom) && previousCamera.zoom > 0) {
            this._cameraZoom = previousCamera.zoom;
        }

        const nextCamera = this._createCameraComponent(normalizedType, {
            near: previousCamera ? previousCamera.near : 0.1,
            far: previousCamera ? previousCamera.far : 1000,
            aspect: previousCamera ? this.aspect : this._getTargetAspect(1)
        });

        this._projectionType = normalizedType;
        this._assignCameraComponent(nextCamera);
        this.applyProjectionAspect(this.aspect);
    }

    // Script-facing projection property. The getter always returns the canonical
    // string while the setter also accepts 0 = perspective, 1 = orthographic,
    // and 2 = fisheye.
    get projection() { return this._projectionType; }
    set projection(value) { this.projectionType = value; }

    get orthographicSize() { return this._orthographicSize; }
    set orthographicSize(value) {
        const parsedValue = Number(value);
        const nextValue = Number.isFinite(parsedValue) ? Math.max(0.01, parsedValue) : this._orthographicSize;
        this._orthographicSize = nextValue;
        if (this.cameraComponent && this.cameraComponent.isOrthographicCamera) {
            this.applyProjectionAspect(this.aspect);
        }
    }

    get fisheyeFov() { return this._fisheyeFov; }
    set fisheyeFov(value) {
        if (!Number.isFinite(Number(value))) return;
        this._fisheyeFov = THREE.MathUtils.clamp(Number(value), 30, 360);
    }

    get fisheyeZoom() { return this._fisheyeZoom; }
    set fisheyeZoom(value) {
        if (!Number.isFinite(Number(value))) return;
        this._fisheyeZoom = THREE.MathUtils.clamp(Number(value), 0.1, 4);
    }

    get fisheyeEdgeFeather() { return this._fisheyeEdgeFeather; }
    set fisheyeEdgeFeather(value) {
        if (!Number.isFinite(Number(value))) return;
        this._fisheyeEdgeFeather = THREE.MathUtils.clamp(Number(value), 0, 0.25);
    }

    get fisheyeResolution() { return this._fisheyeResolution; }
    set fisheyeResolution(value) {
        this._fisheyeResolution = normalizeFisheyeResolution(value);
    }

    // Properties
    get fov() {
        if (this.cameraComponent && this.cameraComponent.isPerspectiveCamera) {
            return this.cameraComponent.fov;
        }
        return this._perspectiveFov;
    }
    set fov(v) {
        const nextValue = Number(v);
        if (!Number.isFinite(nextValue)) return;
        this._perspectiveFov = THREE.MathUtils.clamp(nextValue, 1, 179);
        if (this.cameraComponent && this.cameraComponent.isPerspectiveCamera) {
            this.cameraComponent.fov = this._perspectiveFov;
            this.cameraComponent.updateProjectionMatrix();
            this._updateEditorHelper();
        }
    }

    get aspect() {
        if (this.fixedAspect) return this.resolutionWidth / this.resolutionHeight;
        if (this.cameraComponent && this.cameraComponent.isOrthographicCamera) {
            const height = this.cameraComponent.top - this.cameraComponent.bottom;
            return height !== 0 ? (this.cameraComponent.right - this.cameraComponent.left) / height : 1;
        }
        return this.cameraComponent ? this.cameraComponent.aspect : 1;
    }
    set aspect(v) {
        this.applyProjectionAspect(v);
    }

    get fixedAspect() { return this._fixedAspect; }
    set fixedAspect(value) {
        this._fixedAspect = value === true;
        if (this.cameraComponent) this.applyProjectionAspect(this._getTargetAspect(this.aspect));
    }

    get resolutionWidth() { return this._resolutionWidth; }
    set resolutionWidth(value) {
        const nextValue = Number(value);
        if (!Number.isFinite(nextValue) || nextValue <= 0) return;
        this._resolutionWidth = nextValue;
        if (this._fixedAspect && this.cameraComponent) {
            this.applyProjectionAspect(this._getTargetAspect(1));
        }
    }

    get resolutionHeight() { return this._resolutionHeight; }
    set resolutionHeight(value) {
        const nextValue = Number(value);
        if (!Number.isFinite(nextValue) || nextValue <= 0) return;
        this._resolutionHeight = nextValue;
        if (this._fixedAspect && this.cameraComponent) {
            this.applyProjectionAspect(this._getTargetAspect(1));
        }
    }

    get zoom() {
        if (this.cameraComponent && Number.isFinite(this.cameraComponent.zoom)) {
            return this.cameraComponent.zoom;
        }
        return this._cameraZoom;
    }
    set zoom(v) {
        const nextValue = Number(v);
        if (!Number.isFinite(nextValue) || nextValue <= 0) return;
        this._cameraZoom = nextValue;
        if (this.cameraComponent) {
            this.cameraComponent.zoom = nextValue;
            this.cameraComponent.updateProjectionMatrix();
            this._updateEditorHelper();
        }
    }

    get near() { return this.cameraComponent.near; }
    set near(v) {
        const nextValue = Number(v);
        if (!Number.isFinite(nextValue)) return;
        this.cameraComponent.near = nextValue;
        this.cameraComponent.updateProjectionMatrix();
        this._updateEditorHelper();
    }

    get far() { return this.cameraComponent.far; }
    set far(v) {
        const nextValue = Number(v);
        if (!Number.isFinite(nextValue)) return;
        this.cameraComponent.far = nextValue;
        this.cameraComponent.updateProjectionMatrix();
        this._updateEditorHelper();
    }

    get focalLength() {
        if (this.cameraComponent && this.cameraComponent.isPerspectiveCamera) {
            return this.cameraComponent.getFocalLength();
        }
        return this._perspectiveFocalLength;
    }
    set focalLength(v) {
        if (!Number.isFinite(v) || v <= 0) return;
        this._perspectiveFocalLength = v;
        if (this.cameraComponent && this.cameraComponent.isPerspectiveCamera) {
            this.cameraComponent.setFocalLength(v);
            this._perspectiveFov = this.cameraComponent.fov;
            this.cameraComponent.updateProjectionMatrix();
            this._updateEditorHelper();
        }
    }

    get showFOV() { return this._showFOV; }
    set showFOV(v) {
        this._showFOV = v;
        if (this._projectionType === 'orthographic') {
            this._refreshEditorHelper();
            return;
        }
        this._updateEditorHelper();
    }

    setPosition(x, y, z) {
        this.mesh.position.set(x, y, z);
    }

    setRotation(x, y, z) {
        this.mesh.rotation.set(x, y, z);
    }

    setScale(x, y, z) {
        this.mesh.scale.set(x, y, z);
    }

    addTag(tag) {
        if (!tag || this.tags.includes(tag)) return;
        this.tags.push(tag);
    }

    removeTag(tag) {
        const index = this.tags.indexOf(tag);
        if (index > -1) {
            this.tags.splice(index, 1);
        }
    }

    setParent(newParent) {
        if (this.parent) {
            const index = this.parent.children.indexOf(this);
            if (index > -1) {
                this.parent.children.splice(index, 1);
            }
            this.mesh.parent?.remove(this.mesh);
        }

        this.parent = newParent;
        if (newParent) {
            if (!newParent.children.includes(this)) newParent.children.push(this);
            const bone = this.parentBoneName && newParent.mesh.getObjectByName(this.parentBoneName);
            (bone || newParent.mesh).add(this.mesh);
        } else {
            if (window.engineRef && window.engineRef.scene) {
                window.engineRef.scene.add(this.mesh);
            }
        }
    }

    toJSON() {
        return {
            uuid: this.uuid,
            name: this.name,
            type: this.type,
            invisible: this.invisible,
            editorUnpickable: this.editorUnpickable,
            meshPath: this.meshPath,
            parentUUID: this.parent ? this.parent.uuid : null,
            parentBoneName: this.parentBoneName,
            projectionType: this.projectionType,
            orthographicSize: this.orthographicSize,
            fisheyeFov: this.fisheyeFov,
            fisheyeZoom: this.fisheyeZoom,
            fisheyeEdgeFeather: this.fisheyeEdgeFeather,
            fisheyeResolution: this.fisheyeResolution,
            focalLength: this.focalLength,
            fov: this.fov,
            zoom: this.zoom,
            aspect: this.aspect,
            fixedAspect: this.fixedAspect,
            resolutionWidth: this.resolutionWidth,
            resolutionHeight: this.resolutionHeight,
            near: this.near,
            far: this.far,
            showFOV: this.showFOV,
            lockViewToCamera: this.lockViewToCamera,
            tags: Array.isArray(this.tags) ? [...this.tags] : [],
            scripts: this.scripts.map(s => ({
                path: s.path,
                assetId: s.assetId || '',
                enabled: s.enabled,
                functionName: s.functionName || '',
                executionMode: s.executionMode || 'Start',
                state: s.state
            })),
            vars: this.vars.map(v => ({
                name: v.name,
                type: v.type,
                saveEnabled: !!v.saveEnabled,
                debugEnabled: !!v.debugEnabled,
                value: v.type === 'Object' && v.value && v.value.uuid ? { uuid: v.value.uuid, name: v.value.name } : v.value
            })),
            transform: {
                position: { x: this.position.x, y: this.position.y, z: this.position.z },
                rotation: { x: this.rotation.x, y: this.rotation.y, z: this.rotation.z },
                scale: { x: this.scale.x, y: this.scale.y, z: this.scale.z }
            }
        };
    }

    toPrefabJSON() {
        const data = this.toJSON();
        delete data.uuid;
        delete data.parentUUID;

        const serializeChildForPrefab = (child) => {
            if (!child) return null;
            if (typeof child.toPrefabJSON === 'function') return child.toPrefabJSON();
            if (typeof child.toJSON === 'function') {
                const childData = child.toJSON();
                delete childData.uuid;
                delete childData.parentUUID;
                if (Array.isArray(child.children) && child.children.length > 0) {
                    childData.children = child.children
                        .map(serializeChildForPrefab)
                        .filter(Boolean);
                }
                return childData;
            }
            return null;
        };

        if (this.children.length > 0) {
            data.children = this.children
                .map(serializeChildForPrefab)
                .filter(Boolean);
        }
        return data;
    }

    fromJSON(data) {
        this.uuid = data.uuid || this.uuid;
        this.parentBoneName = data.parentBoneName || null;
        this.invisible = data.invisible !== undefined ? data.invisible : false;
        this.editorUnpickable = data.editorUnpickable !== undefined ? data.editorUnpickable : false;
        this.name = data.name || this.name;

        if (data.projectionType !== undefined) this.projectionType = data.projectionType;
        if (data.orthographicSize !== undefined) this.orthographicSize = data.orthographicSize;
        if (data.fisheyeFov !== undefined) this.fisheyeFov = data.fisheyeFov;
        if (data.fisheyeZoom !== undefined) this.fisheyeZoom = data.fisheyeZoom;
        if (data.fisheyeEdgeFeather !== undefined) this.fisheyeEdgeFeather = data.fisheyeEdgeFeather;
        if (data.fisheyeResolution !== undefined) this.fisheyeResolution = data.fisheyeResolution;
        if (data.focalLength) this.focalLength = data.focalLength;
        if (data.fov !== undefined) this.fov = data.fov;
        if (data.zoom !== undefined) this.zoom = data.zoom;
        if (data.fixedAspect !== undefined) this.fixedAspect = data.fixedAspect;
        if (data.resolutionWidth !== undefined) this.resolutionWidth = data.resolutionWidth;
        if (data.resolutionHeight !== undefined) this.resolutionHeight = data.resolutionHeight;
        if (data.aspect !== undefined) this.aspect = data.aspect;
        if (data.near !== undefined) this.near = data.near;
        if (data.far !== undefined) this.far = data.far;
        if (data.showFOV !== undefined) this.showFOV = data.showFOV;
        this.lockViewToCamera = data.lockViewToCamera === true;
        if (data.tags) this.tags = Array.isArray(data.tags) ? [...data.tags] : [];

        if (data.scripts) {
            this.scripts = data.scripts.map(s => ({
                path: s.path,
                assetId: s.assetId || '',
                enabled: s.enabled !== undefined ? s.enabled : true,
                functionName: s.functionName || '',
                executionMode: s.executionMode || 'Start',
                instance: null,
                state: s.state || {},
                _started: false
            }));
        }

        if (data.vars) {
            this.vars = data.vars.map(v => ({
                name: v.name,
                type: v.type,
                value: v.value,
                saveEnabled: !!v.saveEnabled,
                debugEnabled: !!v.debugEnabled
            }));
        }

        if (data.transform) {
            if (data.transform.position) this.setPosition(data.transform.position.x, data.transform.position.y, data.transform.position.z);
            if (data.transform.rotation) this.setRotation(data.transform.rotation.x, data.transform.rotation.y, data.transform.rotation.z);
            if (data.transform.scale) this.setScale(data.transform.scale.x, data.transform.scale.y, data.transform.scale.z);
        }
    }

    onRemove() {
        if (this.editorHelper && this.editorHelper.parent) {
            this.editorHelper.parent.remove(this.editorHelper);
        }
    }
}
