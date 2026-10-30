import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    getAssetProjectRoot,
    isRequiredProjectRootFolder
} from './AssetProtectedFolders.js?v=4';
import { createPrefabPackageController } from './PrefabPackageController.js?v=7';
import { createAssetHierarchyDeleteController } from './AssetHierarchyDeleteController.js?v=2';

export function createAssetContextMenuController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__assetContextMenuController) return windowRef.__assetContextMenuController;
    const packageController = createPrefabPackageController(windowRef, windowRef.document || globalThis.document);
    const hierarchyDeleteController = createAssetHierarchyDeleteController(windowRef, windowRef.document || globalThis.document);
    packageController.installDropImport();

    const normalizePath = (...args) => (typeof options.normalizePath === 'function'
        ? options.normalizePath(...args)
        : args[0]);

    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function'
        ? options.getSelectedFilePaths()
        : []);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function'
        ? options.getProjectRoot()
        : getAssetProjectRoot(windowRef));

    const selectFile = (...args) => {
        if (typeof options.selectFile === 'function') return options.selectFile(...args);
        if (typeof windowRef.selectFile === 'function') return windowRef.selectFile(...args);
        return null;
    };

    const showContextMenu = (event, items) => {
        if (typeof options.showContextMenu === 'function') return options.showContextMenu(event, items);
        if (typeof windowRef.showContextMenu === 'function') return windowRef.showContextMenu(event, items);
        return null;
    };

    function openScriptEditor(path) {
        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
            windowRef.layoutMgr.openPanel('scripteditor');
        }
        if (typeof windowRef.uiScriptEditorLoad === 'function') {
            windowRef.uiScriptEditorLoad(path);
        }
    }

    async function compilePythonScript(path) {
        try {
            const response = await windowRef.fetch('/api/python/compile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path })
            });
            const result = await response.json();
            const ok = response.ok && result.status === 'compiled';
            if (typeof windowRef.showToast === 'function') {
                windowRef.showToast(ok ? 'Python script compiled.' : (result.error || 'Python compilation failed.'), ok ? 'success' : 'error');
            }
            if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
        } catch (error) {
            if (typeof windowRef.showToast === 'function') windowRef.showToast(error.message, 'error');
        }
    }

    function openDatabaseEditor(path) {
        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
            windowRef.layoutMgr.openPanel('databaseeditor', {
                fixedTitle: 'Data Base Editor'
            });
        }
        if (typeof windowRef.uiDatabaseEditorLoad === 'function') {
            windowRef.uiDatabaseEditorLoad(path);
        }
    }

    function openDialogueEditor(path) {
        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
            windowRef.layoutMgr.openPanel('dialogueeditor', {
                fixedTitle: 'Dialogue Editor'
            });
        }
        if (typeof windowRef.uiDialogueEditorLoad === 'function') {
            windowRef.uiDialogueEditorLoad(path);
        }
    }

    function showFileContextMenu(event, path, name, isDir) {
        if (!event) return;
        event.preventDefault();
        event.stopPropagation();

        const normalizedPath = normalizePath(path);
        if (!normalizedPath) return;

        const selectedPaths = getSelectedFilePaths();
        const normalizedSelectedPaths = Array.isArray(selectedPaths) ? selectedPaths : [];
        if (!normalizedSelectedPaths.includes(normalizedPath)) {
            selectFile(normalizedPath);
        }
        const operationPaths = normalizedSelectedPaths.includes(normalizedPath) ? normalizedSelectedPaths : [normalizedPath];
        const isMultiSelection = operationPaths.length > 1;
        const itemLabelSuffix = isMultiSelection ? ` ${operationPaths.length} Items` : '';

        const safeName = String(name || '');
        const isProtectedDefaultFolder = !!isDir && isRequiredProjectRootFolder(
            normalizedPath,
            getAssetProjectRoot(windowRef, getProjectRoot())
        );
        const menuItems = [
            { label: `Copy${itemLabelSuffix}`, action: () => windowRef.uiCopy && windowRef.uiCopy(normalizedPath) },
            { label: `Duplicate${itemLabelSuffix}`, action: () => windowRef.uiDuplicateFile && windowRef.uiDuplicateFile(normalizedPath) }
        ];

        if (!isMultiSelection) {
            menuItems.push({ label: 'Show in Explorer', action: () => windowRef.uiShowInExplorer && windowRef.uiShowInExplorer(normalizedPath) });
        }

        const lowerName = safeName.toLowerCase();
        const canReimport = !isDir
            && !isMultiSelection
            && (lowerName.endsWith('.model') || lowerName.endsWith('.action'));
        if (canReimport) {
            menuItems.push({ separator: true });
            menuItems.push({
                label: 'Reimport',
                action: () => windowRef.uiReimportAsset && windowRef.uiReimportAsset(normalizedPath)
            });
        }

        if (!isProtectedDefaultFolder) {
            menuItems.unshift({ label: `Cut${itemLabelSuffix}`, action: () => windowRef.uiCut && windowRef.uiCut(normalizedPath) });
        }

        if (!isMultiSelection && safeName.endsWith('.prefab')) {
            menuItems.push({ separator: true });
            menuItems.push({ label: 'Edit Prefab', action: () => windowRef.uiEditPrefab && windowRef.uiEditPrefab(normalizedPath) });
            menuItems.push({ label: 'Export as Package...', action: () => packageController.exportPrefab(normalizedPath) });
        } else if (!isMultiSelection && (safeName.endsWith('.js') || safeName.endsWith('.py'))) {
            menuItems.push({ separator: true });
            menuItems.push({ label: 'Edit', action: () => openScriptEditor(normalizedPath) });
            if (safeName.endsWith('.py')) {
                menuItems.push({ label: 'Recompile Python', action: () => compilePythonScript(normalizedPath) });
            }
        } else if (!isMultiSelection && safeName.endsWith('.db')) {
            menuItems.push({ separator: true });
            menuItems.push({ label: 'Edit Data Base', action: () => openDatabaseEditor(normalizedPath) });
        } else if (!isMultiSelection && safeName.endsWith('.dialogue')) {
            menuItems.push({ separator: true });
            menuItems.push({ label: 'Edit Dialogue', action: () => openDialogueEditor(normalizedPath) });
        }

        if (!isProtectedDefaultFolder) {
            menuItems.push({ separator: true });
            menuItems.push({ label: 'Rename', action: () => windowRef.uiRenameFile && windowRef.uiRenameFile(normalizedPath, { isDir: !!isDir }) });
            if (isMultiSelection) {
                menuItems.push({ label: 'Batch Rename', action: () => windowRef.uiBatchRenameFiles && windowRef.uiBatchRenameFiles(normalizedPath) });
            }
            if (!isDir && !isMultiSelection) {
                menuItems.push({ label: 'Delete Hierarchy...', action: () => hierarchyDeleteController.deleteHierarchy(normalizedPath) });
            }
            menuItems.push({ label: `Delete${itemLabelSuffix}`, action: () => windowRef.uiDeleteFile && windowRef.uiDeleteFile(normalizedPath) });
        }

        showContextMenu(event, menuItems);
    }

    const controller = {
        showFileContextMenu,
        installGlobals() {
            windowRef.showFileContextMenu = showFileContextMenu;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetContextMenuController = controller;
    setEditorContextValue('assetContextMenuController', controller);
    return controller;
}
