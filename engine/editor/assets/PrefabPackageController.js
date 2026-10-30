import { showAssetDependencyDialog } from './AssetDependencyDialog.js?v=2';

export async function readPackageJsonResponse(response, service = 'Prefab package') {
    const contentType = response.headers?.get?.('content-type') || '';
    if (response.status === 404 || contentType.toLowerCase().includes('text/html')) {
        throw new Error(`${service} service is unavailable. Restart EDGE (or its local server) and try again.`);
    }
    let result;
    try {
        result = await response.json();
    } catch {
        throw new Error(`${service} service returned an invalid response (${response.status}).`);
    }
    if (!response.ok) throw new Error(result.error || `${service} request failed (${response.status}).`);
    return result;
}

export function resolvePackageOutputPath(selection, fallbackName) {
    if (!selection || typeof selection !== 'object') return '';
    let directory = String(selection.path || '').trim().replace(/\\/g, '/').replace(/\/+$/g, '');
    if (/\.package$/i.test(directory)) directory = directory.slice(0, directory.lastIndexOf('/'));
    if (!directory) return '';
    const name = String(selection.fileName || fallbackName || 'Prefab')
        .replace(/\.package$/i, '')
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
        .replace(/[. ]+$/g, '') || 'Prefab';
    return `${directory}/${name}.package`;
}

export function getDroppedPackageFiles(dataTransfer) {
    const files = Array.from(dataTransfer?.files || []);
    if (!files.length || files.some((file) => !/\.package$/i.test(String(file.name || '')))) return [];
    return files;
}

export function createPrefabPackageController(windowRef, documentRef) {
    const requestJson = async (route, payload) => {
        const response = await windowRef.fetch(route, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        return readPackageJsonResponse(response);
    };
    const toast = (message, type) => windowRef.showToast?.(message, type);

    async function exportPrefab(prefabPath) {
        try {
            const projectRoot = windowRef.projectRoot;
            await windowRef.saveGameControllerData?.({ silentToast: true });
            const graph = await requestJson('/api/prefab_package/preview', { projectRoot, prefabPath });
            showAssetDependencyDialog(documentRef, {
                title: `Export ${graph.root}`,
                root: graph.root,
                assets: graph.assets,
                missing: graph.missing,
                description: 'Choose the assets to include. The prefab is always included.',
                buttonLabel: 'Export .package',
                onConfirm: async (selectedPaths) => {
                    if (typeof windowRef.showPicker !== 'function') {
                        throw new Error('The EDGE file explorer is unavailable.');
                    }
                    const defaultName = graph.root.split('/').pop().replace(/\.prefab$/i, '');
                    windowRef.showPicker('Save Prefab Package (.package)', projectRoot,
                        async (selection) => {
                            const outputPath = resolvePackageOutputPath(selection, defaultName);
                            if (!outputPath) return;
                            const save = async (overwrite) => windowRef.fetch('/api/prefab_package/export', {
                                method: 'POST', headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ projectRoot, prefabPath, selectedPaths, outputPath, overwrite })
                            });
                            try {
                                let response = await save(false);
                                if (response.status === 409) {
                                    const confirmed = await windowRef.EditorModal?.confirm?.(
                                        'Replace package?', `${outputPath} already exists. Replace it?`, true
                                    );
                                    if (!confirmed) return;
                                    response = await save(true);
                                }
                                await readPackageJsonResponse(response);
                                toast(`Prefab package saved: ${outputPath}`, 'success');
                            } catch (error) {
                                toast(error.message, 'error');
                            }
                        }, ['.package'], {
                            confirmLabel: 'Save Package',
                            fileName: { label: 'Package Name', placeholder: 'Prefab', value: defaultName,
                                extension: '.package', syncWithSelection: true }
                        });
                }
            });
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    async function importPackageFile(file) {
        if (!windowRef.projectRoot) {
            toast('Open a project before importing a prefab package.', 'warning');
            return;
        }
        try {
            const projectRoot = windowRef.projectRoot;
            const bytes = await file.arrayBuffer();
            const base = `?projectRoot=${encodeURIComponent(projectRoot)}`;
            const inspectResponse = await windowRef.fetch(`/api/prefab_package/inspect${base}`, {
                method: 'POST', body: bytes
            });
            const info = await readPackageJsonResponse(inspectResponse);
            if (info.inputMappingCount > 0) {
                await windowRef.saveGameControllerData?.({ silentToast: true });
            }
            if (info.conflicts.length) {
                const confirmed = await windowRef.EditorModal?.confirm?.(
                    'Replace existing assets?',
                    `${info.conflicts.length} asset(s) already exist and will be replaced:\n${info.conflicts.join('\n')}`,
                    true
                );
                if (!confirmed) return;
            }
            const response = await windowRef.fetch(`/api/prefab_package/import${base}&overwrite=${info.conflicts.length > 0}`, {
                method: 'POST', body: bytes
            });
            const result = await readPackageJsonResponse(response);
            if (result.inputMappingsAdded > 0) {
                await windowRef.loadGameControllerData?.();
            }
            await windowRef.loadDirectory?.(`${projectRoot}/prefabs`);
            windowRef.refreshAssetSidebar?.();
            toast(`Imported ${result.assets.length} assets and ${result.inputMappingsAdded || 0} new Input Mappings from ${file.name}.`, 'success');
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    function installDropImport() {
        if (typeof windowRef.addEventListener !== 'function') return;
        windowRef.addEventListener('dragover', (event) => {
            const types = Array.from(event.dataTransfer?.types || []);
            if (!types.includes('Files')) return;
            event.preventDefault();
            if (getDroppedPackageFiles(event.dataTransfer).length) {
                event.dataTransfer.dropEffect = 'copy';
            }
        }, true);
        windowRef.addEventListener('drop', async (event) => {
            const files = getDroppedPackageFiles(event.dataTransfer);
            if (!files.length) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            for (const file of files) await importPackageFile(file);
        }, true);
    }

    return { exportPrefab, importPackageFile, installDropImport };
}
