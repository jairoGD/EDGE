import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    extractScriptFunctionNames,
    normalizeScriptExecutionMode,
    normalizeScriptFunctionName
} from '../../shared/ScriptAttachment.js?v=1';

export function createLogicScriptAttachmentController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__logicScriptAttachmentController) return windowRef.__logicScriptAttachmentController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };
    const normalizePath = (value) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(value);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return normalizePath(value);
    };
    const absolutizePath = (value) => {
        if (typeof options.absolutizePath === 'function') return options.absolutizePath(value);
        if (typeof windowRef.absolutizePath === 'function') return windowRef.absolutizePath(value);
        return normalizePath(value);
    };
    const uiIcon = (name) => (typeof windowRef.uiIcon === 'function' ? windowRef.uiIcon(name) : '');

    function alertUser(message) {
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    function resolveFullPath(filename, directory) {
        let targetDir = directory || '/';
        targetDir = normalizePath(targetDir);
        const projectRoot = normalizePath(getProjectRoot() || '');

        let fullPath = '';
        if (projectRoot && targetDir.toLowerCase().startsWith(projectRoot.toLowerCase())) {
            fullPath = `${targetDir}/${filename}`;
        } else {
            if (!targetDir.startsWith('/')) targetDir = `/${targetDir}`;
            fullPath = `${projectRoot}${targetDir}/${filename}`;
        }

        return fullPath.replace(/([^:]\/)\/+?/g, '$1');
    }

    async function createProjectFile(path, content) {
        const res = await windowRef.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, content })
        });
        return res;
    }

    async function uiAddScript(uuid, path) {
        const engine = getEngine();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go) return;
        let assetId = '';
        if (String(path || '').toLowerCase().endsWith('.py')) {
            try {
                const response = await windowRef.fetch('/api/python/status?path=' + encodeURIComponent(absolutizePath(path)), { cache: 'no-store' });
                const status = await response.json();
                assetId = status && status.id ? String(status.id) : '';
            } catch (_error) {
                assetId = '';
            }
        }
        go.addScript(relativizePath(path), assetId);
        refreshInspector();
        markSceneDirty();
    }

    function uiRemoveScript(uuid, path, scriptIndex = -1) {
        const engine = getEngine();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go) return;
        go.removeScript(path, Number(scriptIndex));
        refreshInspector();
        markSceneDirty();
    }

    function uiToggleScript(uuid, path, scriptIndex = -1) {
        const engine = getEngine();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go || !Array.isArray(go.scripts)) return;
        const numericIndex = Number(scriptIndex);
        const script = Number.isInteger(numericIndex) && numericIndex >= 0
            ? go.scripts[numericIndex]
            : go.scripts.find((entry) => entry.path === path);
        if (!script) return;
        script.enabled = !script.enabled;
        markSceneDirty();
    }

    function updateScriptAttachment(uuid, path, scriptIndex = -1, patch = {}) {
        const engine = getEngine();
        const gameObject = engine && Array.isArray(engine.gameObjects)
            ? engine.gameObjects.find((entry) => entry.uuid === uuid)
            : null;
        if (!gameObject || !Array.isArray(gameObject.scripts)) return false;
        const numericIndex = Number(scriptIndex);
        const normalizedPath = normalizePath(path).toLowerCase();
        const script = Number.isInteger(numericIndex) && numericIndex >= 0
            ? gameObject.scripts[numericIndex]
            : gameObject.scripts.find((entry) => normalizePath(entry && entry.path).toLowerCase() === normalizedPath);
        if (!script) return false;

        Object.assign(script, patch);
        script._started = false;
        markSceneDirty();
        return true;
    }

    function uiSetScriptFunction(uuid, path, scriptIndex, functionName) {
        return updateScriptAttachment(uuid, path, scriptIndex, {
            functionName: normalizeScriptFunctionName(functionName)
        });
    }

    function uiSetScriptExecutionMode(uuid, path, scriptIndex, executionMode) {
        return updateScriptAttachment(uuid, path, scriptIndex, {
            executionMode: normalizeScriptExecutionMode(executionMode, false)
        });
    }

    async function loadScriptFunctionNames(path) {
        const normalizedPath = normalizePath(path);
        const extension = normalizedPath.toLowerCase().split('.').pop();
        if (extension !== 'js' && extension !== 'py') return [];
        const response = await windowRef.fetch(
            `/fs/read?path=${encodeURIComponent(absolutizePath(normalizedPath))}&t=${Date.now()}`,
            { cache: 'no-store' }
        );
        if (!response.ok) throw new Error(`Unable to read ${normalizedPath}`);
        return extractScriptFunctionNames(await response.text(), normalizedPath);
    }

    async function uiPopulateScriptFunctionPicker(selectOrId, path, selectedFunction = '') {
        const select = typeof selectOrId === 'string'
            ? documentRef.getElementById(selectOrId)
            : selectOrId;
        if (!select || select.dataset.loading === 'true') return;

        select.dataset.loading = 'true';
        const currentValue = normalizeScriptFunctionName(selectedFunction || select.value);
        try {
            const functionNames = await loadScriptFunctionNames(path);
            select.innerHTML = '';
            const entireScriptOption = documentRef.createElement('option');
            entireScriptOption.value = '';
            entireScriptOption.textContent = 'Entire script';
            select.appendChild(entireScriptOption);

            functionNames.forEach((functionName) => {
                const option = documentRef.createElement('option');
                option.value = functionName;
                option.textContent = functionName;
                select.appendChild(option);
            });

            if (currentValue && !functionNames.includes(currentValue)) {
                const missingOption = documentRef.createElement('option');
                missingOption.value = currentValue;
                missingOption.textContent = `${currentValue} (missing)`;
                select.appendChild(missingOption);
            }
            select.value = currentValue;
            select.dataset.loaded = 'true';
        } catch (error) {
            console.error('[EDGE] Failed to list script functions:', error);
            select.title = error.message || 'Failed to list script functions';
        } finally {
            select.dataset.loading = 'false';
        }
    }

    async function uiEditScript(path, assetId = '') {
        if (!path) return;
        let normalizedPath = normalizePath(path);
        const ext = normalizedPath.split('.').pop().toLowerCase();

        if (ext === 'py' && assetId) {
            try {
                const statusResponse = await windowRef.fetch(
                    '/api/python/status?path=' + encodeURIComponent(absolutizePath(normalizedPath)) + '&id=' + encodeURIComponent(assetId),
                    { cache: 'no-store' }
                );
                const status = await statusResponse.json();
                if (status && status.sourcePath) normalizedPath = normalizePath(status.sourcePath);
            } catch (_error) {}
        }

        if (!normalizedPath.includes('/')) {
            if (ext === 'logic') normalizedPath = `/logics/${normalizedPath}`;
            else if (ext === 'js' || ext === 'py') normalizedPath = `/scripts/${normalizedPath}`;
        }

        const absolutePath = absolutizePath(normalizedPath);
        if (ext === 'logic') {
            if (windowRef.layoutMgr) windowRef.layoutMgr.openPanel('logiceditor');
            if (windowRef.uiLogicEditorLoad) windowRef.uiLogicEditorLoad(absolutePath);
            return;
        }

        if (windowRef.layoutMgr) windowRef.layoutMgr.openPanel('scripteditor');
        if (windowRef.uiScriptEditorLoad) windowRef.uiScriptEditorLoad(absolutePath);
    }

    async function createNewScript(filename, uuid, directory, callback) {
        if (typeof directory === 'function') {
            callback = directory;
            directory = null;
        }

        const template = `
            export function start(ctx) {
                console.log("Script ${filename} started on " + ctx.gameObject.name);
            }

            export function update(ctx) {
                // const deltaTime = ctx.time.deltaTime;
            }
            `;

        try {
            const fullPath = resolveFullPath(filename, directory);
            const res = await createProjectFile(fullPath, template);

            if (!res.ok) {
                alertUser(`Failed to create script file: ${await res.text()}`);
                return;
            }

            uiAddScript(uuid, fullPath);
            if (callback) callback();
            showToast(`Script created: ${filename}`);
        } catch (error) {
            console.error('Error creating script:', error);
            alertUser(`Error creating script: ${error.message}`);
        }
    }

    async function createNewPythonScript(filename, uuid, directory, callback) {
        if (typeof directory === 'function') {
            callback = directory;
            directory = null;
        }

        const template = `from edge import gui, logic, input, Time, State, self


def start():
    print("Python script started on", self.name)


def playAction(action_name="player_idle", loop=True):
    return self.playAction(action_name, 1.0, loop)


def applyMovement(x, y, z, speed=1.0):
    self.applyMovement(x * speed, y * speed, z * speed, True)


def setVelocity(x, y, z, is_global=True):
    self.setVelocity(x, y, z, is_global)


def update():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    applyMovement(horizontal, 0, -vertical, 4.0)
`;

        try {
            const fullPath = resolveFullPath(filename, directory);
            const res = await createProjectFile(fullPath, template);
            const payload = await res.json().catch(() => ({}));
            if (!res.ok) {
                alertUser(`Failed to create Python script: ${payload.error || res.statusText}`);
                return;
            }

            await uiAddScript(uuid, fullPath);
            if (callback) callback();
            const compilation = payload.compilation || {};
            showToast(
                compilation.status === 'compiled'
                    ? `Python script created and compiled: ${filename}`
                    : (compilation.error || `Python script created with compilation errors: ${filename}`),
                compilation.status === 'compiled' ? 'success' : 'error'
            );
        } catch (error) {
            console.error('Error creating Python script:', error);
            alertUser(`Error creating Python script: ${error.message}`);
        }
    }

    async function createNewLogic(filename, uuid, directory, callback) {
        if (typeof directory === 'function') {
            callback = directory;
            directory = null;
        }

        const defaultLogic = {
            last_node_id: 0,
            last_link_id: 0,
            nodes: [],
            links: [],
            groups: [],
            config: {},
            extra: {},
            version: 0.4
        };

        try {
            const fullPath = resolveFullPath(filename, directory);
            const res = await createProjectFile(fullPath, JSON.stringify(defaultLogic, null, 2));

            if (!res.ok) {
                alertUser(`Failed to create logic file: ${await res.text()}`);
                return;
            }

            uiAddScript(uuid, fullPath);
            if (callback) callback();
            showToast(`Logic file created: ${filename}`);
        } catch (error) {
            console.error('Error creating logic:', error);
            alertUser(`Error creating logic: ${error.message}`);
        }
    }

    function showAttachmentSelector(config) {
        const projectRoot = normalizePath(getProjectRoot() || '/').replace(/\/$/, '');
        let pickerPath = projectRoot ? `${projectRoot}/${config.defaultFolder}` : '/';

        const modal = documentRef.createElement('div');
        modal.id = config.modalId;
        Object.assign(modal.style, {
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            background: 'rgba(0,0,0,0.8)',
            zIndex: '10000',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center'
        });

        modal.innerHTML = `
            <div style="background: var(--editor-surface-3); padding: 20px; border-radius: 5px; width: 600px; max-height: 85vh; display: flex; flex-direction: column;">
                <h3 style="color: #dcb67a; margin-top: 0; display:flex; justify-content:space-between; align-items:center;">
                    ${config.title}
                    <button id="${config.modeButtonId}" style="padding: 4px 8px; background: ${config.modeButtonBg}; color: ${config.modeButtonColor}; border: none; font-size: 11px; cursor: pointer;">${config.modeButtonLabel}</button>
                </h3>

                <div id="${config.createPanelId}" style="display:none; background: #252525; padding: 10px; margin-bottom: 10px; border: 1px solid var(--editor-border-strong);">
                    <label style="color: #bbb; font-size: 12px; display: block; margin-bottom: 4px;">${config.nameLabel}</label>
                    <div style="display: flex; gap: 5px; margin-bottom: 10px;">
                        <input type="text" id="${config.nameInputId}" placeholder="${config.namePlaceholder}" style="flex:1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid #555; padding: 4px;">
                        <span style="color: #666; font-size: 12px; align-self: center;">${config.extension}</span>
                    </div>

                    <label style="color: #bbb; font-size: 12px; display: block; margin-bottom: 2px;">Save Location:</label>
                    <div style="background: var(--editor-surface-1); border: 1px solid var(--editor-border-strong); border-radius: 3px; overflow: hidden;">
                        <div style="padding: 5px; border-bottom: 1px solid var(--editor-border); background: #2a2a2a; color: var(--editor-text-muted); font-size: 11px; font-family: monospace; display: flex; align-items: center; gap: 5px;">
                            <button id="${config.upButtonId}" style="background: none; border: none; color: var(--editor-accent); cursor: pointer; font-size: 14px; padding: 0 4px;" title="Go Up"></button>
                            <span id="${config.pathDisplayId}">/</span>
                        </div>
                        <div id="${config.pickerListId}" style="height: 120px; overflow-y: auto; padding: 5px;">Loading folders...</div>
                    </div>

                    <div style="margin-top: 12px; text-align: right;">
                        <button id="${config.cancelButtonId}" style="padding: 4px 8px; background: transparent; color: var(--editor-text-soft); border: none; cursor: pointer; font-size: 11px;">Cancel</button>
                        <button id="${config.confirmButtonId}" style="padding: 4px 12px; background: ${config.modeButtonBg}; color: ${config.modeButtonColor}; border: none; cursor: pointer; font-size: 11px; font-weight: bold;">Create & Attach</button>
                    </div>
                </div>

                <div id="${config.listContainerId}">
                    <input type="text" id="${config.searchInputId}" placeholder="${config.searchPlaceholder}" style="width: 100%; background: #252525; color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 5px; margin-bottom: 5px; box-sizing: border-box;">
                    <div id="${config.listId}" style="height: 200px; overflow-y: auto; background: var(--editor-surface-1); padding: 5px; border: 1px solid var(--editor-border-strong);">Loading...</div>
                </div>

                <button id="${config.closeButtonId}" style="padding: 8px; background: var(--editor-border-strong); color: white; border: none; cursor: pointer; margin-top: 10px;">Close</button>
            </div>
        `;

        documentRef.body.appendChild(modal);

        const createPanel = modal.querySelector(`#${config.createPanelId}`);
        const listContainer = modal.querySelector(`#${config.listContainerId}`);
        const modeButton = modal.querySelector(`#${config.modeButtonId}`);
        const cancelButton = modal.querySelector(`#${config.cancelButtonId}`);
        const confirmButton = modal.querySelector(`#${config.confirmButtonId}`);
        const nameInput = modal.querySelector(`#${config.nameInputId}`);
        const pickerList = modal.querySelector(`#${config.pickerListId}`);
        const pathDisplay = modal.querySelector(`#${config.pathDisplayId}`);
        const upButton = modal.querySelector(`#${config.upButtonId}`);
        const searchInput = modal.querySelector(`#${config.searchInputId}`);
        const list = modal.querySelector(`#${config.listId}`);
        const closeButton = modal.querySelector(`#${config.closeButtonId}`);

        const renderPickerFolders = async () => {
            pickerList.innerHTML = '<div style="color: #666; font-size: 11px;">Loading...</div>';
            try {
                const res = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(pickerPath)}`);
                const data = await res.json();
                pickerList.innerHTML = '';
                const folders = data.items.filter((item) => item.isDir).sort((a, b) => a.name.localeCompare(b.name));

                if (!folders.length) {
                    pickerList.innerHTML = '<div style="color: #555; font-style: italic; font-size: 11px; padding: 5px;">No sub-folders</div>';
                    return;
                }

                folders.forEach((item) => {
                    const row = documentRef.createElement('div');
                    row.style.padding = '3px 5px';
                    row.style.cursor = 'pointer';
                    row.style.display = 'flex';
                    row.style.alignItems = 'center';
                    row.style.gap = '6px';
                    row.style.fontSize = '12px';
                    row.style.color = 'var(--editor-text)';
                    row.innerHTML = `${uiIcon('folder')} ${item.name}`;
                    row.onmouseover = () => { row.style.background = 'var(--editor-border)'; };
                    row.onmouseout = () => { row.style.background = 'transparent'; };
                    row.onclick = () => {
                        pickerPath = normalizePath(item.path);
                        updatePickerUI();
                    };
                    pickerList.appendChild(row);
                });
            } catch (error) {
                pickerList.innerHTML = `<div style="color:red; font-size:11px;">Error: ${error.message}</div>`;
            }
        };

        const updatePickerUI = () => {
            pathDisplay.innerText = pickerPath;
            renderPickerFolders();
        };

        const renderAttachableList = async () => {
            list.innerHTML = 'Loading...';
            const listPath = projectRoot ? `${projectRoot}/${config.defaultFolder}` : '/';

            try {
                const searchQuery = config.extension || '';
                const res = await windowRef.fetch(`/fs/search?query=${encodeURIComponent(searchQuery)}&root=${encodeURIComponent(listPath)}`);
                const data = await res.json();
                const normalizeItemPath = (value) => normalizePath(String(value || ''));
                const rootNormalized = normalizePath(listPath).replace(/\/$/, '');
                const results = Array.isArray(data && data.items)
                    ? data.items
                    : (Array.isArray(data && data.results) ? data.results : []);
                const seenPaths = new Set();
                const items = results
                    .map((entry) => {
                        const fullPath = normalizeItemPath(entry && entry.path);
                        const name = String(entry && entry.name ? entry.name : fullPath.split('/').pop() || '').trim();
                        return {
                            path: fullPath,
                            name
                        };
                    })
                    .filter((item) => {
                        if (!item.path || !item.name) return false;
                        if (!item.name.toLowerCase().endsWith(config.extension.toLowerCase())) return false;
                        if (seenPaths.has(item.path)) return false;
                        seenPaths.add(item.path);
                        return true;
                    })
                    .map((item) => {
                        const pathLower = item.path.toLowerCase();
                        const rootLower = rootNormalized.toLowerCase();
                        let relative = item.path;
                        if (rootLower && pathLower.startsWith(rootLower)) {
                            relative = item.path.slice(rootNormalized.length).replace(/^\/+/, '');
                        }
                        return {
                            ...item,
                            relativePath: relative || item.name
                        };
                    })
                    .sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' }));

                if (!items.length) {
                    list.innerHTML = `<div style="color: #666; padding: 5px;">${config.emptyMessage}</div>`;
                    return;
                }

                const renderList = (filter = '') => {
                    list.innerHTML = '';
                    const safeFilter = String(filter || '').toLowerCase();
                    items.forEach((item) => {
                        const haystackName = item.name.toLowerCase();
                        const haystackPath = item.relativePath.toLowerCase();
                        if (safeFilter && !haystackName.includes(safeFilter) && !haystackPath.includes(safeFilter)) return;

                        const row = documentRef.createElement('div');
                        row.style.padding = '4px';
                        row.style.cursor = 'pointer';
                        row.style.borderBottom = '1px solid var(--editor-border)';
                        row.style.color = 'var(--editor-text)';
                        row.style.display = 'flex';
                        row.style.flexDirection = 'column';
                        row.style.gap = '2px';
                        row.innerHTML = `
                            <span>${item.name}</span>
                            <span style="font-size:10px; color:var(--editor-text-soft);">${item.relativePath.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
                        `;
                        row.title = item.path;
                        row.onmouseover = () => { row.style.background = 'var(--editor-border)'; };
                        row.onmouseout = () => { row.style.background = 'transparent'; };
                        row.onclick = () => {
                            uiAddScript(config.uuid, item.path);
                            modal.remove();
                        };
                        list.appendChild(row);
                    });
                };

                renderList();
                searchInput.oninput = (event) => renderList(event.target.value);
            } catch (error) {
                list.innerHTML = `<div style="color:red; padding: 5px;">${error.message}</div>`;
            }
        };

        upButton.onclick = () => {
            const root = projectRoot || '/';
            const current = pickerPath.replace(/\/$/, '');
            if (current.toLowerCase() === root.toLowerCase()) return;

            const parts = current.split('/');
            parts.pop();
            let nextPath = parts.join('/') || '/';
            if (!nextPath.toLowerCase().startsWith(root.toLowerCase()) && root !== '/') nextPath = root;
            pickerPath = nextPath;
            updatePickerUI();
        };

        modeButton.onclick = () => {
            createPanel.style.display = 'block';
            listContainer.style.display = 'none';
            modeButton.style.display = 'none';
            nameInput.focus();
            updatePickerUI();
        };

        cancelButton.onclick = () => {
            createPanel.style.display = 'none';
            listContainer.style.display = 'block';
            modeButton.style.display = 'inline-block';
        };

        confirmButton.onclick = () => {
            const name = nameInput.value.trim();
            if (!name) return;

            const filename = name.endsWith(config.extension) ? name : `${name}${config.extension}`;
            if (!/^[a-zA-Z0-9_\-.]+$/.test(filename)) {
                alertUser('Invalid filename. Use alphanumeric, dash, underscore, dot only.');
                return;
            }

            config.createFn(filename, config.uuid, pickerPath, () => {
                modal.remove();
            });
        };

        closeButton.onclick = () => modal.remove();

        renderAttachableList();
    }

    function uiShowScriptSelector(uuid) {
        showAttachmentSelector({
            uuid,
            modalId: 'script-selector-modal',
            title: 'Select Script',
            modeButtonId: 'btn-create-script-mode',
            modeButtonLabel: '+ New Script',
            modeButtonBg: 'var(--editor-success)',
            modeButtonColor: 'var(--editor-surface-1)',
            createPanelId: 'create-script-panel',
            nameLabel: 'Script Name:',
            nameInputId: 'new-script-name',
            namePlaceholder: 'MyScript',
            extension: '.js',
            pickerListId: 'picker-list',
            pathDisplayId: 'picker-path-display',
            upButtonId: 'btn-picker-up',
            cancelButtonId: 'btn-cancel-create',
            confirmButtonId: 'btn-confirm-create',
            listContainerId: 'script-list-container',
            searchInputId: 'script-search',
            searchPlaceholder: 'Search scripts...',
            listId: 'script-list',
            closeButtonId: 'script-selector-close',
            defaultFolder: 'scripts',
            emptyMessage: 'No script files found.',
            createFn: createNewScript
        });
    }

    function uiShowPythonScriptSelector(uuid) {
        showAttachmentSelector({
            uuid,
            modalId: 'python-script-selector-modal',
            title: 'Select Python Script',
            modeButtonId: 'btn-create-python-script-mode',
            modeButtonLabel: '+ New Python Script',
            modeButtonBg: 'var(--editor-success)',
            modeButtonColor: 'var(--editor-surface-1)',
            createPanelId: 'create-python-script-panel',
            nameLabel: 'Python Script Name:',
            nameInputId: 'new-python-script-name',
            namePlaceholder: 'Player',
            extension: '.py',
            pickerListId: 'python-picker-list',
            pathDisplayId: 'python-picker-path-display',
            upButtonId: 'btn-python-picker-up',
            cancelButtonId: 'btn-python-cancel-create',
            confirmButtonId: 'btn-python-confirm-create',
            listContainerId: 'python-script-list-container',
            searchInputId: 'python-script-search',
            searchPlaceholder: 'Search Python scripts...',
            listId: 'python-script-list',
            closeButtonId: 'python-script-selector-close',
            defaultFolder: 'scripts',
            emptyMessage: 'No Python script files found.',
            createFn: createNewPythonScript
        });
    }

    function uiShowLogicPicker(uuid) {
        showAttachmentSelector({
            uuid,
            modalId: 'logic-selector-modal',
            title: 'Select Logic',
            modeButtonId: 'btn-create-logic-mode',
            modeButtonLabel: '+ New Logic',
            modeButtonBg: 'var(--editor-accent)',
            modeButtonColor: 'var(--editor-button-active-text)',
            createPanelId: 'create-logic-panel',
            nameLabel: 'Logic Name:',
            nameInputId: 'new-logic-name',
            namePlaceholder: 'MyLogic',
            extension: '.logic',
            pickerListId: 'logic-picker-list',
            pathDisplayId: 'logic-picker-path-display',
            upButtonId: 'btn-logic-picker-up',
            cancelButtonId: 'btn-logic-cancel-create',
            confirmButtonId: 'btn-logic-confirm-create',
            listContainerId: 'logic-list-container',
            searchInputId: 'logic-search',
            searchPlaceholder: 'Search logics...',
            listId: 'logic-list',
            closeButtonId: 'logic-selector-close',
            defaultFolder: 'logics',
            emptyMessage: 'No logic files found.',
            createFn: createNewLogic
        });
    }

    const controller = {
        uiAddScript,
        uiRemoveScript,
        uiToggleScript,
        uiSetScriptFunction,
        uiSetScriptExecutionMode,
        uiPopulateScriptFunctionPicker,
        loadScriptFunctionNames,
        uiEditScript,
        createNewScript,
        createNewPythonScript,
        createNewLogic,
        uiShowScriptSelector,
        uiShowPythonScriptSelector,
        uiShowLogicPicker,
        installGlobals() {
            windowRef.uiAddScript = uiAddScript;
            windowRef.uiRemoveScript = uiRemoveScript;
            windowRef.uiToggleScript = uiToggleScript;
            windowRef.uiSetScriptFunction = uiSetScriptFunction;
            windowRef.uiSetScriptExecutionMode = uiSetScriptExecutionMode;
            windowRef.uiPopulateScriptFunctionPicker = uiPopulateScriptFunctionPicker;
            windowRef.uiEditScript = uiEditScript;
            windowRef.createNewScript = createNewScript;
            windowRef.createNewPythonScript = createNewPythonScript;
            windowRef.createNewLogic = createNewLogic;
            windowRef.uiShowScriptSelector = uiShowScriptSelector;
            windowRef.uiShowPythonScriptSelector = uiShowPythonScriptSelector;
            windowRef.uiShowLogicPicker = uiShowLogicPicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__logicScriptAttachmentController = controller;
    setEditorContextValue('logicScriptAttachmentController', controller);
    return controller;
}
