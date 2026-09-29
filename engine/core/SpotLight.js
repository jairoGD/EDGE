
import * as THREE from 'three';
import { SceneObject } from './SceneObject.js?v=19';

export class SpotLight extends SceneObject {
    constructor(name = 'Spot Light', uuid = null) {
        super();
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'SpotLight';
        this.invisible = false;
        this.editorUnpickable = false;
        this.meshPath = null;
        this.materialSlots = [];

        // Parent-child hierarchy
        this.parent = null;
        this.children = [];

        // Main Container Mesh (Invisible container)
        this.mesh = new THREE.Group();
        this.mesh.userData.gameObject = this; // Link back

        this.lightComponent = new THREE.SpotLight(0xffffff, 1.0, 10, Math.PI / 4, 0.5, 2);
        this.lightComponent.position.set(0, 0, 0);

        // Shadow configuration
        this.lightComponent.shadow.mapSize.width = 1024;
        this.lightComponent.shadow.mapSize.height = 1024;
        this.lightComponent.shadow.camera.near = 0.1;
        this.lightComponent.shadow.camera.far = 500;
        this.lightComponent.shadow.bias = -0.0001;
        this.lightComponent.shadow.radius = 4; // Smoothness factor

        // SpotLight target setup (default points down)
        this.lightComponent.target.position.set(0, -1, 0);
        this.lightComponent.add(this.lightComponent.target);

        this.mesh.add(this.lightComponent);

        // Editor Visual: SpotLightHelper
        if (window.engineRef && window.engineRef.isEditorMode && !window.engineRef.isPlaying) {
            this.editorHelper = new THREE.SpotLightHelper(this.lightComponent);
            this.editorHelper.userData.isHelper = true;
            this.editorHelper.userData.gameObject = this; // Link for selection
            this.editorHelper.traverse(node => {
                node.layers.set(1); // GIZMO_LAYER
            });
            // CRITICAL: Helper must be in the scene root to avoid double transformation
            if (window.engineRef.scene) {
                window.engineRef.scene.add(this.editorHelper);
            }

            // Selection Proxy: Invisible sphere to make clicking easier
            const proxyGeo = new THREE.SphereGeometry(0.3, 8, 8);
            const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
            this.pickingProxy = new THREE.Mesh(proxyGeo, proxyMat);
            this.pickingProxy.userData.isHelper = true;
            this.pickingProxy.layers.set(1); // GIZMO_LAYER
            this.mesh.add(this.pickingProxy);
        }

        // Default Transform (managed by getters/setters below)

        // Tag System
        this.tags = [];
        this.scripts = [];
        this.vars = [];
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

    // --- TRANSFORM ACCESSORS ---
    get position() { return this.mesh.position; }
    set position(v) { if (v && v.isVector3) this.mesh.position.copy(v); else if (v) this.mesh.position.set(v.x || 0, v.y || 0, v.z || 0); }

    get rotation() { return this.mesh.rotation; }
    set rotation(v) { if (v && (v.isEuler || v.isQuaternion)) this.mesh.rotation.copy(v); else if (v) this.mesh.rotation.set(v.x || 0, v.y || 0, v.z || 0); }

    get scale() { return this.mesh.scale; }
    set scale(v) { if (v && v.isVector3) this.mesh.scale.copy(v); else if (v) this.mesh.scale.set(v.x || 1, v.y || 1, v.z || 1); }


    setPosition(x, y, z) {
        this.mesh.position.set(x, y, z);
    }

    setRotation(x, y, z) {
        this.mesh.rotation.set(x, y, z);
    }

    setScale(x, y, z) {
        this.mesh.scale.set(x, y, z);
    }

    // --- TAGS ---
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
            this.parent.mesh.remove(this.mesh);
        }

