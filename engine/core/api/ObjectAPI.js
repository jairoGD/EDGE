import * as THREE from 'three';
import { SceneQueryService } from '../services/SceneQueryService.js?v=2';
import { TransformOpsService } from '../services/TransformOpsService.js?v=1';
import { BoneObject } from '../BoneObject.js?v=1';

export class ObjectAPI {
    constructor(engine) {
        this.engine = engine;
        this._boneObjects = new WeakMap();
        this.sceneQuery = new SceneQueryService(engine, {
            resolveGameObject: (reference) => this._resolveGameObject(reference),
            getObject3D: (target) => this._getObject3D(target),
            toVector3: (value, fallback) => this._toVector3(value, fallback),
            resolveAxisVector: (axisName) => this._resolveAxisVector(axisName),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            isRuntimeVisibleGameObject: (target) => this._isRuntimeVisibleGameObject(target),
            resolveHitGameObjectFromObject3D: (object3d) => this._resolveHitGameObjectFromObject3D(object3d),
            getCanvasViewportSize: () => this._getCanvasViewportSize()
        });
        this.transformOps = new TransformOpsService(engine, {
            resolveGameObject: (reference) => this._resolveGameObject(reference),
            toVector3: (value, fallback) => this._toVector3(value, fallback),
            getValue: (target, valueType) => this.getValue(target, valueType),
            setValue: (target, valueType, value, influence) => this.setValue(target, valueType, value, influence),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            setWorldPositionVector: (target, worldPos) => this._setWorldPositionVector(target, worldPos)
        });
    }

    _getLogicRunner() {
        return this.engine && this.engine.logicRunner ? this.engine.logicRunner : null;
    }

    _resolveGameObject(reference) {
        if (!reference) return null;
        if (typeof reference !== 'string') return reference;

        const engine = this.engine;
        if (!engine) return null;

        const trimmed = String(reference).trim();
        if (!trimmed) return null;

        if (trimmed === '@camera') {
            if (typeof engine._resolveActiveCameraReference === 'function') {
                const activeRef = engine._resolveActiveCameraReference(engine.camera);
                if (activeRef && activeRef.gameObject) return activeRef.gameObject;
            }
            if (!engine._apiCameraProxy) engine._apiCameraProxy = { name: '@camera', mesh: engine.camera };
            engine._apiCameraProxy.mesh = engine.camera;
            return engine._apiCameraProxy;
        }

        if (typeof engine.getGameObjectByUUID === 'function') {
            const byUuid = engine.getGameObjectByUUID(trimmed);
            if (byUuid) return byUuid;
        }
        if (typeof engine.getGameObjectByName === 'function') {
            const byName = engine.getGameObjectByName(trimmed);
            if (byName) return byName;
        }
        return null;
    }

    _getObject3D(target) {
        if (!target) return null;
        if (target.isEdgeBone && target.bone && target.bone.isObject3D) return target.bone;
        if (target.isObject3D) return target;
        if (target.mesh && target.mesh.isObject3D) return target.mesh;
        return null;
    }

    _getMeshEntries(targetReference) {
        const target = this._resolveGameObject(targetReference);
        const root = this._getObject3D(target);
        if (!root) return [];

        const entries = [];
        const addNode = (node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.geometry) return;
            if (target && node.userData?.gameObject && node.userData.gameObject !== target) return;
            entries.push({ node, index: entries.length });
        };

