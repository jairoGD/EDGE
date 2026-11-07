import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    bindTerrainInspectorControls,
    buildTerrainInspectorContent,
    syncTerrainViewportEditor
} from '../terrain/TerrainInspectorController.js?v=19';
import {
    bindTerrainTexturePaintInspectorControls,
    buildTerrainTexturePaintInspectorContent
} from '../terrain/TerrainTexturePaintInspectorController.js?v=9';
import {
    bindGPUInstancerInspectorControls,
    buildGPUInstancerInspectorContent
} from './GPUInstancerInspectorController.js?v=8';
import { syncGPUInstanceViewportEditor } from '../instances/GPUInstanceViewportController.js?v=1';
import { bindAnimatorInspectorControls, buildAnimatorInspectorContent } from './AnimatorInspectorController.js?v=1';
import { buildTrailRendererInspectorContent } from './TrailRendererInspector.js?v=1';
import { buildSpriteInspectorContent, bindSpriteInspectorControls } from './SpriteInspector.js?v=1';

export function resolveInspectorBoneSelection(selectedObjects = [], selectedCount = null) {
    const objects = Array.isArray(selectedObjects) ? selectedObjects : [];
    const expectedCount = Number.isInteger(selectedCount) ? selectedCount : objects.length;
    const selectedBones = objects.filter((object) => (
        object?.isVirtual === true && object.type === 'Bone' && object.parent?.mesh
    ));
    const primaryBone = selectedBones.at(-1) || null;
    if (!primaryBone || objects.length !== expectedCount) return null;

    const owner = primaryBone.parent;
    const containsOnlyArmatureControls = objects.every((object) => (
        (object?.isVirtual === true && object.type === 'Bone' && object.parent === owner)
        || (object?.isVirtual === true && object.isEditorIKHandle === true && object.parent === owner)
    ));
    if (!containsOnlyArmatureControls) return null;
    return { primaryBone, selectedBones };
}

