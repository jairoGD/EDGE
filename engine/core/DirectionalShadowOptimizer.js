import * as THREE from 'three';

const MAX_CASCADES = 4;
const CASCADE_LAMBDA = 0.65;
const CAMERA_EPSILON = 0.0005;
const MIN_FOCUS_RADIUS = 6;
const MAX_LOOK_AHEAD = 14;

export class DirectionalShadowOptimizer {
    constructor(engine) {
        this.engine = engine;
        this._frustum = new THREE.Frustum();
        this._projScreenMatrix = new THREE.Matrix4();
        this._cameraWorldPos = new THREE.Vector3();
        this._lightWorldPos = new THREE.Vector3();
        this._targetWorldPos = new THREE.Vector3();
        this._worldScale = new THREE.Vector3();
        this._worldQuat = new THREE.Quaternion();
        this._tempVecA = new THREE.Vector3();
        this._tempVecB = new THREE.Vector3();
        this._tempVecC = new THREE.Vector3();
        this._tempUp = new THREE.Vector3(0, 1, 0);
        this._tempUpAlt = new THREE.Vector3(0, 0, 1);
        this._tempSphere = new THREE.Sphere();
        this._fitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
        this._frustumCorners = Array.from({ length: 8 }, () => new THREE.Vector3());
        this._cascadeRanges = Array.from({ length: MAX_CASCADES }, () => new THREE.Vector2());
        this._shadowCache = new Map();
    }

    update(camera) {
        if (!camera || !this.engine || !this.engine.scene) return;

        const primary = this._findPrimaryDirectionalLight();
        this._syncDirectionalLightModes(primary);
        this._syncCSMShaderDefines(false);

        if (!primary || primary.castShadow !== true || primary.enabled === false) {
            this.restore();
            return;
        }

        const shadowDistance = this._getShadowDistance(primary, camera);
        const focus = this._computeShadowFocus(camera, shadowDistance);

        this._updateFocusedDirectionalShadow(primary, camera, shadowDistance, focus);

        this._applyShadowDistanceCulling(camera, shadowDistance, primary.shadowCasterCulling !== false, focus);
        this._updateShadowCache(primary, camera, shadowDistance, focus);
    }

