import * as THREE from 'three';

export class SceneQueryService {
    constructor(engine, adapters = {}) {
        this.engine = engine;
        this.adapters = adapters;
        this._movementSamples = new WeakMap();
    }

    _getGameObjects() {
        if (this.engine && typeof this.engine.getAllGameObjects === 'function') {
            return this.engine.getAllGameObjects();
        }
        return Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : [];
    }

    _resolveGameObject(reference) {
        const fn = this.adapters.resolveGameObject;
        return typeof fn === 'function' ? fn(reference) : null;
    }

    _getObject3D(target) {
        const fn = this.adapters.getObject3D;
        return typeof fn === 'function' ? fn(target) : null;
    }

    _toVector3(value, fallback = { x: 0, y: 0, z: 0 }) {
        const fn = this.adapters.toVector3;
        if (typeof fn === 'function') return fn(value, fallback);
        const source = value && typeof value === 'object' ? value : fallback;
        return new THREE.Vector3(
            Number(source && source.x) || 0,
            Number(source && source.y) || 0,
            Number(source && source.z) || 0
        );
    }

    _resolveAxisVector(axisName) {
        const fn = this.adapters.resolveAxisVector;
        if (typeof fn === 'function') return fn(axisName);
        const axis = String(axisName || '-Z Axis').trim();
        if (axis === '+X Axis' || axis === '+X') return new THREE.Vector3(1, 0, 0);
        if (axis === '-X Axis' || axis === '-X') return new THREE.Vector3(-1, 0, 0);
        if (axis === '+Y Axis' || axis === '+Y') return new THREE.Vector3(0, 1, 0);
        if (axis === '-Y Axis' || axis === '-Y') return new THREE.Vector3(0, -1, 0);
        if (axis === '+Z Axis' || axis === '+Z') return new THREE.Vector3(0, 0, 1);
        return new THREE.Vector3(0, 0, -1);
    }

