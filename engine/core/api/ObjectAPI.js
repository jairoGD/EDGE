import * as THREE from 'three';
import { SceneQueryService } from '../services/SceneQueryService.js?v=4';
import { TransformOpsService } from '../services/TransformOpsService.js?v=1';
import {
    getAdditiveObjectMotionOffset,
    saveAdditiveObjectMotionBase,
    syncAdditiveObjectMotionCollider
} from '../animation/AdditiveObjectMotion.js?v=1';
import { BoneObject } from '../BoneObject.js?v=3';
import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';
import { hasGroundUnderCollider } from '../physics/GroundRayProbe.js';
import {
    addMaterialShaderGraphWaterRipple,
    clearMaterialShaderGraphWaterRipples
} from '../../shared/MaterialShaderGraph.js?v=78';

function resolvePhysicsContactArguments(target, tag) {
    const targetIsPythonKeywords = (
        target
        && typeof target === 'object'
        && Object.prototype.hasOwnProperty.call(target, '__kwargtrans__')
    );
    const tagIsPythonKeywords = (
        tag
        && typeof tag === 'object'
        && Object.prototype.hasOwnProperty.call(tag, '__kwargtrans__')
    );
    const pythonKeywords = tagIsPythonKeywords ? tag : (targetIsPythonKeywords ? target : null);
    if (!pythonKeywords) return [target, tag];

    const resolvedTarget = Object.prototype.hasOwnProperty.call(pythonKeywords, 'target')
        ? pythonKeywords.target
        : (targetIsPythonKeywords ? null : target);
    const resolvedTag = Object.prototype.hasOwnProperty.call(pythonKeywords, 'tag')
        ? pythonKeywords.tag
        : '';
    return [resolvedTarget, resolvedTag];
}

class EdgeMeshView {
    constructor(api, target, reference) {
        Object.defineProperties(this, {
            _api: { value: api },
            _target: { value: target },
            _reference: { value: reference }
        });
        Object.freeze(this);
    }

    _snapshot() {
        return this._api.getMesh(this._target, this._reference);
    }

    _entry() {
        return this._api._resolveMeshEntry(this._target, this._reference);
    }

    _attribute(attributeName) {
        return this._api._getMeshAttribute(this._entry(), attributeName);
    }

    get invalid() { return !this._entry(); }
    get index() { return this._entry()?.index ?? -1; }
    get name() {
        const entry = this._entry();
        return entry ? this._api._getMeshEntryName(entry) : '';
    }
    get uuid() { return String(this._entry()?.node?.uuid || ''); }
    get type() { return this._entry()?.node?.isSkinnedMesh ? 'skinned-mesh' : 'mesh'; }
    get visible() {
        const node = this._entry()?.node;
        return !!node && node.visible !== false;
    }
    set visible(value) { this._api._setMeshProperty(this._target, this._reference, 'visible', value); }
    get visibleInHierarchy() {
        let cursor = this._entry()?.node || null;
        if (!cursor) return false;
        while (cursor) {
            if (cursor.visible === false) return false;
            cursor = cursor.parent || null;
        }
        return true;
    }
    get vertexCount() { return Number(this._attribute('position')?.count) || 0; }
    get triangleCount() {
        const entry = this._entry();
        const indexCount = Number(entry?.node?.geometry?.index?.count) || 0;
        return Math.floor((indexCount || this.vertexCount) / 3);
    }
    get numPolygons() { return this.triangleCount; }
    get indexed() { return !!this._entry()?.node?.geometry?.index; }
    get attributes() { return this._snapshot()?.attributes ?? []; }
    get attributeNames() { return Object.keys(this._entry()?.node?.geometry?.attributes || {}); }
    get materials() { return this._snapshot()?.materials ?? []; }
    get materialNames() { return this.materials.map((material) => material.name); }
    get materialCount() {
        const material = this._entry()?.node?.material;
        return Array.isArray(material) ? material.filter(Boolean).length : (material ? 1 : 0);
    }
    get numMaterials() { return this.materialCount; }
    get parentName() { return String(this._entry()?.node?.parent?.name || ''); }
    get isSkinned() { return !!this._entry()?.node?.isSkinnedMesh; }
    get hasNormals() { return !!this._attribute('normal'); }
    get hasTangents() { return !!this._attribute('tangent'); }
    get hasUV() { return !!this._attribute('uv'); }
    get hasUV2() { return !!(this._attribute('uv1') || this._attribute('uv2')); }
    get hasVertexColors() { return !!this._attribute('color'); }
    get hasSkinning() { return !!(this._attribute('skinIndex') && this._attribute('skinWeight')); }
    get morphTargetCount() {
        return Object.values(this._entry()?.node?.geometry?.morphAttributes || {}).reduce((maximum, list) => (
            Math.max(maximum, Array.isArray(list) ? list.length : 0)
        ), 0);
    }
    get hasMorphTargets() { return this.morphTargetCount > 0; }
    get castShadow() { return !!this._entry()?.node?.castShadow; }
    set castShadow(value) { this._api._setMeshProperty(this._target, this._reference, 'castShadow', value); }
    get receiveShadow() { return !!this._entry()?.node?.receiveShadow; }
    set receiveShadow(value) { this._api._setMeshProperty(this._target, this._reference, 'receiveShadow', value); }
    get frustumCulled() {
        const node = this._entry()?.node;
        return !!node && node.frustumCulled !== false;
    }
    set frustumCulled(value) { this._api._setMeshProperty(this._target, this._reference, 'frustumCulled', value); }
    get renderOrder() { return Number(this._entry()?.node?.renderOrder) || 0; }
    set renderOrder(value) { this._api._setMeshProperty(this._target, this._reference, 'renderOrder', value); }
    get position() { return this._entry()?.node?.position || null; }
    set position(value) { this._api._setMeshProperty(this._target, this._reference, 'position', value); }
    get rotation() { return this._entry()?.node?.rotation || null; }
    set rotation(value) { this._api._setMeshProperty(this._target, this._reference, 'rotation', value); }
    get scale() { return this._entry()?.node?.scale || null; }
    set scale(value) { this._api._setMeshProperty(this._target, this._reference, 'scale', value); }
    get boundingBox() { return this._snapshot()?.boundingBox ?? null; }
    get boundingSphere() { return this._snapshot()?.boundingSphere ?? null; }

