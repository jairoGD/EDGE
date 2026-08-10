export class SceneObject {
    constructor() {
        this._engine = null;
        this._enabled = true;
    }

    bindEngine(engine) {
        this._engine = engine || null;
        this._getObjectAPI()?.refreshMeshAccessors?.(this);
        this._getObjectAPI()?.refreshVariableAccessors?.(this);
        return this;
    }

    _getObjectAPI() {
        return this._engine && this._engine.logic ? this._engine.logic._objects : null;
    }

    get invalid() {
        return this.__removedFromEngine === true;
    }

    get visible() {
        if (this.invalid || this.enabled === false || this.invisible === true || this.runtimeInvisible === true) {
            return false;
        }
        let cursor = this.mesh || null;
        while (cursor) {
            if (cursor.visible === false) return false;
            cursor = cursor.parent || null;
        }
        return true;
    }

    set visible(value) {
        const visible = !!value;
        const objectAPI = this._getObjectAPI();
        if (objectAPI && typeof objectAPI.setVisibility === 'function') {
            objectAPI.setVisibility(this, !visible);
            return;
        }
        this.runtimeInvisible = !visible;
        if (this.mesh) this.mesh.visible = visible;
    }

    get enabled() {
        return this._enabled !== false;
    }

    set enabled(value) {
        const enabled = !!value;
        const objectAPI = this._getObjectAPI();
        if (objectAPI && typeof objectAPI.setEnabled === 'function') {
            objectAPI.setEnabled(this, enabled);
            return;
        }
        this._enabled = enabled;
    }

    _setEnabledState(value) {
        this._enabled = !!value;
        return this._enabled;
    }

    get childrenRecursive() {
        const result = [];
        const visit = (target) => {
            (Array.isArray(target?.children) ? target.children : []).forEach((child) => {
                if (!child || result.includes(child)) return;
                result.push(child);
                visit(child);
            });
        };
        visit(this);
        return result;
    }

    get meshes() {
        return this._getObjectAPI()?.getMeshCollection(this) ?? null;
    }

    get meshCount() {
        return this.meshes?.length ?? 0;
    }

    get meshNames() {
        return this.meshes?.names ?? [];
    }

    applyMovement(x, y, z, isGlobal = true) {
        return this._getObjectAPI()?.applyMovement(this, x, y, z, isGlobal);
    }

    rotate(x, y, z, isGlobal = true) {
        return this._getObjectAPI()?.rotate(this, x, y, z, isGlobal);
    }

    moveTo(destination, options = {}) {
        return this._getObjectAPI()?.moveTo(this, destination, options);
    }

    getAxisVector(axisName = '+X Axis') {
        return this._getObjectAPI()?.getAxisVector(this, axisName) ?? { x: 0, y: 0, z: 0 };
    }

    motionSensor(options = {}) {
        return this._getObjectAPI()?.motionSensor(this, options) ?? false;
    }

    raycast(options = {}) {
        return this._getObjectAPI()?.raycast(this, options) ?? null;
    }

    getScreenPosition() {
        return this._getObjectAPI()?.getScreenPosition(this) ?? null;
    }

    isOnScreen(options = {}) {
        return this._getObjectAPI()?.isOnScreen(this, options) ?? false;
    }

    onScreen(options = {}) {
        return this.isOnScreen(options);
    }

    getDistance(targetOrPosition, is2D = false) {
        return this._getObjectAPI()?.getDistance(this, targetOrPosition, is2D) ?? 0;
    }

    getAngleBy(target, options = {}) {
        return this._getObjectAPI()?.getAngleBy(this, target, options) ?? 0;
    }

    setVisibility(visible = true, options = {}) {
        return this._getObjectAPI()?.setVisibility(this, !visible, options) ?? false;
    }

    setActive(active = true, options = {}) {
        return this._getObjectAPI()?.setActive(this, active, options) ?? false;
    }

    destroy(options = {}) {
        return this._getObjectAPI()?.destroy(this, options) ?? false;
    }

    setDynamics(options = {}) {
        return this._getObjectAPI()?.setDynamics(this, options) ?? false;
    }

    setValue(valueType, value, influence = 1) {
        return this._getObjectAPI()?.setValue(this, valueType, value, influence) ?? false;
    }

    getVariable(variableName, fallback = null) {
        return this._getObjectAPI()?.getVariable(this, variableName, fallback) ?? fallback;
    }

    setVariable(variableName, value) {
        return this._getObjectAPI()?.setVariable(this, variableName, value) ?? false;
    }

    hasVariable(variableName) {
        return this._getObjectAPI()?.hasVariable(this, variableName) ?? false;
    }

    getVariableNames() {
        return this._getObjectAPI()?.getVariableNames(this) ?? [];
    }

    clearParent(options = {}) {
        return this._getObjectAPI()?.clearParent(this, options) ?? false;
    }

    lookAt(targetOrOptions = {}, options = {}) {
        return this._getObjectAPI()?.lookAt(this, targetOrOptions, options) ?? false;
    }

    lookAt2D(targetOrOptions = {}, options = {}) {
        return this._getObjectAPI()?.lookAt2D(this, targetOrOptions, options) ?? false;
    }

    faceTarget(targetOrOptions = {}, options = {}) {
        return this.lookAt2D(targetOrOptions, options);
    }

    getBone(name) {
        return this._getObjectAPI()?.getBone(this, name) ?? null;
    }

    getBoneByIndex(index = 0) {
        return this._getObjectAPI()?.getBoneByIndex(this, index) ?? null;
    }

    getBones(recursive = true) {
        return this._getObjectAPI()?.getBones(this, recursive) ?? [];
    }

    getRootBones() {
        return this._getObjectAPI()?.getRootBones(this) ?? [];
    }

    getBoneCount() {
        return this._getObjectAPI()?.getBoneCount(this) ?? 0;
    }

    hasBone(name) {
        return this._getObjectAPI()?.hasBone(this, name) ?? false;
    }

    resetBonePose() {
        return this._getObjectAPI()?.resetBonePose(this) ?? false;
    }

    setMaterial(slotIndex, materialRef) {
        return this._getObjectAPI()?.setMaterial(this, slotIndex, materialRef) ?? false;
    }

    setMaterialSlot(slotIndex, materialRef) {
        return this._getObjectAPI()?.setMaterialSlot(this, slotIndex, materialRef) ?? false;
    }

    setColor(slotIndex, color, influence = 1) {
        return this._getObjectAPI()?.setColor(this, slotIndex, color, influence) ?? false;
    }

    setMaterialColor(slotIndex, color, influence = 1) {
        return this._getObjectAPI()?.setMaterialColor(this, slotIndex, color, influence) ?? false;
    }

    getMeshes() {
        return this._getObjectAPI()?.getMeshes(this) ?? [];
    }

    getMesh(meshReference = 0) {
        return this._getObjectAPI()?.getMesh(this, meshReference) ?? null;
    }

    getMeshNames() {
        return this._getObjectAPI()?.getMeshNames(this) ?? [];
    }

    hasMesh(meshReference = 0) {
        return this._getObjectAPI()?.hasMesh(this, meshReference) ?? false;
    }

    getMeshView(meshReference = 0) {
        return this._getObjectAPI()?.getMeshView(this, meshReference) ?? null;
    }

    getMeshVertices(meshReference = 0, options = {}) {
        return this._getObjectAPI()?.getMeshVertices(this, meshReference, options) ?? [];
    }

    getMeshVertex(meshReference = 0, vertexIndex = 0, options = {}) {
        return this._getObjectAPI()?.getMeshVertex(this, meshReference, vertexIndex, options) ?? null;
    }

    getMeshIndices(meshReference = 0) {
        return this._getObjectAPI()?.getMeshIndices(this, meshReference) ?? [];
    }

    getMeshPolygon(meshReference = 0, polygonIndex = 0) {
        return this._getObjectAPI()?.getMeshPolygon(this, meshReference, polygonIndex) ?? null;
    }

    setMeshVisible(meshReference = 0, visible = true) {
        return this._getObjectAPI()?.setMeshVisible(this, meshReference, visible) ?? false;
    }

    setMeshVertex(meshReference, vertexIndex, value, options = {}) {
        return this._getObjectAPI()?.setMeshVertex(this, meshReference, vertexIndex, value, options) ?? false;
    }

    setMeshVertices(meshReference = 0, vertices = [], options = {}) {
        return this._getObjectAPI()?.setMeshVertices(this, meshReference, vertices, options) ?? 0;
    }

    replaceMesh(srcModelRef, srcMeshName, targetMeshName, options = {}) {
        return this._getObjectAPI()?.replaceMesh(this, srcModelRef, srcMeshName, targetMeshName, options)
            ?? Promise.resolve({ success: false, reason: 'Object is not attached to an engine' });
    }

    characterController(options = {}) {
        return this._getObjectAPI()?.characterController(this, options) ?? false;
    }

    applyImpulse(x, y, z) {
        return this._getObjectAPI()?.applyImpulse(this, x, y, z);
    }

    applyForce(x, y, z) {
        return this._getObjectAPI()?.applyForce(this, x, y, z);
    }

    jump(force = 5, maxJumps = 1) {
        return this._getObjectAPI()?.jump(this, force, maxJumps);
    }

    setVelocity(x, y, z, isGlobal = true) {
        return this._getObjectAPI()?.setVelocity(this, x, y, z, isGlobal);
    }

    setAngularVelocity(x, y, z, isGlobal = true) {
        return this._getObjectAPI()?.setAngularVelocity(this, x, y, z, isGlobal);
    }
}