        this.parent = newParent;
        if (newParent) {
            newParent.children.push(this);
            newParent.mesh.add(this.mesh);
        } else {
            if (window.engineRef && window.engineRef.scene) {
                window.engineRef.scene.add(this.mesh);
            }
        }
    }

    get intensity() { return this.lightComponent.intensity; }
    set intensity(v) { this.lightComponent.intensity = v; }

    get color() { return this.lightComponent.color.getHex(); }
    set color(hex) {
        this.lightComponent.color.setHex(hex);
        if (this.editorHelper) this.editorHelper.update();
    }

    get distance() { return this.lightComponent.distance; }
    set distance(v) {
        this.lightComponent.distance = v;
        if (this.editorHelper) this.editorHelper.update();
    }

    get decay() { return this.lightComponent.decay; }
    set decay(v) { this.lightComponent.decay = v; }

    get angle() { return this.lightComponent.angle; }
    set angle(v) {
        this.lightComponent.angle = v;
        if (this.editorHelper) this.editorHelper.update();
    }

    get penumbra() { return this.lightComponent.penumbra; }
    set penumbra(v) {
        this.lightComponent.penumbra = v;
        if (this.editorHelper) this.editorHelper.update();
    }

    get enabled() { return this.lightComponent.visible; }
    set enabled(v) {
        this.lightComponent.visible = v;
    }

    get castShadow() { return this.lightComponent.castShadow; }
    set castShadow(v) { this.lightComponent.castShadow = v; }

    get shadowBias() { return this.lightComponent.shadow.bias; }
    set shadowBias(v) { this.lightComponent.shadow.bias = v; }

    get shadowRadius() { return this.lightComponent.shadow.radius; }
    set shadowRadius(v) { this.lightComponent.shadow.radius = v; }

    get shadowResolution() { return this.lightComponent.shadow.mapSize.width; }
    set shadowResolution(v) {
        this.lightComponent.shadow.mapSize.set(v, v);
        if (this.lightComponent.shadow.map) {
            this.lightComponent.shadow.map.dispose();
            this.lightComponent.shadow.map = null;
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
            intensity: this.intensity,
            color: this.color,
            distance: this.distance,
            decay: this.decay,
            angle: this.angle,
            penumbra: this.penumbra,
            enabled: this.enabled,
            castShadow: this.castShadow,
            shadowBias: this.shadowBias,
            shadowRadius: this.shadowRadius,
            shadowResolution: this.shadowResolution,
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
        this.invisible = data.invisible !== undefined ? data.invisible : false;
        this.editorUnpickable = data.editorUnpickable !== undefined ? data.editorUnpickable : false;
        this.name = data.name || this.name;
        this.meshPath = data.meshPath || null;

        if (data.transform) {
            if (data.transform.position) this.setPosition(data.transform.position.x, data.transform.position.y, data.transform.position.z);
            if (data.transform.rotation) this.setRotation(data.transform.rotation.x, data.transform.rotation.y, data.transform.rotation.z);
            if (data.transform.scale) this.setScale(data.transform.scale.x, data.transform.scale.y, data.transform.scale.z);
        }

        if (data.intensity !== undefined) this.intensity = data.intensity;
        if (data.color !== undefined) this.color = data.color;
        if (data.distance !== undefined) this.distance = data.distance;
        if (data.decay !== undefined) this.decay = data.decay;
        if (data.angle !== undefined) this.angle = data.angle;
        if (data.penumbra !== undefined) this.penumbra = data.penumbra;
        if (data.enabled !== undefined) this.enabled = data.enabled;
        if (data.castShadow !== undefined) this.castShadow = data.castShadow;
        if (data.shadowBias !== undefined) this.shadowBias = data.shadowBias;
        if (data.shadowRadius !== undefined) this.shadowRadius = data.shadowRadius;
        if (data.shadowResolution !== undefined) this.shadowResolution = data.shadowResolution;
        if (data.tags) {
            this.tags = Array.isArray(data.tags) ? [...data.tags] : [];
        }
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
        if (this.editorHelper && this.editorHelper.parent) {
            this.editorHelper.parent.remove(this.editorHelper);
        }
    }
}
