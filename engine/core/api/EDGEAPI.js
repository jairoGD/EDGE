import * as THREE from 'three';
import { ObjectAPI } from './ObjectAPI.js?v=2';
import { AudioAPI } from './AudioAPI.js?v=1';
import { CameraAPI } from './CameraAPI.js?v=4';
import { SystemAPI } from './SystemAPI.js?v=1';
import { CharacterAPI } from './CharacterAPI.js?v=5';
import { AnimationAPI } from './AnimationAPI.js?v=1';

export class EDGEAPI {
    constructor(engine) {
        this.engine = engine;
        this.Input = engine.input;
        this.Object = new ObjectAPI(engine);
        this.Audio = new AudioAPI(engine);
        this.Camera = new CameraAPI(engine);
        this.System = new SystemAPI(engine);
        this.Character = new CharacterAPI(engine);
        this.Animation = new AnimationAPI(engine);

        // --- SCRATCH / POOL OBJECTS (Minimize GC pressure) ---
        this._tmpThreeVec = new THREE.Vector3();
        this._tmpThreeQuat = new THREE.Quaternion();
        this._tmpOffsetVec = new THREE.Vector3();
    }

    _coerceBoolean(value, fallback = false) {
        if (value === undefined || value === null) return !!fallback;
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : !!fallback;
        if (typeof value === 'bigint') return value !== 0n;
        if (typeof value === 'string') {
            const token = value.trim().toLowerCase();
            if (!token) return !!fallback;
            if (token === 'true' || token === 'yes' || token === 'on') return true;
            if (token === 'false' || token === 'no' || token === 'off' || token === 'null' || token === 'undefined') {
                return false;
            }
            const numeric = Number(token);
            if (Number.isFinite(numeric)) return numeric !== 0;
            return true;
        }
        return !!value;
    }

    // --- TRANSFORMS ---

    move(obj, x, y, z, isGlobal = true) {
        if (!obj) return;
        const dtRaw = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        const dt = Number.isFinite(dtRaw) ? dtRaw : 0;
        const dx = Number(x);
        const dy = Number(y);
        const dz = Number(z);
        const mx = Number.isFinite(dx) ? dx : 0;
        const my = Number.isFinite(dy) ? dy : 0;
        const mz = Number.isFinite(dz) ? dz : 0;
        if (isGlobal) {
            obj.position.x += mx * dt;
            obj.position.y += my * dt;
            obj.position.z += mz * dt;
        } else {
            // Local translation (along objects own axes) - translateX is on Object3D (mesh)
            const mesh = obj.mesh || obj;
            mesh.translateX(mx * dt);
            mesh.translateY(my * dt);
            mesh.translateZ(mz * dt);
        }
        this._syncPhysics(obj);
    }

    rotate(obj, x, y, z, isGlobal = true) {
        if (!obj) return;
        const dt = this.engine.time.deltaTime;
        if (isGlobal) {
            obj.rotation.x += (x || 0) * dt;
            obj.rotation.y += (y || 0) * dt;
            obj.rotation.z += (z || 0) * dt;
        } else {
            const mesh = obj.mesh || obj;
            mesh.rotateX((x || 0) * dt);
            mesh.rotateY((y || 0) * dt);
            mesh.rotateZ((z || 0) * dt);
        }
        this._syncPhysics(obj);
    }

    playAction(obj, actionName, speed = 1, loop = true, blendIn = 0.2, blendOut = 0.2, influence = 1.0, mode = 'Replace', interruptMode = 'Smooth') {
        if (obj && obj.playAction) {
            const nextSpeed = Number(speed);
            const loopEnabled = this._coerceBoolean(loop, true);
            return obj.playAction(
                actionName,
                loopEnabled,
                Number.isFinite(nextSpeed) ? nextSpeed : 1,
                parseFloat(blendIn) || 0,
                parseFloat(blendOut) || 0,
                Number.isFinite(Number(influence)) ? Number(influence) : 1.0,
                mode,
                interruptMode
            );
        }
        return null;
    }

    getCurrentAction(targetReference) {
        return this.Animation.getCurrentAction(targetReference);
    }

    stopAction(targetReference, actionName = '', fadeTime = 0) {
        return this.Animation.stopAction(targetReference, actionName, fadeTime);
    }

    setActionSpeed(targetReference, actionName = '', speed = 1.0) {
        return this.Animation.setActionSpeed(targetReference, actionName, speed);
    }

    setActionLoop(targetReference, actionName = '', loop = true) {
        return this.Animation.setActionLoop(targetReference, actionName, loop);
    }

    setActionPlayback(targetReference, actionName = '', isPlaying = true) {
        return this.Animation.setActionPlayback(targetReference, actionName, isPlaying);
    }

