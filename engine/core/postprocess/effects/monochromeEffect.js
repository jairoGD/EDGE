import { clampNumber } from './shared.js';

export const monochromePostProcessEffect = {
    id: 'monochrome',
    label: 'Monochrome',
    aliases: ['grayscale'],
    order: 50,
    defaults: {
        monochromeStrength: 1.0
    },
    fields: [
        { key: 'monochromeStrength', label: 'Strength', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        return {
            monochromeStrength: clampNumber(source.monochromeStrength, 1.0, 0, 1)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.monochrome) return null;

        if (!engine.postProcessMonochromePass) {
            engine.postProcessMonochromePass = new ShaderPass(shaders.monochrome);
        }
        const pass = engine.postProcessMonochromePass;
        if (pass.uniforms && pass.uniforms.strength) {
            pass.uniforms.strength.value = clampNumber(config.monochromeStrength, 1.0, 0, 1);
        }
        return pass;
    }
};
