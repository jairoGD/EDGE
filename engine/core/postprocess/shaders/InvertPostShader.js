import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const INVERT_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        strength: { value: 1.0 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform float strength;
varying vec2 vUv;
void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    vec3 inverted = vec3(1.0) - color.rgb;
    color.rgb = mix(color.rgb, inverted, clamp(strength, 0.0, 1.0));
    gl_FragColor = color;
}`
};
