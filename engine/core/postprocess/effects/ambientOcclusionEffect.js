import { clampNumber } from './shared.js';

const OUTPUTS = { combined: 0, ao: 1, normal: 2 };
const BLEND_MODES = { multiply: 0, overlay: 1, 'color-burn': 2, 'linear-burn': 3, darken: 4, 'soft-light': 5, screen: 6 };

function syncSAOCamera(pass, camera) {
    if (!pass || !camera) return;
    pass.camera = camera;
    // SAOShader divides scale by cameraFar. Keep the visible strength stable as far changes.
    pass.params.saoScale = pass.__edgeSAOScale * Math.max(0.01, Number(camera.far) || 100) / 100;
    const perspective = camera.isPerspectiveCamera ? 1 : 0;
    for (const material of [pass.saoMaterial, pass.vBlurMaterial, pass.hBlurMaterial]) {
        if (material?.defines?.PERSPECTIVE_CAMERA !== perspective) {
            material.defines.PERSPECTIVE_CAMERA = perspective;
            material.needsUpdate = true;
        }
    }
    pass.saoMaterial?.uniforms?.cameraProjectionMatrix?.value?.copy(camera.projectionMatrix);
    pass.saoMaterial?.uniforms?.cameraInverseProjectionMatrix?.value?.copy(camera.projectionMatrixInverse);
}