    _getWorldPositionVector(target) {
        const fn = this.adapters.getWorldPositionVector;
        if (typeof fn === 'function') return fn(target);
        const out = new THREE.Vector3();
        const object3d = this._getObject3D(target);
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

    _isRuntimeVisibleGameObject(target) {
        const fn = this.adapters.isRuntimeVisibleGameObject;
        if (typeof fn === 'function') return !!fn(target);
        return !!(
            target
            && target.enabled !== false
            && !(target.runtimeInvisible === true || target.invisible === true)
        );
    }

    _resolveHitGameObjectFromObject3D(object3d) {
        const fn = this.adapters.resolveHitGameObjectFromObject3D;
        if (typeof fn === 'function') return fn(object3d);
        let cursor = object3d || null;
        while (cursor) {
            if (cursor.userData && cursor.userData.gameObject) return cursor.userData.gameObject;
            cursor = cursor.parent || null;
        }
        return null;
    }

    _getCanvasViewportSize() {
        const viewport = this.engine?.getRenderViewportRect?.();
        if (viewport?.fixedAspect) return viewport;
        const fn = this.adapters.getCanvasViewportSize;
        if (typeof fn === 'function') return fn();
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

    _isAxisName(text) {
        const normalized = String(text || '').trim();
        return normalized === '+X Axis'
            || normalized === '-X Axis'
            || normalized === '+Y Axis'
            || normalized === '-Y Axis'
            || normalized === '+Z Axis'
            || normalized === '-Z Axis'
            || normalized === '+X'
            || normalized === '-X'
            || normalized === '+Y'
            || normalized === '-Y'
            || normalized === '+Z'
            || normalized === '-Z';
    }

    _resolveWorldAxisVector(axisName, target) {
        const base = this._resolveAxisVector(axisName);
        const object3d = this._getObject3D(target);
        if (!object3d) return base;

        const worldQuat = new THREE.Quaternion();
        object3d.getWorldQuaternion(worldQuat);
        return base.applyQuaternion(worldQuat).normalize();
    }

    _resolveRaycastArguments(targetOrOptions, maybeOptions = {}) {
        const defaultResult = {
            targetReference: null,
            options: {}
        };

        if (targetOrOptions == null) return defaultResult;

        const hasSecondOptions = maybeOptions && typeof maybeOptions === 'object' && Object.keys(maybeOptions).length > 0;
        if (hasSecondOptions) {
            return {
                targetReference: targetOrOptions,
                options: maybeOptions
            };
        }

        if (typeof targetOrOptions === 'object'
            && !Array.isArray(targetOrOptions)
            && !targetOrOptions.mesh
            && !targetOrOptions.body
            && !targetOrOptions.isObject3D
            && !targetOrOptions.isBone
        ) {
            const options = targetOrOptions;
            return {
                targetReference: Object.prototype.hasOwnProperty.call(options, 'target') ? options.target : null,
                options
            };
        }

        return {
            targetReference: targetOrOptions,
            options: {}
        };
    }

    _resolveOnScreenArguments(targetOrOptions, maybeOptions = {}) {
        const hasSecondOptions = maybeOptions && typeof maybeOptions === 'object' && Object.keys(maybeOptions).length > 0;
        if (hasSecondOptions) return { targetReference: targetOrOptions, options: maybeOptions };

        if (targetOrOptions && typeof targetOrOptions === 'object'
            && !Array.isArray(targetOrOptions)
            && !targetOrOptions.mesh
            && !targetOrOptions.body
            && !targetOrOptions.isObject3D
            && !targetOrOptions.isBone
            && Object.prototype.hasOwnProperty.call(targetOrOptions, 'target')
        ) {
            return { targetReference: targetOrOptions.target, options: targetOrOptions };
        }

        return { targetReference: targetOrOptions, options: {} };
    }

    _matchesTagFilter(target, tagFilter) {
        const tag = String(tagFilter || '').trim();
        if (!tag) return true;
        return !!(target && Array.isArray(target.tags) && target.tags.includes(tag));
    }

    _findGameObjectByRigidBody(body) {
        const objects = this._getGameObjects();
        const uuid = body?.userData?.uuid;
        return objects.find((go) => go && (
            go.body === body
            || (uuid && String(go.uuid || '') === String(uuid))
        )) || null;
    }

    _makeRaycastDefaultResult() {
        return {
            hit: false,
            hitObject: null,
            hitPoint: { x: 0, y: 0, z: 0 },
            hits: []
        };
    }

    _collectAllRayIntersections(ray, maxDistance, originObj, tagFilter) {
        const world = this.engine && this.engine.physicsWorld ? this.engine.physicsWorld : null;
        if (!world || typeof world.intersectionsWithRay !== 'function') return [];
        const intersections = [];
        world.intersectionsWithRay(ray, maxDistance, true, (hitInfo) => {
            if (!hitInfo || !hitInfo.collider) return true;
            const body = hitInfo.collider.parent();
            const hitObject = this._findGameObjectByRigidBody(body);
            if (!hitObject || hitObject === originObj) return true;
            if (!this._matchesTagFilter(hitObject, tagFilter)) return true;
            intersections.push({ hitInfo, hitObject });
            return true;
        });
        return intersections;
    }

    _pickClosestRayHit(hits, originObj) {
        let best = null;
        hits.forEach((entry) => {
            if (!entry || !entry.hitInfo || !entry.hitObject) return;
            if (entry.hitObject === originObj) return;
            if (!best || Number(entry.hitInfo.toi) < Number(best.hitInfo.toi)) best = entry;
        });
        return best;
    }

    _setRaycastResultFromEntry(result, ray, hitEntry) {
        if (!result || !ray || !hitEntry || !hitEntry.hitInfo || !hitEntry.hitObject) return;
        const point = ray.pointAt(hitEntry.hitInfo.toi);
        result.hit = true;
        result.hitObject = hitEntry.hitObject;
        result.hitPoint = {
            x: Number(point.x) || 0,
            y: Number(point.y) || 0,
            z: Number(point.z) || 0
        };
    }

    _raycastLine(originObj, startPos, worldDir, distance, tagFilter, options = {}) {
        const world = this.engine && this.engine.physicsWorld ? this.engine.physicsWorld : null;
        const result = this._makeRaycastDefaultResult();
        if (!world || typeof RAPIER === 'undefined') return result;

        const xRay = !!options.xRay;
        const ray = new RAPIER.Ray(startPos, worldDir);

        if (xRay) {
            const intersections = this._collectAllRayIntersections(ray, distance, originObj, tagFilter);
            const closest = this._pickClosestRayHit(intersections, originObj);
            if (closest) this._setRaycastResultFromEntry(result, ray, closest);
            result.hits = intersections
                .map((entry) => {
                    const point = ray.pointAt(entry.hitInfo.toi);
                    return {
                        object: entry.hitObject,
                        point: { x: Number(point.x) || 0, y: Number(point.y) || 0, z: Number(point.z) || 0 },
                        distance: Number(entry.hitInfo.toi) || 0
                    };
                })
                .sort((a, b) => a.distance - b.distance);
            return result;
        }

        const hitInfo = world.castRay(ray, distance, true, null, null, null, originObj && originObj.body ? originObj.body : null);
        if (!hitInfo || !hitInfo.collider) return result;
        const body = hitInfo.collider.parent();
        const hitObject = this._findGameObjectByRigidBody(body);
        if (!hitObject || hitObject === originObj || !this._matchesTagFilter(hitObject, tagFilter)) return result;

        this._setRaycastResultFromEntry(result, ray, { hitInfo, hitObject });
        result.hits = [{
            object: result.hitObject,
            point: { ...result.hitPoint },
            distance: Number(hitInfo.toi) || 0
        }];
        return result;
    }

    _buildShapeRayDirections(worldDir, shape, angleDegrees) {
        const safeWorldDir = worldDir.clone().normalize();
        const sampleRays = [safeWorldDir];

        if (shape === 'Cone') {
            const angleRad = THREE.MathUtils.degToRad(angleDegrees);
            const axis = safeWorldDir.clone();
            const tangent = (Math.abs(axis.y) > 0.9) ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
            tangent.cross(axis).normalize();
            const bitangent = axis.clone().cross(tangent).normalize();
            for (let i = 0; i < 4; i++) {
                const theta = (i / 4) * Math.PI * 2;
                const edgeDir = axis.clone()
                    .add(tangent.clone().multiplyScalar(Math.cos(theta) * Math.tan(angleRad)))
                    .add(bitangent.clone().multiplyScalar(Math.sin(theta) * Math.tan(angleRad)))
                    .normalize();
                sampleRays.push(edgeDir);
            }
            return sampleRays;
        }

        if (shape === 'Disk') {
            const forward = safeWorldDir.clone();
            forward.y = 0;
            if (forward.lengthSq() < 1e-10) forward.set(0, 0, 1);
            forward.normalize();
            const angleRad = THREE.MathUtils.degToRad(angleDegrees);
            sampleRays.push(forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angleRad));
            sampleRays.push(forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -angleRad));
        }

        return sampleRays;
    }

