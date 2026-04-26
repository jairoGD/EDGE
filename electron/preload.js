const { contextBridge, clipboard } = require('electron');

function readClipboardImagePngDataUrl() {
    try {
        if (!clipboard || typeof clipboard.readImage !== 'function') return '';
        const image = clipboard.readImage();
        if (!image || image.isEmpty()) return '';
        return image.toDataURL();
    } catch (_error) {
        return '';
    }
}

contextBridge.exposeInMainWorld('edgeHost', {
    platform: process.platform,
    versions: {
        chrome: process.versions.chrome,
        electron: process.versions.electron,
        node: process.versions.node
    },
    readClipboardImagePngDataUrl
});

