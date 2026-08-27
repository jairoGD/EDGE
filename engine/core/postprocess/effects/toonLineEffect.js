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
        toonLineEdgeMode: 'normal-depth',
        toonLineCaptureInterval: 1,
        toonLineTransparentDetail: true,
        toonLineBufferScale: 1.0,
        toonLineSampleQuality: 2.0,
        toonLineMixAmount: 1.0,
        toonLineFisheyeSync: true,
        toonLineFisheyeResolution: 256,
        toonLineFisheyeCaptureInterval: 2,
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
        {
            key: 'toonLineEdgeMode',
            label: 'Edge Detection',
            type: 'select',
            options: [
                { value: 'normal-depth', label: 'Normals + Depth' },
                { value: 'depth', label: 'Depth Only (Faster)' },
                { value: 'normal', label: 'Normals Only' }
            ]
        },
        {
            key: 'toonLineCaptureInterval',
            label: 'Buffer Refresh',
            type: 'select',
            options: [
                { value: 1, label: 'Every Frame' },
                { value: 2, label: 'Every 2 Frames' },
                { value: 3, label: 'Every 3 Frames' },
                { value: 4, label: 'Every 4 Frames' }
            ]
        },
        { key: 'toonLineTransparentDetail', label: 'Transparent Detail', type: 'checkbox' },
        { key: 'toonLineBufferScale', label: 'Buffer Scale', type: 'number', min: 0.25, max: 1, step: 0.05, decimals: 2 },
        { key: 'toonLineSampleQuality', label: 'Samples', type: 'number', min: 1, max: 3, step: 1, decimals: 0 },
        { key: 'toonLineMixAmount', label: 'Multiply Mix', type: 'number', min: 0, max: 1, step: 0.01, decimals: 2 },
        { key: 'toonLineFisheyeSync', label: 'Fisheye Sync', type: 'checkbox' },
        {
            key: 'toonLineFisheyeResolution',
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
            key: 'toonLineFisheyeCaptureInterval',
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
        { key: 'toonLineInvert', label: 'Invert Materials', type: 'checkbox' },
        { key: 'toonLineSuppressFilteredBoundaries', label: 'Suppress Filter Borders', type: 'checkbox' },
        { key: 'toonLineRespectOcclusion', label: 'Respect Occlusion', type: 'checkbox' },
        {
            key: 'toonLineMaterialNames',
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
        const requestedEdgeMode = String(source.toonLineEdgeMode || 'normal-depth').trim().toLowerCase();
        const toonLineEdgeMode = ['normal-depth', 'depth', 'normal'].includes(requestedEdgeMode)
            ? requestedEdgeMode
            : 'normal-depth';
        return {
            toonLineStrength: clampNumber(source.toonLineStrength, 1.0, 0, 4),
            toonLineThickness: clampNumber(source.toonLineThickness, 1.0, 0.5, 4),
            toonLineColor,
            toonLineNormalSensitivity: clampNumber(source.toonLineNormalSensitivity, 2.0, 0, 8),
            toonLineDepthSensitivity: clampNumber(source.toonLineDepthSensitivity, 1.5, 0, 8),
            toonLineEdgeMode,
            toonLineCaptureInterval: Math.round(clampNumber(source.toonLineCaptureInterval, 1, 1, 4)),
            toonLineTransparentDetail: source.toonLineTransparentDetail === undefined
                ? true
                : !!source.toonLineTransparentDetail,
            toonLineBufferScale: clampNumber(source.toonLineBufferScale, 1.0, 0.25, 1),
            toonLineSampleQuality: clampNumber(source.toonLineSampleQuality, 2.0, 1, 3),
            toonLineMixAmount: clampNumber(source.toonLineMixAmount, 1.0, 0, 1),
            toonLineFisheyeSync: source.toonLineFisheyeSync === undefined ? true : !!source.toonLineFisheyeSync,
            toonLineFisheyeResolution: Math.pow(2, Math.round(Math.log2(
                clampNumber(source.toonLineFisheyeResolution, 256, 64, 1024)
            ))),
            toonLineFisheyeCaptureInterval: Math.round(clampNumber(
                source.toonLineFisheyeCaptureInterval,
                2,
                1,
                8
            )),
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
        const edgeMode = ['normal-depth', 'depth', 'normal'].includes(String(config.toonLineEdgeMode || '').toLowerCase())
            ? String(config.toonLineEdgeMode).toLowerCase()
            : 'normal-depth';
        const useNormalEdges = edgeMode !== 'depth';
        const useDepthEdges = edgeMode !== 'normal';
        const hasMaterialFilter = materialNames.length > 0;
        const fisheyeCameraObject = config.toonLineFisheyeSync !== false
            && typeof engine._getActiveFisheyeCameraObject === 'function'
            ? engine._getActiveFisheyeCameraObject()
            : null;
        const canRenderFisheyeGeometry = typeof engine._renderPostProcessFisheyeToonGeometry === 'function';
        const useFisheyeSync = !!fisheyeCameraObject && canRenderFisheyeGeometry;
        const fisheyeResolution = Math.pow(2, Math.round(Math.log2(
            clampNumber(config.toonLineFisheyeResolution, 256, 64, 1024)
        )));
        const captureInterval = useFisheyeSync
            ? Math.round(clampNumber(config.toonLineFisheyeCaptureInterval, 2, 1, 8))
            : Math.round(clampNumber(config.toonLineCaptureInterval, 1, 1, 4));
        const transparentDetail = config.toonLineTransparentDetail !== false;
        if (pass.uniforms.useNormalEdges) pass.uniforms.useNormalEdges.value = useNormalEdges ? 1.0 : 0.0;
        if (pass.uniforms.useDepthEdges) pass.uniforms.useDepthEdges.value = useDepthEdges ? 1.0 : 0.0;
        if (pass.uniforms.hasMaterialFilter) pass.uniforms.hasMaterialFilter.value = hasMaterialFilter ? 1.0 : 0.0;
        if (pass.uniforms.useFisheyeGeometry) pass.uniforms.useFisheyeGeometry.value = useFisheyeSync ? 1.0 : 0.0;
        if (pass.uniforms.useDirectMaterialMask) {
            pass.uniforms.useDirectMaterialMask.value = useFisheyeSync && hasMaterialFilter ? 1.0 : 0.0;
        }

        const selectedCaptureOptions = {
            excludeHelpers: true,
            materialNames,
            invertMaterialFilter: config.toonLineInvert === true && materialNames.length > 0,
            onlyMeshes: true,
            renderScale: bufferScale,
            useTransparentAlphaMask: transparentDetail,
            transparentAlphaThreshold: 0.5
        };
        const sceneCaptureOptions = {
            excludeHelpers: true,
            onlyMeshes: true,
            renderScale: bufferScale,
            useTransparentAlphaMask: transparentDetail,
            transparentAlphaThreshold: 0.5
        };

        const captureSignature = [
            edgeMode,
            bufferWidth,
            bufferHeight,
            transparentDetail ? 1 : 0,
            captureInterval,
            useFisheyeSync ? 'fisheye' : 'perspective',
            useFisheyeSync ? fisheyeResolution : 0,
            useFisheyeSync ? String(fisheyeCameraObject.uuid || fisheyeCameraObject.name || '') : '',
            config.toonLineInvert === true ? 1 : 0,
            config.toonLineRespectOcclusion === false ? 0 : 1,
            materialNames.map((name) => String(name || '').trim().toLowerCase()).join('|')
        ].join(':');
        const captureState = pass.__edgeToonLineCaptureState || {
            signature: '',
            framesUntilRefresh: 0,
            normalTexture: null,
            sceneDepthTexture: null,
            selectedDepthTexture: null,
            fisheyeGeometryTexture: null
        };
        pass.__edgeToonLineCaptureState = captureState;

        if (captureState.signature !== captureSignature) {
            captureState.normalTexture = null;
            captureState.sceneDepthTexture = null;
            captureState.selectedDepthTexture = null;
            captureState.fisheyeGeometryTexture = null;
        }

        const needsSceneDepth = !useFisheyeSync && (useDepthEdges || hasMaterialFilter);
        const needsNormalTexture = !useFisheyeSync && useNormalEdges;
        const needsSelectedTexture = !useFisheyeSync && hasMaterialFilter;
        const shouldRefresh = captureState.signature !== captureSignature
            || captureState.framesUntilRefresh <= 0
            || (useFisheyeSync && !captureState.fisheyeGeometryTexture)
            || (needsNormalTexture && !captureState.normalTexture)
            || (needsSceneDepth && !captureState.sceneDepthTexture)
            || (needsSelectedTexture && !captureState.selectedDepthTexture);

        if (shouldRefresh) {
            if (useFisheyeSync) {
                const fisheyeGeometryTexture = engine._renderPostProcessFisheyeToonGeometry({
                    ...selectedCaptureOptions,
                    respectOcclusion: config.toonLineRespectOcclusion !== false,
                    captureResolution: fisheyeResolution
                });
                if (fisheyeGeometryTexture) {
                    captureState.fisheyeGeometryTexture = fisheyeGeometryTexture;
                }
            }
            if (needsNormalTexture && typeof engine._renderPostProcessNormalTexture === 'function') {
                const normalTexture = engine._renderPostProcessNormalTexture(sceneCaptureOptions);
                if (normalTexture) captureState.normalTexture = normalTexture;
            }
            if (needsSceneDepth && typeof engine._renderPostProcessAODepthTexture === 'function') {
                const sceneDepthTexture = engine._renderPostProcessAODepthTexture({
                    ...sceneCaptureOptions,
                    depthSlot: 'toon-line-scene',
                });
                if (sceneDepthTexture) captureState.sceneDepthTexture = sceneDepthTexture;
            }
            if (hasMaterialFilter && typeof engine._renderPostProcessAODepthTexture === 'function') {
                if (!useFisheyeSync) {
                    const selectedDepthTexture = engine._renderPostProcessAODepthTexture({
                        ...selectedCaptureOptions,
                        depthSlot: 'toon-line-selected'
                    });
                    if (selectedDepthTexture) captureState.selectedDepthTexture = selectedDepthTexture;
                }
            } else if (!hasMaterialFilter) {
                captureState.selectedDepthTexture = captureState.sceneDepthTexture;
            }
            captureState.signature = captureSignature;
            captureState.framesUntilRefresh = captureInterval - 1;
        } else {
            captureState.framesUntilRefresh -= 1;
        }

        if (pass.uniforms.tNormals && captureState.normalTexture) pass.uniforms.tNormals.value = captureState.normalTexture;
        if (pass.uniforms.tSceneDepth && captureState.sceneDepthTexture) pass.uniforms.tSceneDepth.value = captureState.sceneDepthTexture;
        if (pass.uniforms.tDepth && captureState.selectedDepthTexture) pass.uniforms.tDepth.value = captureState.selectedDepthTexture;
        if (pass.uniforms.tFisheyeGeometry && captureState.fisheyeGeometryTexture) {
            pass.uniforms.tFisheyeGeometry.value = captureState.fisheyeGeometryTexture;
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
