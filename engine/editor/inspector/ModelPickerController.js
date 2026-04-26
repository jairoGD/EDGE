import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createModelPickerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__modelPickerController) return windowRef.__modelPickerController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const setRenderMesh = (...args) => {
        if (typeof options.setRenderMesh === 'function') {
            options.setRenderMesh(...args);
            return;
        }
        if (typeof windowRef.uiSetRenderMesh === 'function') windowRef.uiSetRenderMesh(...args);
    };
    const positionAnchoredPanel = (...args) => {
        if (typeof options.positionAnchoredPanel === 'function') {
            options.positionAnchoredPanel(...args);
            return;
        }
        if (typeof windowRef.uiPositionAnchoredPanel === 'function') windowRef.uiPositionAnchoredPanel(...args);
    };

    async function fetchModelList() {
        const models = { project: [] };
        const seenModelPaths = new Set();
        const visitedDirs = new Set();

        const projectRoot = String(getProjectRoot() || '').replace(/\\/g, '/').replace(/\/+$/, '');
        if (!projectRoot) return models;

        const candidateRoots = [`${projectRoot}/models`, `${projectRoot}/Models`];
        const existingRoots = [];
        for (const rootPath of candidateRoots) {
            try {
                const res = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(rootPath)}`);
                if (!res.ok) continue;
                existingRoots.push(rootPath);
            } catch (error) {
                console.warn('Model root scan failed for', rootPath, error);
            }
        }

        async function scanDir(path, depth = 0) {
            if (!path || depth > 64) return;
            if (visitedDirs.has(path)) return;
            visitedDirs.add(path);

            try {
                const res = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(path)}`);
                if (!res.ok) return;
                const data = await res.json();
                const items = Array.isArray(data.items) ? data.items : [];
                for (const item of items) {
                    if (item?.isDir) {
                        await scanDir(item.path, depth + 1);
                        continue;
                    }
                    if (String(item?.name || '').toLowerCase().endsWith('.model')) {
                        const modelPath = String(item.path || '').replace(/\\/g, '/');
                        const dedupeKey = modelPath.toLowerCase();
                        if (!modelPath || seenModelPaths.has(dedupeKey)) continue;
                        seenModelPaths.add(dedupeKey);
                        models.project.push({ name: item.name, path: modelPath, type: 'project' });
                    }
                }
            } catch (error) {
                console.warn('Scan failed for', path, error);
            }
        }

        for (const rootPath of existingRoots) {
            await scanDir(rootPath, 0);
        }

        return models;
    }

    async function updateModelList() {
        if (!getProjectRoot()) return;
        const models = await fetchModelList();
        const list = [
            { name: 'Cube', path: 'engine/editor/basicGeometry/Cube.model', group: 'Primitives' },
            { name: 'Sphere', path: 'engine/editor/basicGeometry/Sphere.model', group: 'Primitives' },
            { name: 'Cylinder', path: 'engine/editor/basicGeometry/Cylinder.model', group: 'Primitives' },
            { name: 'Capsule', path: 'engine/editor/basicGeometry/Capsule.model', group: 'Primitives' },
            { name: 'Plane', path: 'engine/editor/basicGeometry/Plane.model', group: 'Primitives' }
        ];

        if (models.project) {
            models.project.forEach((model) => {
                list.push({ name: model.name, path: model.path, group: 'Project' });
            });
        }

        windowRef.cachedModelList = list;
    }

    async function uiShowModelPicker(uuid, targetElement) {
        const existingMenu = documentRef.getElementById('model-picker-menu');
        if (existingMenu) existingMenu.remove();

        await updateModelList();

        const menu = documentRef.createElement('div');
        menu.id = 'model-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2)',
            border: '1px solid #454545',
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
        searchInput.placeholder = 'Search models...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1)',
            border: '1px solid #555',
            color: 'var(--editor-text)',
            padding: '4px',
            fontSize: '11px'
        });

        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = documentRef.createElement('div');
        menu.appendChild(listContainer);

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const models = windowRef.cachedModelList || [];
            const groups = {};

            models.forEach((model) => {
                if (filter && !model.name.toLowerCase().includes(filter.toLowerCase())) return;
                if (!groups[model.group]) groups[model.group] = [];
                groups[model.group].push(model);
            });

            if (!filter) {
                const defaultDiv = documentRef.createElement('div');
                defaultDiv.style.padding = '6px 12px';
                defaultDiv.style.cursor = 'pointer';
                defaultDiv.style.color = 'var(--editor-text-soft)';
                defaultDiv.innerText = '(Default Cube / None)';
                defaultDiv.onmouseover = () => { defaultDiv.style.background = '#3e3e42'; };
                defaultDiv.onmouseout = () => { defaultDiv.style.background = 'transparent'; };
                defaultDiv.onclick = (event) => {
                    event.stopPropagation();
                    setRenderMesh(uuid, '');
                    menu.remove();
                };
                listContainer.appendChild(defaultDiv);
            }

            if (Object.keys(groups).length === 0) {
                const emptyDiv = documentRef.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#666';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = 'No models found';
                listContainer.appendChild(emptyDiv);
                if (filter) return;
            }

            for (const [groupName, items] of Object.entries(groups)) {
                if (!items.length) continue;

                const groupHeader = documentRef.createElement('div');
                groupHeader.style.padding = '4px 8px';
                groupHeader.style.background = '#2a2a2a';
                groupHeader.style.color = 'var(--editor-text-muted)';
                groupHeader.style.fontWeight = 'bold';
                groupHeader.style.fontSize = '10px';
                groupHeader.innerText = groupName.toUpperCase();
                listContainer.appendChild(groupHeader);

                items.forEach((model) => {
                    const itemDiv = documentRef.createElement('div');
                    itemDiv.style.padding = '6px 12px';
                    itemDiv.style.cursor = 'pointer';
                    itemDiv.style.color = '#e0e0e0';
                    itemDiv.innerText = model.name;
                    itemDiv.title = model.path;
                    itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                    itemDiv.onmouseout = () => { itemDiv.style.background = 'transparent'; };
                    itemDiv.onclick = (event) => {
                        event.stopPropagation();
                        setRenderMesh(uuid, model.path);
                        menu.remove();
                    };
                    listContainer.appendChild(itemDiv);
                });
            }
        };

        renderList();
        searchInput.addEventListener('input', (event) => renderList(event.target.value));

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !targetElement.contains(event.target)) {
                    menu.remove();
                    windowRef.removeEventListener('mousedown', closeHandler);
                }
            };
            windowRef.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);

        documentRef.body.appendChild(menu);
        positionAnchoredPanel(menu, targetElement, { offsetY: 5, maxHeight: 300 });
    }

    const controller = {
        fetchModelList,
        updateModelList,
        uiShowModelPicker,
        installGlobals() {
            if (!Array.isArray(windowRef.cachedModelList)) windowRef.cachedModelList = [];
            windowRef.fetchModelList = fetchModelList;
            windowRef.updateModelList = updateModelList;
            windowRef.uiShowModelPicker = uiShowModelPicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__modelPickerController = controller;
    setEditorContextValue('modelPickerController', controller);
    return controller;
}
