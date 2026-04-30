import * as THREE from 'three';
import { clampNumber } from './shared.js';

export const bloomPostProcessEffect = {
    id: 'bloom',
    label: 'Bloom',
    aliases: [],
    order: 30,
    defaults: {
        bloomStrength: 1.2,
        bloomRadius: 0.2,
        bloomThreshold: 0.85
    },
    fields: [
        { key: 'bloomStrength', label: 'Strength', type: 'number', min: 0, max: 5, step: 0.05, decimals: 2 },
        { key: 'bloomRadius', label: 'Radius', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        { key: 'bloomThreshold', label: 'Threshold', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 }
    ],
    normalizeConfig(source = {}) {
        return {
            bloomStrength: clampNumber(source.bloomStrength, 1.2, 0, 5),
            bloomRadius: clampNumber(source.bloomRadius, 0.2, 0, 1),
            bloomThreshold: clampNumber(source.bloomThreshold, 0.85, 0, 1)
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { UnrealBloomPass } = runtime;
        if (!UnrealBloomPass) return null;

        const { width, height } = engine._getPostProcessViewportSize();
        if (!engine.postProcessBloomPass) {
            engine.postProcessBloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 1.2, 0.2, 0.85);
        }
        const pass = engine.postProcessBloomPass;
        if (typeof pass.setSize === 'function') pass.setSize(width, height);
        if ('strength' in pass) pass.strength = clampNumber(config.bloomStrength, 1.2, 0, 5);
        if ('radius' in pass) pass.radius = clampNumber(config.bloomRadius, 0.2, 0, 1);
        if ('threshold' in pass) pass.threshold = clampNumber(config.bloomThreshold, 0.85, 0, 1);
        return pass;
    }
};
