import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const TOON_LINE_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        tNormals: { value: null },
        tDepth: { value: null },
        tSceneDepth: { value: null },
        resolution: { value: { x: 1, y: 1 } },
        nearPlane: { value: 0.01 },
        farPlane: { value: 1000.0 },
        lineStrength: { value: 1.0 },
        lineThickness: { value: 1.0 },
        lineColor: { value: null },
        normalSensitivity: { value: 2.0 },
        depthSensitivity: { value: 1.5 },
        sampleQuality: { value: 2.0 },
        mixAmount: { value: 1.0 },
        invert: { value: 0.0 },
        respectOcclusion: { value: 1.0 },
        occlusionBias: { value: 0.01 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tNormals;
        uniform sampler2D tDepth;
        uniform sampler2D tSceneDepth;
        uniform vec2 resolution;
        uniform float nearPlane;
        uniform float farPlane;
        uniform float lineStrength;
        uniform float lineThickness;
        uniform vec3 lineColor;
        uniform float normalSensitivity;
        uniform float depthSensitivity;
        uniform float sampleQuality;
        uniform float mixAmount;
        uniform float invert;
        uniform float respectOcclusion;
        uniform float occlusionBias;

        varying vec2 vUv;

        float readSelectedDepthLinear(vec2 uv) {
            float z = texture2D(tDepth, uv).x;
            float ndc = z * 2.0 - 1.0;
            return (2.0 * nearPlane * farPlane) / (farPlane + nearPlane - ndc * (farPlane - nearPlane));
        }

        float readSceneDepthLinear(vec2 uv) {
            float z = texture2D(tSceneDepth, uv).x;
            float ndc = z * 2.0 - 1.0;
            return (2.0 * nearPlane * farPlane) / (farPlane + nearPlane - ndc * (farPlane - nearPlane));
        }

        vec3 readNormal(vec2 uv) {
            return normalize(texture2D(tNormals, uv).xyz * 2.0 - 1.0);
        }

        vec4 sampleEdge(vec2 uv, vec2 texel) {
            vec3 n0 = readNormal(uv);
            float d0 = readSelectedDepthLinear(uv);

            vec3 nAccum = vec3(0.0);
            float dAccum = 0.0;
            float taps = 0.0;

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
                vec3 nn = readNormal(suv);
                float dd = readSelectedDepthLinear(suv);
                nAccum += nn;
                dAccum += abs(d0 - dd);
                taps += 1.0;
            }

            vec3 nBlur = nAccum / max(taps, 1.0);
            float normalEdge = length(n0 - nBlur) * normalSensitivity;
            float depthEdge = (dAccum / max(taps, 1.0)) * depthSensitivity;
            return vec4(normalEdge, depthEdge, d0, 0.0);
        }

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec2 safeResolution = max(resolution, vec2(1.0));
            vec2 texel = vec2(max(1.0, lineThickness)) / safeResolution;

            vec4 edgeData = sampleEdge(vUv, texel);
            float normalEdge = edgeData.x;
            float depthEdge = edgeData.y;
            float d0 = edgeData.z;

            float edgeRaw = normalEdge + depthEdge;
            float edgeMask = smoothstep(0.20, 0.95, edgeRaw);
            edgeMask = clamp(edgeMask * lineStrength, 0.0, 1.0);

            if (respectOcclusion > 0.5) {
                float selectedDepth = d0;
                float sceneDepth = readSceneDepthLinear(vUv);
                float hasSelectedSurface = 1.0 - step(farPlane * 0.999, selectedDepth);
                float visibleSelectedSurface = step(selectedDepth - occlusionBias, sceneDepth);
                edgeMask *= (hasSelectedSurface * visibleSelectedSurface);
            }

            float lineFactor = 1.0 - edgeMask;
            if (invert > 0.5) {
                lineFactor = edgeMask;
            }

            vec3 multiplied = base.rgb * lineFactor;
            vec3 inked = mix(multiplied, lineColor, edgeMask);
            vec3 finalColor = mix(base.rgb, inked, clamp(mixAmount, 0.0, 1.0));
            gl_FragColor = vec4(finalColor, base.a);
        }
    `
};
