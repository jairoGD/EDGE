import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const TOON_LINE_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        tNormals: { value: null },
        tDepth: { value: null },
        tSceneDepth: { value: null },
        tFisheyeGeometry: { value: null },
        resolution: { value: { x: 1, y: 1 } },
        nearPlane: { value: 0.01 },
        farPlane: { value: 1000.0 },
        lineStrength: { value: 1.0 },
        lineThickness: { value: 1.0 },
        lineColor: { value: null },
        normalSensitivity: { value: 2.0 },
        depthSensitivity: { value: 1.5 },
        useNormalEdges: { value: 1.0 },
        useDepthEdges: { value: 1.0 },
        hasMaterialFilter: { value: 0.0 },
        useFisheyeGeometry: { value: 0.0 },
        useDirectMaterialMask: { value: 0.0 },
        sampleQuality: { value: 2.0 },
        mixAmount: { value: 1.0 },
        suppressFilteredBoundaries: { value: 1.0 },
        respectOcclusion: { value: 1.0 },
        occlusionBias: { value: 0.01 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tNormals;
        uniform sampler2D tDepth;
        uniform sampler2D tSceneDepth;
        uniform sampler2D tFisheyeGeometry;
        uniform vec2 resolution;
        uniform float nearPlane;
        uniform float farPlane;
        uniform float lineStrength;
        uniform float lineThickness;
        uniform vec3 lineColor;
        uniform float normalSensitivity;
        uniform float depthSensitivity;
        uniform float useNormalEdges;
        uniform float useDepthEdges;
        uniform float hasMaterialFilter;
        uniform float useFisheyeGeometry;
        uniform float useDirectMaterialMask;
        uniform float sampleQuality;
        uniform float mixAmount;
        uniform float suppressFilteredBoundaries;
        uniform float respectOcclusion;
        uniform float occlusionBias;

        varying vec2 vUv;

        float readSelectedDepthRaw(vec2 uv) {
            if (useDirectMaterialMask > 0.5) return texture2D(tFisheyeGeometry, uv).a;
            return texture2D(tDepth, uv).x;
        }

        float readSceneDepthRaw(vec2 uv) {
            if (useDirectMaterialMask > 0.5) return texture2D(tFisheyeGeometry, uv).a;
            return texture2D(tSceneDepth, uv).x;
        }

        float hasDepthSurface(float rawDepth) {
            return 1.0 - step(0.999999, rawDepth);
        }

        float selectedSurfaceIsVisible(float selectedDepthRaw, float sceneDepthRaw) {
            float hasSelectedSurface = hasDepthSurface(selectedDepthRaw);
            float depthDifference = abs(selectedDepthRaw - sceneDepthRaw);
            float sameSurface = 1.0 - step(max(occlusionBias, 0.0000001), depthDifference);
            return hasSelectedSurface * sameSurface;
        }

        float directSelectedCoverage(float encodedMask) {
            return 1.0 - step(0.25, encodedMask);
        }

        float directBackgroundCoverage(float encodedMask) {
            return step(0.75, encodedMask);
        }

        vec2 octahedralSignNotZero(vec2 value) {
            return vec2(value.x >= 0.0 ? 1.0 : -1.0, value.y >= 0.0 ? 1.0 : -1.0);
        }

        vec3 decodeOctahedralNormal(vec2 encoded) {
            vec2 oct = encoded * 2.0 - 1.0;
            vec3 normalValue = vec3(oct, 1.0 - abs(oct.x) - abs(oct.y));
            if (normalValue.z < 0.0) {
                normalValue.xy = (1.0 - abs(normalValue.yx)) * octahedralSignNotZero(normalValue.xy);
            }
            return normalize(normalValue);
        }

        float readSceneDepthLinear(vec2 uv) {
            if (useFisheyeGeometry > 0.5) {
                return nearPlane + texture2D(tFisheyeGeometry, uv).b * (farPlane - nearPlane);
            }
            float z = readSceneDepthRaw(uv);
            float ndc = z * 2.0 - 1.0;
            return (2.0 * nearPlane * farPlane) / (farPlane + nearPlane - ndc * (farPlane - nearPlane));
        }

        vec3 readNormal(vec2 uv) {
            if (useFisheyeGeometry > 0.5) {
                return decodeOctahedralNormal(texture2D(tFisheyeGeometry, uv).rg);
            }
            return normalize(texture2D(tNormals, uv).xyz * 2.0 - 1.0);
        }

        vec4 sampleEdge(vec2 uv, vec2 texel) {
            vec3 n0 = vec3(0.0);
            float d0 = 0.0;
            if (useNormalEdges > 0.5) n0 = readNormal(uv);
            if (useDepthEdges > 0.5) d0 = readSceneDepthLinear(uv);

            vec3 nAccum = vec3(0.0);
            float dAccum = 0.0;
            float taps = 0.0;
            float selectedNeighborCoverage = hasMaterialFilter > 0.5 ? 0.0 : 1.0;

            vec2 offsets[8];
            offsets[0] = vec2(texel.x, 0.0);
            offsets[1] = vec2(-texel.x, 0.0);
            offsets[2] = vec2(0.0, texel.y);
            offsets[3] = vec2(0.0, -texel.y);
            offsets[4] = vec2(texel.x, texel.y);
            offsets[5] = vec2(-texel.x, texel.y);
            offsets[6] = vec2(texel.x, -texel.y);
            offsets[7] = vec2(-texel.x, -texel.y);

            int tapCount = 4;
            if (sampleQuality <= 1.5) {
                tapCount = 2;
            } else if (sampleQuality >= 2.5) {
                tapCount = 8;
            }

            for (int i = 0; i < 8; i++) {
                if (i >= tapCount) break;
                vec2 suv = uv + offsets[i];
                vec3 nn = n0;
                float dd = d0;
                if (useNormalEdges > 0.5) nn = readNormal(suv);
                if (useDepthEdges > 0.5) dd = readSceneDepthLinear(suv);

                float sampleAllowed = 1.0;
                if (hasMaterialFilter > 0.5) {
                    float neighborSceneDepthRaw = readSceneDepthRaw(suv);
                    float neighborSelectedDepthRaw = readSelectedDepthRaw(suv);
                    float neighborIsSelected = useDirectMaterialMask > 0.5
                        ? directSelectedCoverage(neighborSelectedDepthRaw)
                        : selectedSurfaceIsVisible(neighborSelectedDepthRaw, neighborSceneDepthRaw);
                    float neighborIsBackground = useDirectMaterialMask > 0.5
                        ? directBackgroundCoverage(neighborSceneDepthRaw)
                        : 1.0 - hasDepthSurface(neighborSceneDepthRaw);
                    float filteredSampleAllowed = max(neighborIsBackground, neighborIsSelected);
                    sampleAllowed = suppressFilteredBoundaries > 0.5
                        ? filteredSampleAllowed
                        : 1.0;
                    selectedNeighborCoverage = max(selectedNeighborCoverage, neighborIsSelected);
                }
                if (useNormalEdges > 0.5) {
                    nAccum += mix(n0, nn, sampleAllowed);
                }
                if (useDepthEdges > 0.5) {
                    dAccum += abs(d0 - dd) * sampleAllowed;
                }
                taps += 1.0;
            }

            float normalEdge = 0.0;
            float depthEdge = 0.0;
            if (useNormalEdges > 0.5) {
                vec3 nBlur = nAccum / max(taps, 1.0);
                normalEdge = length(n0 - nBlur) * normalSensitivity;
            }
            if (useDepthEdges > 0.5) {
                depthEdge = (dAccum / max(taps, 1.0)) * depthSensitivity;
            }
            return vec4(normalEdge, depthEdge, d0, selectedNeighborCoverage);
        }

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec2 safeResolution = max(resolution, vec2(1.0));
            vec2 texel = vec2(max(1.0, lineThickness)) / safeResolution;

            vec4 edgeData = sampleEdge(vUv, texel);
            float normalEdge = edgeData.x;
            float depthEdge = edgeData.y;
            float d0 = edgeData.z;
            float selectedNeighborCoverage = edgeData.w;

            float edgeRaw = normalEdge + depthEdge;
            float edgeMask = smoothstep(0.20, 0.95, edgeRaw);
            edgeMask = clamp(edgeMask * lineStrength, 0.0, 1.0);

            float selectedCenterCoverage = 1.0;
            if (hasMaterialFilter > 0.5) {
                float selectedDepthRaw = readSelectedDepthRaw(vUv);
                selectedCenterCoverage = useDirectMaterialMask > 0.5
                    ? directSelectedCoverage(selectedDepthRaw)
                    : hasDepthSurface(selectedDepthRaw);
                if (respectOcclusion > 0.5 && useDirectMaterialMask < 0.5) {
                    float sceneDepthRaw = readSceneDepthRaw(vUv);
                    selectedCenterCoverage = selectedSurfaceIsVisible(selectedDepthRaw, sceneDepthRaw);
                }
            }

            float selectedCoverage = selectedCenterCoverage;
            if (suppressFilteredBoundaries < 0.5) {
                selectedCoverage = max(selectedCoverage, selectedNeighborCoverage);
            }
            edgeMask *= selectedCoverage;

            float lineFactor = 1.0 - edgeMask;
            vec3 multiplied = base.rgb * lineFactor;
            vec3 inked = mix(multiplied, lineColor, edgeMask);
            vec3 finalColor = mix(base.rgb, inked, clamp(mixAmount, 0.0, 1.0));
            gl_FragColor = vec4(finalColor, base.a);
        }
    `
};
