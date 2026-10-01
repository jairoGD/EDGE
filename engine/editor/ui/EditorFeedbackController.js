import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const DEFAULT_UI_ICONS = Object.freeze({
    app: '&#x1F3AE;',
    openProject: '&#x1F4C2;',
    disk: '&#x1F4BE;',
    folder: '&#x1F4C1;',
    file: '&#x1F4C4;',
    camera: '&#x1F4F7;',
    light: '&#x1F4A1;',
    object: '&#x1F4E6;',
    lock: '&#x1F512;',
    material: '&#x1F3A8;',
    scene: '&#x1F3AC;',
    prefab: '&#x1F4E6;',
    mesh: '&#x25A6;',
    bone: '&#x2699;'
});

const TOAST_ICONS = Object.freeze({
    success: '&#9888;',
    error: '&#10006;',
    warning: '&#9888;',
    info: '&#9432;'
});

export function createEditorFeedbackController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorFeedbackController) return windowRef.__editorFeedbackController;

    const uiIcons = Object.freeze({
        ...DEFAULT_UI_ICONS,
        ...(options.icons || {})
    });

    function uiIcon(name) {
        return windowRef.UI_ICONS[name] || windowRef.UI_ICONS.file;
    }

    function warnBrokenIconPlaceholders() {
        if (!documentRef.body) return;

        const walker = documentRef.createTreeWalker(documentRef.body, NodeFilter.SHOW_TEXT);
        let node = null;
        while ((node = walker.nextNode())) {
            if (!node.nodeValue || !node.nodeValue.includes('??')) continue;
            const parent = node.parentElement;
            if (!parent) continue;
            if (parent.closest('script, style, noscript, template')) continue;
            if (parent.closest('[hidden], [aria-hidden="true"]')) continue;
            const style = windowRef.getComputedStyle(parent);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            console.warn('[UI Icons] Unresolved placeholder "??" found in visible text node.', node.nodeValue.trim());
            return;
        }
    }

    function showToast(message, type = 'success', duration = 2000) {
        const container = documentRef.getElementById('toast-container');
        if (!container) return;

        const toast = documentRef.createElement('div');
        toast.className = `toast ${type}`;

        const icon = TOAST_ICONS[type] || TOAST_ICONS.info;
        const iconElement = documentRef.createElement('span');
        iconElement.className = 'toast-icon';
        iconElement.setAttribute('aria-hidden', 'true');
        iconElement.innerHTML = icon;
        iconElement.style.minWidth = '1.1em';
        iconElement.style.fontWeight = '700';
        iconElement.style.textAlign = 'center';
        iconElement.style.lineHeight = '1';

        const messageElement = documentRef.createElement('span');
        messageElement.textContent = message;

        toast.appendChild(iconElement);
        toast.appendChild(messageElement);
        container.appendChild(toast);

        windowRef.setTimeout(() => {
            toast.style.animation = 'slideOut 0.3s ease-in';
            windowRef.setTimeout(() => {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 300);
        }, duration);
    }

    function showProgressToast(message = 'Compiling Python scripts...') {
        const container = documentRef.getElementById('toast-container');
        if (!container) return { setProgress() {}, close() {} };

        const toast = documentRef.createElement('div');
        toast.className = 'toast info toast-progress';
        toast.setAttribute('role', 'status');

        const iconElement = documentRef.createElement('span');
        iconElement.className = 'toast-icon';
        iconElement.setAttribute('aria-hidden', 'true');
        iconElement.innerHTML = TOAST_ICONS.info;

        const body = documentRef.createElement('div');
        body.className = 'toast-progress-body';
        const label = documentRef.createElement('span');
        label.textContent = message;
        const track = documentRef.createElement('div');
        track.className = 'toast-progress-track';
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', '0');
        const fill = documentRef.createElement('div');
        fill.className = 'toast-progress-fill';
        track.appendChild(fill);
        body.appendChild(label);
        body.appendChild(track);
        toast.appendChild(iconElement);
        toast.appendChild(body);
        container.appendChild(toast);

        return {
            setProgress(percent, text = message) {
                const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
                label.textContent = text;
                fill.style.width = `${value}%`;
                track.setAttribute('aria-valuenow', String(value));
            },
            close() {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }
        };
    }

    function installGlobals() {
        windowRef.UI_ICONS = uiIcons;
        windowRef.uiIcon = uiIcon;
        windowRef.warnBrokenIconPlaceholders = warnBrokenIconPlaceholders;
        windowRef.showToast = showToast;
        windowRef.showProgressToast = showProgressToast;
    }

    function installListeners() {
        if (windowRef.__editorFeedbackReadyHookInstalled) return;

        const runWarn = () => {
            if (typeof windowRef.warnBrokenIconPlaceholders === 'function') {
                windowRef.warnBrokenIconPlaceholders();
            }
        };

        if (documentRef.readyState === 'loading') {
            documentRef.addEventListener('DOMContentLoaded', runWarn, { once: true });
        } else {
            runWarn();
        }

        windowRef.__editorFeedbackReadyHookInstalled = true;
    }

    const controller = {
        uiIcon,
        warnBrokenIconPlaceholders,
        showToast,
        showProgressToast,
        installGlobals,
        installListeners
    };

    installGlobals();
    installListeners();

    windowRef.__editorFeedbackController = controller;
    setEditorContextValue('editorFeedbackController', controller);
    return controller;
}
