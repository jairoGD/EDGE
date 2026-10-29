import * as THREE from '../Core.js';
import { collectDirectionalShadowCasters, updateDirectionalCascadeCache } from './DirectionalShadowCasterState.js';
import { getDirectionalCascadeResolution } from './DirectionalShadowResolution.js';

const MAX_CASCADES = 4;
const clamp = (value, fallback, min, max) => THREE.MathUtils.clamp(Number.isFinite(Number(value)) ? Number(value) : fallback, min, max);

export class DirectionalShadowCascades {
    constructor(optimizer) {
        this.optimizer = optimizer;
        this._basis = new THREE.Matrix4();
        this._rotation = new THREE.Quaternion();
        this._inverseRotation = new THREE.Quaternion();
        this._center = new THREE.Vector3();
        this._lightPosition = new THREE.Vector3();
        this._local = new THREE.Vector3();
        this._up = new THREE.Vector3();
        this._origin = new THREE.Vector3();
        this._active = null;
    }

    sync(primary) {
        if (this._active && this._active !== primary) this.dispose(this._active);
        this._active = primary;
        if (!primary) return;
        const count = Math.floor(clamp(primary.shadowCascades, 3, 1, MAX_CASCADES));
        const lights = primary._csmLights ||= [];
        while (lights.length > count) this._removeLight(lights.pop());
        while (lights.length < count) {
            const light = new THREE.DirectionalLight(0xffffff, 0);
            light.castShadow = true;
            light.userData._isInternalCSMLight = true;
            light.userData._shadowOptimizationIgnore = true;
            primary.mesh.add(light, light.target);
            lights.push(light);
        }
        const maxSize = this.optimizer.engine.renderer?.capabilities?.maxTextureSize || 16384;
        const scale = clamp(primary.shadowCascadeResolutionScale, 0.5, 0.25, 1);
        lights.forEach((light, i) => {
            light.visible = primary.enabled !== false;
            light.layers.mask = primary.sunComponent.layers.mask;
            light.userData._shadowCasterCulling = primary.shadowCasterCulling !== false;
            const resolution = getDirectionalCascadeResolution(primary.shadowResolution, scale, i, maxSize);
            if (light.shadow.mapSize.x !== resolution) {
                light.shadow.dispose();
                light.shadow.map = null;
                light.shadow.mapPass = null;
                light.shadow.mapSize.set(resolution, resolution);
                light.shadow.needsUpdate = true;
            }
            light.shadow.autoUpdate = false;
        });
    }

    _removeLight(light) {
        light.shadow.dispose();
        light.removeFromParent();
        light.target.removeFromParent();
    }

    dispose(go) {
        for (const light of go._csmLights || []) this._removeLight(light);
        go._csmLights = [];
        delete go.sunComponent.userData._csmData;
        if (this._active === go) this._active = null;
    }