    _tryRayHitForDirection(rayDir, startPos, distance, originObj, tagFilter) {
        const world = this.engine && this.engine.physicsWorld ? this.engine.physicsWorld : null;
        if (!world || typeof RAPIER === 'undefined') return null;

        const ray = new RAPIER.Ray(startPos, rayDir);
        const hitInfo = world.castRay(ray, distance, true, null, null, null, originObj && originObj.body ? originObj.body : null);
        if (!hitInfo || !hitInfo.collider) return null;

        const body = hitInfo.collider.parent();
        const hitObject = this._findGameObjectByRigidBody(body);
        if (!hitObject || hitObject === originObj || !this._matchesTagFilter(hitObject, tagFilter)) return null;

        const hitPos = ray.pointAt(hitInfo.toi);
        return {
            hitInfo,
            hitObject,
            hitPoint: {
                x: Number(hitPos.x) || 0,
                y: Number(hitPos.y) || 0,
                z: Number(hitPos.z) || 0
            },
            distance: startPos.distanceTo(hitPos)
        };
    }

    _collectPivotCandidates(startPos, worldDir, distance, shape, angleDegrees, originObj, tagFilter) {
        const objects = this._getGameObjects();
        return objects
            .filter((go) => {
                if (!go || go === originObj || !go.mesh) return false;
                if (!this._matchesTagFilter(go, tagFilter)) return false;

                const goPos = new THREE.Vector3();
                go.mesh.getWorldPosition(goPos);
                const d = startPos.distanceTo(goPos);
                if (d > distance) return false;

                const toObj = goPos.clone().sub(startPos).normalize();
                if (shape === 'Cone') return THREE.MathUtils.radToDeg(worldDir.angleTo(toObj)) <= angleDegrees;
                if (shape === 'Disk') {
                    const flatStart = new THREE.Vector3(startPos.x, 0, startPos.z);
                    const flatGo = new THREE.Vector3(goPos.x, 0, goPos.z);
                    const flatWorldDir = new THREE.Vector3(worldDir.x, 0, worldDir.z);
                    if (flatWorldDir.lengthSq() < 1e-10) flatWorldDir.set(0, 0, 1);
                    flatWorldDir.normalize();
                    const flatToObj = flatGo.clone().sub(flatStart);
                    if (flatToObj.lengthSq() < 1e-10) return true;
                    flatToObj.normalize();
                    return THREE.MathUtils.radToDeg(flatWorldDir.angleTo(flatToObj)) <= angleDegrees
                        && Math.abs(goPos.y - startPos.y) < 1.0;
                }
                return false;
            })
            .map((go) => {
                const pos = new THREE.Vector3();
                go.mesh.getWorldPosition(pos);
                return { object: go, position: pos, distance: startPos.distanceTo(pos) };
            })
            .sort((a, b) => a.distance - b.distance);
    }

