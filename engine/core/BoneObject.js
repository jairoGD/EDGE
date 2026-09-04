import * as THREE from 'three';
import { installPythonKeywordArgumentSupport } from './PythonKeywordArguments.js?v=2';

const EPSILON = 1e-10;

function toNumber(value, fallback = 0) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
}

function toVector3(x, y, z, fallback = { x: 0, y: 0, z: 0 }) {
    if (x && typeof x === 'object') {
        return new THREE.Vector3(
            toNumber(x.x, fallback.x),
            toNumber(x.y, fallback.y),
            toNumber(x.z, fallback.z)
        );
    }
    return new THREE.Vector3(
        toNumber(x, fallback.x),
        toNumber(y, fallback.y),
        toNumber(z, fallback.z)
    );
}

function toQuaternion(x, y, z, w) {
    if (x && typeof x === 'object') {
        return new THREE.Quaternion(
            toNumber(x.x),
            toNumber(x.y),
            toNumber(x.z),
            toNumber(x.w, 1)
        ).normalize();
    }
    return new THREE.Quaternion(
        toNumber(x),
        toNumber(y),
        toNumber(z),
        toNumber(w, 1)
    ).normalize();
}

function vectorResult(vector) {
    return {
        x: toNumber(vector && vector.x),
        y: toNumber(vector && vector.y),
        z: toNumber(vector && vector.z)
    };
}

function quaternionResult(quaternion) {
    return {
        x: toNumber(quaternion && quaternion.x),
        y: toNumber(quaternion && quaternion.y),
        z: toNumber(quaternion && quaternion.z),
        w: toNumber(quaternion && quaternion.w, 1)
    };
}

function normalizeSpace(space) {
    const normalized = String(space || 'world').trim().toLowerCase();
    if (normalized === 'local') return 'armature';
    if (normalized === 'object') return 'armature';
    if (normalized === 'owner') return 'armature';
    if (normalized === 'parent') return 'parent';
    if (normalized === 'bone') return 'bone';
    if (normalized === 'armature') return 'armature';
    return 'world';
}

export class BoneObject {
    constructor(objectAPI, owner, bone) {
        this._objectAPI = objectAPI || null;
        this._owner = owner || null;
        this._bone = bone || null;
        this.isBone = true;
        this.isEdgeBone = true;
        this.isObject3D = true;
    }

    _bind(owner, bone) {
        if (owner) this._owner = owner;
        if (bone) this._bone = bone;
        return this;
    }

    get raw() {
        return this._bone;
    }

    get bone() {
        return this._bone;
    }

    get mesh() {
        return this._bone;
    }

    get uuid() {
        return this._bone ? String(this._bone.uuid || '') : '';
    }

    get name() {
        return this._bone ? String(this._bone.name || '') : '';
    }

    set name(value) {
        if (!this._bone) return;
        const attachedObjects = this.getAttachedObjects();
        const nextName = String(value || '');
        this._bone.name = nextName;
        attachedObjects.forEach((gameObject) => {
            gameObject.parentBoneName = nextName;
        });
    }

    get type() {
        return 'Bone';
    }

    get position() {
        return this._bone ? this._bone.position : null;
    }

    get rotation() {
        return this._bone ? this._bone.rotation : null;
    }

    get quaternion() {
        return this._bone ? this._bone.quaternion : null;
    }

    get scale() {
        return this._bone ? this._bone.scale : null;
    }

    get matrix() {
        return this._bone ? this._bone.matrix : null;
    }

    get matrixWorld() {
        return this._bone ? this._bone.matrixWorld : null;
    }

    get parent() {
        return this._bone ? this._bone.parent : null;
    }

    get children() {
        return this._bone && Array.isArray(this._bone.children) ? this._bone.children : [];
    }

    get userData() {
        return this._bone ? this._bone.userData : {};
    }

    get length() {
        return this.getLength();
    }

    set length(value) {
        this.setLength(value);
    }

    get rootPosition() {
        return this.getRootPosition('world');
    }

