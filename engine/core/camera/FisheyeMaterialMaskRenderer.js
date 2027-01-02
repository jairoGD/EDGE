import * as THREE from 'three';

function normalizeResolution(value) {
    const parsed = Number(value);
    const clamped = THREE.MathUtils.clamp(Number.isFinite(parsed) ? parsed : 256, 64, 1024);
    return 2 ** Math.round(Math.log2(clamped));
}

function forceMaskOutput(shader, maskValue) {
    const encodedValue = Number(maskValue).toFixed(1);
    const output = `gl_FragColor = vec4(vec3(${encodedValue}), 1.0);`;
    if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            `#include <dithering_fragment>\n${output}`
        );
        return;
    }
    shader.fragmentShader = shader.fragmentShader.replace(/\}\s*$/, `${output}\n}`);
}

/**
 * Produces a screen-space material visibility mask matching a fisheye camera.
 * One lightweight cubemap replaces the two perspective depth captures normally
 * used by material-filtered post effects.
 */
export class FisheyeMaterialMaskRenderer {
    constructor() {
        this._captureResolution = 0;
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._screenTarget = null;
        this._screenTargets = new Map();
        this._materialCache = new WeakMap();
        this._materialEntries = new Set();
        this._captureSerial = 0;
        this._worldPosition = new THREE.Vector3();
        this._worldQuaternion = new THREE.Quaternion();

        this._projectionScene = new THREE.Scene();
        this._projectionCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._projectionMaterial = new THREE.ShaderMaterial({
            name: 'FisheyeMaterialMaskProjection',
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
            uniforms: {
                tCubeMask: { value: null },
                uAspect: { value: 1 },
                uFrameScale: { value: new THREE.Vector2(1, 1) },
                uFrameOffset: { value: new THREE.Vector2() },
                uFieldOfView: { value: Math.PI },
                uZoom: { value: 1 },
                uEdgeFeather: { value: 0.015 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4(position.xy, 0.0, 1.0);
                }
            `,
            fragmentShader: `
                uniform samplerCube tCubeMask;
                uniform float uAspect;
                uniform vec2 uFrameScale;
                uniform vec2 uFrameOffset;
                uniform float uFieldOfView;
                uniform float uZoom;
                uniform float uEdgeFeather;
                varying vec2 vUv;

                void main() {
                    vec2 lens = (vUv * 2.0 - 1.0 - uFrameOffset) / uFrameScale;
                    lens.x *= uAspect;
                    lens /= max(uZoom, 0.0001);
                    float radius = length(lens);
                    if (radius >= 1.0) {
                        gl_FragColor = vec4(1.0);
                        return;
                    }

                    float theta = radius * uFieldOfView * 0.5;
                    vec2 radial = radius > 0.00001 ? lens / radius : vec2(0.0);
                    float sinTheta = sin(theta);
                    vec3 direction = normalize(vec3(
                        radial.x * sinTheta,
                        radial.y * sinTheta,
                        -cos(theta)
                    ));
                    float mask = textureCube(tCubeMask, direction).r;
                    float feather = max(uEdgeFeather, 0.00001);
                    float lensWeight = 1.0 - smoothstep(1.0 - feather, 1.0, radius);
                    float projectedMask = mix(1.0, mask, lensWeight);
                    gl_FragColor = vec4(vec3(projectedMask), 1.0);
                }
            `
        });
        this._projectionQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._projectionMaterial);
        this._projectionQuad.frustumCulled = false;
        this._projectionScene.add(this._projectionQuad);
    }

    _ensureTargets(captureResolution, width, height, near, far, outputSlot = 'default') {
        const normalizedCaptureResolution = normalizeResolution(captureResolution);
        if (!this._cubeTarget || this._captureResolution !== normalizedCaptureResolution) {
            if (this._cubeTarget) this._cubeTarget.dispose();
            this._cubeTarget = new THREE.WebGLCubeRenderTarget(normalizedCaptureResolution, {
                generateMipmaps: false,
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                depthBuffer: true
            });
            this._cubeTarget.texture.name = 'FisheyeMaterialMaskCube';
            this._cubeCamera = new THREE.CubeCamera(near, far, this._cubeTarget);
            this._captureResolution = normalizedCaptureResolution;
        }

        const safeWidth = Math.max(1, Math.floor(Number(width) || 1));
        const safeHeight = Math.max(1, Math.floor(Number(height) || 1));
        const normalizedOutputSlot = String(outputSlot || 'default');
        let screenTarget = this._screenTargets.get(normalizedOutputSlot);
        if (!screenTarget) {
            screenTarget = new THREE.WebGLRenderTarget(safeWidth, safeHeight, {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat,
                depthBuffer: false,
                stencilBuffer: false
            });
            screenTarget.texture.name = `FisheyeMaterialMask:${normalizedOutputSlot}`;
            this._screenTargets.set(normalizedOutputSlot, screenTarget);
        } else if (screenTarget.width !== safeWidth || screenTarget.height !== safeHeight) {
            screenTarget.setSize(safeWidth, safeHeight);
        }
        this._screenTarget = screenTarget;

        for (const faceCamera of this._cubeCamera.children) {
            if (!faceCamera || !faceCamera.isCamera) continue;
            faceCamera.near = near;
            faceCamera.far = far;
            faceCamera.updateProjectionMatrix();
        }
    }

    _getMaskMaterial(original, maskValue, transparentDetail, visible = true) {
        if (!original || original.visible === false) return null;
        const alphaTest = Math.max(
            Number(original.alphaTest) || 0,
            transparentDetail && original.transparent === true ? 0.5 : 0
        );
        const alphaMapUsesAlpha = original.userData?._edgeAlphaMapUsesAlpha === true;
        const signature = [
            maskValue,
            transparentDetail ? 1 : 0,
            visible ? 1 : 0,
            original.map && original.map.uuid || '',
            original.alphaMap && original.alphaMap.uuid || '',
            alphaMapUsesAlpha,
            original.side,
            alphaTest,
            Number(original.opacity) || 0
        ].join(':');
        let entries = this._materialCache.get(original);
        if (!entries) {
            entries = new Map();
            this._materialCache.set(original, entries);
        }
        let entry = entries.get(signature);
        if (entry && entry.signature === signature) {
            entry.lastUsed = this._captureSerial;
            return entry.material;
        }

        const material = new THREE.MeshBasicMaterial({
            color: new THREE.Color(maskValue, maskValue, maskValue),
            map: original.map || null,
            alphaMap: original.alphaMap || null,
            alphaTest,
            opacity: Number.isFinite(Number(original.opacity)) ? Number(original.opacity) : 1,
            side: original.side,
            fog: false,
            depthTest: original.depthTest !== false,
            depthWrite: true,
            transparent: false,
            blending: THREE.NoBlending,
            polygonOffset: original.polygonOffset === true,
            polygonOffsetFactor: Number(original.polygonOffsetFactor) || 0,
            polygonOffsetUnits: Number(original.polygonOffsetUnits) || 0
        });
        material.userData._edgeAlphaMapUsesAlpha = alphaMapUsesAlpha;
        material.clippingPlanes = original.clippingPlanes || null;
        material.clipIntersection = original.clipIntersection === true;
        material.name = `FisheyeMask:${original.name || original.uuid}`;
        material.visible = visible;
        material.toneMapped = false;
        material.onBeforeCompile = (shader) => forceMaskOutput(shader, maskValue);
        material.customProgramCacheKey = () => `fisheye-mask:${maskValue}:${transparentDetail ? 1 : 0}`;
        entry = { original, signature, material, lastUsed: this._captureSerial };
        entries.set(signature, entry);
        this._materialEntries.add(entry);
        return material;
    }

    _pruneUnusedMaterials() {
        for (const entry of this._materialEntries) {
            if (!entry || entry.lastUsed >= this._captureSerial - 16) continue;
            if (entry.material) entry.material.dispose();
            if (entry.original) {
                const entries = this._materialCache.get(entry.original);
                if (entries) {
                    entries.delete(entry.signature);
                    if (entries.size === 0) this._materialCache.delete(entry.original);
                }
            }
            this._materialEntries.delete(entry);
        }
    }

    render(renderer, scene, camera, cameraObject, options = {}) {
        if (!renderer || !scene || !camera || !cameraObject) return null;
        const width = Math.max(1, Math.floor(Number(options.width) || 1));
        const height = Math.max(1, Math.floor(Number(options.height) || 1));
        const near = Math.max(0.001, Number(camera.near) || 0.1);
        const far = Math.max(near + 0.001, Number(camera.far) || 1000);
        this._ensureTargets(options.captureResolution, width, height, near, far, options.outputSlot);

        const isMaterialSelected = typeof options.isMaterialSelected === 'function'
            ? options.isMaterialSelected
            : () => false;
        const respectOcclusion = options.respectOcclusion !== false;
        const transparentDetail = options.transparentDetail !== false;
        const encodeBackground = options.encodeBackground === true;
        this._captureSerial += 1;
        const materialRecords = [];
        const hiddenNodes = [];

        scene.traverse((node) => {
            if (!node || node.visible !== true) return;
            if (node.userData && (node.userData.isHelper || node.userData._sceneSystemVisual === true)) {
                hiddenNodes.push(node);
                node.visible = false;
                return;
            }
            if (!node.isMesh) {
                if (node.isLine || node.isLineSegments || node.isLineLoop || node.isPoints || node.isSprite) {
                    hiddenNodes.push(node);
                    node.visible = false;
                }
                return;
            }

            const originals = Array.isArray(node.material) ? node.material : [node.material];
            const replacements = originals.map((material) => {
                const selected = !!isMaterialSelected(material);
                // Toon Line needs to distinguish an unselected surface from the
                // empty lens background. Mosaic keeps its compact binary mask.
                const maskValue = selected ? 0 : (encodeBackground ? 0.5 : 1);
                return this._getMaskMaterial(
                    material,
                    maskValue,
                    transparentDetail,
                    selected || respectOcclusion
                );
            });
            materialRecords.push({ node, material: node.material });
            node.material = Array.isArray(node.material) ? replacements : replacements[0];
        });

        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousBackground = scene.background;
        const previousShadowAutoUpdate = renderer.shadowMap ? renderer.shadowMap.autoUpdate : null;
        const previousShadowNeedsUpdate = renderer.shadowMap ? renderer.shadowMap.needsUpdate : null;

        try {
            scene.background = new THREE.Color(0xffffff);
            renderer.autoClear = true;
            if (renderer.shadowMap) {
                renderer.shadowMap.autoUpdate = false;
                renderer.shadowMap.needsUpdate = false;
            }
            camera.updateMatrixWorld(true);
            camera.getWorldPosition(this._worldPosition);
            camera.getWorldQuaternion(this._worldQuaternion);
            this._cubeCamera.position.copy(this._worldPosition);
            this._cubeCamera.quaternion.copy(this._worldQuaternion);
            for (const faceCamera of this._cubeCamera.children) {
                if (faceCamera && faceCamera.layers) faceCamera.layers.mask = camera.layers.mask;
            }
            this._cubeCamera.update(renderer, scene);

            this._projectionMaterial.uniforms.tCubeMask.value = this._cubeTarget.texture;
            const frame = camera.userData?.gameplayCameraFrame ?? camera.userData?.editorCameraFrame;
            const uniforms = this._projectionMaterial.uniforms;
            uniforms.uAspect.value = frame?.aspect ?? width / height;
            uniforms.uFrameScale.value.set(frame?.scaleX ?? 1, frame?.scaleY ?? 1);
            uniforms.uFrameOffset.value.set(frame?.panX ?? 0, frame?.panY ?? 0);
            this._projectionMaterial.uniforms.uFieldOfView.value = THREE.MathUtils.degToRad(
                THREE.MathUtils.clamp(Number(cameraObject.fisheyeFov) || 180, 30, 360)
            );
            this._projectionMaterial.uniforms.uZoom.value = THREE.MathUtils.clamp(
                Number(cameraObject.fisheyeZoom) || 1,
                0.1,
                4
            );
            this._projectionMaterial.uniforms.uEdgeFeather.value = THREE.MathUtils.clamp(
                Number(cameraObject.fisheyeEdgeFeather) || 0,
                0,
                0.25
            );
            renderer.setRenderTarget(this._screenTarget);
            renderer.clear(true, true, true);
            renderer.render(this._projectionScene, this._projectionCamera);
        } finally {
            renderer.setRenderTarget(previousTarget || null);
            renderer.autoClear = previousAutoClear;
            scene.background = previousBackground;
            if (renderer.shadowMap) {
                if (typeof previousShadowAutoUpdate === 'boolean') renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
                if (typeof previousShadowNeedsUpdate === 'boolean') renderer.shadowMap.needsUpdate = previousShadowNeedsUpdate;
            }
            for (let i = materialRecords.length - 1; i >= 0; i--) {
                materialRecords[i].node.material = materialRecords[i].material;
            }
            for (let i = hiddenNodes.length - 1; i >= 0; i--) hiddenNodes[i].visible = true;
            this._pruneUnusedMaterials();
        }

        return this._screenTarget.texture;
    }

    dispose() {
        if (this._cubeTarget) this._cubeTarget.dispose();
        for (const target of this._screenTargets.values()) target.dispose();
        for (const entry of this._materialEntries) {
            if (entry && entry.material) entry.material.dispose();
        }
        this._materialEntries.clear();
        this._projectionQuad.geometry.dispose();
        this._projectionMaterial.dispose();
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._screenTarget = null;
        this._screenTargets.clear();
    }
}
