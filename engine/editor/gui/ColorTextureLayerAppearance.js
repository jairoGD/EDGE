function cloneValue(value) {
    if (value === undefined || value === null) return value;
    if (typeof globalThis.structuredClone === 'function') {
        return globalThis.structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
}

export function copyColorTextureLayerAppearance(layers = []) {
    return cloneValue(Array.isArray(layers) ? layers : []);
}

export function pasteColorTextureLayerAppearance(copiedLayers = []) {
    return cloneValue(Array.isArray(copiedLayers) ? copiedLayers : []);
}
