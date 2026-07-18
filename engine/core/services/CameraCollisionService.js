const CAMERA_COLLISION_CACHE_TTL = 12;
const CAMERA_COLLISION_SAMPLE_OFFSETS = [
    [0, 0],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]
];

export class CameraCollisionService {
    constructor(engine, THREERef) {
        this.engine = engine;
        this.three = THREERef;
        this._tagCache = new Map();
        this._castMeshes = [];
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
        this._castMeshes.length = 0;
        for (let index = 0; index < taggedObjects.length; index++) {
            const gameObject = taggedObjects[index];
            if (excludedObjects.includes(gameObject)) continue;
            this._castMeshes.push(gameObject.mesh);
        }
        if (this._castMeshes.length === 0) return false;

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
            this._intersections.length = 0;
            const result = this._raycaster.intersectObjects(this._castMeshes, true, this._intersections);
            const intersections = Array.isArray(result) ? result : this._intersections;
            if (intersections.length === 0) continue;
            const hitDistance = Math.max(0, Number(intersections[0].distance) || 0);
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
