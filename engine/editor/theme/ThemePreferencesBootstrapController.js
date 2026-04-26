import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createThemePreferencesBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__themePreferencesBootstrapController) return windowRef.__themePreferencesBootstrapController;

    const getEditorContextRef = options.getEditorContext || null;
    const getEditorThemePresetsRef = options.getEditorThemePresets || null;
    const getEditorThemeFieldsRef = options.getEditorThemeFields || null;
    const resolveEditorThemeStateRef = options.resolveEditorThemeState || null;
    const applyEditorThemeRef = options.applyEditorTheme || null;
    const setEditorThemePresetRef = options.setEditorThemePreset || null;
    const setEditorThemeColorRef = options.setEditorThemeColor || null;
    const clearEditorThemeColorOverrideRef = options.clearEditorThemeColorOverride || null;
    const resetEditorThemeOverridesRef = options.resetEditorThemeOverrides || null;
    const loadEditorPreferencesRef = options.loadEditorPreferences || null;
    const saveEditorPreferencesRef = options.saveEditorPreferences || null;
    const normalizeEditorThemeRef = options.normalizeEditorTheme || null;

    if (!getEditorContextRef
        || !getEditorThemePresetsRef
        || !getEditorThemeFieldsRef
        || !resolveEditorThemeStateRef
        || !applyEditorThemeRef
        || !setEditorThemePresetRef
        || !setEditorThemeColorRef
        || !clearEditorThemeColorOverrideRef
        || !resetEditorThemeOverridesRef
        || !loadEditorPreferencesRef
        || !saveEditorPreferencesRef
        || !normalizeEditorThemeRef) {
        return null;
    }

    windowRef.getEditorContext = function () {
        return getEditorContextRef();
    };

    windowRef.getEditorThemePresets = function () {
        return getEditorThemePresetsRef();
    };

    windowRef.getEditorThemeFields = function () {
        return getEditorThemeFieldsRef();
    };

    windowRef.resolveEditorThemeState = function () {
        return resolveEditorThemeStateRef(windowRef.editorPreferences || {});
    };

    windowRef.getEditorTheme = function () {
        return windowRef.resolveEditorThemeState().presetId;
    };

    windowRef.applyEditorTheme = function (themeId = null, opts = {}) {
        return applyEditorThemeRef(windowRef.editorPreferences || {}, {
            themeId,
            resetOverrides: !!opts.resetOverrides,
            save: opts.save !== false,
            savePreferences: () => windowRef.saveEditorPreferences && windowRef.saveEditorPreferences()
        });
    };

    windowRef.setEditorThemePreset = function (themeId, opts = {}) {
        return setEditorThemePresetRef(windowRef.editorPreferences || {}, themeId, {
            save: opts.save !== false,
            resetOverrides: !!opts.resetOverrides,
            savePreferences: () => windowRef.saveEditorPreferences && windowRef.saveEditorPreferences()
        });
    };

    windowRef.setEditorThemeColor = function (fieldKey, value, opts = {}) {
        return setEditorThemeColorRef(windowRef.editorPreferences || {}, fieldKey, value, {
            save: opts.save !== false,
            savePreferences: () => windowRef.saveEditorPreferences && windowRef.saveEditorPreferences()
        });
    };

    windowRef.clearEditorThemeColorOverride = function (fieldKey, opts = {}) {
        return clearEditorThemeColorOverrideRef(windowRef.editorPreferences || {}, fieldKey, {
            save: opts.save !== false,
            savePreferences: () => windowRef.saveEditorPreferences && windowRef.saveEditorPreferences()
        });
    };

    windowRef.resetEditorThemeOverrides = function (opts = {}) {
        return resetEditorThemeOverridesRef(windowRef.editorPreferences || {}, {
            save: opts.save !== false,
            savePreferences: () => windowRef.saveEditorPreferences && windowRef.saveEditorPreferences()
        });
    };

    windowRef.editorPreferences = windowRef.editorPreferences || {};
    loadEditorPreferencesRef(windowRef.editorPreferences, { normalizeTheme: normalizeEditorThemeRef });
    setEditorContextValue('preferences', windowRef.editorPreferences);

    windowRef.applyGlobalGizmoScale = function () {
        const prefs = windowRef.editorPreferences || {};
        windowRef.GIZMO_SCALE_FACTOR = (prefs.transformGizmoScale || 1.0);
        windowRef.GIZMO_VISUAL_SCALE = (prefs.objectGizmoScale || 1.0);

        if (windowRef.engineRef && windowRef.engineRef.scene) {
            windowRef.engineRef.scene.traverse((node) => {
                if (node.userData && node.userData.isHelper && typeof node.update === 'function') {
                    node.update();
                }
            });
        }
    };

    windowRef.saveEditorPreferences = function () {
        saveEditorPreferencesRef(windowRef.editorPreferences, {
            onAfterSave: () => {
                if (typeof windowRef.applyGlobalGizmoScale === 'function') {
                    windowRef.applyGlobalGizmoScale();
                }
            }
        });
    };

    windowRef.applyGlobalGizmoScale();
    windowRef.applyEditorTheme(null, { save: false });

    const controller = {
        applyGlobalGizmoScale: () => windowRef.applyGlobalGizmoScale(),
        saveEditorPreferences: () => windowRef.saveEditorPreferences()
    };

    windowRef.__themePreferencesBootstrapController = controller;
    setEditorContextValue('themePreferencesBootstrapController', controller);
    return controller;
}
