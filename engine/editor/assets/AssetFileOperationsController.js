import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    filterRequiredProjectRootFolders,
    getAssetProjectRoot,
    getProjectAssetCategoryLabel,
    isRequiredProjectRootFolder,
    splitCompatibleAssetPaths
} from './AssetProtectedFolders.js?v=4';
import { allocateAssetDuplicateName } from './AssetDuplicateNaming.js?v=1';
import {
    createAssetBatchRenamePlans,
    showAssetBatchRenameDialog
} from './AssetBatchRename.js?v=2';

export function remapAssetReferencePath(referencePath, oldPath, newPath) {
    const reference = String(referencePath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const previous = String(oldPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const next = String(newPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!reference || !previous || !next) return referencePath;

    const referenceLower = reference.toLowerCase();
    const previousLower = previous.toLowerCase();
    if (referenceLower === previousLower) return next;
    if (referenceLower.startsWith(previousLower + '/')) {
        return next + reference.slice(previous.length);
    }
    return referencePath;
}

export function createAssetFileOperationsController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__assetFileOperationsController) return windowRef.__assetFileOperationsController;

    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(...args);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(...args);
        return String(args[0] || '').replace(/\\/g, '/');
    };
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getSelectedFilePath = () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function'
        ? options.getProjectRoot()
        : getAssetProjectRoot(windowRef));
    const setClipboard = (value) => {
        if (typeof options.setClipboard === 'function') return options.setClipboard(value);
        return value;
    };
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const selectFile = (...args) => {
        if (typeof options.selectFile === 'function') return options.selectFile(...args);
        if (typeof windowRef.selectFile === 'function') return windowRef.selectFile(...args);
        return undefined;
    };
    const refreshAssetSelection = (...args) => {
        if (typeof options.refreshAssetSelection === 'function') return options.refreshAssetSelection(...args);
        if (typeof windowRef.refreshAssetSelection === 'function') return windowRef.refreshAssetSelection(...args);
        return undefined;
    };
    const refreshAssetSidebar = (...args) => {
        if (typeof options.refreshAssetSidebar === 'function') return options.refreshAssetSidebar(...args);
        if (typeof windowRef.refreshAssetSidebar === 'function') return windowRef.refreshAssetSidebar(...args);
        return undefined;
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };
    const requestBatchRenameSettings = (entries) => (
        typeof options.showBatchRenameDialog === 'function'
            ? options.showBatchRenameDialog(entries)
            : showAssetBatchRenameDialog(documentRef, entries)
    );

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    function getPathsForOperation(path) {
        const normalizedPath = normalizePath(path);
        const selected = getSelectedFilePaths() || [];
        return selected.includes(normalizedPath) ? [...selected] : [normalizedPath];
    }

    function getProtectedFolderMessage(action, count = 1) {
        const folderText = count > 1 ? 'default project folders' : 'this default project folder';
        return `Cannot ${action} ${folderText}. These folders are required by the engine.`;
    }

    function warnProtectedFolders(action, protectedPaths) {
        if (!Array.isArray(protectedPaths) || protectedPaths.length === 0) return;
        showToast(getProtectedFolderMessage(action, protectedPaths.length), 'warning');
    }

    function splitEditablePaths(paths) {
        return filterRequiredProjectRootFolders(paths, getAssetProjectRoot(windowRef, getProjectRoot()));
    }

    function getIncompatibleAssetMessage(action, targetDir, count = 1) {
        const projectRoot = getAssetProjectRoot(windowRef, getProjectRoot());
        const { targetCategory } = splitCompatibleAssetPaths([], targetDir, projectRoot);
        const categoryLabel = getProjectAssetCategoryLabel(targetCategory || '');
        const itemLabel = count === 1 ? 'asset' : 'assets';
        return `Cannot ${action} ${count} ${itemLabel} to ${categoryLabel}. Assets can only stay inside their own library.`;
    }

    function warnIncompatiblePaths(action, targetDir, incompatiblePaths) {
        if (!Array.isArray(incompatiblePaths) || incompatiblePaths.length === 0) return;
        showToast(getIncompatibleAssetMessage(action, targetDir, incompatiblePaths.length), 'warning');
    }

    function splitCompatiblePaths(paths, targetDir) {
        return splitCompatibleAssetPaths(paths, targetDir, getAssetProjectRoot(windowRef, getProjectRoot()));
    }

    function canPastePathsIntoTarget(paths, targetDir) {
        const { compatiblePaths, incompatiblePaths } = splitCompatiblePaths(paths, targetDir);
        return compatiblePaths.length > 0 && incompatiblePaths.length === 0;
    }

    async function uiCreateFolder(parentPath) {
        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Folder Name:', 'New Folder')
            : null;
        if (!name) return;

        const fullPath = parentPath.replace(/\/$/, '') + '/' + name;
        try {
            const response = await windowRef.fetch('/api/create_folder', {
                method: 'POST',
                body: JSON.stringify({ path: fullPath })
            });
            if (!response.ok) {
                const message = await response.text();
                showToast(message || 'Folder already exists.', response.status === 409 ? 'warning' : 'error');
                return;
            }
            loadDirectory(parentPath);
        } catch (error) {
            showToast('Error creating folder: ' + error, 'error');
        }
    }

    function splitNameAndExtension(fileName) {
        const safeName = String(fileName || '');
        const terrainExtension = '.terrain.model';
        if (safeName.toLowerCase().endsWith(terrainExtension)) {
            return {
                baseName: safeName.slice(0, -terrainExtension.length),
                extension: safeName.slice(-terrainExtension.length)
            };
        }
        const lastDotIndex = safeName.lastIndexOf('.');
        if (lastDotIndex <= 0) {
            return { baseName: safeName, extension: '' };
        }
        return {
            baseName: safeName.slice(0, lastDotIndex),
            extension: safeName.slice(lastDotIndex)
        };
    }

    function resolveIsDirectoryForPath(pathValue, options = null) {
        if (typeof options === 'boolean') return options;
        if (options && typeof options === 'object' && typeof options.isDir === 'boolean') {
            return options.isDir;
        }

        const normalizedPath = normalizePath(pathValue || '');
        if (!normalizedPath) return false;

        const escapedPath = normalizedPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const domEntry = documentRef.querySelector(
            `.file-item[data-path="${escapedPath}"], .tree-item[data-path="${escapedPath}"], .tree-item-file[data-path="${escapedPath}"]`
        );
        if (!domEntry) return false;

        const explicitFlag = domEntry.getAttribute('data-is-dir');
        if (explicitFlag === '1' || explicitFlag === 'true') return true;
        if (explicitFlag === '0' || explicitFlag === 'false') return false;

        if (domEntry.classList.contains('tree-item')) return true;
        if (domEntry.classList.contains('tree-item-file')) return false;
        return false;
    }

    function syncPythonAssetRename(oldPath, newPath, payload) {
        const pythonAsset = payload && payload.pythonAsset ? payload.pythonAsset : null;
        if (!pythonAsset) return;
        const engine = windowRef.engineRef;
        const oldRelative = typeof windowRef.relativizePath === 'function' ? windowRef.relativizePath(oldPath) : oldPath;
        const newRelative = typeof windowRef.relativizePath === 'function' ? windowRef.relativizePath(newPath) : newPath;
        if (engine && Array.isArray(engine.gameObjects)) {
            engine.gameObjects.forEach((gameObject) => {
                if (!gameObject || !Array.isArray(gameObject.scripts)) return;
                gameObject.scripts.forEach((script) => {
                    if (!script) return;
                    if (script.assetId === pythonAsset.id || script.path === oldRelative) {
                        script.path = newRelative;
                        script.assetId = pythonAsset.id;
                    }
                });
            });
        }
        if (engine) engine.pythonAssetManifestCache = null;
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    }

    function syncTerrainAssetRename(oldPath, newPath) {
        const engine = windowRef.engineRef;
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        const oldRelative = normalizePath(
            typeof windowRef.relativizePath === 'function' ? windowRef.relativizePath(oldPath) : oldPath
        );
        const newRelative = normalizePath(
            typeof windowRef.relativizePath === 'function' ? windowRef.relativizePath(newPath) : newPath
        );
        let changed = false;

        engine.gameObjects.forEach((gameObject) => {
            if (!gameObject || gameObject.type !== 'Terrain' || !gameObject.terrainAssetPath) return;
            const remappedPath = remapAssetReferencePath(gameObject.terrainAssetPath, oldRelative, newRelative);
            if (remappedPath === gameObject.terrainAssetPath) return;
            gameObject.terrainAssetPath = remappedPath;
            changed = true;
        });

        if (!changed) return false;
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
        return true;
    }

    function notifyAssetRenamed(oldPath, newPath) {
        if (typeof windowRef.dispatchEvent !== 'function') return;
        const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
        if (typeof EventConstructor !== 'function') return;
        windowRef.dispatchEvent(new EventConstructor('edge-asset-renamed', {
            detail: { oldPath: normalizePath(oldPath), newPath: normalizePath(newPath) }
        }));
    }

    async function renameAssetPath(oldPath, newPath) {
        const response = await windowRef.fetch('/api/rename', {
            method: 'POST',
            body: JSON.stringify({ oldPath, newPath })
        });
        if (!response.ok) {
            const message = await response.text();
            throw new Error(message || `Could not rename ${oldPath.split('/').pop()}.`);
        }
        const payload = await response.json().catch(() => ({}));
        syncPythonAssetRename(oldPath, newPath, payload);
        syncTerrainAssetRename(oldPath, newPath);
        return payload;
    }

    async function uiRenameFile(oldPath, renameOptions = null) {
        if (isRequiredProjectRootFolder(oldPath, getAssetProjectRoot(windowRef, getProjectRoot()))) {
            warnProtectedFolders('rename', [oldPath]);
            return;
        }

        const parts = String(oldPath || '').replace(/\\/g, '/').split('/');
        const oldName = parts.pop();
        const parentDir = parts.join('/');
        const isDirectory = resolveIsDirectoryForPath(oldPath, renameOptions);
        const { baseName, extension } = isDirectory ? { baseName: oldName, extension: '' } : splitNameAndExtension(oldName);
        const promptLabel = extension ? `Rename to (${extension} will be kept):` : 'Rename to:';

        const editorModal = getEditorModal();
        const typedName = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt(promptLabel, baseName)
            : null;
        if (!typedName) return;

        let cleanedName = String(typedName || '').trim();
        if (!cleanedName) return;

        if (!isDirectory && extension && cleanedName.toLowerCase().endsWith(extension.toLowerCase())) {
            cleanedName = cleanedName.slice(0, -extension.length).trim();
        }
        if (!cleanedName) return;

        const newName = isDirectory ? cleanedName : `${cleanedName}${extension}`;
        if (newName === oldName) return;

        const newPath = parentDir + '/' + newName;

        try {
            await renameAssetPath(oldPath, newPath);
            notifyAssetRenamed(oldPath, newPath);
            loadDirectory(parentDir);
            if (getSelectedFilePath() === oldPath) selectFile(newPath);
        } catch (error) {
            showToast('Rename failed: ' + (error && error.message ? error.message : error), 'error');
        }
    }

    async function getDirectoryItemNames(parentPath, cache) {
        const normalizedParent = normalizePath(parentPath);
        if (cache.has(normalizedParent)) return cache.get(normalizedParent);
        const response = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(normalizedParent)}`, {
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(await response.text() || `Could not read ${normalizedParent}.`);
        const payload = await response.json();
        const names = new Set(
            (Array.isArray(payload && payload.items) ? payload.items : [])
                .map((item) => String(item && item.name || '').toLowerCase())
                .filter(Boolean)
        );
        cache.set(normalizedParent, names);
        return names;
    }

    async function validateBatchRenameTargets(plans) {
        const directoryCache = new Map();
        const sourcePaths = new Set(plans.map((plan) => normalizePath(plan.oldPath).toLowerCase()));
        for (const plan of plans) {
            if (!plan.changed) continue;
            const names = await getDirectoryItemNames(plan.parentPath, directoryCache);
            if (!names.has(plan.newName.toLowerCase())) continue;
            if (!sourcePaths.has(normalizePath(plan.newPath).toLowerCase())) {
                throw new Error(`"${plan.newName}" already exists.`);
            }
        }
    }

    function createBatchTemporaryPath(plan, index, reservedPaths) {
        const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${index.toString(36)}`;
        let attempt = 0;
        while (true) {
            const suffix = attempt > 0 ? `-${attempt.toString(36)}` : '';
            const temporaryName = `.edge-batch-rename-${token}${suffix}${plan.extension || ''}`;
            const temporaryPath = normalizePath(`${plan.parentPath}/${temporaryName}`);
            const key = temporaryPath.toLowerCase();
            if (!reservedPaths.has(key)) {
                reservedPaths.add(key);
                return temporaryPath;
            }
            attempt += 1;
        }
    }

    async function rollbackBatchRename(stages) {
        const rollbackErrors = [];
        for (let index = stages.length - 1; index >= 0; index -= 1) {
            const stage = stages[index];
            if (stage.state !== 'final') continue;
            try {
                await renameAssetPath(stage.plan.newPath, stage.temporaryPath);
                stage.state = 'temporary';
            } catch (error) {
                rollbackErrors.push(error);
            }
        }
        for (let index = stages.length - 1; index >= 0; index -= 1) {
            const stage = stages[index];
            if (stage.state !== 'temporary') continue;
            try {
                await renameAssetPath(stage.temporaryPath, stage.plan.oldPath);
                stage.state = 'original';
            } catch (error) {
                rollbackErrors.push(error);
            }
        }
        return rollbackErrors;
    }

    async function uiBatchRenameFiles(path) {
        const { editablePaths, protectedPaths } = splitEditablePaths(getPathsForOperation(path));
        warnProtectedFolders('rename', protectedPaths);
        if (editablePaths.length < 2) {
            showToast('Select at least two editable assets for Batch Rename.', 'warning');
            return { paths: [], errors: [] };
        }

        const entries = editablePaths.map((entryPath) => ({
            path: normalizePath(entryPath),
            isDirectory: resolveIsDirectoryForPath(entryPath)
        }));
        const settings = await requestBatchRenameSettings(entries);
        if (!settings) return { paths: [], errors: [] };

        let plans;
        try {
            plans = createAssetBatchRenamePlans(entries, settings);
            await validateBatchRenameTargets(plans);
        } catch (error) {
            const message = String(error && error.message ? error.message : error);
            showToast(`Batch Rename failed: ${message}`, 'error');
            return { paths: [], errors: [{ message }] };
        }

        const changedPlans = plans.filter((plan) => plan.changed);
        if (changedPlans.length === 0) return { paths: plans.map((plan) => plan.oldPath), errors: [] };

        const reservedPaths = new Set([
            ...plans.map((plan) => normalizePath(plan.oldPath).toLowerCase()),
            ...plans.map((plan) => normalizePath(plan.newPath).toLowerCase())
        ]);
        const stages = changedPlans.map((plan, index) => ({
            plan,
            temporaryPath: createBatchTemporaryPath(plan, index, reservedPaths),
            state: 'original'
        }));

        try {
            for (const stage of stages) {
                await renameAssetPath(stage.plan.oldPath, stage.temporaryPath);
                stage.state = 'temporary';
            }
            for (const stage of stages) {
                await renameAssetPath(stage.temporaryPath, stage.plan.newPath);
                stage.state = 'final';
            }
        } catch (error) {
            const rollbackErrors = await rollbackBatchRename(stages);
            const message = String(error && error.message ? error.message : error);
            const rollbackSuffix = rollbackErrors.length > 0 ? ' Some items could not be restored.' : '';
            showToast(`Batch Rename failed: ${message.replace(/[. ]+$/, '')}.${rollbackSuffix}`, 'error');
            return { paths: [], errors: [{ message }, ...rollbackErrors.map((entry) => ({ message: entry.message || String(entry) }))] };
        }

        changedPlans.forEach((plan) => notifyAssetRenamed(plan.oldPath, plan.newPath));

        const browserElement = documentRef.getElementById('browser-content');
        const currentPath = browserElement && browserElement.dataset ? browserElement.dataset.currentPath : '';
        if (currentPath) await Promise.resolve(loadDirectory(currentPath));
        await Promise.resolve(refreshAssetSidebar());
        selectFile(null);
        plans.forEach((plan, index) => selectFile(plan.newPath, index > 0, false));
        showToast(`Renamed ${changedPlans.length} item(s)`, 'success');
        return { paths: plans.map((plan) => plan.newPath), errors: [] };
    }

    async function uiShowInExplorer(path) {
        const normalizedPath = normalizePath(path);
        try {
            const response = await windowRef.fetch('/api/show_in_explorer', {
                method: 'POST',
                body: JSON.stringify({ path: normalizedPath })
            });

            if (!response.ok) {
                alertUser('Failed to show in explorer: ' + await response.text());
            }
        } catch (error) {
            console.error('Error showing in explorer:', error);
            alertUser('Error: ' + error);
        }
    }

    async function uiDeleteFile(path) {
        const { editablePaths: pathsToDelete, protectedPaths } = splitEditablePaths(getPathsForOperation(path));
        warnProtectedFolders('delete', protectedPaths);
        if (pathsToDelete.length === 0) return;

        const editorModal = getEditorModal();
        const confirmed = editorModal && typeof editorModal.confirm === 'function'
            ? await editorModal.confirm(
                'Delete ' + (pathsToDelete.length > 1 ? pathsToDelete.length + ' items' : 'item'),
                'Are you sure you want to delete this?\n' + (pathsToDelete.length === 1 ? pathsToDelete[0] : ''),
                true
            )
            : false;
        if (!confirmed) return;

        try {
            for (const targetPath of pathsToDelete) {
                const res = await windowRef.fetch('/api/delete', {
                    method: 'POST',
                    body: JSON.stringify({ path: normalizePath(targetPath) })
                });
                if (!res.ok) {
                    const err = await res.text();
                    console.error('Delete failed for ' + targetPath + ': ' + err);
                } else if (/\.(?:action|actionsrc)$/i.test(targetPath)) {
                    const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
                    if (typeof EventConstructor === 'function') {
                        windowRef.dispatchEvent(new EventConstructor('edge-action-asset-changed', {
                            detail: { path: normalizePath(targetPath), type: 'deleted' }
                        }));
                    }
                }
            }

            const explorer = documentRef.getElementById('browser-content');
            if (explorer && explorer.dataset.currentPath) {
                loadDirectory(explorer.dataset.currentPath);
            }
            selectFile(null);
        } catch (error) {
            showToast('Error deleting: ' + error, 'error');
        }
    }

    async function uiMoveFile(sourcePath, targetFolderPath) {
        const { editablePaths: editablePaths, protectedPaths } = splitEditablePaths(getPathsForOperation(sourcePath));
        warnProtectedFolders('move', protectedPaths);
        const { compatiblePaths: sourcePaths, incompatiblePaths } = splitCompatiblePaths(editablePaths, targetFolderPath);
        warnIncompatiblePaths('move', targetFolderPath, incompatiblePaths);
        if (sourcePaths.length === 0) return;

        try {
            for (const src of sourcePaths) {
                const fileName = src.split('/').pop();
                const newPath = targetFolderPath.replace(/\/$/, '') + '/' + fileName;

                if (src === newPath) continue;

                try {
                    await renameAssetPath(src, newPath);
                } catch (error) {
                    console.error('Move failed for ' + src + ': ' + (error?.message || error));
                }
            }

            const browserElement = documentRef.getElementById('browser-content');
            if (browserElement && browserElement.dataset.currentPath) {
                loadDirectory(browserElement.dataset.currentPath);
            }
            if (targetFolderPath !== (browserElement && browserElement.dataset.currentPath)) {
                loadDirectory(targetFolderPath);
            }
            selectFile(null);
        } catch (error) {
            showToast('Error moving file: ' + error, 'error');
        }
    }

    function uiCopy(path) {
        const paths = getPathsForOperation(path);
        setClipboard({ paths, type: 'copy' });
        showToast('Copied ' + paths.length + ' item(s)');
        refreshAssetSelection();
    }

    function uiCut(path) {
        const { editablePaths: paths, protectedPaths } = splitEditablePaths(getPathsForOperation(path));
        warnProtectedFolders('cut', protectedPaths);
        if (paths.length === 0) return;
        setClipboard({ paths, type: 'cut' });
        showToast('Cut ' + paths.length + ' item(s)');
        refreshAssetSelection();
    }

    async function uiDuplicateFile(path) {
        const { editablePaths: sourcePaths, protectedPaths } = splitEditablePaths(getPathsForOperation(path));
        warnProtectedFolders('duplicate', protectedPaths);
        if (sourcePaths.length === 0) return { paths: [], errors: [] };

        const directoryCache = new Map();
        const duplicatedPaths = [];
        const errors = [];

        const getDirectoryState = async (parentPath) => {
            const normalizedParent = normalizePath(parentPath);
            if (directoryCache.has(normalizedParent)) return directoryCache.get(normalizedParent);

            const response = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(normalizedParent)}`);
            if (!response.ok) throw new Error(await response.text() || `Could not read ${normalizedParent}`);
            const payload = await response.json();
            const items = Array.isArray(payload && payload.items) ? payload.items : [];
            const state = {
                names: new Set(items.map((item) => String(item && item.name || ''))),
                items
            };
            directoryCache.set(normalizedParent, state);
            return state;
        };

        for (const sourceValue of sourcePaths) {
            const sourcePath = normalizePath(sourceValue);
            const slashIndex = sourcePath.lastIndexOf('/');
            const parentPath = slashIndex >= 0 ? sourcePath.slice(0, slashIndex) : '';
            const sourceName = slashIndex >= 0 ? sourcePath.slice(slashIndex + 1) : sourcePath;

            try {
                const directoryState = await getDirectoryState(parentPath);
                const sourceEntry = directoryState.items.find((item) => (
                    String(item && item.name || '').toLowerCase() === sourceName.toLowerCase()
                ));
                const isDirectory = sourceEntry
                    ? sourceEntry.isDir === true
                    : resolveIsDirectoryForPath(sourcePath);
                const duplicateName = allocateAssetDuplicateName(sourceName, directoryState.names, isDirectory);
                const destinationPath = normalizePath(`${parentPath}/${duplicateName}`);
                const response = await windowRef.fetch('/api/copy', {
                    method: 'POST',
                    body: JSON.stringify({
                        sourcePath,
                        destinationPath,
                        regenerateAssetUUIDs: true
                    })
                });
                if (!response.ok) throw new Error(await response.text() || `Could not duplicate ${sourceName}`);

                const payload = await response.json().catch(() => ({}));
                if (payload && payload.compilation && windowRef.engineRef) {
                    windowRef.engineRef.pythonAssetManifestCache = null;
                }
                directoryState.names.add(duplicateName);
                directoryState.items.push({
                    name: duplicateName,
                    path: destinationPath,
                    isDir: isDirectory
                });
                duplicatedPaths.push(destinationPath);
            } catch (error) {
                errors.push({
                    path: sourcePath,
                    message: error && error.message ? error.message : String(error)
                });
            }
        }

        const browserElement = documentRef.getElementById('browser-content');
        const currentPath = browserElement && browserElement.dataset ? browserElement.dataset.currentPath : '';
        if (currentPath) await Promise.resolve(loadDirectory(currentPath));
        refreshAssetSidebar();

        if (duplicatedPaths.length > 0) {
            selectFile(null);
            duplicatedPaths.forEach((duplicatedPath, index) => {
                selectFile(duplicatedPath, index > 0, false);
            });
            showToast(`Duplicated ${duplicatedPaths.length} item(s)`, 'success');
        }
        if (errors.length > 0) {
            showToast(`Could not duplicate ${errors.length} item(s): ${errors[0].message}`, 'error');
        }

        return { paths: duplicatedPaths, errors };
    }

    async function uiPaste(targetDir) {
        const clipboard = getClipboard();
        if (!clipboard || !clipboard.paths || clipboard.paths.length === 0) return;

        const targetDirPath = normalizePath(targetDir);
        const sourcePaths = clipboard.type === 'cut'
            ? splitEditablePaths(clipboard.paths)
            : { editablePaths: clipboard.paths, protectedPaths: [] };
        warnProtectedFolders('move', sourcePaths.protectedPaths);
        const { compatiblePaths, incompatiblePaths } = splitCompatiblePaths(sourcePaths.editablePaths, targetDirPath);
        warnIncompatiblePaths(clipboard.type === 'copy' ? 'paste' : 'move', targetDirPath, incompatiblePaths);
        if (compatiblePaths.length === 0) return;

        try {
            for (const sourcePath of compatiblePaths) {
                const fileName = sourcePath.split('/').pop();
                const destinationPath = targetDirPath + '/' + fileName;

                if (sourcePath === destinationPath) continue;

                let res;
                if (clipboard.type === 'copy') {
                    res = await windowRef.fetch('/api/copy', {
                        method: 'POST',
                        body: JSON.stringify({ sourcePath, destinationPath })
                    });
                } else {
                    try {
                        await renameAssetPath(sourcePath, destinationPath);
                        res = { ok: true };
                    } catch (error) {
                        res = {
                            ok: false,
                            text: async () => String(error?.message || error)
                        };
                    }
                }

                if (!res.ok) {
                    const err = await res.text();
                    console.error('Paste failed for ' + sourcePath + ': ' + err);
                }
            }

            if (clipboard.type === 'cut') setClipboard(null);
            loadDirectory(targetDirPath);
            refreshAssetSidebar();
        } catch (error) {
            showToast('Error during paste: ' + error, 'error');
        }
    }

    const controller = {
        uiCreateFolder,
        uiRenameFile,
        uiBatchRenameFiles,
        uiShowInExplorer,
        uiDeleteFile,
        uiMoveFile,
        uiCopy,
        uiCut,
        uiDuplicateFile,
        uiPaste,
        canPastePathsIntoTarget,
        installGlobals() {
            windowRef.uiCreateFolder = uiCreateFolder;
            windowRef.uiRenameFile = uiRenameFile;
            windowRef.uiBatchRenameFiles = uiBatchRenameFiles;
            windowRef.uiShowInExplorer = uiShowInExplorer;
            windowRef.uiDeleteFile = uiDeleteFile;
            windowRef.uiMoveFile = uiMoveFile;
            windowRef.uiCopy = uiCopy;
            windowRef.uiCut = uiCut;
            windowRef.uiDuplicateFile = uiDuplicateFile;
            windowRef.uiPaste = uiPaste;
            windowRef.canPastePathsIntoTarget = canPastePathsIntoTarget;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetFileOperationsController = controller;
    setEditorContextValue('assetFileOperationsController', controller);
    return controller;
}