    get headPosition() {
        return this.getHeadPosition('world');
    }

    getOwner() {
        return this._owner || null;
    }

    getIndex() {
        const ownerBones = this._objectAPI ? this._objectAPI.getBones(this._owner) : [];
        return ownerBones.findIndex((bone) => bone && bone.raw === this._bone);
    }

    getSkeletonIndex() {
        const record = this._getSkeletonRecords()[0];
        return record ? record.skeleton.bones.indexOf(this._bone) : -1;
    }

    getSkinnedMeshes() {
        return this._getSkeletonRecords().map((record) => record.mesh);
    }

    getPosition(world = false) {
        return world ? this.getWorldPosition() : this.getLocalPosition();
    }

    setPosition(x, y, z, world = false) {
        if (x && typeof x === 'object') {
            const options = y && typeof y === 'object' ? y : {};
            const useWorld = typeof y === 'boolean' ? y : !!(options.world || options.global);
            return useWorld ? this.setWorldPosition(x) : this.setLocalPosition(x);
        }
        return world ? this.setWorldPosition(x, y, z) : this.setLocalPosition(x, y, z);
    }

    getLocalPosition() {
        return vectorResult(this._bone && this._bone.position);
    }

    setLocalPosition(x, y, z) {
        if (!this._bone || !this._bone.position) return false;
        this._bone.position.copy(toVector3(x, y, z, this._bone.position));
        return this._updateTransforms();
    }

    getWorldPosition(target = null) {
        if (!this._bone || typeof this._bone.getWorldPosition !== 'function') {
            return target || { x: 0, y: 0, z: 0 };
        }
        const output = target && typeof target.set === 'function' ? target : new THREE.Vector3();
        this._bone.getWorldPosition(output);
        return target ? output : vectorResult(output);
    }

    setWorldPosition(x, y, z) {
        if (!this._bone || !this._objectAPI) return false;
        return !!this._objectAPI._setWorldPositionVector(this, toVector3(x, y, z, this.getWorldPosition()));
    }

    getRotation(world = false, order = 'XYZ') {
        return world ? this.getWorldRotation(order) : this.getLocalRotation(order);
    }

    setRotation(x, y, z, world = false, order = 'XYZ') {
        if (x && typeof x === 'object') {
            const options = y && typeof y === 'object' ? y : {};
            const useWorld = typeof y === 'boolean' ? y : !!(options.world || options.global);
            const rotationOrder = String(options.order || 'XYZ');
            return useWorld
                ? this.setWorldRotation(x, undefined, undefined, rotationOrder)
                : this.setLocalRotation(x, undefined, undefined, rotationOrder);
        }
        return world
            ? this.setWorldRotation(x, y, z, order)
            : this.setLocalRotation(x, y, z, order);
    }

    getLocalRotation(order = 'XYZ') {
        if (!this._bone || !this._bone.quaternion) return { x: 0, y: 0, z: 0 };
        return vectorResult(new THREE.Euler().setFromQuaternion(this._bone.quaternion, String(order || 'XYZ')));
    }

    setLocalRotation(x, y, z, order = 'XYZ') {
        if (!this._bone || !this._bone.rotation) return false;
        const rotation = toVector3(x, y, z, this._bone.rotation);
        this._bone.rotation.set(rotation.x, rotation.y, rotation.z, String(order || 'XYZ'));
        return this._updateTransforms();
    }

    getWorldRotation(order = 'XYZ') {
        const quaternion = new THREE.Quaternion();
        this.getWorldQuaternion(quaternion);
        return vectorResult(new THREE.Euler().setFromQuaternion(quaternion, String(order || 'XYZ')));
    }