export const ambientOcclusionPostProcessEffect = {
    id: 'ambient occlusion',
    label: 'Ambient Occlusion',
    aliases: ['ao'],
    order: 10,
    defaults: {
        saoOutput: 'combined',
        saoBias: 0.8,
        saoIntensity: 0.1,
        saoScale: 4,
        saoKernelRadius: 24,
        saoMinResolution: 0,
        saoBlur: true,
        saoBlurRadius: 8,
        saoBlurStdDev: 4,
        saoBlurDepthCutoff: 0.01,
        saoBlendMode: 'multiply',
        saoColor: '#000000',
        saoInvert: false,
        saoMaterialNames: '',
        saoMaterialNameList: []
    },
    fields: [
        { key: 'saoOutput', label: 'Output', type: 'select', options: [
            { value: 'combined', label: 'Combined' },
            { value: 'ao', label: 'SAO Only' },
            { value: 'normal', label: 'Normals' }
        ] },
        { key: 'saoBias', label: 'Bias', type: 'number', min: -1, max: 1, step: 0.01, decimals: 2 },
        { key: 'saoIntensity', label: 'Intensity', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        { key: 'saoScale', label: 'Scale', type: 'number', min: 0, max: 10, step: 0.1, decimals: 2 },
        { key: 'saoKernelRadius', label: 'Kernel Radius', type: 'number', min: 1, max: 100, step: 1, decimals: 0 },
        { key: 'saoMinResolution', label: 'Min Resolution', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        { key: 'saoBlur', label: 'Blur', type: 'checkbox' },
        { key: 'saoBlurRadius', label: 'Blur Radius', type: 'number', min: 0, max: 200, step: 1, decimals: 0 },
        { key: 'saoBlurStdDev', label: 'Blur Std Dev', type: 'number', min: 0.5, max: 150, step: 0.5, decimals: 1 },
        { key: 'saoBlurDepthCutoff', label: 'Depth Cutoff', type: 'number', min: 0, max: 0.1, step: 0.001, decimals: 3 },
        { key: 'saoBlendMode', label: 'Blend Mode', type: 'select', options: [
            { value: 'multiply', label: 'Multiply' },
            { value: 'overlay', label: 'Overlay' },
            { value: 'color-burn', label: 'Color Burn' },
            { value: 'linear-burn', label: 'Linear Burn' },
            { value: 'darken', label: 'Darken' },
            { value: 'soft-light', label: 'Soft Light' },
            { value: 'screen', label: 'Screen' }
        ] },
        { key: 'saoColor', label: 'AO Color', type: 'color' },
        { key: 'saoInvert', label: 'Invert Materials', type: 'checkbox' },
        {
            key: 'saoMaterialNames', label: 'Material Names', type: 'textarea', rows: 2,
            placeholder: 'BodyMat, WeaponMat',
            help: 'Type material names directly; UUID is optional.',
            eyedrop: 'material', picker: 'material'
        }
    ],
    normalizeConfig(source = {}, helpers = {}) {
        const output = String(source.saoOutput || 'combined').toLowerCase();
        const blendMode = String(source.saoBlendMode || 'multiply').toLowerCase();
        const rawColor = String(source.saoColor || '#000000').trim().toLowerCase();
        const color = /^#[0-9a-f]{6}$/.test(rawColor) ? rawColor : '#000000';
        const normalizeNameList = typeof helpers.normalizeNameList === 'function'
            ? helpers.normalizeNameList
            : (value) => Array.isArray(value)
                ? value.map((name) => String(name || '').trim()).filter(Boolean)
                : String(value || '').split(/[\n,;]+/).map((name) => name.trim()).filter(Boolean);
        const namesSource = Object.prototype.hasOwnProperty.call(source, 'saoMaterialNames')
            ? source.saoMaterialNames : source.saoMaterialNameList;
        const materialNames = normalizeNameList(namesSource);
        return {
            saoOutput: Object.prototype.hasOwnProperty.call(OUTPUTS, output) ? output : 'combined',
            saoBias: clampNumber(source.saoBias, 0.8, -1, 1),
            saoIntensity: clampNumber(source.saoIntensity, 0.1, 0, 1),
            saoScale: clampNumber(source.saoScale, 4, 0, 10),
            saoKernelRadius: clampNumber(source.saoKernelRadius, 24, 1, 100),
            saoMinResolution: clampNumber(source.saoMinResolution, 0, 0, 1),
            saoBlur: source.saoBlur !== false,
            saoBlurRadius: Math.round(clampNumber(source.saoBlurRadius, 8, 0, 200)),
            saoBlurStdDev: clampNumber(source.saoBlurStdDev, 4, 0.5, 150),
            saoBlurDepthCutoff: clampNumber(source.saoBlurDepthCutoff, 0.01, 0, 0.1),
            saoBlendMode: Object.prototype.hasOwnProperty.call(BLEND_MODES, blendMode) ? blendMode : 'multiply',
            saoColor: color,
            saoInvert: !!source.saoInvert,
            saoMaterialNameList: materialNames,
            saoMaterialNames: materialNames.join(', ')
        };
    },
    apply(engine, config = {}, runtime = {}) {
        const { SAOPass } = runtime;
        if (!SAOPass) return null;

        const { width, height } = engine._getPostProcessViewportSize();
        if (!engine.postProcessSAOPass) {
            engine.postProcessSAOPass = new SAOPass(engine.scene, engine.camera);
        }
        const pass = engine.postProcessSAOPass;
        pass.scene = engine.scene;
        pass.setSize(width, height);

        const normalized = this.normalizeConfig(config);
        pass.__edgeSAOScale = normalized.saoScale;
        syncSAOCamera(pass, engine.camera);
        pass.params.output = OUTPUTS[normalized.saoOutput];
        for (const key of [
            'saoBias', 'saoIntensity', 'saoKernelRadius', 'saoMinResolution',
            'saoBlur', 'saoBlurRadius', 'saoBlurStdDev', 'saoBlurDepthCutoff'
        ]) pass.params[key] = normalized[key];
        const uniforms = pass.compositeMaterial?.uniforms;
        if (uniforms) {
            uniforms.blendMode.value = BLEND_MODES[normalized.saoBlendMode];
            uniforms.aoColor.value.set(normalized.saoColor);
        }
        return pass;
    },
    updatePerFrame(engine, config = {}) {
        const pass = engine.postProcessSAOPass;
        syncSAOCamera(pass, engine.camera);
        const uniforms = pass?.compositeMaterial?.uniforms;
        if (!uniforms) return;
        const names = Array.isArray(config.saoMaterialNameList) ? config.saoMaterialNameList : [];
        const selectedDepth = names.length > 0 && typeof engine._renderPostProcessAODepthTexture === 'function'
            ? engine._renderPostProcessAODepthTexture({
                depthSlot: 'sao-selected', materialNames: names,
                invertMaterialFilter: config.saoInvert === true,
                excludeHelpers: true, onlyMeshes: true,
                useTransparentAlphaMask: true, transparentAlphaThreshold: 0.5
            }) : null;
        uniforms.tSelectedDepth.value = selectedDepth;
        uniforms.hasMaterialFilter.value = selectedDepth ? 1 : 0;
    }
};