    restore() {
        if (!this.engine || !this.engine.scene) return;
        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            if (!node.userData || node.userData._shadowOptManaged !== true) return;
            if (node.userData._shadowBaseCastShadow !== undefined) node.castShadow = !!node.userData._shadowBaseCastShadow;
            if (node.userData._shadowBaseReceiveShadow !== undefined) node.receiveShadow = !!node.userData._shadowBaseReceiveShadow;
            node.userData._shadowOptManaged = false;
        });
    }

    syncNodeBaseState(node, force = false) {
        if (!node || (!node.isMesh && !node.isSkinnedMesh)) return;
        node.userData = node.userData || {};
        if (force || node.userData._shadowBaseCastShadow === undefined) {
            node.userData._shadowBaseCastShadow = !!node.castShadow;
        }
        if (force || node.userData._shadowBaseReceiveShadow === undefined) {
            node.userData._shadowBaseReceiveShadow = !!node.receiveShadow;
        }
    }

    _findPrimaryDirectionalLight() {
        if (this.engine && this.engine.isLit === false) return null;

        const sceneDirectional = this.engine && this.engine.sceneDirectionalLight;
        if (sceneDirectional && sceneDirectional.sunComponent && sceneDirectional.enabled !== false && sceneDirectional.castShadow === true) {
            return sceneDirectional;
        }

        const directionals = this.engine.gameObjects.filter((go) =>
            go && (go.type === 'DirectionalLight' || go.type === 'GlobalLight') && go.sunComponent
        );

        return directionals.find((go) => go.enabled !== false && go.castShadow === true) || null;
    }

    _syncDirectionalLightModes(primary) {
        const directionals = [];
        if (this.engine && this.engine.sceneDirectionalLight && this.engine.sceneDirectionalLight.sunComponent) {
            directionals.push(this.engine.sceneDirectionalLight);
        }
        directionals.push(...this.engine.gameObjects.filter((go) =>
            go && (go.type === 'DirectionalLight' || go.type === 'GlobalLight') && go.sunComponent
        ));

        directionals.forEach((go) => {
            this._disposeCSMLights(go);
            go.sunComponent.visible = go.enabled !== false;
            go.sunComponent.castShadow = !!go.castShadow;
            go.sunComponent.shadow.autoUpdate = true;
            go.sunComponent.userData = go.sunComponent.userData || {};
            delete go.sunComponent.userData._csmData;
        });
    }

    _syncCSMShaderDefines(active) {
        const seen = new Set();
        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((mat) => {
                if (!mat || seen.has(mat)) return;
                seen.add(mat);
                if (!(mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || mat.isMeshLambertMaterial || mat.isMeshToonMaterial || (mat.isShaderMaterial && mat.lights === true))) return;
                mat.defines = mat.defines || {};
                const hasDefine = Object.prototype.hasOwnProperty.call(mat.defines, 'USE_CSM');
                if (active && !hasDefine) {
                    mat.defines.USE_CSM = '';
                    mat.needsUpdate = true;
                } else if (!active && hasDefine) {
                    delete mat.defines.USE_CSM;
                    mat.needsUpdate = true;
                }
            });
        });
    }

    _ensureCSMLights(go) {
        const cascades = Math.min(MAX_CASCADES, Math.max(1, Math.floor(Number(go.shadowCascades) || 3)));
        go._csmLights = Array.isArray(go._csmLights) ? go._csmLights : [];

        while (go._csmLights.length < cascades) {
            const light = new THREE.DirectionalLight(0xffffff, 0);
            light.castShadow = true;
            light.visible = go.enabled !== false;
            light.userData = light.userData || {};
            light.userData._isInternalCSMLight = true;
            light.userData._shadowOptimizationIgnore = true;
            go.mesh.add(light);
            go.mesh.add(light.target);
            go._csmLights.push(light);
        }

        while (go._csmLights.length > cascades) {
            const light = go._csmLights.pop();
            if (!light) continue;
            if (light.shadow && light.shadow.map) {
                light.shadow.map.dispose();
                light.shadow.map = null;
            }
            if (light.target && light.target.parent) light.target.parent.remove(light.target);
            if (light.parent) light.parent.remove(light);
        }

        go._csmLights.forEach((light, index) => {
            light.color.copy(go.sunComponent.color);
            light.intensity = 0;
            light.visible = go.enabled !== false;
            light.castShadow = true;
            light.shadow.bias = go.shadowBias;
            light.shadow.normalBias = go.shadowNormalBias;
            light.shadow.radius = go.shadowRadius;
            const cascadeResolution = Math.max(256, Math.floor(Number(go.shadowResolution || 2048) / Math.pow(2, index)));
            if (light.shadow.mapSize.x !== cascadeResolution || light.shadow.mapSize.y !== cascadeResolution) {
                light.shadow.mapSize.set(cascadeResolution, cascadeResolution);
                if (light.shadow.map) {
                    light.shadow.map.dispose();
                    light.shadow.map = null;
                }
            }
            light.shadow.autoUpdate = false;
        });
    }

    _disposeCSMLights(go) {
        if (!go || !Array.isArray(go._csmLights) || go._csmLights.length === 0) return;
        go._csmLights.forEach((light) => {
            if (!light) return;
            if (light.shadow && light.shadow.map) {
                light.shadow.map.dispose();
                light.shadow.map = null;
            }
            if (light.target && light.target.parent) light.target.parent.remove(light.target);
            if (light.parent) light.parent.remove(light);
        });
        go._csmLights = [];
    }

    _getShadowDistance(go, camera) {
        const rawDistance = Number(go && go.shadowDistance);
        const fallback = Number(go && go.shadowFar);
        const distance = Number.isFinite(rawDistance) ? rawDistance : (Number.isFinite(fallback) ? fallback : 120);
        return Math.min(Math.max(1, distance), Math.max((camera.near || CAMERA_EPSILON) + 1, camera.far || distance));
    }

    _findFocusAnchor(camera, shadowDistance) {
        camera.updateMatrixWorld(true);
        this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
        camera.getWorldDirection(this._tempVecA);

        const lookAheadDistance = Math.min(MAX_LOOK_AHEAD, Math.max(4, shadowDistance * 0.2));
        const focusTarget = this._tempVecB.copy(this._cameraWorldPos).add(this._tempVecA.multiplyScalar(lookAheadDistance));

        let bestPriority = -1;
        let bestScore = Infinity;
        let found = false;

        for (let i = 0; i < this.engine.gameObjects.length; i++) {
            const go = this.engine.gameObjects[i];
            if (!go || !go.mesh || go.runtimeInvisible || go.invisible) continue;

            let priority = 0;
            if (Array.isArray(go.tags) && go.tags.some((tag) => String(tag).trim().toLowerCase() === 'player')) {
                priority = 3;
            } else if (go.physicsType === 'CHARACTER') {
                priority = 2;
            } else if (go.physicsType === 'DYNAMIC') {
                priority = 1;
            }

            if (priority === 0) continue;

            go.mesh.updateMatrixWorld(true);
            this._tempVecC.setFromMatrixPosition(go.mesh.matrixWorld);
            const distanceToCamera = this._cameraWorldPos.distanceTo(this._tempVecC);
            if (priority < 3 && distanceToCamera > shadowDistance * 2.0) continue;

            const score = distanceToCamera - priority * shadowDistance * 0.35;
            if (priority > bestPriority || (priority === bestPriority && score < bestScore)) {
                bestPriority = priority;
                bestScore = score;
                this._lightWorldPos.copy(this._tempVecC);
                found = true;
            }
        }

        if (found) {
            focusTarget.lerp(this._lightWorldPos, 0.65);
        }

        return focusTarget.clone();
    }

    _computeShadowFocus(camera, shadowDistance) {
        const center = this._findFocusAnchor(camera, shadowDistance);
        const receiverRadius = Math.min(shadowDistance, Math.max(MIN_FOCUS_RADIUS, shadowDistance * 0.55));
        const casterRadius = Math.min(shadowDistance, Math.max(receiverRadius + 6, receiverRadius * 1.35));
        const frustumFar = Math.min(shadowDistance, Math.max(receiverRadius * 0.9, shadowDistance * 0.65));
        return {
            center,
            receiverRadius,
            casterRadius,
            frustumFar
        };
    }

    _getDirectionalLightDirection(source) {
        if (source && source.mesh) {
            source.mesh.updateMatrixWorld(true);
            source.mesh.getWorldQuaternion(this._worldQuat);
            return this._tempVecA.set(0, -1, 0).applyQuaternion(this._worldQuat).normalize();
        }

        const light = source && source.sunComponent ? source.sunComponent : source;
        this._lightWorldPos.setFromMatrixPosition(light.matrixWorld);
        this._targetWorldPos.setFromMatrixPosition(light.target.matrixWorld);
        return this._tempVecA.copy(this._targetWorldPos).sub(this._lightWorldPos).normalize();
    }

    _computeCascadeSplits(near, far, cascades) {
        const splits = [];
        const safeNear = Math.max(0.01, near);
        const safeFar = Math.max(safeNear + 1, far);
        for (let i = 1; i <= cascades; i++) {
            const ratio = i / cascades;
            const log = safeNear * Math.pow(safeFar / safeNear, ratio);
            const uniform = safeNear + (safeFar - safeNear) * ratio;
            splits.push(THREE.MathUtils.lerp(uniform, log, CASCADE_LAMBDA));
        }
        return splits;
    }

    _populateFrustumCorners(camera, nearDistance, farDistance) {
        const perspective = camera.isPerspectiveCamera === true;
        const near = Math.max(0.01, nearDistance);
        const far = Math.max(near + 0.01, farDistance);
        const aspect = camera.aspect || 1;
        const corners = this._frustumCorners;

        if (perspective) {
            const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov || 60) * 0.5) / Math.max(0.0001, camera.zoom || 1);
            const nearHeight = tan * near;
            const nearWidth = nearHeight * aspect;
            const farHeight = tan * far;
            const farWidth = farHeight * aspect;
            const values = [
                [-nearWidth,  nearHeight, -near], [ nearWidth,  nearHeight, -near], [ nearWidth, -nearHeight, -near], [-nearWidth, -nearHeight, -near],
                [-farWidth,   farHeight,  -far ], [ farWidth,   farHeight,  -far ], [ farWidth,  -farHeight,  -far ], [-farWidth,  -farHeight,  -far ]
            ];
            for (let i = 0; i < 8; i++) {
                // These coordinates are already in camera space. unproject()
                // expects normalized device coordinates and collapses the fit.
                corners[i].set(values[i][0], values[i][1], values[i][2]).applyMatrix4(camera.matrixWorld);
            }
        } else {
            // Orthographic extents stay constant along the view direction.
            const centerX = (camera.left + camera.right) * 0.5;
            const centerY = (camera.top + camera.bottom) * 0.5;
            const zoom = Math.max(0.0001, camera.zoom || 1);
            const nearLeft = centerX + (camera.left - centerX) / zoom;
            const nearRight = centerX + (camera.right - centerX) / zoom;
            const nearTop = centerY + (camera.top - centerY) / zoom;
            const nearBottom = centerY + (camera.bottom - centerY) / zoom;
            const values = [
                [nearLeft,  nearTop,    -near], [nearRight, nearTop,    -near], [nearRight, nearBottom, -near], [nearLeft,  nearBottom, -near],
                [nearLeft,  nearTop,    -far ], [nearRight, nearTop,    -far ], [nearRight, nearBottom, -far ], [nearLeft,  nearBottom, -far ]
            ];
            for (let i = 0; i < 8; i++) {
                corners[i].set(values[i][0], values[i][1], values[i][2]).applyMatrix4(camera.matrixWorld);
            }
        }

        return corners;
    }

    _createEmptyBounds() {
        return {
            minX: Infinity,
            maxX: -Infinity,
            minY: Infinity,
            maxY: -Infinity,
            minZ: Infinity,
            maxZ: -Infinity,
            receiverCount: 0,
            casterCount: 0,
            pointCount: 0
        };
    }

    _expandBoundsWithPoint(bounds, point) {
        bounds.minX = Math.min(bounds.minX, point.x);
        bounds.maxX = Math.max(bounds.maxX, point.x);
        bounds.minY = Math.min(bounds.minY, point.y);
        bounds.maxY = Math.max(bounds.maxY, point.y);
        bounds.minZ = Math.min(bounds.minZ, point.z);
        bounds.maxZ = Math.max(bounds.maxZ, point.z);
        bounds.pointCount++;
    }

    _expandBoundsWithSphere(bounds, sphere, matrixWorldInverse, padding = 0) {
        const radius = Math.max(0, sphere.radius + padding);
        const center = this._tempVecA.copy(sphere.center).applyMatrix4(matrixWorldInverse);
        bounds.minX = Math.min(bounds.minX, center.x - radius);
        bounds.maxX = Math.max(bounds.maxX, center.x + radius);
        bounds.minY = Math.min(bounds.minY, center.y - radius);
        bounds.maxY = Math.max(bounds.maxY, center.y + radius);
        bounds.minZ = Math.min(bounds.minZ, center.z - radius);
        bounds.maxZ = Math.max(bounds.maxZ, center.z + radius);
    }

    _computeFocusedShadowBounds(go, camera, shadowDistance, focus) {
        camera.updateMatrixWorld(true);
        this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
        this._projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projScreenMatrix, camera.coordinateSystem, camera.reversedDepth);

        const lightDirection = this._getDirectionalLightDirection(go).clone();
        const fitDistance = Math.max(focus.casterRadius * 2.2, shadowDistance * 0.75) + 10.0;
        const lightPosWorld = this._tempVecB.copy(focus.center).sub(lightDirection.clone().multiplyScalar(fitDistance)).clone();
        const up = Math.abs(lightDirection.y) > 0.98 ? this._tempUpAlt : this._tempUp;

        this._fitCamera.position.copy(lightPosWorld);
        this._fitCamera.up.copy(up);
        this._fitCamera.lookAt(focus.center);
        this._fitCamera.updateMatrixWorld(true);

        const bounds = this._createEmptyBounds();
        const corners = this._populateFrustumCorners(camera, Math.max(CAMERA_EPSILON * 100, camera.near || CAMERA_EPSILON), focus.frustumFar);

        for (let i = 0; i < corners.length; i++) {
            const point = this._tempVecC.copy(corners[i]).applyMatrix4(this._fitCamera.matrixWorldInverse);
            this._expandBoundsWithPoint(bounds, point);
        }

        const focusPoint = this._tempVecC.copy(focus.center).applyMatrix4(this._fitCamera.matrixWorldInverse);
        this._expandBoundsWithPoint(bounds, focusPoint);

        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            if (node.userData && (node.userData.isHelper || node.userData._shadowOptimizationIgnore === true)) return;

            this.syncNodeBaseState(node, false);
            const baseCast = !!node.userData._shadowBaseCastShadow;
            const baseReceive = !!node.userData._shadowBaseReceiveShadow;
            if (!baseCast && !baseReceive) return;

            const sphere = this._getWorldSphere(node);
            if (!sphere) return;

            const distanceToFocus = Math.max(0, focus.center.distanceTo(sphere.center) - sphere.radius);
            const distanceToCamera = Math.max(0, this._cameraWorldPos.distanceTo(sphere.center) - sphere.radius);
            this._tempSphere.copy(sphere);
            const visibleToCamera = this._frustum.intersectsSphere(this._tempSphere);

            const receiverRelevant = baseReceive && distanceToFocus <= focus.receiverRadius && (visibleToCamera || distanceToCamera <= focus.receiverRadius * 0.85);
            const casterRelevant = baseCast && distanceToFocus <= focus.casterRadius && (receiverRelevant || visibleToCamera || distanceToCamera <= shadowDistance * 0.45);

            if (!receiverRelevant && !casterRelevant) return;

            // Large receivers such as terrain must not enlarge the shadow map
            // to their entire world bounds. The view-frustum corners already
            // cover their visible area; cap extra caster coverage to the focus.
            this._tempSphere.copy(sphere);
            if (this._tempSphere.radius > focus.casterRadius) {
                this._tempSphere.center.copy(focus.center);
                this._tempSphere.radius = focus.casterRadius;
            }
            this._expandBoundsWithSphere(bounds, this._tempSphere, this._fitCamera.matrixWorldInverse, receiverRelevant ? 1.5 : 0.75);
            if (receiverRelevant) bounds.receiverCount++;
            if (casterRelevant) bounds.casterCount++;
        });

        if (!Number.isFinite(bounds.minX) || !Number.isFinite(bounds.maxX) || !Number.isFinite(bounds.minY) || !Number.isFinite(bounds.maxY) || !Number.isFinite(bounds.minZ) || !Number.isFinite(bounds.maxZ)) {
            return null;
        }

        const xyPadding = Math.max(2.0, focus.receiverRadius * 0.08);
        let left = bounds.minX - xyPadding;
        let right = bounds.maxX + xyPadding;
        let bottom = bounds.minY - xyPadding;
        let top = bounds.maxY + xyPadding;

        const width = Math.max(1.0, right - left);
        const height = Math.max(1.0, top - bottom);
        const shadowResolution = Math.max(1, go.sunComponent.shadow.mapSize.x || Number(go.shadowResolution) || 2048);
        const texelX = width / shadowResolution;
        const texelY = height / shadowResolution;
        const centerX = Math.round(((left + right) * 0.5) / Math.max(texelX, CAMERA_EPSILON)) * texelX;
        const centerY = Math.round(((bottom + top) * 0.5) / Math.max(texelY, CAMERA_EPSILON)) * texelY;
        left = centerX - width * 0.5;
        right = centerX + width * 0.5;
        bottom = centerY - height * 0.5;
        top = centerY + height * 0.5;

        const frontPadding = Math.max(8.0, focus.receiverRadius * 0.35);
        const backPadding = Math.max(12.0, focus.casterRadius * 0.75);
        const nearPlane = Math.max(0.1, -bounds.maxZ - frontPadding);
        const farPlane = Math.max(nearPlane + 1.0, -bounds.minZ + backPadding);

        const signature = [
            focus.center.x.toFixed(2), focus.center.y.toFixed(2), focus.center.z.toFixed(2),
            focus.receiverRadius.toFixed(2), focus.casterRadius.toFixed(2),
            left.toFixed(2), right.toFixed(2), bottom.toFixed(2), top.toFixed(2),
            nearPlane.toFixed(2), farPlane.toFixed(2),
            bounds.receiverCount, bounds.casterCount
        ].join('|');

        return {
            lightPosWorld,
            targetWorld: focus.center.clone(),
            left,
            right,
            bottom,
            top,
            nearPlane,
            farPlane,
            signature
        };
    }

    _applyFocusedShadowCamera(go, light, fit) {
        const localLightPosition = this._tempVecA.copy(fit.lightPosWorld);
        go.mesh.worldToLocal(localLightPosition);
        const localTargetPosition = this._tempVecB.copy(fit.targetWorld);
        go.mesh.worldToLocal(localTargetPosition);

        light.position.copy(localLightPosition);
        light.target.position.copy(localTargetPosition);
        light.target.updateMatrixWorld(true);
        light.updateMatrixWorld(true);

        light.shadow.camera.left = fit.left;
        light.shadow.camera.right = fit.right;
        light.shadow.camera.bottom = fit.bottom;
        light.shadow.camera.top = fit.top;
        light.shadow.camera.near = fit.nearPlane;
        light.shadow.camera.far = fit.farPlane;
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.needsUpdate = true;

        light.userData = light.userData || {};
        light.userData._shadowFocusState = {
            signature: fit.signature,
            left: fit.left,
            right: fit.right,
            bottom: fit.bottom,
            top: fit.top,
            near: fit.nearPlane,
            far: fit.farPlane
        };
    }

    _updateFocusedDirectionalShadow(go, camera, shadowDistance, focus) {
        const fit = this._computeFocusedShadowBounds(go, camera, shadowDistance, focus);
        if (fit) {
            this._applyFocusedShadowCamera(go, go.sunComponent, fit);
            return;
        }

        const fallbackFocus = {
            center: focus.center.clone(),
            receiverRadius: shadowDistance,
            casterRadius: shadowDistance,
            frustumFar: shadowDistance
        };
        const fallbackFit = this._computeFocusedShadowBounds(go, camera, shadowDistance, fallbackFocus);
        if (fallbackFit) {
            this._applyFocusedShadowCamera(go, go.sunComponent, fallbackFit);
            return;
        }

        go.sunComponent.userData = go.sunComponent.userData || {};
        delete go.sunComponent.userData._shadowFocusState;
    }

    _updateCSM(go, camera, shadowDistance) {
        if (!go._csmLights || go._csmLights.length === 0) return;

        const cascades = go._csmLights.length;
        const splits = this._computeCascadeSplits(Math.max(0.05, camera.near || 0.05), shadowDistance, cascades);
        const lightDirection = this._getDirectionalLightDirection(go).clone();
        const localLightPosition = new THREE.Vector3();
        const localTargetPosition = new THREE.Vector3();
        let previousSplit = Math.max(0.05, camera.near || 0.05);

        for (let cascadeIndex = 0; cascadeIndex < cascades; cascadeIndex++) {
            const cascadeLight = go._csmLights[cascadeIndex];
            const splitFar = splits[cascadeIndex];
            const corners = this._populateFrustumCorners(camera, previousSplit, splitFar);
            const centroid = this._tempVecB.set(0, 0, 0);
            for (let i = 0; i < corners.length; i++) centroid.add(corners[i]);
            centroid.multiplyScalar(1 / corners.length);

            let radius = 0;
            for (let i = 0; i < corners.length; i++) {
                radius = Math.max(radius, centroid.distanceTo(corners[i]));
            }
            radius = Math.max(4, radius);

            const fitDistance = radius * 2.0 + 8.0;
            const lightPosWorld = this._tempVecC.copy(centroid).sub(lightDirection.clone().multiplyScalar(fitDistance));
            const up = Math.abs(lightDirection.y) > 0.98 ? this._tempUpAlt : this._tempUp;
            this._fitCamera.position.copy(lightPosWorld);
            this._fitCamera.up.copy(up);
            this._fitCamera.lookAt(centroid);
            this._fitCamera.updateMatrixWorld(true);

            let minX = Infinity, maxX = -Infinity;
            let minY = Infinity, maxY = -Infinity;
            let minZ = Infinity, maxZ = -Infinity;
            for (let i = 0; i < corners.length; i++) {
                const point = corners[i].clone().applyMatrix4(this._fitCamera.matrixWorldInverse);
                minX = Math.min(minX, point.x);
                maxX = Math.max(maxX, point.x);
                minY = Math.min(minY, point.y);
                maxY = Math.max(maxY, point.y);
                minZ = Math.min(minZ, point.z);
                maxZ = Math.max(maxZ, point.z);
            }

            const padding = radius * 0.08 + 2.0;
            let left = minX - padding;
            let right = maxX + padding;
            let bottom = minY - padding;
            let top = maxY + padding;
            const width = right - left;
            const height = top - bottom;
            const texelX = width / Math.max(1, cascadeLight.shadow.mapSize.x);
            const texelY = height / Math.max(1, cascadeLight.shadow.mapSize.y);
            const centerX = Math.round(((left + right) * 0.5) / Math.max(texelX, 0.0001)) * texelX;
            const centerY = Math.round(((bottom + top) * 0.5) / Math.max(texelY, 0.0001)) * texelY;
            left = centerX - width * 0.5;
            right = centerX + width * 0.5;
            bottom = centerY - height * 0.5;
            top = centerY + height * 0.5;

            const nearPlane = Math.max(0.1, -maxZ - radius * 2.0 - 16.0);
            const farPlane = Math.max(nearPlane + 1.0, -minZ + radius * 2.0 + 16.0);

            localLightPosition.copy(lightPosWorld);
            go.mesh.worldToLocal(localLightPosition);
            localTargetPosition.copy(centroid);
            go.mesh.worldToLocal(localTargetPosition);

            cascadeLight.position.copy(localLightPosition);
            cascadeLight.target.position.copy(localTargetPosition);
            cascadeLight.target.updateMatrixWorld(true);
            cascadeLight.updateMatrixWorld(true);
            cascadeLight.shadow.camera.left = left;
            cascadeLight.shadow.camera.right = right;
            cascadeLight.shadow.camera.bottom = bottom;
            cascadeLight.shadow.camera.top = top;
            cascadeLight.shadow.camera.near = nearPlane;
            cascadeLight.shadow.camera.far = farPlane;
            cascadeLight.shadow.camera.updateProjectionMatrix();
            cascadeLight.shadow.needsUpdate = true;

            this._cascadeRanges[cascadeIndex].set(previousSplit, splitFar);
            previousSplit = splitFar;
        }

        for (let i = cascades; i < MAX_CASCADES; i++) {
            this._cascadeRanges[i].set(0, 0);
        }

        go.sunComponent.userData = go.sunComponent.userData || {};
        go.sunComponent.userData._csmData = {
            enabled: true,
            cascadeCount: cascades,
            shadowDistance,
            cascadeRanges: this._cascadeRanges.map((range) => range.clone()),
            cascadeLights: go._csmLights
        };
    }

    _applyShadowDistanceCulling(camera, shadowDistance, useFrustumCull, focus = null) {
        camera.updateMatrixWorld(true);
        this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
        this._projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this._frustum.setFromProjectionMatrix(this._projScreenMatrix, camera.coordinateSystem, camera.reversedDepth);

        const focusCenter = focus && focus.center ? focus.center : this._cameraWorldPos;
        const receiveLimit = focus && focus.receiverRadius
            ? Math.min(shadowDistance, Math.max(focus.receiverRadius, shadowDistance * 0.65))
            : shadowDistance;
        const castLimit = focus && focus.casterRadius
            ? Math.min(shadowDistance, Math.max(focus.casterRadius, receiveLimit + 6))
            : shadowDistance;

        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            if (node.userData && (node.userData.isHelper || node.userData._shadowOptimizationIgnore === true)) return;
            this.syncNodeBaseState(node, false);

            const baseCast = !!node.userData._shadowBaseCastShadow;
            const baseReceive = !!node.userData._shadowBaseReceiveShadow;
            if (!baseCast && !baseReceive) return;

            const sphere = this._getWorldSphere(node);
            if (!sphere) {
                node.castShadow = baseCast;
                node.receiveShadow = baseReceive;
                return;
            }

            const distanceToFocus = Math.max(0, focusCenter.distanceTo(sphere.center) - sphere.radius);
            const distanceToCamera = Math.max(0, this._cameraWorldPos.distanceTo(sphere.center) - sphere.radius);
            const withinReceive = distanceToFocus <= receiveLimit;
            let allowCast = distanceToFocus <= castLimit;

            if (allowCast && useFrustumCull && distanceToFocus > receiveLimit * 0.85) {
                this._tempSphere.copy(sphere);
                const visibleToCamera = this._frustum.intersectsSphere(this._tempSphere);
                allowCast = visibleToCamera || distanceToCamera <= receiveLimit * 0.7;
            }

            node.castShadow = baseCast && allowCast;
            node.receiveShadow = baseReceive && (withinReceive || distanceToCamera <= Math.min(shadowDistance * 0.35, 12));
            node.userData._shadowOptManaged = true;
        });
    }

    _getWorldSphere(node) {
        if (!node.geometry) return null;
        if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
        if (!node.geometry.boundingSphere) return null;
        this._tempSphere.copy(node.geometry.boundingSphere);
        this._tempSphere.center.applyMatrix4(node.matrixWorld);
        node.matrixWorld.decompose(this._tempVecA, this._worldQuat, this._worldScale);
        this._tempSphere.radius *= Math.max(this._worldScale.x, this._worldScale.y, this._worldScale.z, 1);
        return this._tempSphere;
    }

    _hasDynamicShadowCasters(camera, shadowDistance, focus = null) {
        const referencePos = focus && focus.center ? focus.center : this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
        const dynamicDistance = focus && focus.casterRadius ? focus.casterRadius + 8 : shadowDistance + 8;

        for (let i = 0; i < this.engine.gameObjects.length; i++) {
            const go = this.engine.gameObjects[i];
            if (!go || !go.mesh || go.runtimeInvisible || go.invisible) continue;
            const dynamicPhysics = go.physicsType && !['NONE', 'STATIC', 'TRIGGER'].includes(go.physicsType);
            const dynamicAnimation = !!go.mixer;
            const dynamicScripts = Array.isArray(go.scripts) && go.scripts.some((script) => script && script.enabled);
            if (!dynamicPhysics && !dynamicAnimation && !dynamicScripts) continue;
            go.mesh.updateMatrixWorld(true);
            this._tempVecA.setFromMatrixPosition(go.mesh.matrixWorld);
            if (referencePos.distanceTo(this._tempVecA) <= dynamicDistance) return true;
        }
        return false;
    }

    _updateShadowCache(go, camera, shadowDistance, focus = null) {
        const cacheEnabled = go.shadowStaticCache !== false;
        const dynamicCasters = this._hasDynamicShadowCasters(camera, shadowDistance, focus);
        const activeLights = [go.sunComponent];

        let runtimeSignature = null;
        if (go.sunComponent && go.sunComponent.userData && go.sunComponent.userData._shadowFocusState) {
            runtimeSignature = go.sunComponent.userData._shadowFocusState.signature;
        }
        if (!runtimeSignature) {
            runtimeSignature = [
                camera.position.x.toFixed(3), camera.position.y.toFixed(3), camera.position.z.toFixed(3),
                camera.quaternion.x.toFixed(4), camera.quaternion.y.toFixed(4), camera.quaternion.z.toFixed(4), camera.quaternion.w.toFixed(4)
            ].join('|');
        }

        const signature = [
            go.uuid,
            shadowDistance.toFixed(3),
            Number(go.shadowBias || 0).toFixed(6),
            Number(go.shadowNormalBias || 0).toFixed(4),
            Number(go.shadowRadius || 0).toFixed(3),
            Math.max(1, Math.floor(Number(go.shadowResolution) || 2048)),
            runtimeSignature
        ].join('|');
        const lastSignature = this._shadowCache.get(go.uuid) || null;
        const needsUpdate = !cacheEnabled || dynamicCasters || !lastSignature || lastSignature !== signature;

        activeLights.forEach((light) => {
            if (!light || !light.shadow) return;
            light.shadow.autoUpdate = false;
            light.shadow.needsUpdate = needsUpdate;
        });

        if (needsUpdate) {
            this.engine.renderer.shadowMap.needsUpdate = true;
        }

        if (cacheEnabled && !dynamicCasters) {
            this._shadowCache.set(go.uuid, signature);
        } else {
            this._shadowCache.delete(go.uuid);
        }
    }
}
