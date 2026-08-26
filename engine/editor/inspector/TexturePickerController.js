import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createTexturePickerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__texturePickerController) return windowRef.__texturePickerController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const isAssetBrowserHidden = (...args) => {
        if (typeof options.isAssetBrowserHidden === 'function') return options.isAssetBrowserHidden(...args);
        if (typeof windowRef.isAssetBrowserHidden === 'function') return windowRef.isAssetBrowserHidden(...args);
        return false;
    };
    const positionAnchoredPanel = (...args) => {
        if (typeof options.positionAnchoredPanel === 'function') {
            options.positionAnchoredPanel(...args);
            return;
        }
        if (typeof windowRef.uiPositionAnchoredPanel === 'function') windowRef.uiPositionAnchoredPanel(...args);
    };
    const setMaterialTexture = (...args) => {
        if (typeof options.setMaterialTexture === 'function') {
            options.setMaterialTexture(...args);
            return;
        }
        if (typeof windowRef.uiSetMaterialTexture === 'function') windowRef.uiSetMaterialTexture(...args);
    };
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return value == null ? null : String(value).replace(/\\/g, '/');
    };

    function uiGetTexturePreviewUrl(texturePath) {
        if (!texturePath) return '';
        const normalizedPath = String(texturePath).replace(/\\/g, '/');
        const isAbsolute = /^[A-Za-z]:\//.test(normalizedPath);
        const absolutePath = isAbsolute
            ? normalizedPath
            : (windowRef.engineRef && windowRef.engineRef.absolutizePath ? windowRef.engineRef.absolutizePath(normalizedPath) : normalizedPath);
        return '/fs/read?path=' + encodeURIComponent(absolutePath);
    }

    function uiCreateTexturePickerItem(item, onSelect, optionsArg = {}) {
        const options = optionsArg || {};
        const row = documentRef.createElement('div');
        row.style.padding = '6px 8px';
        row.style.cursor = 'pointer';
        row.style.color = options.color || 'var(--editor-text)';
        row.style.borderBottom = '1px solid var(--editor-border)';
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '8px';
        row.style.minWidth = '0';
        row.title = options.title || item.path || item.name || '';
        row.onmouseenter = () => { row.style.background = '#37373d'; };
        row.onmouseleave = () => { row.style.background = 'transparent'; };
        row.onclick = async (event) => {
            event.stopPropagation();
            await onSelect(event);
        };

        const thumb = documentRef.createElement('div');
        thumb.style.width = '34px';
        thumb.style.height = '24px';
        thumb.style.flex = '0 0 34px';
        thumb.style.background = '#111';
        thumb.style.border = '1px solid #555';
        thumb.style.borderRadius = '4px';
        thumb.style.overflow = 'hidden';
        thumb.style.display = 'flex';
        thumb.style.alignItems = 'center';
        thumb.style.justifyContent = 'center';

        const previewPath = options.previewPath !== undefined ? options.previewPath : item.path;
        if (previewPath) {
            const img = documentRef.createElement('img');
            img.src = uiGetTexturePreviewUrl(previewPath);
            img.alt = item.name || 'Texture';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.objectFit = 'contain';
            thumb.appendChild(img);
        } else {
            thumb.textContent = options.iconText || '[T]';
            thumb.style.fontSize = '8px';
            thumb.style.color = 'var(--editor-text-muted)';
        }

        const label = documentRef.createElement('div');
        label.style.flex = '1';
        label.style.minWidth = '0';
        label.style.overflow = 'hidden';
        label.style.textOverflow = 'ellipsis';
        label.style.whiteSpace = 'nowrap';
        label.style.fontSize = options.fontSize || '10px';
        label.style.lineHeight = '1.15';
        label.textContent = options.label || item.name || 'Untitled';

        row.appendChild(thumb);
        row.appendChild(label);
        return row;
    }

    async function fetchTextureList() {
        const textures = { project: [] };
        const projectRoot = getProjectRoot();
        if (!projectRoot) return textures;

        const allowedExts = ['.png', '.jpg', '.jpeg', '.tga', '.bmp', '.webp', '.gif', '.svg', '.avif'];
        async function scanDir(path, depth = 0) {
            if (depth > 5) return;
            try {
                const res = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(path)}`);
                if (!res.ok) return;
                const data = await res.json();
                for (const item of data.items) {
                    if (item.isDir) {
                        if (!isAssetBrowserHidden(item.name, item.path, true)) {
                            await scanDir(item.path, depth + 1);
                        }
                    } else {
                        const ext = '.' + item.name.split('.').pop().toLowerCase();
                        if (allowedExts.includes(ext)) {
                            textures.project.push({ name: item.name, path: item.path, group: 'Project' });
                        }
                    }
                }
            } catch (error) {
                if (!String(path).replace(/\\/g, '/').endsWith('/textures')) {
                    console.warn('Scan failed for', path, error);
                }
            }
        }

        await scanDir(`${projectRoot}/textures`);
        return textures;
    }

    function uiPickMaterialTexture(matPath, prop, targetElement) {
        uiShowMaterialTexturePicker(matPath, prop, targetElement);
    }

    async function uiShowMaterialTexturePicker(matPath, prop, targetElement, selectionCallback = null) {
        const existingMenu = documentRef.getElementById('material-texture-picker-menu');
        if (existingMenu) {
            existingMenu.remove();
            if (windowRef._lastMaterialTexturePickerTarget === targetElement &&
                windowRef._lastMaterialTexturePickerProp === prop &&
                windowRef._lastMaterialTexturePickerMatPath === matPath) {
                windowRef._lastMaterialTexturePickerTarget = null;
                windowRef._lastMaterialTexturePickerProp = null;
                windowRef._lastMaterialTexturePickerMatPath = null;
                return;
            }
        }

        windowRef._lastMaterialTexturePickerTarget = targetElement;
        windowRef._lastMaterialTexturePickerProp = prop;
        windowRef._lastMaterialTexturePickerMatPath = matPath;

        const textures = await fetchTextureList();
        const textureItems = [...(textures.project || [])];
        const menu = documentRef.createElement('div');
        menu.id = 'material-texture-picker-menu';
        menu.style.position = 'fixed';
        menu.style.zIndex = '10001';
        menu.style.background = 'var(--editor-surface-1)';
        menu.style.border = '1px solid var(--editor-border-strong)';
        menu.style.borderRadius = '6px';
        menu.style.boxShadow = '0 8px 24px rgba(0,0,0,0.35)';
        menu.style.padding = '8px';
        menu.style.width = '260px';
        menu.style.maxHeight = '320px';
        menu.style.display = 'flex';
        menu.style.flexDirection = 'column';
        menu.style.gap = '8px';

        const rect = targetElement.getBoundingClientRect();
        menu.style.left = rect.left + 'px';
        menu.style.top = (rect.bottom + 4) + 'px';

        const searchInput = documentRef.createElement('input');
        searchInput.className = 'ins-input';
        searchInput.placeholder = 'Search texture...';
        searchInput.style.width = '100%';
        menu.appendChild(searchInput);

        const itemsContainer = documentRef.createElement('div');
        itemsContainer.style.maxHeight = '250px';
        itemsContainer.style.overflowY = 'auto';
        itemsContainer.style.border = '1px solid var(--editor-border)';
        itemsContainer.style.borderRadius = '4px';
        menu.appendChild(itemsContainer);

        const closeMenu = () => {
            if (menu.isConnected) menu.remove();
            windowRef._lastMaterialTexturePickerTarget = null;
            windowRef._lastMaterialTexturePickerProp = null;
            windowRef._lastMaterialTexturePickerMatPath = null;
        };
        const selectTexture = async (texturePath) => {
            if (typeof selectionCallback === 'function') {
                await selectionCallback(texturePath);
                return;
            }
            await setMaterialTexture(matPath, prop, texturePath);
        };

        const renderList = (filter = '') => {
            const normalizedFilter = String(filter || '').trim().toLowerCase();
            const filteredItems = textureItems.filter((item) => !normalizedFilter || item.name.toLowerCase().includes(normalizedFilter) || item.path.toLowerCase().includes(normalizedFilter));
            itemsContainer.innerHTML = '';

            itemsContainer.appendChild(uiCreateTexturePickerItem(
                { name: 'None', path: null },
                async () => {
                    await selectTexture(null);
                    closeMenu();
                },
                { color: '#ffb4b4', title: 'Clear texture slot' }
            ));

            filteredItems.forEach((item) => {
                itemsContainer.appendChild(uiCreateTexturePickerItem(
                    item,
                    async () => {
                        await selectTexture(relativizePath(item.path));
                        closeMenu();
                    }
                ));
            });

            if (filteredItems.length === 0) {
                const emptyState = documentRef.createElement('div');
                emptyState.style.padding = '10px';
                emptyState.style.color = 'var(--editor-text-soft)';
                emptyState.style.fontSize = '10px';
                emptyState.style.fontStyle = 'italic';
                emptyState.textContent = 'No textures found.';
                itemsContainer.appendChild(emptyState);
            }

            if (menu.isConnected) {
                positionAnchoredPanel(menu, targetElement, { offsetY: 4, maxHeight: 320 });
            }
        };

        searchInput.addEventListener('input', (event) => renderList(event.target.value));
        renderList();
        documentRef.body.appendChild(menu);
        positionAnchoredPanel(menu, targetElement, { offsetY: 4, maxHeight: 320 });

        const closeHandler = (event) => {
            if (!menu.contains(event.target) && !targetElement.contains(event.target)) {
                menu.remove();
                documentRef.removeEventListener('mousedown', closeHandler);
                if (windowRef._lastMaterialTexturePickerTarget === targetElement) {
                    windowRef._lastMaterialTexturePickerTarget = null;
                    windowRef._lastMaterialTexturePickerProp = null;
                    windowRef._lastMaterialTexturePickerMatPath = null;
                }
            }
        };
        setTimeout(() => documentRef.addEventListener('mousedown', closeHandler), 10);
        searchInput.focus();
    }

    function uiShowTextureAssetPicker(targetElement, onSelect) {
        return uiShowMaterialTexturePicker('__texture-asset-picker__', 'asset', targetElement, onSelect);
    }

    const controller = {
        uiGetTexturePreviewUrl,
        uiCreateTexturePickerItem,
        fetchTextureList,
        uiPickMaterialTexture,
        uiShowMaterialTexturePicker,
        uiShowTextureAssetPicker,
        installGlobals() {
            windowRef.uiGetTexturePreviewUrl = uiGetTexturePreviewUrl;
            windowRef.uiCreateTexturePickerItem = uiCreateTexturePickerItem;
            windowRef.fetchTextureList = fetchTextureList;
            windowRef.uiPickMaterialTexture = uiPickMaterialTexture;
            windowRef.uiShowMaterialTexturePicker = uiShowMaterialTexturePicker;
            windowRef.uiShowTextureAssetPicker = uiShowTextureAssetPicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__texturePickerController = controller;
    setEditorContextValue('texturePickerController', controller);
    return controller;
}
