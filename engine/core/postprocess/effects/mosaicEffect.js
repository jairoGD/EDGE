import { clampNumber } from './shared.js';

export const mosaicPostProcessEffect = {
    id: 'mosaic',
    label: 'Mosaic',
    aliases: ['pixelate', 'pixelation', 'pixel mosaic', 'censor'],
    order: 47,
    defaults: {
        mosaicPixelSize: 16,
        mosaicOpacity: 1.0,
        mosaicCaptureInterval: 1,
        mosaicTransparentDetail: true,
        mosaicBufferScale: 1.0,
        mosaicFisheyeSync: true,
        mosaicFisheyeResolution: 256,
        mosaicFisheyeCaptureInterval: 2,
        mosaicInvert: false,
        mosaicRespectOcclusion: true,
        mosaicMaterialNames: '',
        mosaicMaterialNameList: []
    },
    fields: [
        { key: 'mosaicPixelSize', label: 'Pixel Size', type: 'number', min: 1, max: 256, step: 1, decimals: 0 },
        { key: 'mosaicOpacity', label: 'Opacity', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        {
            key: 'mosaicCaptureInterval',
            label: 'Mask Refresh',
            type: 'select',
            options: [
                { value: 1, label: 'Every Frame' },
                { value: 2, label: 'Every 2 Frames' },
                { value: 3, label: 'Every 3 Frames' },
                { value: 4, label: 'Every 4 Frames' }
            ]
        },
        { key: 'mosaicTransparentDetail', label: 'Transparent Detail', type: 'checkbox' },
        { key: 'mosaicBufferScale', label: 'Mask Buffer Scale', type: 'number', min: 0.25, max: 1, step: 0.05, decimals: 2 },
        { key: 'mosaicFisheyeSync', label: 'Fisheye Sync', type: 'checkbox' },
        {
            key: 'mosaicFisheyeResolution',
            label: 'Fisheye Quality',
            type: 'select',
            options: [
                { value: 64, label: '64 (Fastest)' },
                { value: 128, label: '128 (Fast)' },
                { value: 256, label: '256 (Balanced)' },
                { value: 512, label: '512 (High)' },
                { value: 1024, label: '1024 (Ultra)' }
            ]
        },
        {
            key: 'mosaicFisheyeCaptureInterval',
            label: 'Fisheye Refresh',
            type: 'select',
            options: [
                { value: 1, label: 'Every Frame' },
                { value: 2, label: 'Every 2 Frames' },
                { value: 3, label: 'Every 3 Frames' },
                { value: 4, label: 'Every 4 Frames' },
                { value: 6, label: 'Every 6 Frames' },
                { value: 8, label: 'Every 8 Frames' }
            ]
        },
        { key: 'mosaicInvert', label: 'Invert Materials', type: 'checkbox' },
        { key: 'mosaicRespectOcclusion', label: 'Respect Occlusion', type: 'checkbox' },
        {
            key: 'mosaicMaterialNames',
            label: 'Material Names',
            type: 'textarea',
            rows: 2,
            placeholder: 'BodyMat, WeaponMat',
            help: 'Type material names directly; UUID is optional.',
            eyedrop: 'material',
            picker: 'material'
        }
    ],
    normalizeConfig(source = {}, helpers = {}) {
        const normalizeNameList = typeof helpers.normalizeNameList === 'function'
            ? helpers.normalizeNameList
            : (value) => {
                if (!value) return [];
                return String(value).split(/[\n,;]+/).map((name) => name.trim()).filter(Boolean);
            };
        const hasRawMaterialNames = Object.prototype.hasOwnProperty.call(source, 'mosaicMaterialNames');
        const materialNamesSource = hasRawMaterialNames
            ? source.mosaicMaterialNames
            : source.mosaicMaterialNameList;
        const materialNames = normalizeNameList(materialNamesSource);

        return {
            mosaicPixelSize: Math.round(clampNumber(source.mosaicPixelSize, 16, 1, 256)),
            mosaicOpacity: clampNumber(source.mosaicOpacity, 1.0, 0, 1),
            mosaicCaptureInterval: Math.round(clampNumber(source.mosaicCaptureInterval, 1, 1, 4)),
            mosaicTransparentDetail: source.mosaicTransparentDetail === undefined
                ? true
                : !!source.mosaicTransparentDetail,
            mosaicBufferScale: clampNumber(source.mosaicBufferScale, 1.0, 0.25, 1),
            mosaicFisheyeSync: source.mosaicFisheyeSync === undefined ? true : !!source.mosaicFisheyeSync,
            mosaicFisheyeResolution: Math.pow(2, Math.round(Math.log2(
                clampNumber(source.mosaicFisheyeResolution, 256, 64, 1024)
            ))),
            mosaicFisheyeCaptureInterval: Math.round(clampNumber(
                source.mosaicFisheyeCaptureInterval,
                2,
                1,
                8
            )),
            mosaicInvert: !!source.mosaicInvert,
            mosaicRespectOcclusion: source.mosaicRespectOcclusion === undefined
                ? true
                : !!source.mosaicRespectOcclusion,
            mosaicMaterialNameList: materialNames,
            mosaicMaterialNames: materialNames.join(', ')
        };
    },
    updatePerFrame(engine, config = {}) {
        const pass = engine && engine.postProcessMosaicPass;
        if (!pass || !pass.uniforms) return;

        const viewport = engine._getPostProcessViewportSize();
        const width = Math.max(1, Math.floor(viewport.width));
        const height = Math.max(1, Math.floor(viewport.height));
        if (pass.uniforms.resolution) {
            if (!pass.uniforms.resolution.value || typeof pass.uniforms.resolution.value !== 'object') {
                pass.uniforms.resolution.value = { x: width, y: height };
            }
            if (typeof pass.uniforms.resolution.value.set === 'function') {
                pass.uniforms.resolution.value.set(width, height);
            } else {
                pass.uniforms.resolution.value.x = width;
                pass.uniforms.resolution.value.y = height;
            }
        }

        if (pass.uniforms.pixelSize) {
            pass.uniforms.pixelSize.value = Math.round(clampNumber(config.mosaicPixelSize, 16, 1, 256));
        }
        if (pass.uniforms.opacity) {
            pass.uniforms.opacity.value = clampNumber(config.mosaicOpacity, 1.0, 0, 1);
        }
        if (pass.uniforms.respectOcclusion) {
            pass.uniforms.respectOcclusion.value = config.mosaicRespectOcclusion === false ? 0.0 : 1.0;
        }
        if (pass.uniforms.occlusionBias) pass.uniforms.occlusionBias.value = 0.0000001;

        const materialNames = Array.isArray(config.mosaicMaterialNameList)
            ? config.mosaicMaterialNameList
            : [];
        const hasMaterialFilter = materialNames.length > 0;
        if (pass.uniforms.hasMaterialFilter) {
            pass.uniforms.hasMaterialFilter.value = hasMaterialFilter ? 1.0 : 0.0;
        }

        if (!hasMaterialFilter) {
            if (pass.__edgeMosaicCaptureState) {
                pass.__edgeMosaicCaptureState.signature = '';
                pass.__edgeMosaicCaptureState.framesUntilRefresh = 0;
            }
            return;
        }

        const bufferScale = clampNumber(config.mosaicBufferScale, 1.0, 0.25, 1);
        const fisheyeCameraObject = config.mosaicFisheyeSync !== false
            && typeof engine._getActiveFisheyeCameraObject === 'function'
            ? engine._getActiveFisheyeCameraObject()
            : null;
        const useFisheyeSync = !!(
            fisheyeCameraObject
            && typeof engine._renderPostProcessFisheyeMaterialMask === 'function'
        );
        const fisheyeResolution = Math.pow(2, Math.round(Math.log2(
            clampNumber(config.mosaicFisheyeResolution, 256, 64, 1024)
        )));
        const captureInterval = useFisheyeSync
            ? Math.round(clampNumber(config.mosaicFisheyeCaptureInterval, 2, 1, 8))
            : Math.round(clampNumber(config.mosaicCaptureInterval, 1, 1, 4));
        const transparentDetail = config.mosaicTransparentDetail !== false;
        const invertMaterialFilter = config.mosaicInvert === true;
        const bufferWidth = Math.max(1, Math.floor(width * bufferScale));
        const bufferHeight = Math.max(1, Math.floor(height * bufferScale));
        const normalizedMaterialNames = materialNames
            .map((name) => String(name || '').trim().toLowerCase())
            .filter(Boolean);
        const captureSignature = [
            bufferWidth,
            bufferHeight,
            transparentDetail ? 1 : 0,
            captureInterval,
            useFisheyeSync ? 'fisheye' : 'perspective',
            useFisheyeSync ? fisheyeResolution : 0,
            invertMaterialFilter ? 1 : 0,
            normalizedMaterialNames.join('|')
        ].join(':');
        const captureState = pass.__edgeMosaicCaptureState || {
            signature: '',
            framesUntilRefresh: 0,
            sceneDepthTexture: null,
            selectedDepthTexture: null
        };
        pass.__edgeMosaicCaptureState = captureState;

        const shouldRefresh = captureState.signature !== captureSignature
            || captureState.framesUntilRefresh <= 0
            || !captureState.sceneDepthTexture
            || !captureState.selectedDepthTexture;

        if (shouldRefresh) {
            const commonCaptureOptions = {
                excludeHelpers: true,
                onlyMeshes: true,
                renderScale: bufferScale,
                useTransparentAlphaMask: transparentDetail,
                transparentAlphaThreshold: 0.5
            };
            let sceneDepthTexture = null;
            let selectedDepthTexture = null;
            if (useFisheyeSync) {
                const fisheyeMaskTexture = engine._renderPostProcessFisheyeMaterialMask({
                    ...commonCaptureOptions,
                    materialNames,
                    invertMaterialFilter,
                    respectOcclusion: config.mosaicRespectOcclusion !== false,
                    outputSlot: 'mosaic',
                    captureResolution: fisheyeResolution
                });
                sceneDepthTexture = fisheyeMaskTexture;
                selectedDepthTexture = fisheyeMaskTexture;
            } else if (typeof engine._renderPostProcessAODepthTexture === 'function') {
                sceneDepthTexture = engine._renderPostProcessAODepthTexture({
                    ...commonCaptureOptions,
                    depthSlot: 'mosaic-scene'
                });
                selectedDepthTexture = engine._renderPostProcessAODepthTexture({
                    ...commonCaptureOptions,
                    materialNames,
                    invertMaterialFilter,
                    depthSlot: 'mosaic-selected'
                });
            }
            if (sceneDepthTexture) captureState.sceneDepthTexture = sceneDepthTexture;
            if (selectedDepthTexture) captureState.selectedDepthTexture = selectedDepthTexture;
            captureState.signature = captureSignature;
            captureState.framesUntilRefresh = captureInterval - 1;
        } else if (!shouldRefresh) {
            captureState.framesUntilRefresh -= 1;
        }

        if (pass.uniforms.tSceneDepth && captureState.sceneDepthTexture) {
            pass.uniforms.tSceneDepth.value = captureState.sceneDepthTexture;
        }
        if (pass.uniforms.tSelectedDepth && captureState.selectedDepthTexture) {
            pass.uniforms.tSelectedDepth.value = captureState.selectedDepthTexture;
        }
    },
    apply(engine, config = {}, runtime = {}) {
        const { ShaderPass, shaders } = runtime;
        if (!ShaderPass || !shaders || !shaders.mosaic) return null;

        if (!engine.postProcessMosaicPass) {
            engine.postProcessMosaicPass = new ShaderPass(shaders.mosaic);
        }

        const pass = engine.postProcessMosaicPass;
        if (!pass.uniforms) return pass;

        this.updatePerFrame(engine, config);
        return pass;
    }
};