export function createInspectorRebuildController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__inspectorRebuildController) return windowRef.__inspectorRebuildController;

    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getSelectedFilePath = () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null);
    const getSelectedObjects = (...args) => {
        if (typeof options.getSelectedObjects === 'function') return options.getSelectedObjects(...args);
        if (typeof windowRef.getSelectedObjects === 'function') return windowRef.getSelectedObjects(...args);
        return [];
    };

    const buildInspectorTabs = (...args) => (typeof options.buildInspectorTabs === 'function' ? options.buildInspectorTabs(...args) : '');
    const buildSceneInspectorContent = (...args) => (typeof options.buildSceneInspectorContent === 'function' ? options.buildSceneInspectorContent(...args) : '');
    const bindSceneInspectorControls = (...args) => (typeof options.bindSceneInspectorControls === 'function' ? options.bindSceneInspectorControls(...args) : undefined);
    const buildDataInspectorContent = (...args) => (typeof options.buildDataInspectorContent === 'function' ? options.buildDataInspectorContent(...args) : '');
    const buildModelMaterialRenderInspectorState = (...args) => (typeof options.buildModelMaterialRenderInspectorState === 'function' ? options.buildModelMaterialRenderInspectorState(...args) : { modelSectionHtml: '', materialSlotsContent: '', activeMaterialPath: null });
    const createInspectorSection = (...args) => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection(...args) : '');
    const buildCameraRenderInspectorContent = (...args) => (typeof options.buildCameraRenderInspectorContent === 'function' ? options.buildCameraRenderInspectorContent(...args) : '');
    const buildLightRenderInspectorContent = (...args) => (typeof options.buildLightRenderInspectorContent === 'function' ? options.buildLightRenderInspectorContent(...args) : '');
    const buildParticleEmitterRenderInspectorContent = (...args) => (typeof options.buildParticleEmitterRenderInspectorContent === 'function' ? options.buildParticleEmitterRenderInspectorContent(...args) : '');
    const buildSpeakerAudioInspectorContent = (...args) => (typeof options.buildSpeakerAudioInspectorContent === 'function' ? options.buildSpeakerAudioInspectorContent(...args) : '');
    const buildPhysicsInspectorContent = (...args) => (typeof options.buildPhysicsInspectorContent === 'function' ? options.buildPhysicsInspectorContent(...args) : '');
    const buildLogicInspectorContent = (...args) => (typeof options.buildLogicInspectorContent === 'function' ? options.buildLogicInspectorContent(...args) : '');
    const bindLogicInspectorControls = (...args) => (typeof options.bindLogicInspectorControls === 'function' ? options.bindLogicInspectorControls(...args) : undefined);
    const bindDataInspectorControls = (...args) => (typeof options.bindDataInspectorControls === 'function' ? options.bindDataInspectorControls(...args) : undefined);
    const bindPhysicsInspectorControls = (...args) => (typeof options.bindPhysicsInspectorControls === 'function' ? options.bindPhysicsInspectorControls(...args) : undefined);
    const bindSpeakerAudioControls = (...args) => (typeof options.bindSpeakerAudioControls === 'function' ? options.bindSpeakerAudioControls(...args) : undefined);
    const bindMaterialDropZone = (...args) => {
        if (typeof options.bindMaterialDropZone === 'function') return options.bindMaterialDropZone(...args);
        if (typeof windowRef.bindMaterialDropZone === 'function') return windowRef.bindMaterialDropZone(...args);
        return undefined;
    };
    const bindRenderInspectorControls = (...args) => (typeof options.bindRenderInspectorControls === 'function' ? options.bindRenderInspectorControls(...args) : undefined);
    const renderSelectedFileInspector = (...args) => (typeof options.renderSelectedFileInspector === 'function' ? options.renderSelectedFileInspector(...args) : false);
    const RENDER_SUB_TABS = ['model', 'material'];

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildText3DRenderInspectorContent(obj) {
        if (!obj || obj.type !== 'Text3D') return '';
        const ui = windowRef.editorUI;
        if (!ui || typeof createInspectorSection !== 'function') return '';
        const alignOptions = [
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Center' },
            { value: 'right', label: 'Right' }
        ];
        const fontPath = escapeHtml(obj.fontPath || '');
        const fontStatus = obj.fontPath
            ? (obj._activeFontSource === obj.fontPath
                ? `Using font: ${obj.fontPath}`
                : `Using fallback font${obj._lastFontError ? `: ${obj._lastFontError}` : ''}`)
            : 'Using built-in fallback font.';
        const content = `
            <div style="padding:0;">
                ${ui.row('Text', `<textarea id="inspector-text3d-text" rows="4" style="width:100%; box-sizing:border-box; resize:vertical; background:var(--editor-surface-1); color:var(--editor-text); border:1px solid var(--editor-border-strong); border-radius:3px; padding:6px; font-size:11px;">${escapeHtml(obj.textValue || '')}</textarea>`)}
                ${ui.row('Font', `
                    <div style="display:flex; gap:4px; width:100%;">
                        <input id="inspector-text3d-font-path" type="text" value="${fontPath}" placeholder="others/fonts/MyFont.ttf" style="flex:1; min-width:0; box-sizing:border-box; background:var(--editor-surface-1); color:var(--editor-text); border:1px solid var(--editor-border-strong); padding:2px 4px; font-size:11px; border-radius:2px;">
                        <button type="button" id="inspector-text3d-font-pick" class="inspector-small-btn" title="Pick a JSON, TTF, or OTF font from others">...</button>
                        <button type="button" id="inspector-text3d-font-clear" class="inspector-small-btn" title="Use built-in fallback font">×</button>
                    </div>
                `)}
                <div style="margin: -4px 0 8px 74px; color:${obj.fontPath && obj._activeFontSource !== obj.fontPath ? 'var(--editor-warn, #e6b450)' : 'var(--editor-text-soft)'}; font-size:10px; line-height:1.35;">${escapeHtml(fontStatus)}</div>
                ${ui.row('Size', ui.input('inspector-text3d-font-size', Number(obj.fontSize || 1).toFixed(3), 'number', 'step="0.01" min="0.01"'))}
                ${ui.row('Thickness', ui.input('inspector-text3d-depth', Number(obj.depth || 0).toFixed(3), 'number', 'step="0.01" min="0"'))}
                ${ui.row('Density', ui.input('inspector-text3d-curve-segments', String(obj.curveSegments || 8), 'number', 'step="1" min="1" max="64"'))}
                ${ui.row('Extrude Steps', ui.input('inspector-text3d-steps', String(obj.steps || 1), 'number', 'step="1" min="1" max="64"'))}
                ${ui.row('Align', ui.select('inspector-text3d-align', alignOptions, obj.align || 'left'))}
                ${ui.row('Line Height', ui.input('inspector-text3d-line-height', Number(obj.lineHeight || 1.2).toFixed(2), 'number', 'step="0.05" min="0.1"'))}
                ${ui.row('Letter Space', ui.input('inspector-text3d-letter-spacing', Number(obj.letterSpacing || 0).toFixed(3), 'number', 'step="0.01"'))}
                ${ui.row('Bold', ui.checkbox('inspector-text3d-bold', !!obj.bold))}
                ${ui.row('Italic', ui.checkbox('inspector-text3d-italic', !!obj.italic))}
                ${ui.row('Italic Slant', ui.input('inspector-text3d-italic-slant', Number(obj.italicSlant || 0.18).toFixed(2), 'number', 'step="0.01" min="-2" max="2"'))}
                ${ui.row('Color', `<input type="color" id="inspector-text3d-color" value="${escapeHtml(obj.textColor || '#ffffff')}" style="width:100%; min-height:24px;">`)}
                ${ui.row('Metalness', ui.input('inspector-text3d-metalness', Number(obj.metalness || 0).toFixed(2), 'number', 'step="0.01" min="0" max="1"'))}
                ${ui.row('Roughness', ui.input('inspector-text3d-roughness', Number(obj.roughness ?? 0.55).toFixed(2), 'number', 'step="0.01" min="0" max="1"'))}
                ${ui.row('Bevel', ui.checkbox('inspector-text3d-bevel-enabled', !!obj.bevelEnabled))}
                ${ui.row('Bevel Size', ui.input('inspector-text3d-bevel-size', Number(obj.bevelSize || 0).toFixed(3), 'number', 'step="0.001" min="0"'))}
                ${ui.row('Bevel Depth', ui.input('inspector-text3d-bevel-thickness', Number(obj.bevelThickness || 0).toFixed(3), 'number', 'step="0.001" min="0"'))}
                ${ui.row('Bevel Detail', ui.input('inspector-text3d-bevel-segments', String(obj.bevelSegments || 0), 'number', 'step="1" min="0" max="32"'))}
            </div>
        `;
        return createInspectorSection('3D Text', content, 'text3d');
    }

    function normalizeRenderSubTab(value) {
        const normalized = String(value || '').trim().toLowerCase();
        if (normalized === 'texture') return 'material';
        return RENDER_SUB_TABS.includes(normalized) ? normalized : 'model';
    }

    function buildRenderSubTabsHtml(activeTab) {
        const normalizedActiveTab = normalizeRenderSubTab(activeTab);
        const tabs = [
            { key: 'model', label: 'Geometry' },
            { key: 'material', label: 'Shader' }
        ];
        return `
            <div class="inspector-render-subtabs" role="tablist" aria-label="Render subsections">
                ${tabs.map((tab) => `
                    <button type="button"
                        class="inspector-render-subtab ${normalizedActiveTab === tab.key ? 'active' : ''}"
                        onclick="window.setInspectorRenderSubTab && window.setInspectorRenderSubTab('${tab.key}')"
                        role="tab"
                        aria-selected="${normalizedActiveTab === tab.key ? 'true' : 'false'}">
                        ${tab.label}
                    </button>
                `).join('')}
            </div>
        `;
    }

    function extractMaterialInspectorSections(materialInspectorHtml, idPrefix = 'go-mat-') {
        const root = documentRef.createElement('div');
        root.innerHTML = String(materialInspectorHtml || '');
        let extractedCount = 0;

        const takeSection = (suffix) => {
            const sectionId = `section-${idPrefix}${suffix}`;
            const contentNode = root.querySelector(`[id="${sectionId}"]`);
            if (!contentNode) return '';
            const sectionNode = contentNode.closest('.inspector-section');
            if (!sectionNode) return '';
            const html = sectionNode.outerHTML;
            sectionNode.remove();
            extractedCount += 1;
            return html;
        };

        const base = takeSection('Base');
        const pbr = takeSection('PBR');
        const toon = takeSection('Toon');
        const layers = takeSection('Layers');
        const remainder = root.innerHTML.trim();

        if (extractedCount === 0) {
            return {
                base: '',
                pbr: '',
                toon: '',
                layers: '',
                remainder: String(materialInspectorHtml || '')
            };
        }

        return { base, pbr, toon, layers, remainder };
    }

    function rebuildInspector() {
            const window = windowRef;
            const document = documentRef;
            const selectedObjectUUIDs = getSelectedObjectUUIDs();
            const selectedFilePaths = getSelectedFilePaths();
            const selectedFilePath = getSelectedFilePath() || (selectedFilePaths && selectedFilePaths.length > 0 ? selectedFilePaths[0] : null);

            // NEW: Skip refresh if user is currently typing in a variable field to avoid wiping their input
            const active = document.activeElement;
            if (active && (active.classList.contains('go-var-name') || active.classList.contains('go-var-val'))) {
                return;
            }

            const engine = window.engineRef;
            const containers = document.querySelectorAll('.inspector-content-area');
            if (containers.length === 0 || !engine || !engine.gameObjects) return;

            // Reset tab on selection change (Disabled by user request, tab persists)
            const currentSelected = selectedObjectUUIDs.length > 0 ? selectedObjectUUIDs[0] : (selectedFilePaths && selectedFilePaths.length > 0 ? selectedFilePaths[0] : null);
            const selectionChanged = currentSelected !== window.lastSelectedUUID;
            if (selectionChanged) {
                // window.inspectorTab = 'data';
                window.lastSelectedUUID = currentSelected;
            }

            containers.forEach(contentDiv => {
                const selectedCount = selectedObjectUUIDs.length;

                if (selectedCount === 0 && (!selectedFilePaths || selectedFilePaths.length === 0)) {
                    syncTerrainViewportEditor(null, { windowRef: window, documentRef: document });
                    syncGPUInstanceViewportEditor(null, { windowRef: window, documentRef: document });
                    const html = buildInspectorTabs(false) + buildSceneInspectorContent() + `</div>`;
                    contentDiv.innerHTML = html;
                    bindSceneInspectorControls();
                    return;
                }

                // Multi-selection display
                if (selectedCount > 1) {
                    syncTerrainViewportEditor(null, { windowRef: window, documentRef: document });
                    syncGPUInstanceViewportEditor(null, { windowRef: window, documentRef: document });
                    const selectedObjects = getSelectedObjects();
                    const boneSelection = resolveInspectorBoneSelection(selectedObjects, selectedCount);
                    const selectedBones = boneSelection?.selectedBones || [];
                    const primaryBone = boneSelection?.primaryBone || null;
                    const isSingleArmatureBoneSelection = !!primaryBone;

                    if (isSingleArmatureBoneSelection) {
                        if (window.inspectorTab !== 'logic') window.inspectorTab = 'data';
                        const html = buildInspectorTabs(true, primaryBone)
                            + (window.inspectorTab === 'logic'
                                ? buildLogicInspectorContent(primaryBone)
                                : buildDataInspectorContent({
                                    obj: primaryBone,
                                    target: primaryBone.mesh,
                                    isVirtual: true,
                                    isLockedVirtual: false,
                                    selectedBones
                                }))
                            + '</div>';
                        contentDiv.innerHTML = html;
                        if (window.inspectorTab === 'logic') {
                            bindLogicInspectorControls(primaryBone);
                        } else {
                            bindDataInspectorControls({
                                obj: primaryBone,
                                target: primaryBone.mesh,
                                isVirtual: true,
                                isLockedVirtual: false,
                                selectedBones
                            });
                        }
                        return;
                    }

                    const notice = `
                        <div style="margin-top: 10px; font-size: 11px; color: var(--editor-text-soft);">
                            ${selectedCount} objects selected. Scene settings remain available below.
                        </div>
                    `;
                    const html = buildInspectorTabs(false) + buildSceneInspectorContent(notice) + `</div>`;
                    contentDiv.innerHTML = html;
                    bindSceneInspectorControls();
                    return;
                }

                // Single object selection
                if (selectedCount === 1) {
                    const selectedObjs = getSelectedObjects();
                    const obj = selectedObjs[0];
                    if (!obj) {
                        syncTerrainViewportEditor(null, { windowRef: window, documentRef: document });
                        syncGPUInstanceViewportEditor(null, { windowRef: window, documentRef: document });
                        contentDiv.innerHTML = '<div style="padding: 10px; color: var(--editor-text-soft);">Object not found</div>';
                        return;
                    }
                    if (selectionChanged && obj.type === 'Terrain') {
                        window.inspectorTab = 'render';
                        window.inspectorRenderSubTab = 'model';
                    }

                    const isVirtual = obj.isVirtual === true;
                    const target = isVirtual ? obj.mesh : obj;
                    const isLockedVirtual = isVirtual && obj.type !== 'Bone';

                    let html = '';

                    // TAB BAR
                    const availableTabs = typeof window.getAvailableInspectorTabsForObject === 'function'
                        ? window.getAvailableInspectorTabsForObject(obj)
                        : ['scene', 'data', 'logic'];
                    if (!availableTabs.includes(window.inspectorTab)) {
                        window.inspectorTab = 'data';
                    }

                    html += buildInspectorTabs(true, obj);

                    if (window.inspectorTab === 'scene') {
                        html += buildSceneInspectorContent();
                    } else if (window.inspectorTab === 'data') {
                        html += buildDataInspectorContent({
                            obj,
                            target,
                            isVirtual,
                            isLockedVirtual
                        });
                    }

                    if (window.inspectorTab === 'render') {
                        // 2. MODEL + MATERIALS SECTIONS
                        if (obj.type === 'Terrain') {
                            const activeTerrainRenderSubTab = typeof window.getInspectorRenderSubTab === 'function'
                                ? window.getInspectorRenderSubTab()
                                : normalizeRenderSubTab(window.inspectorRenderSubTab);
                            html += buildRenderSubTabsHtml(activeTerrainRenderSubTab);

                            if (activeTerrainRenderSubTab === 'model') {
                                html += buildTerrainInspectorContent(obj, {
                                    editorUI: window.editorUI,
                                    createInspectorSection
                                });
                                html += buildGPUInstancerInspectorContent(obj, { createInspectorSection });
                            }

                            if (activeTerrainRenderSubTab === 'material') {
                                const activeTerrainMaterialPath = obj.terrainMaterialPath
                                    || (Array.isArray(obj.materialSlots) ? obj.materialSlots[0] : null);
                                const terrainMaterialName = activeTerrainMaterialPath
                                    ? String(activeTerrainMaterialPath).replace(/\\/g, '/').split('/').pop()
                                    : 'Built-in Terrain Material';
                                const terrainMaterialContent = `
                                    <div style="display:flex; gap:5px; align-items:stretch;">
                                        <button type="button" class="gc-btn-small" onclick="window.uiShowMaterialPicker('${escapeHtml(obj.uuid)}', 0, this)" style="flex:1; min-width:0; display:flex; align-items:center; justify-content:space-between; padding:5px 7px;">
                                            <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(terrainMaterialName)}</span>
                                            <span style="color:var(--editor-text-soft);">▾</span>
                                        </button>
                                        <button type="button" class="gc-btn-small" onclick="window.uiSetMaterialSlot('${escapeHtml(obj.uuid)}', 0, null)" title="Use built-in terrain material" style="width:28px; padding:0;">×</button>
                                    </div>
                                    <div style="margin-top:7px; font-size:9px; line-height:1.4; color:var(--editor-text-soft);">
                                        Supports standard PBR maps, texture layers, masks, normal layers, UV mapping and triplanar projection.
                                    </div>
                                `;
                                html += createInspectorSection('Terrain Material', terrainMaterialContent, 'terrainMaterial');

                                if (activeTerrainMaterialPath) {
                                    const absoluteTerrainMaterialPath = engine.absolutizePath(activeTerrainMaterialPath);
                                    const cachedTerrainMaterial = engine.materialCache.get(absoluteTerrainMaterialPath);
                                    if (!cachedTerrainMaterial) {
                                        engine.loadMaterial(activeTerrainMaterialPath, obj).then((material) => {
                                            if (material) {
                                                obj._setTerrainRenderMaterial?.(material);
                                                rebuildInspector();
                                            }
                                        });
                                    }
                                } else {
                                    html += createInspectorSection('Fallback Surface', `
                                        <div style="font-size:10px; line-height:1.45; color:var(--editor-text-soft);">
                                            Assign a material asset to enable textures and layers. The built-in fallback remains active until then.
                                        </div>
                                    `, 'terrainFallbackMaterial');
                                }

                                html += buildTerrainTexturePaintInspectorContent(obj, {
                                    createInspectorSection,
                                    engine
                                });
                                if (!window._deferredInspectorBinds) window._deferredInspectorBinds = [];
                                window._deferredInspectorBinds.push(() => {
                                    bindTerrainTexturePaintInspectorControls(obj, {
                                        windowRef: window,
                                        documentRef: document,
                                        engine,
                                        rebuildInspector,
                                        markSceneDirty: window.markSceneDirty
                                    });
                                });
                            }
                        }

                        if (obj.type === 'GameObject') {
                            const activeRenderSubTab = typeof window.getInspectorRenderSubTab === 'function'
                                ? window.getInspectorRenderSubTab()
                                : normalizeRenderSubTab(window.inspectorRenderSubTab);
                            html += buildRenderSubTabsHtml(activeRenderSubTab);

                            const modelMaterialState = buildModelMaterialRenderInspectorState(obj, engine);
                            const modelSectionHtml = modelMaterialState.modelSectionHtml || '';
                            const materialSlotsContent = modelMaterialState.materialSlotsContent || '';
                            const noMaterialSelectedHtml = '<div style="padding: 6px 2px; color: var(--editor-text-soft); font-size: 11px;">No material selected.</div>';
                            const loadingMaterialHtml = '<div style="padding: 6px 2px; color: var(--editor-text-soft); font-size: 11px;">Loading material...</div>';
                            const materialsSectionHtml = createInspectorSection('Materials', materialSlotsContent, 'goMaterial');

                            let materialBaseSectionHtml = '';
                            let materialPbrSectionHtml = '';
                            let materialToonSectionHtml = '';
                            let materialTextureLayersSectionHtml = '';
                            let materialExtrasHtml = '';

                            const activeMatPath = modelMaterialState.activeMaterialPath;
                            if (activeMatPath) {
                                const absMatPath = engine.absolutizePath(activeMatPath);
                                const cachedMat = engine.materialCache.get(absMatPath);
                                if (cachedMat) {
                                    const matHtml = window.buildMatInspectorHTML(cachedMat, activeMatPath, 'go-mat-');
                                    const splitMaterialHtml = extractMaterialInspectorSections(matHtml, 'go-mat-');
                                    materialBaseSectionHtml = splitMaterialHtml.base || '';
                                    materialPbrSectionHtml = splitMaterialHtml.pbr || '';
                                    materialToonSectionHtml = splitMaterialHtml.toon || '';
                                    materialTextureLayersSectionHtml = splitMaterialHtml.layers || '';
                                    materialExtrasHtml = splitMaterialHtml.remainder || '';

                                    if (!window._deferredInspectorBinds) window._deferredInspectorBinds = [];
                                    window._deferredInspectorBinds.push(() => {
                                        window.bindMatInspectorEvents(cachedMat, activeMatPath, 'go-mat-', rebuildInspector);
                                    });
                                } else {
                                    if (activeRenderSubTab === 'material') {
                                        materialExtrasHtml = loadingMaterialHtml;
                                    }
                                    engine.loadMaterial(activeMatPath).then((material) => {
                                        if (material) rebuildInspector();
                                    });
                                }
                            } else {
                                if (activeRenderSubTab === 'material') {
                                    materialExtrasHtml = noMaterialSelectedHtml;
                                }
                            }

                            if (activeRenderSubTab === 'model') {
                                html += modelSectionHtml;
                                html += buildAnimatorInspectorContent(obj, createInspectorSection);
                                html += buildGPUInstancerInspectorContent(obj, { createInspectorSection });
                            }

                            if (activeRenderSubTab === 'material') {
                                html += materialsSectionHtml;
                                html += materialBaseSectionHtml;
                                html += materialPbrSectionHtml;
                                html += materialToonSectionHtml;
                                html += materialExtrasHtml;
                            }
                        }

                        if (obj.type === 'SpriteObj') {
                            html += buildSpriteInspectorContent(obj, createInspectorSection);
                        }

                        if (obj.type === 'Text3D') {
                            html += buildText3DRenderInspectorContent(obj);
                        }

                        // 5. CAMERA SECTION
                        if (obj.type === 'Camera') {
                            html += buildCameraRenderInspectorContent(obj);
                        }
                        // 6. LIGHT SECTION
                        if (obj.type === 'DirectionalLight' || obj.type === 'PointLight' || obj.type === 'SpotLight' || obj.type === 'LightProbeGrid') {
                            html += buildLightRenderInspectorContent(obj);
                        }
                        // 7. PARTICLE EMITTER
                        if (obj.type === 'ParticleEmitter') {
                            html += buildParticleEmitterRenderInspectorContent(obj);
                        }
                        if (obj.type === 'TrailRenderer') {
                            html += buildTrailRendererInspectorContent(obj, createInspectorSection, windowRef.editorUI);
                        }
                    }

                    if (window.inspectorTab === 'physics') {
                        html += buildPhysicsInspectorContent(obj);
                    }

                    if (window.inspectorTab === 'logic') {
                        html += buildLogicInspectorContent(obj);
                    }

                    if (window.inspectorTab === 'audio') {
                        html += buildSpeakerAudioInspectorContent(obj);
                    }


                    html += `</div>`; // Close padding-top

                    contentDiv.innerHTML = html;
                    syncTerrainViewportEditor(
                        window.inspectorTab === 'render' && obj.type === 'Terrain'
                            ? obj
                            : null,
                        { windowRef: window, documentRef: document }
                    );
                    const activeGeometrySubTab = typeof window.getInspectorRenderSubTab === 'function'
                        ? window.getInspectorRenderSubTab()
                        : normalizeRenderSubTab(window.inspectorRenderSubTab);
                    const gpuInstanceOwner = window.inspectorTab === 'render'
                        && activeGeometrySubTab === 'model'
                        && ['GameObject', 'Terrain'].includes(obj.type)
                        ? obj
                        : null;
                    syncGPUInstanceViewportEditor(gpuInstanceOwner, { windowRef: window, documentRef: document });
                    if (window.inspectorTab === 'scene') {
                        bindSceneInspectorControls();
                    }

                    bindLogicInspectorControls(obj);

                    bindDataInspectorControls({ obj, target, isVirtual, isLockedVirtual });
                    const activeTerrainRenderSubTab = typeof window.getInspectorRenderSubTab === 'function'
                        ? window.getInspectorRenderSubTab()
                        : normalizeRenderSubTab(window.inspectorRenderSubTab);
                    if (window.inspectorTab === 'render' && obj.type === 'Terrain' && activeTerrainRenderSubTab === 'model') {
                        bindTerrainInspectorControls(obj, {
                            windowRef: window,
                            documentRef: document,
                            rebuildInspector
                        });
                    }
                    if (gpuInstanceOwner) {
                        bindGPUInstancerInspectorControls(obj, {
                            windowRef: window,
                            documentRef: document,
                            engine,
                            rebuildInspector,
                            markSceneDirty: window.markSceneDirty
                        });
                    }
                    if (window.inspectorTab === 'render' && activeGeometrySubTab === 'model' && obj.type === 'GameObject') {
                        bindAnimatorInspectorControls(obj, {
                            windowRef: window,
                            documentRef: document,
                            getProjectRoot: options.getProjectRoot,
                            relativizePath: options.relativizePath,
                            showPicker: options.showPicker,
                            getEngine: options.getEngine,
                            getHistory: options.getHistory,
                            PropertyChangeCommand: options.PropertyChangeCommand,
                            markSceneDirty: options.markSceneDirty,
                            refreshInspector: rebuildInspector
                        });
                    }
                    if (window.inspectorTab === 'render' && obj.type === 'SpriteObj') {
                        bindSpriteInspectorControls(obj, {
                            documentRef: document,
                            rebuildInspector,
                            markSceneDirty: window.markSceneDirty,
                            showPicker: options.showPicker || window.showPicker,
                            relativizePath: options.relativizePath || window.relativizePath,
                            projectRoot: options.getProjectRoot?.() || window.projectRoot
                        });
                    }

                    bindPhysicsInspectorControls(obj);
                    bindSpeakerAudioControls(obj);

                    bindMaterialDropZone(obj);


                    bindRenderInspectorControls(obj);

                    if (window._deferredInspectorBinds) {
                        window._deferredInspectorBinds.forEach(cb => cb());
                        window._deferredInspectorBinds = [];
                    }
                } else if (selectedFilePath) {
                    syncTerrainViewportEditor(null, { windowRef: window, documentRef: document });
                    syncGPUInstanceViewportEditor(null, { windowRef: window, documentRef: document });
                    if (renderSelectedFileInspector({ contentDiv, selectedFilePath })) {
                        return;
                    }

                    const engine = window.engineRef;
                    const absolutePath = engine.absolutizePath(selectedFilePath);
                    let material = engine.materialCache.get(absolutePath);

                    if (!material) {
                        contentDiv.innerHTML = '<div style="padding:10px; color:var(--editor-text-muted);">Loading material...</div>';
                        engine.loadMaterial(selectedFilePath).then(() => rebuildInspector());
                        return;
                    }

                    let html = window.buildMatInspectorHTML(material, absolutePath, 'mat-');
                    contentDiv.innerHTML = `<div class="inspector-tab-content">${html}</div>`;
                    window.bindMatInspectorEvents(material, absolutePath, 'mat-', rebuildInspector);
                    return;
                }
            });
    }

    const controller = {
        rebuildInspector,
        installGlobals() {
            windowRef.rebuildInspector = rebuildInspector;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__inspectorRebuildController = controller;
    setEditorContextValue('inspectorRebuildController', controller);
    return controller;
}
