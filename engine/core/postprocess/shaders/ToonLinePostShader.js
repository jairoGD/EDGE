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

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec2 safeResolution = max(resolution, vec2(1.0));
            vec2 texel = vec2(max(1.0, lineThickness)) / safeResolution;

            vec3 n0 = readNormal(vUv);
            vec3 nR = readNormal(vUv + vec2(texel.x, 0.0));
            vec3 nL = readNormal(vUv - vec2(texel.x, 0.0));
            vec3 nU = readNormal(vUv + vec2(0.0, texel.y));
            vec3 nD = readNormal(vUv - vec2(0.0, texel.y));

            vec3 nBlur = (nR + nL + nU + nD) * 0.25;
            float normalEdge = length(n0 - nBlur) * normalSensitivity;

            float d0 = readSelectedDepthLinear(vUv);
            float dR = readSelectedDepthLinear(vUv + vec2(texel.x, 0.0));
            float dL = readSelectedDepthLinear(vUv - vec2(texel.x, 0.0));
            float dU = readSelectedDepthLinear(vUv + vec2(0.0, texel.y));
            float dD = readSelectedDepthLinear(vUv - vec2(0.0, texel.y));

            float depthEdge = (abs(d0 - dR) + abs(d0 - dL) + abs(d0 - dU) + abs(d0 - dD)) * 0.25;
            depthEdge = depthEdge * depthSensitivity;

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
