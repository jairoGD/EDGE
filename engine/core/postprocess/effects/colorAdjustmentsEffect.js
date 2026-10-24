import { clampNumber } from './shared.js';

const SETTINGS = [
    { key: 'brightness', label: 'Brightness', neutral: 0, min: -1, max: 1 },
    { key: 'contrast', label: 'Contrast', neutral: 1, min: 0, max: 2 },
    { key: 'saturation', label: 'Saturation', neutral: 1, min: 0, max: 2 },
    { key: 'exposure', label: 'Exposure', neutral: 0, min: -4, max: 4 },
    { key: 'gamma', label: 'Gamma', neutral: 1, min: 0.1, max: 3 }
];

export const colorAdjustmentsPostProcessEffect = {
    id: 'color adjustments',
    label: 'Color Adjustments',
    order: 55,
    defaults: Object.fromEntries(SETTINGS.map(({ key, neutral }) => [key, neutral])),
    fields: SETTINGS.map(({ key, label, min, max }) => ({
        key, label, type: 'slider', min, max, step: 0.01, decimals: 2
    })),
    normalizeConfig(source = {}) {
        return Object.fromEntries(SETTINGS.map(({ key, neutral, min, max }) => [
            key, clampNumber(source[key], neutral, min, max)
        ]));
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders?.colorAdjustments) return null;
        if (!engine.postProcessColorAdjustmentsPass) {
            engine.postProcessColorAdjustmentsPass = new ShaderPass(shaders.colorAdjustments);
        }
        const pass = engine.postProcessColorAdjustmentsPass;
        const values = this.normalizeConfig(config);
        SETTINGS.forEach(({ key }) => {
            if (pass.uniforms?.[key]) pass.uniforms[key].value = values[key];
        });
        return pass;
    }
};