    update(go, camera, distance) {
        camera.updateMatrixWorld(true);
        const lights = go._csmLights;
        const near = Math.max(0.01, camera.near || 0.05);
        const far = Math.max(near + 0.01, distance);
        const lambda = camera.isOrthographicCamera ? 0 : clamp(go.shadowCascadeLambda, 0.65, 0, 1);
        const blend = clamp(go.shadowCascadeBlend, 0.1, 0, 0.3);
        const margin = clamp(go.shadowCasterMargin, 50, 0, 10000);
        const splits = [near];
        for (let i = 1; i <= lights.length; i++) {
            const t = i / lights.length;
            splits.push(THREE.MathUtils.lerp(near + (far - near) * t, near * Math.pow(far / near, t), lambda));
        }
        const direction = this.optimizer._getDirectionalLightDirection(go).clone();
        this._up.set(0, Math.abs(direction.y) > 0.98 ? 0 : 1, Math.abs(direction.y) > 0.98 ? 1 : 0);
        this._basis.lookAt(this._origin, direction, this._up);
        this._rotation.setFromRotationMatrix(this._basis);
        this._inverseRotation.copy(this._rotation).invert();
        const casters = collectDirectionalShadowCasters(this.optimizer.engine.scene, camera, this.optimizer);
        const ranges = [];
        let firstTexel = 1;
        let firstDepth = 1;

        lights.forEach((light, i) => {
            // The next map covers the outgoing map's blend band as well.
            const sliceNear = i ? splits[i] - (splits[i] - splits[i - 1]) * blend : near;
            const corners = this.optimizer._populateFrustumCorners(camera, sliceNear, splits[i + 1]);
            this._center.set(0, 0, 0);
            for (const corner of corners) this._center.add(corner);
            this._center.multiplyScalar(1 / 8);
            let radius = 0;
            for (const corner of corners) radius = Math.max(radius, corner.distanceTo(this._center));
            // A sphere keeps the projection size constant when the view rotates.
            radius = Math.ceil(Math.max(0.5, radius) * 16) / 16;
            const filterRadius = Math.max(0, Number(go.shadowRadius) || 0) * clamp(go.shadowFarSoftness, 1.5, 1, 4);
            const resolution = light.shadow.mapSize.x;
            // Reserve a border for PCF samples and snapping, without stretching the visible slice.
            radius /= 1 - Math.min(0.25, (filterRadius + 2) * 2 / resolution);
            const texel = radius * 2 / resolution;
            if (go.shadowStabilize !== false) {
                this._center.applyQuaternion(this._inverseRotation);
                this._center.set(Math.round(this._center.x / texel) * texel,
                    Math.round(this._center.y / texel) * texel, Math.round(this._center.z / texel) * texel);
                this._center.applyQuaternion(this._rotation);
            }
            this._lightPosition.copy(this._center).addScaledVector(direction, -(radius + margin + 1));
            light.position.copy(go.mesh.worldToLocal(this._local.copy(this._lightPosition)));
            light.target.position.copy(go.mesh.worldToLocal(this._local.copy(this._center)));
            light.updateMatrixWorld(true);
            light.target.updateMatrixWorld(true);
            const shadowCamera = light.shadow.camera;
            shadowCamera.up.copy(this._up);
            shadowCamera.left = shadowCamera.bottom = -radius;
            shadowCamera.right = shadowCamera.top = radius;
            shadowCamera.near = 0.1;
            shadowCamera.far = radius * 2 + margin + 2;
            shadowCamera.updateProjectionMatrix();
            light.shadow.updateMatrices(light);
            if (!i) { firstTexel = texel; firstDepth = shadowCamera.far - shadowCamera.near; }
            const biasScale = texel / firstTexel;
            const bias = Number(go.shadowBias) || 0;
            const baseWorldBias = Math.abs(bias) * firstDepth;
            const worldBias = Math.min(baseWorldBias * biasScale, Math.max(baseWorldBias, texel * 0.5));
            light.shadow.bias = Math.sign(bias) * worldBias / (shadowCamera.far - shadowCamera.near);
            const normalBias = Math.max(0, Number(go.shadowNormalBias) || 0);
            light.shadow.normalBias = Math.min(normalBias * biasScale, Math.max(normalBias, texel));
            // Convert softness to texels, retaining enough coverage to hide coarse distant edges.
            const softness = THREE.MathUtils.lerp(1, clamp(go.shadowFarSoftness, 1.5, 1, 4), i / Math.max(1, lights.length - 1));
            const baseRadius = Math.max(0, Number(go.shadowRadius) || 0);
            light.shadow.radius = baseRadius > 0 ? Math.max(baseRadius / biasScale, i ? 1 : baseRadius) * softness : 0;
            updateDirectionalCascadeCache(light, casters, go.shadowStaticCache !== false,
                this.optimizer.engine.renderer, go.shadowMapType);
            ranges.push(new THREE.Vector2(splits[i], splits[i + 1]));
        });
        go.sunComponent.userData._csmData = {
            enabled: true, cascadeCount: lights.length, shadowDistance: far,
            cascadeBlend: blend, fade: clamp(go.shadowFade, 0.1, 0, 0.5),
            filterSamples: [3, 5, 9].includes(go.shadowFilterSamples) ? go.shadowFilterSamples : 5,
            cascadeRanges: ranges, cascadeLights: lights
        };
    }
}
