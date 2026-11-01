
import * as THREE from 'three';
import { SceneObject } from './SceneObject.js?v=19';
import { normalizeDirectionalShadowResolution } from './DirectionalShadowResolution.js';

export class DirectionalLight extends SceneObject {
    constructor(name = 'Directional Light', uuid = null) {
        super();
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'DirectionalLight';
        this.invisible = false;
        this.editorUnpickable = false;
        this.meshPath = null;
        this.materialSlots = [];

        // Parent-child hierarchy
        this.parent = null;
        this.children = [];

        // Main Container Mesh (Invisible container)
        this.mesh = new THREE.Group();
        this.mesh.userData.gameObject = this;

        this._baseIntensity = 3.0;
        this._atmosphericIntensityMultiplier = 1.0;
        this.sunComponent = new THREE.DirectionalLight(0xffffff, 3.0);
        this.sunComponent.position.set(0, 0, 0);
        this.sunComponent.castShadow = false;

        this.sunComponent.shadow.camera.left = -50;
        this.sunComponent.shadow.camera.right = 50;
        this.sunComponent.shadow.camera.top = 50;
        this.sunComponent.shadow.camera.bottom = -50;
        this.sunComponent.shadow.camera.near = 0.5;
        this.sunComponent.shadow.camera.far = 500;
        this.sunComponent.shadow.mapSize.width = 2048;
        this.sunComponent.shadow.mapSize.height = 2048;
        this.sunComponent.shadow.bias = 0.0001;
        this.sunComponent.shadow.normalBias = 0.02;
        this.sunComponent.shadow.radius = 1;
        this._castShadowEnabled = false;
        this.useCSM = true;
        this.shadowDistance = 25;
        this.shadowCascades = 3;
        this.shadowCascadeLambda = 0.65;
        this.shadowCascadeResolutionScale = 0.5;
        this.shadowCascadeBlend = 0.1;
        this.shadowFade = 0.1;
        this.shadowStabilize = true;
        this.shadowFarSoftness = 1.5;
        this.shadowFilterSamples = 5;
        this.shadowCasterMargin = 50;
        this.shadowStaticCache = true;
        this.shadowCasterCulling = true;
        this.shadowMapType = 'pcf';

        this.sunComponent.target.position.set(0, -1, 0);

        this.mesh.add(this.sunComponent);
        this.mesh.add(this.sunComponent.target);

        if (window.engineRef && window.engineRef.isEditorMode && !window.engineRef.isPlaying) {
            this.editorHelper = new THREE.DirectionalLightHelper(this.sunComponent, 1);
            this.editorHelper.userData.isHelper = true;
            this.editorHelper.userData.gameObject = this;
            this.editorHelper.traverse(node => { node.layers.set(1); });
            if (window.engineRef.scene) window.engineRef.scene.add(this.editorHelper);

            const proxyGeo = new THREE.SphereGeometry(0.5, 8, 8);
            const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
            this.pickingProxy = new THREE.Mesh(proxyGeo, proxyMat);
            this.pickingProxy.userData.isHelper = true;
            this.pickingProxy.layers.set(1);
            this.mesh.add(this.pickingProxy);
        }

        this.tags = [];
        this.scripts = []; // Scripts support
        this.vars = [];    // Variables support
    }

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

    setPosition(x, y, z) { this.mesh.position.set(x, y, z); }
    setRotation(x, y, z) { this.mesh.rotation.set(x, y, z); }
    setScale(x, y, z) { this.mesh.scale.set(x, y, z); }

    addTag(tag) { if (!tag || this.tags.includes(tag)) return; this.tags.push(tag); }
    removeTag(tag) { const index = this.tags.indexOf(tag); if (index > -1) this.tags.splice(index, 1); }

    setParent(newParent) {
        if (this.parent) {
            const index = this.parent.children.indexOf(this);
            if (index > -1) this.parent.children.splice(index, 1);
            this.parent.mesh.remove(this.mesh);
        }
        this.parent = newParent;
        if (newParent) {
            newParent.children.push(this);
            newParent.mesh.add(this.mesh);
        } else if (window.engineRef && window.engineRef.scene) {
            window.engineRef.scene.add(this.mesh);
        }
    }