    setWorldRotation(x, y, z, order = 'XYZ') {
        const rotation = toVector3(x, y, z, this.getWorldRotation(order));
        const quaternion = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(rotation.x, rotation.y, rotation.z, String(order || 'XYZ'))
        );
        return this.setWorldQuaternion(quaternion);
    }

    getLocalQuaternion() {
        return quaternionResult(this._bone && this._bone.quaternion);
    }

    setLocalQuaternion(x, y, z, w) {
        if (!this._bone || !this._bone.quaternion) return false;
        this._bone.quaternion.copy(toQuaternion(x, y, z, w));
        return this._updateTransforms();
    }

    getWorldQuaternion(target = null) {
        if (!this._bone || typeof this._bone.getWorldQuaternion !== 'function') {
            return target || { x: 0, y: 0, z: 0, w: 1 };
        }
        const output = target && typeof target.set === 'function' ? target : new THREE.Quaternion();
        this._bone.getWorldQuaternion(output);
        return target ? output : quaternionResult(output);
    }

    setWorldQuaternion(x, y, z, w) {
        if (!this._bone || !this._objectAPI) return false;
        this._objectAPI._setWorldQuaternion(this, toQuaternion(x, y, z, w));
        return this._updateTransforms();
    }

    getScale(world = false) {
        return world ? this.getWorldScale() : this.getLocalScale();
    }

    setScale(x, y, z, world = false) {
        if (x && typeof x === 'object') {
            const options = y && typeof y === 'object' ? y : {};
            const useWorld = typeof y === 'boolean' ? y : !!(options.world || options.global);
            return useWorld ? this.setWorldScale(x) : this.setLocalScale(x);
        }
        return world ? this.setWorldScale(x, y, z) : this.setLocalScale(x, y, z);
    }

    getLocalScale() {
        return vectorResult(this._bone && this._bone.scale);
    }

    setLocalScale(x, y, z) {
        if (!this._bone || !this._bone.scale) return false;
        this._bone.scale.copy(toVector3(x, y, z, this._bone.scale));
        return this._updateTransforms();
    }

    getWorldScale(target = null) {
        if (!this._bone || typeof this._bone.getWorldScale !== 'function') {
            return target || { x: 1, y: 1, z: 1 };
        }
        const output = target && typeof target.set === 'function' ? target : new THREE.Vector3();
        this._bone.getWorldScale(output);
        return target ? output : vectorResult(output);
    }

    setWorldScale(x, y, z) {
        if (!this._bone || !this._bone.scale) return false;
        const desired = toVector3(x, y, z, this.getWorldScale());
        const parent = this._bone.parent;
        if (parent && typeof parent.getWorldScale === 'function') {
            const parentScale = new THREE.Vector3();
            parent.getWorldScale(parentScale);
            desired.set(
                Math.abs(parentScale.x) > EPSILON ? desired.x / parentScale.x : desired.x,
                Math.abs(parentScale.y) > EPSILON ? desired.y / parentScale.y : desired.y,
                Math.abs(parentScale.z) > EPSILON ? desired.z / parentScale.z : desired.z
            );
        }
        this._bone.scale.copy(desired);
        return this._updateTransforms();
    }

    getMatrix(world = false) {
        if (!this._bone) return [];
        this._bone.updateMatrixWorld(true);
        const matrix = world ? this._bone.matrixWorld : this._bone.matrix;
        return matrix && matrix.elements ? Array.from(matrix.elements) : [];
    }

    getBindMatrix() {
        const record = this._getSkeletonRecords()[0];
        const index = record ? record.skeleton.bones.indexOf(this._bone) : -1;
        if (index < 0) return [];
        const inverse = record.skeleton.boneInverses[index];
        return inverse && typeof inverse.clone === 'function'
            ? Array.from(inverse.clone().invert().elements)
            : [];
    }

    getInverseBindMatrix() {
        const record = this._getSkeletonRecords()[0];
        const index = record ? record.skeleton.bones.indexOf(this._bone) : -1;
        if (index < 0) return [];
        const inverse = record.skeleton.boneInverses[index];
        return inverse && inverse.elements ? Array.from(inverse.elements) : [];
    }

    resetPose() {
        const records = this._getSkeletonRecords();
        if (records.length === 0) return false;
        const skeletons = new Set();
        records.forEach((record) => skeletons.add(record.skeleton));
        skeletons.forEach((skeleton) => {
            if (typeof skeleton.pose === 'function') skeleton.pose();
        });
        return this._updateTransforms();
    }

    getLength(childName = '') {
        const namedChild = this._findDirectChild(childName);
        if (namedChild && namedChild.position) return namedChild.position.length();

        const child = this._directChildBones()[0];
        if (child && child.position) return child.position.length();

        const storedLength = Number(this._bone && this._bone.userData && this._bone.userData.edgeBoneLength);
        return !childName && Number.isFinite(storedLength) && storedLength >= 0 ? storedLength : 0;
    }

    setLength(length, options = {}) {
        if (!this._bone) return false;
        const nextLength = Math.max(0, toNumber(length));
        const opts = options && typeof options === 'object' ? options : {};
        if (!this._bone.userData) this._bone.userData = {};
        this._bone.userData.edgeBoneLength = nextLength;

        if (opts.moveChildren !== false) {
            const namedChild = this._findDirectChild(opts.childBone || opts.childName || '');
            const children = namedChild ? [namedChild] : this._directChildBones();
            children.forEach((child) => {
                if (!child || !child.position) return;
                const direction = child.position.clone();
                if (direction.lengthSq() <= EPSILON) direction.set(0, 1, 0);
                child.position.copy(direction.normalize().multiplyScalar(nextLength));
                child.updateMatrixWorld(true);
            });
        }
        return this._updateTransforms();
    }

    getRootPosition(space = 'world') {
        if (!this._bone) return { x: 0, y: 0, z: 0 };
        const worldPoint = new THREE.Vector3();
        this._bone.getWorldPosition(worldPoint);
        return vectorResult(this._worldPointToSpace(worldPoint, space));
    }

    setRootPosition(position, space = 'world') {
        if (!this._bone) return false;
        const worldPoint = this._pointToWorld(position, space);
        return this.setWorldPosition(worldPoint);
    }

    getHeadPosition(space = 'world', childName = '') {
        if (!this._bone) return { x: 0, y: 0, z: 0 };
        const child = this._findDirectChild(childName) || this._directChildBones()[0];
        const worldPoint = new THREE.Vector3();
        if (child && typeof child.getWorldPosition === 'function') {
            child.getWorldPosition(worldPoint);
        } else {
            worldPoint.set(0, this.getLength(), 0);
            this._bone.localToWorld(worldPoint);
        }
        return vectorResult(this._worldPointToSpace(worldPoint, space));
    }

    setHeadPosition(position, space = 'world', options = {}) {
        if (!this._bone) return false;
        const opts = options && typeof options === 'object' ? options : {};
        const targetWorld = this._pointToWorld(position, space);
        const rootWorld = new THREE.Vector3();
        this._bone.getWorldPosition(rootWorld);
        const worldDirection = targetWorld.clone().sub(rootWorld);
        const worldLength = worldDirection.length();
        if (worldLength <= EPSILON) return false;

        const child = this._findDirectChild(opts.childBone || opts.childName || '') || this._directChildBones()[0];
        let localLength = worldLength;
        if (child) {
            const localPoint = this._bone.worldToLocal(targetWorld.clone());
            child.position.copy(localPoint);
            child.updateMatrixWorld(true);
            localLength = localPoint.length();
        } else {
            if (!this._bone.userData) this._bone.userData = {};
            if (opts.rotateBone !== false) {
                const currentWorldQuaternion = new THREE.Quaternion();
                this._bone.getWorldQuaternion(currentWorldQuaternion);
                const currentDirection = new THREE.Vector3(0, 1, 0).applyQuaternion(currentWorldQuaternion).normalize();
                const delta = new THREE.Quaternion().setFromUnitVectors(currentDirection, worldDirection.normalize());
                this.setWorldQuaternion(delta.multiply(currentWorldQuaternion));
            }
            localLength = this._bone.worldToLocal(targetWorld.clone()).length();
        }

        if (!this._bone.userData) this._bone.userData = {};
        this._bone.userData.edgeBoneLength = localLength;
        return this._updateTransforms();
    }

    getDirection(space = 'world', childName = '') {
        const root = toVector3(this.getRootPosition(space));
        const head = toVector3(this.getHeadPosition(space, childName));
        const direction = head.sub(root);
        if (direction.lengthSq() > EPSILON) direction.normalize();
        return vectorResult(direction);
    }

    getParentBone() {
        const parent = this._bone && this._bone.parent && this._bone.parent.isBone
            ? this._bone.parent
            : null;
        return parent && this._objectAPI ? this._objectAPI._wrapBone(this._owner, parent) : null;
    }

    getRootBone() {
        if (!this._bone) return null;
        let root = this._bone;
        while (root.parent && root.parent.isBone) root = root.parent;
        return this._objectAPI ? this._objectAPI._wrapBone(this._owner, root) : null;
    }

    getChildBone(nameOrIndex = 0) {
        const children = this._directChildBones();
        if (typeof nameOrIndex === 'number') {
            return this._wrap(children[Math.max(0, Math.trunc(nameOrIndex))] || null);
        }
        const name = String(nameOrIndex || '').trim().toLowerCase();
        return this._wrap(children.find((child) => String(child.name || '').trim().toLowerCase() === name) || null);
    }

    getChildBones(recursive = false) {
        const children = [];
        const collect = (bone) => {
            (bone && Array.isArray(bone.children) ? bone.children : []).forEach((child) => {
                if (!child || !child.isBone) return;
                children.push(this._wrap(child));
                if (recursive) collect(child);
            });
        };
        collect(this._bone);
        return children;
    }

    getChildBoneCount(recursive = false) {
        return this.getChildBones(recursive).length;
    }

    getDescendantBones() {
        return this.getChildBones(true);
    }

    getAncestorBones() {
        const ancestors = [];
        let parent = this.getParentBone();
        while (parent) {
            ancestors.push(parent);
            parent = parent.getParentBone();
        }
        return ancestors;
    }

    getSiblingBones() {
        const parent = this.getParentBone();
        if (!parent) return [];
        return parent.getChildBones(false).filter((bone) => bone.raw !== this._bone);
    }

    getAttachedObjects(recursive = false) {
        if (!this._objectAPI) return [];
        const bones = recursive ? [this, ...this.getDescendantBones()] : [this];
        const attached = [];
        const seen = new Set();
        bones.forEach((bone) => {
            this._objectAPI._getObjectsAttachedToBone(bone).forEach((gameObject) => {
                if (!gameObject || seen.has(gameObject)) return;
                seen.add(gameObject);
                attached.push(gameObject);
            });
        });
        return attached;
    }

    getAttachedObjectCount(recursive = false) {
        return this.getAttachedObjects(recursive).length;
    }

    attachObject(gameObject, options = {}) {
        return this._objectAPI ? this._objectAPI._attachObjectToBone(this, gameObject, options) : false;
    }

    detachObject(gameObject, options = {}) {
        return this._objectAPI ? this._objectAPI._detachObjectFromBone(this, gameObject, options) : false;
    }

    getInfo() {
        return {
            uuid: this.uuid,
            name: this.name,
            index: this.getIndex(),
            skeletonIndex: this.getSkeletonIndex(),
            length: this.getLength(),
            localPosition: this.getLocalPosition(),
            worldPosition: this.getWorldPosition(),
            localRotation: this.getLocalRotation(),
            worldRotation: this.getWorldRotation(),
            localScale: this.getLocalScale(),
            worldScale: this.getWorldScale(),
            rootPosition: this.getRootPosition(),
            headPosition: this.getHeadPosition(),
            parentBone: this.getParentBone(),
            childBones: this.getChildBones(),
            attachedObjects: this.getAttachedObjects()
        };
    }

    updateMatrixWorld(force = true) {
        if (!this._bone || typeof this._bone.updateMatrixWorld !== 'function') return this;
        this._bone.updateMatrixWorld(force);
        return this;
    }

    localToWorld(vector) {
        if (!this._bone || typeof this._bone.localToWorld !== 'function') return vector;
        return this._bone.localToWorld(vector);
    }

    worldToLocal(vector) {
        if (!this._bone || typeof this._bone.worldToLocal !== 'function') return vector;
        return this._bone.worldToLocal(vector);
    }

    _updateTransforms() {
        if (!this._bone) return false;
        if (typeof this._bone.updateMatrix === 'function') this._bone.updateMatrix();
        if (typeof this._bone.updateMatrixWorld === 'function') this._bone.updateMatrixWorld(true);
        const ownerRoot = this._owner && this._owner.mesh;
        if (ownerRoot && ownerRoot !== this._bone && typeof ownerRoot.updateMatrixWorld === 'function') {
            ownerRoot.updateMatrixWorld(true);
        }
        return true;
    }

    _wrap(bone) {
        return bone && this._objectAPI ? this._objectAPI._wrapBone(this._owner, bone) : null;
    }

    _directChildBones() {
        return this._bone && Array.isArray(this._bone.children)
            ? this._bone.children.filter((child) => child && child.isBone)
            : [];
    }

    _findDirectChild(name) {
        const normalized = String(name || '').trim().toLowerCase();
        if (!normalized) return null;
        return this._directChildBones().find((child) => String(child.name || '').trim().toLowerCase() === normalized) || null;
    }

    _getSkeletonRecords() {
        if (!this._owner || !this._owner.mesh || !this._bone) return [];
        if (typeof this._owner.mesh.traverse !== 'function') return [];
        const records = [];
        this._owner.mesh.traverse((node) => {
            const skeleton = node && node.isSkinnedMesh ? node.skeleton : null;
            if (!skeleton || !Array.isArray(skeleton.bones) || !skeleton.bones.includes(this._bone)) return;
            records.push({ mesh: node, skeleton });
        });
        return records;
    }

    _pointToWorld(position, space) {
        const point = toVector3(position);
        const normalizedSpace = normalizeSpace(space);
        if (normalizedSpace === 'world') return point;

        if (normalizedSpace === 'bone' && this._bone && typeof this._bone.localToWorld === 'function') {
            this._bone.updateMatrixWorld(true);
            return this._bone.localToWorld(point);
        }

        if (normalizedSpace === 'parent' && this._bone && this._bone.parent && typeof this._bone.parent.localToWorld === 'function') {
            this._bone.parent.updateMatrixWorld(true);
            return this._bone.parent.localToWorld(point);
        }

        const ownerRoot = this._owner && this._owner.mesh;
        if (ownerRoot && typeof ownerRoot.localToWorld === 'function') {
            ownerRoot.updateMatrixWorld(true);
            return ownerRoot.localToWorld(point);
        }
        return point;
    }

    _worldPointToSpace(worldPoint, space) {
        const point = worldPoint.clone();
        const normalizedSpace = normalizeSpace(space);
        if (normalizedSpace === 'world') return point;

        if (normalizedSpace === 'bone' && this._bone && typeof this._bone.worldToLocal === 'function') {
            this._bone.updateMatrixWorld(true);
            return this._bone.worldToLocal(point);
        }

        if (normalizedSpace === 'parent' && this._bone && this._bone.parent && typeof this._bone.parent.worldToLocal === 'function') {
            this._bone.parent.updateMatrixWorld(true);
            return this._bone.parent.worldToLocal(point);
        }

        const ownerRoot = this._owner && this._owner.mesh;
        if (ownerRoot && typeof ownerRoot.worldToLocal === 'function') {
            ownerRoot.updateMatrixWorld(true);
            return ownerRoot.worldToLocal(point);
        }
        return point;
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') {
    installPythonKeywordArgumentSupport(BoneObject.prototype);
}