    setScale(obj, x, y, z, influence = 1) {
        if (!obj) return false;
        const mesh = obj.mesh || obj;
        if (!mesh || !mesh.scale) return false;

        const alpha = THREE.MathUtils.clamp(Number.isFinite(Number(influence)) ? Number(influence) : 1, 0, 1);
        const targetScale = this._tmpThreeVec.set(
            Number(x) || 0,
            Number(y) || 0,
            Number(z) || 0
        );

        if (alpha >= 0.999) {
            mesh.scale.copy(targetScale);
        } else {
            mesh.scale.lerp(targetScale, alpha);
        }

        this._syncPhysics(obj, { rebuildCollider: true });
        return true;
    }

    getPosition(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || typeof mesh.getWorldPosition !== 'function') return { x: 0, y: 0, z: 0 };
        mesh.getWorldPosition(this._tmpThreeVec);
        return {
            x: Number(this._tmpThreeVec.x) || 0,
            y: Number(this._tmpThreeVec.y) || 0,
            z: Number(this._tmpThreeVec.z) || 0
        };
    }

    getRotation(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || !mesh.rotation) return { x: 0, y: 0, z: 0 };
        return {
            x: Number(mesh.rotation.x) || 0,
            y: Number(mesh.rotation.y) || 0,
            z: Number(mesh.rotation.z) || 0
        };
    }

    getScale(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || !mesh.scale) return { x: 0, y: 0, z: 0 };
        return {
            x: Number(mesh.scale.x) || 0,
            y: Number(mesh.scale.y) || 0,
            z: Number(mesh.scale.z) || 0
        };
    }

    setMaterialSlot(obj, slotIndex, materialRef) {
        if (!this.engine || typeof this.engine.setGameObjectMaterialSlotRuntime !== 'function') return false;
        return this.engine.setGameObjectMaterialSlotRuntime(obj, slotIndex, materialRef);
    }

    setMaterialColor(obj, slotIndex, color, influence = 1) {
        if (!this.engine || typeof this.engine.setGameObjectMaterialSlotColor !== 'function') return false;
        return this.engine.setGameObjectMaterialSlotColor(obj, slotIndex, color, { influence });
    }

    getMaterialColor(obj, slotIndex) {
        if (!this.engine || typeof this.engine.getGameObjectMaterialSlotColor !== 'function') {
            return { x: 0, y: 0, z: 0 };
        }
        return this.engine.getGameObjectMaterialSlotColor(obj, slotIndex);
    }

    playSound(soundPath, origin = null, options = {}) {
        return this.Audio.play(soundPath, origin, options);
    }

    spawnPrefab(prefabPath, options = {}) {
        return this.Object.spawnPrefab(prefabPath, options);
    }

    setVisibility(target, notVisible = false, options = {}) {
        return this.Object.setVisibility(target, notVisible, options);
    }

    setActive(target, active = true, options = {}) {
        return this.Object.setActive(target, active, options);
    }

    destroyObject(target, options = {}) {
        return this.Object.destroy(target, options);
    }

    setDynamics(target, options = {}) {
        return this.Object.setDynamics(target, options);
    }

    setValue(target, valueType, value, influence = 1) {
        return this.Object.setValue(target, valueType, value, influence);
    }

    getValue(target, valueType = 'World Position') {
        return this.Object.getValue(target, valueType);
    }

    setParent(target, parent, options = {}) {
        return this.Object.setParent(target, parent, options);
    }

    clearParent(target, options = {}) {
        return this.Object.clearParent(target, options);
    }

    lookAt(target, options = {}) {
        return this.Object.lookAt(target, options);
    }

    faceTarget(target, options = {}) {
        return this.Object.faceTarget(target, options);
    }

    setMaterial(target, slotIndex, materialRef) {
        return this.Object.setMaterial(target, slotIndex, materialRef);
    }

    setColor(target, slotIndex, color, influence = 1) {
        return this.Object.setColor(target, slotIndex, color, influence);
    }

    getColor(target, slotIndex = 0) {
        return this.Object.getColor(target, slotIndex);
    }

    getOwner() {
        return this.Object.getOwner();
    }

    getObject(reference) {
        return this.Object.getObject(reference);
    }

    getObjects() {
        return this.Object.getObjects();
    }

    getObjectByTag(tag) {
        return this.Object.getObjectByTag(tag);
    }

    getObjectsByTag(tag) {
        return this.Object.getObjectsByTag(tag);
    }

    sendMessage(messageName, targetReference = undefined, content = undefined, options = {}) {
        return this.System.sendMessage(messageName, targetReference, content, options);
    }

    receiveMessage(message, messageNameOrHandler = '', handler = null) {
        return this.System.receiveMessage(message, messageNameOrHandler, handler);
    }

    runlogic(targetOrScope = 'global', logicName = '', options = {}) {
        if (!this.engine?.logicRunner) return false;

        const safeOptions = options && typeof options === 'object' ? options : {};
        const isGlobalTarget = this._isRunLogicGlobalTarget(targetOrScope);
        const safeLogicName = String(logicName || '').trim();

        if (isGlobalTarget) {
            if (!safeLogicName) {
                return this._runCurrentGlobalLogic(safeOptions);
            }

            return this._runLogicAssetOnTarget(
                this.engine.globalLogicHost || null,
                safeLogicName,
                safeOptions
            );
        }

        const target = this._resolveRunLogicTarget(targetOrScope);
        if (!target) return false;

        if (safeLogicName) {
            return this._runLogicAssetOnTarget(target, safeLogicName, safeOptions);
        }

        return this._runFirstLogicFromObject(target, safeOptions);
    }

    runLogic(targetOrScope = 'global', logicName = '', options = {}) {
        return this.runlogic(targetOrScope, logicName, options);
    }

    getAxisVector(targetOrAxis, axisName = '+X Axis') {
        return this.Object.getAxisVector(targetOrAxis, axisName);
    }

    raycast(targetOrOptions, options = {}) {
        return this.Object.raycast(targetOrOptions, options);
    }

    setPosition(targetReference, value, options = {}) {
        return this.Object.setPosition(targetReference, value, options);
    }

    setRotation(targetReference, value, options = {}) {
        return this.Object.setRotation(targetReference, value, options);
    }

    moveTo(targetReference, destination, options = {}) {
        return this.Object.moveTo(targetReference, destination, options);
    }

    motionSensor(targetOrOptions, options = {}) {
        return this.Object.motionSensor(targetOrOptions, options);
    }

    getScreenPosition(targetReference) {
        return this.Object.getScreenPosition(targetReference);
    }

    isOnScreen(targetOrOptions, options = {}) {
        return this.Object.isOnScreen(targetOrOptions, options);
    }

    onScreen(targetOrOptions, options = {}) {
        return this.Object.onScreen(targetOrOptions, options);
    }

    getBone(target, boneName) {
        return this.Object.getBone(target, boneName);
    }

    isValid(target) {
        return this.Object.isValid(target);
    }

    checkTag(target, tag) {
        return this.Object.checkTag(target, tag);
    }

    getName(target) {
        return this.Object.getName(target);
    }

    getVisibility(target) {
        return this.Object.getVisibility(target);
    }

    getParent(target) {
        return this.Object.getParent(target);
    }

    getChild(target) {
        return this.Object.getChild(target);
    }

    getChildAt(target, index = 0) {
        return this.Object.getChildAt(target, index);
    }

    getChildCount(target) {
        return this.Object.getChildCount(target);
    }

    getChildList(target) {
        return this.Object.getChildList(target);
    }

    getDistance(a, b, is2D = false) {
        return this.Object.getDistance(a, b, is2D);
    }

    getAngleBy(reference, target, options = {}) {
        return this.Object.getAngleBy(reference, target, options);
    }

    replaceMesh(target, srcModelRef, srcMeshName, targetMeshName, options = {}) {
        return this.Object.replaceMesh(target, srcModelRef, srcMeshName, targetMeshName, options);
    }

    isGround(target, distance = 0.1) {
        return this.Character.isGround(target, distance);
    }

    characterController(target, options = {}) {
        return this.Character.characterController(target, options);
    }

    thirdPersonCamera(camera, player, options = {}) {
        return this.Character.thirdPersonCamera(camera, player, options);
    }

    saveGame(fileName, slot = 0) {
        if (!this.engine || typeof this.engine.saveGame !== 'function') return Promise.resolve(null);
        return this.engine.saveGame(fileName, slot);
    }

    loadGame(fileName, slot = 0) {
        if (!this.engine || typeof this.engine.loadGame !== 'function') return Promise.resolve(null);
        return this.engine.loadGame(fileName, slot);
    }

    applyImpulse(obj, x, y, z) {
        if (!obj || !obj.body) return;
        if (obj.physicsType !== 'DYNAMIC') return;

        obj.body.wakeUp();
        obj.body.applyImpulse({ x: x || 0, y: y || 0, z: z || 0 }, true);
    }

    applyForce(obj, x, y, z) {
        if (!obj || !obj.body) return;
        if (obj.physicsType !== 'DYNAMIC') return;

        obj.body.wakeUp();
        obj.body.addForce({ x: x || 0, y: y || 0, z: z || 0 }, true);
    }

    jump(obj, force = 5, maxJumps = 1) {
        if (!obj || !obj.body) return;

        if (obj.physicsType === 'CHARACTER') {
            obj._kccJumpSpeed = Number(force) || 5;
            obj._kccMaxJumps = Math.max(1, Number(maxJumps) || 1);
            obj._kccJumpQueued = true;
            obj.body.wakeUp();
            return;
        }

        const grounded = this.isGrounded(obj);
        if (grounded) {
            obj._jumpCount = 0;
            obj._vVel = 0;
        }

        if ((obj._jumpCount || 0) < maxJumps) {
            obj._jumpCount = (obj._jumpCount || 0) + 1;
            obj.body.wakeUp();

            obj._vVel = force;
            obj._kineticActive = true;
            obj.body.setGravityScale(0, true); // Ensure custom arc takes over immediately
        }
    }

    setVelocity(obj, x, y, z, isGlobal = true) {
        if (!obj || !obj.body) return;
        if (obj.physicsType === 'NONE') return;

        obj.body.wakeUp();
        let vx = x || 0;
        let vy = y || 0;
        let vz = z || 0;

        if (!isGlobal) {
            const q = obj.mesh ? obj.mesh.quaternion : (obj.quaternion || new THREE.Quaternion());
            const v = new THREE.Vector3(vx, vy, vz).applyQuaternion(q);
            vx = v.x; vy = v.y; vz = v.z;
        }

        if (obj.physicsType === 'CHARACTER') {
            if (!obj._kccDesiredVelocity) obj._kccDesiredVelocity = new THREE.Vector3();
            obj._kccDesiredVelocity.set(vx, 0, vz);
            if (Math.abs(vy) > 0.0001) {
                obj._kccVerticalVelocity = vy;
                obj._kccGrounded = false;
            }
            return;
        }

        obj.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    }

    setAngularVelocity(obj, x, y, z, isGlobal = true) {
        if (!obj || !obj.body) return;
        if (obj.physicsType === 'NONE') return;
        if (obj.physicsType === 'CHARACTER') return;

        obj.body.wakeUp();
        let ax = x || 0;
        let ay = y || 0;
        let az = z || 0;

        if (!isGlobal) {
            const q = obj.mesh ? obj.mesh.quaternion : (obj.quaternion || new THREE.Quaternion());
            const v = new THREE.Vector3(ax, ay, az).applyQuaternion(q);
            ax = v.x; ay = v.y; az = v.z;
        }

        obj.body.setAngvel({ x: ax, y: ay, z: az }, true);
    }

    isGrounded(obj, distance = 0.1) {
        if (!obj || !obj.body || !this.engine.physicsWorld) return false;
        if (obj.physicsType === 'CHARACTER' && obj._kccGrounded !== undefined) {
            return !!obj._kccGrounded;
        }

        // Use the body translation (center of the collider) as the ray origin
        const pos = obj.body.translation();
        const startPos = new THREE.Vector3(pos.x, pos.y, pos.z);

        // Calculate distance from center to bottom
        let halfHeight = 0;
        if (obj.physicsSize) {
            halfHeight = obj.physicsSize.y * 0.5;
        } else {
            // Fallback for sphere or other types if physicsSize isn't set
            // (though it should be in GameObject)
        }

        const castDist = halfHeight + distance;

        const ray = new RAPIER.Ray(startPos, new THREE.Vector3(0, -1, 0));
        // castRay(ray, maxToi, solid, filterGroups, filterPredicate, filterExcludeCollider, filterExcludeRigidBody)
        const hitInfo = this.engine.physicsWorld.castRay(ray, castDist, true, null, null, null, obj.body);

        return hitInfo !== null;
    }

    getWidget(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidget(ref) : null;
    }

    getWidgetParent(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetParent(ref) : null;
    }

    getWidgetChildCount(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetChildCount(ref) : 0;
    }

    getWidgetChildByIndex(ref, index) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetChildByIndex(ref, index) : null;
    }

    getWidgetChildByName(ref, name) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetChildByName(ref, name) : null;
    }

    getWidgetChildList(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetChildList(ref) : [];
    }

    getWidgetRect(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetRect(ref) : { x: 0, y: 0, width: 0, height: 0 };
    }

    getWidgetScreenRect(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetScreenRect(ref) : { x: 0, y: 0, width: 0, height: 0 };
    }

    getWidgetChildRect(ref, childRefOrIndex = 0, relativeToRef = null, options = {}) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetChildRect(ref, childRefOrIndex, relativeToRef, options || {})
            : null;
    }

    getWidgetChildRects(ref, relativeToRef = null, options = {}) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetChildRects(ref, relativeToRef, options || {})
            : [];
    }

    getPanelChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getPanelChildRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    getGridLayoutChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutChildRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    getTabsPageRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getTabsPageRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    getDropdownOptionRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getDropdownOptionRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    guiScreenToLocalPoint(x = 0, y = 0) {
        return this.engine.guiManager ? this.engine.guiManager.guiScreenToLocalPoint(x, y) : { x: Number(x) || 0, y: Number(y) || 0 };
    }

    guiLocalToScreenPoint(x = 0, y = 0) {
        return this.engine.guiManager ? this.engine.guiManager.guiLocalToScreenPoint(x, y) : { x: Number(x) || 0, y: Number(y) || 0 };
    }

    scrollWidgetToChild(ref, childRef, options) {
        return this.engine.guiManager ? this.engine.guiManager.scrollWidgetToChild(ref, childRef, options || {}) : false;
    }

    scrollWidgetBy(ref, dx = 0, dy = 0, options) {
        return this.engine.guiManager ? this.engine.guiManager.scrollWidgetBy(ref, dx, dy, options || {}) : false;
    }

    getWidgetScroll(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetScroll(ref) : { x: 0, y: 0, maxX: 0, maxY: 0, percentX: 0, percentY: 0 };
    }

    setWidgetScroll(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetScroll(ref, options || {}) : false;
    }

    getVisibleChildRange(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getVisibleChildRange(ref) : { start: -1, end: -1, count: 0, visible: [] };
    }

    createWidget(options) {
        return this.engine.guiManager ? this.engine.guiManager.createWidgetRuntime(options || {}) : null;
    }

    createWidgetFromTemplate(templateRef, options) {
        return this.engine.guiManager ? this.engine.guiManager.instantiateWidgetTemplateRuntime(templateRef, options || {}) : null;
    }

    cloneWidget(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.cloneWidgetRuntime(ref, options || {}) : null;
    }

    destroyWidget(ref) {
        return this.engine.guiManager ? this.engine.guiManager.destroyWidgetRuntime(ref) : false;
    }

    clearWidgetChildren(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.clearWidgetChildrenRuntime(ref, options || {}) : 0;
    }

    setWidgetParent(ref, parentRef) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetParentRuntime(ref, parentRef || null) : false;
    }

    getWidgetSiblingIndex(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetSiblingIndex(ref) : -1;
    }

    setWidgetSiblingIndex(ref, index) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetSiblingIndexRuntime(ref, index) : false;
    }

    setGridLayoutSettings(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setGridLayoutSettingsRuntime(ref, options || {}) : false;
    }

    setVirtualGridItemCount(ref, itemCount) {
        return this.engine.guiManager ? this.engine.guiManager.setVirtualGridItemCount(ref, itemCount) : false;
    }

    setVirtualGridStartIndex(ref, startIndex) {
        return this.engine.guiManager ? this.engine.guiManager.setVirtualGridStartIndex(ref, startIndex) : false;
    }

    setVirtualGridInteractive(ref, interactive) {
        return this.engine.guiManager ? this.engine.guiManager.setVirtualGridInteractive(ref, interactive) : false;
    }

    scrollVirtualGrid(ref, delta = 1) {
        return this.engine.guiManager ? this.engine.guiManager.scrollVirtualGrid(ref, delta) : false;
    }

    getVirtualGridVisibleRange(ref) {
        return this.engine.guiManager
            ? this.engine.guiManager.getVirtualGridVisibleRange(ref)
            : { startIndex: 0, endIndex: 0, slotCount: 0, itemCount: 0, maxStartIndex: 0 };
    }

    getVirtualGridSlotRect(ref, slotIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getVirtualGridSlotRect(ref, slotIndex, relativeToRef) : null;
    }

    getVirtualGridItemRect(ref, virtualIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getVirtualGridItemRect(ref, virtualIndex, relativeToRef) : null;
    }

    refreshWidgetLayout(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.refreshWidgetLayoutRuntime(ref) : false;
    }

    setWidgetData(ref, key, value) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetRuntimeData(ref, key, value) : false;
    }

    getWidgetData(ref, key, fallback = null) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetRuntimeData(ref, key, fallback) : fallback;
    }

    clearWidgetData(ref, key = '') {
        return this.engine.guiManager ? this.engine.guiManager.clearWidgetRuntimeData(ref, key) : false;
    }

    bindWidgetField(ref, sourceKey, targetField) {
        return this.engine.guiManager ? this.engine.guiManager.bindWidgetField(ref, sourceKey, targetField) : false;
    }

    applyDataToWidget(ref, data) {
        return this.engine.guiManager ? this.engine.guiManager.applyDataToWidget(ref, data || {}) : false;
    }

    setWidgetStyleState(ref, state) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetStyleState(ref, state) : false;
    }

    setWidgetColor(ref, field, color) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetColor(ref, field, color) : false;
    }

    setWidgetOpacity(ref, opacity) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetValue(ref, 'Opacity', opacity) : false;
    }

    setSpriteWidgetTint(ref, color) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetTint(ref, color) : false;
    }

    setWidgetClass(ref, className) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetClass(ref, className) : false;
    }

    animateWidget(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.animateWidgetRuntime(ref, options || {}) : false;
    }

    setFocusedWidget(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusedWidget(ref, options || {}) : false;
    }

    getFocusedWidget() {
        return this.engine.guiManager ? this.engine.guiManager.getFocusedWidget() : null;
    }

    clearGuiFocus() {
        return this.engine.guiManager ? this.engine.guiManager.clearGuiFocus() : false;
    }

    setDefaultFocus(ref) {
        return this.engine.guiManager ? this.engine.guiManager.setDefaultFocus(ref) : false;
    }

    setFocusNavigation(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusNavigation(ref, options || {}) : false;
    }

    setFocusScope(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusScope(ref) : false;
    }

    getFocusScope() {
        return this.engine.guiManager ? this.engine.guiManager.getFocusScope() : null;
    }

    isWidgetFocused(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isWidgetFocused(ref) : false;
    }

    getFocusNeighbor(direction, options) {
        return this.engine.guiManager ? this.engine.guiManager.getFocusNeighbor(direction, options || {}) : null;
    }

    moveGuiFocus(direction, options) {
        return this.engine.guiManager ? this.engine.guiManager.moveGuiFocus(direction, options || {}) : null;
    }

    activateFocusedWidget(state = 'submit') {
        return this.engine.guiManager ? this.engine.guiManager.activateFocusedWidget(state) : false;
    }

    setInputContext(name = 'default') {
        return this.engine.guiManager ? this.engine.guiManager.setInputContext(name) : false;
    }

    getInputContext() {
        return this.engine.guiManager ? this.engine.guiManager.getInputContext() : 'default';
    }

    pushUiContext(name) {
        return this.engine.guiManager ? this.engine.guiManager.pushUiContext(name) : false;
    }

    popUiContext(expectedName = '') {
        return this.engine.guiManager ? this.engine.guiManager.popUiContext(expectedName) : '';
    }

    getActiveUiContext() {
        return this.engine.guiManager ? this.engine.guiManager.getActiveUiContext() : '';
    }

    lockWidgetGroup(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.lockWidgetGroup(ref) : false;
    }

    setWidgetText(ref, text) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetText(ref, text) : false;
    }

    getWidgetText(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetText(ref) : '';
    }

    getWidgetValue(ref, valueType) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetValue(ref, valueType) : 0;
    }

    setWidgetValue(ref, valueType, value) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetValue(ref, valueType, value) : false;
    }

    setWidgetVisible(ref, visible) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetVisible(ref, visible) : false;
    }

    setWidgetEnabled(ref, enabled) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetEnabled(ref, enabled) : false;
    }

    setWidgetInteractive(ref, interactive) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetInteractive(ref, interactive) : false;
    }

    getSwitchWidgetValue(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getSwitchWidgetValue(ref) : false;
    }

    setSwitchWidgetValue(ref, checked) {
        return this.engine.guiManager ? this.engine.guiManager.setSwitchWidgetValue(ref, checked) : false;
    }

    getSliderWidgetPercent(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getSliderWidgetPercent(ref) : 0;
    }

    setSliderWidgetPercent(ref, percent) {
        return this.engine.guiManager ? this.engine.guiManager.setSliderWidgetPercent(ref, percent) : false;
    }

    getGridLayoutWidgetChildCount(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildCount(ref) : 0;
    }

    getGridLayoutWidgetChildByIndex(ref, index) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildByIndex(ref, index) : null;
    }

    getGridLayoutWidgetChildByName(ref, name) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildByName(ref, name) : null;
    }

    setSpriteWidgetAnimation(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetActiveAnimation(ref, animationName) : false;
    }

    setSpriteWidgetTexture(ref, texturePath) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetTexture(ref, texturePath) : false;
    }

    setSpriteWidgetFrameRange(ref, animationName, startFrame, endFrame) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationFrameRange(ref, animationName, startFrame, endFrame) : false;
    }

    setSpriteWidgetAnimationFps(ref, animationName, fps) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationFps(ref, animationName, fps) : false;
    }

    setSpriteWidgetLoop(ref, animationName, loop) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationLoop(ref, animationName, loop) : false;
    }

    setSpriteWidgetFlip(ref, flipX, flipY) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetFlip(ref, flipX, flipY) : false;
    }

    getSpriteWidgetCurrentFrame(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.getSpriteWidgetCurrentFrame(ref, animationName) : 0;
    }

    setSpriteWidgetFrame(ref, frame, options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetFrame(ref, frame, options) : false;
    }

    stopSpriteWidgetAnimation(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.stopSpriteWidgetAnimation(ref, animationName) : false;
    }

    setSpriteWidgetPlayback(ref, isPlaying, options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationPlayback(ref, isPlaying, options) : false;
    }

    getProgressBarWidgetPercent(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getProgressBarWidgetPercent(ref) : 0;
    }

    setProgressBarWidgetPercent(ref, percent) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetPercent(ref, percent) : false;
    }

    getProgressBarWidgetFillEnd(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getProgressBarWidgetFillEnd(ref) : { x: 0, y: 0 };
    }

    setProgressBarWidgetMin(ref, minValue) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetMin(ref, minValue) : false;
    }

    setProgressBarWidgetMax(ref, maxValue) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetMax(ref, maxValue) : false;
    }

    setInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setInterface === 'function') {
            return manager.setInterface(ref);
        }
        return false;
    }

    addInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.addInterface === 'function') {
            return manager.addInterface(ref);
        }
        return false;
    }

    removeInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.removeInterface === 'function') {
            return manager.removeInterface(ref);
        }
        return false;
    }

    setCursorVisible(visible) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursorVisible === 'function') {
            return manager.setCursorVisible(!!visible);
        }

        const isVisible = !!visible;
        const cursorStyle = isVisible ? '' : 'none';
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;

        if (canvas?.style) {
            canvas.style.cursor = cursorStyle;
        }

        if (typeof document !== 'undefined' && document.body?.style) {
            document.body.style.cursor = cursorStyle;
        }

        return true;
    }

    setCursor(texturePath) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursor === 'function') {
            return manager.setCursor(texturePath);
        }
        return false;
    }

    setMousePosition(x, y) {
        const nx = Number(x);
        const ny = Number(y);
        const safeX = Number.isFinite(nx) ? nx : 0;
        const safeY = Number.isFinite(ny) ? ny : 0;

        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursorPosition === 'function') {
            return manager.setCursorPosition(safeX, safeY);
        }

        const input = this.engine?.input;
        if (!input || !input.mouse) return false;

        input.mouse.x = safeX;
        input.mouse.y = safeY;
        return true;
    }

    getMousePosition() {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.getCursorPosition === 'function') {
            return manager.getCursorPosition();
        }

        const input = this.engine?.input;
        if (!input || !input.mouse) return { x: 0, y: 0 };

        return {
            x: Number(input.mouse.x) || 0,
            y: Number(input.mouse.y) || 0
        };
    }

    _isRunLogicGlobalTarget(targetOrScope) {
        if (targetOrScope === null || targetOrScope === undefined) return true;
        if (typeof targetOrScope !== 'string') return false;

        const scope = targetOrScope.trim().toLowerCase();
        return scope === '' || scope === 'global';
    }

    _resolveRunLogicTarget(targetOrScope) {
        if (!targetOrScope) return null;
        if (typeof targetOrScope === 'string') return this.getObject(targetOrScope);
        return targetOrScope;
    }

    _runCurrentGlobalLogic(options = {}) {
        const runner = this.engine?.logicRunner;
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const globalHost = this.engine?.globalLogicHost || null;
        const logicData = runtimeScript?.instance?._json || null;

        if (!runner || !runtimeScript || !globalHost || !logicData) return false;

        runner.execute(globalHost, logicData, 'start', {
            ...(options.context && typeof options.context === 'object' ? options.context : {}),
            script: runtimeScript,
            invokedByApi: 'EDGE.runlogic'
        });
        return true;
    }

    _runLogicAssetOnTarget(target, logicName, options = {}) {
        const runner = this.engine?.logicRunner;
        if (!runner || !target || !logicName || typeof runner._runLogicAssetFromNode !== 'function') return false;

        return !!runner._runLogicAssetFromNode({
            nodeId: options.nodeId || 'api-runlogic',
            logicPath: logicName,
            target,
            context: {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                invokedByApi: 'EDGE.runlogic'
            }
        });
    }

    _runFirstLogicFromObject(target, options = {}) {
        const scripts = Array.isArray(target?.scripts) ? target.scripts : [];
        const script = scripts.find((entry) => (
            entry
            && entry.enabled !== false
            && String(entry.path || '').trim().toLowerCase().endsWith('.logic')
        ));

        if (!script) return false;

        const logicData = script.instance?._json || null;
        if (logicData) {
            this.engine.logicRunner.execute(target, logicData, 'start', {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                script,
                invokedByApi: 'EDGE.runlogic'
            });
            return true;
        }

        return this._runLogicAssetOnTarget(target, script.path, options);
    }

    _normalizeLogicPath(value) {
        return String(value == null ? '' : value).trim().replace(/\\/g, '/');
    }

    _buildLogicPathCandidates(value) {
        const candidates = new Set();
        const normalized = this._normalizeLogicPath(value).toLowerCase().replace(/\/+$/, '');
        if (!normalized) return candidates;
        candidates.add(normalized);
        candidates.add(normalized.replace(/^\/+/, ''));
        const parts = normalized.split('/').filter(Boolean);
        if (parts.length > 0) {
            const fileName = parts[parts.length - 1];
            candidates.add(fileName);
            if (fileName.endsWith('.logic')) candidates.add(fileName.slice(0, -6));
        }
        return candidates;
    }

    _logicPathMatches(leftPath, rightPath) {
        const left = this._buildLogicPathCandidates(leftPath);
        const right = this._buildLogicPathCandidates(rightPath);
        if (!left.size || !right.size) return false;
        for (const entry of left) {
            if (right.has(entry)) return true;
        }
        return false;
    }

    _resolveLogicStateByNameOrId(states, targetState) {
        const safeStates = Array.isArray(states) ? states : [];
        const rawState = String(targetState == null ? '' : targetState).trim();
        if (!rawState) return null;
        const lowerState = rawState.toLowerCase();
        return safeStates.find((state) => {
            if (!state) return false;
            const safeName = String(state.name == null ? '' : state.name).trim();
            const safeId = String(state.id == null ? '' : state.id).trim();
            return (safeName && safeName.toLowerCase() === lowerState)
                || (safeId && safeId.toLowerCase() === lowerState);
        }) || null;
    }

    _resolveLogicStateDisplayById(states, activeStateId) {
        const safeStates = Array.isArray(states) ? states : [];
        const safeId = String(activeStateId == null ? '' : activeStateId).trim();
        if (!safeId) return '';
        const state = safeStates.find((entry) => entry && String(entry.id || '').trim() === safeId) || null;
        return state ? (String(state.name || '').trim() || safeId) : safeId;
    }

    _findLogicScript(targetObject, logicHint = '') {
        if (!targetObject || !Array.isArray(targetObject.scripts)) return null;
        const scripts = targetObject.scripts.filter((entry) => {
            const path = String(entry && entry.path ? entry.path : '').trim().toLowerCase();
            return !!path && path.endsWith('.logic');
        });
        if (scripts.length === 0) return null;

        const safeHint = String(logicHint == null ? '' : logicHint).trim();
        if (!safeHint) return scripts[0];

        return scripts.find((entry) => this._logicPathMatches(entry.path, safeHint)) || scripts[0];
    }

    setLogicState(targetReference, stateName, logicPath = '') {
        if (!this.engine?.logicRunner || !stateName) return false;
        if (this._isRunLogicGlobalTarget(targetReference)) {
            return this.setGlobalLogicState(stateName);
        }

        const target = this._resolveRunLogicTarget(targetReference);
        const script = this._findLogicScript(target, logicPath);
        const logicData = script && script.instance ? script.instance._json : null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const state = this._resolveLogicStateByNameOrId(states, stateName);
        if (!target || !script || !logicData || !state) return false;

        if (typeof this.engine.logicRunner._setRuntimeScriptActiveState === 'function') {
            this.engine.logicRunner._setRuntimeScriptActiveState(script, state.id, {
                objectName: target && target.name ? String(target.name) : '',
                object: target
            });
        } else {
            if (!script.state || typeof script.state !== 'object') script.state = {};
            script.state.activeStateId = state.id;
        }

        this.engine.logicRunner.execute(target, logicData, 'start', { script });
        return true;
    }

    getLogicState(targetReference, logicPath = '') {
        const target = this._resolveRunLogicTarget(targetReference);
        const script = this._findLogicScript(target, logicPath);
        const logicData = script && script.instance ? script.instance._json : null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const activeStateId = script && script.state ? script.state.activeStateId : '';
        return this._resolveLogicStateDisplayById(states, activeStateId);
    }

    setGlobalLogicState(stateName) {
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const logicData = runtimeScript?.instance?._json || null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const state = this._resolveLogicStateByNameOrId(states, stateName);
        if (!this.engine?.logicRunner || !runtimeScript || !logicData || !state) return false;

        if (typeof this.engine.logicRunner._setGlobalLogicActiveState === 'function') {
            this.engine.logicRunner._setGlobalLogicActiveState(state.id);
        } else {
            if (!runtimeScript.state || typeof runtimeScript.state !== 'object') runtimeScript.state = {};
            runtimeScript.state.activeStateId = state.id;
        }

        this.engine.logicRunner.execute(this.engine.globalLogicHost, logicData, 'start', { script: runtimeScript });
        return true;
    }

    getGlobalLogicState() {
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const logicData = runtimeScript?.instance?._json || null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const activeStateId = runtimeScript && runtimeScript.state ? runtimeScript.state.activeStateId : '';
        return this._resolveLogicStateDisplayById(states, activeStateId);
    }
    // --- UTILS ---

    _syncPhysics(obj, options = null) {
        if (!obj) return;
        const shouldRebuildCollider = !!(options && options.rebuildCollider);
        if (
            shouldRebuildCollider
            && obj.physicsType !== 'NONE'
            && typeof obj.initPhysicsBody === 'function'
        ) {
            obj.initPhysicsBody(this.engine);
            return;
        }
        if (obj.body && obj.physicsType !== 'NONE' && obj.syncPhysicsToMesh) {
            obj.syncPhysicsToMesh();
        }
    }
}








