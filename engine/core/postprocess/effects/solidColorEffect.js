import * as THREE from 'three';
import { clampNumber } from './shared.js';

export const solidColorPostProcessEffect = {
    id: 'solid color',
    label: 'Solid Color',
    aliases: ['solid', 'color'],
    order: 60,
    defaults: {
        solidColor: '#ff8800',
        solidOpacity: 0.3
    },
    fields: [
        { key: 'solidColor', label: 'Color', type: 'color' },
        { key: 'solidOpacity', label: 'Opacity', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        let solidColor = '#ff8800';
        try {
            solidColor = `#${new THREE.Color(source.solidColor ?? '#ff8800').getHexString()}`;
        } catch (_error) {
            solidColor = '#ff8800';
        }
        return {
            solidColor,
            solidOpacity: clampNumber(source.solidOpacity, 0.3, 0, 1)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.solidColor) return null;

        if (!engine.postProcessSolidColorPass) {
            engine.postProcessSolidColorPass = new ShaderPass(shaders.solidColor);
        }
        const pass = engine.postProcessSolidColorPass;
        if (pass.uniforms && pass.uniforms.filterColor && pass.uniforms.filterColor.value) {
            pass.uniforms.filterColor.value.copy(new THREE.Color(config.solidColor ?? '#ff8800'));
        }
        if (pass.uniforms && pass.uniforms.opacity) {
            pass.uniforms.opacity.value = clampNumber(config.solidOpacity, 0.3, 0, 1);
        }
        return pass;
    }
};
