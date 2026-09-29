import * as THREE from 'three';
import { SceneObject } from './SceneObject.js?v=19';
import { bakeProbeGrid, createProbeGridTexture } from './light-probes/ProbeGridBaker.js';
import { applyProbeGridColorBleed } from './light-probes/ProbeGridColorBleed.js';

const clampCount = (value) => Math.max(2, Math.min(12, Math.round(Number(value) || 2)));
const clampSize = (value) => Math.max(0.1, Math.min(10000, Number(value) || 0.1));

export class LightProbeGrid extends SceneObject {
    constructor(name = 'Light Probe Grid', uuid = null) {
        super();
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'LightProbeGrid';
        this.invisible = false;
        this.editorUnpickable = false;
        this.meshPath = null;
        this.parent = null;
        this.children = [];
        this.mesh = new THREE.Group();
        this.mesh.name = name;
        this.mesh.userData.gameObject = this;
        this.tags = [];
        this.scripts = [];
        this.vars = [];
        this._width = 6;
        this._height = 5;
        this._depth = 6;
        this._resolution = [6, 6, 6];
        this._intensity = 1;
        this._bleedAmount = 1;
        this._bleedReach = 0;
        this._enabled = true;
        this._showProbes = false;
        this.cubemapSize = 32;
        this.captureNear = 0.05;
        this.captureFar = 50;
        this.bakedCoefficients = null;
        this.texture = null;
        this.baking = false;
        this._worldToLocal = new THREE.Matrix4();
        this._localPoint = new THREE.Vector3();
        this._renderSize = new THREE.Vector3();
        this._renderResolution = new THREE.Vector3();
        this._createEditorHelper();
    }

    bindEngine(engine) {
        const previousScene = this._engine?.scene;
        if (previousScene?._edgeLightProbeGrids) {
            const oldList = previousScene._edgeLightProbeGrids;
            const index = oldList.indexOf(this);
            if (index !== -1) oldList.splice(index, 1);
        }
        super.bindEngine(engine);
        if (engine?.isEditorMode && !this.editorHelper) this._createEditorHelper();
        if (engine?.scene) {
            const list = engine.scene._edgeLightProbeGrids ||= [];
            if (!list.includes(this)) list.push(this);
        }
        return this;
    }

    get position() { return this.mesh.position; }
    set position(value) { this.mesh.position.copy(value); }
    get rotation() { return this.mesh.rotation; }
    set rotation(value) { this.mesh.rotation.copy(value); }
    get scale() { return this.mesh.scale; }
    set scale(value) { this.mesh.scale.copy(value); }
    setPosition(x, y, z) { this.mesh.position.set(x, y, z); }
    setRotation(x, y, z) { this.mesh.rotation.set(x, y, z); }
    setScale(x, y, z) { this.mesh.scale.set(x, y, z); }
    setParent(parent) {
        if (this.parent) {
            const index = this.parent.children.indexOf(this);
            if (index !== -1) this.parent.children.splice(index, 1);
            this.parent.mesh.remove(this.mesh);
        }
        this.parent = parent;
        if (parent) {
            parent.children.push(this);
            parent.mesh.add(this.mesh);
        } else if (this._engine?.scene) {
            this._engine.scene.add(this.mesh);
        }
    }

    get width() { return this._width; }
    set width(value) { this._setDimensions(clampSize(value), this._height, this._depth, this._resolution); }
    get height() { return this._height; }
    set height(value) { this._setDimensions(this._width, clampSize(value), this._depth, this._resolution); }
    get depth() { return this._depth; }
    set depth(value) { this._setDimensions(this._width, this._height, clampSize(value), this._resolution); }
    get resolution() { return [...this._resolution]; }
    get resolutionX() { return this._resolution[0]; }
    set resolutionX(value) { this._setDimensions(this._width, this._height, this._depth, [clampCount(value), this._resolution[1], this._resolution[2]]); }
    get resolutionY() { return this._resolution[1]; }
    set resolutionY(value) { this._setDimensions(this._width, this._height, this._depth, [this._resolution[0], clampCount(value), this._resolution[2]]); }
    get resolutionZ() { return this._resolution[2]; }
    set resolutionZ(value) { this._setDimensions(this._width, this._height, this._depth, [this._resolution[0], this._resolution[1], clampCount(value)]); }
    get intensity() { return this._intensity; }
    set intensity(value) { this._intensity = Math.max(0, Number(value) || 0); }
    get bleedAmount() { return this._bleedAmount; }
    set bleedAmount(value) {
        const next = Math.max(0, Math.min(12, Number(value) || 0));
        if (next === this._bleedAmount) return;
        this._bleedAmount = next;
        this._refreshTexture();
    }
    get bleedReach() { return this._bleedReach; }
    set bleedReach(value) {
        const next = Math.max(0, Math.min(6, Number(value) || 0));
        if (next === this._bleedReach) return;
        this._bleedReach = next;
        this._refreshTexture();
    }
    get enabled() { return this._enabled; }
    set enabled(value) { this._enabled = !!value; }
    get showProbes() { return this._showProbes; }
    set showProbes(value) { this._showProbes = !!value; this._updateEditorHelper(); }

