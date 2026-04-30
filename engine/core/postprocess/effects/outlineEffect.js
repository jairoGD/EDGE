import * as THREE from 'three';
import { clampNumber } from './shared.js';

export const outlinePostProcessEffect = {
    id: 'outline',
    label: 'Outline',
    aliases: [],
    order: 40,
    defaults: {
        outlineColor: '#ffffff',
        outlineStrength: 3.0,
        outlineThickness: 1.0,
        outlinePulseSpeed: 0.0,
        outlineObjects: '',
        outlineObjectNames: []
    },
    fields: [
        { key: 'outlineColor', label: 'Color', type: 'color' },
        { key: 'outlineStrength', label: 'Strength', type: 'number', min: 0, max: 20, step: 0.1, decimals: 2 },
        { key: 'outlineThickness', label: 'Thickness', type: 'number', min: 0, max: 8, step: 0.1, decimals: 2 },
        { key: 'outlinePulseSpeed', label: 'Pulse Speed', type: 'number', min: 0, max: 10, step: 0.1, decimals: 2 },
        { key: 'outlineObjects', label: 'Object Names', type: 'textarea', rows: 2, placeholder: 'Player, Enemy01' }
    ],
    normalizeConfig(source = {}, helpers = {}) {
        const normalizeNameList = typeof helpers.normalizeNameList === 'function'
            ? helpers.normalizeNameList
            : (value) => Array.isArray(value) ? value : [];
        const outlineObjectNames = normalizeNameList(
            source.outlineObjectNames !== undefined ? source.outlineObjectNames : source.outlineObjects
        );
        let outlineColor = '#ffffff';
        try {
            outlineColor = `#${new THREE.Color(source.outlineColor ?? '#ffffff').getHexString()}`;
        } catch (_error) {
            outlineColor = '#ffffff';
        }
        return {
            outlineColor,
            outlineStrength: clampNumber(source.outlineStrength, 3.0, 0, 20),
            outlineThickness: clampNumber(source.outlineThickness, 1.0, 0, 8),
            outlinePulseSpeed: clampNumber(source.outlinePulseSpeed, 0.0, 0, 10),
            outlineObjectNames,
            outlineObjects: outlineObjectNames.join(', ')
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { OutlinePass } = runtime;
        if (!OutlinePass) return null;

        const { width, height } = engine._getPostProcessViewportSize();
        if (!engine.postProcessOutlinePass) {
            engine.postProcessOutlinePass = new OutlinePass(new THREE.Vector2(width, height), engine.scene, engine.camera);
        }
        const pass = engine.postProcessOutlinePass;
        if ('renderScene' in pass) pass.renderScene = engine.scene;
        if ('renderCamera' in pass) pass.renderCamera = engine.camera;
        if (typeof pass.setSize === 'function') pass.setSize(width, height);
        if ('edgeStrength' in pass) pass.edgeStrength = clampNumber(config.outlineStrength, 3.0, 0, 20);
        if ('edgeThickness' in pass) pass.edgeThickness = clampNumber(config.outlineThickness, 1.0, 0, 8);
        if ('pulsePeriod' in pass) pass.pulsePeriod = clampNumber(config.outlinePulseSpeed, 0.0, 0, 10);

        const outlineColor = new THREE.Color(config.outlineColor ?? '#ffffff');
        if (pass.visibleEdgeColor && typeof pass.visibleEdgeColor.copy === 'function') {
            pass.visibleEdgeColor.copy(outlineColor);
        }
        if (pass.hiddenEdgeColor && typeof pass.hiddenEdgeColor.copy === 'function') {
            pass.hiddenEdgeColor.copy(outlineColor);
        }

        if (typeof engine._refreshOutlineSelection === 'function') {
            engine._refreshOutlineSelection();
        }
        return pass;
    }
};
