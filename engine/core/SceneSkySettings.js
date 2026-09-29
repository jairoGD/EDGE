export function createDefaultSceneSkySettings() {
    return { enabled: false, overrideBackground: false };
}

export function normalizeSceneSkySettings(source = {}) {
    const value = source && typeof source === 'object' ? source : {};
    return {
        enabled: value.enabled === true,
        overrideBackground: value.overrideBackground === true
    };
}
