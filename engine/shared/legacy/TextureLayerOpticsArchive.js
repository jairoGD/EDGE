export const LEGACY_TEXTURE_LAYER_OPTICS_UNIFORMS = Object.freeze([
    'uLayerEnvironmentMap',
    'uLayerEnvironmentAvailable',
    'uLayerEnvironmentFallback',
    'uLayerSceneCaptureMap',
    'uLayerSceneCaptureAvailable',
    'uLayerPlanarReflectionMap',
    'uLayerPlanarReflectionAvailable',
    'uLayerPlanarReflectionMatrix',
    'uLayerSceneDepth',
    'uLayerSceneDepthAvailable',
    'uLayerSceneDepthSize',
    'uLayerSceneCameraNear',
    'uLayerSceneCameraFar',
    'uLayerSceneDepthPerspective',
    'uLayerSceneColor',
    'uLayerSceneColorAvailable',
    'uLayerSceneColorSize',
    'uLayerOpticsDisabled',
    'uLayerSceneColorCaptureUnlit'
]);

export const LEGACY_TEXTURE_LAYER_OPTICS_SHADER_HELPERS_GLSL = `
float sampleLayerFresnelFactor(float ior, float hardness) {
    vec3 safeWorldNormal = normalize(vWorldNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float cosTheta = clamp(abs(dot(safeWorldNormal, viewDir)), 0.0, 1.0);
    float safeIor = max(ior, 1.0);
    float r0 = pow((1.0 - safeIor) / (1.0 + safeIor), 2.0);
    float factor = r0 + (1.0 - r0) * pow(1.0 - cosTheta, 5.0);
    float hardnessPower = mix(0.75, 4.0, clamp(hardness, 0.0, 1.0));
    factor = pow(clamp(factor, 0.0, 1.0), hardnessPower);
    return factor;
}

vec2 layerDirectionToEquirectUv(vec3 dir) {
    vec3 safeDir = normalize(dir);
    vec2 uv = vec2(atan(safeDir.z, safeDir.x), asin(clamp(safeDir.y, -1.0, 1.0)));
    uv *= vec2(0.15915494309, 0.31830988618);
    uv += 0.5;
    uv.y = 1.0 - uv.y;
    return uv;
}

vec3 sampleLayerEnvironmentColor(vec3 dir) {
    if (uLayerEnvironmentAvailable == 0) return uLayerEnvironmentFallback;
    return texture2D(uLayerEnvironmentMap, layerDirectionToEquirectUv(dir)).rgb;
}

vec3 sampleLayerSceneCaptureColor(vec3 dir) {
    vec3 sampledDir = normalize(dir);
    vec3 sampledColor = sampleLayerEnvironmentColor(sampledDir);
    if (uLayerSceneCaptureAvailable != 0) {
        sampledColor = textureCube(uLayerSceneCaptureMap, sampledDir).rgb;
    }
    return sampledColor;
}

vec3 sampleLayerPlanarReflectionColor(vec3 worldPos, vec2 uvOffset, out float planarMask) {
    if (uLayerPlanarReflectionAvailable == 0) {
        planarMask = 0.0;
        return vec3(0.0);
    }
    vec4 projected = uLayerPlanarReflectionMatrix * vec4(worldPos, 1.0);
    if (projected.w <= 0.0001) {
        planarMask = 0.0;
        return vec3(0.0);
    }
    vec2 uv = projected.xy / projected.w + uvOffset;
    planarMask = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
    if (planarMask <= 0.0) return vec3(0.0);
    return texture2D(uLayerPlanarReflectionMap, uv).rgb;
}

vec3 sampleLayerSceneColor(vec2 uv, out float sceneMask) {
    sceneMask = 0.0;
    if (uLayerSceneColorAvailable == 0) return vec3(0.0);
    vec2 safeUv = clamp(uv, vec2(0.001), vec2(0.999));
    sceneMask = step(0.0, safeUv.x) * step(0.0, safeUv.y) * step(safeUv.x, 1.0) * step(safeUv.y, 1.0);
    return texture2D(uLayerSceneColor, safeUv).rgb;
}
`.trim();

