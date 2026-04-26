import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const VIGNETTE_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        offset: { value: 1.2 },
        darkness: { value: 1.2 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform float offset;
uniform float darkness;
varying vec2 vUv;
void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    vec2 centered = (vUv - vec2(0.5)) * max(offset, 0.0001);
    float dist = dot(centered, centered) * 2.0;
    float vignette = smoothstep(0.2, 1.0, dist);
    color.rgb *= (1.0 - clamp(vignette * darkness, 0.0, 1.0));
    gl_FragColor = color;
}`
};
