import { showAssetDependencyDialog } from './AssetDependencyDialog.js?v=2';
import { readPackageJsonResponse } from './PrefabPackageController.js?v=7';
import { normalizeAssetPath } from './AssetProtectedFolders.js?v=4';

export function createAssetHierarchyDeleteController(windowRef, documentRef, options = {}) {
    const showDialog = options.showDialog || showAssetDependencyDialog;
    const toast = (message, type) => windowRef.showToast?.(message, type);

    async function deleteHierarchy(assetPath) {
        const projectRoot = windowRef.projectRoot;
        if (!projectRoot) {
            toast('Open a project before deleting an asset hierarchy.', 'warning');
            return;
        }
        try {
            const response = await windowRef.fetch('/api/asset_hierarchy/preview', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ projectRoot, assetPath })
            });
            const graph = await readPackageJsonResponse(response, 'Asset hierarchy');
            showDialog(documentRef, {
                title: `Delete Hierarchy: ${graph.root}`,
                root: graph.root,
                assets: graph.assets,
                missing: graph.missing,
                description: 'Choose the files to delete. The selected asset is always included. Subfolders left empty by the deletion are also removed.',
                buttonLabel: 'Delete Selected Files',
                danger: true,
                onConfirm: async (selectedPaths) => {
                    const paths = selectedPaths.filter((path) => path !== graph.root).concat(graph.root);
                    const response = await windowRef.fetch('/api/asset_hierarchy/delete', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ projectRoot, selectedPaths: paths })
                    });
                    const { deleted, failed, removedFolders, failedFolders } = await readPackageJsonResponse(response, 'Asset hierarchy deletion');
                    const root = normalizeAssetPath(projectRoot);
                    const pathKey = /^[a-z]:|^\/\//i.test(root) ? (path) => path.toLowerCase() : (path) => path;
                    const removedPaths = new Set(removedFolders.map(folder => pathKey(`${root}/${folder}`)));
                    const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
                    if (typeof EventConstructor === 'function') {
                        for (const path of deleted.filter(path => /\.(?:action|actionsrc)$/i.test(path))) {
                            windowRef.dispatchEvent?.(new EventConstructor('edge-action-asset-changed', {
                                detail: { path: `${root}/${path}`, type: 'deleted' }
                            }));
                        }
                    }
                    let browserPath = normalizeAssetPath(documentRef.getElementById?.('browser-content')?.dataset?.currentPath);
                    while (removedPaths.has(pathKey(browserPath))) {
                        browserPath = browserPath.slice(0, browserPath.lastIndexOf('/'));
                    }
                    if (browserPath) await windowRef.loadDirectory?.(browserPath);
                    windowRef.refreshAssetSidebar?.();
                    windowRef.selectFile?.(null);
                    const folderCount = removedFolders.length;
                    const folders = folderCount ? ` and ${folderCount} empty folder${folderCount === 1 ? '' : 's'}` : '';
                    const summary = `Deleted ${deleted.length} file${deleted.length === 1 ? '' : 's'}${folders}.`;
                    const issues = [
                        failed.length && `Could not delete: ${failed.join(', ')}.`,
                        failedFolders.length && `Could not remove folders: ${failedFolders.join(', ')}.`
                    ].filter(Boolean);
                    toast([summary, ...issues].join(' '), failed.length ? 'error' : issues.length ? 'warning' : 'success');
                }
            });
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    return { deleteHierarchy };
}
