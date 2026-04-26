import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';

export function createTextureLayerPickerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__textureLayerPickerController) return windowRef.__textureLayerPickerController;

    const fetchTextureList = (...args) => {
        if (typeof options.fetchTextureList === 'function') return options.fetchTextureList(...args);
        if (typeof windowRef.fetchTextureList === 'function') return windowRef.fetchTextureList(...args);
        return Promise.resolve({ project: [] });
    };
    const createTexturePickerItem = (...args) => {
        if (typeof options.createTexturePickerItem === 'function') return options.createTexturePickerItem(...args);
        if (typeof windowRef.uiCreateTexturePickerItem === 'function') return windowRef.uiCreateTexturePickerItem(...args);
        return null;
    };
    const positionAnchoredPanel = (...args) => {
        if (typeof options.positionAnchoredPanel === 'function') {
            options.positionAnchoredPanel(...args);
            return;
        }
        if (typeof windowRef.uiPositionAnchoredPanel === 'function') windowRef.uiPositionAnchoredPanel(...args);
    };
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return value == null ? null : String(value).replace(/\\/g, '/');
    };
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
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);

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

    function refreshLayerTextureMaterial(material) {
        const engine = getEngine();
        if (!material || !engine) return;

        if (typeof engine.rebuildMaterialLayers === 'function') {
            engine.rebuildMaterialLayers(material);
        }
        if (typeof engine.applyMaterialRenderPriority === 'function') {
            engine.applyMaterialRenderPriority(material);
        }
        if (typeof engine.refreshMaterialRenderPriorityInScene === 'function') {
            engine.refreshMaterialRenderPriorityInScene(material);
        }
        if (typeof engine.refreshMaterialShadowFlagsInScene === 'function') {
            engine.refreshMaterialShadowFlagsInScene(material);
        }

        material.uniformsNeedUpdate = true;
        material.needsUpdate = true;

        if (typeof engine.render === 'function') {
            engine.render();
            if (typeof windowRef.requestAnimationFrame === 'function') {
                windowRef.requestAnimationFrame(() => {
                    if (typeof engine.render === 'function') engine.render();
                });
            }
        }
    }

    function uiPickLayerTexture(matPath, layerPath, targetElement) {
        uiShowTexturePicker(matPath, layerPath, targetElement);
    }

    async function uiShowTexturePicker(matPath, layerPath, targetElement) {
        const existingMenu = documentRef.getElementById('texture-picker-menu');
        if (existingMenu) {
            existingMenu.remove();
            if (windowRef._lastTexturePickerTarget === targetElement) {
                windowRef._lastTexturePickerTarget = null;
                return;
            }
        }
        windowRef._lastTexturePickerTarget = targetElement;

        const textures = await fetchTextureList();
        const list = textures.project || [];

        const menu = documentRef.createElement('div');
        menu.id = 'texture-picker-menu';
        menu.style.position = 'fixed';
        menu.style.background = 'var(--editor-surface-2)';
        menu.style.border = '1px solid var(--editor-border-strong)';
        menu.style.boxShadow = '0 4px 6px rgba(0,0,0,0.3)';
        menu.style.zIndex = '10000';
        menu.style.maxHeight = '300px';
        menu.style.overflowY = 'auto';
        menu.style.minWidth = '220px';
        menu.style.fontFamily = 'sans-serif';
        menu.style.fontSize = '12px';
        menu.style.display = 'flex';
        menu.style.flexDirection = 'column';

        if (!targetElement) return;
        const rect = targetElement.getBoundingClientRect();
        menu.style.left = rect.left + 'px';
        menu.style.top = (rect.bottom + 5) + 'px';

        const searchContainer = documentRef.createElement('div');
        searchContainer.style.padding = '5px';
        searchContainer.style.background = 'var(--editor-border)';
        searchContainer.style.position = 'sticky';
        searchContainer.style.top = '0';

        const searchInput = documentRef.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search textures...';
        searchInput.style.width = '100%';
        searchInput.style.background = 'var(--editor-surface-1)';
        searchInput.style.border = '1px solid var(--editor-border-strong)';
        searchInput.style.color = 'var(--editor-text)';
        searchInput.style.padding = '4px';
        searchInput.style.fontSize = '11px';
        searchInput.style.boxSizing = 'border-box';

        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const itemsContainer = documentRef.createElement('div');
        menu.appendChild(itemsContainer);

        const closeMenu = () => {
            if (menu.isConnected) menu.remove();
            if (windowRef._lastTexturePickerTarget === targetElement) windowRef._lastTexturePickerTarget = null;
        };

        const renderList = (filter = '') => {
            itemsContainer.innerHTML = '';
            const normalizedFilter = String(filter || '').trim().toLowerCase();
            const filtered = list.filter((item) => !normalizedFilter || item.name.toLowerCase().includes(normalizedFilter) || item.path.toLowerCase().includes(normalizedFilter));

            if (filtered.length === 0) {
                const emptyState = documentRef.createElement('div');
                emptyState.style.padding = '10px';
                emptyState.style.color = 'var(--editor-text-soft)';
                emptyState.style.fontSize = '10px';
                emptyState.style.fontStyle = 'italic';
                emptyState.textContent = 'No textures found.';
                itemsContainer.appendChild(emptyState);
            }

            filtered.forEach((item) => {
                const relPath = relativizePath(item.path);
                const row = createTexturePickerItem(
                    item,
                    async () => {
                        const engine = getEngine();
                        const material = engine && engine.materialCache ? engine.materialCache.get(engine.absolutizePath(matPath)) : null;
                        if (material && material.userData) {
                            if (!material.userData._textureLayerTreeInitialized) {
                                material.userData.textureLayers = normalizeTextureLayerTree(material.userData.textureLayers || []);
                                material.userData._textureLayerTreeInitialized = true;
                            } else if (!Array.isArray(material.userData.textureLayers)) {
                                material.userData.textureLayers = [];
                            }
                            const resolvedPath = resolveLayerPathRef(material.userData.textureLayers, layerPath);
                            const nodeRef = getTextureLayerNodeByPath(material.userData.textureLayers, resolvedPath);
                            if (nodeRef && nodeRef.node) {
                                nodeRef.node.path = relPath || '';
                                refreshLayerTextureMaterial(material);
                                refreshInspector();
                                material._unsaved = true;
                                markSceneDirty();
                            }
                        }
                        closeMenu();
                    }
                );
                if (row) itemsContainer.appendChild(row);
            });

            if (menu.isConnected) {
                positionAnchoredPanel(menu, targetElement, { offsetY: 5, maxHeight: 300 });
            }
        };

        searchInput.addEventListener('input', (event) => renderList(event.target.value));
        renderList();

        documentRef.body.appendChild(menu);
        positionAnchoredPanel(menu, targetElement, { offsetY: 5, maxHeight: 300 });

        const closeHandler = (event) => {
            if (!menu.contains(event.target) && !targetElement.contains(event.target)) {
                menu.remove();
                documentRef.removeEventListener('mousedown', closeHandler);
            }
        };
        setTimeout(() => documentRef.addEventListener('mousedown', closeHandler), 10);
        searchInput.focus();
    }

    const controller = {
        uiPickLayerTexture,
        uiShowTexturePicker,
        installGlobals() {
            windowRef.uiPickLayerTexture = uiPickLayerTexture;
            windowRef.uiShowTexturePicker = uiShowTexturePicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__textureLayerPickerController = controller;
    setEditorContextValue('textureLayerPickerController', controller);
    return controller;
}
