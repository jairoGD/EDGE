import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createAssetBrowserController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__assetBrowserController) return windowRef.__assetBrowserController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const setSelectedFilePaths = (value) => {
        if (typeof options.setSelectedFilePaths === 'function') return options.setSelectedFilePaths(value);
        return value;
    };
    const getSelectedFilePath = () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null);
    const setSelectedFilePath = (value) => {
        if (typeof options.setSelectedFilePath === 'function') return options.setSelectedFilePath(value);
        return value;
    };
    const getLastSelectedFilePath = () => (typeof options.getLastSelectedFilePath === 'function' ? options.getLastSelectedFilePath() : null);
    const setLastSelectedFilePath = (value) => {
        if (typeof options.setLastSelectedFilePath === 'function') return options.setLastSelectedFilePath(value);
        return value;
    };

    function clearObjectSelection() {
        if (typeof options.clearObjectSelection === 'function') options.clearObjectSelection();
    }

    function clearGizmoTarget() {
        if (typeof options.clearGizmoTarget === 'function') {
            options.clearGizmoTarget();
        } else if (windowRef.updateGizmoWithTarget) {
            windowRef.updateGizmoWithTarget(null);
        }
    }

    function refreshOutliner() {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
    }

    function refreshInspector() {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
    }

    function getLockedInspectorUUID() {
        return typeof options.getLockedInspectorUUID === 'function'
            ? options.getLockedInspectorUUID()
            : windowRef.lockedInspectorUUID;
    }

    function normalizePath(path) {
        if (!path) return path;
        return String(path).replace(/\\/g, '/').replace(/\/+$|\/+$/g, '');
    }

    function relativizePath(path) {
        const projectRoot = getProjectRoot();
        if (!path || !projectRoot) return path;

        const root = normalizePath(projectRoot).toLowerCase();
        const normalizedPath = normalizePath(path);
        if (!normalizedPath) return normalizedPath;

        if (normalizedPath.toLowerCase().startsWith(root)) {
            let relativePath = normalizedPath.substring(root.length);
            if (!relativePath.startsWith('/')) relativePath = '/' + relativePath;
            return relativePath;
        }

        return normalizedPath;
    }

    function absolutizePath(path) {
        const projectRoot = getProjectRoot();
        if (!path || !projectRoot) return path;

        let normalizedPath = normalizePath(path);
        if (!normalizedPath) return normalizedPath;

        if (/^[a-zA-Z]:/.test(normalizedPath) || normalizedPath.startsWith('//')) {
            if (normalizedPath.startsWith('//')) return '/' + normalizedPath;
            return normalizedPath;
        }

        const root = normalizePath(projectRoot).replace(/\/$/, '');
        if (!normalizedPath.startsWith('/')) normalizedPath = '/' + normalizedPath;
        return (root + normalizedPath).replace(/\/+/g, '/');
    }

    function isAssetBrowserHidden(name, path, isDir) {
        const rawName = String(name || '').trim();
        const fromPath = String(path || '').replace(/\\/g, '/').split('/').pop().trim();
        const normalizedName = (rawName || fromPath).toLowerCase();

        if (!normalizedName) return false;
        if (normalizedName.startsWith('.')) return true;
        if (normalizedName === 'projectdata.vv') return true;
        if (normalizedName === 'gamecontroller.json') return true;
        if (normalizedName === '.project.gui') return true;
        if (isDir && ['node_modules', '.git', 'engine', '.gemini'].includes(normalizedName)) return true;
        return false;
    }

    function refreshAssetSelection() {
        const selectedFilePaths = getSelectedFilePaths();
        documentRef.querySelectorAll('.file-item, .tree-item, .tree-item-file').forEach((item) => {
            const itemPath = item.getAttribute('data-path');
            if (selectedFilePaths.includes(itemPath)) {
                item.classList.add('selected');
            } else {
                item.classList.remove('selected');
            }
        });
    }

    function selectFile(path, ctrl = false, shift = false) {
        const normalizedPath = path ? normalizePath(path) : null;

        if (!normalizedPath) {
            setSelectedFilePaths([]);
            setSelectedFilePath(null);
            setLastSelectedFilePath(null);
        } else if (shift && getLastSelectedFilePath()) {
            const browserElement = documentRef.getElementById('browser-content');
            if (browserElement) {
                const items = Array.from(browserElement.querySelectorAll('.file-item'));
                const paths = items.map((item) => item.getAttribute('data-path'));
                const startIdx = paths.indexOf(getLastSelectedFilePath());
                const endIdx = paths.indexOf(normalizedPath);

                if (startIdx > -1 && endIdx > -1) {
                    const min = Math.min(startIdx, endIdx);
                    const max = Math.max(startIdx, endIdx);
                    const range = paths.slice(min, max + 1);

                    if (ctrl) {
                        setSelectedFilePaths(Array.from(new Set([...getSelectedFilePaths(), ...range])));
                    } else {
                        setSelectedFilePaths(range);
                    }
                }
            }
            setSelectedFilePath(normalizedPath);
        } else if (ctrl) {
            const selectedFilePaths = [...getSelectedFilePaths()];
            const index = selectedFilePaths.indexOf(normalizedPath);
            if (index > -1) {
                selectedFilePaths.splice(index, 1);
                setSelectedFilePaths(selectedFilePaths);
                if (getSelectedFilePath() === normalizedPath) {
                    setSelectedFilePath(selectedFilePaths.length > 0 ? selectedFilePaths[selectedFilePaths.length - 1] : null);
                }
            } else {
                selectedFilePaths.push(normalizedPath);
                setSelectedFilePaths(selectedFilePaths);
                setSelectedFilePath(normalizedPath);
            }
            setLastSelectedFilePath(normalizedPath);
        } else {
            setSelectedFilePaths([normalizedPath]);
            setSelectedFilePath(normalizedPath);
            setLastSelectedFilePath(normalizedPath);
        }

        if (getSelectedFilePaths().length > 0) {
            clearObjectSelection();
            clearGizmoTarget();
        }

        refreshOutliner();
        if (!getLockedInspectorUUID()) refreshInspector();
        refreshAssetSelection();
    }

    const controller = {
        normalizePath,
        relativizePath,
        absolutizePath,
        isAssetBrowserHidden,
        refreshAssetSelection,
        selectFile,
        installGlobals() {
            windowRef.normalizePath = normalizePath;
            windowRef.relativizePath = relativizePath;
            windowRef.absolutizePath = absolutizePath;
            windowRef.isAssetBrowserHidden = isAssetBrowserHidden;
            windowRef.selectFile = selectFile;
            windowRef.refreshAssetSelection = refreshAssetSelection;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetBrowserController = controller;
    setEditorContextValue('assetBrowserController', controller);
    return controller;
}



