(function () {
    const PREFS_KEY = 'EDGE_editor_prefs';
    const SNAPSHOT_KEY = 'EDGE_editor_theme_snapshot';
    const LEGACY_THEME_KEY = 'EDGE-editor-theme';
    const DEFAULT_PRESET = 'gui';

    const PRESET_COLORS = {
        gui: {
            'editor-bg': '#111111',
            'editor-bg-elevated': '#1e1e1e',
            'editor-surface-1': '#1e1e1e',
            'editor-surface-2': '#252526',
            'editor-surface-3': '#2d2d2d',
            'editor-surface-hover': '#2a2d2e',
            'editor-surface-active': '#37373d',
            'editor-border': '#3d3d3d',
            'editor-border-strong': '#444444',
            'editor-text': '#dddddd',
            'editor-text-muted': '#aaaaaa',
            'editor-text-soft': '#888888',
            'editor-accent': '#7c7c7c',
            'editor-accent-strong': '#565656',
            'editor-toggle-active': '#2563eb',
            'editor-play': '#357bd0',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-selection-outline': '#ffffff',
            'editor-success': '#4ec9b0',
            'editor-danger': '#8c2e2e',
            'editor-input-bg': '#1e1e1e',
            'editor-input-bg-alt': '#252526',
            'editor-scroll-track': '#1e1e1e',
            'editor-scroll-thumb': '#444444'
        },
        classic: {
            'editor-bg': '#11141a',
            'editor-bg-elevated': '#17191f',
            'editor-surface-1': '#1a1d24',
            'editor-surface-2': '#20242d',
            'editor-surface-3': '#252b36',
            'editor-surface-hover': '#233048',
            'editor-surface-active': '#223652',
            'editor-border': '#2a2f39',
            'editor-border-strong': '#364055',
            'editor-text': '#e6e9ef',
            'editor-text-muted': '#93a0b8',
            'editor-text-soft': '#7f8ca1',
            'editor-accent': '#33438e',
            'editor-accent-strong': '#134381',
            'editor-toggle-active': '#2563eb',
            'editor-play': '#31bf8f',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#56c8b1',
            'editor-danger': '#a72a2a',
            'editor-input-bg': '#11151d',
            'editor-input-bg-alt': '#151922',
            'editor-scroll-track': '#141820',
            'editor-scroll-thumb': '#394355'
        },
        white: {
            'editor-bg': '#e6eaef',
            'editor-bg-elevated': '#f2f5f8',
            'editor-surface-1': '#f7f9fc',
            'editor-surface-2': '#e3e8ee',
            'editor-surface-3': '#d6dde6',
            'editor-surface-hover': '#cad7e8',
            'editor-surface-active': '#bfd0e6',
            'editor-border': '#b4c0ce',
            'editor-border-strong': '#96a7ba',
            'editor-text': '#1a2430',
            'editor-text-muted': '#334559',
            'editor-text-soft': '#506276',
            'editor-accent': '#4a79c9',
            'editor-accent-strong': '#325ead',
            'editor-toggle-active': '#1d4ed8',
            'editor-play': '#57a0ff',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#3ea57a',
            'editor-danger': '#c25b5b',
            'editor-input-bg': '#ffffff',
            'editor-input-bg-alt': '#f8fbff',
            'editor-scroll-track': '#dfe6ef',
            'editor-scroll-thumb': '#afbccd'
        },
        graphite: {
            'editor-bg': '#0e0f12',
            'editor-bg-elevated': '#14161a',
            'editor-surface-1': '#1a1d22',
            'editor-surface-2': '#20242a',
            'editor-surface-3': '#262c34',
            'editor-surface-hover': '#2e3641',
            'editor-surface-active': '#384252',
            'editor-border': '#2a3038',
            'editor-border-strong': '#3a424d',
            'editor-text': '#f1f3f7',
            'editor-text-muted': '#9aa3b0',
            'editor-text-soft': '#6f7887',
            'editor-accent': '#6ea1ff',
            'editor-accent-strong': '#3f73d9',
            'editor-toggle-active': '#2563eb',
            'editor-play': '#39d39f',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#58c8a6',
            'editor-danger': '#a84c4c',
            'editor-input-bg': '#13161a',
            'editor-input-bg-alt': '#181c22',
            'editor-scroll-track': '#101318',
            'editor-scroll-thumb': '#343c48'
        },
        sky: {
            'editor-bg': '#dfedf9',
            'editor-bg-elevated': '#ebf5ff',
            'editor-surface-1': '#f7fbff',
            'editor-surface-2': '#e5effa',
            'editor-surface-3': '#d6e5f5',
            'editor-surface-hover': '#c6dcf3',
            'editor-surface-active': '#b9d4f4',
            'editor-border': '#b3c8dd',
            'editor-border-strong': '#8eaecb',
            'editor-text': '#17324f',
            'editor-text-muted': '#4d6b8b',
            'editor-text-soft': '#6b87a5',
            'editor-accent': '#4ea3ff',
            'editor-accent-strong': '#2f7fdb',
            'editor-toggle-active': '#1d4ed8',
            'editor-play': '#2fb58e',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#43b78f',
            'editor-danger': '#c3606d',
            'editor-input-bg': '#ffffff',
            'editor-input-bg-alt': '#f1f8ff',
            'editor-scroll-track': '#d3e1ef',
            'editor-scroll-thumb': '#93b2cf'
        },
        retro: {
            'editor-bg': '#21151d',
            'editor-bg-elevated': '#2a1c27',
            'editor-surface-1': '#32212f',
            'editor-surface-2': '#3a2737',
            'editor-surface-3': '#4a3143',
            'editor-surface-hover': '#5a3952',
            'editor-surface-active': '#6b4460',
            'editor-border': '#624759',
            'editor-border-strong': '#856279',
            'editor-text': '#f7eaf0',
            'editor-text-muted': '#d8abc0',
            'editor-text-soft': '#ba8ea6',
            'editor-accent': '#ff8db3',
            'editor-accent-strong': '#d86b92',
            'editor-toggle-active': '#be185d',
            'editor-play': '#60d0c3',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#7dd8be',
            'editor-danger': '#b45877',
            'editor-input-bg': '#261923',
            'editor-input-bg-alt': '#301f2b',
            'editor-scroll-track': '#241720',
            'editor-scroll-thumb': '#704d65'
        },
        midnight: {
            'editor-bg': '#07090d',
            'editor-bg-elevated': '#0d1016',
            'editor-surface-1': '#11151d',
            'editor-surface-2': '#151b25',
            'editor-surface-3': '#1c2430',
            'editor-surface-hover': '#223149',
            'editor-surface-active': '#273a57',
            'editor-border': '#1f2a39',
            'editor-border-strong': '#2c3b50',
            'editor-text': '#edf3ff',
            'editor-text-muted': '#8fa0bc',
            'editor-text-soft': '#697a95',
            'editor-accent': '#6fa8ff',
            'editor-accent-strong': '#417edb',
            'editor-toggle-active': '#2563eb',
            'editor-play': '#3bd39b',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#57c6a3',
            'editor-danger': '#9d4d4d',
            'editor-input-bg': '#0c1118',
            'editor-input-bg-alt': '#101722',
            'editor-scroll-track': '#0a0f15',
            'editor-scroll-thumb': '#273446'
        },
        deepOcean: {
            'editor-bg': '#060c12',
            'editor-bg-elevated': '#0b131b',
            'editor-surface-1': '#0f1822',
            'editor-surface-2': '#14202c',
            'editor-surface-3': '#1a2836',
            'editor-surface-hover': '#223449',
            'editor-surface-active': '#2a3f59',
            'editor-border': '#1c2b3d',
            'editor-border-strong': '#29435c',
            'editor-text': '#e7f2ff',
            'editor-text-muted': '#8aa2bd',
            'editor-text-soft': '#637a95',
            'editor-accent': '#5fb3ff',
            'editor-accent-strong': '#2d82d4',
            'editor-toggle-active': '#0b68b7',
            'editor-play': '#39d39f',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#5cc7a9',
            'editor-danger': '#a94a4a',
            'editor-input-bg': '#0a131c',
            'editor-input-bg-alt': '#0e1823',
            'editor-scroll-track': '#081019',
            'editor-scroll-thumb': '#264058'
        },
        emeraldDark: {
            'editor-bg': '#070d0a',
            'editor-bg-elevated': '#0d1511',
            'editor-surface-1': '#121d18',
            'editor-surface-2': '#17261f',
            'editor-surface-3': '#1e3028',
            'editor-surface-hover': '#274236',
            'editor-surface-active': '#315445',
            'editor-border': '#20352c',
            'editor-border-strong': '#2e4b3e',
            'editor-text': '#ecfff7',
            'editor-text-muted': '#8fb8a9',
            'editor-text-soft': '#6b9183',
            'editor-accent': '#4dd7a5',
            'editor-accent-strong': '#2aa378',
            'editor-toggle-active': '#087857',
            'editor-play': '#4de2a6',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#62cfa8',
            'editor-danger': '#a85252',
            'editor-input-bg': '#0c1511',
            'editor-input-bg-alt': '#10201a',
            'editor-scroll-track': '#09130f',
            'editor-scroll-thumb': '#305448'
        },
        royalViolet: {
            'editor-bg': '#09070f',
            'editor-bg-elevated': '#120d1a',
            'editor-surface-1': '#1a1423',
            'editor-surface-2': '#211a2d',
            'editor-surface-3': '#2a2238',
            'editor-surface-hover': '#342c47',
            'editor-surface-active': '#403557',
            'editor-border': '#2a2137',
            'editor-border-strong': '#3a2e4d',
            'editor-text': '#f4efff',
            'editor-text-muted': '#a496c2',
            'editor-text-soft': '#7c6d98',
            'editor-accent': '#a77cff',
            'editor-accent-strong': '#7d52d6',
            'editor-toggle-active': '#7c3aed',
            'editor-play': '#45d8a1',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#64c9a7',
            'editor-danger': '#a24d5a',
            'editor-input-bg': '#120f1a',
            'editor-input-bg-alt': '#181325',
            'editor-scroll-track': '#0e0a14',
            'editor-scroll-thumb': '#3b3150'
        },
        sandstoneDark: {
            'editor-bg': '#0f0e0c',
            'editor-bg-elevated': '#151411',
            'editor-surface-1': '#1c1a16',
            'editor-surface-2': '#23211c',
            'editor-surface-3': '#2b2822',
            'editor-surface-hover': '#36322a',
            'editor-surface-active': '#423c32',
            'editor-border': '#2a261f',
            'editor-border-strong': '#3b352b',
            'editor-text': '#f5f2ea',
            'editor-text-muted': '#b1a999',
            'editor-text-soft': '#8c8476',
            'editor-accent': '#e6b86a',
            'editor-accent-strong': '#c79445',
            'editor-toggle-active': '#9a620d',
            'editor-play': '#4dd6a2',
            'editor-keyframe': '#bfbfbf',
            'editor-keyframe-selected': '#ffb84d',
            'editor-success': '#68c6a7',
            'editor-danger': '#a65757',
            'editor-input-bg': '#171510',
            'editor-input-bg-alt': '#1d1b15',
            'editor-scroll-track': '#12110d',
            'editor-scroll-thumb': '#3b362d'
        }
    };

    function safeGet(key) {
        try {
            return globalThis.localStorage ? globalThis.localStorage.getItem(key) : null;
        } catch (error) {
            return null;
        }
    }

    function safeJsonParse(rawValue) {
        if (!rawValue) return null;
        try {
            const parsed = JSON.parse(rawValue);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
            return null;
        } catch (error) {
            return null;
        }
    }

    function normalizeHexColor(value) {
        if (typeof value !== 'string') return null;
        const trimmed = value.trim();
        if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
            return '#' + trimmed.slice(1).split('').map((part) => part + part).join('').toLowerCase();
        }
        if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
        return null;
    }

    function clampByte(value) {
        return Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
    }

    function hexToRgb(hex) {
        const normalized = normalizeHexColor(hex);
        if (!normalized) return null;
        const intValue = Number.parseInt(normalized.slice(1), 16);
        return {
            r: (intValue >> 16) & 255,
            g: (intValue >> 8) & 255,
            b: intValue & 255
        };
    }

    function rgbToHex(r, g, b) {
        return '#' + [r, g, b].map((channel) => clampByte(channel).toString(16).padStart(2, '0')).join('');
    }

    function mixHexColors(baseHex, targetHex, amount) {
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

    function withHexAlpha(hex, alpha) {
        const rgb = hexToRgb(hex) || { r: 0, g: 0, b: 0 };
        const a = Math.max(0, Math.min(1, Number(alpha) || 0));
        return 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + a + ')';
    }

    function getContrastTextColor(hex) {
        const rgb = hexToRgb(hex) || { r: 0, g: 0, b: 0 };
        const luminance = ((rgb.r * 299) + (rgb.g * 587) + (rgb.b * 114)) / 1000;
        return luminance >= 150 ? '#11141a' : '#f6f7fb';
    }

    function buildDerivedThemeVariables(presetId, colors) {
        const playColor = colors['editor-play'] || colors['editor-accent'];
        const playStrong = mixHexColors(playColor, '#000000', presetId === 'classic' ? 0.26 : 0.18);
        return {
            '--editor-accent-bg': withHexAlpha(colors['editor-accent'], 0.14),
            '--editor-toolbar-bg': 'linear-gradient(180deg, ' + colors['editor-surface-2'] + ' 0%, ' + colors['editor-surface-1'] + ' 100%)',
            '--editor-button-bg': colors['editor-surface-3'],
            '--editor-button-hover': mixHexColors(colors['editor-surface-3'], '#ffffff', 0.08),
            '--editor-button-active': colors['editor-accent'],
            '--editor-button-text': colors['editor-text'],
            '--editor-button-active-text': getContrastTextColor(colors['editor-accent']),
            '--editor-toggle-active-text': getContrastTextColor(colors['editor-toggle-active']),
            '--editor-gradient-button': 'linear-gradient(135deg, ' + colors['editor-accent'] + ', ' + colors['editor-accent-strong'] + ')',
            '--editor-gradient-button-hover': 'linear-gradient(135deg, ' + mixHexColors(colors['editor-accent'], '#ffffff', 0.15) + ', ' + mixHexColors(colors['editor-accent-strong'], '#ffffff', 0.12) + ')',
            '--editor-play-button-bg': 'linear-gradient(135deg, ' + playColor + ', ' + playStrong + ')',
            '--editor-play-button-hover': 'linear-gradient(135deg, ' + mixHexColors(playColor, '#ffffff', 0.12) + ', ' + mixHexColors(playStrong, '#ffffff', 0.08) + ')',
            '--editor-play-button-border': mixHexColors(playColor, '#ffffff', 0.14),
            '--editor-play-button-text': getContrastTextColor(playColor),
            '--editor-panel-shadow': presetId === 'classic' ? '0 5px 15px rgba(0, 0, 0, 0.5)' : '0 10px 26px rgba(0, 0, 0, 0.45)',
            '--editor-danger-strong': mixHexColors(colors['editor-danger'], '#ffffff', 0.18),
            '--editor-scroll-thumb-hover': mixHexColors(colors['editor-scroll-thumb'], '#ffffff', 0.12)
        };
    }

    function resolveThemeState() {
        const snapshot = safeJsonParse(safeGet(SNAPSHOT_KEY));
        if (snapshot && typeof snapshot.presetId === 'string' && snapshot.colors && typeof snapshot.colors === 'object') {
            const snapshotPreset = Object.prototype.hasOwnProperty.call(PRESET_COLORS, snapshot.presetId)
                ? snapshot.presetId
                : DEFAULT_PRESET;
            const base = PRESET_COLORS[snapshotPreset] || PRESET_COLORS[DEFAULT_PRESET];
            const colors = { ...base, 'editor-selection-tint': base['editor-toggle-active'] };
            Object.entries(snapshot.colors).forEach(function ([key, value]) {
                const normalized = normalizeHexColor(value);
                if (normalized) colors[key] = normalized;
            });
            return { presetId: snapshotPreset, colors };
        }

        const preferences = safeJsonParse(safeGet(PREFS_KEY)) || {};
        const legacyPreset = safeGet(LEGACY_THEME_KEY);
        const configuredPreset = typeof preferences.themePreset === 'string' ? preferences.themePreset : legacyPreset;
        const presetId = Object.prototype.hasOwnProperty.call(PRESET_COLORS, configuredPreset)
            ? configuredPreset
            : DEFAULT_PRESET;
        const base = PRESET_COLORS[presetId];
        const colors = { ...base, 'editor-selection-tint': base['editor-toggle-active'] };

        if (preferences.themeOverrides && typeof preferences.themeOverrides === 'object' && !Array.isArray(preferences.themeOverrides)) {
            Object.entries(preferences.themeOverrides).forEach(function ([key, value]) {
                const normalized = normalizeHexColor(value);
                if (normalized) colors[key] = normalized;
            });
        }

        return { presetId, colors };
    }

    function applyVariableMap(target, variableMap) {
        if (!target || !target.style || typeof target.style.setProperty !== 'function') return;
        Object.entries(variableMap).forEach(function ([key, value]) {
            target.style.setProperty(key, value);
        });
    }

    const root = document.documentElement;
    if (!root) return;

    const state = resolveThemeState();
    const colorVariables = {};
    Object.entries(state.colors).forEach(function ([key, value]) {
        colorVariables['--' + key] = value;
    });

    applyVariableMap(root, colorVariables);
    applyVariableMap(root, buildDerivedThemeVariables(state.presetId, state.colors));
    root.setAttribute('data-theme', state.presetId);

    const syncBodyTheme = function () {
        if (document.body) {
            document.body.dataset.theme = state.presetId;
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncBodyTheme, { once: true });
    } else {
        syncBodyTheme();
    }
})();



