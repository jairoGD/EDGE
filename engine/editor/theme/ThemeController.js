import { EDITOR_THEME_FIELDS, EDITOR_THEME_PRESETS } from '../ui/EditorThemes.js?v=3';

const EDITOR_THEME_FIELD_KEYS = new Set(EDITOR_THEME_FIELDS.map((field) => field.key));
const THEME_SNAPSHOT_STORAGE_KEY = 'EDGE_editor_theme_snapshot';

function clampByte(value) {
    return Math.max(0, Math.min(255, Math.round(value)));
}

export function getEditorThemePresets() {
    return EDITOR_THEME_PRESETS;
}

export function getEditorThemeFields() {
    return EDITOR_THEME_FIELDS;
}

export function normalizeEditorTheme(themeId) {
    return Object.prototype.hasOwnProperty.call(EDITOR_THEME_PRESETS, themeId) ? themeId : 'gui';
}

export function normalizeHexColor(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
        return '#' + trimmed.slice(1).split('').map((part) => part + part).join('').toLowerCase();
    }
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
        return trimmed.toLowerCase();
    }
    return null;
}

export function hexToRgb(hex) {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return null;
    const intValue = Number.parseInt(normalized.slice(1), 16);
    return {
        r: (intValue >> 16) & 255,
        g: (intValue >> 8) & 255,
        b: intValue & 255
    };
}

export function rgbToHex(r, g, b) {
    return `#${[r, g, b].map((channel) => clampByte(channel).toString(16).padStart(2, '0')).join('')}`;
}

export function mixHexColors(baseHex, targetHex, amount) {
    const base = hexToRgb(baseHex);
    const target = hexToRgb(targetHex);
    if (!base || !target) return normalizeHexColor(baseHex) || '#000000';
    const t = Math.max(0, Math.min(1, Number(amount) || 0));
    return rgbToHex(
        base.r + ((target.r - base.r) * t),
        base.g + ((target.g - base.g) * t),
        base.b + ((target.b - base.b) * t)
    );
}

