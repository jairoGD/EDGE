const STORAGE_KEY = 'EDGE_editor_prefs';
const LEGACY_THEME_KEY = 'EDGE-editor-theme';

const DEFAULT_VIEWPORT_NAVIGATION_BINDINGS = Object.freeze({
    forward: ['KeyW', 'w'],
    backward: ['KeyS', 's'],
    left: ['KeyA', 'a'],
    right: ['KeyD', 'd'],
    up: ['KeyE', 'e'],
    down: ['KeyQ', 'q']
});

function createDefaultViewportNavigationPreferences() {
    return {
        enabled: true,
        speed: 8.0,
        boostMultiplier: 2.0,
        bindings: {
            forward: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.forward],
            backward: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.backward],
            left: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.left],
            right: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.right],
            up: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.up],
            down: [...DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.down]
        }
    };
}

export const DEFAULT_EDITOR_PREFERENCES = Object.freeze({
    objectGizmoScale: 1.0,
    transformGizmoScale: 1.0,
    themePreset: 'gui',
    themeOverrides: {},
    viewportNavigation: createDefaultViewportNavigationPreferences()
});

function safeStorageGet(storage, key) {
    try {
        return storage && typeof storage.getItem === 'function' ? storage.getItem(key) : null;
    } catch (error) {
        return null;
    }
}

function safeStorageSet(storage, key, value) {
    try {
        if (storage && typeof storage.setItem === 'function') {
            storage.setItem(key, value);
        }
    } catch (error) {
        console.warn('[PreferencesStore] Failed to persist preferences.', error);
    }
}

function safeStorageRemove(storage, key) {
    try {
        if (storage && typeof storage.removeItem === 'function') {
            storage.removeItem(key);
        }
    } catch (error) {
        console.warn('[PreferencesStore] Failed to clear legacy preference key.', error);
    }
}

export function ensurePreferenceSectionCollapse(preferences) {
    if (!preferences.preferenceSectionCollapse || typeof preferences.preferenceSectionCollapse !== 'object' || Array.isArray(preferences.preferenceSectionCollapse)) {
        preferences.preferenceSectionCollapse = {};
    }
    return preferences.preferenceSectionCollapse;
}

function normalizeBindingList(value, fallback) {
    const base = Array.isArray(fallback) && fallback.length ? fallback : [];
    const source = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : []);
    const normalized = source
        .map((entry) => String(entry || '').trim())
        .filter(Boolean);

    const deduped = [];
    const seen = new Set();
    normalized.forEach((entry) => {
        const key = entry.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        deduped.push(entry);
    });

    if (deduped.length) return deduped;
    return [...base];
}

export function ensureViewportNavigationPreferences(preferences) {
    if (!preferences || typeof preferences !== 'object') return createDefaultViewportNavigationPreferences();

    const defaults = createDefaultViewportNavigationPreferences();
    const existing = preferences.viewportNavigation;
    const existingNavigation = (existing && typeof existing === 'object' && !Array.isArray(existing))
        ? existing
        : {};
    const existingBindings = (existingNavigation.bindings && typeof existingNavigation.bindings === 'object' && !Array.isArray(existingNavigation.bindings))
        ? existingNavigation.bindings
        : {};

    const navigation = {
        enabled: existingNavigation.enabled !== false,
        speed: defaults.speed,
        boostMultiplier: defaults.boostMultiplier,
        bindings: {}
    };

    const parsedSpeed = Number(existingNavigation.speed);
    navigation.speed = Number.isFinite(parsedSpeed) && parsedSpeed > 0 ? parsedSpeed : defaults.speed;

    const parsedBoost = Number(existingNavigation.boostMultiplier);
    navigation.boostMultiplier = Number.isFinite(parsedBoost) && parsedBoost > 0 ? parsedBoost : defaults.boostMultiplier;

    Object.keys(DEFAULT_VIEWPORT_NAVIGATION_BINDINGS).forEach((actionKey) => {
        navigation.bindings[actionKey] = normalizeBindingList(
            existingBindings[actionKey],
            defaults.bindings[actionKey]
        );
    });

    preferences.viewportNavigation = navigation;
    return navigation;
}

export function loadEditorPreferences(preferences = {}, options = {}) {
    const storage = options.storage || globalThis.localStorage;
    const normalizeTheme = typeof options.normalizeTheme === 'function'
        ? options.normalizeTheme
        : ((themeId) => themeId || DEFAULT_EDITOR_PREFERENCES.themePreset);

    const existing = { ...preferences };
    Object.assign(preferences, DEFAULT_EDITOR_PREFERENCES, existing);

    const savedPrefs = safeStorageGet(storage, STORAGE_KEY);
    if (savedPrefs) {
        try {
            const parsed = JSON.parse(savedPrefs);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                Object.assign(preferences, parsed);
            }
        } catch (error) {
            console.warn('[PreferencesStore] Failed to parse saved preferences.', error);
        }
    }

    if (!preferences.themeOverrides || typeof preferences.themeOverrides !== 'object' || Array.isArray(preferences.themeOverrides)) {
        preferences.themeOverrides = {};
    }

    const legacyTheme = safeStorageGet(storage, LEGACY_THEME_KEY);
    preferences.themePreset = normalizeTheme(preferences.themePreset || legacyTheme || DEFAULT_EDITOR_PREFERENCES.themePreset);
    ensurePreferenceSectionCollapse(preferences);
    ensureViewportNavigationPreferences(preferences);
    return preferences;
}

export function saveEditorPreferences(preferences, options = {}) {
    const storage = options.storage || globalThis.localStorage;
    safeStorageSet(storage, STORAGE_KEY, JSON.stringify(preferences || {}));
    safeStorageRemove(storage, LEGACY_THEME_KEY);
    if (typeof options.onAfterSave === 'function') {
        options.onAfterSave(preferences);
    }
    return preferences;
}



