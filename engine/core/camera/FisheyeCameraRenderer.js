import * as THREE from 'three';
import { normalizeFisheyeResolution } from './fisheyeResolution.js?v=1';

function clampNumber(value, fallback, minimum, maximum) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return THREE.MathUtils.clamp(parsed, minimum, maximum);
}

function normalizeCaptureResolution(value) {
    return normalizeFisheyeResolution(value);
}

/**
 * Renders a true wide-angle fisheye view from a six-face cubemap capture.
 * The fullscreen shader is only the projection stage; the six directions are
 * what make this a camera mode rather than a conventional screen-space warp.
 */
export class FisheyeCameraRenderer {
    constructor() {
        this.enabled = true;
        this.needsSwap = false;
        this.clear = true;
        this.renderToScreen = false;
        this.scene = null;
        this.camera = null;
        this.cameraObject = null;
        this._captureResolution = 0;
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._worldPosition = new THREE.Vector3();
        this._worldQuaternion = new THREE.Quaternion();
        this._previousClearColor = new THREE.Color();

        this._projectionScene = new THREE.Scene();
        this._projectionCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._projectionMaterial = new THREE.ShaderMaterial({
            name: 'FisheyeCameraProjectionMaterial',
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
            uniforms: {
                tCube: { value: null },
                uAspect: { value: 1 },
                uFrameScale: { value: new THREE.Vector2(1, 1) },
                uFrameOffset: { value: new THREE.Vector2() },
                uFieldOfView: { value: Math.PI },
                uZoom: { value: 1 },
                uEdgeFeather: { value: 0.015 },
                uApplyOutputColorSpace: { value: 1 },
                uTransparentBackground: { value: 0 },
                uFlatBackground: { value: false },
                uBackground: { value: new THREE.Color(0x000000) }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4(position.xy, 0.0, 1.0);
                }
            `,
            fragmentShader: `
                uniform samplerCube tCube;
                uniform float uAspect;
                uniform vec2 uFrameScale;
                uniform vec2 uFrameOffset;
                uniform float uFieldOfView;
                uniform float uZoom;
                uniform float uEdgeFeather;
                uniform float uApplyOutputColorSpace;
                uniform float uTransparentBackground;
                uniform bool uFlatBackground;
                uniform vec3 uBackground;
                varying vec2 vUv;

                void main() {
                    vec2 lens = (vUv * 2.0 - 1.0 - uFrameOffset) / uFrameScale;
                    lens.x *= uAspect;
                    lens /= max(uZoom, 0.0001);
                    float radius = length(lens);

                    if (radius >= 1.0) {
                        gl_FragColor = vec4(uBackground, uFlatBackground || uTransparentBackground > 0.5 ? 0.0 : 1.0);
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
                    vec4 sampleColor = textureCube(tCube, direction);
                    float feather = max(uEdgeFeather, 0.00001);
                    float lensWeight = 1.0 - smoothstep(1.0 - feather, 1.0, radius);
                    if (uFlatBackground) {
                        gl_FragColor = vec4(sampleColor.rgb / max(sampleColor.a, 0.00001), sampleColor.a * lensWeight);
                    } else {
                        gl_FragColor = vec4(mix(uBackground, sampleColor.rgb, lensWeight),
                            uTransparentBackground > 0.5 ? sampleColor.a * lensWeight : 1.0);
                    }
                    if (uApplyOutputColorSpace > 0.5) {
                        gl_FragColor = linearToOutputTexel(gl_FragColor);
                    }
                }
            `
        });
        this._projectionQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._projectionMaterial);
        this._projectionQuad.frustumCulled = false;
        this._projectionScene.add(this._projectionQuad);
    }

    configure(scene, camera, cameraObject) {
        this.scene = scene || null;
        this.camera = camera || null;
        this.cameraObject = cameraObject || null;
        return this;
    }

    setSize(width, height) {
        const safeWidth = Math.max(1, Number(width) || 1);
        const safeHeight = Math.max(1, Number(height) || 1);
        this._projectionMaterial.uniforms.uAspect.value = safeWidth / safeHeight;
    }

    setPixelRatio() {}

    _ensureCaptureTarget(resolution, near, far) {
        const normalizedResolution = normalizeCaptureResolution(resolution);
        if (!this._cubeTarget || this._captureResolution !== normalizedResolution) {
            if (this._cubeTarget) this._cubeTarget.dispose();
            this._cubeTarget = new THREE.WebGLCubeRenderTarget(normalizedResolution, {
                generateMipmaps: false,
                minFilter: THREE.LinearFilter,
                magFilter: THREE.LinearFilter,
                depthBuffer: true
            });
            this._cubeTarget.texture.name = 'FisheyeCameraCubeCapture';
            this._cubeTarget.texture.colorSpace = THREE.SRGBColorSpace;
            this._cubeCamera = new THREE.CubeCamera(near, far, this._cubeTarget);
            this._captureResolution = normalizedResolution;
        }

        for (const faceCamera of this._cubeCamera.children) {
            if (!faceCamera || !faceCamera.isCamera) continue;
            faceCamera.near = near;
            faceCamera.far = far;
            faceCamera.updateProjectionMatrix();
        }
    }

    _applySettings(renderer, camera, cameraObject, target, viewport = null) {
        const near = Math.max(0.001, Number(camera && camera.near) || 0.1);
        const far = Math.max(near + 0.001, Number(camera && camera.far) || 1000);
        this._ensureCaptureTarget(cameraObject && cameraObject.fisheyeResolution, near, far);
        const width = viewport && Number(viewport.width) > 0 ? viewport.width
            : target && Number(target.width) > 0 ? target.width : renderer.domElement && renderer.domElement.width;
        const height = viewport && Number(viewport.height) > 0 ? viewport.height
            : target && Number(target.height) > 0 ? target.height : renderer.domElement && renderer.domElement.height;
        this.setSize(width, height);
        const frame = camera.userData?.gameplayCameraFrame ?? camera.userData?.editorCameraFrame;
        const uniforms = this._projectionMaterial.uniforms;
        uniforms.uFrameScale.value.set(frame?.scaleX ?? 1, frame?.scaleY ?? 1);
        uniforms.uFrameOffset.value.set(frame?.panX ?? 0, frame?.panY ?? 0);
        if (frame) uniforms.uAspect.value = frame.aspect;
        this._projectionMaterial.uniforms.uFieldOfView.value = THREE.MathUtils.degToRad(
            clampNumber(cameraObject && cameraObject.fisheyeFov, 180, 30, 360)
        );
        this._projectionMaterial.uniforms.uZoom.value = clampNumber(cameraObject && cameraObject.fisheyeZoom, 1, 0.1, 4);
        this._projectionMaterial.uniforms.uEdgeFeather.value = clampNumber(
            cameraObject && cameraObject.fisheyeEdgeFeather,
            0.015,
            0,
            0.25
        );
    }

    renderScene(renderer, scene, camera, cameraObject, target = null, viewport = null, transparentBackground = false) {
        if (!renderer || !scene || !camera) return false;
        this._applySettings(renderer, camera, cameraObject, target, viewport);
        camera.updateMatrixWorld(true);
        camera.getWorldPosition(this._worldPosition);
        camera.getWorldQuaternion(this._worldQuaternion);
        this._cubeCamera.position.copy(this._worldPosition);
        this._cubeCamera.quaternion.copy(this._worldQuaternion);
        for (const faceCamera of this._cubeCamera.children) {
            if (faceCamera && faceCamera.layers) faceCamera.layers.mask = camera.layers.mask;
        }

        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousScissorTest = renderer.getScissorTest();
        const background = scene.background;
        const useFlatBackground = !!background?.userData?.sceneBackgroundTextureLayout;
        const clearAlpha = useFlatBackground ? renderer.getClearAlpha() : null;
        this._projectionMaterial.uniforms.uFlatBackground.value = useFlatBackground;
        this._projectionMaterial.transparent = useFlatBackground && !transparentBackground;
        if (useFlatBackground) {
            // Draw screen-space imagery after projection rather than baking it onto six cube faces.
            renderer.getClearColor(this._previousClearColor);
            renderer.setClearColor(0x000000, 0);
            scene.background = null;
            this._projectionScene.background = transparentBackground ? null : background;
        }
        try {
            renderer.autoClear = true;
            renderer.setScissorTest(false);
            this._cubeCamera.update(renderer, scene);
            this._projectionMaterial.uniforms.tCube.value = this._cubeTarget.texture;
            this._projectionMaterial.uniforms.uApplyOutputColorSpace.value = target ? 0 : 1;
            this._projectionMaterial.uniforms.uTransparentBackground.value = transparentBackground ? 1 : 0;
            renderer.setRenderTarget(target);
            if (viewport) {
                renderer.setViewport(viewport.x, viewport.y, viewport.width, viewport.height);
                renderer.setScissor(viewport.x, viewport.y, viewport.width, viewport.height);
            }
            renderer.setScissorTest(previousScissorTest);
            renderer.clear(true, true, true);
            this._projectionCamera.userData.editorCameraFrame = camera.userData?.editorCameraFrame;
            this._projectionCamera.userData.gameplayCameraFrame = camera.userData?.gameplayCameraFrame;
            renderer.render(this._projectionScene, this._projectionCamera);
        } finally {
            if (useFlatBackground) {
                scene.background = background;
                this._projectionScene.background = null;
                renderer.setClearColor(this._previousClearColor, clearAlpha);
            }
            renderer.setRenderTarget(previousTarget || null);
            renderer.autoClear = previousAutoClear;
            renderer.setScissorTest(previousScissorTest);
        }
        return true;
    }

    render(renderer, _writeBuffer, readBuffer) {
        this.renderScene(
            renderer,
            this.scene,
            this.camera,
            this.cameraObject,
            this.renderToScreen ? null : readBuffer
        );
    }

    dispose() {
        if (this._cubeTarget) this._cubeTarget.dispose();
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._projectionQuad.geometry.dispose();
        this._projectionMaterial.dispose();
    }
}

export { normalizeCaptureResolution };
