import * as THREE from 'three';
import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const SOLID_COLOR_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        filterColor: { value: new THREE.Color('#ff8800') },
        opacity: { value: 0.3 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform vec3 filterColor;
uniform float opacity;
varying vec2 vUv;
void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    color.rgb = mix(color.rgb, filterColor, clamp(opacity, 0.0, 1.0));
    gl_FragColor = color;
}`
};
