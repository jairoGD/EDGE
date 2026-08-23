import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const MOSAIC_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        tSelectedDepth: { value: null },
        tSceneDepth: { value: null },
        resolution: { value: { x: 1, y: 1 } },
        pixelSize: { value: 16.0 },
        opacity: { value: 1.0 },
        hasMaterialFilter: { value: 0.0 },
        respectOcclusion: { value: 1.0 },
        occlusionBias: { value: 0.0000001 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tSelectedDepth;
        uniform sampler2D tSceneDepth;
        uniform vec2 resolution;
        uniform float pixelSize;
        uniform float opacity;
        uniform float hasMaterialFilter;
        uniform float respectOcclusion;
        uniform float occlusionBias;

        varying vec2 vUv;

        float hasDepthSurface(float rawDepth) {
            return 1.0 - step(0.999999, rawDepth);
        }

        float selectedSurfaceCoverage(vec2 uv) {
            float selectedDepth = texture2D(tSelectedDepth, uv).x;
            float coverage = hasDepthSurface(selectedDepth);
            if (respectOcclusion > 0.5) {
                float sceneDepth = texture2D(tSceneDepth, uv).x;
                float depthDifference = abs(selectedDepth - sceneDepth);
                float sameSurface = 1.0 - step(max(occlusionBias, 0.0000001), depthDifference);
                coverage *= sameSurface;
            }
            return coverage;
        }

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec2 safeResolution = max(resolution, vec2(1.0));
            float safePixelSize = max(1.0, pixelSize);
            vec2 cellSize = vec2(safePixelSize) / safeResolution;
            vec2 pixelUv = (floor(vUv / cellSize) + 0.5) * cellSize;
            vec2 halfTexel = 0.5 / safeResolution;
            pixelUv = clamp(pixelUv, halfTexel, vec2(1.0) - halfTexel);

            vec3 mosaicColor = texture2D(tDiffuse, pixelUv).rgb;
            float coverage = hasMaterialFilter > 0.5
                ? selectedSurfaceCoverage(vUv)
                : 1.0;
            float mixAmount = clamp(opacity, 0.0, 1.0) * coverage;
            gl_FragColor = vec4(mix(base.rgb, mosaicColor, mixAmount), base.a);
        }
    `
};
