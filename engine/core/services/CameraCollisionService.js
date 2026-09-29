const CAMERA_COLLISION_CACHE_TTL = 12;
const CAMERA_COLLISION_SAMPLE_OFFSETS = [
    [0, 0],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
];

const readRayHitDistance = (hitInfo) => {
    const currentDistance = Number(hitInfo?.timeOfImpact);
    if (Number.isFinite(currentDistance)) return currentDistance;
    const legacyValue = typeof hitInfo?.toi === 'function' ? hitInfo.toi() : hitInfo?.toi;
    const legacyDistance = Number(legacyValue);
    return Number.isFinite(legacyDistance) ? legacyDistance : Infinity;
};

export class CameraCollisionService {
    constructor(engine, THREERef) {
        this.engine = engine;
        this.three = THREERef;
        this._tagCache = new Map();
        this._castMeshes = [];
        this._faceCheckMeshes = [];
        this._visualCheckObjects = [];
        this._intersections = [];
        this._raycaster = null;
        this._direction = null;
        this._right = null;
        this._up = null;
        this._sampleOffset = null;
        this._sampleOrigin = null;
    }

    _ensureBuffers() {
        const THREERef = this.three;
        if (!THREERef || typeof THREERef.Vector3 !== 'function' || typeof THREERef.Raycaster !== 'function') return false;
        if (!this._raycaster) this._raycaster = new THREERef.Raycaster();
        if (!this._direction) this._direction = new THREERef.Vector3();
        if (!this._right) this._right = new THREERef.Vector3();
        if (!this._up) this._up = new THREERef.Vector3();
        if (!this._sampleOffset) this._sampleOffset = new THREERef.Vector3();
        if (!this._sampleOrigin) this._sampleOrigin = new THREERef.Vector3();
        return true;
    }

    _getTaggedObjects(collisionTag) {
        const cached = this._tagCache.get(collisionTag);
        if (cached && cached.remainingUses > 0) {
            cached.remainingUses--;
            return cached.objects;
        }

        const allObjects = this.engine && typeof this.engine.getAllGameObjects === 'function'
            ? this.engine.getAllGameObjects()
            : (Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : []);
        const taggedObjects = [];
        for (let index = 0; index < allObjects.length; index++) {
            const gameObject = allObjects[index];
            if (!gameObject || !gameObject.mesh || !Array.isArray(gameObject.tags)) continue;
            if (gameObject.tags.some((tag) => String(tag || '').trim() === collisionTag)) {
                taggedObjects.push(gameObject);
            }
        }

        this._tagCache.set(collisionTag, {
            objects: taggedObjects,
            remainingUses: CAMERA_COLLISION_CACHE_TTL
        });
        return taggedObjects;
    }

    _collectVisualMeshes(taggedObjects, excludedObjects, output = this._castMeshes, includePhysics = false) {
        output.length = 0;
        const excluded = new Set(excludedObjects);
        const visit = (node, owner, root) => {
            if (!node || node.userData?.isGPUInstance || node.userData?.isGPUInstancerRuntime) return;
            const nodeOwner = node.userData?.gameObject;
            if (node !== root && nodeOwner && nodeOwner !== owner) return;
            if (node.isMesh || (node === root && !Array.isArray(node.children))) output.push(node);
            (node.children || []).forEach((child) => visit(child, owner, root));
        };
        taggedObjects.forEach((gameObject) => {
            if (!gameObject?.mesh || excluded.has(gameObject)) return;
            const hasPhysicsCollision = !!gameObject.body || gameObject.gpuInstancer?.hasActiveCollisionBodies?.() === true;
            if (hasPhysicsCollision && !includePhysics) return;
            visit(gameObject.mesh, gameObject, gameObject.mesh);
        });
        return output;
    }

    _createPhysicsTargets(taggedObjects, excludedObjects) {
        const tagged = new Set(taggedObjects);
        const excluded = new Set(excludedObjects);
        const byUuid = new Map();
        taggedObjects.forEach((gameObject) => {
            if (gameObject?.uuid) byUuid.set(String(gameObject.uuid), gameObject);
        });
        return { taggedObjects, tagged, excluded, byUuid };
    }