    get intensity() { return this._baseIntensity; }
    set intensity(v) {
        const numeric = Number(v);
        this._baseIntensity = Number.isFinite(numeric) ? numeric : 0;
        this.sunComponent.intensity = this._baseIntensity * this._atmosphericIntensityMultiplier;
    }
    setAtmosphericIntensityMultiplier(value) {
        const numeric = Number(value);
        this._atmosphericIntensityMultiplier = Number.isFinite(numeric) ? Math.max(0, numeric) : 1;
        this.sunComponent.intensity = this._baseIntensity * this._atmosphericIntensityMultiplier;
    }
    clearAtmosphericIntensityMultiplier() {
        this._atmosphericIntensityMultiplier = 1;
        this.sunComponent.intensity = this._baseIntensity;
    }
    get color() { return this.sunComponent.color.getHex(); }
    set color(hex) { this.sunComponent.color.setHex(hex); }
    get enabled() { return this.sunComponent.visible; }
    set enabled(v) { this.sunComponent.visible = v; }
    bindEngine(engine) {
        super.bindEngine(engine);
        // A light may have loaded its shadow setting before it joined the scene.
        this.castShadow = this._castShadowEnabled;
        return this;
    }
    canCastShadow() {
        return !this._engine?.gameObjects?.some((light) =>
            light !== this && light.type === 'DirectionalLight' && light.castShadow === true
        );
    }
    get castShadow() { return this._castShadowEnabled; }
    set castShadow(v) {
        this._castShadowEnabled = !!v && this.canCastShadow();
        this.sunComponent.castShadow = this.useCSM ? false : this._castShadowEnabled;
    }
    get shadowBias() { return this.sunComponent.shadow.bias; }
    set shadowBias(v) { this.sunComponent.shadow.bias = v; }
    get shadowNormalBias() { return this.sunComponent.shadow.normalBias; }
    set shadowNormalBias(v) { this.sunComponent.shadow.normalBias = Math.max(0, Number(v) || 0); }
    get shadowRadius() { return this.sunComponent.shadow.radius; }
    set shadowRadius(v) { this.sunComponent.shadow.radius = v; }
    get shadowResolution() { return this.sunComponent.shadow.mapSize.width; }
    set shadowResolution(v) {
        if (!Number.isFinite(Number(v))) return;
        const resolution = normalizeDirectionalShadowResolution(v);
        if (this.shadowResolution === resolution) return;
        this.sunComponent.shadow.dispose();
        this.sunComponent.shadow.map = null;
        this.sunComponent.shadow.mapPass = null;
        this.sunComponent.shadow.mapSize.set(resolution, resolution);
        this.sunComponent.shadow.needsUpdate = true;
    }
    get shadowSize() { return this.sunComponent.shadow.camera.top; }
    set shadowSize(v) {
        this.sunComponent.shadow.camera.left = -v;
        this.sunComponent.shadow.camera.right = v;
        this.sunComponent.shadow.camera.top = v;
        this.sunComponent.shadow.camera.bottom = -v;
        this.sunComponent.shadow.camera.updateProjectionMatrix();
        if (this.editorHelper) this.editorHelper.update();
    }
    get shadowNear() { return this.sunComponent.shadow.camera.near; }
    set shadowNear(v) {
        this.sunComponent.shadow.camera.near = v;
        this.sunComponent.shadow.camera.updateProjectionMatrix();
        if (this.editorHelper) this.editorHelper.update();
    }
    get shadowFar() { return this.sunComponent.shadow.camera.far; }
    set shadowFar(v) {
        this.sunComponent.shadow.camera.far = v;
        this.sunComponent.shadow.camera.updateProjectionMatrix();
        if (this.editorHelper) this.editorHelper.update();
    }

