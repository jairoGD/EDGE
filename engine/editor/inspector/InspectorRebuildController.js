import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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
    const RENDER_SUB_TABS = ['model', 'material', 'texture'];

    function normalizeRenderSubTab(value) {
        const normalized = String(value || '').trim().toLowerCase();
        return RENDER_SUB_TABS.includes(normalized) ? normalized : 'model';
    }

    function buildRenderSubTabsHtml(activeTab) {
        const normalizedActiveTab = normalizeRenderSubTab(activeTab);
        const tabs = [
            { key: 'model', label: 'Model' },
            { key: 'material', label: 'Material' },
            { key: 'texture', label: 'Texture' }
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
            if (currentSelected !== window.lastSelectedUUID) {
                // window.inspectorTab = 'data';
                window.lastSelectedUUID = currentSelected;
            }

            containers.forEach(contentDiv => {
                const selectedCount = selectedObjectUUIDs.length;

                if (selectedCount === 0 && (!selectedFilePaths || selectedFilePaths.length === 0)) {
                    const html = buildInspectorTabs(false) + buildSceneInspectorContent() + `</div>`;
                    contentDiv.innerHTML = html;
                    bindSceneInspectorControls();
                    return;
                }

                // Multi-selection display
                if (selectedCount > 1) {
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
                        contentDiv.innerHTML = '<div style="padding: 10px; color: var(--editor-text-soft);">Object not found</div>';
                        return;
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
                                    } else if (activeRenderSubTab === 'texture') {
                                        materialTextureLayersSectionHtml = createInspectorSection('Texture Layers', loadingMaterialHtml, 'goMatTextureLayers');
                                    }
                                    engine.loadMaterial(activeMatPath).then(() => rebuildInspector());
                                }
                            } else {
                                if (activeRenderSubTab === 'material') {
                                    materialExtrasHtml = noMaterialSelectedHtml;
                                } else if (activeRenderSubTab === 'texture') {
                                    materialTextureLayersSectionHtml = createInspectorSection('Texture Layers', noMaterialSelectedHtml, 'goMatTextureLayers');
                                }
                            }

                            if (activeRenderSubTab === 'model') {
                                html += modelSectionHtml;
                            }

                            if (activeRenderSubTab === 'material') {
                                html += materialsSectionHtml;
                                html += materialBaseSectionHtml;
                                html += materialPbrSectionHtml;
                                html += materialToonSectionHtml;
                                html += materialExtrasHtml;
                            }

                            if (activeRenderSubTab === 'texture') {
                                html += materialTextureLayersSectionHtml;
                                html += materialExtrasHtml;
                            }
                        }

                        // 5. CAMERA SECTION
                        if (obj.type === 'Camera') {
                            html += buildCameraRenderInspectorContent(obj);
                        }
                        // 6. LIGHT SECTION
                        if (obj.type === 'DirectionalLight' || obj.type === 'PointLight' || obj.type === 'SpotLight') {
                            html += buildLightRenderInspectorContent(obj);
                        }
                        // 7. PARTICLE EMITTER
                        if (obj.type === 'ParticleEmitter') {
                            html += buildParticleEmitterRenderInspectorContent(obj);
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
                    if (window.inspectorTab === 'scene') {
                        bindSceneInspectorControls();
                    }

                    bindLogicInspectorControls(obj);

                    bindDataInspectorControls({ obj, target, isVirtual, isLockedVirtual });

                    bindPhysicsInspectorControls(obj);
                    bindSpeakerAudioControls(obj);

                    bindMaterialDropZone(obj);


                    bindRenderInspectorControls(obj);

                    if (window._deferredInspectorBinds) {
                        window._deferredInspectorBinds.forEach(cb => cb());
                        window._deferredInspectorBinds = [];
                    }
                } else if (selectedFilePath) {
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
