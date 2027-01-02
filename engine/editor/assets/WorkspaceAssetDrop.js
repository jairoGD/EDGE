import { getDroppedPackageFiles } from './PrefabPackageController.js?v=7';

export function dataTransferHasExternalFiles(dataTransfer) {
    return !!dataTransfer && (
        dataTransfer.files?.length > 0
        || Array.from(dataTransfer.items || []).some(item => item.kind === 'file')
        || Array.from(dataTransfer.types || []).some(type => type.toLowerCase() === 'files')
    );
}

export function installWorkspaceAssetDrop(windowRef, documentRef, importFiles) {
    function isWorkspaceFileDrop(event) {
        if (!dataTransferHasExternalFiles(event.dataTransfer) || getDroppedPackageFiles(event.dataTransfer).length) return false;
        const browserContent = documentRef.getElementById('browser-content');
        return !browserContent?.ondrop || !event.composedPath().includes(browserContent);
    }

    windowRef.addEventListener('dragover', event => {
        if (!isWorkspaceFileDrop(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        event.dataTransfer.dropEffect = 'copy';
    }, true);

    windowRef.addEventListener('drop', event => {
        if (!isWorkspaceFileDrop(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        return importFiles(event);
    }, true);
}
