import { clampNumber } from './shared.js';

export const invertColorPostProcessEffect = {
    id: 'invert color',
    label: 'Invert Color',
    aliases: ['invert'],
    order: 70,
    defaults: {
        invertStrength: 1.0
    },
    fields: [
        { key: 'invertStrength', label: 'Strength', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        return {
            invertStrength: clampNumber(source.invertStrength, 1.0, 0, 1)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.invertColor) return null;

        if (!engine.postProcessInvertPass) {
            engine.postProcessInvertPass = new ShaderPass(shaders.invertColor);
        }
        const pass = engine.postProcessInvertPass;
        if (pass.uniforms && pass.uniforms.strength) {
            pass.uniforms.strength.value = clampNumber(config.invertStrength, 1.0, 0, 1);
        }
        return pass;
    }
};
