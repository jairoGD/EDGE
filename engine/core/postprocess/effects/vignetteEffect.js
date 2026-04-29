import { clampNumber } from './shared.js';

export const vignettePostProcessEffect = {
    id: 'vinheta',
    label: 'Vinheta',
    aliases: ['vignette'],
    order: 20,
    defaults: {
        vignetteOffset: 1.2,
        vignetteDarkness: 1.2
    },
    fields: [
        { key: 'vignetteOffset', label: 'Offset', type: 'number', min: 0.1, max: 4, step: 0.05, decimals: 2 },
        { key: 'vignetteDarkness', label: 'Darkness', type: 'number', min: 0, max: 3, step: 0.05, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        return {
            vignetteOffset: clampNumber(source.vignetteOffset, 1.2, 0.1, 4),
            vignetteDarkness: clampNumber(source.vignetteDarkness, 1.2, 0, 3)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.vignette) return null;

        if (!engine.postProcessVignettePass) {
            engine.postProcessVignettePass = new ShaderPass(shaders.vignette);
        }
        const pass = engine.postProcessVignettePass;
        if (pass.uniforms && pass.uniforms.offset) {
            pass.uniforms.offset.value = clampNumber(config.vignetteOffset, 1.2, 0.1, 4);
        }
        if (pass.uniforms && pass.uniforms.darkness) {
            pass.uniforms.darkness.value = clampNumber(config.vignetteDarkness, 1.2, 0, 3);
        }
        return pass;
    }
};