    hasAttribute(attributeName) {
        return !!this._attribute(String(attributeName || ''));
    }

    getMaterialName(materialIndex = 0) {
        return this.materials[materialIndex]?.name ?? '';
    }

    getTextureName(materialIndex = 0) {
        return this.materials[materialIndex]?.textureName ?? '';
    }

    setMaterial(materialRef) {
        return this._api._setMeshMaterial(this._target, this._reference, materialRef);
    }

    addWaterRipple(position, options = {}) {
        return this._api.addWaterRipple(this._target, position, { ...options, meshReference: this._reference });
    }

    clearWaterRipples(options = {}) {
        return this._api.clearWaterRipples(this._target, { ...options, meshReference: this._reference });
    }

    getVertex(vertexIndex, options = {}) {
        return this._api.getMeshVertex(this._target, this._reference, vertexIndex, options);
    }

    getVertices(options = {}) {
        return this._api.getMeshVertices(this._target, this._reference, options);
    }

    getIndices() {
        return this._api.getMeshIndices(this._target, this._reference);
    }

    getPolygon(polygonIndex) {
        return this._api.getMeshPolygon(this._target, this._reference, polygonIndex);
    }

    toJSON() {
        return this._snapshot();
    }
}

class EdgeMeshCollection {
    constructor(api, target) {
        Object.defineProperties(this, {
            _api: { value: api },
            _target: { value: target }
        });
    }

    get length() {
        return this._api._getMeshEntries(this._target).length;
    }

    get names() {
        return this._api.getMeshNames(this._target);
    }

    get(reference) {
        return this._api.getMeshView(this._target, reference);
    }

    has(reference) {
        return this._api.hasMesh(this._target, reference);
    }

    toArray() {
        return this._api._getMeshEntries(this._target)
            .map((entry) => this._api.getMeshView(this._target, entry.node.uuid))
            .filter(Boolean);
    }

    [Symbol.iterator]() {
        return this.toArray()[Symbol.iterator]();
    }
}

