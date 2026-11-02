import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialPickerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__materialPickerController) return windowRef.__materialPickerController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const isAssetBrowserHidden = (...args) => {
        if (typeof options.isAssetBrowserHidden === 'function') return options.isAssetBrowserHidden(...args);
        if (typeof windowRef.isAssetBrowserHidden === 'function') return windowRef.isAssetBrowserHidden(...args);
        return false;
    };
    const normalizePath = (value) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(value);
        return value == null ? '' : String(value).replace(/\\/g, '/');
    };
    const positionAnchoredPanel = (...args) => {
        if (typeof options.positionAnchoredPanel === 'function') {
            options.positionAnchoredPanel(...args);
            return;
        }
        if (typeof windowRef.uiPositionAnchoredPanel === 'function') windowRef.uiPositionAnchoredPanel(...args);
    };
    const setMaterialSlot = (...args) => {
        if (typeof options.setMaterialSlot === 'function') {
            options.setMaterialSlot(...args);
            return;
        }
        if (typeof windowRef.uiSetMaterialSlot === 'function') windowRef.uiSetMaterialSlot(...args);
    };

    async function fetchMaterialList() {
        const materials = { project: [] };
        const projectRoot = getProjectRoot();
        if (!projectRoot) return materials;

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
                    } else if (item.name.toLowerCase().endsWith('.mat')) {
                        materials.project.push({ name: item.name, path: item.path, group: 'Project' });
                    }
                }
            } catch (error) {
                if (!String(path).replace(/\\/g, '/').endsWith('/materials')) {
                    console.warn('Scan failed for', path, error);
                }
            }
        }

        await scanDir(`${projectRoot}/materials`);
        return materials;
    }

    async function uiShowMaterialPicker(uuid, slotIndex, targetElement, pickerOptions = {}) {
        const selectMaterial = path => pickerOptions.onSelect ? pickerOptions.onSelect(path) : setMaterialSlot(uuid, slotIndex, path);
        const existingMenu = documentRef.getElementById('material-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (!targetElement) return;

        const materials = await fetchMaterialList();
        const list = materials.project || [];
        const menu = documentRef.createElement('div');
        menu.id = 'material-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2)',
            border: '1px solid var(--editor-border-strong)',
            boxShadow: '0 4px 6px rgba(0,0,0,0.3)',
            zIndex: '10000',
            maxHeight: '300px',
            overflowY: 'auto',
            minWidth: '220px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = documentRef.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border)',
            position: 'sticky',
            top: '0'
        });

        const searchInput = documentRef.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search materials...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border-strong)',
            color: 'var(--editor-text)',
            padding: '4px',
            fontSize: '11px'
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = documentRef.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => {
            if (menu.isConnected) menu.remove();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const normalizedFilter = String(filter || '').trim().toLowerCase();

            if (!normalizedFilter) {
                const emptyDiv = documentRef.createElement('div');
                emptyDiv.style.padding = '6px 12px';
                emptyDiv.style.cursor = 'pointer';
                emptyDiv.style.color = 'var(--editor-text-soft)';
                emptyDiv.innerText = '(None / Default)';
                emptyDiv.onmouseover = () => { emptyDiv.style.background = '#3e3e42'; };
                emptyDiv.onmouseout = () => { emptyDiv.style.background = 'transparent'; };
                emptyDiv.onmousedown = (event) => {
                    event.stopPropagation();
                    selectMaterial(null);
                    closeMenu();
                };
                listContainer.appendChild(emptyDiv);
            }

            const filtered = list.filter((item) => {
                if (!normalizedFilter) return true;
                return item.name.toLowerCase().includes(normalizedFilter) || item.path.toLowerCase().includes(normalizedFilter);
            });

            if (filtered.length === 0 && normalizedFilter) {
                const emptyState = documentRef.createElement('div');
                emptyState.style.padding = '10px';
                emptyState.style.color = 'var(--editor-text-muted)';
                emptyState.style.textAlign = 'center';
                emptyState.innerText = 'No materials found';
                listContainer.appendChild(emptyState);
                return;
            }

            filtered.forEach((item) => {
                const itemDiv = documentRef.createElement('div');
                itemDiv.style.padding = '6px 12px';
                itemDiv.style.cursor = 'pointer';
                itemDiv.style.color = 'var(--editor-text)';
                itemDiv.innerText = item.name;
                itemDiv.title = item.path;
                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => { itemDiv.style.background = 'transparent'; };
                itemDiv.onmousedown = (event) => {
                    event.stopPropagation();
                    let relativePath = item.path;
                    const projectRoot = normalizePath(getProjectRoot());
                    const absolutePath = normalizePath(item.path);
                    if (projectRoot && absolutePath.toLowerCase().startsWith(projectRoot.toLowerCase())) {
                        relativePath = absolutePath.substring(projectRoot.length).replace(/^\//, '');
                    }
                    selectMaterial(relativePath);
                    closeMenu();
                };
                listContainer.appendChild(itemDiv);
            });
        };

        renderList();
        searchInput.addEventListener('input', (event) => renderList(event.target.value));

        documentRef.body.appendChild(menu);
        positionAnchoredPanel(menu, targetElement, { offsetY: 5, maxHeight: 300 });

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !targetElement.contains(event.target)) {
                    closeMenu();
                    windowRef.removeEventListener('mousedown', closeHandler);
                }
            };
            windowRef.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    }

    const controller = {
        fetchMaterialList,
        uiShowMaterialPicker,
        installGlobals() {
            windowRef.fetchMaterialList = fetchMaterialList;
            windowRef.uiShowMaterialPicker = uiShowMaterialPicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialPickerController = controller;
    setEditorContextValue('materialPickerController', controller);
    return controller;
}
