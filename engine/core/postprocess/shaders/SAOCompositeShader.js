import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

// The AO texture is white where there is no occlusion. Tint only the darkening.
export const SAO_COMPOSITE_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        tAO: { value: null },
        tNormal: { value: null },
        tSceneDepth: { value: null },
        tSelectedDepth: { value: null },
        aoColor: { value: null },
        blendMode: { value: 0 },
        outputMode: { value: 0 },
        hasMaterialFilter: { value: 0 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tAO;
        uniform sampler2D tNormal;
        uniform highp sampler2D tSceneDepth;
        uniform highp sampler2D tSelectedDepth;
        uniform vec3 aoColor;
        uniform int blendMode;
        uniform int outputMode;
        uniform float hasMaterialFilter;
        varying vec2 vUv;

        vec3 overlayBlend(vec3 base, vec3 layer) {
            return mix(2.0 * base * layer,
                1.0 - 2.0 * (1.0 - base) * (1.0 - layer),
                step(vec3(0.5), base));
        }

        vec3 softLightBlend(vec3 base, vec3 layer) {
            vec3 dark = base - (1.0 - 2.0 * layer) * base * (1.0 - base);
            vec3 light = base + (2.0 * layer - 1.0) * (sqrt(base) - base);
            return mix(dark, light, step(vec3(0.5), layer));
        }

        vec3 blend(vec3 base, vec3 layer) {
            if (blendMode == 1) return overlayBlend(base, layer);
            if (blendMode == 2) return 1.0 - min(vec3(1.0), (1.0 - base) / max(layer, vec3(0.00001)));
            if (blendMode == 3) return max(vec3(0.0), base + layer - 1.0);
            if (blendMode == 4) return min(base, layer);
            if (blendMode == 5) return softLightBlend(base, layer);
            if (blendMode == 6) return 1.0 - (1.0 - base) * (1.0 - layer);
            return base * layer;
        }

        void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            float ao = clamp(texture2D(tAO, vUv).r, 0.0, 1.0);
            if (outputMode == 1) {
                gl_FragColor = vec4(vec3(ao), base.a);
                return;
            }
            if (outputMode == 2) {
                gl_FragColor = vec4(texture2D(tNormal, vUv).rgb, base.a);
                return;
            }

            float coverage = 1.0;
            if (hasMaterialFilter > 0.5) {
                float selectedDepth = texture2D(tSelectedDepth, vUv).r;
                float sceneDepth = texture2D(tSceneDepth, vUv).r;
                coverage = (1.0 - step(0.999999, selectedDepth))
                    * (1.0 - step(0.00001, abs(selectedDepth - sceneDepth)));
            }
            vec3 result = mix(base.rgb, blend(base.rgb, aoColor), (1.0 - ao) * coverage);
            gl_FragColor = vec4(result, base.a);
        }
    `
};