export class ObjectAPI {
    constructor(engine) {
        this.engine = engine;
        this._boneObjects = new WeakMap();
        this._meshViews = new WeakMap();
        this._meshCollections = new WeakMap();
        this._meshAccessorKeys = new WeakMap();
        this._variableIndexes = new WeakMap();
        this._variableAccessorKeys = new WeakMap();
        this._variableNameConflictWarnings = new WeakMap();
        this.sceneQuery = new SceneQueryService(engine, {
            resolveGameObject: (reference) => this._resolveGameObject(reference),
            getObject3D: (target) => this._getObject3D(target),
            toVector3: (value, fallback) => this._toVector3(value, fallback),
            resolveAxisVector: (axisName) => this._resolveAxisVector(axisName),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            isRuntimeVisibleGameObject: (target) => this._isRuntimeVisibleGameObject(target),
            resolveHitGameObjectFromObject3D: (object3d) => this._resolveHitGameObjectFromObject3D(object3d),
            getCanvasViewportSize: () => this._getCanvasViewportSize(),
            setWorldPositionVector: (target, worldPosition) => this._setWorldPositionVector(target, worldPosition)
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

    _reportReplaceMeshFailure({
        targetReference,
        target = null,
        srcModelRef = '',
        srcMeshName = '',
        targetModelRef = '',
        targetMeshName = '',
        reason = 'Replacement did not complete',
        result = null
    } = {}) {
        const objectName = String(
            (target && target.name)
            || (typeof targetReference === 'string' ? targetReference : '')
            || '[unknown]'
        );
        const failureReason = String(reason || 'Replacement did not complete');
        const sourceLabel = `${String(srcModelRef || '[not provided]')} :: ${String(srcMeshName || '[not provided]')}`;
        const targetLabel = `${String(targetModelRef || '[not available]')} :: ${String(targetMeshName || '[not provided]')}`;
        const message = [
            '[EDGE Error] replaceMesh failed',
            `Object: ${objectName}`,
            `Source: ${sourceLabel}`,
            `Target: ${targetLabel}`,
            `Error: ${failureReason}`
        ].join('\n');
        const runner = this._getLogicRunner();

        if (runner && typeof runner._emitEditorConsoleEntry === 'function') {
            runner._emitEditorConsoleEntry('error', [message], {
                source: 'Object API',
                objectName,
                details: failureReason
            });
        } else {
            console.error(message);
        }

        return {
            ...(result && typeof result === 'object' ? result : {}),
            success: false,
            reason: failureReason
        };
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

        if (meshReference && typeof meshReference === 'object') {
            if (meshReference instanceof EdgeMeshView) {
                meshReference = meshReference.uuid || meshReference.name || meshReference.index;
            } else if (meshReference.uuid || meshReference.name) {
                meshReference = meshReference.uuid || meshReference.name;
            } else if (Number.isInteger(meshReference.index)) {
                meshReference = meshReference.index;
            }
        }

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
        const sourceMaterials = Array.isArray(node.material) ? node.material : [node.material];
        const materials = sourceMaterials.filter(Boolean).map((material, materialIndex) => {
            const side = Number(material.side) || 0;
            return {
                index: materialIndex,
                name: String(material.name || 'DefaultMaterial'),
                uuid: String(material.uuid || ''),
                type: String(material.type || 'Material'),
                visible: material.visible !== false,
                transparent: !!material.transparent,
                opacity: Number.isFinite(Number(material.opacity)) ? Number(material.opacity) : 1,
                alphaTest: Number(material.alphaTest) || 0,
                side,
                sideName: side === THREE.BackSide ? 'back' : (side === THREE.DoubleSide ? 'double' : 'front'),
                depthTest: material.depthTest !== false,
                depthWrite: material.depthWrite !== false,
                blending: Number(material.blending) || 0,
                wireframe: !!material.wireframe,
                vertexColors: !!material.vertexColors,
                textureName: String(
                    material.map?.name
                    || material.map?.userData?.sourcePath
                    || material.map?.userData?.path
                    || ''
                )
            };
        });
        const vertexCount = Number(position?.count) || 0;
        const indexCount = Number(indexAttribute?.count) || 0;
        const attributeNames = attributes.map((attribute) => attribute.name);
        if (!geometry.boundingBox && typeof geometry.computeBoundingBox === 'function') geometry.computeBoundingBox();
        if (!geometry.boundingSphere && typeof geometry.computeBoundingSphere === 'function') geometry.computeBoundingSphere();
        const boundingBox = geometry.boundingBox ? {
            min: {
                x: Number(geometry.boundingBox.min?.x) || 0,
                y: Number(geometry.boundingBox.min?.y) || 0,
                z: Number(geometry.boundingBox.min?.z) || 0
            },
            max: {
                x: Number(geometry.boundingBox.max?.x) || 0,
                y: Number(geometry.boundingBox.max?.y) || 0,
                z: Number(geometry.boundingBox.max?.z) || 0
            }
        } : null;
        const boundingSphere = geometry.boundingSphere ? {
            center: {
                x: Number(geometry.boundingSphere.center?.x) || 0,
                y: Number(geometry.boundingSphere.center?.y) || 0,
                z: Number(geometry.boundingSphere.center?.z) || 0
            },
            radius: Number(geometry.boundingSphere.radius) || 0
        } : null;
        let visibleInHierarchy = true;
        let cursor = node;
        while (cursor) {
            if (cursor.visible === false) {
                visibleInHierarchy = false;
                break;
            }
            cursor = cursor.parent || null;
        }
        const morphAttributes = geometry.morphAttributes || {};
        const morphTargetCount = Object.values(morphAttributes).reduce((maximum, list) => (
            Math.max(maximum, Array.isArray(list) ? list.length : 0)
        ), 0);

        return {
            index,
            name: this._getMeshEntryName(entry),
            uuid: String(node.uuid || ''),
            type: node.isSkinnedMesh ? 'skinned-mesh' : 'mesh',
            visible: node.visible !== false,
            visibleInHierarchy,
            vertexCount,
            triangleCount: Math.floor((indexAttribute ? indexCount : vertexCount) / 3),
            indexed: !!indexAttribute,
            attributes,
            attributeNames,
            materials,
            materialNames: materials.map((material) => material.name),
            materialCount: materials.length,
            parentName: String(node.parent?.name || ''),
            isSkinned: !!node.isSkinnedMesh,
            hasNormals: attributeNames.includes('normal'),
            hasTangents: attributeNames.includes('tangent'),
            hasUV: attributeNames.includes('uv'),
            hasUV2: attributeNames.includes('uv1') || attributeNames.includes('uv2'),
            hasVertexColors: attributeNames.includes('color'),
            hasSkinning: attributeNames.includes('skinIndex') && attributeNames.includes('skinWeight'),
            hasMorphTargets: morphTargetCount > 0,
            morphTargetCount,
            castShadow: !!node.castShadow,
            receiveShadow: !!node.receiveShadow,
            frustumCulled: node.frustumCulled !== false,
            renderOrder: Number(node.renderOrder) || 0,
            boundingBox,
            boundingSphere
        };
    }

    _getMeshAttribute(entry, attributeName) {
        const geometry = entry?.node?.geometry;
        if (!geometry) return null;
        return typeof geometry.getAttribute === 'function'
            ? geometry.getAttribute(attributeName)
            : geometry.attributes?.[attributeName] || null;
    }

    _readMeshAttribute(attribute, index, size = attribute?.itemSize || 0) {
        if (!attribute || index < 0 || index >= Number(attribute.count || 0)) return null;
        const getters = ['getX', 'getY', 'getZ', 'getW'];
        const values = [];
        for (let component = 0; component < Math.min(4, size); component += 1) {
            const getter = attribute[getters[component]];
            if (typeof getter === 'function') values.push(Number(getter.call(attribute, index)) || 0);
            else values.push(Number(attribute.array?.[(index * attribute.itemSize) + component]) || 0);
        }
        return values;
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

    hasMesh(targetReference, meshReference = 0) {
        return !!this._resolveMeshEntry(targetReference, meshReference);
    }

    getMeshView(targetReference, meshReference = 0) {
        const target = this._resolveGameObject(targetReference);
        const entry = this._resolveMeshEntry(target, meshReference);
        if (!target || !entry?.node) return null;
        let views = this._meshViews.get(target);
        if (!views) {
            views = new Map();
            this._meshViews.set(target, views);
        }
        const key = String(entry.node.uuid || this._getMeshEntryName(entry));
        if (!views.has(key)) views.set(key, new EdgeMeshView(this, target, key));
        return views.get(key);
    }

    getMeshCollection(targetReference) {
        const target = this._resolveGameObject(targetReference);
        if (!target || typeof target !== 'object') return null;
        if (!this._meshCollections.has(target)) {
            const collection = new EdgeMeshCollection(this, target);
            const proxy = new Proxy(collection, {
                get: (collectionTarget, property, receiver) => {
                    if (typeof property === 'symbol' || Reflect.has(collectionTarget, property)) {
                        return Reflect.get(collectionTarget, property, receiver);
                    }
                    if (property === 'then') return undefined;
                    const text = String(property);
                    const reference = /^\d+$/.test(text) ? Number(text) : text;
                    return collectionTarget.get(reference);
                },
                has: (collectionTarget, property) => (
                    Reflect.has(collectionTarget, property) || collectionTarget.has(property)
                )
            });
            this._meshCollections.set(target, proxy);
        }
        return this._meshCollections.get(target);
    }

    refreshMeshAccessors(targetReference) {
        const target = this._resolveGameObject(targetReference);
        const root = this._getObject3D(target);
        if (!target || !root) return false;

        const previousKeys = this._meshAccessorKeys.get(root) || new Set();
        previousKeys.forEach((key) => {
            const descriptor = Object.getOwnPropertyDescriptor(root, key);
            if (descriptor?.get?.__edgeMeshAccessor === true) delete root[key];
        });

        const nextKeys = new Set();
        this._getMeshEntries(target).forEach((entry) => {
            const reference = String(entry.node.uuid || this._getMeshEntryName(entry));
            const candidates = new Set([
                String(entry.index),
                this._getMeshEntryName(entry),
                String(entry.node.name || ''),
                String(entry.node.uuid || '')
            ]);
            candidates.forEach((candidate) => {
                const key = String(candidate || '').trim();
                if (!key || key in root) return;
                const getter = () => this.getMeshView(target, reference);
                getter.__edgeMeshAccessor = true;
                Object.defineProperty(root, key, {
                    configurable: true,
                    enumerable: false,
                    get: getter
                });
                nextKeys.add(key);
            });
        });
        this._meshAccessorKeys.set(root, nextKeys);
        return true;
    }

    _prepareGameObject(target) {
        if (target) {
            this.refreshMeshAccessors(target);
            this.refreshVariableAccessors(target);
        }
        return target || null;
    }

    _rebuildVariableIndex(target) {
        const variables = Array.isArray(target?.vars) ? target.vars : [];
        const index = new Map();
        variables.forEach((entry) => {
            const name = String(entry?.name || '').trim();
            if (name) index.set(name, entry);
        });
        const record = { source: variables, length: variables.length, index };
        if (target) this._variableIndexes.set(target, record);
        return record;
    }

    _getVariableIndex(target, forceRebuild = false) {
        if (!target) return { source: [], length: 0, index: new Map() };
        const variables = Array.isArray(target.vars) ? target.vars : [];
        const cached = this._variableIndexes.get(target);
        if (
            forceRebuild
            || !cached
            || cached.source !== variables
            || cached.length !== variables.length
        ) {
            return this._rebuildVariableIndex(target);
        }
        return cached;
    }

    _findVariableNameConflict(target, variableName) {
        const key = String(variableName || '').trim();
        if (!target || !key) return null;

        let owner = target;
        while (owner) {
            const descriptor = Object.getOwnPropertyDescriptor(owner, key);
            if (descriptor) {
                // Accessors installed by this API are the intended direct-variable
                // bridge, not an engine-name collision.
                if (descriptor.get?.__edgeVariableAccessor === true) return null;

                const constructorName = String(owner.constructor?.name || '').trim();
                const ownerName = owner === target
                    ? (constructorName && constructorName !== 'Object' ? constructorName : 'object instance')
                    : `${constructorName || 'Object'} prototype`;
                let memberType = 'property';
                if (typeof descriptor.value === 'function') memberType = 'method';
                else if (descriptor.get || descriptor.set) memberType = 'accessor';

                return { key, owner, ownerName, memberType, descriptor };
            }
            owner = Object.getPrototypeOf(owner);
        }
        return null;
    }

    _emitVariableNameConflictWarning(target, variableName, conflict) {
        if (!target || !conflict) return;
        let warned = this._variableNameConflictWarnings.get(target);
        if (!warned) {
            warned = new Map();
            this._variableNameConflictWarnings.set(target, warned);
        }

        const key = String(variableName || conflict.key || '').trim();
        const signature = `${conflict.ownerName}:${conflict.memberType}`;
        if (warned.get(key) === signature) return;
        warned.set(key, signature);

        const objectName = String(target.name || target.uuid || '[unnamed object]');
        const directReference = `${objectName}[${JSON.stringify(key)}]`;
        const message = [
            '[EDGE Warning] Variable name conflicts with an engine member',
            `Object: ${objectName}`,
            `Variable: ${key}`,
            `Conflict: ${conflict.ownerName}.${key} (${conflict.memberType})`,
            `Direct access ${directReference} resolves the engine member instead of the variable.`,
            `Use getVariable(${JSON.stringify(key)}) / setVariable(${JSON.stringify(key)}, value), or rename the variable.`
        ].join('\n');
        const diagnosticKey = [
            'object.variable.nameConflict',
            String(target.uuid || objectName),
            key,
            signature
        ].join(':');
        const runner = this._getLogicRunner();

        if (runner && typeof runner._emitEditorConsoleEntry === 'function') {
            runner._emitEditorConsoleEntry('warn', [message], {
                source: 'Object API',
                objectName,
                diagnosticId: 'object.variable.nameConflict',
                diagnosticKey,
                details: `Variable ${JSON.stringify(key)} conflicts with ${conflict.ownerName}.${key}.`
            });
        } else {
            console.warn(message);
        }
    }

    _diagnoseVariableNameConflicts(target, variables) {
        if (!target) return;
        const activeConflicts = new Set();
        (Array.isArray(variables) ? variables : []).forEach((entry) => {
            const key = String(entry?.name || '').trim();
            if (!key) return;
            const conflict = this._findVariableNameConflict(target, key);
            if (!conflict) return;
            activeConflicts.add(key);
            this._emitVariableNameConflictWarning(target, key, conflict);
        });

        const warned = this._variableNameConflictWarnings.get(target);
        if (!warned) return;
        [...warned.keys()].forEach((key) => {
            if (!activeConflicts.has(key)) warned.delete(key);
        });
        if (warned.size === 0) this._variableNameConflictWarnings.delete(target);
    }

    refreshVariableAccessors(targetReference) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;
        const variables = Array.isArray(target.vars) ? target.vars : [];
        this._diagnoseVariableNameConflicts(target, variables);
        const cached = this._variableAccessorKeys.get(target);
        if (cached?.source === variables && cached?.length === variables.length) return true;

        cached?.keys?.forEach((key) => {
            const descriptor = Object.getOwnPropertyDescriptor(target, key);
            if (descriptor?.get?.__edgeVariableAccessor === true) delete target[key];
        });

        const keys = new Set();
        variables.forEach((entry) => {
            const key = String(entry?.name || '').trim();
            if (!key || key in target) return;
            const getter = () => this.getVariable(target, key, undefined);
            getter.__edgeVariableAccessor = true;
            Object.defineProperty(target, key, {
                configurable: true,
                enumerable: false,
                get: getter,
                set: (value) => {
                    this.setVariable(target, key, value);
                }
            });
            keys.add(key);
        });
        this._variableAccessorKeys.set(target, { source: variables, length: variables.length, keys });
        this._rebuildVariableIndex(target);
        return true;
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

    getMeshVertex(targetReference, meshReference = 0, vertexIndex = 0, options = {}) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        const positionAttribute = this._getMeshPositionAttribute(entry);
        const index = Math.floor(Number(vertexIndex));
        if (!entry?.node || !positionAttribute || !Number.isInteger(index) || index < 0 || index >= positionAttribute.count) {
            return null;
        }

        const opts = options && typeof options === 'object' ? options : {};
        const worldSpace = String(opts.space || 'local').toLowerCase() === 'world';
        const positionValues = this._readMeshAttribute(positionAttribute, index, 3);
        const position = new THREE.Vector3(...positionValues);
        const normalValues = this._readMeshAttribute(this._getMeshAttribute(entry, 'normal'), index, 3);
        const tangentValues = this._readMeshAttribute(this._getMeshAttribute(entry, 'tangent'), index, 4);
        let normal = normalValues ? new THREE.Vector3(...normalValues) : null;
        let tangent = tangentValues ? new THREE.Vector3(...tangentValues.slice(0, 3)) : null;

        if (worldSpace) {
            entry.node.updateWorldMatrix(true, false);
            position.applyMatrix4(entry.node.matrixWorld);
            if (normal || tangent) {
                const normalMatrix = new THREE.Matrix3().getNormalMatrix(entry.node.matrixWorld);
                if (normal) normal.applyMatrix3(normalMatrix).normalize();
                if (tangent) tangent.applyMatrix3(normalMatrix).normalize();
            }
        }

        const uvValues = this._readMeshAttribute(this._getMeshAttribute(entry, 'uv'), index, 2);
        const uv2Attribute = this._getMeshAttribute(entry, 'uv1') || this._getMeshAttribute(entry, 'uv2');
        const uv2Values = this._readMeshAttribute(uv2Attribute, index, 2);
        const colorAttribute = this._getMeshAttribute(entry, 'color');
        const colorValues = this._readMeshAttribute(colorAttribute, index, colorAttribute?.itemSize || 0);
        const skinIndexValues = this._readMeshAttribute(this._getMeshAttribute(entry, 'skinIndex'), index, 4);
        const skinWeightValues = this._readMeshAttribute(this._getMeshAttribute(entry, 'skinWeight'), index, 4);

        return {
            index,
            position: { x: position.x, y: position.y, z: position.z },
            normal: normal ? { x: normal.x, y: normal.y, z: normal.z } : null,
            tangent: tangent ? {
                x: tangent.x,
                y: tangent.y,
                z: tangent.z,
                w: tangentValues?.[3] ?? 1
            } : null,
            uv: uvValues ? { x: uvValues[0], y: uvValues[1] } : null,
            uv2: uv2Values ? { x: uv2Values[0], y: uv2Values[1] } : null,
            color: colorValues ? {
                r: colorValues[0] ?? 0,
                g: colorValues[1] ?? 0,
                b: colorValues[2] ?? 0,
                a: colorValues[3] ?? 1
            } : null,
            skinIndex: skinIndexValues,
            skinWeight: skinWeightValues
        };
    }

    getMeshIndices(targetReference, meshReference = 0) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        const indexAttribute = entry?.node?.geometry?.index || null;
        if (!indexAttribute) return [];
        return Array.from(indexAttribute.array || []);
    }

    getMeshPolygon(targetReference, meshReference = 0, polygonIndex = 0) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        const geometry = entry?.node?.geometry;
        const index = Math.floor(Number(polygonIndex));
        if (!geometry || !Number.isInteger(index) || index < 0) return null;
        const position = this._getMeshPositionAttribute(entry);
        const indexAttribute = geometry.index || null;
        const triangleCount = Math.floor((indexAttribute ? indexAttribute.count : position?.count || 0) / 3);
        if (index >= triangleCount) return null;
        const first = index * 3;
        const vertexIndices = indexAttribute
            ? [indexAttribute.getX(first), indexAttribute.getX(first + 1), indexAttribute.getX(first + 2)]
            : [first, first + 1, first + 2];
        const group = Array.isArray(geometry.groups)
            ? geometry.groups.find((candidate) => first >= candidate.start && first < candidate.start + candidate.count)
            : null;
        const materialIndex = Number(group?.materialIndex) || 0;
        const meshInfo = this._describeMesh(entry);
        return {
            index,
            vertexIndices,
            materialIndex,
            materialName: meshInfo?.materials?.[materialIndex]?.name || '',
            visible: meshInfo?.visible ?? false
        };
    }

    _setMeshProperty(targetReference, meshReference, propertyName, value) {
        const entry = this._resolveMeshEntry(targetReference, meshReference);
        if (!entry?.node) return false;
        const node = entry.node;

        if (propertyName === 'visible') {
            node.userData = node.userData || {};
            node.userData.__edgeRuntimeMeshVisible = value !== false;
            node.visible = node.userData.__edgeRuntimeMeshVisible;
            return true;
        }
        if (propertyName === 'castShadow' || propertyName === 'receiveShadow' || propertyName === 'frustumCulled') {
            node[propertyName] = !!value;
            return true;
        }
        if (propertyName === 'renderOrder') {
            const numericValue = Number(value);
            node.renderOrder = Number.isFinite(numericValue) ? numericValue : 0;
            return true;
        }
        if (propertyName === 'position' || propertyName === 'rotation' || propertyName === 'scale') {
            const current = node[propertyName];
            if (!current || !value || typeof value !== 'object') return false;
            const fallback = propertyName === 'scale' ? 1 : 0;
            const component = (axis) => {
                const numericValue = Number(value[axis]);
                if (Number.isFinite(numericValue)) return numericValue;
                const currentValue = Number(current[axis]);
                return Number.isFinite(currentValue) ? currentValue : fallback;
            };
            if (typeof current.set === 'function') current.set(component('x'), component('y'), component('z'));
            else {
                current.x = component('x');
                current.y = component('y');
                current.z = component('z');
            }
            if (typeof node.updateMatrixWorld === 'function') node.updateMatrixWorld(true);
            return true;
        }
        return false;
    }

    _setMeshMaterial(targetReference, meshReference, materialRef) {
        const engine = this.engine;
        const target = this._resolveGameObject(targetReference);
        const entry = this._resolveMeshEntry(target, meshReference);
        if (!target || !entry?.node || !engine || typeof engine.setGameObjectMeshMaterialRuntime !== 'function') {
            return Promise.resolve(false);
        }
        return engine.setGameObjectMeshMaterialRuntime(target, entry.node, materialRef);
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
        if (Array.isArray(value)) {
            return new THREE.Vector3(
                Number(value[0]) || 0,
                Number(value[1]) || 0,
                Number(value[2]) || 0
            );
        }
        const source = value && typeof value === 'object' ? value : fallback;
        return new THREE.Vector3(
            Number(source && source.x) || 0,
            Number(source && source.y) || 0,
            Number(source && source.z) || 0
        );
    }

    _resolveWorldPositionReference(reference, fallbackTarget = null) {
        const candidate = reference === undefined || reference === null || reference === ''
            ? fallbackTarget
            : reference;
        if (!candidate) return null;

        const isDirectVector = Array.isArray(candidate)
            || candidate instanceof THREE.Vector3
            || (
                typeof candidate === 'object'
                && !candidate.mesh
                && !candidate.isObject3D
                && !candidate.isEdgeBone
                && ('x' in candidate || 'y' in candidate || 'z' in candidate)
            );
        if (isDirectVector) return this._toVector3(candidate);

        const target = this._resolveGameObject(candidate);
        if (!target) return null;
        return this._getWorldPositionVector(target);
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
        return this._prepareGameObject(this.sceneQuery.getObject(reference));
    }

    getObjects() {
        return this.sceneQuery.getObjects().map((target) => this._prepareGameObject(target));
    }

    getObjectByTag(tag) {
        return this._prepareGameObject(this.sceneQuery.getObjectByTag(tag));
    }

    getObjectsByTag(tag) {
        return this.sceneQuery.getObjectsByTag(tag).map((target) => this._prepareGameObject(target));
    }

    _findVariable(targetReference, variableName) {
        const target = this._resolveGameObject(targetReference);
        const name = String(variableName == null ? '' : variableName).trim();
        if (!target || !name || !Array.isArray(target.vars)) return { target, variable: null };
        let record = this._getVariableIndex(target);
        let variable = record.index.get(name) || null;
        if (!variable || String(variable.name || '').trim() !== name) {
            record = this._getVariableIndex(target, true);
            variable = record.index.get(name) || null;
        }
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
        if (this.engine?.logic && typeof this.engine.logic._preparePythonVariableValue === 'function') {
            variable.value = this.engine.logic._preparePythonVariableValue(variable.value, variable.type);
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

    applyMovement(targetReference, x, y, z, isGlobal = true) {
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

        saveAdditiveObjectMotionBase(target);
        this._syncPhysics(target);
        if (getAdditiveObjectMotionOffset(target)) syncAdditiveObjectMotionCollider(target);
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

    isMoving(targetReference, threshold = 0.1, axis = 'All') {
        return this.sceneQuery.isMoving(targetReference, threshold, axis);
    }

    raycast(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.raycast(targetOrOptions, maybeOptions);
    }

    getScreenPosition(targetReference) {
        return this.sceneQuery.getScreenPosition(targetReference);
    }

    getNormalizedScreenPosition(targetReference) {
        return this.sceneQuery.getNormalizedScreenPosition(targetReference);
    }

    setNormalizedScreenPosition(targetReference, x, y) {
        return this.sceneQuery.setNormalizedScreenPosition(targetReference, x, y);
    }

    isOnScreen(targetOrOptions, maybeOptions = {}) {
        return this.sceneQuery.isOnScreen(targetOrOptions, maybeOptions);
    }

    setVisibility(targetReference, invisible = false, includeChildren = false) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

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

    setValueAxis(targetReference, valueType, axis, value, influence = 1) {
        const target = this._resolveGameObject(targetReference);
        const component = String(axis || '').trim().toLowerCase();
        if (!target || !['x', 'y', 'z'].includes(component)) return false;

        const type = String(valueType || 'World Position');
        const numeric = Number(value);
        const nextValue = Number.isFinite(numeric) ? numeric : 0;
        const influenceValue = Number(influence);
        const alpha = Number.isFinite(influenceValue) ? Math.max(0, Math.min(1, influenceValue)) : 1;

        if ((type === 'World Velocity' || type === 'Local Velocity') && target.physicsType === 'CHARACTER') {
            const velocity = target._kccDesiredVelocity?.clone() || new THREE.Vector3();
            const isGlobal = type === 'World Velocity';
            if (!isGlobal) {
                const quaternion = target.mesh ? target.mesh.quaternion : target.quaternion;
                if (quaternion) velocity.applyQuaternion(quaternion.clone().invert());
            }
            velocity[component] += (nextValue - velocity[component]) * alpha;
            return this.setVelocity(target, velocity.x, velocity.y, velocity.z, isGlobal);
        }

        if (type === 'World Torque' || type === 'Local Torque') {
            const torque = { x: 0, y: 0, z: 0 };
            torque[component] = nextValue;
            return this.setValue(target, type, torque, alpha);
        }

        const current = this.getValue(target, type);
        const vector = {
            x: Number(current?.x) || 0,
            y: Number(current?.y) || 0,
            z: Number(current?.z) || 0
        };
        vector[component] = nextValue;
        return this.setValue(target, type, vector, alpha);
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

    _setMaterialSlot(targetReference, slotIndex, materialRef) {
        const engine = this.engine;
        const target = this._resolveGameObject(targetReference);
        if (!target || !engine || typeof engine.setGameObjectMaterialSlotRuntime !== 'function') return false;
        return engine.setGameObjectMaterialSlotRuntime(target, slotIndex, materialRef);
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

    addWaterRipple(targetReference, position, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return 0;
        const settings = options && typeof options === 'object' ? options : {};
        const entries = settings.meshReference !== undefined
            ? [this._resolveMeshEntry(target, settings.meshReference)].filter(Boolean)
            : this._getMeshEntries(target);
        const requestedMaterialIndex = Number(settings.materialIndex);
        const useMaterialIndex = Number.isInteger(requestedMaterialIndex) && requestedMaterialIndex >= 0;
        const startTime = Number(settings.startTime);
        const engineTime = this.engine && this.engine.time ? Number(this.engine.time.elapsedTime) : 0;
        const impactOptions = {
            ...settings,
            startTime: Number.isFinite(startTime) ? startTime : (Number.isFinite(engineTime) ? engineTime : 0),
            elapsedTime: Number.isFinite(startTime) ? startTime : (Number.isFinite(engineTime) ? engineTime : 0),
            engine: this.engine || null,
            object: target,
            camera: settings.camera || (this.engine && this.engine.camera) || null,
            THREE
        };
        delete impactOptions.meshReference;
        delete impactOptions.materialIndex;

        const visited = new Set();
        let affectedNodes = 0;
        entries.forEach((entry) => {
            const source = entry && entry.node && entry.node.material;
            const materials = Array.isArray(source) ? source : [source];
            materials.forEach((material, materialIndex) => {
                if (!material || visited.has(material)) return;
                if (useMaterialIndex && materialIndex !== requestedMaterialIndex) return;
                visited.add(material);
                affectedNodes += addMaterialShaderGraphWaterRipple(material, position, impactOptions);
            });
        });
        return affectedNodes;
    }

    clearWaterRipples(targetReference, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return 0;
        const settings = options && typeof options === 'object' ? options : {};
        const entries = settings.meshReference !== undefined
            ? [this._resolveMeshEntry(target, settings.meshReference)].filter(Boolean)
            : this._getMeshEntries(target);
        const requestedMaterialIndex = Number(settings.materialIndex);
        const useMaterialIndex = Number.isInteger(requestedMaterialIndex) && requestedMaterialIndex >= 0;
        const visited = new Set();
        let clearedMaterials = 0;
        entries.forEach((entry) => {
            const source = entry && entry.node && entry.node.material;
            const materials = Array.isArray(source) ? source : [source];
            materials.forEach((material, materialIndex) => {
                if (!material || visited.has(material)) return;
                if (useMaterialIndex && materialIndex !== requestedMaterialIndex) return;
                visited.add(material);
                if (clearMaterialShaderGraphWaterRipples(material, settings.nodeId || '')) clearedMaterials += 1;
            });
        });
        return clearedMaterials;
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
        if (activeOwner) return this._prepareGameObject(activeOwner);
        const runner = this._getLogicRunner();
        return runner && runner.gameObject ? this._prepareGameObject(runner.gameObject) : null;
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
        const aPos = this._resolveWorldPositionReference(aReference, owner);
        const bPos = this._resolveWorldPositionReference(bReference, owner);
        if (!aPos || !bPos) return 0;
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

    lookAt(
        targetReference,
        focusReference,
        front = '-Z Axis',
        rotationAxis = 'All Axis',
        influence = 1,
        turnSpeed = 0,
        mode = '3D'
    ) {
        const target = this._resolveGameObject(targetReference);
        const targetObject3D = this._getObject3D(target);
        if (!target || !targetObject3D) return false;

        if (String(mode || '3D').trim().toLowerCase() === '2d') {
            return this.faceTarget(targetReference, focusReference, front, influence, turnSpeed);
        }
        const focus = this._resolveWorldPositionReference(focusReference);
        if (!focus) return false;

        const weightRaw = Number(influence);
        const weight = THREE.MathUtils.clamp(Number.isFinite(weightRaw) ? weightRaw : 1, 0, 1);
        const maxTurnSpeed = Math.max(0, Number(turnSpeed) || 0);
        const rotAxis = String(rotationAxis || 'All Axis').trim();
        const frontAxis = String(front || '-Z Axis').trim();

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
        const maxStep = maxTurnSpeed > 0 ? THREE.MathUtils.degToRad(maxTurnSpeed) * dt : Infinity;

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

    lookAt2D(targetReference, focusReference, front = '-Z Axis', influence = 1, turnSpeed = 0) {
        return this.faceTarget(targetReference, focusReference, front, influence, turnSpeed);
    }

    faceTarget(targetReference, focusReference, front = '-Z Axis', influence = 1, turnSpeed = 0) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const focus = this._resolveWorldPositionReference(focusReference);
        if (!focus) return false;

        const runner = this._getLogicRunner();
        if (runner && typeof runner._faceTarget2D === 'function') {
            return !!runner._faceTarget2D(target, focus, {
                influence,
                turnSpeed,
                frontAxis: front
            });
        }

        const object3d = this._getObject3D(target);
        if (!object3d) return false;

        const worldPos = this._getWorldPositionVector(target);
        const flatDirection = focus.clone().sub(worldPos);
        flatDirection.y = 0;
        if (flatDirection.lengthSq() <= 1e-10) return false;
        flatDirection.normalize();

        const planarFront = this._resolvePlanarFrontAxis(front);
        const desiredYaw = Math.atan2(flatDirection.x, flatDirection.z) - Math.atan2(planarFront.x, planarFront.z);

        const influenceRaw = Number(influence);
        const influenceAmount = THREE.MathUtils.clamp(Number.isFinite(influenceRaw) ? influenceRaw : 1, 0, 1);
        const maxTurnSpeed = Math.max(0, Number(turnSpeed) || 0);
        const dt = this.engine && this.engine.time ? Math.max(0, Number(this.engine.time.deltaTime) || 0) : 0;

        let nextYaw = desiredYaw;
        if (maxTurnSpeed > 0 && dt > 0) {
            let diff = desiredYaw - object3d.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const maxStep = THREE.MathUtils.degToRad(maxTurnSpeed) * dt;
            nextYaw = object3d.rotation.y + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
        }

        object3d.rotation.y = THREE.MathUtils.lerp(object3d.rotation.y, nextYaw, influenceAmount);
        object3d.updateMatrixWorld(true);
        if (typeof target.syncPhysicsToMesh === 'function') target.syncPhysicsToMesh();
        return true;
    }

    async replaceMesh(targetReference, srcModelRef, srcMeshName, targetMeshName, targetModelRef = '') {
        const target = this._resolveGameObject(targetReference);
        const resolvedTargetModelRef = String(targetModelRef || '').trim() || (target && target.meshPath) || '';
        const fail = (reason, result = null) => this._reportReplaceMeshFailure({
            targetReference,
            target,
            srcModelRef,
            srcMeshName,
            targetModelRef: resolvedTargetModelRef,
            targetMeshName,
            reason,
            result
        });

        if (!target || !target.mesh) {
            return fail('Target object was not found or has no loaded model');
        }

        const runner = this._getLogicRunner();
        if (!runner || typeof runner._runReplaceMeshNode !== 'function') {
            return fail('replaceMesh is unavailable');
        }

        if (!resolvedTargetModelRef) {
            return fail('Target object has no .model (meshPath)');
        }

        if (!srcModelRef) return fail('Source model is required');
        if (!srcMeshName) return fail('Source mesh name is required');
        if (!targetMeshName) return fail('Target mesh name is required');

        try {
            const result = await runner._runReplaceMeshNode(
                { id: 'api-replace-mesh', type: 'api-replace-mesh', data: {} },
                target,
                srcModelRef,
                srcMeshName,
                resolvedTargetModelRef,
                targetMeshName
            );
            if (!result || result.success !== true) {
                return fail(result && result.reason ? result.reason : 'Replacement did not complete', result);
            }
            return result;
        } catch (error) {
            return fail(error && error.message ? error.message : String(error));
        }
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

    _queryPhysicsContact(selfReference, kind, phase, target = null, tag = '') {
        [target, tag] = resolvePhysicsContactArguments(target, tag);
        const self = this._resolveGameObject(selfReference);
        const engine = this.engine;
        if (!self || !engine || engine.isPlaying !== true || !engine.physicsContacts) return null;
        return engine.physicsContacts.query(self, kind, phase, target, tag);
    }

    collisionEnter(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'collision', 'enter', target, tag);
    }

    collisionStay(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'collision', 'stay', target, tag);
    }

    checkCollision(selfReference, target = null, tag = '') {
        return this.collisionStay(selfReference, target, tag);
    }

    collisionExit(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'collision', 'exit', target, tag);
    }

    triggerEnter(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'trigger', 'enter', target, tag);
    }

    triggerStay(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'trigger', 'stay', target, tag);
    }

    triggerExit(selfReference, target = null, tag = '') {
        return this._queryPhysicsContact(selfReference, 'trigger', 'exit', target, tag);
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
            target._kccDesiredVelocity.set(velocity.x, velocity.y, velocity.z);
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
        if (target.physicsType === 'CHARACTER') {
            if (target._kccGrounded) return true;
            if ((Number(target._kccVerticalVelocity) || 0) > 0.05 || target._kccJumpQueued) return false;
        }
        return hasGroundUnderCollider(this.engine, target, RAPIER, distance);
    }

    _setCollisionLayer(targetReference, property, layer, enabled) {
        const target = this._resolveGameObject(targetReference);
        const index = Number(layer);
        if (!target || !Number.isInteger(index) || index < 0 || index > 15) return false;
        const layers = target[property];
        if (!layers || layers.length !== 16) return false;
        layers[index] = !!enabled;
        return true;
    }

    setCollisionMask(targetReference, layer, enabled) {
        return this._setCollisionLayer(targetReference, 'collisionMask', layer, enabled);
    }

    setCollisionGroup(targetReference, layer, enabled) {
        return this._setCollisionLayer(targetReference, 'collisionGroup', layer, enabled);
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

if (typeof installPythonKeywordArgumentSupport === 'function') {
    installPythonKeywordArgumentSupport(EdgeMeshView.prototype);
    installPythonKeywordArgumentSupport(EdgeMeshCollection.prototype);
}