    _setDimensions(width, height, depth, resolution) {
        if (width === this._width && height === this._height && depth === this._depth
            && resolution.every((value, index) => value === this._resolution[index])) return;
        this._width = width;
        this._height = height;
        this._depth = depth;
        this._resolution = [...resolution];
        this.clearBake();
        this._updateEditorHelper();
    }

    clearBake() {
        this.bakedCoefficients = null;
        this.texture?.dispose();
        this.texture = null;
    }

    _refreshTexture() {
        this.texture?.dispose();
        this.texture = this.bakedCoefficients
            ? createProbeGridTexture(
                applyProbeGridColorBleed(this.bakedCoefficients, this._resolution, this._bleedAmount, this._bleedReach),
                this._resolution
            )
            : null;
    }

    _createEditorHelper() {
        if (typeof window === 'undefined' || !(this._engine?.isEditorMode || window.engineRef?.isEditorMode)) return;
        const helper = new THREE.Group();
        helper.userData.isHelper = true;
        helper.userData.gameObject = this;
        helper.layers.set(1);
        const box = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
            new THREE.LineBasicMaterial({ color: 0xffcc55 })
        );
        box.layers.set(1);
        helper.add(box);
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
        proxy.userData.isHelper = true;
        proxy.userData.gameObject = this;
        proxy.layers.set(1);
        helper.add(proxy);
        this.mesh.add(helper);
        this.editorHelper = helper;
        this._helperBox = box;
        this._updateEditorHelper();
    }

    _updateEditorHelper() {
        if (!this.editorHelper) return;
        this._helperBox.scale.set(this._width, this._height, this._depth);
        if (this._probeMarkers) {
            this.editorHelper.remove(this._probeMarkers);
            this._probeMarkers.geometry.dispose();
            this._probeMarkers.material.dispose();
            this._probeMarkers = null;
        }
        if (!this._showProbes) return;
        const [nx, ny, nz] = this._resolution;
        const markers = new THREE.InstancedMesh(
            new THREE.SphereGeometry(0.055, 6, 4),
            new THREE.MeshBasicMaterial({ color: 0xffd976, depthTest: false }),
            nx * ny * nz
        );
        markers.layers.set(1);
        markers.userData.isHelper = true;
        markers.userData.gameObject = this;
        const matrix = new THREE.Matrix4();
        let index = 0;
        for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
            matrix.makeTranslation(
                -this._width / 2 + x * this._width / (nx - 1),
                -this._height / 2 + y * this._height / (ny - 1),
                -this._depth / 2 + z * this._depth / (nz - 1)
            );
            markers.setMatrixAt(index++, matrix);
        }
        markers.instanceMatrix.needsUpdate = true;
        this.editorHelper.add(markers);
        this._probeMarkers = markers;
    }

    getProbeWorldPosition(x, y, z, target) {
        const [nx, ny, nz] = this._resolution;
        this.mesh.updateWorldMatrix(true, false);
        target.set(
            -this._width / 2 + x * this._width / (nx - 1),
            -this._height / 2 + y * this._height / (ny - 1),
            -this._depth / 2 + z * this._depth / (nz - 1)
        );
        return target.applyMatrix4(this.mesh.matrixWorld);
    }

    containsWorldPosition(position) {
        this.mesh.updateWorldMatrix(true, false);
        this._worldToLocal.copy(this.mesh.matrixWorld).invert();
        this._localPoint.copy(position).applyMatrix4(this._worldToLocal);
        return Math.abs(this._localPoint.x) <= this._width / 2
            && Math.abs(this._localPoint.y) <= this._height / 2
            && Math.abs(this._localPoint.z) <= this._depth / 2;
    }

    get worldToLocalMatrix() {
        this.mesh.updateWorldMatrix(true, false);
        return this._worldToLocal.copy(this.mesh.matrixWorld).invert();
    }

    get renderSize() { return this._renderSize.set(this._width, this._height, this._depth); }
    get renderResolution() { return this._renderResolution.set(...this._resolution); }

    async bake(renderer = this._engine?.renderer, scene = this._engine?.scene, onProgress = null) {
        if (!renderer || !scene || this.baking) return false;
        const layout = [this._width, this._height, this._depth, ...this._resolution];
        const coefficients = await bakeProbeGrid(this, renderer, scene, onProgress);
        const currentLayout = [this._width, this._height, this._depth, ...this._resolution];
        if (this.invalid || layout.some((value, index) => value !== currentLayout[index])) return false;
        this.bakedCoefficients = Array.from(coefficients);
        this._refreshTexture();
        return true;
    }

    toJSON() {
        return {
            uuid: this.uuid, name: this.name, type: this.type,
            invisible: this.invisible, editorUnpickable: this.editorUnpickable,
            parentUUID: this.parent?.uuid || null,
            width: this._width, height: this._height, depth: this._depth,
            resolution: [...this._resolution], intensity: this._intensity,
            bleedAmount: this._bleedAmount, bleedReach: this._bleedReach,
            enabled: this._enabled, showProbes: this._showProbes,
            cubemapSize: this.cubemapSize, captureNear: this.captureNear, captureFar: this.captureFar,
            bakedCoefficients: this.bakedCoefficients,
            tags: [...this.tags],
            scripts: this.scripts.map((script) => ({ ...script, instance: undefined })),
            vars: this.vars.map((variable) => ({ ...variable })),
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
        data.children = this.children.map((child) => child.toPrefabJSON?.() || child.toJSON?.()).filter(Boolean);
        return data;
    }

    fromJSON(data = {}) {
        this.clearBake();
        this.uuid = data.uuid || this.uuid;
        this.name = data.name || this.name;
        this.mesh.name = this.name;
        this.invisible = !!data.invisible;
        this.editorUnpickable = !!data.editorUnpickable;
        this._width = clampSize(data.width ?? 6);
        this._height = clampSize(data.height ?? 5);
        this._depth = clampSize(data.depth ?? 6);
        this._resolution = Array.isArray(data.resolution)
            ? [0, 1, 2].map((index) => clampCount(data.resolution[index] ?? 6)) : [6, 6, 6];
        this._intensity = Math.max(0, Number(data.intensity ?? 1) || 0);
        this._bleedAmount = Math.max(0, Math.min(12, Number(data.bleedAmount ?? 1) || 0));
        this._bleedReach = Math.max(0, Math.min(6, Number(data.bleedReach ?? 0) || 0));
        this._enabled = data.enabled !== false;
        this._showProbes = !!data.showProbes;
        this.cubemapSize = Math.max(8, Math.min(128, Math.round(Number(data.cubemapSize) || 32)));
        this.captureNear = Math.max(0.001, Number(data.captureNear) || 0.05);
        this.captureFar = Math.max(this.captureNear + 0.1, Number(data.captureFar) || 50);
        this.tags = Array.isArray(data.tags) ? [...data.tags] : [];
        this.scripts = Array.isArray(data.scripts) ? data.scripts.map((script) => ({ ...script, instance: null })) : [];
        this.vars = Array.isArray(data.vars) ? data.vars.map((variable) => ({ ...variable })) : [];
        if (data.transform?.position) this.position.set(data.transform.position.x, data.transform.position.y, data.transform.position.z);
        if (data.transform?.rotation) this.rotation.set(data.transform.rotation.x, data.transform.rotation.y, data.transform.rotation.z);
        if (data.transform?.scale) this.scale.set(data.transform.scale.x, data.transform.scale.y, data.transform.scale.z);
        const expectedLength = this._resolution.reduce((product, count) => product * count, 1) * 27;
        if (Array.isArray(data.bakedCoefficients) && data.bakedCoefficients.length === expectedLength) {
            this.bakedCoefficients = data.bakedCoefficients.map((value) => Number(value) || 0);
            this._refreshTexture();
        }
        this._updateEditorHelper();
    }

    onRemove() {
        const list = this._engine?.scene?._edgeLightProbeGrids;
        if (Array.isArray(list)) {
            const index = list.indexOf(this);
            if (index !== -1) list.splice(index, 1);
        }
        this.texture?.dispose();
        this.texture = null;
        if (this.editorHelper) {
            this.editorHelper.traverse((node) => {
                node.geometry?.dispose();
                node.material?.dispose();
            });
        }
    }
}
