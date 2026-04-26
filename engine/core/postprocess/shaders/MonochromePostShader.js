import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const MONOCHROME_POST_SHADER = {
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
    float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    color.rgb = mix(color.rgb, vec3(gray), clamp(strength, 0.0, 1.0));
    gl_FragColor = color;
}`
};
