export const EDITOR_CONSOLE_AUTO_CLEAR_STORAGE_KEY = 'EDGE-editor-console:auto-clear-on-play';

export function getEditorConsoleAutoClearOnPlay(windowRef = globalThis.window) {
    if (!windowRef) return false;
    if (typeof windowRef.__editorConsoleAutoClearOnPlay === 'boolean') {
        return windowRef.__editorConsoleAutoClearOnPlay;
    }
    let enabled = false;
    try {
        enabled = windowRef.localStorage?.getItem(EDITOR_CONSOLE_AUTO_CLEAR_STORAGE_KEY) === 'true';
    } catch (_error) {
        enabled = false;
    }
    windowRef.__editorConsoleAutoClearOnPlay = enabled;
    return enabled;
}

export function setEditorConsoleAutoClearOnPlay(enabled, windowRef = globalThis.window) {
    if (!windowRef) return false;
    const nextValue = !!enabled;
    windowRef.__editorConsoleAutoClearOnPlay = nextValue;
    try {
        windowRef.localStorage?.setItem(EDITOR_CONSOLE_AUTO_CLEAR_STORAGE_KEY, nextValue ? 'true' : 'false');
    } catch (_error) {
        // Keep the in-memory preference when storage is unavailable.
    }
    return nextValue;
}

export function clearEditorConsoleOnPlay(windowRef = globalThis.window) {
    if (!windowRef || !getEditorConsoleAutoClearOnPlay(windowRef)) return false;
    if (typeof windowRef.clearEditorConsoleEntries === 'function') {
        windowRef.clearEditorConsoleEntries();
        return true;
    }
    const store = windowRef.__editorConsoleStore;
    if (!store || !Array.isArray(store.entries)) return false;
    store.entries.length = 0;
    if (typeof windowRef.__renderEditorConsolePanel === 'function') {
        windowRef.__renderEditorConsolePanel();
    }
    if (typeof windowRef.dispatchEvent === 'function' && typeof globalThis.CustomEvent === 'function') {
        windowRef.dispatchEvent(new CustomEvent('editor-console-updated'));
    }
    return true;
}
