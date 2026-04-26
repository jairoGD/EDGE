const editorContext = {
    engine: null,
    layoutMgr: null,
    history: null,
    projectRoot: null,
    preferences: null
};

export function initializeEditorContext(seed = {}) {
    Object.assign(editorContext, seed || {});
    return editorContext;
}

export function getEditorContext() {
    return editorContext;
}

export function getEditorContextValue(key) {
    return editorContext[key];
}

export function setEditorContextValue(key, value) {
    editorContext[key] = value;
    return value;
}

export function setEditorContextValues(values = {}) {
    Object.assign(editorContext, values || {});
    return editorContext;
}
