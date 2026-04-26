import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    MAX_LAYER_RAMP_COLOR_COUNT,
    MIN_LAYER_RAMP_COLOR_COUNT,
    collectTextureLayerLeafEntries,
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';

export function createTextureLayerPropertyController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__textureLayerPropertyController) return windowRef.__textureLayerPropertyController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const normalizeTextureLayerAnimations = (...args) => {
        if (typeof options.normalizeTextureLayerAnimations === 'function') return options.normalizeTextureLayerAnimations(...args);
        if (typeof windowRef.uiNormalizeTextureLayerAnimations === 'function') return windowRef.uiNormalizeTextureLayerAnimations(...args);
        return undefined;
    };
    const touchLayerAnimation = (...args) => {
        if (typeof options.touchLayerAnimation === 'function') return options.touchLayerAnimation(...args);
        if (typeof windowRef.uiTouchLayerAnimation === 'function') return windowRef.uiTouchLayerAnimation(...args);
        return undefined;
    };
    let viewportRenderQueued = false;

    function requestViewportRefresh(engine, material = null) {
        if (!engine) return;

        if (material) {
            material.uniformsNeedUpdate = true;
            if (material.customDepthMaterial) material.customDepthMaterial.uniformsNeedUpdate = true;
            if (material.customDistanceMaterial) material.customDistanceMaterial.uniformsNeedUpdate = true;
        }

        if (typeof engine.render !== 'function') return;
        if (viewportRenderQueued) return;
        viewportRenderQueued = true;

        const runRender = () => {
            viewportRenderQueued = false;
            if (typeof engine.render === 'function') engine.render();
            if (typeof windowRef.requestAnimationFrame === 'function') {
                windowRef.requestAnimationFrame(() => {
                    if (typeof engine.render === 'function') engine.render();
                });
            }
        };

        if (typeof windowRef.requestAnimationFrame === 'function') {
            windowRef.requestAnimationFrame(runRender);
            return;
        }
        runRender();
    }

    function ensureTextureLayerTree(material) {
        if (!material) return [];
        material.userData = material.userData || {};
        if (!material.userData._textureLayerTreeInitialized) {
            material.userData.textureLayers = normalizeTextureLayerTree(material.userData.textureLayers || []);
            material.userData._textureLayerTreeInitialized = true;
        } else if (!Array.isArray(material.userData.textureLayers)) {
            material.userData.textureLayers = [];
        }
        return material.userData.textureLayers;
    }

    function resolveLayerPathRef(tree, layerRef) {
        if (!Array.isArray(tree)) return '';

        const numericRef = Number(layerRef);
        if (Number.isFinite(numericRef) && Number.isInteger(numericRef) && typeof layerRef !== 'string') {
            const flatEntries = flattenTextureLayerTree(tree, { includeCollapsedChildren: true });
            const entry = flatEntries[numericRef];
            return entry ? entry.path : '';
        }

        const directPath = textureLayerPathToString(layerRef);
        return (directPath && getTextureLayerNodeByPath(tree, directPath)) ? directPath : '';
    }

    function resolveRuntimeLayerIndex(engine, material, layerPath) {
        const path = textureLayerPathToString(layerPath);
        if (!path || !material) return -1;

        if (engine && typeof engine.getMaterialTextureLayerRuntimeIndex === 'function') {
            const resolved = engine.getMaterialTextureLayerRuntimeIndex(material, path);
            if (Number.isFinite(resolved)) return resolved;
        }

        const layers = Array.isArray(material.userData && material.userData.textureLayers)
            ? material.userData.textureLayers
            : [];
        const leaves = collectTextureLayerLeafEntries(layers);
        const index = leaves.findIndex((entry) => entry.path === path);
        return index >= 0 ? index : -1;
    }

    function resolveRuntimeFolderIndex(engine, material, layerPath) {
        const path = textureLayerPathToString(layerPath);
        if (!path || !material) return -1;

        if (engine && typeof engine.getMaterialTextureFolderRuntimeIndex === 'function') {
            const resolved = engine.getMaterialTextureFolderRuntimeIndex(material, path);
            if (Number.isFinite(resolved)) return resolved;
        }

        const layers = Array.isArray(material.userData && material.userData.textureLayers)
            ? material.userData.textureLayers
            : [];
        const folders = flattenTextureLayerTree(layers, {
            includeFolders: true,
            includeLayers: false,
            includeCollapsedChildren: true
        });
        const index = folders.findIndex((entry) => entry.path === path);
        return index >= 0 ? index : -1;
    }

    function normalizeColorHex(value, fallback = '#ffffff') {
        const raw = typeof value === 'string' ? value.trim() : '';
        if (!raw) return fallback;
        const normalized = raw.startsWith('#') ? raw.slice(1) : raw;
        if (/^[0-9a-fA-F]{6}$/.test(normalized)) return `#${normalized.toLowerCase()}`;
        if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
            const expanded = normalized.split('').map((part) => `${part}${part}`).join('');
            return `#${expanded.toLowerCase()}`;
        }
        return fallback;
    }

    function normalizeVertexColorAttribute(value, fallback = 'color') {
        const raw = typeof value === 'string' ? value.trim() : '';
        if (!raw) return fallback;
        return /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ? raw : fallback;
    }

    function normalizeOpticsSceneResolution(value, fallback = 128) {
        const numeric = Math.max(16, Math.floor(Number(value) || fallback));
        if (numeric <= 64) return 64;
        if (numeric <= 128) return 128;
        if (numeric <= 256) return 256;
        return 512;
    }

    function isLayerOpticsEnabled(layer) {
        if (layer && layer.opticsEnabled !== undefined) return !!layer.opticsEnabled;
        const reflection = Number(layer && layer.opticsReflection) || 0;
        const refraction = Number(layer && layer.opticsRefraction) || 0;
        return Math.max(reflection, refraction) > 0.0001;
    }

    function getEffectiveLayerOpticsStrength(layer, key) {
        if (!isLayerOpticsEnabled(layer)) return 0;
        const numeric = Number(layer && layer[key]);
        if (!Number.isFinite(numeric)) return 0;
        return Math.min(1, Math.max(0, numeric));
    }

    function colorHexToRgb(colorValue) {
        const normalized = normalizeColorHex(colorValue, '#ffffff').slice(1);
        return [
            parseInt(normalized.slice(0, 2), 16) / 255,
            parseInt(normalized.slice(2, 4), 16) / 255,
            parseInt(normalized.slice(4, 6), 16) / 255
        ];
    }

    function rgbToColorHex(rgb) {
        const channels = Array.isArray(rgb) ? rgb : [1, 1, 1];
        const toByte = (value) => Math.min(255, Math.max(0, Math.round((Number(value) || 0) * 255)));
        return `#${channels.slice(0, 3).map((channel) => toByte(channel).toString(16).padStart(2, '0')).join('')}`;
    }

    function mixColorHex(colorA, colorB, factor = 0.5) {
        const t = Math.min(1, Math.max(0, Number(factor) || 0));
        const rgbA = colorHexToRgb(colorA);
        const rgbB = colorHexToRgb(colorB);
        return rgbToColorHex([
            rgbA[0] + (rgbB[0] - rgbA[0]) * t,
            rgbA[1] + (rgbB[1] - rgbA[1]) * t,
            rgbA[2] + (rgbB[2] - rgbA[2]) * t
        ]);
    }

    function ensureLayerRampColors(layer) {
        const fallbackNear = normalizeColorHex(
            layer && (layer.depthFactorNearColor || layer.depthFactorColor),
            '#ffffff'
        );
        const fallbackFar = normalizeColorHex(layer && layer.depthFactorFarColor, '#000000');
        const rawColors = Array.isArray(layer && layer.depthFactorRampColors)
            ? layer.depthFactorRampColors
            : [];
        const normalizedColors = rawColors
            .slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
            .map((entry, index) => normalizeColorHex(entry, index === 0 ? fallbackFar : fallbackNear));

        if (normalizedColors.length === 0) return [fallbackFar, fallbackNear];
        if (normalizedColors.length === 1) return [normalizedColors[0], fallbackNear];
        return normalizedColors;
    }

    function ensureLayerRampStops(layer, colorCount = null) {
        const safeCount = Math.min(
            MAX_LAYER_RAMP_COLOR_COUNT,
            Math.max(MIN_LAYER_RAMP_COLOR_COUNT, Math.floor(Number(colorCount) || ensureLayerRampColors(layer).length || MIN_LAYER_RAMP_COLOR_COUNT))
        );
        const fallbackStops = Array.from({ length: safeCount }, (_, index) => safeCount <= 1 ? 0 : index / (safeCount - 1));
        const rawStops = Array.isArray(layer && layer.depthFactorRampStops)
            ? layer.depthFactorRampStops.slice(0, safeCount)
            : [];
        if (rawStops.length !== safeCount) return fallbackStops;

        const normalizedStops = rawStops.map((entry, index) => {
            const numeric = Number(entry);
            if (!Number.isFinite(numeric)) return fallbackStops[index];
            return Math.min(1, Math.max(0, numeric));
        });
        for (let index = 0; index < normalizedStops.length; index++) {
            const minPosition = index === 0 ? 0 : normalizedStops[index - 1] + 0.001;
            const maxPosition = index === normalizedStops.length - 1
                ? 1.0
                : 1.0 - 0.001 * (normalizedStops.length - 1 - index);
            normalizedStops[index] = Math.min(Math.max(normalizedStops[index], minPosition), maxPosition);
        }

        return normalizedStops;
    }

    function syncLayerRampLegacyFields(layer, providedColors = null, providedStops = null) {
        if (!layer || typeof layer !== 'object') return [normalizeColorHex('#000000'), normalizeColorHex('#ffffff')];
        const colors = Array.isArray(providedColors) && providedColors.length >= MIN_LAYER_RAMP_COLOR_COUNT
            ? providedColors.slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
            : ensureLayerRampColors(layer);
        const stops = Array.isArray(providedStops) && providedStops.length === colors.length
            ? providedStops.slice(0, colors.length)
            : ensureLayerRampStops(layer, colors.length);
        layer.depthFactorRampColors = colors;
        layer.depthFactorRampStops = stops;
        layer.depthFactorFarColor = colors[0];
        layer.depthFactorNearColor = colors[colors.length - 1];
        layer.depthFactorColor = layer.depthFactorNearColor;
        return colors;
    }

    function updateRampUniformBlock(uniforms, runtimeIndex, rampColors, rampStops = null, isFolder = false) {
        if (!uniforms || runtimeIndex < 0) return;

        const safeColors = Array.isArray(rampColors) && rampColors.length >= MIN_LAYER_RAMP_COLOR_COUNT
            ? rampColors.slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
            : ['#000000', '#ffffff'];
        const lastColor = safeColors[safeColors.length - 1];
        const countKey = isFolder ? 'uFolderDepthFactorRampColorCounts' : 'uLayerDepthFactorRampColorCounts';
        const colorsKey = isFolder ? 'uFolderDepthFactorRampColors' : 'uLayerDepthFactorRampColors';
        const stopsKey = isFolder ? 'uFolderDepthFactorRampStopPositions' : 'uLayerDepthFactorRampStopPositions';
        const nearKey = isFolder ? 'uFolderDepthFactorNearColors' : 'uLayerDepthFactorNearColors';
        const farKey = isFolder ? 'uFolderDepthFactorFarColors' : 'uLayerDepthFactorFarColors';
        const safeStops = Array.isArray(rampStops) && rampStops.length === safeColors.length
            ? rampStops.slice(0, safeColors.length)
            : Array.from({ length: safeColors.length }, (_value, index) => safeColors.length <= 1 ? 0 : index / (safeColors.length - 1));

        if (uniforms[countKey] && uniforms[countKey].value) {
            uniforms[countKey].value[runtimeIndex] = safeColors.length;
        }

        if (uniforms[colorsKey] && uniforms[colorsKey].value) {
            const target = uniforms[colorsKey].value;
            const blockStart = runtimeIndex * MAX_LAYER_RAMP_COLOR_COUNT * 3;
            for (let colorIndex = 0; colorIndex < MAX_LAYER_RAMP_COLOR_COUNT; colorIndex++) {
                const rgb = colorHexToRgb(colorIndex < safeColors.length ? safeColors[colorIndex] : lastColor);
                const offset = blockStart + colorIndex * 3;
                target[offset] = rgb[0];
                target[offset + 1] = rgb[1];
                target[offset + 2] = rgb[2];
            }
        }

        if (uniforms[stopsKey] && uniforms[stopsKey].value) {
            const target = uniforms[stopsKey].value;
            const blockStart = runtimeIndex * MAX_LAYER_RAMP_COLOR_COUNT;
            const lastStop = safeStops[safeStops.length - 1];
            for (let stopIndex = 0; stopIndex < MAX_LAYER_RAMP_COLOR_COUNT; stopIndex++) {
                target[blockStart + stopIndex] = stopIndex < safeStops.length ? safeStops[stopIndex] : lastStop;
            }
        }

        if (uniforms[farKey] && uniforms[farKey].value) {
            const farRgb = colorHexToRgb(safeColors[0]);
            uniforms[farKey].value[runtimeIndex * 3] = farRgb[0];
            uniforms[farKey].value[runtimeIndex * 3 + 1] = farRgb[1];
            uniforms[farKey].value[runtimeIndex * 3 + 2] = farRgb[2];
        }

        if (uniforms[nearKey] && uniforms[nearKey].value) {
            const nearRgb = colorHexToRgb(lastColor);
            uniforms[nearKey].value[runtimeIndex * 3] = nearRgb[0];
            uniforms[nearKey].value[runtimeIndex * 3 + 1] = nearRgb[1];
            uniforms[nearKey].value[runtimeIndex * 3 + 2] = nearRgb[2];
        }
    }

    function getLayerProceduralScaleVector(layer) {
        const fallback = Math.max(0.01, Number(layer && layer.proceduralScale) || 5);
        const resolveAxis = (value) => {
            const numeric = Number(value);
            return Number.isFinite(numeric) ? Math.max(0.01, numeric) : fallback;
        };
        return [
            resolveAxis(layer && layer.proceduralScaleX),
            resolveAxis(layer && layer.proceduralScaleY),
            resolveAxis(layer && layer.proceduralScaleZ)
        ];
    }

    function updateProceduralScaleUniformBlock(uniforms, runtimeIndex, layer, isFolder = false) {
        if (!uniforms || runtimeIndex < 0) return;
        const key = isFolder ? 'uFolderProceduralScales' : 'uLayerProceduralScales';
        if (!uniforms[key] || !uniforms[key].value) return;
        const [scaleX, scaleY, scaleZ] = getLayerProceduralScaleVector(layer);
        uniforms[key].value[runtimeIndex * 3] = scaleX;
        uniforms[key].value[runtimeIndex * 3 + 1] = scaleY;
        uniforms[key].value[runtimeIndex * 3 + 2] = scaleZ;
    }

    function updateProceduralMotionUniformBlock(uniforms, runtimeIndex, layer) {
        if (!uniforms || runtimeIndex < 0) return;
        if (uniforms.uLayerProceduralMotionEnabled && uniforms.uLayerProceduralMotionEnabled.value) {
            uniforms.uLayerProceduralMotionEnabled.value[runtimeIndex] = layer && layer.moveTexture ? 1 : 0;
        }
        if (uniforms.uLayerProceduralScrollSpeeds && uniforms.uLayerProceduralScrollSpeeds.value) {
            uniforms.uLayerProceduralScrollSpeeds.value[runtimeIndex * 3] = Number(layer && layer.moveSpeedX) || 0;
            uniforms.uLayerProceduralScrollSpeeds.value[runtimeIndex * 3 + 1] = Number(layer && layer.moveSpeedY) || 0;
            uniforms.uLayerProceduralScrollSpeeds.value[runtimeIndex * 3 + 2] = Number(layer && layer.moveSpeedZ) || 0;
        }
    }

    function uiUpdateLayerProperty(matPath, layerPath, prop, value) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const material = engine.materialCache.get(engine.absolutizePath(matPath));
        if (!material) return;

        const tree = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(tree, layerPath);
        const resolvedNode = getTextureLayerNodeByPath(tree, resolvedPath);
        if (!resolvedNode || !resolvedNode.node) return;

        const layer = resolvedNode.node;
        const oldVal = layer[prop];
        let nextValue = value;

        if (prop === 'blendMode' || prop === 'mappingType') {
            nextValue = Math.max(0, Math.floor(Number(value) || 0));
        } else if (prop === 'sourceType') {
            const numericSourceType = Math.floor(Number(value) || 0);
            nextValue = numericSourceType === 3 ? 0 : Math.min(5, Math.max(0, numericSourceType));
        } else if (prop === 'name') {
            nextValue = String(value || '').trim();
        } else if (prop === 'vertexColorAttribute') {
            nextValue = normalizeVertexColorAttribute(value, layer.vertexColorAttribute || 'color');
        } else if (prop === 'proceduralTextureType') {
            nextValue = Math.min(7, Math.max(0, Math.floor(Number(value) || 0)));
        } else if (prop === 'animateTexture' || prop === 'syncAnimation' || prop === 'useAlpha' || prop === 'moveTexture' || prop === 'invertMask' || prop === 'opticsEnabled') {
            nextValue = !!value;
        } else if (prop === 'moveSpeedZ') {
            nextValue = Number(value) || 0;
        } else if (prop === 'depthFactorColor' || prop === 'depthFactorNearColor' || prop === 'depthFactorFarColor') {
            nextValue = normalizeColorHex(value, layer[prop] || '#ffffff');
        } else if (prop === 'spriteSheetColumns' || prop === 'spriteSheetRows') {
            nextValue = Math.max(1, Math.floor(Number(value) || 1));
        } else if (prop === 'depthFactorTransition') {
            nextValue = Math.max(0.0001, Number(value) || 0.25);
        } else if (prop === 'depthFactorRampPosition') {
            nextValue = Math.min(1, Math.max(0, Number(value) || 0));
        } else if (prop === 'depthFactorHardness' || prop === 'depthFactorOpacity' || prop === 'proceduralRandomness' || prop === 'opticsReflection' || prop === 'opticsRefraction') {
            nextValue = Math.min(1, Math.max(0, Number(value) || 0));
        } else if (prop === 'opticsSource') {
            nextValue = Math.min(1, Math.max(0, Math.floor(Number(value) || 0)));
        } else if (prop === 'opticsReflectionMode') {
            nextValue = Math.min(1, Math.max(0, Math.floor(Number(value) || 0)));
        } else if (prop === 'opticsSceneResolution') {
            nextValue = normalizeOpticsSceneResolution(value, 128);
        } else if (prop === 'opticsSceneUpdateMode') {
            nextValue = Math.min(1, Math.max(0, Math.floor(Number(value) || 0)));
        } else if (prop === 'opticsIor') {
            nextValue = Math.min(4, Math.max(1, Number(value) || 1.45));
        } else if (prop === 'fresnelIor') {
            nextValue = Math.min(4, Math.max(1, Number(value) || 1.45));
        } else if (prop === 'proceduralScale') {
            nextValue = Math.max(0.01, Number(value) || 5);
        } else if (prop === 'proceduralScaleX' || prop === 'proceduralScaleY' || prop === 'proceduralScaleZ') {
            nextValue = Math.max(0.01, Number(value) || 5);
        } else if (prop === 'proceduralDetail' || prop === 'proceduralDistortion') {
            nextValue = Math.min(8, Math.max(0, Number(value) || 0));
        }

        layer[prop] = nextValue;
        if (prop === 'proceduralScale') {
            layer.proceduralScaleX = nextValue;
            layer.proceduralScaleY = nextValue;
            layer.proceduralScaleZ = nextValue;
        } else if (prop === 'proceduralScaleX' || prop === 'proceduralScaleY' || prop === 'proceduralScaleZ') {
            const [scaleX, scaleY, scaleZ] = getLayerProceduralScaleVector(layer);
            layer.proceduralScaleX = scaleX;
            layer.proceduralScaleY = scaleY;
            layer.proceduralScaleZ = scaleZ;
            layer.proceduralScale = scaleX;
        }
        if (prop === 'depthFactorColor' || prop === 'depthFactorNearColor' || prop === 'depthFactorFarColor') {
            const rampColors = ensureLayerRampColors(layer);
            const rampStops = ensureLayerRampStops(layer, rampColors.length);
            if (prop === 'depthFactorFarColor') {
                rampColors[0] = nextValue;
            } else {
                rampColors[rampColors.length - 1] = nextValue;
            }
            syncLayerRampLegacyFields(layer, rampColors, rampStops);
        } else if (prop === 'sourceType') {
            syncLayerRampLegacyFields(layer);
        }
        if (prop === 'sourceType' && nextValue !== 0 && layer.blendMode === 5) {
            layer.blendMode = 0;
        }

        if (prop === 'spriteSheetColumns' || prop === 'spriteSheetRows') {
            normalizeTextureLayerAnimations(layer);
        }

        const isFolder = !!layer.isFolder;
        const runtimeLayerIndex = isFolder ? -1 : resolveRuntimeLayerIndex(engine, material, resolvedPath);
        const runtimeFolderIndex = isFolder ? resolveRuntimeFolderIndex(engine, material, resolvedPath) : -1;

        const isProceduralMotionLayer = !isFolder && Number(layer && layer.sourceType) === 5;
        const isMotionProp = prop === 'moveTexture' || prop === 'moveSpeedX' || prop === 'moveSpeedY' || prop === 'moveSpeedZ' || prop === 'moveRotation';
        if (!isFolder && !isProceduralMotionLayer && isMotionProp && runtimeLayerIndex >= 0 && typeof engine.setMaterialLayerTextureMotion === 'function') {
            engine.setMaterialLayerTextureMotion(material, runtimeLayerIndex, {
                enabled: !!layer.moveTexture,
                speedX: Number(layer.moveSpeedX) || 0,
                speedY: Number(layer.moveSpeedY) || 0,
                rotation: Number(layer.moveRotation) || 0
            }, { persist: false });
        }

        if (!isFolder && runtimeLayerIndex >= 0 && material.userData.layerUniforms) {
            const idx = runtimeLayerIndex;
            if (prop === 'opacity') {
                material.userData.layerUniforms.uLayerOpacities.value[idx] = nextValue;
            } else if (prop === 'blendMode') {
                material.userData.layerUniforms.uLayerBlends.value[idx] = nextValue;
            } else if (prop === 'mappingType') {
                material.userData.layerUniforms.uLayerMappings.value[idx] = nextValue;
                material.needsUpdate = true;
            } else if (prop === 'useAlpha') {
                material.userData.layerUniforms.uLayerAlphasEnabled.value[idx] = nextValue ? 1 : 0;
            } else if (prop === 'alphaThreshold') {
                material.userData.layerUniforms.uLayerAlphaThresholds.value[idx] = nextValue;
            } else if (prop === 'offsetX') {
                material.userData.layerUniforms.uLayerOffsets.value[idx * 2] = nextValue;
            } else if (prop === 'offsetY') {
                material.userData.layerUniforms.uLayerOffsets.value[idx * 2 + 1] = nextValue;
            } else if (prop === 'scaleX') {
                material.userData.layerUniforms.uLayerScales.value[idx * 2] = nextValue;
            } else if (prop === 'scaleY') {
                material.userData.layerUniforms.uLayerScales.value[idx * 2 + 1] = nextValue;
            } else if (prop === 'moveTexture') {
                material.userData.layerUniforms.uLayerUvMotionEnabled.value[idx] = nextValue ? 1 : 0;
            } else if (prop === 'moveSpeedX') {
                material.userData.layerUniforms.uLayerUvScrollSpeeds.value[idx * 2] = Number(nextValue) || 0;
            } else if (prop === 'moveSpeedY') {
                material.userData.layerUniforms.uLayerUvScrollSpeeds.value[idx * 2 + 1] = Number(nextValue) || 0;
            } else if (prop === 'moveSpeedZ') {
                updateProceduralMotionUniformBlock(material.userData.layerUniforms, idx, layer);
            } else if (prop === 'moveRotation') {
                material.userData.layerUniforms.uLayerUvRotationSpeeds.value[idx] = ((Number(nextValue) || 0) * Math.PI) / 180.0;
            } else if (prop === 'invertMask') {
                if (material.userData.layerUniforms.uLayerMaskInverts) {
                    material.userData.layerUniforms.uLayerMaskInverts.value[idx] = nextValue ? 1 : 0;
                }
            } else if (prop === 'sourceType' && material.userData.layerUniforms.uLayerSourceTypes) {
                material.userData.layerUniforms.uLayerSourceTypes.value[idx] = nextValue;
                if (nextValue !== 0 && material.userData.layerUniforms.uLayerBlends) {
                    material.userData.layerUniforms.uLayerBlends.value[idx] = layer.blendMode || 0;
                }
            } else if (prop === 'depthFactorTransition' && material.userData.layerUniforms.uLayerDepthFactorTransitions) {
                material.userData.layerUniforms.uLayerDepthFactorTransitions.value[idx] = nextValue;
            } else if (prop === 'depthFactorRampPosition' && material.userData.layerUniforms.uLayerDepthFactorRampPositions) {
                material.userData.layerUniforms.uLayerDepthFactorRampPositions.value[idx] = nextValue;
            } else if (prop === 'depthFactorHardness' && material.userData.layerUniforms.uLayerDepthFactorHardness) {
                material.userData.layerUniforms.uLayerDepthFactorHardness.value[idx] = nextValue;
            } else if (prop === 'depthFactorOpacity' && material.userData.layerUniforms.uLayerDepthFactorOpacities) {
                material.userData.layerUniforms.uLayerDepthFactorOpacities.value[idx] = nextValue;
            } else if ((prop === 'depthFactorColor' || prop === 'depthFactorNearColor') && material.userData.layerUniforms.uLayerDepthFactorNearColors) {
                const rgb = colorHexToRgb(nextValue);
                material.userData.layerUniforms.uLayerDepthFactorNearColors.value[idx * 3] = rgb[0];
                material.userData.layerUniforms.uLayerDepthFactorNearColors.value[idx * 3 + 1] = rgb[1];
                material.userData.layerUniforms.uLayerDepthFactorNearColors.value[idx * 3 + 2] = rgb[2];
            } else if (prop === 'depthFactorFarColor' && material.userData.layerUniforms.uLayerDepthFactorFarColors) {
                const rgb = colorHexToRgb(nextValue);
                material.userData.layerUniforms.uLayerDepthFactorFarColors.value[idx * 3] = rgb[0];
                material.userData.layerUniforms.uLayerDepthFactorFarColors.value[idx * 3 + 1] = rgb[1];
                material.userData.layerUniforms.uLayerDepthFactorFarColors.value[idx * 3 + 2] = rgb[2];
            } else if (prop === 'fresnelIor' && material.userData.layerUniforms.uLayerFresnelIors) {
                material.userData.layerUniforms.uLayerFresnelIors.value[idx] = nextValue;
            } else if (prop === 'proceduralTextureType' && material.userData.layerUniforms.uLayerProceduralTextureTypes) {
                material.userData.layerUniforms.uLayerProceduralTextureTypes.value[idx] = nextValue;
            } else if (prop === 'proceduralScale' && material.userData.layerUniforms.uLayerProceduralScales) {
                updateProceduralScaleUniformBlock(material.userData.layerUniforms, idx, layer, false);
            } else if ((prop === 'proceduralScaleX' || prop === 'proceduralScaleY' || prop === 'proceduralScaleZ') && material.userData.layerUniforms.uLayerProceduralScales) {
                updateProceduralScaleUniformBlock(material.userData.layerUniforms, idx, layer, false);
            } else if (prop === 'proceduralDetail' && material.userData.layerUniforms.uLayerProceduralDetails) {
                material.userData.layerUniforms.uLayerProceduralDetails.value[idx] = nextValue;
            } else if (prop === 'proceduralDistortion' && material.userData.layerUniforms.uLayerProceduralDistortions) {
                material.userData.layerUniforms.uLayerProceduralDistortions.value[idx] = nextValue;
            } else if (prop === 'proceduralRandomness' && material.userData.layerUniforms.uLayerProceduralRandomness) {
                material.userData.layerUniforms.uLayerProceduralRandomness.value[idx] = nextValue;
            } else if ((prop === 'opticsReflection' || prop === 'opticsEnabled') && material.userData.layerUniforms.uLayerOpticsReflection) {
                material.userData.layerUniforms.uLayerOpticsReflection.value[idx] = getEffectiveLayerOpticsStrength(layer, 'opticsReflection');
            } else if ((prop === 'opticsRefraction' || prop === 'opticsEnabled') && material.userData.layerUniforms.uLayerOpticsRefraction) {
                material.userData.layerUniforms.uLayerOpticsRefraction.value[idx] = getEffectiveLayerOpticsStrength(layer, 'opticsRefraction');
            } else if (prop === 'opticsSource' && material.userData.layerUniforms.uLayerOpticsSources) {
                material.userData.layerUniforms.uLayerOpticsSources.value[idx] = nextValue;
            } else if (prop === 'opticsReflectionMode' && material.userData.layerUniforms.uLayerOpticsReflectionModes) {
                material.userData.layerUniforms.uLayerOpticsReflectionModes.value[idx] = nextValue;
            } else if (prop === 'opticsIor' && material.userData.layerUniforms.uLayerOpticsIors) {
                material.userData.layerUniforms.uLayerOpticsIors.value[idx] = nextValue;
            }

            if ((prop === 'moveTexture' || prop === 'moveSpeedX' || prop === 'moveSpeedY' || prop === 'moveSpeedZ') && isProceduralMotionLayer) {
                updateProceduralMotionUniformBlock(material.userData.layerUniforms, idx, layer);
            }

            if (prop === 'depthFactorColor' || prop === 'depthFactorNearColor' || prop === 'depthFactorFarColor') {
                updateRampUniformBlock(material.userData.layerUniforms, idx, layer.depthFactorRampColors, layer.depthFactorRampStops, false);
            }

            material.uniformsNeedUpdate = true;
        }

        if (isFolder && material.userData.layerUniforms) {
            if (prop === 'opacity' && material.userData.layerUniforms.uFolderOpacities && runtimeFolderIndex >= 0) {
                const folderOpacity = Number(nextValue);
                material.userData.layerUniforms.uFolderOpacities.value[runtimeFolderIndex] = Number.isFinite(folderOpacity)
                    ? Math.min(Math.max(folderOpacity, 0), 1)
                    : 1;
                material.uniformsNeedUpdate = true;
            } else if (runtimeFolderIndex >= 0) {
                if (prop === 'sourceType' && material.userData.layerUniforms.uFolderSourceTypes) {
                    material.userData.layerUniforms.uFolderSourceTypes.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'depthFactorTransition' && material.userData.layerUniforms.uFolderDepthFactorTransitions) {
                    material.userData.layerUniforms.uFolderDepthFactorTransitions.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'depthFactorRampPosition' && material.userData.layerUniforms.uFolderDepthFactorRampPositions) {
                    material.userData.layerUniforms.uFolderDepthFactorRampPositions.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'depthFactorHardness' && material.userData.layerUniforms.uFolderDepthFactorHardness) {
                    material.userData.layerUniforms.uFolderDepthFactorHardness.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'depthFactorOpacity' && material.userData.layerUniforms.uFolderDepthFactorOpacities) {
                    material.userData.layerUniforms.uFolderDepthFactorOpacities.value[runtimeFolderIndex] = nextValue;
                } else if ((prop === 'depthFactorColor' || prop === 'depthFactorNearColor') && material.userData.layerUniforms.uFolderDepthFactorNearColors) {
                    const rgb = colorHexToRgb(nextValue);
                    material.userData.layerUniforms.uFolderDepthFactorNearColors.value[runtimeFolderIndex * 3] = rgb[0];
                    material.userData.layerUniforms.uFolderDepthFactorNearColors.value[runtimeFolderIndex * 3 + 1] = rgb[1];
                    material.userData.layerUniforms.uFolderDepthFactorNearColors.value[runtimeFolderIndex * 3 + 2] = rgb[2];
                } else if (prop === 'depthFactorFarColor' && material.userData.layerUniforms.uFolderDepthFactorFarColors) {
                    const rgb = colorHexToRgb(nextValue);
                    material.userData.layerUniforms.uFolderDepthFactorFarColors.value[runtimeFolderIndex * 3] = rgb[0];
                    material.userData.layerUniforms.uFolderDepthFactorFarColors.value[runtimeFolderIndex * 3 + 1] = rgb[1];
                    material.userData.layerUniforms.uFolderDepthFactorFarColors.value[runtimeFolderIndex * 3 + 2] = rgb[2];
                } else if (prop === 'fresnelIor' && material.userData.layerUniforms.uFolderFresnelIors) {
                    material.userData.layerUniforms.uFolderFresnelIors.value[runtimeFolderIndex] = nextValue;
                } else if ((prop === 'opticsReflection' || prop === 'opticsEnabled') && material.userData.layerUniforms.uFolderOpticsReflection) {
                    material.userData.layerUniforms.uFolderOpticsReflection.value[runtimeFolderIndex] = getEffectiveLayerOpticsStrength(layer, 'opticsReflection');
                } else if ((prop === 'opticsRefraction' || prop === 'opticsEnabled') && material.userData.layerUniforms.uFolderOpticsRefraction) {
                    material.userData.layerUniforms.uFolderOpticsRefraction.value[runtimeFolderIndex] = getEffectiveLayerOpticsStrength(layer, 'opticsRefraction');
                } else if (prop === 'opticsSource' && material.userData.layerUniforms.uFolderOpticsSources) {
                    material.userData.layerUniforms.uFolderOpticsSources.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'opticsReflectionMode' && material.userData.layerUniforms.uFolderOpticsReflectionModes) {
                    material.userData.layerUniforms.uFolderOpticsReflectionModes.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'opticsIor' && material.userData.layerUniforms.uFolderOpticsIors) {
                    material.userData.layerUniforms.uFolderOpticsIors.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'proceduralTextureType' && material.userData.layerUniforms.uFolderProceduralTextureTypes) {
                    material.userData.layerUniforms.uFolderProceduralTextureTypes.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'proceduralScale' && material.userData.layerUniforms.uFolderProceduralScales) {
                    updateProceduralScaleUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer, true);
                } else if ((prop === 'proceduralScaleX' || prop === 'proceduralScaleY' || prop === 'proceduralScaleZ') && material.userData.layerUniforms.uFolderProceduralScales) {
                    updateProceduralScaleUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer, true);
                } else if (prop === 'proceduralDetail' && material.userData.layerUniforms.uFolderProceduralDetails) {
                    material.userData.layerUniforms.uFolderProceduralDetails.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'proceduralDistortion' && material.userData.layerUniforms.uFolderProceduralDistortions) {
                    material.userData.layerUniforms.uFolderProceduralDistortions.value[runtimeFolderIndex] = nextValue;
                } else if (prop === 'proceduralRandomness' && material.userData.layerUniforms.uFolderProceduralRandomness) {
                    material.userData.layerUniforms.uFolderProceduralRandomness.value[runtimeFolderIndex] = nextValue;
                }

                if (prop === 'depthFactorColor' || prop === 'depthFactorNearColor' || prop === 'depthFactorFarColor') {
                    updateRampUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, true);
                }
                material.uniformsNeedUpdate = true;
            }
        }

        const changedOpacityBucket = (prop === 'opacity') && (((Number(oldVal) >= 0.995) !== (Number(nextValue) >= 0.995)));
        const isNameProp = prop === 'name';
        const canLiveUpdateFolderOpacity =
            isFolder &&
            prop === 'opacity' &&
            runtimeFolderIndex >= 0 &&
            !!(material.userData.layerUniforms && material.userData.layerUniforms.uFolderOpacities);
        const requiresRebuild =
            ((!isNameProp && isFolder && !canLiveUpdateFolderOpacity) || (prop === 'blendMode') || (prop === 'useAlpha') || (prop === 'sourceType') || (prop === 'vertexColorAttribute') || changedOpacityBucket);
        const animationConfigChanged = (prop === 'animateTexture') || (prop === 'syncAnimation') || (prop === 'spriteSheetColumns') || (prop === 'spriteSheetRows') || (prop === 'mappingType');

        if (requiresRebuild) {
            engine.rebuildMaterialLayers(material);
        } else if (!isFolder && animationConfigChanged && runtimeLayerIndex >= 0) {
            touchLayerAnimation(material, true, false);
        }

        if (prop === 'blendMode' || prop === 'mappingType' || prop === 'sourceType' || prop === 'vertexColorAttribute' || prop === 'proceduralTextureType' || prop === 'opticsEnabled' || isNameProp) {
            refreshInspector();
        }

        material.userData.textureLayers = tree;
        material._unsaved = true;
        markSceneDirty();
        if (!isNameProp) requestViewportRefresh(engine, material);
    }

    function uiSetLayerRampColor(matPath, layerPath, stopIndex, value) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const material = engine.materialCache.get(engine.absolutizePath(matPath));
        if (!material) return;

        const tree = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(tree, layerPath);
        const resolvedNode = getTextureLayerNodeByPath(tree, resolvedPath);
        if (!resolvedNode || !resolvedNode.node) return;

        const layer = resolvedNode.node;
        const colors = ensureLayerRampColors(layer);
        const stops = ensureLayerRampStops(layer, colors.length);
        const index = Math.min(colors.length - 1, Math.max(0, Math.floor(Number(stopIndex) || 0)));
        colors[index] = normalizeColorHex(value, colors[index]);
        syncLayerRampLegacyFields(layer, colors, stops);

        const isFolder = !!layer.isFolder;
        const runtimeLayerIndex = isFolder ? -1 : resolveRuntimeLayerIndex(engine, material, resolvedPath);
        const runtimeFolderIndex = isFolder ? resolveRuntimeFolderIndex(engine, material, resolvedPath) : -1;
        if (material.userData.layerUniforms) {
            if (!isFolder && runtimeLayerIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeLayerIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, false);
            } else if (isFolder && runtimeFolderIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, true);
            }
            material.uniformsNeedUpdate = true;
        }

        material.userData.textureLayers = tree;
        material._unsaved = true;
        markSceneDirty();
        requestViewportRefresh(engine, material);
    }

    function uiSetLayerRampStopPosition(matPath, layerPath, stopIndex, value) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const material = engine.materialCache.get(engine.absolutizePath(matPath));
        if (!material) return;

        const tree = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(tree, layerPath);
        const resolvedNode = getTextureLayerNodeByPath(tree, resolvedPath);
        if (!resolvedNode || !resolvedNode.node) return;

        const layer = resolvedNode.node;
        const colors = ensureLayerRampColors(layer);
        const stops = ensureLayerRampStops(layer, colors.length);
        const index = Math.min(stops.length - 1, Math.max(0, Math.floor(Number(stopIndex) || 0)));

        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) return;

        const minPosition = index <= 0 ? 0 : stops[index - 1] + 0.001;
        const maxPosition = index >= stops.length - 1 ? 1.0 : stops[index + 1] - 0.001;
        stops[index] = Math.min(maxPosition, Math.max(minPosition, Math.min(1, Math.max(0, numericValue))));
        syncLayerRampLegacyFields(layer, colors, stops);

        const isFolder = !!layer.isFolder;
        const runtimeLayerIndex = isFolder ? -1 : resolveRuntimeLayerIndex(engine, material, resolvedPath);
        const runtimeFolderIndex = isFolder ? resolveRuntimeFolderIndex(engine, material, resolvedPath) : -1;
        if (material.userData.layerUniforms) {
            if (!isFolder && runtimeLayerIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeLayerIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, false);
            } else if (isFolder && runtimeFolderIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, true);
            }
            material.uniformsNeedUpdate = true;
        }

        material.userData.textureLayers = tree;
        material._unsaved = true;
        markSceneDirty();
        requestViewportRefresh(engine, material);
    }

    function uiAdjustLayerRampColorCount(matPath, layerPath, delta, anchorIndex = null) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const material = engine.materialCache.get(engine.absolutizePath(matPath));
        if (!material) return;

        const tree = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(tree, layerPath);
        const resolvedNode = getTextureLayerNodeByPath(tree, resolvedPath);
        if (!resolvedNode || !resolvedNode.node) return;

        const layer = resolvedNode.node;
        const colors = ensureLayerRampColors(layer);
        const stops = ensureLayerRampStops(layer, colors.length);
        const direction = Math.sign(Number(delta) || 0);
        if (direction === 0) return;
        const anchor = Math.min(colors.length - 1, Math.max(0, Math.floor(Number(anchorIndex))));

        if (direction > 0 && colors.length < MAX_LAYER_RAMP_COLOR_COUNT) {
            const insertIndex = Number.isFinite(anchor)
                ? Math.min(colors.length - 1, Math.max(1, anchor + 1))
                : Math.max(1, colors.length - 1);
            const previousColor = colors[Math.max(0, insertIndex - 1)];
            const nextColor = colors[Math.min(colors.length - 1, insertIndex)];
            colors.splice(insertIndex, 0, mixColorHex(previousColor, nextColor, 0.5));
            const previousStop = stops[Math.max(0, insertIndex - 1)];
            const nextStop = stops[Math.min(stops.length - 1, insertIndex)];
            stops.splice(insertIndex, 0, previousStop + (nextStop - previousStop) * 0.5);
        } else if (direction < 0 && colors.length > MIN_LAYER_RAMP_COLOR_COUNT) {
            const removeIndex = Number.isFinite(anchor) && anchor > 0 && anchor < colors.length - 1
                ? anchor
                : colors.length - 2;
            colors.splice(removeIndex, 1);
            stops.splice(removeIndex, 1);
        } else {
            return;
        }

        syncLayerRampLegacyFields(layer, colors, stops);

        const isFolder = !!layer.isFolder;
        const runtimeLayerIndex = isFolder ? -1 : resolveRuntimeLayerIndex(engine, material, resolvedPath);
        const runtimeFolderIndex = isFolder ? resolveRuntimeFolderIndex(engine, material, resolvedPath) : -1;
        if (material.userData.layerUniforms) {
            if (!isFolder && runtimeLayerIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeLayerIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, false);
            } else if (isFolder && runtimeFolderIndex >= 0) {
                updateRampUniformBlock(material.userData.layerUniforms, runtimeFolderIndex, layer.depthFactorRampColors, layer.depthFactorRampStops, true);
            }
            material.uniformsNeedUpdate = true;
        }

        material.userData.textureLayers = tree;
        material._unsaved = true;
        markSceneDirty();
        refreshInspector();
        requestViewportRefresh(engine, material);
    }

    const controller = {
        uiUpdateLayerProperty,
        uiSetLayerRampColor,
        uiSetLayerRampStopPosition,
        uiIncreaseLayerRampColors: (matPath, layerPath, anchorIndex = null) => uiAdjustLayerRampColorCount(matPath, layerPath, 1, anchorIndex),
        uiDecreaseLayerRampColors: (matPath, layerPath, anchorIndex = null) => uiAdjustLayerRampColorCount(matPath, layerPath, -1, anchorIndex),
        installGlobals() {
            windowRef.uiUpdateLayerProperty = uiUpdateLayerProperty;
            windowRef.uiSetLayerRampColor = uiSetLayerRampColor;
            windowRef.uiSetLayerRampStopPosition = uiSetLayerRampStopPosition;
            windowRef.uiIncreaseLayerRampColors = controller.uiIncreaseLayerRampColors;
            windowRef.uiDecreaseLayerRampColors = controller.uiDecreaseLayerRampColors;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__textureLayerPropertyController = controller;
    setEditorContextValue('textureLayerPropertyController', controller);
    return controller;
}
