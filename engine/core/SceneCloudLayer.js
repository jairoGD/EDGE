export const DEFAULT_SCENE_CLOUD_SETTINGS = Object.freeze({
    enabled: false,
    colorProfile: 'custom',
    atmosphericSunriseColor: 0xffd2ad,
    atmosphericSunsetColor: 0xff9a78,
    atmosphericDayColor: 0xffffff,
    atmosphericNightColor: 0x263653,
    atmosphericSunriseShadowColor: 0x9c7168,
    atmosphericSunsetShadowColor: 0x874f53,
    atmosphericDayShadowColor: 0x9aa9bf,
    atmosphericNightShadowColor: 0x10182a,
    coverage: 0.5,
    opacity: 0.8,
    color: 0xffffff,
    shadowColor: 0x98a4b8,
    height: 150,
    scale: 220,
    softness: 0.2,
    detail: 0.55,
    noiseMode: '2d',
    evolutionSpeed: 0.08,
    windDirection: 20,
    windSpeed: 4,
    horizonFade: 0.08,
    seed: 1
});

function clampNumber(value, fallback, min, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, numeric));
}

function normalizeColor(value, fallback) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.max(0, Math.min(0xffffff, Math.floor(value)));
    }
    if (typeof value === 'string') {
        const normalized = value.trim();
        const hex = normalized.match(/^(?:#|0x)([0-9a-f]{6})$/i);
        if (hex) return Number.parseInt(hex[1], 16);
        const numeric = Number(normalized);
        if (Number.isFinite(numeric)) return Math.max(0, Math.min(0xffffff, Math.floor(numeric)));
    }
    return fallback;
}

export function createDefaultSceneCloudSettings() {
    return { ...DEFAULT_SCENE_CLOUD_SETTINGS };
}

export function normalizeSceneCloudSettings(source = {}) {
    const defaults = DEFAULT_SCENE_CLOUD_SETTINGS;
    const colorProfile = String(source.colorProfile || defaults.colorProfile).trim().toLowerCase() === 'atmospheric'
        ? 'atmospheric'
        : 'custom';
    const noiseMode = String(source.noiseMode || defaults.noiseMode).trim().toLowerCase() === '3d'
        ? '3d'
        : '2d';
    return {
        enabled: source.enabled === true,
        colorProfile,
        atmosphericSunriseColor: normalizeColor(source.atmosphericSunriseColor, defaults.atmosphericSunriseColor),
        atmosphericSunsetColor: normalizeColor(source.atmosphericSunsetColor, defaults.atmosphericSunsetColor),
        atmosphericDayColor: normalizeColor(source.atmosphericDayColor, defaults.atmosphericDayColor),
        atmosphericNightColor: normalizeColor(source.atmosphericNightColor, defaults.atmosphericNightColor),
        atmosphericSunriseShadowColor: normalizeColor(source.atmosphericSunriseShadowColor, defaults.atmosphericSunriseShadowColor),
        atmosphericSunsetShadowColor: normalizeColor(source.atmosphericSunsetShadowColor, defaults.atmosphericSunsetShadowColor),
        atmosphericDayShadowColor: normalizeColor(source.atmosphericDayShadowColor, defaults.atmosphericDayShadowColor),
        atmosphericNightShadowColor: normalizeColor(source.atmosphericNightShadowColor, defaults.atmosphericNightShadowColor),
        coverage: clampNumber(source.coverage, defaults.coverage, 0, 1),
        opacity: clampNumber(source.opacity, defaults.opacity, 0, 1),
        color: normalizeColor(source.color, defaults.color),
        shadowColor: normalizeColor(source.shadowColor, defaults.shadowColor),
        height: clampNumber(source.height, defaults.height, -100000, 100000),
        scale: clampNumber(source.scale, defaults.scale, 1, 100000),
        softness: clampNumber(source.softness, defaults.softness, 0, 1),
        detail: clampNumber(source.detail, defaults.detail, 0, 1),
        noiseMode,
        evolutionSpeed: clampNumber(source.evolutionSpeed, defaults.evolutionSpeed, 0, 10),
        windDirection: clampNumber(source.windDirection, defaults.windDirection, -36000, 36000),
        windSpeed: clampNumber(source.windSpeed, defaults.windSpeed, -10000, 10000),
        horizonFade: clampNumber(source.horizonFade, defaults.horizonFade, 0, 0.5),
        seed: clampNumber(source.seed, defaults.seed, 0, 100000)
    };
}

const CLOUD_VERTEX_SHADER = `
varying vec3 vCloudDirection;

void main() {
    vCloudDirection = normalize(position);
    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    clipPosition.z = clipPosition.w;
    gl_Position = clipPosition;
}
`;

const CLOUD_FRAGMENT_SHADER = `
uniform float uTime;
uniform float uCoverage;
uniform float uOpacity;
uniform vec3 uCloudColor;
uniform vec3 uShadowColor;
uniform float uHeight;
uniform float uScale;
uniform float uSoftness;
uniform float uDetail;
uniform float uNoiseMode;
uniform float uEvolutionSpeed;
uniform vec2 uWindDirection;
uniform float uWindSpeed;
uniform float uHorizonFade;
uniform float uSeed;

varying vec3 vCloudDirection;

float cloudHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float cloudNoise2D(vec2 p) {
    vec2 cell = floor(p);
    vec2 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);
    float a = cloudHash(cell);
    float b = cloudHash(cell + vec2(1.0, 0.0));
    float c = cloudHash(cell + vec2(0.0, 1.0));
    float d = cloudHash(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
}

float cloudHash3D(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}

float cloudNoise3D(vec3 p) {
    vec3 cell = floor(p);
    vec3 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);

    float n000 = cloudHash3D(cell + vec3(0.0, 0.0, 0.0));
    float n100 = cloudHash3D(cell + vec3(1.0, 0.0, 0.0));
    float n010 = cloudHash3D(cell + vec3(0.0, 1.0, 0.0));
    float n110 = cloudHash3D(cell + vec3(1.0, 1.0, 0.0));
    float n001 = cloudHash3D(cell + vec3(0.0, 0.0, 1.0));
    float n101 = cloudHash3D(cell + vec3(1.0, 0.0, 1.0));
    float n011 = cloudHash3D(cell + vec3(0.0, 1.0, 1.0));
    float n111 = cloudHash3D(cell + vec3(1.0, 1.0, 1.0));

    float z0 = mix(mix(n000, n100, local.x), mix(n010, n110, local.x), local.y);
    float z1 = mix(mix(n001, n101, local.x), mix(n011, n111, local.x), local.y);
    return mix(z0, z1, local.z);
}

float cloudFbm2D(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float totalAmplitude = 0.0;
    float gain = mix(0.30, 0.58, uDetail);
    for (int octave = 0; octave < 5; octave++) {
        value += cloudNoise2D(p) * amplitude;
        totalAmplitude += amplitude;
        p = p * 2.03 + vec2(17.13, 9.71);
        amplitude *= gain;
    }
    return value / max(totalAmplitude, 0.0001);
}

float cloudFbm3D(vec3 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float totalAmplitude = 0.0;
    float gain = mix(0.30, 0.58, uDetail);
    for (int octave = 0; octave < 4; octave++) {
        value += cloudNoise3D(p) * amplitude;
        totalAmplitude += amplitude;
        p = p * 2.03 + vec3(17.13, 9.71, 13.57);
        amplitude *= gain;
    }
    return value / max(totalAmplitude, 0.0001);
}

void main() {
    vec3 direction = normalize(vCloudDirection);
    float verticalDelta = uHeight - cameraPosition.y;
    float rayY = direction.y;
    float intersectsLayer = step(0.0, verticalDelta * rayY);
    float raySign = rayY < 0.0 ? -1.0 : 1.0;
    float safeRayY = raySign * max(abs(rayY), 0.0001);
    float distanceToLayer = verticalDelta / safeRayY;
    vec2 worldPosition = cameraPosition.xz + direction.xz * max(distanceToLayer, 0.0);

    float safeScale = max(uScale, 1.0);
    vec2 windOffset = uWindDirection * (uWindSpeed * uTime);
    vec2 noisePosition = (worldPosition + windOffset) / safeScale;
    noisePosition += vec2(uSeed * 0.071, uSeed * 0.113);

    float evolution = uTime * uEvolutionSpeed + uSeed * 0.037;
    float noiseValue = uNoiseMode > 0.5
        ? cloudFbm3D(vec3(noisePosition, evolution))
        : cloudFbm2D(noisePosition);
    float threshold = mix(0.82, 0.28, uCoverage);
    float edgeWidth = mix(0.012, 0.24, uSoftness);
    float cloudMask = smoothstep(threshold - edgeWidth, threshold + edgeWidth, noiseValue);
    float horizonMask = smoothstep(0.005, max(0.006, uHorizonFade), abs(rayY));
    float alpha = cloudMask * uOpacity * horizonMask * intersectsLayer;

    if (alpha <= 0.001) discard;
    float innerDetail = uNoiseMode > 0.5
        ? cloudNoise3D(vec3(noisePosition * 3.7 + vec2(8.31, -4.17), evolution * 3.7 + 2.19))
        : cloudNoise2D(noisePosition * 3.7 + vec2(8.31, -4.17));
    float detailContrast = mix(0.16, 0.46, uDetail);
    float shadedDensity = noiseValue + (innerDetail - 0.5) * detailContrast;
    float lightMix = smoothstep(threshold - 0.08, threshold + 0.30, shadedDensity);
    vec3 color = mix(uShadowColor, uCloudColor, lightMix);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

export class SceneCloudLayer {
    constructor(THREERef, options = {}) {
        this.THREE = THREERef;
        this.getElapsedTime = typeof options.getElapsedTime === 'function'
            ? options.getElapsedTime
            : () => 0;
        this._cameraWorldPosition = THREERef && typeof THREERef.Vector3 === 'function'
            ? new THREERef.Vector3()
            : null;
        this.mesh = null;
        this.settings = createDefaultSceneCloudSettings();
    }

    _createMesh() {
        const THREERef = this.THREE;
        if (!THREERef || typeof THREERef.SphereGeometry !== 'function' || typeof THREERef.ShaderMaterial !== 'function') {
            return null;
        }
        const geometry = new THREERef.SphereGeometry(1, 32, 16);
        const material = new THREERef.ShaderMaterial({
            name: 'EDGE Procedural Scene Clouds',
            uniforms: {
                uTime: { value: 0 },
                uCoverage: { value: this.settings.coverage },
                uOpacity: { value: this.settings.opacity },
                uCloudColor: { value: new THREERef.Color(this.settings.color) },
                uShadowColor: { value: new THREERef.Color(this.settings.shadowColor) },
                uHeight: { value: this.settings.height },
                uScale: { value: this.settings.scale },
                uSoftness: { value: this.settings.softness },
                uDetail: { value: this.settings.detail },
                uNoiseMode: { value: this.settings.noiseMode === '3d' ? 1 : 0 },
                uEvolutionSpeed: { value: this.settings.evolutionSpeed },
                uWindDirection: { value: new THREERef.Vector2(1, 0) },
                uWindSpeed: { value: this.settings.windSpeed },
                uHorizonFade: { value: this.settings.horizonFade },
                uSeed: { value: this.settings.seed }
            },
            vertexShader: CLOUD_VERTEX_SHADER,
            fragmentShader: CLOUD_FRAGMENT_SHADER,
            side: THREERef.BackSide,
            transparent: true,
            depthTest: true,
            depthWrite: false,
            fog: false,
            toneMapped: true
        });
        material.allowOverride = false;

        const mesh = new THREERef.Mesh(geometry, material);
        mesh.name = 'EDGE Procedural Scene Clouds';
        mesh.frustumCulled = false;
        mesh.renderOrder = -10000;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.userData._sceneCloudLayer = true;
        mesh.userData._sceneSystemVisual = true;
        mesh.userData._shadowOptimizationIgnore = true;
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
            if (camera && typeof camera.getWorldPosition === 'function' && this._cameraWorldPosition) {
                camera.getWorldPosition(this._cameraWorldPosition);
                mesh.position.copy(this._cameraWorldPosition);
                mesh.updateMatrixWorld(true);
            } else if (camera && camera.position) {
                mesh.position.copy(camera.position);
                mesh.updateMatrixWorld(true);
            }
            material.uniforms.uTime.value = Number(this.getElapsedTime()) || 0;
        };
        this.mesh = mesh;
        return mesh;
    }

    apply(scene, source = {}, atmosphericAppearance = null) {
        this.settings = normalizeSceneCloudSettings(source);
        if (!this.settings.enabled) {
            this.dispose();
            return null;
        }

        const mesh = this.mesh || this._createMesh();
        if (!mesh) return null;
        if (scene && mesh.parent !== scene && typeof scene.add === 'function') scene.add(mesh);

        const uniforms = mesh.material.uniforms;
        const useAtmosphericAppearance = this.settings.colorProfile === 'atmospheric'
            && atmosphericAppearance
            && Array.isArray(atmosphericAppearance.color)
            && Array.isArray(atmosphericAppearance.shadowColor);
        uniforms.uCoverage.value = this.settings.coverage;
        uniforms.uOpacity.value = useAtmosphericAppearance
            ? Math.max(0, Math.min(1, Number(atmosphericAppearance.opacity) || 0))
            : this.settings.opacity;
        if (useAtmosphericAppearance) {
            uniforms.uCloudColor.value.setRGB(
                atmosphericAppearance.color[0],
                atmosphericAppearance.color[1],
                atmosphericAppearance.color[2]
            );
            uniforms.uShadowColor.value.setRGB(
                atmosphericAppearance.shadowColor[0],
                atmosphericAppearance.shadowColor[1],
                atmosphericAppearance.shadowColor[2]
            );
        } else {
            uniforms.uCloudColor.value.setHex(this.settings.color);
            uniforms.uShadowColor.value.setHex(this.settings.shadowColor);
        }
        uniforms.uHeight.value = this.settings.height;
        uniforms.uScale.value = this.settings.scale;
        uniforms.uSoftness.value = this.settings.softness;
        uniforms.uDetail.value = this.settings.detail;
        uniforms.uNoiseMode.value = this.settings.noiseMode === '3d' ? 1 : 0;
        uniforms.uEvolutionSpeed.value = this.settings.evolutionSpeed;
        const radians = this.settings.windDirection * Math.PI / 180;
        uniforms.uWindDirection.value.set(Math.cos(radians), Math.sin(radians));
        uniforms.uWindSpeed.value = this.settings.windSpeed;
        uniforms.uHorizonFade.value = this.settings.horizonFade;
        uniforms.uSeed.value = this.settings.seed;
        if (mesh.layers && typeof mesh.layers.enableAll === 'function') mesh.layers.enableAll();
        mesh.visible = true;
        return mesh;
    }

    dispose() {
        const mesh = this.mesh;
        if (!mesh) return;
        if (mesh.parent && typeof mesh.parent.remove === 'function') mesh.parent.remove(mesh);
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
        if (mesh.material && typeof mesh.material.dispose === 'function') mesh.material.dispose();
        mesh.onBeforeRender = null;
        this.mesh = null;
    }
}
