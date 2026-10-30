import { showAssetDependencyDialog } from './AssetDependencyDialog.js?v=2';
import { readPackageJsonResponse } from './PrefabPackageController.js?v=7';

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
                description: 'Choose the files to delete. The selected asset is always included.',
                buttonLabel: 'Delete Selected Files',
                danger: true,
                onConfirm: async (selectedPaths) => {
                    const paths = selectedPaths.filter((path) => path !== graph.root).concat(graph.root);
                    const failed = [];
                    let deleted = 0;
                    for (const relative of paths) {
                        const targetPath = `${projectRoot.replace(/[\\/]+$/, '')}/${relative}`;
                        try {
                            const result = await windowRef.fetch('/api/delete', {
                                method: 'POST', body: JSON.stringify({ path: targetPath })
                            });
                            if (!result.ok) {
                                failed.push(relative);
                                continue;
                            }
                            deleted += 1;
                            if (/\.(?:action|actionsrc)$/i.test(relative)) {
                                const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
                                if (typeof EventConstructor === 'function') {
                                    windowRef.dispatchEvent?.(new EventConstructor('edge-action-asset-changed', {
                                        detail: { path: targetPath, type: 'deleted' }
                                    }));
                                }
                            }
                        } catch {
                            failed.push(relative);
                        }
                    }
                    const browserPath = documentRef.getElementById?.('browser-content')?.dataset?.currentPath;
                    if (browserPath) await windowRef.loadDirectory?.(browserPath);
                    windowRef.refreshAssetSidebar?.();
                    windowRef.selectFile?.(null);
                    if (failed.length) {
                        toast(`Deleted ${deleted} files. Failed: ${failed.join(', ')}`, 'error');
                    } else {
                        toast(`Deleted ${deleted} files from the asset hierarchy.`, 'success');
                    }
                }
            });
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    return { deleteHierarchy };
}
