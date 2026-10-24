import { FULLSCREEN_POST_VERTEX_SHADER } from './FullscreenPostVertexShader.js';

export const COLOR_ADJUSTMENTS_POST_SHADER = {
    uniforms: {
        tDiffuse: { value: null },
        brightness: { value: 0 },
        contrast: { value: 1 },
        saturation: { value: 1 },
        exposure: { value: 0 },
        gamma: { value: 1 }
    },
    vertexShader: FULLSCREEN_POST_VERTEX_SHADER,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform float brightness;
uniform float contrast;
uniform float saturation;
uniform float exposure;
uniform float gamma;
varying vec2 vUv;
void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    vec3 adjusted = color.rgb * exp2(exposure);
    adjusted += brightness;
    adjusted = (adjusted - 0.5) * contrast + 0.5;
    float luminance = dot(adjusted, vec3(0.2126, 0.7152, 0.0722));
    adjusted = mix(vec3(luminance), adjusted, saturation);
    adjusted = pow(max(adjusted, vec3(0.0)), vec3(1.0 / gamma));
    gl_FragColor = vec4(adjusted, color.a);
}`
};