        if (typeof root.traverse === 'function') root.traverse(addNode);
        else addNode(root);
        return entries;
    }

    _getMeshEntryName(entry) {
        const node = entry?.node;
        const sourceName = String(node?.userData?.__edgeSourceMeshName || '').trim();
        return sourceName || String(node?.name || `Mesh ${Number(entry?.index || 0) + 1}`);
    }

    _resolveMeshEntry(targetReference, meshReference = 0) {
        const entries = this._getMeshEntries(targetReference);
        if (entries.length === 0) return null;

        const index = Number(meshReference);
        if (typeof meshReference === 'number' && Number.isInteger(index)) {
            return entries[index] || null;
        }

        const requested = String(meshReference ?? '').trim();
        if (!requested) return entries[0];
        const exact = entries.find((entry) => (
            entry.node.name === requested
            || this._getMeshEntryName(entry) === requested
            || entry.node.uuid === requested
        ));
        if (exact) return exact;

        const requestedLower = requested.toLowerCase();
        return entries.find((entry) => (
            String(entry.node.name || '').toLowerCase() === requestedLower
            || this._getMeshEntryName(entry).toLowerCase() === requestedLower
            || String(entry.node.uuid || '').toLowerCase() === requestedLower
        )) || null;
    }

    _describeMesh(entry) {
        if (!entry || !entry.node || !entry.node.geometry) return null;
        const { node, index } = entry;
        const geometry = node.geometry;
        const position = typeof geometry.getAttribute === 'function'
            ? geometry.getAttribute('position')
            : geometry.attributes?.position;
        const indexAttribute = geometry.index || null;
        const attributes = Object.entries(geometry.attributes || {}).map(([name, attribute]) => ({
            name,
            itemSize: Number(attribute?.itemSize) || 0,
            count: Number(attribute?.count) || 0,
            normalized: !!attribute?.normalized
        }));
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        const vertexCount = Number(position?.count) || 0;
        const indexCount = Number(indexAttribute?.count) || 0;

        return {
            index,
            name: this._getMeshEntryName(entry),
            uuid: String(node.uuid || ''),
            type: node.isSkinnedMesh ? 'skinned-mesh' : 'mesh',
            visible: node.visible !== false,
            vertexCount,
            triangleCount: Math.floor((indexAttribute ? indexCount : vertexCount) / 3),
            indexed: !!indexAttribute,
            attributes,
            materialNames: materials.filter(Boolean).map((material) => String(material.name || 'DefaultMaterial'))
        };
    }

    _getMeshPositionAttribute(entry) {
        const geometry = entry?.node?.geometry;
        if (!geometry) return null;
        return typeof geometry.getAttribute === 'function'
            ? geometry.getAttribute('position')
            : geometry.attributes?.position || null;
    }

    _ensureWritableMeshGeometry(entry) {
        const node = entry?.node;
        if (!node?.geometry) return null;
        node.userData = node.userData || {};
        if (node.userData.__edgeRuntimeGeometryWritable !== true) {
            node.geometry = node.geometry.clone();
            node.userData.__edgeRuntimeGeometryWritable = true;
        }
        return node.geometry;
    }

    _finalizeMeshGeometryUpdate(geometry, recomputeNormals = true) {
        if (!geometry) return;
        if (recomputeNormals && typeof geometry.computeVertexNormals === 'function') geometry.computeVertexNormals();
        if (typeof geometry.computeBoundingBox === 'function') geometry.computeBoundingBox();
        if (typeof geometry.computeBoundingSphere === 'function') geometry.computeBoundingSphere();
    }

    getMeshes(targetReference) {
        return this._getMeshEntries(targetReference)
            .map((entry) => this._describeMesh(entry))
            .filter(Boolean);
    }

    getMesh(targetReference, meshReference = 0) {
        return this._describeMesh(this._resolveMeshEntry(targetReference, meshReference));
    }

    getMeshNames(targetReference) {
        return this.getMeshes(targetReference).map((mesh) => mesh.name);
    }

    getMeshVertices(targetReference, meshReference = 0, options = {}) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        const position = this._getMeshPositionAttribute(entry);
        if (!position) return [];

        const opts = options && typeof options === 'object' ? options : {};
        const start = Math.max(0, Math.min(position.count, Math.floor(Number(opts.start) || 0)));
        const requestedCount = Number(opts.count);
        const end = Number.isFinite(requestedCount)
            ? Math.max(start, Math.min(position.count, start + Math.max(0, Math.floor(requestedCount))))
            : position.count;
        const worldSpace = String(opts.space || 'local').toLowerCase() === 'world';
        if (worldSpace) entry.node.updateWorldMatrix(true, false);

        const point = new THREE.Vector3();
        const vertices = [];
        for (let vertexIndex = start; vertexIndex < end; vertexIndex += 1) {
            point.fromBufferAttribute(position, vertexIndex);
            if (worldSpace) point.applyMatrix4(entry.node.matrixWorld);
            vertices.push({ x: point.x, y: point.y, z: point.z });
        }
        return vertices;
    }

    getMeshIndices(targetReference, meshReference = 0) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        const indexAttribute = entry?.node?.geometry?.index || null;
        if (!indexAttribute) return [];
        return Array.from(indexAttribute.array || []);
    }

    setMeshVisible(targetReference, meshReference = 0, visible = true) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        if (!entry?.node) return false;
        entry.node.userData = entry.node.userData || {};
        entry.node.userData.__edgeRuntimeMeshVisible = visible !== false;
        entry.node.visible = entry.node.userData.__edgeRuntimeMeshVisible;
        return true;
    }

    setMeshVertex(targetReference, meshReference, vertexIndex, value, options = {}) {
        return this.setMeshVertices(targetReference, meshReference, [value], {
            ...(options && typeof options === 'object' ? options : {}),
            start: vertexIndex
        }) === 1;
    }

    setMeshVertices(targetReference, meshReference = 0, vertices = [], options = {}) {
        if (!Array.isArray(vertices) || vertices.length === 0) return 0;
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        if (!entry) return 0;

        const opts = options && typeof options === 'object' ? options : {};
        const geometry = this._ensureWritableMeshGeometry(entry);
        const position = geometry && (typeof geometry.getAttribute === 'function'
            ? geometry.getAttribute('position')
            : geometry.attributes?.position);
        if (!position) return 0;

        const start = Math.max(0, Math.floor(Number(opts.start) || 0));
        const worldSpace = String(opts.space || 'local').toLowerCase() === 'world';
        if (worldSpace) entry.node.updateWorldMatrix(true, false);
        const worldToLocal = worldSpace ? new THREE.Matrix4().copy(entry.node.matrixWorld).invert() : null;
        const point = new THREE.Vector3();
        const limit = Math.min(vertices.length, Math.max(0, position.count - start));

        for (let offset = 0; offset < limit; offset += 1) {
            point.copy(this._toVector3(vertices[offset]));
            if (worldToLocal) point.applyMatrix4(worldToLocal);
            position.setXYZ(start + offset, point.x, point.y, point.z);
        }

        if (limit === 0) return 0;
        position.needsUpdate = true;
        this._finalizeMeshGeometryUpdate(geometry, opts.recomputeNormals !== false);
        return limit;
    }

    _findBoneOwner(bone, fallbackOwner = null) {
        if (fallbackOwner && fallbackOwner.mesh) return fallbackOwner;
        let cursor = bone || null;
        while (cursor) {
            if (cursor.userData && cursor.userData.gameObject) return cursor.userData.gameObject;
            cursor = cursor.parent || null;
        }

        const gameObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
            ? this.engine.getAllGameObjects()
            : (this.engine && Array.isArray(this.engine.gameObjects) ? this.engine.gameObjects : []);
        return gameObjects.find((gameObject) => {
            let node = bone || null;
            while (node) {
                if (node === gameObject.mesh) return true;
                node = node.parent || null;
            }
            return false;
        }) || null;
    }

    _wrapBone(owner, bone) {
        if (!bone || !bone.isBone) return null;
        const resolvedOwner = this._findBoneOwner(bone, owner);
        let wrapped = this._boneObjects.get(bone);
        if (!wrapped) {
            wrapped = new BoneObject(this, resolvedOwner, bone);
            this._boneObjects.set(bone, wrapped);
        } else {
            wrapped._bind(resolvedOwner, bone);
        }
        return wrapped;
    }

    _isRuntimeVisibleGameObject(target) {
        return !!(
            target
            && target.enabled !== false
            && !(target.runtimeInvisible === true || target.invisible === true)
        );
    }

    _resolveHitGameObjectFromObject3D(object3d) {
        let cursor = object3d || null;
        while (cursor) {
            if (cursor.userData && cursor.userData.gameObject) return cursor.userData.gameObject;
            cursor = cursor.parent || null;
        }
        return null;
    }

    _getCanvasViewportSize() {
        const canvas = this.engine && this.engine.canvas
            ? this.engine.canvas
            : (this.engine && this.engine.renderer ? this.engine.renderer.domElement : null);
        const rect = canvas && typeof canvas.getBoundingClientRect === 'function'
            ? canvas.getBoundingClientRect()
            : null;
        const width = Math.max(1, Number(rect && rect.width) || Number(canvas && canvas.clientWidth) || window.innerWidth || 1);
        const height = Math.max(1, Number(rect && rect.height) || Number(canvas && canvas.clientHeight) || window.innerHeight || 1);
        return { width, height };
    }

    _setWorldPositionVector(target, worldPosition) {
        const object3d = this._getObject3D(target);
        if (!object3d || !worldPosition) return false;

        const next = worldPosition.clone();
        const parent = object3d.parent;
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            parent.worldToLocal(next);
        }

        object3d.position.copy(next);
        object3d.updateMatrixWorld(true);
        if (target && typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
        return true;
    }

    _toVector3(value, fallback = { x: 0, y: 0, z: 0 }) {
        if (value instanceof THREE.Vector3) return value.clone();
        const source = value && typeof value === 'object' ? value : fallback;
        return new THREE.Vector3(
            Number(source && source.x) || 0,
            Number(source && source.y) || 0,
            Number(source && source.z) || 0
        );
    }

    _resolveFocusPosition(options = {}) {
        const focusReference = options.atObject ?? options.target ?? options.focus;
        if (focusReference !== undefined && focusReference !== null && focusReference !== '') {
            if (
                typeof focusReference === 'object'
                && focusReference !== null
                && !focusReference.mesh
                && !focusReference.isObject3D
                && !focusReference.isEdgeBone
                && ('x' in focusReference || 'y' in focusReference || 'z' in focusReference)
            ) {
                return this._toVector3(focusReference);
            }
            const atObject = this._resolveGameObject(focusReference);
            if (!atObject) return null;
            return this._getWorldPositionVector(atObject);
        }

        if (options.position !== undefined && options.position !== null) {
            return this._toVector3(options.position);
        }

        return null;
    }

    _normalizeLookAtOptions(focusOrOptions = {}, options = {}) {
        const extraOptions = options && typeof options === 'object' ? options : {};
        const source = focusOrOptions && typeof focusOrOptions === 'object' ? focusOrOptions : null;
        const optionKeys = [
            'atObject', 'target', 'focus', 'position', 'front', 'frontAxis', 'rotAxis',
            'rotationAxis', 'axis', 'weight', 'influence', 'turnSpeed', 'speed', 'mode'
        ];
        const isTargetObject = !!(source && (source.mesh || source.isObject3D || source.isEdgeBone));
        const isOptionsObject = !!(
            source
            && !isTargetObject
            && optionKeys.some((key) => Object.prototype.hasOwnProperty.call(source, key))
        );
        const normalized = isOptionsObject ? { ...source, ...extraOptions } : { ...extraOptions };

        if (!isOptionsObject && focusOrOptions !== undefined && focusOrOptions !== null && focusOrOptions !== '') {
            if (
                source
                && !source.mesh
                && !source.isObject3D
                && !source.isEdgeBone
                && ('x' in source || 'y' in source || 'z' in source)
            ) {
                normalized.position = focusOrOptions;
            } else {
                normalized.atObject = focusOrOptions;
            }
        }

        if (normalized.front === undefined && normalized.frontAxis !== undefined) normalized.front = normalized.frontAxis;
        const rotationAxis = normalized.rotationAxis ?? normalized.axis;
        if (normalized.rotAxis === undefined && rotationAxis !== undefined) normalized.rotAxis = rotationAxis;
        if (normalized.turnSpeed === undefined && normalized.speed !== undefined) normalized.turnSpeed = normalized.speed;
        return normalized;
    }

    _getWorldPositionVector(target) {
        const object3d = this._getObject3D(target);
        const out = new THREE.Vector3();
        if (object3d && typeof object3d.getWorldPosition === 'function') {
            object3d.getWorldPosition(out);
            return out;
        }
        if (target && target.position) {
            out.set(
                Number(target.position.x) || 0,
                Number(target.position.y) || 0,
                Number(target.position.z) || 0
            );
        }
        return out;
    }

    _resolveAxisVector(axisName) {
        const axis = String(axisName || '-Z Axis').trim();
        if (axis === '+X Axis' || axis === '+X') return new THREE.Vector3(1, 0, 0);
        if (axis === '-X Axis' || axis === '-X') return new THREE.Vector3(-1, 0, 0);
        if (axis === '+Y Axis' || axis === '+Y') return new THREE.Vector3(0, 1, 0);
        if (axis === '-Y Axis' || axis === '-Y') return new THREE.Vector3(0, -1, 0);
        if (axis === '+Z Axis' || axis === '+Z') return new THREE.Vector3(0, 0, 1);
        return new THREE.Vector3(0, 0, -1);
    }

    _resolvePlanarFrontAxis(axisName) {
        const axis = String(axisName || '-Z Axis').trim();
        if (axis === '+X Axis' || axis === '+X') return new THREE.Vector3(1, 0, 0);
        if (axis === '-X Axis' || axis === '-X') return new THREE.Vector3(-1, 0, 0);
        if (axis === '+Z Axis' || axis === '+Z') return new THREE.Vector3(0, 0, 1);
        return new THREE.Vector3(0, 0, -1);
    }

    _setWorldQuaternion(target, worldQuat) {
        const runner = this._getLogicRunner();
        if (runner && typeof runner._setWorldQuaternion === 'function') {
            runner._setWorldQuaternion(target, worldQuat);
            return;
        }

        const object3d = this._getObject3D(target);
        if (!object3d || !(worldQuat instanceof THREE.Quaternion)) return;

        const localQuat = worldQuat.clone();
        const parent = object3d.parent;
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            const parentQuat = new THREE.Quaternion();
            parent.getWorldQuaternion(parentQuat);
            localQuat.premultiply(parentQuat.invert());
        }

        object3d.quaternion.copy(localQuat.normalize());
        object3d.updateMatrixWorld(true);
        if (target && typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
    }

    _applyVisibility(target, invisible) {
        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        if (target && Object.prototype.hasOwnProperty.call(target, 'runtimeInvisible')) {
            target.runtimeInvisible = !!invisible;
        } else if (target && Object.prototype.hasOwnProperty.call(target, 'invisible')) {
            target.invisible = !!invisible;
        }
        object3d.visible = !invisible;
        return true;
    }

    spawnPrefab(prefabPath, options = {}) {
        const runner = this._getLogicRunner();
        if (!runner || typeof runner.spawnPrefabFromLogic !== 'function') return null;

        const opts = options && typeof options === 'object' ? options : {};
        const atObject = this._resolveGameObject(opts.atObject || null);
        const position = this._toVector3(opts.position || { x: 0, y: 0, z: 0 });
        const offsetAdjust = this._toVector3(opts.offsetAdjust || { x: 0, y: 0, z: 0 });
        const local = !!opts.local;
        const lifeTimeMs = Number(opts.lifeTimeMs);

        return runner.spawnPrefabFromLogic(
            prefabPath,
            atObject,
            position,
            offsetAdjust,
            local,
            Number.isFinite(lifeTimeMs) ? lifeTimeMs : 0,
            null
        );
    }

    getObject(reference) {
        return this.sceneQuery.getObject(reference);
    }

    getObjects() {
        return this.sceneQuery.getObjects();
    }

    getObjectByTag(tag) {
        return this.sceneQuery.getObjectByTag(tag);
    }

    getObjectsByTag(tag) {
        return this.sceneQuery.getObjectsByTag(tag);
    }

    _findVariable(targetReference, variableName) {
        const target = this._resolveGameObject(targetReference);
        const name = String(variableName == null ? '' : variableName).trim();
        if (!target || !name || !Array.isArray(target.vars)) return { target, variable: null };
        const variable = target.vars.find((entry) => (
            entry && String(entry.name || '').trim() === name
        )) || null;
        return { target, variable };
    }

    getVariable(targetReference, variableName, fallback = null) {
        const { target, variable } = this._findVariable(targetReference, variableName);
        if (!variable) return fallback;
        const runner = this._getLogicRunner();
        if (runner && typeof runner._registerVariableValueOwner === 'function') {
            runner._registerVariableValueOwner(variable.value, {
                scope: 'object',
                varName: String(variable.name || variableName || '').trim(),
                variable,
                target
            });
        }
        return variable.value;
    }

    setVariable(targetReference, variableName, value) {
        const { target, variable } = this._findVariable(targetReference, variableName);
        if (!target || !variable) return false;
        const runner = this._getLogicRunner();
        if (runner && typeof runner._applyLogicVariableOperation === 'function') {
            return runner._applyLogicVariableOperation(variable, value, 'Assign', {
                scope: 'object',
                varName: String(variable.name || variableName || '').trim(),
                variable,
                target,
                objectName: String(target.name || '')
            });
        }
        variable.value = runner && typeof runner._coerceLogicVariableValue === 'function'
            ? runner._coerceLogicVariableValue(variable.type, value)
            : value;
        return true;
    }

    hasVariable(targetReference, variableName) {
        return !!this._findVariable(targetReference, variableName).variable;
    }

    getVariableNames(targetReference) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !Array.isArray(target.vars)) return [];
        return target.vars
            .map((entry) => String(entry && entry.name || '').trim())
            .filter(Boolean);
    }

    getAxisVector(targetOrAxis, axisName = '+X Axis') {
        return this.sceneQuery.getAxisVector(targetOrAxis, axisName);
    }

    move(targetReference, x, y, z, isGlobal = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const dtRaw = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        const dt = Number.isFinite(dtRaw) ? dtRaw : 0;
        const movement = this._toVector3({ x, y, z }).multiplyScalar(dt);
        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        if (isGlobal) {
            object3d.position.add(movement);
        } else {
            object3d.translateX(movement.x);
            object3d.translateY(movement.y);
            object3d.translateZ(movement.z);
        }

        this._syncPhysics(target);
        return true;
    }

    rotate(targetReference, x, y, z, isGlobal = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const dtRaw = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        const dt = Number.isFinite(dtRaw) ? dtRaw : 0;
        const rotation = this._toVector3({ x, y, z }).multiplyScalar(dt);
        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        if (isGlobal) {
            object3d.rotation.x += rotation.x;
            object3d.rotation.y += rotation.y;
            object3d.rotation.z += rotation.z;
        } else {
            object3d.rotateX(rotation.x);
            object3d.rotateY(rotation.y);
            object3d.rotateZ(rotation.z);
        }

        this._syncPhysics(target);
        return true;
    }

    setPosition(targetReference, value, options = {}) {
        return this.transformOps.setPosition(targetReference, value, options);
    }

    setRotation(targetReference, value, options = {}) {
        return this.transformOps.setRotation(targetReference, value, options);
    }

    moveTo(targetReference, destination, options = {}) {
        return this.transformOps.moveTo(targetReference, destination, options);
    }

    setScale(targetReference, x, y, z, influence = 1) {
        const target = this._resolveGameObject(targetReference);
        const object3d = this._getObject3D(target);
        if (!target || !object3d) return false;

        const alpha = THREE.MathUtils.clamp(Number.isFinite(Number(influence)) ? Number(influence) : 1, 0, 1);
        const scale = this._toVector3({ x, y, z });
        if (alpha >= 0.999) object3d.scale.copy(scale);
        else object3d.scale.lerp(scale, alpha);

        this._syncPhysics(target, { rebuildCollider: true });
        return true;
    }

    motionSensor(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.motionSensor(targetOrOptions, maybeOptions);
    }

    raycast(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.raycast(targetOrOptions, maybeOptions);
    }

    getScreenPosition(targetReference) {
        return this.sceneQuery.getScreenPosition(targetReference);
    }

    isOnScreen(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.isOnScreen(targetOrOptions, maybeOptions);
    }

    onScreen(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.onScreen(targetOrOptions, maybeOptions);
    }

    setVisibility(targetReference, invisible = false, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const includeChildren = !!(options && options.includeChildren);
        const applied = this._applyVisibility(target, invisible);
        if (!applied || !includeChildren) return applied;

        const rootObject3D = this._getObject3D(target);
        if (!rootObject3D || typeof rootObject3D.traverse !== 'function') return applied;

        rootObject3D.traverse((node) => {
            if (!node || !node.userData) return;
            const childTarget = node.userData.gameObject;
            if (!childTarget || childTarget === target) return;
            this._applyVisibility(childTarget, invisible);
        });

        return true;
    }

    setActive(targetReference, active = true, options = {}) {
        return this.setEnabled(targetReference, !!active, options);
    }

    setEnabled(targetReference, enabled, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.setGameObjectEnabled !== 'function') return false;

        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        return !!engine.setGameObjectEnabled(target, !!enabled, options || {});
    }

    destroy(targetReference, options = {}) {
        const engine = this.engine;
        if (!engine) return false;

        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const includeChildren = !!(options && options.includeChildren);
        if (includeChildren && typeof engine.removeGameObjectRecursive === 'function') {
            engine.removeGameObjectRecursive(target);
            return true;
        }
        if (typeof engine.removeGameObject === 'function') {
            engine.removeGameObject(target);
            return true;
        }
        return false;
    }

    setDynamics(targetReference, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const opts = options && typeof options === 'object' ? options : {};
        const suspend = !!opts.suspend;
        const ghost = !!opts.ghost;
        const runner = this._getLogicRunner();

        if (runner && typeof runner._setSuspendState === 'function') {
            runner._setSuspendState(target, suspend);
        } else if (target.body && typeof target.body.setEnabled === 'function') {
            target.body.setEnabled(!suspend);
            if (!suspend && typeof target.body.wakeUp === 'function') target.body.wakeUp();
            if (suspend && typeof target.body.sleep === 'function') target.body.sleep();
        }

        if (runner && typeof runner._setGhostState === 'function') {
            runner._setGhostState(target, ghost);
        }

        return true;
    }

    setValue(targetReference, valueType, value, influence = 1) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const runner = this._getLogicRunner();
        const vec = this._toVector3(value);
        const type = String(valueType || 'World Position');

        if (runner && typeof runner._applySetValue === 'function') {
            runner._applySetValue(target, type, vec, influence);
            return true;
        }

        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        if (type === 'Local Position' || type === 'Local Transform') {
            object3d.position.copy(vec);
            if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
            return true;
        }

        if (type === 'Scale') {
            object3d.scale.copy(vec);
            object3d.updateMatrixWorld(true);
            if (target.physicsType !== 'NONE' && typeof target.initPhysicsBody === 'function') {
                target.initPhysicsBody(this.engine);
            } else if (typeof target.syncPhysicsToMesh === 'function') {
                target.syncPhysicsToMesh();
            }
            return true;
        }

        if (type === 'World Position' || type === 'World Transform') {
            this._setWorldPositionVector(target, vec);
            return true;
        }

        if (type === 'Local Angle') {
            object3d.rotation.set(vec.x, vec.y, vec.z);
            object3d.updateMatrixWorld(true);
            if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
            return true;
        }

        if (type === 'World Angle') {
            const worldQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(vec.x, vec.y, vec.z, 'XYZ'));
            this._setWorldQuaternion(target, worldQuat);
            return true;
        }

        return false;
    }

    getValue(targetReference, valueType = 'World Position') {
        const target = this._resolveGameObject(targetReference);
        if (!target) return { x: 0, y: 0, z: 0 };

        const runner = this._getLogicRunner();
        if (runner && typeof runner._readValueFromTarget === 'function') {
            return runner._readValueFromTarget(target, valueType);
        }

        const object3d = this._getObject3D(target);
        if (!object3d) return { x: 0, y: 0, z: 0 };

        if (valueType === 'Scale') {
            return {
                x: Number(object3d.scale.x) || 0,
                y: Number(object3d.scale.y) || 0,
                z: Number(object3d.scale.z) || 0
            };
        }

        return {
            x: Number(object3d.position.x) || 0,
            y: Number(object3d.position.y) || 0,
            z: Number(object3d.position.z) || 0
        };
    }

    setMaterial(targetReference, slotIndex, materialRef) {
        const engine = this.engine;
        const target = this._resolveGameObject(targetReference);
        if (!target || !engine || typeof engine.setGameObjectMaterialSlotRuntime !== 'function') return false;
        return engine.setGameObjectMaterialSlotRuntime(target, slotIndex, materialRef);
    }

    setMaterialSlot(targetReference, slotIndex, materialRef) {
        return this.setMaterial(targetReference, slotIndex, materialRef);
    }

    setColor(targetReference, slotIndex, color, influence = 1) {
        const engine = this.engine;
        const target = this._resolveGameObject(targetReference);
        if (!target || !engine || typeof engine.setGameObjectMaterialSlotColor !== 'function') return false;
        return engine.setGameObjectMaterialSlotColor(target, slotIndex, color, { influence });
    }

    setMaterialColor(targetReference, slotIndex, color, influence = 1) {
        return this.setColor(targetReference, slotIndex, color, influence);
    }

    getColor(targetReference, slotIndex) {
        const engine = this.engine;
        const target = this._resolveGameObject(targetReference);
        if (!target || !engine || typeof engine.getGameObjectMaterialSlotColor !== 'function') {
            return { x: 0, y: 0, z: 0 };
        }
        return engine.getGameObjectMaterialSlotColor(target, slotIndex);
    }

    getOwner() {
        const activeOwner = this.engine?.logic?._activeScriptOwner;
        if (activeOwner) return activeOwner;
        const runner = this._getLogicRunner();
        return runner && runner.gameObject ? runner.gameObject : null;
    }

    getBones(targetReference, recursiveOrOptions = true) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        const root = this._getObject3D(target);
        if (!root) return [];

        const options = recursiveOrOptions && typeof recursiveOrOptions === 'object'
            ? recursiveOrOptions
            : { recursive: recursiveOrOptions !== false };
        const recursive = options.recursive !== false;
        const includeUnnamed = options.includeUnnamed !== false;
        const owner = target && target.isEdgeBone
            ? target.getOwner()
            : this._findBoneOwner(root, target && target.mesh ? target : null);
        const rawBones = [];
        const addBone = (node) => {
            if (!node || !node.isBone) return;
            if (!includeUnnamed && !String(node.name || '').trim()) return;
            rawBones.push(node);
        };

        if (root.isBone) addBone(root);
        if (typeof root.traverse === 'function') {
            root.traverse((node) => {
                if (node !== root) addBone(node);
            });
        } else if (Array.isArray(root.children)) {
            root.children.forEach(addBone);
        }

        const boneSet = recursive ? null : new Set(rawBones);
        const selectedBones = recursive
            ? rawBones
            : rawBones.filter((bone) => !bone.parent || !bone.parent.isBone || !boneSet.has(bone.parent));
        return selectedBones.map((bone) => this._wrapBone(owner, bone)).filter(Boolean);
    }

    getBone(targetReference, boneName) {
        const name = String(boneName || '').trim();
        if (!name) return null;
        const normalized = name.toLowerCase();
        const bones = this.getBones(targetReference, true);
        return bones.find((bone) => bone.uuid === name || bone.name === name)
            || bones.find((bone) => bone.name.toLowerCase() === normalized)
            || null;
    }

    getBoneByIndex(targetReference, index = 0) {
        const bones = this.getBones(targetReference, true);
        return bones[Math.max(0, Math.trunc(Number(index) || 0))] || null;
    }

    getRootBones(targetReference) {
        return this.getBones(targetReference, false);
    }

    getBoneCount(targetReference) {
        return this.getBones(targetReference, true).length;
    }

    hasBone(targetReference, boneName) {
        return !!this.getBone(targetReference, boneName);
    }

    resetBonePose(targetReference) {
        const target = this._resolveGameObject(targetReference) || this.getOwner();
        const root = this._getObject3D(target);
        if (!root || typeof root.traverse !== 'function') return false;
        const skeletons = new Set();
        root.traverse((node) => {
            if (node && node.isSkinnedMesh && node.skeleton && typeof node.skeleton.pose === 'function') {
                skeletons.add(node.skeleton);
            }
        });
        skeletons.forEach((skeleton) => skeleton.pose());
        root.updateMatrixWorld(true);
        return skeletons.size > 0;
    }

    _getObjectsAttachedToBone(boneReference) {
        const bone = boneReference && boneReference.isEdgeBone ? boneReference : null;
        if (!bone || !bone.raw) return [];
        const owner = bone.getOwner();
        const gameObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
            ? this.engine.getAllGameObjects()
            : (this.engine && Array.isArray(this.engine.gameObjects) ? this.engine.gameObjects : []);
        return gameObjects.filter((gameObject) => (
            gameObject
            && gameObject !== owner
            && gameObject.mesh
            && (
                gameObject.mesh.parent === bone.raw
                || (gameObject.parent === owner && gameObject.parentBoneName === bone.name)
            )
        ));
    }

    _attachObjectToBone(boneReference, targetReference, options = {}) {
        const bone = boneReference && boneReference.isEdgeBone ? boneReference : null;
        const target = this._resolveGameObject(targetReference);
        const owner = bone ? bone.getOwner() : null;
        if (!bone || !bone.raw || !target || !owner || target === owner) return false;
        if (!this.engine || typeof this.engine.reparentGameObject !== 'function') return false;
        target.parentBoneName = bone.name;
        const keepWorldTransform = options.keepWorldTransform !== false;
        return !!this.engine.reparentGameObject(target, owner, { keepWorldTransform });
    }

    _detachObjectFromBone(boneReference, targetReference, options = {}) {
        const bone = boneReference && boneReference.isEdgeBone ? boneReference : null;
        const target = this._resolveGameObject(targetReference);
        const owner = bone ? bone.getOwner() : null;
        if (!bone || !target || !owner) return false;
        if (!this.engine || typeof this.engine.reparentGameObject !== 'function') return false;
        const attached = target.mesh && target.mesh.parent === bone.raw;
        if (!attached && !(target.parent === owner && target.parentBoneName === bone.name)) return false;
        target.parentBoneName = null;
        const keepWorldTransform = options.keepWorldTransform !== false;
        return !!this.engine.reparentGameObject(target, owner, { keepWorldTransform });
    }

    isValid(targetReference) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const engine = this.engine;
        if (engine && Array.isArray(engine.gameObjects) && engine.gameObjects.includes(target)) return true;

        const object3d = this._getObject3D(target);
        return !!(object3d && object3d.parent);
    }

    checkTag(targetReference, tag) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        const tagText = String(tag || '').trim();

        if (!target || !tagText || !Array.isArray(target.tags)) {
            return { output: false, object: target || null };
        }

        return {
            output: target.tags.includes(tagText),
            object: target
        };
    }

    getName(targetReference) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        return target && target.name ? String(target.name) : '';
    }

    getVisibility(targetReference) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        const object3d = this._getObject3D(target);
        return !!(object3d && object3d.visible);
    }

    getParent(targetReference) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        const object3d = this._getObject3D(target);
        if (!object3d || !object3d.parent || object3d.parent.type === 'Scene') return null;

        const parent = object3d.parent;
        if (parent.userData && parent.userData.gameObject) return parent.userData.gameObject;

        const engine = this.engine;
        if (engine && Array.isArray(engine.gameObjects)) {
            return engine.gameObjects.find((go) => go && go.mesh === parent) || null;
        }
        return null;
    }

    _getChildren(targetReference) {
        const fallbackOwner = this.getOwner();
        const target = this._resolveGameObject(targetReference) || fallbackOwner;
        if (!target) return [];

        if (Array.isArray(target.children)) return target.children.slice();

        const object3d = this._getObject3D(target);
        if (!object3d || !Array.isArray(object3d.children)) return [];

        return object3d.children
            .map((child) => (child && child.userData ? child.userData.gameObject : null) || child)
            .filter(Boolean);
    }

    getChild(targetReference) {
        const children = this._getChildren(targetReference);
        return children.length > 0 ? children[0] : null;
    }

    getChildAt(targetReference, childIndex = 0) {
        const index = Math.max(0, Math.floor(Number(childIndex) || 0));
        const children = this._getChildren(targetReference);
        return children[index] || null;
    }

    getChildCount(targetReference) {
        return this._getChildren(targetReference).length;
    }

    getChildList(targetReference) {
        return this._getChildren(targetReference);
    }

    getDistance(aReference, bReference, is2D = false) {
        const owner = this.getOwner();
        const a = this._resolveGameObject(aReference) || owner;
        const b = this._resolveGameObject(bReference) || owner;
        if (!a || !b) return 0;

        const aPos = this._getWorldPositionVector(a);
        const bPos = this._getWorldPositionVector(b);
        if (is2D) {
            aPos.y = 0;
            bPos.y = 0;
        }

        return aPos.distanceTo(bPos);
    }

    getAngleBy(referenceReference, targetReference, options = {}) {
        const owner = this.getOwner();
        const reference = this._resolveGameObject(referenceReference) || owner;
        const target = this._resolveGameObject(targetReference) || owner;
        if (!reference || !target) return 0;

        const opts = options && typeof options === 'object' ? options : {};
        const frontAxis = String(opts.front || '-Z Axis').trim();
        const upAxis = String(opts.up || '+Y Axis').trim();

        const runner = this._getLogicRunner();
        if (runner && typeof runner._readAngleByTarget === 'function') {
            return Number(runner._readAngleByTarget(reference, target, frontAxis, upAxis)) || 0;
        }

        const refPos = this._getWorldPositionVector(reference);
        const targetPos = this._getWorldPositionVector(target);
        const delta = targetPos.sub(refPos);
        delta.y = 0;
        if (delta.lengthSq() <= 1e-10) return 0;

        const front = this._resolveAxisVector(frontAxis).setY(0).normalize();
        const right = new THREE.Vector3().crossVectors(front, new THREE.Vector3(0, 1, 0)).normalize();
        delta.normalize();
        const angle = Math.atan2(delta.dot(right), delta.dot(front));
        let deg = THREE.MathUtils.radToDeg(angle) % 360;
        if (deg < 0) deg += 360;
        return deg;
    }

    lookAt(targetReference, focusOrOptions = {}, options = {}) {
        const target = this._resolveGameObject(targetReference);
        const targetObject3D = this._getObject3D(target);
        if (!target || !targetObject3D) return false;

        const opts = this._normalizeLookAtOptions(focusOrOptions, options);
        if (String(opts.mode || '').trim().toLowerCase() === '2d') {
            return this.faceTarget(targetReference, opts);
        }
        const focus = this._resolveFocusPosition(opts);
        if (!focus) return false;

        const weightRaw = Number(opts.weight ?? opts.influence);
        const weight = THREE.MathUtils.clamp(Number.isFinite(weightRaw) ? weightRaw : 1, 0, 1);
        const turnSpeed = Math.max(0, Number(opts.turnSpeed) || 0);
        const rotAxis = String(opts.rotAxis || 'All Axis').trim();
        const frontAxis = String(opts.front || '-Z Axis').trim();

        const worldPos = this._getWorldPositionVector(target);
        const lookDirection = focus.clone().sub(worldPos);
        if (lookDirection.lengthSq() <= 1e-10) return false;

        const frontVector = this._resolveAxisVector(frontAxis);
        if (frontVector.lengthSq() <= 1e-10) frontVector.set(0, 0, -1);
        else frontVector.normalize();

        const tempObject = new THREE.Object3D();
        tempObject.position.copy(worldPos);
        tempObject.lookAt(focus);

        const desiredWorldQuat = tempObject.quaternion.clone();
        const frontOffset = new THREE.Quaternion().setFromUnitVectors(frontVector, new THREE.Vector3(0, 0, -1));
        desiredWorldQuat.multiply(frontOffset).normalize();

        const parent = targetObject3D.parent || null;
        const desiredLocalQuat = desiredWorldQuat.clone();
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            const parentWorldQuat = new THREE.Quaternion();
            parent.getWorldQuaternion(parentWorldQuat);
            desiredLocalQuat.premultiply(parentWorldQuat.invert()).normalize();
        }

        const dt = this.engine && this.engine.time ? Math.max(0, Number(this.engine.time.deltaTime) || 0) : 0;
        const maxStep = turnSpeed > 0 ? THREE.MathUtils.degToRad(turnSpeed) * dt : Infinity;

        const baseLocalQuat = targetObject3D.quaternion.clone();
        const blendedDesiredQuat = baseLocalQuat.clone().slerp(desiredLocalQuat, weight).normalize();
        const currentLocalQuat = targetObject3D.quaternion.clone();

        if (rotAxis === 'All Axis') {
            if (Number.isFinite(maxStep)) currentLocalQuat.rotateTowards(blendedDesiredQuat, maxStep);
            else currentLocalQuat.copy(blendedDesiredQuat);
            targetObject3D.quaternion.copy(currentLocalQuat);
        } else {
            const axisVector = rotAxis === 'X Axis'
                ? new THREE.Vector3(1, 0, 0)
                : (rotAxis === 'Y Axis' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1));

            const currentFrontProjected = frontVector.clone().applyQuaternion(currentLocalQuat).projectOnPlane(axisVector);
            const desiredProjected = frontVector.clone().applyQuaternion(blendedDesiredQuat).projectOnPlane(axisVector);

            if (currentFrontProjected.lengthSq() > 1e-10 && desiredProjected.lengthSq() > 1e-10) {
                currentFrontProjected.normalize();
                desiredProjected.normalize();

                let deltaAngle = Math.atan2(
                    axisVector.dot(currentFrontProjected.clone().cross(desiredProjected)),
                    currentFrontProjected.dot(desiredProjected)
                );

                while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
                while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;

                if (Number.isFinite(maxStep)) {
                    const limitedStep = Math.min(Math.abs(deltaAngle), maxStep);
                    deltaAngle = Math.sign(deltaAngle) * limitedStep;
                }

                const deltaQuat = new THREE.Quaternion().setFromAxisAngle(axisVector, deltaAngle);
                targetObject3D.quaternion.copy(currentLocalQuat.multiply(deltaQuat).normalize());
            }
        }

        targetObject3D.updateMatrixWorld(true);
        if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
        return true;
    }

    lookAt2D(targetReference, focusOrOptions = {}, options = {}) {
        return this.faceTarget(targetReference, focusOrOptions, options);
    }

    faceTarget(targetReference, focusOrOptions = {}, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const opts = this._normalizeLookAtOptions(focusOrOptions, options);
        const focus = this._resolveFocusPosition(opts);
        if (!focus) return false;

        const runner = this._getLogicRunner();
        if (runner && typeof runner._faceTarget2D === 'function') {
            return !!runner._faceTarget2D(target, focus, {
                influence: opts.influence ?? opts.weight,
                turnSpeed: opts.turnSpeed,
                frontAxis: opts.front
            });
        }

        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        const worldPos = this._getWorldPositionVector(target);
        const flatDirection = focus.clone().sub(worldPos);
        flatDirection.y = 0;
        if (flatDirection.lengthSq() <= 1e-10) return false;
        flatDirection.normalize();

        const planarFront = this._resolvePlanarFrontAxis(opts.front);
        const desiredYaw = Math.atan2(flatDirection.x, flatDirection.z) - Math.atan2(planarFront.x, planarFront.z);

        const influenceRaw = Number(opts.influence ?? opts.weight);
        const influence = THREE.MathUtils.clamp(Number.isFinite(influenceRaw) ? influenceRaw : 1, 0, 1);
        const turnSpeed = Math.max(0, Number(opts.turnSpeed) || 0);
        const dt = this.engine && this.engine.time ? Math.max(0, Number(this.engine.time.deltaTime) || 0) : 0;

        let nextYaw = desiredYaw;
        if (turnSpeed > 0 && dt > 0) {
            let diff = desiredYaw - object3d.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const maxStep = THREE.MathUtils.degToRad(turnSpeed) * dt;
            nextYaw = object3d.rotation.y + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
        }

        object3d.rotation.y = THREE.MathUtils.lerp(object3d.rotation.y, nextYaw, influence);
        object3d.updateMatrixWorld(true);
        if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
        return true;
    }

    async replaceMesh(targetReference, srcModelRef, srcMeshName, targetMeshName, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.mesh) {
            return { success: false, reason: 'Target object is invalid' };
        }

        const runner = this._getLogicRunner();
        if (!runner || typeof runner._runReplaceMeshNode !== 'function') {
            return { success: false, reason: 'replaceMesh is unavailable' };
        }

        const opts = options && typeof options === 'object' ? options : {};
        const targetModelRef = opts.targetModelRef || target.meshPath;
        if (!targetModelRef) {
            return { success: false, reason: 'Target object has no .model (meshPath)' };
        }

        if (!srcModelRef) return { success: false, reason: 'Src model is required' };

        return runner._runReplaceMeshNode(
            { id: 'api-replace-mesh', type: 'api-replace-mesh', data: {} },
            target,
            srcModelRef,
            srcMeshName,
            targetModelRef,
            targetMeshName
        );
    }

    setParent(targetReference, parentReference = null, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.reparentGameObject !== 'function') return false;

        const target = this._resolveGameObject(targetReference);
        const parent = parentReference == null ? null : this._resolveGameObject(parentReference);
        if (!target) return false;
        if (parentReference != null && !parent) return false;

        const keepWorldTransform = options && Object.prototype.hasOwnProperty.call(options, 'keepWorldTransform')
            ? !!options.keepWorldTransform
            : true;

        return !!engine.reparentGameObject(target, parent, { keepWorldTransform });
    }

    clearParent(targetReference, options = {}) {
        return this.setParent(targetReference, null, options);
    }

    characterController(targetReference, options = {}) {
        const characterAPI = this.engine && this.engine.logic ? this.engine.logic._character : null;
        return characterAPI && typeof characterAPI.characterController === 'function'
            ? characterAPI.characterController(targetReference, options)
            : false;
    }

    applyImpulse(targetReference, x, y, z) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body || target.physicsType !== 'DYNAMIC') return false;

        target.body.wakeUp();
        target.body.applyImpulse({ x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }, true);
        return true;
    }

    applyForce(targetReference, x, y, z) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body || target.physicsType !== 'DYNAMIC') return false;

        target.body.wakeUp();
        target.body.addForce({ x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }, true);
        return true;
    }

    jump(targetReference, force = 5, maxJumps = 1) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body) return false;

        if (target.physicsType === 'CHARACTER') {
            target._kccJumpSpeed = Number(force) || 5;
            target._kccMaxJumps = Math.max(1, Number(maxJumps) || 1);
            target._kccJumpQueued = true;
            target.body.wakeUp();
            return true;
        }

        if (this.isGrounded(target)) {
            target._jumpCount = 0;
            target._vVel = 0;
        }

        const jumpLimit = Math.max(1, Number(maxJumps) || 1);
        if ((target._jumpCount || 0) >= jumpLimit) return false;

        target._jumpCount = (target._jumpCount || 0) + 1;
        target.body.wakeUp();
        target._vVel = Number(force) || 5;
        target._kineticActive = true;
        target.body.setGravityScale(0, true);
        return true;
    }

    setVelocity(targetReference, x, y, z, isGlobal = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body || target.physicsType === 'NONE') return false;

        target.body.wakeUp();
        const velocity = this._toVector3({ x, y, z });
        if (!isGlobal) {
            const quaternion = target.mesh ? target.mesh.quaternion : target.quaternion;
            if (quaternion) velocity.applyQuaternion(quaternion);
        }

        if (target.physicsType === 'CHARACTER') {
            if (!target._kccDesiredVelocity) target._kccDesiredVelocity = new THREE.Vector3();
            target._kccDesiredVelocity.set(velocity.x, 0, velocity.z);
            if (Math.abs(velocity.y) > 0.0001) {
                target._kccVerticalVelocity = velocity.y;
                target._kccGrounded = false;
            }
            return true;
        }

        target.body.setLinvel(velocity, true);
        return true;
    }

    setAngularVelocity(targetReference, x, y, z, isGlobal = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body || target.physicsType === 'NONE' || target.physicsType === 'CHARACTER') return false;

        target.body.wakeUp();
        const velocity = this._toVector3({ x, y, z });
        if (!isGlobal) {
            const quaternion = target.mesh ? target.mesh.quaternion : target.quaternion;
            if (quaternion) velocity.applyQuaternion(quaternion);
        }
        target.body.setAngvel(velocity, true);
        return true;
    }

    isGrounded(targetReference, distance = 0.1) {
        const target = this._resolveGameObject(targetReference);
        if (!target || !target.body || !this.engine.physicsWorld) return false;
        if (target.physicsType === 'CHARACTER' && target._kccGrounded !== undefined) {
            return !!target._kccGrounded;
        }

        const position = target.body.translation();
        const halfHeight = target.physicsSize ? target.physicsSize.y * 0.5 : 0;
        const ray = new RAPIER.Ray(
            new THREE.Vector3(position.x, position.y, position.z),
            new THREE.Vector3(0, -1, 0)
        );
        return this.engine.physicsWorld.castRay(
            ray,
            halfHeight + distance,
            true,
            null,
            null,
            null,
            target.body
        ) !== null;
    }

    _syncPhysics(target, options = null) {
        if (!target) return;
        if (options && options.rebuildCollider && target.physicsType !== 'NONE' && typeof target.initPhysicsBody === 'function') {
            target.initPhysicsBody(this.engine);
            return;
        }
        if (target.body && target.physicsType !== 'NONE' && typeof target.syncPhysicsToMesh === 'function') {
            target.syncPhysicsToMesh();
        }
    }
}
