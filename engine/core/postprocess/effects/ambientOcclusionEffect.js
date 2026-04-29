import { clampNumber } from './shared.js';

export const ambientOcclusionPostProcessEffect = {
    id: 'ambient occlusion',
    label: 'Ambient Occlusion',
    aliases: ['ao'],
    order: 10,
    defaults: {
        aoRadius: 4.0,
        aoIntensity: 1.0,
        aoDistanceFalloff: 1.0
    },
    fields: [
        { key: 'aoRadius', label: 'AO Radius', type: 'number', min: 0.1, max: 32, step: 0.1, decimals: 2 },
        { key: 'aoIntensity', label: 'AO Intensity', type: 'number', min: 0, max: 5, step: 0.05, decimals: 2 },
        { key: 'aoDistanceFalloff', label: 'AO Falloff', type: 'number', min: 0.01, max: 10, step: 0.05, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        return {
            aoRadius: clampNumber(source.aoRadius, 4.0, 0.1, 32),
            aoIntensity: clampNumber(source.aoIntensity, 1.0, 0, 5),
            aoDistanceFalloff: clampNumber(source.aoDistanceFalloff, 1.0, 0.01, 10)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { width, height } = engine._getPostProcessViewportSize();
        const { N8AOPass } = runtime;
        if (!N8AOPass) return null;

        if (!engine.postProcessGTAOPass) {
            engine.postProcessGTAOPass = new N8AOPass(engine.scene, engine.camera, width, height);
        }
        const pass = engine.postProcessGTAOPass;

        if ('scene' in pass) pass.scene = engine.scene;
        if ('camera' in pass) pass.camera = engine.camera;
        if (typeof pass.setSize === 'function') pass.setSize(width, height);
        if ('clear' in pass) pass.clear = true;

        if (!pass.__EDGEN8AOQualityInit && typeof pass.setQualityMode === 'function') {
            pass.setQualityMode('Performance');
            pass.__EDGEN8AOQualityInit = true;
        }

        if (pass.configuration) {
            pass.configuration.gammaCorrection = false;
            pass.configuration.screenSpaceRadius = false;
            pass.configuration.aoRadius = clampNumber(config.aoRadius, 4.0, 0.1, 32);
            pass.configuration.intensity = clampNumber(config.aoIntensity, 1.0, 0, 5);
            pass.configuration.distanceFalloff = clampNumber(config.aoDistanceFalloff, 1.0, 0.01, 10);
            pass.configuration.denoiseIterations = 1;
            pass.configuration.halfRes = true;
            pass.configuration.depthAwareUpsampling = true;
            pass.configuration.renderMode = 0;
        }
        if (pass.configuration && pass instanceof N8AOPass) {
            pass.configuration.autoRenderBeauty = true;
        }

        if (!pass.__EDGEN8AOTransparencyInit) {
            if (typeof pass.detectTransparency === 'function') pass.detectTransparency();
            if ('autoDetectTransparency' in pass) pass.autoDetectTransparency = false;
            pass.__EDGEN8AOTransparencyInit = true;
        }

        if (typeof pass.setDisplayMode === 'function') {
            pass.setDisplayMode('Combined');
        }

        if (typeof engine._ensureGTAOAlphaCutoutSupport === 'function') {
            engine._ensureGTAOAlphaCutoutSupport(pass);
        }

        return pass;
    }
};