    _castPhysicsRay(origin, direction, maxDistance, targets, visualCheckObjects) {
        const world = this.engine?.physicsWorld;
        const RAPIERRef = globalThis.RAPIER;
        if (!world || !RAPIERRef?.Ray || typeof world.intersectionsWithRay !== 'function') return Infinity;
        let closest = Infinity;
        const ray = new RAPIERRef.Ray(
            { x: origin.x, y: origin.y, z: origin.z },
            { x: direction.x, y: direction.y, z: direction.z }
        );
        // A solid ray begins with a zero-distance hit inside a closed collider.
        // Request the actual surface and defer one-sided faces to Three.js.
        world.intersectionsWithRay(ray, maxDistance, false, (hitInfo) => {
            const collider = hitInfo?.collider;
            const body = collider?.parent?.();
            if (!body) return true;
            const uuid = body.userData?.uuid;
            const hitObject = (uuid ? targets.byUuid.get(String(uuid)) : null)
                || targets.taggedObjects.find((gameObject) => gameObject?.body === body)
                || null;
            if (!hitObject || !targets.tagged.has(hitObject) || targets.excluded.has(hitObject)) return true;
            const distance = readRayHitDistance(hitInfo);
            if (!Number.isFinite(distance) || distance < 0) return true;
            const isGpuInstancer = hitObject.gpuInstancer?.hasActiveCollisionBodies?.() === true;
            const isTrimesh = !isGpuInstancer && typeof hitInfo.collider?.shapeType === 'function'
                && hitInfo.collider.shapeType() === RAPIERRef.ShapeType?.TriMesh;
            const isInside = !isGpuInstancer && !isTrimesh
                && typeof hitInfo.collider?.containsPoint === 'function'
                && hitInfo.collider.containsPoint(origin);
            if (!isGpuInstancer && (isInside || isTrimesh)) {
                if (!visualCheckObjects.includes(hitObject)) visualCheckObjects.push(hitObject);
            } else {
                closest = Math.min(closest, distance);
            }
            return true;
        });
        return closest;
    }

    resolve(options = {}) {
        if (!this._ensureBuffers()) return false;
        const collisionTag = String(options.collisionTag || '').trim();
        const originPosition = options.originPosition || null;
        const targetPosition = options.targetPosition || null;
        if (!collisionTag || !originPosition || !targetPosition) return false;

        const requestedDistance = Number(options.collisionDistance);
        const collisionDistance = Number.isFinite(requestedDistance) ? Math.max(0, requestedDistance) : 0.3;
        const direction = this._direction.subVectors(targetPosition, originPosition);
        const baseDistance = direction.length();
        if (!(baseDistance > 1e-6)) return false;
        direction.divideScalar(baseDistance);

        const taggedObjects = this._getTaggedObjects(collisionTag);
        const excludedObjects = Array.isArray(options.excludedObjects) ? options.excludedObjects : [];
        const visualMeshes = this._collectVisualMeshes(taggedObjects, excludedObjects);
        const canUsePhysics = !!(this.engine?.physicsWorld && globalThis.RAPIER?.Ray);
        const physicsTargets = canUsePhysics ? this._createPhysicsTargets(taggedObjects, excludedObjects) : null;
        if (visualMeshes.length === 0 && !canUsePhysics) return false;

        const worldUp = this._up.set(0, 1, 0);
        const castRight = this._right.crossVectors(direction, worldUp);
        if (castRight.lengthSq() < 1e-6) castRight.set(1, 0, 0);
        else castRight.normalize();
        const castUp = worldUp.crossVectors(castRight, direction).normalize();

        let allowedDistance = baseDistance;
        const sampleCount = collisionDistance > 1e-6 ? CAMERA_COLLISION_SAMPLE_OFFSETS.length : 1;
        for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
            const sample = CAMERA_COLLISION_SAMPLE_OFFSETS[sampleIndex];
            this._sampleOffset.copy(castRight).multiplyScalar(sample[0] * collisionDistance)
                .addScaledVector(castUp, sample[1] * collisionDistance);
            this._sampleOrigin.copy(originPosition).add(this._sampleOffset);

            this._raycaster.set(this._sampleOrigin, direction);
            this._raycaster.near = 0;
            this._raycaster.far = baseDistance + collisionDistance;
            this._visualCheckObjects.length = 0;
            let hitDistance = canUsePhysics
                ? this._castPhysicsRay(this._sampleOrigin, direction, baseDistance + collisionDistance, physicsTargets, this._visualCheckObjects)
                : Infinity;
            const fallbackMeshCount = visualMeshes.length;
            if (this._visualCheckObjects.length > 0) {
                const faceMeshes = this._collectVisualMeshes(this._visualCheckObjects, [], this._faceCheckMeshes, true);
                for (let index = 0; index < faceMeshes.length; index++) visualMeshes.push(faceMeshes[index]);
            }
            if (visualMeshes.length > 0) {
                this._intersections.length = 0;
                const result = this._raycaster.intersectObjects(visualMeshes, false, this._intersections);
                const intersections = Array.isArray(result) ? result : this._intersections;
                if (intersections.length > 0) {
                    hitDistance = Math.min(hitDistance, Math.max(0, Number(intersections[0].distance) || 0));
                }
            }
            visualMeshes.length = fallbackMeshCount;
            if (!Number.isFinite(hitDistance)) continue;
            allowedDistance = Math.min(allowedDistance, Math.max(0, hitDistance - collisionDistance));
        }

        if (allowedDistance >= baseDistance) return false;
        targetPosition.copy(originPosition).addScaledVector(direction, allowedDistance);
        return true;
    }
}

export const getCameraCollisionService = (engine, THREERef) => {
    if (!engine || !THREERef) return new CameraCollisionService(engine, THREERef);
    const current = engine._cameraCollisionService;
    if (current && current.three === THREERef) return current;
    const service = new CameraCollisionService(engine, THREERef);
    engine._cameraCollisionService = service;
    return service;
};
