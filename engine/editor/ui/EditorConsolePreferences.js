export const EDITOR_CONSOLE_AUTO_CLEAR_STORAGE_KEY = 'EDGE-editor-console:auto-clear-on-play';
export const EDITOR_CONSOLE_FILTER_STORAGE_KEY = 'EDGE-editor-console:filter';
export const EDITOR_CONSOLE_FILTER_OPTIONS = Object.freeze(['all', 'print', 'warning', 'error']);

export function normalizeEditorConsoleFilter(filter) {
    const normalized = String(filter || '').trim().toLowerCase();
    return EDITOR_CONSOLE_FILTER_OPTIONS.includes(normalized) ? normalized : 'all';
}

export function getEditorConsoleFilter(windowRef = globalThis.window) {
    if (!windowRef) return 'all';
    if (typeof windowRef.__editorConsoleFilter === 'string') {
        return normalizeEditorConsoleFilter(windowRef.__editorConsoleFilter);
    }
    let filter = 'all';
    try {
        filter = normalizeEditorConsoleFilter(windowRef.localStorage?.getItem(EDITOR_CONSOLE_FILTER_STORAGE_KEY));
    } catch (_error) {
        filter = 'all';
    }
    windowRef.__editorConsoleFilter = filter;
    return filter;
}

export function setEditorConsoleFilter(filter, windowRef = globalThis.window) {
    if (!windowRef) return 'all';
    const nextFilter = normalizeEditorConsoleFilter(filter);
    windowRef.__editorConsoleFilter = nextFilter;
    try {
        windowRef.localStorage?.setItem(EDITOR_CONSOLE_FILTER_STORAGE_KEY, nextFilter);
    } catch (_error) {
        // Keep the in-memory preference when storage is unavailable.
    }
    return nextFilter;
}

export function editorConsoleEntryMatchesFilter(entry, filter) {
    const normalizedFilter = normalizeEditorConsoleFilter(filter);
    if (normalizedFilter === 'all') return true;
    const level = String(entry && entry.level || '').trim().toLowerCase();
    if (normalizedFilter === 'error') return level === 'error';
    if (normalizedFilter === 'warning') return level === 'warn' || level === 'warning';
    return level === 'info' || level === 'log' || level === 'print' || level === 'debug';
}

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
