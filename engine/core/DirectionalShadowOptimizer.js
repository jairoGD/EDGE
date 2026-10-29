import * as THREE from 'three';
import { DirectionalShadowCascades } from './DirectionalShadowCascades.js';
import { collectDirectionalShadowCasters, updateDirectionalCascadeCache } from './DirectionalShadowCasterState.js';

const CAMERA_EPSILON = 0.0005;
const MIN_FOCUS_RADIUS = 6;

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
        this.cascades = new DirectionalShadowCascades(this);
        this._distanceCullingActive = false;
    }

    update(camera) {
        if (!camera || !this.engine || !this.engine.scene) return;

        // Culling and shadow fitting need the transforms produced by this frame's
        // scripts, animation, and physics, before the renderer updates the scene.
        this.engine.scene.updateMatrixWorld(true);

        const primary = this._findPrimaryDirectionalLight();
        this._syncShadowMapType(primary);
        this._syncDirectionalLightModes(primary);
        const useCSM = !!(primary && primary.useCSM);
        this._syncCSMShaderDefines(useCSM, primary?.shadowCascades);

        if (!primary || primary.castShadow !== true || primary.enabled === false) {
            this.restore();
            return;
        }

        const shadowDistance = this._getShadowDistance(primary, camera);
        const focus = this._computeShadowFocus(camera, shadowDistance);

        if (useCSM) {
            this.restore();
            this.cascades.update(primary, camera, shadowDistance);
        } else {
            this._updateFocusedDirectionalShadow(primary, camera, shadowDistance, focus);
            this._applyShadowDistanceCulling(camera, shadowDistance, primary.shadowCasterCulling !== false);
            this._updateShadowCache(primary, camera, shadowDistance, focus);
        }
    }

    restore() {
        if (!this._distanceCullingActive || !this.engine || !this.engine.scene) return;
        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            if (!node.userData || node.userData._shadowOptManaged !== true) return;
            if (node.userData._shadowBaseCastShadow !== undefined) node.castShadow = !!node.userData._shadowBaseCastShadow;
            if (node.userData._shadowBaseReceiveShadow !== undefined) node.receiveShadow = !!node.userData._shadowBaseReceiveShadow;
            node.userData._shadowOptManaged = false;
        });
        this._distanceCullingActive = false;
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

    _syncShadowMapType(primary) {
        const shadowMap = this.engine?.renderer?.shadowMap;
        if (!shadowMap) return;
        const desiredType = primary?.shadowMapType === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
        if (shadowMap.type !== desiredType) shadowMap.type = desiredType;
    }

    _syncDirectionalLightModes(primary) {
        const directionals = [];
        if (this.engine && this.engine.sceneDirectionalLight && this.engine.sceneDirectionalLight.sunComponent) {
            directionals.push(this.engine.sceneDirectionalLight);
        }
        directionals.push(...this.engine.gameObjects.filter((go) =>
            go && (go.type === 'DirectionalLight' || go.type === 'GlobalLight') && go.sunComponent
        ));

        const active = primary?.useCSM ? primary : null;
        this.cascades.sync(active);
        directionals.forEach((go) => {
            go.sunComponent.visible = go.enabled !== false;
            go.sunComponent.castShadow = !!go.castShadow && go !== active;
            go.sunComponent.shadow.autoUpdate = true;
            go.sunComponent.userData = go.sunComponent.userData || {};
            if (go !== active) delete go.sunComponent.userData._csmData;
            else {
                // Keep the illuminating sun's direction independent of the shadow cameras.
                go.sunComponent.position.set(0, 0, 0);
                go.sunComponent.target.position.set(0, -1, 0);
                go.sunComponent.updateMatrixWorld(true);
                go.sunComponent.target.updateMatrixWorld(true);
                if (go.sunComponent.shadow.map) {
                    go.sunComponent.shadow.dispose();
                    go.sunComponent.shadow.map = null;
                    go.sunComponent.shadow.mapPass = null;
                }
            }
        });
    }

    _syncCSMShaderDefines(active, cascades = 3) {
        const seen = new Set();
        this.engine.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((mat) => {
                if (!mat || seen.has(mat)) return;
                seen.add(mat);
                if (!(mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || mat.isMeshLambertMaterial || mat.isMeshToonMaterial || mat.isShadowMaterial || (mat.isShaderMaterial && mat.lights === true))) return;
                mat.defines = mat.defines || {};
                const hasDefine = Object.prototype.hasOwnProperty.call(mat.defines, 'USE_CSM');
                const count = Math.min(4, Math.max(1, Math.floor(Number(cascades) || 3)));
                if (active && (!hasDefine || mat.defines.CSM_CASCADES !== count)) {
                    mat.defines.USE_CSM = '';
                    mat.defines.CSM_CASCADES = count;
                    mat.needsUpdate = true;
                } else if (!active && hasDefine) {
                    delete mat.defines.USE_CSM;
                    delete mat.defines.CSM_CASCADES;
                    mat.needsUpdate = true;
                }
            });
        });
    }

    _getShadowDistance(go, camera) {
        const rawDistance = Number(go && go.shadowDistance);
        const fallback = Number(go && go.shadowFar);
        const distance = Number.isFinite(rawDistance) ? rawDistance : (Number.isFinite(fallback) ? fallback : 120);
        return Math.min(Math.max(1, distance), Math.max((camera.near || CAMERA_EPSILON) + 1, camera.far || distance));
    }

    _getCameraFocusAnchor(camera, shadowDistance) {
        camera.updateMatrixWorld(true);
        this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
        camera.getWorldDirection(this._tempVecA);
        return this._tempVecB.copy(this._cameraWorldPos)
            .addScaledVector(this._tempVecA, shadowDistance * 0.5)
            .clone();
    }

    _computeShadowFocus(camera, shadowDistance) {
        const center = this._getCameraFocusAnchor(camera, shadowDistance);
        const receiverRadius = Math.min(shadowDistance, Math.max(MIN_FOCUS_RADIUS, shadowDistance * 0.55));
        const casterRadius = Math.min(shadowDistance, Math.max(receiverRadius + 6, receiverRadius * 1.35));
        const frustumFar = shadowDistance;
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

        light.shadow.camera.up.copy(this._fitCamera.up);
        light.shadow.camera.left = fit.left;
        light.shadow.camera.right = fit.right;
        light.shadow.camera.bottom = fit.bottom;
        light.shadow.camera.top = fit.top;
        light.shadow.camera.near = fit.nearPlane;
        light.shadow.camera.far = fit.farPlane;
        light.shadow.camera.updateProjectionMatrix();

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

    _applyShadowDistanceCulling(camera, shadowDistance, useCasterCulling) {
        this._distanceCullingActive = true;
        camera.updateMatrixWorld(true);
        this._cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);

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

            const distanceToCamera = Math.max(0, this._cameraWorldPos.distanceTo(sphere.center) - sphere.radius);
            // A receiver may be visible anywhere inside the active camera's
            // shadow range. Restrict only distant casters; the shadow camera
            // already limits which receivers can sample the shadow map.
            node.castShadow = baseCast && (!useCasterCulling || distanceToCamera <= shadowDistance * 1.5);
            node.receiveShadow = baseReceive;
            node.userData._shadowOptManaged = true;
        });
    }

    _getWorldSphere(node) {
        if (!node.geometry) return null;
        const source = node.isInstancedMesh || node.isSkinnedMesh ? node : node.geometry;
        if (!source.boundingSphere) source.computeBoundingSphere();
        if (!source.boundingSphere) return null;
        this._tempSphere.copy(source.boundingSphere).applyMatrix4(node.matrixWorld);
        return this._tempSphere;
    }

    _updateShadowCache(go, camera) {
        const light = go.sunComponent;
        light.userData._shadowCasterCulling = go.shadowCasterCulling !== false;
        light.shadow.updateMatrices(light);
        const casters = collectDirectionalShadowCasters(this.engine.scene, camera, this);
        updateDirectionalCascadeCache(light, casters, go.shadowStaticCache !== false, this.engine.renderer, go.shadowMapType);
    }
}
