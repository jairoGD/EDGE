const { contextBridge, clipboard, ipcRenderer } = require('electron');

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
    setDisplayMode: (mode) => ipcRenderer.invoke('edge-host:set-display-mode', mode),
    versions: {
        chrome: process.versions.chrome,
        electron: process.versions.electron,
        node: process.versions.node
    },
    readClipboardImagePngDataUrl
});