export const LEGACY_TEXTURE_LAYER_OPTICS_APPLY_GLSL = `
vec3 opticsNormal = normalize(normal);
vec3 opticsWorldNormal = normalize(inverseTransformDirection(opticsNormal, viewMatrix));
vec3 opticsViewDir = normalize(cameraPosition - vWorldPos);

if (layerEnvironmentReflectionWeight > 0.0001) {
    vec3 reflectionTint = layerEnvironmentReflectionTint / max(layerEnvironmentReflectionWeight, 0.0001);
    float reflectionIor = layerEnvironmentReflectionIor / max(layerEnvironmentReflectionWeight, 0.0001);
    float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
    float reflectionCenterBias = mix(0.28, 0.58, clamp(layerEnvironmentReflectionWeight, 0.0, 1.0));
    vec3 reflectionDir = reflect(-opticsViewDir, opticsWorldNormal);
    vec3 reflectionColor = sampleLayerEnvironmentColor(reflectionDir) * reflectionTint;
    float reflectionStrength = clamp(layerEnvironmentReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel), 0.0, 1.0);
    layerResult.rgb = mix(layerResult.rgb, reflectionColor, reflectionStrength);
}

if (layerSceneReflectionWeight > 0.0001) {
    vec3 reflectionTint = layerSceneReflectionTint / max(layerSceneReflectionWeight, 0.0001);
    float reflectionIor = layerSceneReflectionIor / max(layerSceneReflectionWeight, 0.0001);
    float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
    float reflectionCenterBias = mix(0.28, 0.58, clamp(layerSceneReflectionWeight, 0.0, 1.0));
    vec3 reflectionDir = reflect(-opticsViewDir, opticsWorldNormal);
    vec3 reflectionColor = sampleLayerSceneCaptureColor(reflectionDir) * reflectionTint;
    float reflectionStrength = clamp(layerSceneReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel), 0.0, 1.0);
    layerResult.rgb = mix(layerResult.rgb, reflectionColor, reflectionStrength);
}

if (layerPlanarReflectionWeight > 0.0001) {
    float planarMask = 0.0;
    float planarDistortion = mix(0.0, 0.08, clamp(layerPlanarReflectionWeight, 0.0, 1.0));
    vec2 planarOffset = opticsNormal.xy * planarDistortion;
    vec3 planarColor = sampleLayerPlanarReflectionColor(vWorldPos, planarOffset, planarMask);
    if (planarMask > 0.0) {
        vec3 reflectionTint = layerPlanarReflectionTint / max(layerPlanarReflectionWeight, 0.0001);
        float reflectionIor = layerPlanarReflectionIor / max(layerPlanarReflectionWeight, 0.0001);
        float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
        float reflectionCenterBias = mix(0.45, 0.85, clamp(layerPlanarReflectionWeight, 0.0, 1.0));
        float reflectionStrength = clamp(layerPlanarReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel) * planarMask, 0.0, 1.0);
        layerResult.rgb = mix(layerResult.rgb, planarColor * reflectionTint, reflectionStrength);
    }
}

if (layerEnvironmentRefractionWeight > 0.0001) {
    vec3 refractionTint = layerEnvironmentRefractionTint / max(layerEnvironmentRefractionWeight, 0.0001);
    float refractionIor = layerEnvironmentRefractionIor / max(layerEnvironmentRefractionWeight, 0.0001);
    vec3 refractionDir = refract(-opticsViewDir, opticsWorldNormal, 1.0 / max(refractionIor, 1.0001));
    if (length(refractionDir) < 0.0001) refractionDir = -opticsViewDir;
    float sceneMask = 0.0;
    float refractionOffsetAmount = mix(0.01, 0.08, clamp((refractionIor - 1.0) / 3.0, 0.0, 1.0)) * clamp(layerEnvironmentRefractionWeight, 0.0, 1.0);
    vec2 sceneUv = gl_FragCoord.xy / max(uLayerSceneColorSize, vec2(1.0));
    vec3 sceneColor = sampleLayerSceneColor(sceneUv + opticsNormal.xy * refractionOffsetAmount, sceneMask);
    vec3 refractionColor = mix(sampleLayerEnvironmentColor(refractionDir), sceneColor, sceneMask) * refractionTint;
    float refractionStrength = clamp(layerEnvironmentRefractionWeight, 0.0, 1.0);
    layerResult.rgb = mix(layerResult.rgb, refractionColor, refractionStrength);
}

if (layerSceneRefractionWeight > 0.0001) {
    vec3 refractionTint = layerSceneRefractionTint / max(layerSceneRefractionWeight, 0.0001);
    float refractionIor = layerSceneRefractionIor / max(layerSceneRefractionWeight, 0.0001);
    vec3 refractionDir = refract(-opticsViewDir, opticsWorldNormal, 1.0 / max(refractionIor, 1.0001));
    if (length(refractionDir) < 0.0001) refractionDir = -opticsViewDir;
    float sceneMask = 0.0;
    float refractionOffsetAmount = mix(0.01, 0.08, clamp((refractionIor - 1.0) / 3.0, 0.0, 1.0)) * clamp(layerSceneRefractionWeight, 0.0, 1.0);
    vec2 sceneUv = gl_FragCoord.xy / max(uLayerSceneColorSize, vec2(1.0));
    vec3 sceneColor = sampleLayerSceneColor(sceneUv + opticsNormal.xy * refractionOffsetAmount, sceneMask);
    vec3 refractionColor = mix(sampleLayerSceneCaptureColor(refractionDir), sceneColor, sceneMask) * refractionTint;
    float refractionStrength = clamp(layerSceneRefractionWeight, 0.0, 1.0);
    layerResult.rgb = mix(layerResult.rgb, refractionColor, refractionStrength);
}
`.trim();

export const LEGACY_TEXTURE_LAYER_OPTICS_RUNTIME_REFERENCE = Object.freeze({
    sceneCaptureBinding: '_ensureLayerOpticsSceneCaptureBinding',
    sceneCaptureRuntime: '_ensureLayerOpticsSceneCaptureRuntime',
    planarCaptureRuntime: '_ensureLayerOpticsPlanarCaptureRuntime',
    planarSurface: '_getPlanarReflectionSurface',
    frameUpdate: '_updateLayerOpticsSceneCaptureUniformsForFrame'
});