    _raycastShape(originObj, startPos, worldDir, distance, tagFilter, shape, angleDegrees, options = {}) {
        const result = this._makeRaycastDefaultResult();
        const xRay = !!options.xRay;
        const sampleRays = this._buildShapeRayDirections(worldDir, shape, angleDegrees);

        for (let i = 0; i < sampleRays.length; i++) {
            const sampleHit = this._tryRayHitForDirection(sampleRays[i], startPos, distance, originObj, tagFilter);
            if (!sampleHit) continue;

            if (!result.hit || sampleHit.distance < startPos.distanceTo(new THREE.Vector3(result.hitPoint.x, result.hitPoint.y, result.hitPoint.z))) {
                result.hit = true;
                result.hitObject = sampleHit.hitObject;
                result.hitPoint = sampleHit.hitPoint;
            }
            result.hits.push({
                object: sampleHit.hitObject,
                point: sampleHit.hitPoint,
                distance: sampleHit.distance
            });
            if (!xRay) break;
        }

        if (!result.hit || xRay) {
            const candidates = this._collectPivotCandidates(startPos, worldDir, distance, shape, angleDegrees, originObj, tagFilter);
            const world = this.engine && this.engine.physicsWorld ? this.engine.physicsWorld : null;

            candidates.forEach((candidate) => {
                if (!world || !candidate || !candidate.object || !candidate.position) return;

                const candidateDistance = Number(candidate.distance) || 0;
                if (result.hit && candidateDistance >= startPos.distanceTo(new THREE.Vector3(result.hitPoint.x, result.hitPoint.y, result.hitPoint.z))) return;

                const directionToCandidate = candidate.position.clone().sub(startPos);
                if (directionToCandidate.lengthSq() < 1e-10) return;
                directionToCandidate.normalize();
                if (typeof RAPIER === 'undefined') return;

                const ray = new RAPIER.Ray(startPos, directionToCandidate);
                const hitInfo = world.castRay(ray, candidateDistance, true, null, null, null, originObj && originObj.body ? originObj.body : null);

                let obstructed = false;
                if (hitInfo && !xRay && hitInfo.collider) {
                    const body = hitInfo.collider.parent();
                    const hitObject = this._findGameObjectByRigidBody(body);
                    if (hitObject && hitObject !== candidate.object && hitObject !== originObj) obstructed = true;
                }

                if (!obstructed) {
                    result.hit = true;
                    result.hitObject = candidate.object;
                    result.hitPoint = {
                        x: Number(candidate.position.x) || 0,
                        y: Number(candidate.position.y) || 0,
                        z: Number(candidate.position.z) || 0
                    };
                    result.hits.push({
                        object: candidate.object,
                        point: { ...result.hitPoint },
                        distance: candidateDistance
                    });
                }
            });
        }

        result.hits.sort((a, b) => a.distance - b.distance);
        return result;
    }