    toJSON() {
        const serializedRotation = this._atmosphericBaseQuaternion
            ? new THREE.Euler().setFromQuaternion(this._atmosphericBaseQuaternion, this.rotation.order)
            : this.rotation;
        return {
            uuid: this.uuid,
            name: this.name,
            type: this.type,
            invisible: this.invisible,
            editorUnpickable: this.editorUnpickable,
            parentUUID: this.parent ? this.parent.uuid : null,
            intensity: this.intensity,
            color: this.color,
            enabled: this.enabled,
            castShadow: this.castShadow,
            shadowBias: this.shadowBias,
            shadowNormalBias: this.shadowNormalBias,
            shadowRadius: this.shadowRadius,
            shadowResolution: this.shadowResolution,
            shadowMapType: this.shadowMapType,
            shadowSize: this.shadowSize,
            shadowNear: this.shadowNear,
            shadowFar: this.shadowFar,
            useCSM: this.useCSM,
            shadowDistance: this.shadowDistance,
            shadowCascades: this.shadowCascades,
            shadowCascadeLambda: this.shadowCascadeLambda,
            shadowCascadeResolutionScale: this.shadowCascadeResolutionScale,
            shadowCascadeBlend: this.shadowCascadeBlend,
            shadowFade: this.shadowFade,
            shadowStabilize: this.shadowStabilize,
            shadowFarSoftness: this.shadowFarSoftness,
            shadowFilterSamples: this.shadowFilterSamples,
            shadowCasterMargin: this.shadowCasterMargin,
            shadowStaticCache: this.shadowStaticCache,
            shadowCasterCulling: this.shadowCasterCulling,
            tags: Array.isArray(this.tags) ? [...this.tags] : [],
            scripts: this.scripts.map(s => ({ path: s.path, assetId: s.assetId || '', enabled: s.enabled, functionName: s.functionName || '', executionMode: s.executionMode || 'Start', state: s.state })),
            vars: this.vars.map(v => ({
                name: v.name,
                type: v.type,
                saveEnabled: !!v.saveEnabled,
                debugEnabled: !!v.debugEnabled,
                value: v.type === 'Object' && v.value && v.value.uuid ? { uuid: v.value.uuid, name: v.value.name } : v.value
            })),
            transform: {
                position: { x: this.position.x, y: this.position.y, z: this.position.z },
                rotation: { x: serializedRotation.x, y: serializedRotation.y, z: serializedRotation.z },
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
        this.invisible = data.invisible !== undefined ? data.invisible : false;
        this.editorUnpickable = data.editorUnpickable !== undefined ? data.editorUnpickable : false;
        this.name = data.name || this.name;
        if (data.transform) {
            if (data.transform.position) this.setPosition(data.transform.position.x, data.transform.position.y, data.transform.position.z);
            if (data.transform.rotation) this.setRotation(data.transform.rotation.x, data.transform.rotation.y, data.transform.rotation.z);
            if (data.transform.scale) this.setScale(data.transform.scale.x, data.transform.scale.y, data.transform.scale.z);
        }
        if (data.intensity !== undefined) this.intensity = data.intensity;
        if (data.color !== undefined) this.color = data.color;
        if (data.enabled !== undefined) this.enabled = data.enabled;
        if (data.castShadow !== undefined) this.castShadow = data.castShadow;
        if (data.shadowBias !== undefined) this.shadowBias = data.shadowBias;
        if (data.shadowNormalBias !== undefined) this.shadowNormalBias = data.shadowNormalBias;
        if (data.shadowRadius !== undefined) this.shadowRadius = data.shadowRadius;
        if (data.shadowResolution !== undefined) this.shadowResolution = data.shadowResolution;
        if (data.shadowMapType !== undefined) this.shadowMapType = data.shadowMapType === 'basic' ? 'basic' : 'pcf';
        if (data.shadowSize !== undefined) this.shadowSize = data.shadowSize;
        if (data.shadowNear !== undefined) this.shadowNear = data.shadowNear;
        if (data.shadowFar !== undefined) this.shadowFar = data.shadowFar;
        if (data.useCSM !== undefined) this.useCSM = !!data.useCSM;
        if (data.shadowDistance !== undefined) this.shadowDistance = Math.max(1, Number(data.shadowDistance) || 1);
        if (data.shadowCascades !== undefined) this.shadowCascades = Math.min(4, Math.max(1, Math.floor(Number(data.shadowCascades) || 1)));
        for (const [key, min, max] of [
            ['shadowCascadeLambda', 0, 1], ['shadowCascadeResolutionScale', 0.25, 1],
            ['shadowCascadeBlend', 0, 0.3], ['shadowFade', 0, 0.5],
            ['shadowFarSoftness', 1, 4], ['shadowCasterMargin', 0, 10000]
        ]) {
            if (data[key] !== undefined && Number.isFinite(Number(data[key]))) this[key] = Math.min(max, Math.max(min, Number(data[key])));
        }
        if (data.shadowStabilize !== undefined) this.shadowStabilize = !!data.shadowStabilize;
        if (data.shadowFilterSamples !== undefined) this.shadowFilterSamples = [3, 5, 9].includes(Number(data.shadowFilterSamples)) ? Number(data.shadowFilterSamples) : 5;
        if (data.shadowStaticCache !== undefined) this.shadowStaticCache = !!data.shadowStaticCache;
        if (data.shadowCasterCulling !== undefined) this.shadowCasterCulling = !!data.shadowCasterCulling;
        this.sunComponent.castShadow = this.useCSM ? false : this._castShadowEnabled;
        if (data.tags) this.tags = Array.isArray(data.tags) ? [...data.tags] : [];
        if (data.scripts) {
            this.scripts = data.scripts.map(s => ({ path: s.path, assetId: s.assetId || '', enabled: s.enabled !== undefined ? s.enabled : true, functionName: s.functionName || '', executionMode: s.executionMode || 'Start', instance: null, state: s.state || {}, _started: false }));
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
    }

    onRemove() {
        for (const light of this._csmLights || []) {
            light.shadow.dispose();
            light.removeFromParent();
            light.target.removeFromParent();
        }
        this._csmLights = [];
        this.sunComponent.shadow.dispose();
        if (this.editorHelper && this.editorHelper.parent) this.editorHelper.parent.remove(this.editorHelper);
    }
}
