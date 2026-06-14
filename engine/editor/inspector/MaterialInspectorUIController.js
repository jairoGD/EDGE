import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { createColorRampUIController } from './ColorRampUI.js?v=2';
import {
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';
import {
    applyShaderGraphMaterialState,
    getMaterialShaderGraphOutputValues,
    getMaterialShaderGraphTexturePaths,
    syncMaterialBaseColorNode,
    syncMaterialValueNode
} from '../../shared/MaterialShaderGraph.js?v=28';
import { Vector2 } from '../../math/Vector2.js';

export function createMaterialInspectorUIController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__materialInspectorUIController) return windowRef.__materialInspectorUIController;

    const window = windowRef;
    const document = documentRef;

    const shouldMinifyJsonAsset = (path) => {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.mat');
    };

    const createInspectorSection = (...args) => {
        if (typeof options.createInspectorSection === 'function') return options.createInspectorSection(...args);
        if (typeof windowRef.createInspectorSection === 'function') return windowRef.createInspectorSection(...args);
        return '';
    };

    const markSceneDirty = (...args) => {
        if (typeof options.markSceneDirty === 'function') return options.markSceneDirty(...args);
        if (typeof windowRef.markSceneDirty === 'function') return windowRef.markSceneDirty(...args);
        return undefined;
    };

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };

    const refreshInspector = (...args) => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector(...args);
        return undefined;
    };
    const saveMaterial = (...args) => {
        if (typeof options.saveMaterial === 'function') return options.saveMaterial(...args);
        if (typeof windowRef.saveMaterial === 'function') return windowRef.saveMaterial(...args);
        return undefined;
    };
    const toInspectorHexColor = (value, fallback = '#ffffff') => {
        if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
        const source = value && typeof value === 'object' ? value : null;
        const read = (key, altKey) => {
            const numberValue = Number(source && (source[key] ?? source[altKey]));
            return Number.isFinite(numberValue) ? Math.max(0, Math.min(1, numberValue)) : null;
        };
        const r = read('r', 'x');
        const g = read('g', 'y');
        const b = read('b', 'z');
        if (r == null || g == null || b == null) return fallback;
        const part = (component) => Math.round(component * 255).toString(16).padStart(2, '0');
        return `#${part(r)}${part(g)}${part(b)}`;
    };
    const getMaterialColorHex = (material) => {
        const outputValues = getMaterialShaderGraphOutputValues(material);
        if (outputValues && outputValues.baseColor && outputValues.baseColor.kind === 'color') {
            return toInspectorHexColor(outputValues.baseColor.value);
        }
        if (material && material.color && typeof material.color.getHexString === 'function') {
            return `#${material.color.getHexString()}`;
        }
        return '#ffffff';
    };
    const applyMaterialShaderGraphFromInspector = (material, materialPath = '') => {
        if (!material) return false;
        const engine = windowRef.engineRef;
        const applyOptions = {
            THREE: windowRef.THREE || globalThis.THREE,
            disposeTextures: false,
            loadTexture: (texturePath, _mapProp = '', textureOptions = {}) => {
                if (!texturePath || !engine || typeof engine.loadManagedTextureAsset !== 'function') return null;
                return engine.loadManagedTextureAsset(texturePath, {
                    flipY: !!(material.userData && material.userData.textureFlipY),
                    textureRole: _mapProp,
                    onLoad: textureOptions.onLoad
                });
            }
        };
        applyShaderGraphMaterialState(material, applyOptions);
        if (engine && materialPath && typeof engine.syncMaterialAssetInstancesInScene === 'function') {
            engine.syncMaterialAssetInstancesInScene(materialPath, material, applyOptions);
        }
        return true;
    };
    const syncMaterialScalarNodeFromInspector = (material, prop, value, materialPath = '') => {
        if (!material) return false;
        if (prop === 'roughness') {
            syncMaterialValueNode(material, 'roughness', value);
        } else if (prop === 'metalness') {
            syncMaterialValueNode(material, 'metalness', value);
        } else if (prop === 'opacity') {
            syncMaterialValueNode(material, 'alpha', value);
        } else {
            return false;
        }
        applyMaterialShaderGraphFromInspector(material, materialPath);
        return true;
    };
    const colorRampUI = createColorRampUIController({
        windowRef,
        documentRef,
        refreshInspector
    });

        window.uiOpenMaterialShaderEditor = function (matPath) {
            const materialPath = String(matPath || '').trim();
            if (!materialPath) {
                showToast('No material selected.', 'warning');
                return;
            }
            window.__shaderEditorCurrentMaterialPath = materialPath;
            const layoutMgr = window.layoutMgr;
            if (!layoutMgr || typeof layoutMgr.openPanel !== 'function') {
                showToast('Layout manager is not ready.', 'error');
                return;
            }
            const existingPanel = Array.isArray(layoutMgr.panels)
                ? layoutMgr.panels.find((panel) => panel && panel.type === 'shadereditor')
                : null;
            if (!existingPanel) {
                layoutMgr.openPanel('shadereditor', {
                    materialPath,
                    fixedTitle: 'Shader Editor'
                });
            } else {
                existingPanel.options = existingPanel.options || {};
                existingPanel.options.materialPath = materialPath;
                if (existingPanel.isFloating && typeof layoutMgr.bringPanelToFront === 'function') {
                    layoutMgr.bringPanelToFront(existingPanel);
                } else if (existingPanel.parent && existingPanel.parent.isFloating && typeof layoutMgr.bringPanelToFront === 'function') {
                    layoutMgr.bringPanelToFront(existingPanel.parent);
                }
            }
            if (typeof window.refreshShaderEditorPanel === 'function') {
                window.refreshShaderEditorPanel(materialPath);
            }
        };

        window.buildMatInspectorHTML = function (material, absPath, idPrefix = "mat-") {
            const toHex = (color) => '#' + color.getHexString();
            const matType = material.type || 'MeshStandardMaterial';
            const isPBR = matType === 'MeshStandardMaterial';
            const isToon = matType === 'MeshToonMaterial';
            const supportsPBR = isPBR || matType === 'MeshPhongMaterial';
            const toonLightThreshold = (() => {
                const value = Number(material.toonLightThreshold);
                if (!Number.isFinite(value)) return 0.7;
                return Math.min(Math.max(value, 0), 1);
            })();
            const layerTransparencyMode = (() => {
                const raw = String((material.userData && material.userData.layerTransparencyMode) || 'classic').toLowerCase();
                if (raw === 'hash' || raw === 'auto') return raw;
                return 'classic';
            })();
            const renderPriority = (() => {
                const value = Number(material.userData && material.userData.renderPriority);
                return Number.isFinite(value) ? value : 0;
            })();
            const faceOrientation = (() => {
                const raw = String(
                    (material.userData && material.userData.faceOrientation)
                    || material.faceOrientation
                    || 'normal'
                ).toLowerCase();
                if (raw === 'srinkwrap') return 'shrinkwrap';
                if (raw === 'billboard' || raw === 'halo' || raw === 'shadow' || raw === 'shrinkwrap') return raw;
                return 'normal';
            })();
            const shrinkwrapRayDistance = (() => {
                const value = Number(material.userData && material.userData.shrinkwrapRayDistance);
                if (!Number.isFinite(value)) return 1.0;
                return Math.max(0.001, value);
            })();
            const shrinkwrapOffset = (() => {
                const value = Number(
                    (material.userData && material.userData.shrinkwrapOffset) !== undefined
                        ? material.userData.shrinkwrapOffset
                        : material.shrinkwrapOffset
                );
                if (!Number.isFinite(value)) return 0.02;
                return value;
            })();
            const shrinkwrapTag = (() => {
                const raw = (
                    (material.userData && material.userData.shrinkwrapTag)
                    ?? material.shrinkwrapTag
                    ?? ''
                );
                return String(raw || '').trim();
            })();
            const projectTags = (() => {
                const rawTags = (typeof window.getProjectTags === 'function')
                    ? window.getProjectTags()
                    : window.projectTags;
                if (!Array.isArray(rawTags)) return [];
                const seen = new Set();
                const out = [];
                rawTags.forEach((entry) => {
                    const safe = String(entry || '').trim();
                    if (!safe) return;
                    const key = safe.toLowerCase();
                    if (seen.has(key)) return;
                    seen.add(key);
                    out.push(safe);
                });
                return out;
            })();
            const shrinkwrapTagOptions = (() => {
                const values = [...projectTags];
                if (shrinkwrapTag && !values.some((tag) => tag.toLowerCase() === shrinkwrapTag.toLowerCase())) {
                    values.push(shrinkwrapTag);
                }
                return values;
            })();
            const materialReceiveShadow = material.userData && material.userData.materialReceiveShadow !== undefined
                ? !!material.userData.materialReceiveShadow
                : true;
            const materialCastShadow = material.userData && material.userData.materialCastShadow !== undefined
                ? !!material.userData.materialCastShadow
                : true;
            const standardTexturePaths = getMaterialShaderGraphTexturePaths(material);
            const absPathJs = absPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            const standardTextureSettings = (material.userData && material.userData.standardTextureSettings && typeof material.userData.standardTextureSettings === 'object')
                ? material.userData.standardTextureSettings
                : {};
            const getTextureAlphaValue = (prop) => {
                const value = Number(standardTextureSettings[prop] && standardTextureSettings[prop].alpha);
                return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 1;
            };
            const getNormalStrengthValue = () => {
                const value = Number(material.normalScale && material.normalScale.x);
                return Number.isFinite(value) ? Math.min(Math.max(value, 0), 4) : 1;
            };
            const hasStandardTexture = (prop) => {
                const savedPath = standardTexturePaths[prop];
                if (typeof savedPath === 'string' && savedPath) return true;
                const tex = material[prop];
                return !!(tex && tex.isTexture);
            };
            const mapGeneralControls = {
                roughnessMap: { prop: 'roughness', label: 'Roughness', fallback: 0.5 },
                metalnessMap: { prop: 'metalness', label: 'Metalness', fallback: 0 },
                alphaMap: { prop: 'opacity', label: 'Opacity', fallback: 1 },
                emissiveMap: { prop: 'emissiveIntensity', label: 'Intensity', fallback: 1 },
                aoMap: { prop: 'aoMapIntensity', label: 'AO Intensity', fallback: 1 },
                bumpMap: { prop: 'bumpScale', label: 'Bump Scale', fallback: 1 }
            };
            const getMaterialNumberValue = (prop, fallback = 1) => {
                const value = Number(material[prop]);
                return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : fallback;
            };
            const getMaterialTextureLabel = (prop) => {
                const savedPath = standardTexturePaths[prop];
                if (typeof savedPath === 'string' && savedPath) {
                    return savedPath.replace(/\\/g, '/').split('/').pop();
                }
                const tex = material[prop];
                if (tex && tex.isTexture) return tex.name || 'Embedded';
                return 'None';
            };
            const getMaterialTexturePreviewStyle = (prop) => {
                const savedPath = standardTexturePaths[prop];
                if (typeof savedPath !== 'string' || !savedPath) return 'background:var(--editor-surface-2);';
                const previewUrl = typeof window.uiGetTexturePreviewUrl === 'function'
                    ? window.uiGetTexturePreviewUrl(savedPath)
                    : '';
                return previewUrl
                    ? `background-color:#111; background-image:url('${previewUrl}'); background-size:cover; background-position:center;`
                    : 'background:var(--editor-surface-2);';
            };
            const buildMaterialMapCard = (slot) => {
                const label = escapeInspectorHtml(slot.label || slot.prop);
                const prop = String(slot.prop || '').trim();
                const textureLabel = escapeInspectorHtml(getMaterialTextureLabel(prop));
                const cardOpacity = slot.enabled === false ? '0.45' : '1';
                const pointerEvents = slot.enabled === false ? 'none' : 'auto';
                const title = slot.enabled === false
                    ? escapeInspectorHtml(slot.disabledTitle || 'Not supported by this shader type.')
                    : `Pick ${label} texture`;
                const textureIsSet = hasStandardTexture(prop);
                const generalControl = mapGeneralControls[prop] || null;
                const useGeneralControl = prop !== 'normalMap' && generalControl && !textureIsSet;
                const controlName = prop === 'normalMap' ? 'strength' : (useGeneralControl ? 'general' : 'alpha');
                const sliderId = `${idPrefix}map-${prop.replace(/[^a-zA-Z0-9_-]/g, '')}-${controlName}`;
                const sliderValue = prop === 'normalMap'
                    ? getNormalStrengthValue()
                    : (useGeneralControl
                        ? getMaterialNumberValue(generalControl.prop, generalControl.fallback)
                        : getTextureAlphaValue(prop));
                const sliderLabel = prop === 'normalMap' ? 'Strength' : (useGeneralControl ? generalControl.label : 'Alpha');
                const sliderMax = prop === 'normalMap' ? '4' : '1';
                const sliderStep = prop === 'normalMap' ? '0.01' : '0.01';
                return `
                    <div class="material-map-card" title="${title}"
                         onclick="window.uiPickMaterialTexture('${absPathJs}', '${prop}', this)"
                         style="opacity:${cardOpacity}; pointer-events:${pointerEvents}; min-width:0; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-1) 88%, transparent); padding:7px; cursor:pointer;">
                        <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                            <div style="width:30px; height:24px; flex:0 0 30px; border-radius:4px; border:1px solid var(--editor-border-strong); ${getMaterialTexturePreviewStyle(prop)}"></div>
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:10px; font-weight:700; color:var(--editor-text); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${label}</div>
                                <div style="font-size:9px; color:var(--editor-text-soft); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${textureLabel}</div>
                            </div>
                            <span style="font-size:8px; color:#666;">v</span>
                        </div>
                        <div style="margin-top:7px;" onclick="event.stopPropagation();">
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:3px;">
                                <span style="font-size:9px; color:var(--editor-text-soft);">${sliderLabel}</span>
                                <span id="val-${sliderId}" style="font-size:9px; color:var(--editor-accent);">${sliderValue.toFixed(2)}</span>
                            </div>
                            <input type="range"
                                   id="${sliderId}"
                                   class="material-map-slider"
                                   data-map-prop="${prop}"
                                   data-map-control="${controlName}"
                                   data-general-prop="${useGeneralControl ? generalControl.prop : ''}"
                                   value="${sliderValue}"
                                   step="${sliderStep}"
                                   min="0"
                                   max="${sliderMax}"
                                   style="width:100%; cursor:pointer;">
                        </div>
                    </div>
                `;
            };
            const shaderOptions = [
                { value: 'MeshStandardMaterial', label: 'PBR (Standard)' },
                { value: 'MeshPhongMaterial', label: 'Phong' },
                { value: 'MeshLambertMaterial', label: 'Lambert' },
                { value: 'MeshBasicMaterial', label: 'Unlit (Basic)' },
                { value: 'MeshToonMaterial', label: 'Toon' },
            ];
            const escapeInspectorHtml = (value) => String(value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
            const formatCompactNumber = (value, digits = 3) => {
                const numeric = Number(value);
                return Number.isFinite(numeric) ? numeric.toFixed(digits) : Number(0).toFixed(digits);
            };
            const buildCompactFloatField = (label, value, oninput, options = {}) => {
                const {
                    step = '0.01',
                    min = null,
                    max = null,
                    digits = 3,
                    width = 78
                } = options;
                return `
                    <div class="ins-field" style="margin-top:8px;">
                        <div style="display:grid; grid-template-columns:minmax(0, 1fr) ${width}px; gap:8px; align-items:center;">
                            <label class="ins-label" style="margin:0; font-size:10px;">${label}</label>
                            <input type="number"
                                   value="${formatCompactNumber(value, digits)}"
                                   step="${step}"
                                   ${min !== null && min !== undefined ? `min="${min}"` : ''}
                                   ${max !== null && max !== undefined ? `max="${max}"` : ''}
                                   oninput="${oninput}"
                                   class="ins-input"
                                   style="width:100%; padding:2px 6px; text-align:right;">
                        </div>
                    </div>
                `;
            };
            const buildCompactVector3Field = (label, vectorValues, oninputHandlers, options = {}) => {
                const {
                    step = '0.01',
                    min = null,
                    max = null,
                    digits = 3
                } = options;
                const values = Array.isArray(vectorValues) ? vectorValues : [1, 1, 1];
                const handlers = Array.isArray(oninputHandlers) ? oninputHandlers : ['', '', ''];
                const axisLabels = ['X', 'Y', 'Z'];
                return `
                    <div class="ins-field" style="margin-top:8px;">
                        <div style="display:grid; grid-template-columns:42px minmax(0, 1fr); gap:8px; align-items:center;">
                            <label class="ins-label" style="margin:0; font-size:10px;">${label}</label>
                            <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:4px;">
                                ${axisLabels.map((axisLabel, axisIndex) => `
                                    <div style="display:grid; grid-template-columns:12px minmax(0, 1fr); gap:3px; align-items:center;">
                                        <span style="font-size:9px; color:var(--editor-text-soft); text-align:center;">${axisLabel}</span>
                                        <input type="number"
                                               value="${formatCompactNumber(values[axisIndex], digits)}"
                                               step="${step}"
                                               ${min !== null && min !== undefined ? `min="${min}"` : ''}
                                               ${max !== null && max !== undefined ? `max="${max}"` : ''}
                                               oninput="${handlers[axisIndex] || ''}"
                                               class="ins-input"
                                               style="width:100%; padding:2px 4px; text-align:right;">
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
            };
            const buildCompactVector2Field = (label, vectorValues, oninputHandlers, axisLabels = ['X', 'Y'], options = {}) => {
                const {
                    step = '0.01',
                    min = null,
                    max = null,
                    digits = 3
                } = options;
                const values = Array.isArray(vectorValues) ? vectorValues : [0, 0];
                const handlers = Array.isArray(oninputHandlers) ? oninputHandlers : ['', ''];
                return `
                    <div class="ins-field" style="margin-top:8px;">
                        <div style="display:grid; grid-template-columns:42px minmax(0, 1fr); gap:8px; align-items:center;">
                            <label class="ins-label" style="margin:0; font-size:10px;">${label}</label>
                            <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:4px;">
                                ${axisLabels.map((axisLabel, axisIndex) => `
                                    <div style="display:grid; grid-template-columns:12px minmax(0, 1fr); gap:3px; align-items:center;">
                                        <span style="font-size:9px; color:var(--editor-text-soft); text-align:center;">${axisLabel}</span>
                                        <input type="number"
                                               value="${formatCompactNumber(values[axisIndex], digits)}"
                                               step="${step}"
                                               ${min !== null && min !== undefined ? `min="${min}"` : ''}
                                               ${max !== null && max !== undefined ? `max="${max}"` : ''}
                                               oninput="${handlers[axisIndex] || ''}"
                                               class="ins-input"
                                               style="width:100%; padding:2px 4px; text-align:right;">
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
            };
            const getLayerTextureFilename = (layer) => {
                if (!layer || typeof layer.path !== 'string' || !layer.path) return '';
                const normalizedPath = layer.path.replace(/\\/g, '/');
                const parts = normalizedPath.split('/').filter(Boolean);
                return parts.length > 0 ? parts[parts.length - 1] : normalizedPath;
            };
            const proceduralTextureOptions = [
                { value: 0, label: 'Brick Texture' },
                { value: 1, label: 'Checker Texture' },
                { value: 2, label: 'Gradient Texture' },
                { value: 3, label: 'Magic Texture' },
                { value: 4, label: 'Noise Texture' },
                { value: 5, label: 'Voronoi Texture' },
                { value: 6, label: 'Wave Texture' },
                { value: 7, label: 'White Noise Texture' }
            ];
            const getProceduralTextureTypeValue = (layer) => {
                const value = Math.floor(Number(layer && layer.proceduralTextureType) || 0);
                return Math.min(7, Math.max(0, value));
            };
            const getProceduralTextureLabel = (layer) => {
                const textureType = getProceduralTextureTypeValue(layer);
                const entry = proceduralTextureOptions.find((option) => option.value === textureType);
                return entry ? entry.label : 'Procedural Texture';
            };
            const getLayerSourceTypeValue = (layer) => {
                const sourceType = Math.floor(Number(layer && layer.sourceType) || 0);
                if (sourceType === 3) return 0;
                return Math.min(5, Math.max(0, sourceType));
            };
            const getLayerSourceLabel = (layer) => {
                const sourceType = getLayerSourceTypeValue(layer);
                if (sourceType === 1) return 'Depth Factor';
                if (sourceType === 2) return 'Vertex Paint';
                if (sourceType === 4) return 'Fresnel';
                if (sourceType === 5) return 'Procedural Texture';
                return 'Bitmap';
            };
            const getLayerDisplayName = (layer) => {
                if (!layer) return 'Layer';
                const customName = typeof layer.name === 'string' ? layer.name.trim() : '';
                if (customName) return customName;
                if (layer.isFolder) return 'Folder';
                const sourceType = getLayerSourceTypeValue(layer);
                if (sourceType === 1) return 'Depth Factor';
                if (sourceType === 2) return 'Vertex Paint';
                if (sourceType === 4) return 'Fresnel';
                if (sourceType === 5) return getProceduralTextureLabel(layer);
                const textureName = getLayerTextureFilename(layer);
                return textureName || 'Empty Layer';
            };
            const getLayerPreviewHtml = (layer) => {
                if (layer && layer.isFolder) {
                    const folderIcon = typeof window.uiIcon === 'function' ? window.uiIcon('folder') : '[F]';
                    return `
                        <div style="width:18px; height:18px; border-radius:4px; border:1px solid var(--editor-border-strong); background:color-mix(in srgb, var(--editor-accent) 14%, var(--editor-surface-2)); display:flex; align-items:center; justify-content:center; flex:none; color:var(--editor-text);">
                            <span class="icon-glyph" style="font-size:11px; line-height:1;">${folderIcon}</span>
                        </div>
                    `;
                }

                const sourceType = getLayerSourceTypeValue(layer);
                const texturePath = sourceType === 0 ? String(layer && layer.path ? layer.path : '').trim() : '';
                if (texturePath && window.engineRef && typeof window.engineRef.absolutizePath === 'function') {
                    const previewUrl = `/fs/read?path=${encodeURIComponent(window.engineRef.absolutizePath(texturePath))}`;
                    return `
                        <div style="width:18px; height:18px; border-radius:4px; border:1px solid var(--editor-border-strong); background-color:#ffffff; background-image:url('${previewUrl}'); background-size:cover; background-position:center; flex:none;"></div>
                    `;
                }

                return `<div style="width:18px; height:18px; border-radius:4px; border:1px solid var(--editor-border-strong); background:#ffffff; flex:none;"></div>`;
            };
            const getVertexColorLabel = (value) => {
                const normalized = typeof value === 'string' ? value.trim() : '';
                if (!normalized) return 'Vertex Color 0';
                if (normalized === 'color') return 'Vertex Color 0';
                const match = /^color_(\d+)$/i.exec(normalized);
                if (match) return `Vertex Color ${Number(match[1])}`;
                return normalized;
            };
            const getMaterialVertexColorOptions = () => {
                const engine = window.engineRef;
                if (!engine || typeof engine.getMaterialVertexColorAttributeOptions !== 'function') {
                    return [{ name: 'color', label: 'Vertex Color 0', itemSize: 3 }];
                }
                const options = engine.getMaterialVertexColorAttributeOptions(material);
                if (!Array.isArray(options) || options.length === 0) {
                    return [{ name: 'color', label: 'Vertex Color 0', itemSize: 3 }];
                }
                return options.map((option) => {
                    const name = option && typeof option.name === 'string' && option.name.trim()
                        ? option.name.trim()
                        : 'color';
                    const label = option && typeof option.label === 'string' && option.label.trim()
                        ? option.label.trim()
                        : getVertexColorLabel(name);
                    const itemSize = Number(option && option.itemSize);
                    return {
                        name,
                        label,
                        itemSize: Number.isFinite(itemSize) ? itemSize : 3
                    };
                });
            };

            let html = '';

            // 1. BASE + PBR PROPERTIES (combined)
            const supportsNormalMap = matType === 'MeshStandardMaterial' || matType === 'MeshPhongMaterial';
            const materialMapSlots = [
                { prop: 'map', label: 'Albedo' },
                { prop: 'normalMap', label: 'Normal', enabled: supportsNormalMap },
                { prop: 'aoMap', label: 'AO' },
                { prop: 'roughnessMap', label: 'Roughness', enabled: isPBR },
                { prop: 'metalnessMap', label: 'Metalness', enabled: isPBR },
                { prop: 'emissiveMap', label: 'Emissive', enabled: matType !== 'MeshBasicMaterial' },
                { prop: 'alphaMap', label: 'Alpha' },
                { prop: 'bumpMap', label: 'Bump', enabled: supportsNormalMap }
            ];
            const materialMapsContent = `
                <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--editor-border);">
                    <div style="font-size:10px; font-weight:700; color:var(--editor-text-soft); text-transform:uppercase; letter-spacing:.04em; margin-bottom:7px;">Texture Maps</div>
                    <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:7px;">
                        ${materialMapSlots.map(buildMaterialMapCard).join('')}
                    </div>
                </div>
            `;

            const baseContent = `
                <div class="inspector-material-meta-row">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 30px;">Name</label>
                    <input type="text" value="${escapeInspectorHtml(material.name)}" disabled
                           style="flex: 1; background: var(--editor-surface-1); color: #666; border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px; cursor: not-allowed;">
                </div>
                <div class="inspector-material-meta-row">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 30px;">Shader</label>
                    <select id="${idPrefix}shader-type" style="flex:1; background:var(--editor-surface-1); color:var(--editor-text); border:1px solid var(--editor-border-strong); padding:3px 6px; font-size:11px; cursor:pointer;">
                        ${shaderOptions.map(o => `<option value="${o.value}" ${matType === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}
                    </select>
                </div>
                <button type="button" class="gc-btn-small" style="width:100%; padding:6px 10px; margin:0 0 8px 0; font-weight:700;" onclick="window.uiOpenMaterialShaderEditor('${absPathJs}')">Edit Shader Nodes</button>
                ${window.editorUI.row('Color', window.editorUI.color(idPrefix + 'color', getMaterialColorHex(material)))}
                ${window.editorUI.row('Emissive', window.editorUI.color(idPrefix + 'emissive', '#' + (material.emissive ? material.emissive.getHexString() : '000000')))}
                ${window.editorUI.row('Opacity', `<span id="val-${idPrefix}opacity" style="font-size:10px; color:var(--editor-text-muted); margin-right:4px;">${material.opacity.toFixed(1)}</span>` + window.editorUI.input(idPrefix + 'opacity', material.opacity, 'range', `step="0.1" min="0" max="1" style="width:50px;" oninput="document.getElementById('val-${idPrefix}opacity').innerText = parseFloat(this.value).toFixed(1)"`))}
                ${materialMapsContent}
                <div class="ins-field" style="margin-top:6px;">
                    <label class="ins-label" style="font-size:11px; margin-bottom:4px;">Transparency Method</label>
                    <select id="${idPrefix}transparency-mode" class="ins-input" style="padding:2px;">
                        <option value="classic" ${layerTransparencyMode === 'classic' ? 'selected' : ''}>Classic (Blend)</option>
                        <option value="hash" ${layerTransparencyMode === 'hash' ? 'selected' : ''}>Hash (Dithered)</option>
                        <option value="auto" ${layerTransparencyMode === 'auto' ? 'selected' : ''}>Auto</option>
                    </select>
                </div>
                <div class="ins-field" style="margin-top:6px;">
                    <label class="ins-label" style="font-size:11px; margin-bottom:4px;">Face Orientation</label>
                    <select id="${idPrefix}face-orientation" class="ins-input" style="padding:2px;">
                        <option value="normal" ${faceOrientation === 'normal' ? 'selected' : ''}>Normal</option>
                        <option value="billboard" ${faceOrientation === 'billboard' ? 'selected' : ''}>Billboard</option>
                        <option value="halo" ${faceOrientation === 'halo' ? 'selected' : ''}>Halo</option>
                        <option value="shadow" ${faceOrientation === 'shadow' ? 'selected' : ''}>Shadow</option>
                        <option value="shrinkwrap" ${faceOrientation === 'shrinkwrap' ? 'selected' : ''}>Shrinkwrap</option>
                    </select>
                </div>
                ${faceOrientation === 'shrinkwrap'
                    ? `
                    <div class="ins-field" style="margin-top:6px;">
                        <div style="display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr); gap:8px;">
                            <div style="display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:6px;">
                                <label class="ins-label" style="margin:0; font-size:11px; white-space:nowrap;">Dist</label>
                                <input type="number" id="${idPrefix}shrinkwrap-distance" value="${shrinkwrapRayDistance.toFixed(3)}" step="0.05" min="0.001" class="ins-input" style="width:100%; text-align:right;">
                            </div>
                            <div style="display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:6px;">
                                <label class="ins-label" style="margin:0; font-size:11px; white-space:nowrap;">Offset</label>
                                <input type="number" id="${idPrefix}shrinkwrap-offset" value="${shrinkwrapOffset.toFixed(3)}" step="0.005" class="ins-input" style="width:100%; text-align:right;">
                            </div>
                            <div style="display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:6px;">
                                <label class="ins-label" style="margin:0; font-size:11px; white-space:nowrap;">Tag</label>
                                <select id="${idPrefix}shrinkwrap-tag" class="ins-input" style="width:100%; padding:2px;">
                                    <option value="" ${!shrinkwrapTag ? 'selected' : ''}>None</option>
                                    ${shrinkwrapTagOptions.map((tag) => `<option value="${escapeInspectorHtml(tag)}" ${tag.toLowerCase() === shrinkwrapTag.toLowerCase() ? 'selected' : ''}>${escapeInspectorHtml(tag)}</option>`).join('')}
                                </select>
                            </div>
                        </div>
                    </div>
                    `
                    : ''
                }
                ${window.editorUI.row('Render Priority', `<input type="number" id="${idPrefix}render-priority" value="${renderPriority.toFixed(3)}" step="0.1" class="ins-input" style="width:100%; text-align:right;">`)}
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
                    <label style="font-size:11px; color:var(--editor-text-soft);">Double Sided</label>
                    ${window.editorUI.checkbox(idPrefix + 'doublesided', material.side === 2)}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
                    <label style="font-size:11px; color:var(--editor-text-soft);">Receive Shadow</label>
                    ${window.editorUI.checkbox(idPrefix + 'material-receive-shadow', materialReceiveShadow)}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
                    <label style="font-size:11px; color:var(--editor-text-soft);">Cast Shadow</label>
                    ${window.editorUI.checkbox(idPrefix + 'material-cast-shadow', materialCastShadow)}
                </div>
            `;
            html += createInspectorSection('Material Properties', baseContent, idPrefix + 'Base');

            if (isToon) {
                const toonContent = `
                    <div class="ins-field">
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                            <label class="ins-label" style="margin:0;">Shadow/Light Transition</label>
                            <span id="val-${idPrefix}toon-light-threshold" style="font-size:10px; color:var(--editor-accent);">${toonLightThreshold.toFixed(2)}</span>
                        </div>
                        <input type="range" id="${idPrefix}toon-light-threshold" value="${toonLightThreshold}" step="0.01" min="0" max="1" style="width:100%; cursor:pointer;">
                    </div>
                `;
                html += createInspectorSection('Toon Properties', toonContent, idPrefix + 'Toon');
            }

            html += `<div style="font-size:9px; color:var(--editor-border-strong); margin-top:10px; text-align:right; padding: 0 4px;">ID: ${material.uuid}</div>`;
            return html;

            // 3. TEXTURE LAYERS
            material.userData = material.userData || {};
            let layerTree = Array.isArray(material.userData.textureLayers) ? material.userData.textureLayers : [];
            if (!material.userData._textureLayerTreeInitialized) {
                layerTree = normalizeTextureLayerTree(layerTree);
                material.userData.textureLayers = layerTree;
                material.userData._textureLayerTreeInitialized = true;
            }
            const layers = flattenTextureLayerTree(layerTree, { includeCollapsedChildren: false });
            const layerStateKey = `activeLayer_${material.uuid}`;
            let activeLayerPath = textureLayerPathToString(window.inspectorSectionState[layerStateKey]);
            let activeLayerIndex = activeLayerPath ? layers.findIndex((entry) => entry.path === activeLayerPath) : -1;
            if (activeLayerIndex < 0 && layers.length > 0) {
                activeLayerIndex = 0;
                activeLayerPath = layers[0].path;
            }
            if (activeLayerIndex < 0) activeLayerPath = '';
            window.inspectorSectionState[layerStateKey] = activeLayerPath;
            const selectedLayerEntry = (activeLayerIndex >= 0 && activeLayerIndex < layers.length) ? layers[activeLayerIndex] : null;
            const selectedLayer = selectedLayerEntry ? selectedLayerEntry.node : null;

            const layerListItems = layers.map((entry, idx) => {
                const layer = entry.node;
                const isFolder = !!layer.isFolder;
                const isSelected = idx === activeLayerIndex;
                const entryName = getLayerDisplayName(layer);
                const moveUpDisabled = entry.index === 0;
                const moveDownDisabled = entry.index >= (entry.siblingCount - 1);
                const previousSiblingPath = entry.index > 0
                    ? textureLayerPathToString(entry.parentPathArray.concat(entry.index - 1))
                    : '';
                const previousSiblingEntry = previousSiblingPath
                    ? getTextureLayerNodeByPath(layerTree, previousSiblingPath)
                    : null;
                const indentDisabled = !(previousSiblingEntry && previousSiblingEntry.node && previousSiblingEntry.node.isFolder);
                const outdentDisabled = entry.depth === 0;
                const indent = Math.max(0, entry.depth) * 14;
                const entryPathJs = String(entry.path).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                return `
                    <div class="layer-item"
                         onclick="window.uiSelectTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}')"
                         style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px; border-bottom:1px solid var(--editor-border); background:${isSelected ? 'var(--editor-surface-active)' : 'var(--editor-surface-1)'}; cursor:pointer;">
                        <div style="display:flex; align-items:center; gap:6px; flex:1; min-width:0; padding-left:${indent}px;">
                            ${isFolder
                                ? `<button class="gc-btn-small" style="padding:1px 5px; min-width:18px; font-size:10px;" onclick="event.stopPropagation(); window.uiToggleTextureFolderCollapse('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}')">${layer.collapsed ? '+' : '-'}</button>`
                                : `<span style="width:18px; flex:none;"></span>`
                            }
                            ${getLayerPreviewHtml(layer)}
                            <span style="font-weight:600; font-size:11px; color:${isSelected ? 'var(--editor-text)' : 'var(--editor-text-soft)'}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                                ${escapeInspectorHtml(entryName)}
                            </span>
                        </div>
                        <div style="display:flex; gap:2px; flex:none;" onclick="event.stopPropagation()">
                            <button class="gc-btn-small" style="padding:0 3px; min-width:14px; height:16px; font-size:8px; line-height:1;" onclick="window.uiOutdentTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}')" ${outdentDisabled ? 'disabled' : ''}>&#9664;</button>
                            <button class="gc-btn-small" style="padding:0 3px; min-width:14px; height:16px; font-size:8px; line-height:1;" onclick="window.uiIndentTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}')" ${indentDisabled ? 'disabled' : ''}>&#9654;</button>
                            <button class="gc-btn-small" style="padding:0 3px; min-width:14px; height:16px; font-size:8px; line-height:1;" onclick="window.uiMoveTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}', -1)" ${moveUpDisabled ? 'disabled' : ''}>&#9650;</button>
                            <button class="gc-btn-small" style="padding:0 3px; min-width:14px; height:16px; font-size:8px; line-height:1;" onclick="window.uiMoveTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}', 1)" ${moveDownDisabled ? 'disabled' : ''}>&#9660;</button>
                            <button class="gc-btn-small" style="padding:0 3px; min-width:14px; height:16px; font-size:8px; line-height:1; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);" onclick="window.uiRemoveTextureLayer('${absPath.replace(/'/g, "\\'")}', '${entryPathJs}')">x</button>
                        </div>
                    </div>
                `;
            }).join('');

            let layerSettingsHtml = `<div style="padding: 8px 0; color:#666; font-size:11px;">No layers added.</div>`;
            if (selectedLayer) {
                const selectedLayerPath = selectedLayerEntry ? selectedLayerEntry.path : '';
                const absPathJs = absPath.replace(/'/g, "\\'");
                const selectedLayerPathJs = String(selectedLayerPath).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                const selectedLayerIsFolder = !!selectedLayer.isFolder;
                const selectedName = selectedLayerIsFolder
                    ? (selectedLayer.name && selectedLayer.name.trim() ? selectedLayer.name.trim() : 'Folder')
                    : (selectedLayer.path ? selectedLayer.path.split('/').pop() : 'Select Texture...');
                const selectedLayerNameValue = escapeInspectorHtml(selectedLayer.name || '');
                const selectedLayerNameLabel = selectedLayerIsFolder ? 'Folder Name' : 'Layer Name';
                const layerOpacity = (selectedLayer.opacity !== undefined ? selectedLayer.opacity : 1.0);
                const layerThreshold = (selectedLayer.alphaThreshold !== undefined ? selectedLayer.alphaThreshold : 0.15);
                const layerUseAlpha = !!selectedLayer.useAlpha;
                const layerIsCutout = selectedLayer.blendMode === 4;
                const layerIsNormalMap = selectedLayer.blendMode === 5;
                const layerIsMask = selectedLayer.blendMode === 6;
                const layerMaskInvert = !!selectedLayer.invertMask;
                const layerOpticsReflectionValue = Number(selectedLayer.opticsReflection);
                const layerOpticsRefractionValue = Number(selectedLayer.opticsRefraction);
                const layerOpticsReflection = Number.isFinite(layerOpticsReflectionValue) ? Math.min(Math.max(layerOpticsReflectionValue, 0), 1) : 0;
                const layerOpticsRefraction = Number.isFinite(layerOpticsRefractionValue) ? Math.min(Math.max(layerOpticsRefractionValue, 0), 1) : 0;
                const layerOpticsEnabled = selectedLayer.opticsEnabled !== undefined
                    ? !!selectedLayer.opticsEnabled
                    : (Math.max(layerOpticsReflection, layerOpticsRefraction) > 0.0001);
                const layerOpticsSource = Number(selectedLayer.opticsSource) === 1 ? 1 : 0;
                const layerOpticsReflectionMode = Number(selectedLayer.opticsReflectionMode) === 1 ? 1 : 0;
                const layerOpticsSceneResolutionRaw = Math.floor(Number(selectedLayer.opticsSceneResolution) || 128);
                const layerOpticsSceneResolution = layerOpticsSceneResolutionRaw <= 64
                    ? 64
                    : layerOpticsSceneResolutionRaw <= 128
                        ? 128
                        : layerOpticsSceneResolutionRaw <= 256
                            ? 256
                            : 512;
                const layerOpticsSceneUpdateMode = Number(selectedLayer.opticsSceneUpdateMode) === 1 ? 1 : 0;
                const layerOpticsIorValue = Number(selectedLayer.opticsIor);
                const layerOpticsIor = Number.isFinite(layerOpticsIorValue) ? Math.min(Math.max(layerOpticsIorValue, 1), 4) : 1.45;
                const layerShowsOptics = !layerIsMask;
                const layerSourceType = getLayerSourceTypeValue(selectedLayer);
                const layerUsesBitmapSource = layerSourceType === 0;
                const layerUsesDepthFactorSource = layerSourceType === 1;
                const layerUsesVertexPaintSource = layerSourceType === 2;
                const layerUsesFresnelSource = layerSourceType === 4;
                const layerUsesProceduralTextureSource = layerSourceType === 5;
                const layerUsesProceduralSource = layerUsesDepthFactorSource || layerUsesFresnelSource || layerUsesProceduralTextureSource;
                const layerUsesRampSource = layerUsesProceduralSource;
                const layerVertexColorAttribute = (typeof selectedLayer.vertexColorAttribute === 'string' && selectedLayer.vertexColorAttribute.trim())
                    ? selectedLayer.vertexColorAttribute.trim()
                    : 'color';
                const vertexColorOptions = getMaterialVertexColorOptions();
                const hasSelectedVertexColorOption = vertexColorOptions.some((option) => option.name === layerVertexColorAttribute);
                const vertexColorOptionsWithSelected = hasSelectedVertexColorOption
                    ? vertexColorOptions
                    : [{ name: layerVertexColorAttribute, label: getVertexColorLabel(layerVertexColorAttribute), itemSize: 3 }, ...vertexColorOptions];
                const layerDepthFactorTransitionValue = Number(selectedLayer.depthFactorTransition);
                const layerDepthFactorTransition = Number.isFinite(layerDepthFactorTransitionValue) ? Math.max(0.0001, layerDepthFactorTransitionValue) : 0.25;
                const layerDepthFactorRampPositionValue = Number(selectedLayer.depthFactorRampPosition);
                const layerDepthFactorRampPosition = Number.isFinite(layerDepthFactorRampPositionValue) ? Math.min(Math.max(layerDepthFactorRampPositionValue, 0), 1) : 0.5;
                const layerDepthFactorHardnessValue = Number(selectedLayer.depthFactorHardness);
                const layerDepthFactorHardness = Number.isFinite(layerDepthFactorHardnessValue) ? Math.min(Math.max(layerDepthFactorHardnessValue, 0), 1) : 0.5;
                const layerDepthFactorNearColor = (typeof selectedLayer.depthFactorNearColor === 'string' && selectedLayer.depthFactorNearColor.trim())
                    ? selectedLayer.depthFactorNearColor.trim()
                    : ((typeof selectedLayer.depthFactorColor === 'string' && selectedLayer.depthFactorColor.trim())
                        ? selectedLayer.depthFactorColor.trim()
                        : '#ffffff');
                const layerDepthFactorFarColor = (typeof selectedLayer.depthFactorFarColor === 'string' && selectedLayer.depthFactorFarColor.trim())
                    ? selectedLayer.depthFactorFarColor.trim()
                    : '#000000';
                const layerRampColors = colorRampUI.normalizeRampColors(
                    selectedLayer.depthFactorRampColors,
                    layerDepthFactorFarColor,
                    layerDepthFactorNearColor
                );
                const layerRampStops = colorRampUI.normalizeRampStops(
                    selectedLayer.depthFactorRampStops,
                    layerRampColors.length
                );
                const layerRampPreviewGradient = colorRampUI.buildRampGradient(layerRampColors, layerRampStops);
                const selectedRampStopIndex = colorRampUI.getSelectedStopIndex(absPath, selectedLayerPath, layerRampColors.length);
                const selectedRampStopPosition = layerRampStops[selectedRampStopIndex];
                const selectedRampStopMovable = layerRampStops.length > 1;
                const selectedRampStopMin = selectedRampStopIndex <= 0 ? 0 : layerRampStops[selectedRampStopIndex - 1] + 0.001;
                const selectedRampStopMax = selectedRampStopIndex >= layerRampStops.length - 1 ? 1 : layerRampStops[selectedRampStopIndex + 1] - 0.001;
                const selectedRampColor = layerRampColors[selectedRampStopIndex];
                const layerFresnelIorValue = Number(selectedLayer.fresnelIor);
                const layerFresnelIor = Number.isFinite(layerFresnelIorValue) ? Math.min(Math.max(layerFresnelIorValue, 1.0), 4.0) : 1.45;
                const layerProceduralTextureType = getProceduralTextureTypeValue(selectedLayer);
                const layerProceduralScaleValue = Number(selectedLayer.proceduralScale);
                const layerProceduralScaleFallback = Number.isFinite(layerProceduralScaleValue) ? Math.max(layerProceduralScaleValue, 0.01) : 5.0;
                const layerProceduralScaleXValue = Number(selectedLayer.proceduralScaleX);
                const layerProceduralScaleZValue = Number(selectedLayer.proceduralScaleZ);
                const layerProceduralScaleX = Number.isFinite(layerProceduralScaleXValue) ? Math.max(layerProceduralScaleXValue, 0.01) : layerProceduralScaleFallback;
                const layerProceduralScaleZ = Number.isFinite(layerProceduralScaleZValue) ? Math.max(layerProceduralScaleZValue, 0.01) : layerProceduralScaleFallback;
                const layerProceduralDetailValue = Number(selectedLayer.proceduralDetail);
                const layerProceduralDetail = Number.isFinite(layerProceduralDetailValue) ? Math.min(Math.max(layerProceduralDetailValue, 0), 8) : 2.0;
                const layerProceduralDistortionValue = Number(selectedLayer.proceduralDistortion);
                const layerProceduralDistortion = Number.isFinite(layerProceduralDistortionValue) ? Math.min(Math.max(layerProceduralDistortionValue, 0), 8) : 0.0;
                const layerProceduralRandomnessValue = Number(selectedLayer.proceduralRandomness);
                const layerProceduralRandomness = Number.isFinite(layerProceduralRandomnessValue) ? Math.min(Math.max(layerProceduralRandomnessValue, 0), 1) : 0.5;
                const layerTransitionLabel = 'Distance';
                const layerOpacityLabel = (!selectedLayerIsFolder && layerIsNormalMap) ? 'Strength' : 'Opacity';
                const spriteColumns = Math.max(1, Math.floor(Number(selectedLayer.spriteSheetColumns) || 1));
                const spriteRows = Math.max(1, Math.floor(Number(selectedLayer.spriteSheetRows) || 1));
                const spriteTotalFrames = Math.max(1, spriteColumns * spriteRows);
                const moveTexture = !!selectedLayer.moveTexture;
                const moveSpeedXValue = Number(selectedLayer.moveSpeedX);
                const moveSpeedYValue = Number(selectedLayer.moveSpeedY);
                const moveSpeedZValue = Number(selectedLayer.moveSpeedZ);
                const moveRotationValue = Number(selectedLayer.moveRotation);
                const moveSpeedX = Number.isFinite(moveSpeedXValue) ? moveSpeedXValue : 0;
                const moveSpeedY = Number.isFinite(moveSpeedYValue) ? moveSpeedYValue : 0;
                const moveSpeedZ = Number.isFinite(moveSpeedZValue) ? moveSpeedZValue : 0;
                const moveRotation = Number.isFinite(moveRotationValue) ? moveRotationValue : 0;
                const moveTextureSupported = window.uiLayerSupportsTextureMotion ? window.uiLayerSupportsTextureMotion(selectedLayer) : true;
                const animateTexture = !!selectedLayer.animateTexture;
                const syncAnimation = selectedLayer.syncAnimation !== false;
                const spriteAnimationSupported = window.uiLayerSupportsTextureAnimation ? window.uiLayerSupportsTextureAnimation(selectedLayer) : true;
                const activeAnimationIndex = window.uiSyncTextureLayerAnimationSelection ? window.uiSyncTextureLayerAnimationSelection(material, selectedLayerPath) : -1;
                const spriteAnimations = Array.isArray(selectedLayer.spriteAnimations) ? selectedLayer.spriteAnimations : [];
                const selectedAnimation = activeAnimationIndex >= 0 ? spriteAnimations[activeAnimationIndex] : null;
                const selectedAnimationName = selectedAnimation && typeof selectedAnimation.name === 'string' && selectedAnimation.name.trim() ? selectedAnimation.name.trim() : `Animation ${activeAnimationIndex + 1}`;
                const selectedAnimationNameValue = selectedAnimation ? escapeInspectorHtml(selectedAnimationName) : '';
                const selectedAnimationStart = selectedAnimation ? Math.min(Math.max(Math.floor(Number(selectedAnimation.startFrame) || 1), 1), spriteTotalFrames) : 1;
                const selectedAnimationEnd = selectedAnimation ? Math.min(Math.max(Math.floor(Number(selectedAnimation.endFrame) || selectedAnimationStart), 1), spriteTotalFrames) : selectedAnimationStart;
                const selectedAnimationFpsValue = selectedAnimation ? Number(selectedAnimation.fps) : 8;
                const selectedAnimationFps = Number.isFinite(selectedAnimationFpsValue)
                    ? (Math.abs(selectedAnimationFpsValue) >= 0.1
                        ? selectedAnimationFpsValue
                        : (selectedAnimationFpsValue < 0 ? -0.1 : (selectedAnimationFpsValue > 0 ? 0.1 : 8)))
                    : 8;
                const selectedAnimationLoop = selectedAnimation ? (selectedAnimation.loop !== false) : true;
                const animationListItems = spriteAnimations.map((animation, animationIndex) => {
                    const isAnimationSelected = animationIndex === activeAnimationIndex;
                    const animationName = (animation && typeof animation.name === 'string' && animation.name.trim()) ? animation.name.trim() : `Animation ${animationIndex + 1}`;
                    const animationNameHtml = escapeInspectorHtml(animationName);
                    const animationStart = Math.min(Math.max(Math.floor(Number(animation && animation.startFrame) || 1), 1), spriteTotalFrames);
                    const animationEnd = Math.min(Math.max(Math.floor(Number(animation && animation.endFrame) || animationStart), 1), spriteTotalFrames);
                    const animationFpsValue = Number(animation && animation.fps);
                    const animationFps = Number.isFinite(animationFpsValue)
                        ? (Math.abs(animationFpsValue) >= 0.1
                            ? animationFpsValue
                            : (animationFpsValue < 0 ? -0.1 : (animationFpsValue > 0 ? 0.1 : 8)))
                        : 8;
                    const animationLoopText = animation && animation.loop === false ? 'Once' : 'Loop';
                    return `
                        <div onclick="window.uiSelectLayerAnimation('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${animationIndex})"
                             style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px; border-bottom:1px solid var(--editor-border); background:${isAnimationSelected ? 'var(--editor-surface-active)' : 'color-mix(in srgb, var(--editor-surface-1) 88%, transparent)'}; cursor:pointer;">
                            <div style="flex:1; min-width:0;">
                                <div style="font-size:10px; font-weight:600; color:${isAnimationSelected ? 'var(--editor-text)' : 'var(--editor-text-soft)'}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${animationNameHtml}</div>
                                <div style="font-size:9px; color:${isAnimationSelected ? 'var(--editor-accent)' : 'var(--editor-text-soft)'};">Frames ${animationStart}-${animationEnd} - ${animationFps.toFixed(1)} fps - ${animationLoopText}</div>
                            </div>
                            <button class="pm-btn" style="padding:1px 6px; font-size:10px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);" onclick="event.stopPropagation(); window.uiRemoveLayerAnimation('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${animationIndex})">x</button>
                        </div>
                    `;
                }).join('');
                const spriteSupportNotice = !spriteAnimationSupported
                    ? `<div style="margin-top:8px; padding:7px 8px; font-size:10px; color:#e7bda8; background:#2f2219; border:1px solid #5c4331; border-radius:4px;">Sprite animation preview in this version works only on UV 0 / UV 1 color layers.</div>`
                    : (spriteTotalFrames <= 1
                        ? `<div style="margin-top:8px; padding:7px 8px; font-size:10px; color:var(--editor-text); background:color-mix(in srgb, var(--editor-accent) 12%, var(--editor-surface-1)); border:1px solid var(--editor-accent-strong); border-radius:4px;">Increase columns or rows above 1 to create multiple frames.</div>`
                        : '');
                const layerMotionNotice = moveTextureSupported
                    ? `<div style="margin-top:8px; padding:7px 8px; font-size:10px; color:var(--editor-text-soft); background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent); border:1px solid var(--editor-border); border-radius:4px;">${layerUsesProceduralTextureSource ? 'X and Z act as continuous procedural-coordinate speeds.' : 'X, Y and Rotation act as continuous UV speeds.'}</div>`
                    : `<div style="margin-top:8px; padding:7px 8px; font-size:10px; color:var(--editor-text); background:color-mix(in srgb, var(--editor-danger) 16%, var(--editor-surface-1)); border:1px solid var(--editor-danger-strong); border-radius:4px;">Texture motion in this version works only on UV 0 / UV 1 layers.</div>`;
                const layerMotionHtml = `
                    <div style="margin-top:10px; padding:10px; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-1) 88%, transparent);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                            <label class="ins-label" style="margin:0; font-size:10px;">Move Texture</label>
                            <input type="checkbox" ${moveTexture ? 'checked' : ''}
                                   onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'moveTexture', this.checked); if (window.refreshInspector) window.refreshInspector();"
                                   style="cursor:pointer;">
                        </div>
                        ${moveTexture ? `
                        ${layerUsesProceduralTextureSource
                            ? buildCompactVector2Field('Speed', [moveSpeedX, moveSpeedZ], [
                                `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'moveSpeedX', parseFloat(this.value) || 0)`,
                                `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'moveSpeedZ', parseFloat(this.value) || 0)`
                            ], ['X', 'Z'], { step: '0.01', digits: 3 })
                            : `
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
                            <div class="ins-field">
                                <label class="ins-label" style="font-size:10px;">X</label>
                                <input type="number" value="${moveSpeedX.toFixed(3)}" step="0.01"
                                       oninput="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'moveSpeedX', parseFloat(this.value) || 0)"
                                       class="ins-input" style="width:100%; text-align:right;">
                            </div>
                            <div class="ins-field">
                                <label class="ins-label" style="font-size:10px;">Y</label>
                                <input type="number" value="${moveSpeedY.toFixed(3)}" step="0.01"
                                       oninput="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'moveSpeedY', parseFloat(this.value) || 0)"
                                       class="ins-input" style="width:100%; text-align:right;">
                            </div>
                        </div>
                        <div class="ins-field" style="margin-top:8px; margin-bottom:0;">
                            <label class="ins-label" style="font-size:10px;">Rotation (deg/s)</label>
                            <input type="number" value="${moveRotation.toFixed(2)}" step="0.1"
                                   oninput="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'moveRotation', parseFloat(this.value) || 0)"
                                   class="ins-input" style="width:100%; text-align:right;">
                        </div>`}
                        ${layerMotionNotice}
                        ` : ''}
                    </div>
                `;
                const layerOpticsHtml = layerShowsOptics ? `
                    <div style="margin-top:10px; padding:10px; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-1) 88%, transparent);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:${layerOpticsEnabled ? '8px' : '0'};">
                            <div style="font-size:10px; font-weight:600; color:var(--editor-text);">Optics</div>
                            <input type="checkbox" ${layerOpticsEnabled ? 'checked' : ''}
                                   onchange="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsEnabled', this.checked); if (window.refreshInspector) window.refreshInspector();"
                                   style="cursor:pointer;">
                        </div>
                        ${layerOpticsEnabled ? `
                        <div class="ins-field" style="margin-top:0;">
                            <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                                <label class="ins-label" style="margin:0;">Reflection</label>
                                <span id="${idPrefix}layer-optics-reflection-val" style="font-size:10px; color:var(--editor-accent);">${layerOpticsReflection.toFixed(2)}</span>
                            </div>
                            <input type="range" value="${layerOpticsReflection}" step="0.01" min="0" max="1"
                                   oninput="document.getElementById('${idPrefix}layer-optics-reflection-val').innerText = parseFloat(this.value).toFixed(2); window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsReflection', parseFloat(this.value) || 0)"
                                   style="width:100%; cursor:pointer;">
                        </div>
                        <div class="ins-field" style="margin-top:8px;">
                            <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                                <label class="ins-label" style="margin:0;">Refraction</label>
                                <span id="${idPrefix}layer-optics-refraction-val" style="font-size:10px; color:var(--editor-accent);">${layerOpticsRefraction.toFixed(2)}</span>
                            </div>
                            <input type="range" value="${layerOpticsRefraction}" step="0.01" min="0" max="1"
                                   oninput="document.getElementById('${idPrefix}layer-optics-refraction-val').innerText = parseFloat(this.value).toFixed(2); window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsRefraction', parseFloat(this.value) || 0)"
                                   style="width:100%; cursor:pointer;">
                        </div>
                        <div style="display:grid; grid-template-columns:minmax(0,1fr) 84px; gap:8px; margin-top:8px;">
                            <div class="ins-field" style="margin:0;">
                                <label class="ins-label" style="font-size:10px;">Source</label>
                                <select onchange="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsSource', parseInt(this.value) || 0); if (window.refreshInspector) window.refreshInspector();" class="ins-input" style="width:100%; padding:2px 6px;">
                                    <option value="0" ${layerOpticsSource === 0 ? 'selected' : ''}>Background</option>
                                    <option value="1" ${layerOpticsSource === 1 ? 'selected' : ''}>Scene Capture</option>
                                </select>
                            </div>
                            <div class="ins-field" style="margin:0;">
                                <label class="ins-label" style="font-size:10px;">IOR</label>
                                <input type="number" value="${layerOpticsIor.toFixed(2)}" min="1" max="4" step="0.01"
                                       oninput="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsIor', parseFloat(this.value) || 1.45)"
                                       class="ins-input" style="width:100%; text-align:right;">
                            </div>
                        </div>
                        ${layerOpticsSource === 1 ? `
                        <div style="display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:8px; margin-top:8px;">
                            <div class="ins-field" style="margin:0;">
                                <label class="ins-label" style="font-size:10px;">Reflect As</label>
                                <select onchange="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsReflectionMode', parseInt(this.value) || 0); if (window.refreshInspector) window.refreshInspector();" class="ins-input" style="width:100%; padding:2px 6px;">
                                    <option value="0" ${layerOpticsReflectionMode === 0 ? 'selected' : ''}>Local</option>
                                    <option value="1" ${layerOpticsReflectionMode === 1 ? 'selected' : ''}>Planar</option>
                                </select>
                            </div>
                            <div class="ins-field" style="margin:0;">
                                <label class="ins-label" style="font-size:10px;">Quality</label>
                                <select onchange="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsSceneResolution', parseInt(this.value) || 128)" class="ins-input" style="width:100%; padding:2px 6px;">
                                    <option value="64" ${layerOpticsSceneResolution === 64 ? 'selected' : ''}>64</option>
                                    <option value="128" ${layerOpticsSceneResolution === 128 ? 'selected' : ''}>128</option>
                                    <option value="256" ${layerOpticsSceneResolution === 256 ? 'selected' : ''}>256</option>
                                    <option value="512" ${layerOpticsSceneResolution === 512 ? 'selected' : ''}>512</option>
                                </select>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:minmax(0,1fr); gap:8px; margin-top:8px;">
                            <div class="ins-field" style="margin:0;">
                                <label class="ins-label" style="font-size:10px;">Update</label>
                                <select onchange="window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'opticsSceneUpdateMode', parseInt(this.value) || 0)" class="ins-input" style="width:100%; padding:2px 6px;">
                                    <option value="0" ${layerOpticsSceneUpdateMode === 0 ? 'selected' : ''}>Realtime</option>
                                    <option value="1" ${layerOpticsSceneUpdateMode === 1 ? 'selected' : ''}>Static</option>
                                </select>
                            </div>
                        </div>
                        ` : ''}
                        <div style="margin-top:8px; padding:7px 8px; font-size:10px; color:var(--editor-text-soft); background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent); border:1px solid var(--editor-border); border-radius:4px;">
                            ${layerIsNormalMap
                                ? (layerOpticsSource === 1
                                    ? 'This normal map bends scene-capture optics. The object is hidden during capture, so nearby meshes can appear in the result.'
                                    : 'This normal map bends the layer optics, so reflection and refraction follow the normal detail.')
                                : (layerOpticsSource === 1
                                    ? (layerOpticsReflectionMode === 1
                                        ? 'Planar works best for floors, tables and mirrors. Local works better on curved objects.'
                                        : 'Scene Capture uses a cube capture around this object, so it can reflect nearby meshes instead of only the background. Higher quality is heavier.')
                                    : 'This layer texture acts as tint and mask for the optics effect. Opacity also affects the final strength.')}
                        </div>
                        ` : ``}
                    </div>
                ` : '';
                const layerAnimationHtml = selectedLayerIsFolder
                    ? `
                    ${layerOpticsHtml}
                    `
                    : `
                    ${layerOpticsHtml}
                    ${layerMotionHtml}
                    <div style="margin-top:10px; padding:10px; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-1) 88%, transparent);">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                            <label class="ins-label" style="margin:0; font-size:10px;">Animate Texture</label>
                            <input type="checkbox" ${animateTexture ? 'checked' : ''}
                                   onchange="window.uiUpdateLayerAnimationMeta('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'animateTexture', this.checked, true)"
                                   style="cursor:pointer;">
                        </div>
                        ${animateTexture ? `
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px;">
                            <label class="ins-label" style="margin:0; font-size:10px;">Synchronized</label>
                            <input type="checkbox" ${syncAnimation ? 'checked' : ''}
                                   onchange="window.uiUpdateLayerAnimationMeta('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'syncAnimation', this.checked, true)"
                                   style="cursor:pointer;">
                        </div>
                        <div style="margin-top:8px; padding:7px 8px; font-size:10px; color:var(--editor-text-soft); background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent); border:1px solid var(--editor-border); border-radius:4px;">
                            ${syncAnimation ? 'All objects using this material share the same animation timing.' : 'Each object using this material plays this texture animation independently.'}
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
                            <div class="ins-field">
                                <label class="ins-label" style="font-size:10px;">Columns</label>
                                <input id="${idPrefix}layer-sprite-columns" type="number" min="1" step="1" value="${spriteColumns}"
                                       oninput="const nextValue = Math.max(1, parseInt(this.value) || 1); const rowsEl = document.getElementById('${idPrefix}layer-sprite-rows'); const nextRows = rowsEl ? Math.max(1, parseInt(rowsEl.value) || 1) : 1; const frameCountEl = document.getElementById('${idPrefix}layer-frame-count'); if (frameCountEl) frameCountEl.innerText = nextValue * nextRows; window.uiUpdateLayerAnimationMeta('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'spriteSheetColumns', nextValue, false);"
                                       onchange="if (window.refreshInspector) window.refreshInspector();"
                                       class="ins-input" style="width:100%; text-align:right;">
                            </div>
                            <div class="ins-field">
                                <label class="ins-label" style="font-size:10px;">Rows</label>
                                <input id="${idPrefix}layer-sprite-rows" type="number" min="1" step="1" value="${spriteRows}"
                                       oninput="const nextValue = Math.max(1, parseInt(this.value) || 1); const columnsEl = document.getElementById('${idPrefix}layer-sprite-columns'); const nextColumns = columnsEl ? Math.max(1, parseInt(columnsEl.value) || 1) : 1; const frameCountEl = document.getElementById('${idPrefix}layer-frame-count'); if (frameCountEl) frameCountEl.innerText = nextColumns * nextValue; window.uiUpdateLayerAnimationMeta('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'spriteSheetRows', nextValue, false);"
                                       onchange="if (window.refreshInspector) window.refreshInspector();"
                                       class="ins-input" style="width:100%; text-align:right;">
                            </div>
                        </div>

                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:10px; color:var(--editor-text-soft);">
                            <span>Total Frames</span>
                            <span id="${idPrefix}layer-frame-count" style="color:var(--editor-text);">${spriteTotalFrames}</span>
                        </div>

                        ${spriteSupportNotice}

                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px;">
                            <label class="ins-label" style="margin:0; font-size:10px;">Animations</label>
                            <button class="pm-btn" style="padding:2px 8px; font-size:10px;" onclick="window.uiAddLayerAnimation('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}')">+ Add Animation</button>
                        </div>
                        <div id="texture-layer-animation-list" style="margin-top:6px; border:1px solid var(--editor-border); border-radius:4px; overflow:hidden; max-height:150px; overflow-y:auto;">
                            ${animationListItems || '<div style="padding:10px; color:#666; font-size:10px; text-align:center;">No animations created.</div>'}
                        </div>

                        ${selectedAnimation ? `
                        <div style="margin-top:8px; padding:8px; border:1px solid var(--editor-border); border-radius:4px; background:color-mix(in srgb, var(--editor-bg-elevated) 88%, transparent);">
                            <div class="ins-field">
                                <label class="ins-label" style="font-size:10px;">Animation Name</label>
                                <input type="text" value="${selectedAnimationNameValue}"
                                       onchange="window.uiUpdateLayerAnimationProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${activeAnimationIndex}, 'name', this.value)"
                                       class="ins-input" style="width:100%;">
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                                <div class="ins-field">
                                    <label class="ins-label" style="font-size:10px;">Start Frame</label>
                                    <input type="number" min="1" step="1" value="${selectedAnimationStart}"
                                           oninput="window.uiUpdateLayerAnimationProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${activeAnimationIndex}, 'startFrame', parseInt(this.value))"
                                           onchange="if (window.refreshInspector) window.refreshInspector();"
                                           class="ins-input" style="width:100%; text-align:right;">
                                </div>
                                <div class="ins-field">
                                    <label class="ins-label" style="font-size:10px;">End Frame</label>
                                    <input type="number" min="1" step="1" value="${selectedAnimationEnd}"
                                           oninput="window.uiUpdateLayerAnimationProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${activeAnimationIndex}, 'endFrame', parseInt(this.value))"
                                           onchange="if (window.refreshInspector) window.refreshInspector();"
                                           class="ins-input" style="width:100%; text-align:right;">
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:minmax(0, 1fr) auto; gap:8px; align-items:end;">
                                <div class="ins-field">
                                    <label class="ins-label" style="font-size:10px;">Speed (FPS)</label>
                                    <input type="number" step="0.1" value="${selectedAnimationFps.toFixed(1)}"
                                           oninput="window.uiUpdateLayerAnimationProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${activeAnimationIndex}, 'fps', parseFloat(this.value))"
                                           onchange="if (window.refreshInspector) window.refreshInspector();"
                                           class="ins-input" style="width:100%; text-align:right;">
                                </div>
                                <div class="ins-field" style="margin:0;">
                                    <label class="ins-label" style="font-size:10px;">Loop</label>
                                    <div style="height:24px; display:flex; align-items:center; justify-content:center; padding:0 8px;">
                                        <input type="checkbox" ${selectedAnimationLoop ? 'checked' : ''}
                                               onchange="window.uiUpdateLayerAnimationProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', ${activeAnimationIndex}, 'loop', this.checked)"
                                               style="cursor:pointer;">
                                    </div>
                                </div>
                            </div>
                        </div>
                        ` : ''}
                        ` : ''}
                    </div>
                `;
                const layerSourceSelectorHtml = `
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">Source</label>
                        <select onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'sourceType', parseInt(this.value)); if (window.refreshInspector) window.refreshInspector();" class="ins-input" style="padding: 2px;">
                            <option value="0" ${layerSourceType === 0 ? 'selected' : ''}>Bitmap</option>
                            <option value="1" ${layerSourceType === 1 ? 'selected' : ''}>Depth Factor</option>
                            <option value="2" ${layerSourceType === 2 ? 'selected' : ''}>Vertex Paint</option>
                            <option value="4" ${layerSourceType === 4 ? 'selected' : ''}>Fresnel</option>
                            <option value="5" ${layerSourceType === 5 ? 'selected' : ''}>Procedural Texture</option>
                        </select>
                    </div>
                `;
                const layerBitmapSourceHtml = selectedLayerIsFolder
                    ? `
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">${selectedLayerNameLabel}</label>
                        <input type="text" value="${selectedLayerNameValue}"
                               onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'name', this.value)"
                               class="ins-input" style="width:100%;">
                    </div>
                    `
                    : `
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">${selectedLayerNameLabel}</label>
                        <input type="text" value="${selectedLayerNameValue}"
                               onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'name', this.value)"
                               class="ins-input" style="width:100%;">
                    </div>
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">Texture</label>
                        <div onclick="window.uiPickLayerTexture('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', this)"
                             class="ins-input"
                             style="background:var(--editor-input-bg); color:var(--editor-text-muted); border-color:var(--editor-border-strong); padding:4px 8px; font-size:10px; cursor:pointer; display:flex; align-items:center; justify-content:space-between;">
                            <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">
                                <span title="Texture source for this layer"
                                      aria-label="Texture source"
                                      style="width:12px; height:12px; flex:none; background-color:var(--editor-accent); -webkit-mask-image:url('engine/editor/ui/icons/texture.svg'); mask-image:url('engine/editor/ui/icons/texture.svg'); -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain;"></span>
                                <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width:0;">
                                    ${selectedName}
                                </span>
                            </div>
                            <span style="font-size: 10px; color: var(--editor-text-soft);">&#x25BE;</span>
                        </div>
                    </div>
                    `;
                const layerVertexPaintSourceHtml = `
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">${selectedLayerNameLabel}</label>
                        <input type="text" value="${selectedLayerNameValue}"
                               onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'name', this.value)"
                               class="ins-input" style="width:100%;">
                    </div>
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">Vertex Color Set</label>
                        <select onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'vertexColorAttribute', this.value)" class="ins-input" style="padding: 2px;">
                            ${vertexColorOptionsWithSelected.map((option) => `<option value="${escapeInspectorHtml(option.name)}" ${option.name === layerVertexColorAttribute ? 'selected' : ''}>${escapeInspectorHtml(option.label)}</option>`).join('')}
                        </select>
                    </div>
                `;
                const layerColorRampControlsHtml = (nearLabel, farLabel, options = {}) => `
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size: 10px;">${selectedLayerNameLabel}</label>
                        <input type="text" value="${selectedLayerNameValue}"
                               onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'name', this.value)"
                               class="ins-input" style="width:100%;">
                    </div>
                    ${colorRampUI.buildRampEditorHtml({
                        absPath,
                        layerPathJs: selectedLayerPathJs,
                        idPrefix,
                        rampColors: layerRampColors,
                        rampStops: layerRampStops,
                        selectedStopIndex: selectedRampStopIndex,
                        selectedStopPosition: selectedRampStopPosition,
                        selectedStopMovable: selectedRampStopMovable,
                        selectedStopMin: selectedRampStopMin,
                        selectedStopMax: selectedRampStopMax,
                        selectedRampColor,
                        rampPosition: layerDepthFactorRampPosition,
                        previewGradient: layerRampPreviewGradient,
                        firstLabel: farLabel,
                        lastLabel: nearLabel,
                        showRampPosition: options.showRampPosition !== false
                    })}
                `;
                const layerDepthFactorSourceHtml = `
                    ${layerColorRampControlsHtml('Near Color', 'Far Color')}
                    ${buildCompactFloatField(layerTransitionLabel, layerDepthFactorTransition, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'depthFactorTransition', Math.max(0.01, parseFloat(this.value) || 0.01))`, { step: '0.01', min: '0.01', digits: 3 })}
                    ${buildCompactFloatField('Hardness', layerDepthFactorHardness, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'depthFactorHardness', Math.min(1, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '1', digits: 3 })}
                `;
                const layerFresnelSourceHtml = `
                    ${layerColorRampControlsHtml('Edge Color', 'Face Color')}
                    ${buildCompactFloatField('IOR', layerFresnelIor, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'fresnelIor', Math.min(4, Math.max(1, parseFloat(this.value) || 1.45)))`, { step: '0.01', min: '1', max: '4', digits: 3 })}
                    ${buildCompactFloatField('Hardness', layerDepthFactorHardness, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'depthFactorHardness', Math.min(1, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '1', digits: 3 })}
                `;
                const layerProceduralTextureSourceHtml = `
                    ${layerColorRampControlsHtml('Color 1', 'Color 2', { showRampPosition: false })}
                    <div class="ins-field" style="margin-top:8px;">
                        <label class="ins-label" style="font-size:10px;">Texture</label>
                        <select onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'proceduralTextureType', parseInt(this.value)); if (window.refreshInspector) window.refreshInspector();" class="ins-input" style="padding:2px;">
                            ${proceduralTextureOptions.map((option) => `<option value="${option.value}" ${option.value === layerProceduralTextureType ? 'selected' : ''}>${escapeInspectorHtml(option.label)}</option>`).join('')}
                        </select>
                    </div>
                    ${buildCompactVector2Field('Scale', [layerProceduralScaleX, layerProceduralScaleZ], [
                        `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'proceduralScaleX', Math.max(0.01, parseFloat(this.value) || 0.01))`,
                        `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'proceduralScaleZ', Math.max(0.01, parseFloat(this.value) || 0.01))`
                    ], ['X', 'Z'], { step: '0.01', min: '0.01', digits: 3 })}
                    ${buildCompactFloatField('Detail', layerProceduralDetail, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'proceduralDetail', Math.min(8, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '8', digits: 3 })}
                    ${buildCompactFloatField('Distortion', layerProceduralDistortion, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'proceduralDistortion', Math.min(8, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '8', digits: 3 })}
                    ${buildCompactFloatField('Randomness', layerProceduralRandomness, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'proceduralRandomness', Math.min(1, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '1', digits: 3 })}
                    ${buildCompactFloatField('Hardness', layerDepthFactorHardness, `window.uiUpdateLayerProperty('${absPathJs}', '${selectedLayerPathJs}', 'depthFactorHardness', Math.min(1, Math.max(0, parseFloat(this.value) || 0)))`, { step: '0.01', min: '0', max: '1', digits: 3 })}
                `;
                const layerCutoutThresholdHtml = `
                    <div class="ins-field" style="margin-top:8px;">
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                            <label class="ins-label" style="margin:0;">Threshold</label>
                            <span id="${idPrefix}layer-threshold-val" style="font-size:10px; color:var(--editor-accent);">${layerThreshold.toFixed(2)}</span>
                        </div>
                        <input type="range" value="${layerThreshold}" step="0.01" min="0" max="1"
                               oninput="document.getElementById('${idPrefix}layer-threshold-val').innerText = parseFloat(this.value).toFixed(2); window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'alphaThreshold', parseFloat(this.value))"
                               style="width: 100%; cursor:pointer;">
                    </div>
                `;
                layerSettingsHtml = `
                    ${layerSourceSelectorHtml}
                    ${layerUsesBitmapSource
                        ? layerBitmapSourceHtml
                        : (layerUsesVertexPaintSource
                            ? layerVertexPaintSourceHtml
                            : (layerUsesDepthFactorSource
                                ? layerDepthFactorSourceHtml
                                : (layerUsesFresnelSource
                                    ? layerFresnelSourceHtml
                                    : layerProceduralTextureSourceHtml)))}

                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Blend Mode</label>
                            <select onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'blendMode', parseInt(this.value))" class="ins-input" style="padding: 2px;">
                                <option value="0" ${selectedLayer.blendMode === 0 ? 'selected' : ''}>Mix</option>
                                <option value="1" ${selectedLayer.blendMode === 1 ? 'selected' : ''}>Multiply</option>
                                <option value="2" ${selectedLayer.blendMode === 2 ? 'selected' : ''}>Add</option>
                                <option value="3" ${selectedLayer.blendMode === 3 ? 'selected' : ''}>Overlay</option>
                                <option value="4" ${selectedLayer.blendMode === 4 ? 'selected' : ''}>Cutout</option>
                                ${!layerUsesBitmapSource ? '' : `<option value="5" ${selectedLayer.blendMode === 5 ? 'selected' : ''}>Normal Map</option>`}
                                <option value="6" ${selectedLayer.blendMode === 6 ? 'selected' : ''}>Mask</option>
                            </select>
                        </div>
                        ${layerUsesBitmapSource ? `
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Mapping</label>
                            <select onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'mappingType', parseInt(this.value))" class="ins-input" style="padding: 2px;">
                                <option value="0" ${selectedLayer.mappingType === 0 ? 'selected' : ''}>UV 0</option>
                                <option value="1" ${selectedLayer.mappingType === 1 ? 'selected' : ''}>UV 1</option>
                                <option value="2" ${selectedLayer.mappingType === 2 ? 'selected' : ''}>Triplanar</option>
                            </select>
                        </div>
                        ` : '<div></div>'}
                    </div>
                    ${layerIsMask ? `
                    <div class="ins-field" style="margin-top:6px;">
                        <label class="ins-label" style="font-size: 10px;">Invert Mask</label>
                        <div style="height:24px; display:flex; align-items:center;">
                            <input type="checkbox" ${layerMaskInvert ? 'checked' : ''}
                                   onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'invertMask', this.checked)"
                                   style="cursor:pointer;">
                        </div>
                    </div>
                    ` : ''}

                    <div class="ins-field">
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                            <label class="ins-label" style="margin:0;">${layerOpacityLabel}</label>
                            <span id="${idPrefix}layer-opacity-val" style="font-size:10px; color:var(--editor-accent);">${layerOpacity.toFixed(2)}</span>
                        </div>
                        <input type="range" value="${layerOpacity}" step="0.01" min="0" max="1"
                               oninput="document.getElementById('${idPrefix}layer-opacity-val').innerText = parseFloat(this.value).toFixed(2); window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'opacity', parseFloat(this.value))"
                               style="width: 100%; cursor:pointer;">
                    </div>

                    ${layerUsesProceduralTextureSource ? layerMotionHtml : ''}

                    ${layerUsesBitmapSource ? `
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Offset X</label>
                            <input type="number" value="${(selectedLayer.offsetX !== undefined ? selectedLayer.offsetX : 0).toFixed(3)}" step="0.01"
                                   oninput="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'offsetX', parseFloat(this.value) || 0)"
                                   class="ins-input" style="width:100%; text-align:right;">
                        </div>
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Offset Y</label>
                            <input type="number" value="${(selectedLayer.offsetY !== undefined ? selectedLayer.offsetY : 0).toFixed(3)}" step="0.01"
                                   oninput="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'offsetY', parseFloat(this.value) || 0)"
                                   class="ins-input" style="width:100%; text-align:right;">
                        </div>
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Scale X</label>
                            <input type="number" value="${(selectedLayer.scaleX !== undefined ? selectedLayer.scaleX : 1).toFixed(3)}" step="0.01"
                                   oninput="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'scaleX', parseFloat(this.value) || 1)"
                                   class="ins-input" style="width:100%; text-align:right;">
                        </div>
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Scale Y</label>
                            <input type="number" value="${(selectedLayer.scaleY !== undefined ? selectedLayer.scaleY : 1).toFixed(3)}" step="0.01"
                                   oninput="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'scaleY', parseFloat(this.value) || 1)"
                                   class="ins-input" style="width:100%; text-align:right;">
                        </div>
                    </div>
                    ` : ''}

                    ${layerUsesBitmapSource ? `
                    <div style="display: grid; grid-template-columns: 1fr 2fr; gap: 8px; align-items: end;">
                        <div class="ins-field">
                            <label class="ins-label" style="font-size: 10px;">Use Alpha</label>
                            <div style="height:24px; display:flex; align-items:center;">
                                <input type="checkbox" ${layerUseAlpha ? 'checked' : ''}
                                       onchange="window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'useAlpha', this.checked); if (window.refreshInspector) window.refreshInspector();"
                                       style="cursor:pointer;">
                            </div>
                        </div>
                        <div class="ins-field" style="opacity:${(layerUseAlpha && layerIsCutout) ? '1' : '0.5'};">
                            <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                                <label class="ins-label" style="margin:0;">Threshold</label>
                                <span id="${idPrefix}layer-threshold-val" style="font-size:10px; color:var(--editor-accent);">${layerThreshold.toFixed(2)}</span>
                            </div>
                            <input type="range" value="${layerThreshold}" step="0.01" min="0" max="1"
                                   oninput="document.getElementById('${idPrefix}layer-threshold-val').innerText = parseFloat(this.value).toFixed(2); window.uiUpdateLayerProperty('${absPath.replace(/'/g, "\\'")}', '${selectedLayerPathJs}', 'alphaThreshold', parseFloat(this.value))"
                                   ${(layerUseAlpha && layerIsCutout) ? '' : 'disabled'}
                                   style="width: 100%; cursor:pointer;">
                        </div>
                    </div>
                    ` : (layerIsCutout ? layerCutoutThresholdHtml : '')}

                    ${layerUsesBitmapSource ? layerAnimationHtml : ''}

                `;
            }

            const layersContent = `
                <div style="display:flex; justify-content:flex-end; gap:6px; margin-bottom:8px;">
                    <button class="gc-btn-small" style="padding: 2px 8px; font-size: 10px;" onclick="window.uiAddTextureFolder('${absPath.replace(/'/g, "\\'")}')">+ Add Folder</button>
                    <button class="gc-btn-small" style="padding: 2px 8px; font-size: 10px;" onclick="window.uiAddTextureLayer('${absPath.replace(/'/g, "\\'")}')">+ Add Layer</button>
                </div>
                <div id="${idPrefix}layer-list" style="border:1px solid var(--editor-border-strong); border-radius:4px; overflow:hidden; max-height:180px; overflow-y:auto;">
                    ${layerListItems || '<div style="padding: 12px; color:#666; font-size:11px; text-align:center;">No layers added.</div>'}
                </div>
                <div style="margin-top:8px;">
                    ${layerSettingsHtml}
                </div>
            `;
            html += createInspectorSection('Texture Layers', layersContent, idPrefix + 'Layers');
            html += `<div style="font-size:9px; color:var(--editor-border-strong); margin-top:10px; text-align:right; padding: 0 4px;">ID: ${material.uuid}</div>`;

            return html;
        };

        window.bindMatInspectorEvents = function (material, absPath, idPrefix = "mat-", onRefresh = refreshInspector) {
            let materialPreviewRefreshDebounce = null;
            const markMaterialPreviewDirty = (force = false) => {
                if (typeof window.setTimeout !== 'function') return;
                if (materialPreviewRefreshDebounce && typeof window.clearTimeout === 'function') {
                    window.clearTimeout(materialPreviewRefreshDebounce);
                    materialPreviewRefreshDebounce = null;
                }
                materialPreviewRefreshDebounce = window.setTimeout(() => {
                    materialPreviewRefreshDebounce = null;
                    if (material && material.userData && typeof material.userData === 'object') {
                        const currentPreviewVersion = Number(material.userData._materialPreviewVersion) || 0;
                        material.userData._materialPreviewVersion = currentPreviewVersion + 1;
                    }
                    if (typeof window.invalidateMaterialAssetPreview === 'function') {
                        window.invalidateMaterialAssetPreview(absPath, { refreshVisible: true, delayMs: force ? 20 : 80 });
                        return;
                    }
                    if (typeof window.refreshVisibleMaterialAssetPreviews === 'function') {
                        window.refreshVisibleMaterialAssetPreviews({ force: !!force, delayMs: force ? 20 : 80 });
                    }
                }, force ? 15 : 90);
            };

            const bindColor = (id, prop) => {
                const el = document.getElementById(id);
                if (el) el.addEventListener('input', (e) => {
                    if (prop === 'color') {
                        material.userData = material.userData || {};
                        syncMaterialBaseColorNode(material, e.target.value);
                        applyMaterialShaderGraphFromInspector(material, absPath);
                        if (typeof window.refreshShaderEditorPanel === 'function') {
                            window.refreshShaderEditorPanel(absPath);
                        }
                    } else if (material[prop] && typeof material[prop].set === 'function') {
                        material[prop].set(e.target.value);
                    }
                    material._unsaved = true;
                    material.needsUpdate = true;
                    material.uniformsNeedUpdate = true;
                    markSceneDirty();
                    markMaterialPreviewDirty();
                });
            };
            const bindNum = (id, prop) => {
                const el = document.getElementById(id);
                if (el) el.addEventListener('input', (e) => {
                    const prev = Number(material[prop]);
                    const val = parseFloat(e.target.value);
                    const graphHandled = syncMaterialScalarNodeFromInspector(material, prop, val, absPath);
                    if (!graphHandled) material[prop] = val;
                    if (prop === 'opacity' && material.userData.layerUniforms && material.userData.layerUniforms.uBaseOpacity) {
                        material.userData.layerUniforms.uBaseOpacity.value = val;
                    }
                    if (prop === 'opacity' && material.userData && Array.isArray(material.userData.textureLayers) && material.userData.textureLayers.length > 0) {
                        const crossedOpaqueBoundary = (prev >= 0.995 && val < 0.995) || (prev < 0.995 && val >= 0.995);
                        if (crossedOpaqueBoundary && window.engineRef && window.engineRef.rebuildMaterialLayers) {
                            window.engineRef.rebuildMaterialLayers(material);
                        }
                    }
                    material.needsUpdate = true;
                    material.uniformsNeedUpdate = true;
                    material._unsaved = true;
                    markSceneDirty();
                    markMaterialPreviewDirty();
                });
            };
            const bindBool = (id, prop) => {
                const el = document.getElementById(id);
                if (el) el.addEventListener('change', (e) => {
                    material[prop] = e.target.checked;
                    if (prop === 'transparent') {
                        material.depthWrite = !e.target.checked;
                        material.depthTest = true;
                        material.userData = material.userData || {};
                        material.userData._baseRenderState = material.userData._baseRenderState || {};
                        material.userData._baseRenderState.transparent = e.target.checked;
                        material.userData._baseRenderState.depthWrite = !e.target.checked;
                        material.userData._baseRenderState.depthTest = true;
                        if (Array.isArray(material.userData.textureLayers) && material.userData.textureLayers.length > 0 && window.engineRef && window.engineRef.rebuildMaterialLayers) {
                            window.engineRef.rebuildMaterialLayers(material);
                        }
                    }
                    material.needsUpdate = true;
                    material._unsaved = true;
                    markSceneDirty();
                    markMaterialPreviewDirty();
                });
            };

            bindColor(idPrefix + 'color', 'color');
            bindColor(idPrefix + 'emissive', 'emissive');
            bindNum(idPrefix + 'opacity', 'opacity');
            document.querySelectorAll('.material-map-slider').forEach((slider) => {
                if (!slider || !String(slider.id || '').startsWith(`${idPrefix}map-`)) return;
                const prop = String(slider.dataset.mapProp || '').trim();
                const control = String(slider.dataset.mapControl || '').trim();
                if (!prop || !control) return;
                const applySliderValue = () => {
                    const value = parseFloat(slider.value);
                    const safeValue = Number.isFinite(value) ? value : (control === 'strength' ? 1 : 1);
                    const labelEl = document.getElementById(`val-${slider.id}`);
                    if (labelEl) labelEl.innerText = safeValue.toFixed(2);
                    material.userData = material.userData || {};
                    if (control === 'strength') {
                        if (!material.normalScale || typeof material.normalScale.set !== 'function') {
                            material.normalScale = new Vector2(1, 1);
                        }
                        material.normalScale.set(safeValue, safeValue);
                    } else if (control === 'general') {
                        const generalProp = String(slider.dataset.generalProp || '').trim();
                        if (generalProp) {
                            const graphHandled = syncMaterialScalarNodeFromInspector(material, generalProp, safeValue, absPath);
                            if (!graphHandled) material[generalProp] = Math.min(Math.max(safeValue, 0), 1);
                            if (generalProp === 'opacity') {
                                material.transparent = material[generalProp] < 1;
                            }
                        }
                    } else {
                        material.userData.standardTextureSettings = material.userData.standardTextureSettings || {};
                        material.userData.standardTextureSettings[prop] = material.userData.standardTextureSettings[prop] || {};
                        material.userData.standardTextureSettings[prop].alpha = Math.min(Math.max(safeValue, 0), 1);
                    }
                    material.needsUpdate = true;
                    material._unsaved = true;
                    markSceneDirty();
                    markMaterialPreviewDirty();
                };
                slider.addEventListener('input', applySliderValue);
                slider.addEventListener('change', async () => {
                    applySliderValue();
                    try {
                        await saveMaterial(absPath, material, true);
                    } catch (error) {
                        console.warn('[MaterialInspector] Failed to save material map slider:', error);
                    }
                });
            });

            const transparencyModeEl = document.getElementById(idPrefix + 'transparency-mode');
            if (transparencyModeEl) transparencyModeEl.addEventListener('change', (e) => {
                const mode = String(e.target.value || 'classic').toLowerCase();
                material.userData = material.userData || {};
                material.userData.layerTransparencyMode = (mode === 'hash' || mode === 'auto') ? mode : 'classic';
                material.needsUpdate = true;
                material._unsaved = true;
                if (Array.isArray(material.userData.textureLayers) && material.userData.textureLayers.length > 0 && window.engineRef && window.engineRef.rebuildMaterialLayers) {
                    window.engineRef.rebuildMaterialLayers(material);
                }
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const faceOrientationEl = document.getElementById(idPrefix + 'face-orientation');
            if (faceOrientationEl) faceOrientationEl.addEventListener('change', (e) => {
                const raw = String(e.target.value || 'normal').toLowerCase();
                const mode = (raw === 'srinkwrap')
                    ? 'shrinkwrap'
                    : ((raw === 'billboard' || raw === 'halo' || raw === 'shadow' || raw === 'shrinkwrap') ? raw : 'normal');
                material.userData = material.userData || {};
                material.userData.faceOrientation = mode;
                material.faceOrientation = mode;
                material.needsUpdate = true;
                material._unsaved = true;
                if (window.engineRef && typeof window.engineRef.refreshMaterialFaceOrientationBindingsInScene === 'function') {
                    window.engineRef.refreshMaterialFaceOrientationBindingsInScene(material);
                }
                markSceneDirty();
                markMaterialPreviewDirty(true);
                if (typeof onRefresh === 'function') onRefresh();
            });

            const shrinkwrapDistanceEl = document.getElementById(idPrefix + 'shrinkwrap-distance');
            if (shrinkwrapDistanceEl) shrinkwrapDistanceEl.addEventListener('input', (e) => {
                const raw = Number.parseFloat(e.target.value);
                const value = Number.isFinite(raw) ? Math.max(0.001, raw) : 1.0;
                material.userData = material.userData || {};
                material.userData.shrinkwrapRayDistance = value;
                material.shrinkwrapRayDistance = value;
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const shrinkwrapOffsetEl = document.getElementById(idPrefix + 'shrinkwrap-offset');
            if (shrinkwrapOffsetEl) shrinkwrapOffsetEl.addEventListener('input', (e) => {
                const raw = Number.parseFloat(e.target.value);
                const value = Number.isFinite(raw) ? raw : 0.02;
                material.userData = material.userData || {};
                material.userData.shrinkwrapOffset = value;
                material.shrinkwrapOffset = value;
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const shrinkwrapTagEl = document.getElementById(idPrefix + 'shrinkwrap-tag');
            if (shrinkwrapTagEl) shrinkwrapTagEl.addEventListener('change', (e) => {
                const value = String(e.target.value || '').trim();
                material.userData = material.userData || {};
                material.userData.shrinkwrapTag = value;
                material.shrinkwrapTag = value;
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const renderPriorityEl = document.getElementById(idPrefix + 'render-priority');
            if (renderPriorityEl) renderPriorityEl.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                const priority = Number.isFinite(val) ? val : 0;
                material.userData = material.userData || {};
                material.userData.renderPriority = priority;
                if (window.engineRef && window.engineRef.applyMaterialRenderPriority) {
                    window.engineRef.applyMaterialRenderPriority(material);
                }
                if (window.engineRef && window.engineRef.refreshMaterialRenderPriorityInScene) {
                    window.engineRef.refreshMaterialRenderPriorityInScene(material);
                }
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const doubleSideEl = document.getElementById(idPrefix + 'doublesided');
            if (doubleSideEl) doubleSideEl.addEventListener('change', (e) => {
                material.side = e.target.checked ? 2 : 0;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const receiveShadowEl = document.getElementById(idPrefix + 'material-receive-shadow');
            if (receiveShadowEl) receiveShadowEl.addEventListener('change', (e) => {
                material.userData = material.userData || {};
                material.userData.materialReceiveShadow = e.target.checked;
                if (window.engineRef && window.engineRef.refreshMaterialShadowFlagsInScene) {
                    window.engineRef.refreshMaterialShadowFlagsInScene(material);
                }
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            const castShadowEl = document.getElementById(idPrefix + 'material-cast-shadow');
            if (castShadowEl) castShadowEl.addEventListener('change', (e) => {
                material.userData = material.userData || {};
                material.userData.materialCastShadow = e.target.checked;
                if (window.engineRef && window.engineRef.refreshMaterialShadowFlagsInScene) {
                    window.engineRef.refreshMaterialShadowFlagsInScene(material);
                }
                material.needsUpdate = true;
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });

            // Shader Type change
            const shaderTypeEl = document.getElementById(idPrefix + 'shader-type');
            if (shaderTypeEl) shaderTypeEl.addEventListener('change', async (e) => {
                const newType = e.target.value;
                const engine = window.engineRef;
                const realAbsPath = engine.absolutizePath(absPath);

                let originalJson;
                try {
                    const fileRes = await fetch('/fs/read?path=' + encodeURIComponent(realAbsPath));
                    originalJson = await fileRes.json();
                } catch (err) {
                    showToast('Failed to read material file.', 'error'); return;
                }

                originalJson.type = newType;
                const noEnvMap = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial', 'MeshPhongMaterial'];
                const noRoughMetal = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial'];
                const noNormal = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial'];
                const noEmissive = ['MeshBasicMaterial'];
                const noClearcoat = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial', 'MeshPhongMaterial'];

                if (noEnvMap.includes(newType)) { delete originalJson.envMapRotation; delete originalJson.envMap; delete originalJson.envMapIntensity; }
                if (noRoughMetal.includes(newType)) { delete originalJson.roughness; delete originalJson.metalness; delete originalJson.roughnessMap; delete originalJson.metalnessMap; }
                if (noNormal.includes(newType)) { delete originalJson.normalMap; delete originalJson.normalScale; delete originalJson.bumpMap; delete originalJson.bumpScale; }
                if (noEmissive.includes(newType)) { delete originalJson.emissive; delete originalJson.emissiveIntensity; delete originalJson.emissiveMap; }
                if (noClearcoat.includes(newType)) { delete originalJson.clearcoatNormalScale; delete originalJson.clearcoat; delete originalJson.clearcoatMap; delete originalJson.clearcoatRoughness; delete originalJson.clearcoatRoughnessMap; delete originalJson.clearcoatNormalMap; }
                if (newType !== 'MeshToonMaterial') { delete originalJson.toonLightThreshold; }

                await fetch('/api/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        path: realAbsPath,
                        content: shouldMinifyJsonAsset(realAbsPath)
                            ? JSON.stringify(originalJson)
                            : JSON.stringify(originalJson, null, 2)
                    })
                });

                const oldMaterial = material;
                engine.materialCache.delete(realAbsPath);

                // Bust relative path too if we can guess it
                const relMatches = Array.from(engine.materialCache.keys()).filter(k => realAbsPath.endsWith(k));
                relMatches.forEach(k => engine.materialCache.delete(k));

                const newMat = await engine.loadMaterial(realAbsPath);

                if (newMat && engine.scene) {
                    engine.scene.traverse(node => {
                        if (!node.isMesh && !node.isSkinnedMesh) return;
                        if (Array.isArray(node.material)) {
                            node.material = node.material.map(m => (m === oldMaterial ? newMat : m));
                        } else if (node.material === oldMaterial) {
                            node.material = newMat;
                            if (newMat.customDepthMaterial) node.customDepthMaterial = newMat.customDepthMaterial;
                        }
                    });
                }

                if (newMat && engine.applyMaterialRenderPriority) {
                    engine.applyMaterialRenderPriority(newMat);
                }
                if (newMat && engine.refreshMaterialRenderPriorityInScene) {
                    engine.refreshMaterialRenderPriorityInScene(newMat);
                }
                if (newMat && engine.refreshMaterialShadowFlagsInScene) {
                    engine.refreshMaterialShadowFlagsInScene(newMat);
                }

                // Re-apply current lighting state to the newly loaded material
                engine.updateLighting();

                markMaterialPreviewDirty(true);
                if (onRefresh) onRefresh();
            });

            const toonThresholdEl = document.getElementById(idPrefix + 'toon-light-threshold');
            if (toonThresholdEl) toonThresholdEl.addEventListener('input', (e) => {
                const raw = parseFloat(e.target.value);
                const val = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1) : 0.7;
                material.toonLightThreshold = val;
                const labelEl = document.getElementById('val-' + idPrefix + 'toon-light-threshold');
                if (labelEl) labelEl.innerText = val.toFixed(2);
                material._unsaved = true;
                markSceneDirty();
                markMaterialPreviewDirty();
            });
        };


    const controller = {
        buildMatInspectorHTML: (...args) => windowRef.buildMatInspectorHTML(...args),
        bindMatInspectorEvents: (...args) => windowRef.bindMatInspectorEvents(...args),
        installGlobals() {
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialInspectorUIController = controller;
    setEditorContextValue('materialInspectorUIController', controller);
    return controller;
}