    _debugDrawRaycast(startPos, worldDir, distance, result, showDebug) {
        if (!showDebug || !this.engine || typeof this.engine.debugDrawLine !== 'function') return;
        const end = result && result.hit
            ? new THREE.Vector3(result.hitPoint.x, result.hitPoint.y, result.hitPoint.z)
            : startPos.clone().add(worldDir.clone().multiplyScalar(distance));
        this.engine.debugDrawLine(startPos.clone(), end, result && result.hit ? 0x00ff00 : 0xff0000);
    }

    _getVisiblePickableObjects(scene) {
        const pickables = [];
        if (!scene || typeof scene.traverse !== 'function') return pickables;
        scene.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh && !node.isSprite)) return;
            if (node.visible === false) return;
            const gameObject = this._resolveHitGameObjectFromObject3D(node);
            if (!this._isRuntimeVisibleGameObject(gameObject)) return;
            pickables.push(node);
        });
        return pickables;
    }

    getObject(reference) {
        if (reference === undefined || reference === null || reference === '') return null;
        return this._resolveGameObject(reference);
    }

    getObjects() {
        const objects = this._getGameObjects();
        return objects.slice();
    }

    getObjectByTag(tag) {
        const tagText = String(tag || '').trim();
        if (!tagText) return null;
        return this.getObjects().find((go) => Array.isArray(go.tags) && go.tags.includes(tagText)) || null;
    }

    getObjectsByTag(tag) {
        const tagText = String(tag || '').trim();
        if (!tagText) return [];
        return this.getObjects().filter((go) => Array.isArray(go.tags) && go.tags.includes(tagText));
    }

    getAxisVector(targetOrAxis, axisName = '+X Axis') {
        let target = null;
        let axis = axisName;

        if (this._isAxisName(targetOrAxis) && (axisName === undefined || axisName === null || axisName === '+X Axis')) {
            axis = targetOrAxis;
        } else {
            target = this._resolveGameObject(targetOrAxis);
        }

        const worldAxis = this._resolveWorldAxisVector(axis, target);
        return {
            x: Number(worldAxis.x) || 0,
            y: Number(worldAxis.y) || 0,
            z: Number(worldAxis.z) || 0
        };
    }

    _matchesMovementAxis(velocity, threshold, axisName) {
        const x = Number(velocity && velocity.x) || 0;
        const y = Number(velocity && velocity.y) || 0;
        const z = Number(velocity && velocity.z) || 0;
        const axis = String(axisName || 'All')
            .trim()
            .toLowerCase()
            .replace(/\s*axis$/, '')
            .replace(/\s+/g, '');

        if (axis === '+x') return x >= threshold;
        if (axis === '-x') return x <= -threshold;
        if (axis === 'x') return Math.abs(x) >= threshold;
        if (axis === '+y') return y >= threshold;
        if (axis === '-y') return y <= -threshold;
        if (axis === 'y') return Math.abs(y) >= threshold;
        if (axis === '+z') return z >= threshold;
        if (axis === '-z') return z <= -threshold;
        if (axis === 'z') return Math.abs(z) >= threshold;
        return Math.hypot(x, y, z) >= threshold;
    }

    _getTransformMovementVelocity(target) {
        if (!target || (typeof target !== 'object' && typeof target !== 'function')) return null;
        const object3d = this._getObject3D(target);
        const hasPosition = !!(
            (object3d && typeof object3d.getWorldPosition === 'function')
            || (target.position && typeof target.position === 'object')
        );
        if (!hasPosition) return null;

        const current = this._getWorldPositionVector(target);
        const elapsedTime = Number(this.engine && this.engine.time && this.engine.time.elapsedTime);
        const frameMarker = Number.isFinite(elapsedTime) ? elapsedTime : null;
        const previous = this._movementSamples.get(target) || null;

        if (previous && frameMarker !== null && previous.frameMarker === frameMarker) {
            return previous.velocity;
        }

        let velocity = { x: 0, y: 0, z: 0 };
        if (previous) {
            const elapsedDelta = frameMarker !== null && previous.frameMarker !== null
                ? frameMarker - previous.frameMarker
                : 0;
            const engineDelta = Number(this.engine && this.engine.time && this.engine.time.deltaTime);
            const deltaTime = elapsedDelta > 0
                ? elapsedDelta
                : (Number.isFinite(engineDelta) && engineDelta > 0 ? engineDelta : (1 / 60));
            velocity = {
                x: ((Number(current && current.x) || 0) - previous.x) / deltaTime,
                y: ((Number(current && current.y) || 0) - previous.y) / deltaTime,
                z: ((Number(current && current.z) || 0) - previous.z) / deltaTime
            };
        }

        this._movementSamples.set(target, {
            x: Number(current && current.x) || 0,
            y: Number(current && current.y) || 0,
            z: Number(current && current.z) || 0,
            frameMarker,
            velocity
        });
        return velocity;
    }

    isMoving(targetReference, threshold = 0.1, axis = 'All') {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const numericThreshold = Number(threshold);
        const safeThreshold = Number.isFinite(numericThreshold) ? Math.max(0, numericThreshold) : 0.1;
        const physicsVelocity = target.body && typeof target.body.linvel === 'function'
            ? target.body.linvel()
            : null;
        const transformVelocity = this._getTransformMovementVelocity(target);

        return this._matchesMovementAxis(physicsVelocity, safeThreshold, axis)
            || this._matchesMovementAxis(transformVelocity, safeThreshold, axis);
    }

    raycast(targetOrOptions, maybeOptions = {}) {
        const args = this._resolveRaycastArguments(targetOrOptions, maybeOptions);
        const options = args.options || {};
        const target = this._resolveGameObject(args.targetReference);
        if (!target) return this._makeRaycastDefaultResult();

        const originObject3D = this._getObject3D(target);
        const physicsWorld = this.engine && this.engine.physicsWorld ? this.engine.physicsWorld : null;
        if (!originObject3D || !physicsWorld || typeof RAPIER === 'undefined') return this._makeRaycastDefaultResult();

        const rawDirection = this._toVector3(options.direction || { x: 0, y: 0, z: 1 });
        if (rawDirection.lengthSq() < 1e-5) rawDirection.set(0, 0, 1);
        const worldDirection = rawDirection.clone().applyQuaternion(originObject3D.quaternion).normalize();
        const distance = Math.max(0, Number(options.distance) || 10);
        const tag = String(options.tag || '').trim();
        const shape = String(options.shape || 'Line').trim();
        const angle = THREE.MathUtils.clamp(Number(options.angle) || 45, 0, 180);

        const startPos = new THREE.Vector3();
        originObject3D.getWorldPosition(startPos);

        const result = (shape === 'Cone' || shape === 'Disk')
            ? this._raycastShape(target, startPos, worldDirection, distance, tag, shape, angle, options)
            : this._raycastLine(target, startPos, worldDirection, distance, tag, options);

        this._debugDrawRaycast(startPos, worldDirection, distance, result, !!options.showDebug);
        return result;
    }

    getScreenPosition(targetReference) {
        const target = this._resolveGameObject(targetReference);
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        const object3d = this._getObject3D(target);
        if (!target || !camera || !object3d || typeof object3d.getWorldPosition !== 'function') {
            return { x: 0, y: 0, ndcX: 0, ndcY: 0, ndcZ: 0, inFront: false };
        }

        const worldPosition = new THREE.Vector3();
        object3d.getWorldPosition(worldPosition);
        const projected = worldPosition.clone().project(camera);
        const viewport = this._getCanvasViewportSize();
        return {
            x: (viewport.x ?? 0) + (projected.x * 0.5 + 0.5) * viewport.width,
            y: (viewport.y ?? 0) + (-projected.y * 0.5 + 0.5) * viewport.height,
            ndcX: projected.x,
            ndcY: projected.y,
            ndcZ: projected.z,
            inFront: projected.z >= -1 && projected.z <= 1
        };
    }

    getNormalizedScreenPosition(targetReference) {
        const target = this._resolveGameObject(targetReference);
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        const object3d = this._getObject3D(target);
        if (!target || !camera || !object3d || typeof object3d.getWorldPosition !== 'function') return null;

        camera.updateMatrixWorld(true);
        object3d.updateMatrixWorld(true);
        const projected = object3d.getWorldPosition(new THREE.Vector3()).project(camera);
        if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return null;
        return { x: projected.x * 0.5 + 0.5, y: 0.5 - projected.y * 0.5 };
    }

    setNormalizedScreenPosition(targetReference, x, y) {
        const target = this._resolveGameObject(targetReference);
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        const object3d = this._getObject3D(target);
        const setWorldPositionVector = this.adapters.setWorldPositionVector;
        const normalizedX = Number(x);
        const normalizedY = Number(y);
        if (!target || !camera || !object3d || typeof object3d.getWorldPosition !== 'function'
            || typeof setWorldPositionVector !== 'function'
            || x === null || x === undefined || y === null || y === undefined
            || !Number.isFinite(normalizedX) || !Number.isFinite(normalizedY)) return false;

        camera.updateMatrixWorld(true);
        object3d.updateMatrixWorld(true);
        const projected = object3d.getWorldPosition(new THREE.Vector3()).project(camera);
        if (!Number.isFinite(projected.z) || projected.z < -1 || projected.z > 1) return false;

        // Keep the object's current camera depth while replacing its screen coordinates.
        const worldPosition = new THREE.Vector3(
            normalizedX * 2 - 1,
            1 - normalizedY * 2,
            projected.z
        ).unproject(camera);
        if (![worldPosition.x, worldPosition.y, worldPosition.z].every(Number.isFinite)) return false;
        return !!setWorldPositionVector(target, worldPosition);
    }

    isOnScreen(targetOrOptions, maybeOptions = {}) {
        const args = this._resolveOnScreenArguments(targetOrOptions, maybeOptions);
        const options = args.options || {};
        const target = this._resolveGameObject(args.targetReference);
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        const scene = this.engine && this.engine.scene ? this.engine.scene : null;
        const targetObject3D = this._getObject3D(target);
        if (!target || !camera || !scene || !targetObject3D) return false;

        const checkType = String(options.checkType || 'Point/Axis').trim().toLowerCase();
        const mode = String(options.mode || 'Visible Only').trim().toLowerCase();

        camera.updateMatrixWorld(true);
        targetObject3D.updateMatrixWorld(true);

        const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const frustum = new THREE.Frustum();
        frustum.setFromProjectionMatrix(projection);

        let visible = false;
        if (checkType === 'mesh') {
            const bounds = new THREE.Box3().setFromObject(targetObject3D);
            visible = bounds.isEmpty() ? frustum.intersectsObject(targetObject3D) : frustum.intersectsBox(bounds);
        } else {
            const pos = this.getScreenPosition(target);
            visible = !!(pos && pos.inFront && pos.ndcX >= -1 && pos.ndcX <= 1 && pos.ndcY >= -1 && pos.ndcY <= 1);
        }

        if (!visible || mode === 'x-ray') return visible;

        const screenPosition = this.getScreenPosition(target);
        if (!screenPosition.inFront) return false;

        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera({ x: screenPosition.ndcX, y: screenPosition.ndcY }, camera);

        const intersections = raycaster.intersectObjects(this._getVisiblePickableObjects(scene), true);
        for (let i = 0; i < intersections.length; i++) {
            const hit = intersections[i];
            const hitObject = this._resolveHitGameObjectFromObject3D(hit.object);
            if (!hitObject) continue;
            return hitObject === target;
        }

        return false;
    }
}

