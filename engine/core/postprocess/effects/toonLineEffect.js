import { clampNumber } from './shared.js';
import * as THREE from 'three';

export const toonLinePostProcessEffect = {
    id: 'toon line',
    label: 'Toon Line',
    aliases: ['lineart', 'toonline'],
    order: 45,
    defaults: {
        toonLineStrength: 1.0,
        toonLineThickness: 1.0,
        toonLineColor: '#000000',
        toonLineNormalSensitivity: 2.0,
        toonLineDepthSensitivity: 1.5,
        toonLineBufferScale: 1.0,
        toonLineSampleQuality: 2.0,
        toonLineMixAmount: 1.0,
        toonLineInvert: false,
        toonLineSuppressFilteredBoundaries: true,
        toonLineRespectOcclusion: true,
        toonLineMaterialNames: '',
        toonLineMaterialNameList: []
    },
    fields: [
        { key: 'toonLineStrength', label: 'Line Strength', type: 'number', min: 0, max: 4, step: 0.05, decimals: 2 },
        { key: 'toonLineThickness', label: 'Line Thickness', type: 'number', min: 0.5, max: 4, step: 0.1, decimals: 2 },
        { key: 'toonLineColor', label: 'Line Color', type: 'color' },
        { key: 'toonLineNormalSensitivity', label: 'Normal Sens.', type: 'number', min: 0, max: 8, step: 0.05, decimals: 2 },
        { key: 'toonLineDepthSensitivity', label: 'Depth Sens.', type: 'number', min: 0, max: 8, step: 0.05, decimals: 2 },
        { key: 'toonLineBufferScale', label: 'Buffer Scale', type: 'number', min: 0.25, max: 1, step: 0.05, decimals: 2 },
        { key: 'toonLineSampleQuality', label: 'Samples', type: 'number', min: 1, max: 3, step: 1, decimals: 0 },
        { key: 'toonLineMixAmount', label: 'Multiply Mix', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        { key: 'toonLineInvert', label: 'Invert Materials', type: 'checkbox' },
        { key: 'toonLineSuppressFilteredBoundaries', label: 'Suppress Filter Borders', type: 'checkbox' },
        { key: 'toonLineRespectOcclusion', label: 'Respect Occlusion', type: 'checkbox' },
        { key: 'toonLineMaterialNames', label: 'Material Names', type: 'textarea', rows: 2, placeholder: 'BodyMat, WeaponMat', eyedrop: 'material' }
    ],
    normalizeConfig(source = {}, helpers = {}) {
        const normalizeNameList = typeof helpers.normalizeNameList === 'function'
            ? helpers.normalizeNameList
            : (value) => {
                if (!value) return [];
                return String(value).split(/[\n,;]+/).map((name) => name.trim()).filter(Boolean);
            };
        const hasRawMaterialNames = Object.prototype.hasOwnProperty.call(source, 'toonLineMaterialNames');
        const materialNamesSource = hasRawMaterialNames
            ? source.toonLineMaterialNames
            : source.toonLineMaterialNameList;
        const materialNames = normalizeNameList(materialNamesSource);
        let toonLineColor = '#000000';
        try {
            toonLineColor = `#${new THREE.Color(source.toonLineColor ?? '#000000').getHexString()}`;
        } catch (_error) {
            toonLineColor = '#000000';
        }
        return {
            toonLineStrength: clampNumber(source.toonLineStrength, 1.0, 0, 4),
            toonLineThickness: clampNumber(source.toonLineThickness, 1.0, 0.5, 4),
            toonLineColor,
            toonLineNormalSensitivity: clampNumber(source.toonLineNormalSensitivity, 2.0, 0, 8),
            toonLineDepthSensitivity: clampNumber(source.toonLineDepthSensitivity, 1.5, 0, 8),
            toonLineBufferScale: clampNumber(source.toonLineBufferScale, 1.0, 0.25, 1),
            toonLineSampleQuality: clampNumber(source.toonLineSampleQuality, 2.0, 1, 3),
            toonLineMixAmount: clampNumber(source.toonLineMixAmount, 1.0, 0, 1),
            toonLineInvert: !!source.toonLineInvert,
            toonLineSuppressFilteredBoundaries: source.toonLineSuppressFilteredBoundaries === undefined
                ? true
                : !!source.toonLineSuppressFilteredBoundaries,
            toonLineRespectOcclusion: source.toonLineRespectOcclusion === undefined ? true : !!source.toonLineRespectOcclusion,
            toonLineMaterialNameList: materialNames,
            toonLineMaterialNames: materialNames.join(', ')
        };
    },
    updatePerFrame(engine, config = {}) {
        const pass = engine && engine.postProcessToonLinePass;
        if (!pass || !pass.uniforms) return;

        if (pass.uniforms.nearPlane) pass.uniforms.nearPlane.value = Number(engine.camera && engine.camera.near) || 0.01;
        if (pass.uniforms.farPlane) pass.uniforms.farPlane.value = Number(engine.camera && engine.camera.far) || 1000.0;

        const viewport = engine._getPostProcessViewportSize();
        const bufferScale = clampNumber(config.toonLineBufferScale, 1.0, 0.25, 1);
        const bufferWidth = Math.max(1, Math.floor(viewport.width * bufferScale));
        const bufferHeight = Math.max(1, Math.floor(viewport.height * bufferScale));
        if (pass.uniforms.resolution) {
            if (!pass.uniforms.resolution.value || typeof pass.uniforms.resolution.value !== 'object') {
                pass.uniforms.resolution.value = { x: bufferWidth, y: bufferHeight };
            }
            if (typeof pass.uniforms.resolution.value.set === 'function') {
                pass.uniforms.resolution.value.set(bufferWidth, bufferHeight);
            } else {
                pass.uniforms.resolution.value.x = bufferWidth;
                pass.uniforms.resolution.value.y = bufferHeight;
            }
        }

        if (pass.uniforms.lineStrength) pass.uniforms.lineStrength.value = clampNumber(config.toonLineStrength, 1.0, 0, 4);
        if (pass.uniforms.lineThickness) pass.uniforms.lineThickness.value = clampNumber(config.toonLineThickness, 1.0, 0.5, 4);
        if (pass.uniforms.lineColor) {
            if (!pass.uniforms.lineColor.value || typeof pass.uniforms.lineColor.value.copy !== 'function') {
                pass.uniforms.lineColor.value = new THREE.Color(0x000000);
            }
            try {
                pass.uniforms.lineColor.value.copy(new THREE.Color(config.toonLineColor || '#000000'));
            } catch (_error) {
                pass.uniforms.lineColor.value.copy(new THREE.Color(0x000000));
            }
        }
        if (pass.uniforms.normalSensitivity) pass.uniforms.normalSensitivity.value = clampNumber(config.toonLineNormalSensitivity, 2.0, 0, 8);
        if (pass.uniforms.depthSensitivity) pass.uniforms.depthSensitivity.value = clampNumber(config.toonLineDepthSensitivity, 1.5, 0, 8);
        if (pass.uniforms.sampleQuality) pass.uniforms.sampleQuality.value = clampNumber(config.toonLineSampleQuality, 2.0, 1, 3);
        if (pass.uniforms.mixAmount) pass.uniforms.mixAmount.value = clampNumber(config.toonLineMixAmount, 1.0, 0, 1);
        if (pass.uniforms.suppressFilteredBoundaries) {
            pass.uniforms.suppressFilteredBoundaries.value = config.toonLineSuppressFilteredBoundaries === false ? 0.0 : 1.0;
        }
        if (pass.uniforms.respectOcclusion) pass.uniforms.respectOcclusion.value = config.toonLineRespectOcclusion === false ? 0.0 : 1.0;
        if (pass.uniforms.occlusionBias) pass.uniforms.occlusionBias.value = 0.0000001;

        const materialNames = Array.isArray(config.toonLineMaterialNameList)
            ? config.toonLineMaterialNameList
            : [];
        const selectedCaptureOptions = {
            excludeHelpers: true,
            materialNames,
            invertMaterialFilter: config.toonLineInvert === true && materialNames.length > 0,
            onlyMeshes: true,
            renderScale: bufferScale,
            useTransparentAlphaMask: true,
            transparentAlphaThreshold: 0.5
        };
        const sceneCaptureOptions = {
            excludeHelpers: true,
            onlyMeshes: true,
            renderScale: bufferScale,
            useTransparentAlphaMask: true,
            transparentAlphaThreshold: 0.5
        };

        if (typeof engine._renderPostProcessNormalTexture === 'function' && pass.uniforms.tNormals) {
            pass.uniforms.tNormals.value = engine._renderPostProcessNormalTexture(sceneCaptureOptions);
        }
        if (typeof engine._renderPostProcessAODepthTexture === 'function' && pass.uniforms.tDepth) {
            pass.uniforms.tDepth.value = engine._renderPostProcessAODepthTexture({
                ...selectedCaptureOptions,
                depthSlot: 'toon-line-selected'
            });
        }
        if (pass.uniforms.tSceneDepth && typeof engine._renderPostProcessAODepthTexture === 'function') {
            pass.uniforms.tSceneDepth.value = engine._renderPostProcessAODepthTexture({
                ...sceneCaptureOptions,
                depthSlot: 'toon-line-scene',
            });
        }
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.toonLine) return null;

        if (!engine.postProcessToonLinePass) {
            engine.postProcessToonLinePass = new ShaderPass(shaders.toonLine);
        }

        const pass = engine.postProcessToonLinePass;
        if (!pass.uniforms) return pass;

        this.updatePerFrame(engine, config);

        return pass;
    }
};