export function withHexAlpha(hex, alpha) {
    const rgb = hexToRgb(hex) || { r: 0, g: 0, b: 0 };
    const a = Math.max(0, Math.min(1, Number(alpha) || 0));
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`;
}

export function getContrastTextColor(hex) {
    const rgb = hexToRgb(hex) || { r: 0, g: 0, b: 0 };
    const luminance = ((rgb.r * 299) + (rgb.g * 587) + (rgb.b * 114)) / 1000;
    return luminance >= 150 ? '#11141a' : '#f6f7fb';
}

export function resolveEditorThemeState(preferences = {}) {
    if (!preferences.themeOverrides || typeof preferences.themeOverrides !== 'object' || Array.isArray(preferences.themeOverrides)) {
        preferences.themeOverrides = {};
    }
    const presetId = normalizeEditorTheme(preferences.themePreset);
    const preset = EDITOR_THEME_PRESETS[presetId];
    const presetColors = { ...preset.colors };
    const overrides = {};

    Object.entries(preferences.themeOverrides || {}).forEach(([key, value]) => {
        if (!EDITOR_THEME_FIELD_KEYS.has(key)) return;
        const normalized = normalizeHexColor(value);
        if (!normalized) return;
        overrides[key] = normalized;
    });

    const colors = { ...presetColors, ...overrides };
    return { presetId, preset, presetColors, overrides, colors };
}

export function buildDerivedThemeVariables(presetId, colors) {
    const playColor = colors['editor-play'] || colors['editor-accent'];
    const playStrong = mixHexColors(playColor, '#000000', presetId === 'classic' ? 0.26 : 0.18);
    return {
        '--editor-accent-bg': withHexAlpha(colors['editor-accent'], 0.14),
        '--editor-toolbar-bg': `linear-gradient(180deg, ${colors['editor-surface-2']} 0%, ${colors['editor-surface-1']} 100%)`,
        '--editor-button-bg': colors['editor-surface-3'],
        '--editor-button-hover': mixHexColors(colors['editor-surface-3'], '#ffffff', 0.08),
        '--editor-button-active': colors['editor-accent'],
        '--editor-button-text': colors['editor-text'],
        '--editor-button-active-text': getContrastTextColor(colors['editor-accent']),
        '--editor-toggle-active-text': getContrastTextColor(colors['editor-toggle-active']),
        '--editor-gradient-button': `linear-gradient(135deg, ${colors['editor-accent']}, ${colors['editor-accent-strong']})`,
        '--editor-gradient-button-hover': `linear-gradient(135deg, ${mixHexColors(colors['editor-accent'], '#ffffff', 0.15)}, ${mixHexColors(colors['editor-accent-strong'], '#ffffff', 0.12)})`,
        '--editor-play-button-bg': `linear-gradient(135deg, ${playColor}, ${playStrong})`,
        '--editor-play-button-hover': `linear-gradient(135deg, ${mixHexColors(playColor, '#ffffff', 0.12)}, ${mixHexColors(playStrong, '#ffffff', 0.08)})`,
        '--editor-play-button-border': mixHexColors(playColor, '#ffffff', 0.14),
        '--editor-play-button-text': getContrastTextColor(playColor),
        '--editor-panel-shadow': presetId === 'classic' ? '0 5px 15px rgba(0, 0, 0, 0.5)' : '0 10px 26px rgba(0, 0, 0, 0.45)',
        '--editor-danger-strong': mixHexColors(colors['editor-danger'], '#ffffff', 0.18),
        '--editor-scroll-thumb-hover': mixHexColors(colors['editor-scroll-thumb'], '#ffffff', 0.12)
    };
}

function applyThemeVariableMap(target, variables) {
    if (!target) return;
    Object.entries(variables).forEach(([key, value]) => {
        target.style.setProperty(key, value);
    });
}

function persistThemeSnapshot(state) {
    try {
        if (!globalThis.localStorage || typeof globalThis.localStorage.setItem !== 'function') return;
        globalThis.localStorage.setItem(THEME_SNAPSHOT_STORAGE_KEY, JSON.stringify({
            presetId: state.presetId,
            colors: state.colors
        }));
    } catch (error) {
        // Ignore storage failures; runtime theme application still succeeds.
    }
}

function applyEngineSelectionOutlineThemeColor(state) {
    if (!state || !state.colors) return;
    const outlineColor = state.colors['editor-selection-outline'];
    if (!outlineColor) return;
    const engine = globalThis.window && globalThis.window.engineRef ? globalThis.window.engineRef : null;
    if (!engine || typeof engine.setEditorSelectionOutlineColor !== 'function') return;
    engine.setEditorSelectionOutlineColor(outlineColor);
}

function notifyEditorThemeChanged(state) {
    if (!globalThis.window || typeof globalThis.window.dispatchEvent !== 'function') return;
    if (typeof globalThis.CustomEvent !== 'function') return;
    globalThis.window.dispatchEvent(new globalThis.CustomEvent('editor-theme-changed', { detail: state }));
}

export function applyEditorTheme(preferences = {}, options = {}) {
    if (options.themeId !== null && options.themeId !== undefined) {
        preferences.themePreset = normalizeEditorTheme(options.themeId);
    }
    if (options.resetOverrides) {
        preferences.themeOverrides = {};
    }

    const state = resolveEditorThemeState(preferences);
    const root = options.root || document.documentElement;
    const body = options.body || document.body;

    if (body) {
        body.dataset.theme = state.presetId;
    }

    const colorVariables = Object.fromEntries(Object.entries(state.colors).map(([key, value]) => [`--${key}`, value]));
    applyThemeVariableMap(root, colorVariables);
    applyThemeVariableMap(body, colorVariables);

    const derived = buildDerivedThemeVariables(state.presetId, state.colors);
    applyThemeVariableMap(root, derived);
    applyThemeVariableMap(body, derived);
    applyEngineSelectionOutlineThemeColor(state);
    persistThemeSnapshot(state);
    notifyEditorThemeChanged(state);

    if (options.save !== false && typeof options.savePreferences === 'function') {
        options.savePreferences(preferences);
    }

    return state;
}

export function setEditorThemePreset(preferences = {}, themeId, options = {}) {
    return applyEditorTheme(preferences, {
        themeId,
        resetOverrides: !!options.resetOverrides,
        save: options.save !== false,
        savePreferences: options.savePreferences,
        root: options.root,
        body: options.body
    });
}

export function setEditorThemeColor(preferences = {}, fieldKey, value, options = {}) {
    if (!EDITOR_THEME_FIELD_KEYS.has(fieldKey)) return false;
    const normalized = normalizeHexColor(value);
    if (!normalized) return false;

    const state = resolveEditorThemeState(preferences);
    if (state.presetColors[fieldKey] === normalized) {
        delete preferences.themeOverrides[fieldKey];
    } else {
        preferences.themeOverrides[fieldKey] = normalized;
    }

    applyEditorTheme(preferences, {
        save: options.save !== false,
        savePreferences: options.savePreferences,
        root: options.root,
        body: options.body
    });
    return true;
}

export function clearEditorThemeColorOverride(preferences = {}, fieldKey, options = {}) {
    delete preferences.themeOverrides[fieldKey];
    return applyEditorTheme(preferences, {
        save: options.save !== false,
        savePreferences: options.savePreferences,
        root: options.root,
        body: options.body
    });
}

export function resetEditorThemeOverrides(preferences = {}, options = {}) {
    preferences.themeOverrides = {};
    return applyEditorTheme(preferences, {
        save: options.save !== false,
        savePreferences: options.savePreferences,
        root: options.root,
        body: options.body
    });
}



