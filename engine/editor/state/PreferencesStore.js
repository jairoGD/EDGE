const STORAGE_KEY = 'EDGE_editor_prefs';
const LEGACY_THEME_KEY = 'EDGE-editor-theme';
const MAX_VIEWPORT_NAVIGATION_BINDINGS_PER_ACTION = 3;
const MAX_VIEWPORT_NAVIGATION_TOKENS_PER_BINDING = 4;
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD = 'hold';
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS = 'press';
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_RELEASE = 'release';
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK = 'double_click';
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD_TIME = 'hold_time';
const VIEWPORT_NAVIGATION_BINDING_TRIGGER_SEQUENCE = 'sequence';
const VIEWPORT_NAVIGATION_HOLD_TIME_DEFAULT_MS = 350;
const VIEWPORT_NAVIGATION_HOLD_TIME_MIN_MS = 100;
const VIEWPORT_NAVIGATION_HOLD_TIME_MAX_MS = 3000;
const VIEWPORT_NAVIGATION_DOUBLE_CLICK_DEFAULT_MS = 260;
const VIEWPORT_NAVIGATION_DOUBLE_CLICK_MIN_MS = 120;
const VIEWPORT_NAVIGATION_DOUBLE_CLICK_MAX_MS = 1000;
const VIEWPORT_NAVIGATION_SEQUENCE_DEFAULT_GAP_MS = 450;
const VIEWPORT_NAVIGATION_SEQUENCE_MIN_GAP_MS = 120;
const VIEWPORT_NAVIGATION_SEQUENCE_MAX_GAP_MS = 2500;
const KEYMAP_DEFAULTS_VERSION = 2;
const VIEWPORT_NAVIGATION_ALLOWED_BINDING_TRIGGERS = Object.freeze([
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD,
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS,
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_RELEASE,
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK,
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD_TIME,
    VIEWPORT_NAVIGATION_BINDING_TRIGGER_SEQUENCE
]);

const DEFAULT_VIEWPORT_NAVIGATION_BINDINGS = Object.freeze({
    forward: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyW']) }]),
    backward: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyS']) }]),
    left: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyA']) }]),
    right: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyD']) }]),
    up: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyE']) }]),
    down: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyQ']) }]),
    boost: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Shift']) }]),
    mode_translate: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyW']) }]),
    mode_rotate: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyE']) }]),
    mode_scale: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyR']) }]),
    modal_translate: Object.freeze([]),
    modal_rotate: Object.freeze([]),
    modal_rotate_trackball: Object.freeze([]),
    modal_scale: Object.freeze([]),
    modal_confirm: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Enter']) }]),
    modal_cancel: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Escape']) }]),
    modal_constraint_x: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyX']) }]),
    modal_constraint_y: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyY']) }]),
    modal_constraint_z: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyZ']) }]),
    modal_exclude_x: Object.freeze([]),
    modal_exclude_y: Object.freeze([]),
    modal_exclude_z: Object.freeze([]),
    modal_translate_constraint_x_sequence: Object.freeze([]),
    modal_translate_constraint_y_sequence: Object.freeze([]),
    modal_translate_constraint_z_sequence: Object.freeze([]),
    modal_rotate_constraint_x_sequence: Object.freeze([]),
    modal_rotate_constraint_y_sequence: Object.freeze([]),
    modal_rotate_constraint_z_sequence: Object.freeze([]),
    modal_scale_constraint_x_sequence: Object.freeze([]),
    modal_scale_constraint_y_sequence: Object.freeze([]),
    modal_scale_constraint_z_sequence: Object.freeze([]),
    open_context_menu: Object.freeze([]),
    focus_selected: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyF']) }]),
    view_scene_camera: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyC']) }]),
    set_default_scene_camera: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Shift', 'KeyC']) }]),
    toggle_visibility_selected: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyH']) }]),
    reveal_hidden_all: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Alt', 'KeyH']) }]),
    toggle_selection_lock_selected: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyL']) }]),
    unlock_selection_lock_all: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Alt', 'KeyL']) }]),
    select_all: Object.freeze([
        { trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Ctrl', 'KeyA']) },
        { trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyA']) }
    ]),
    duplicate_selected: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Shift', 'KeyD']) }]),
    delete_selected: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Delete']) }]),
    play_game_external: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Alt', 'KeyP']) }]),
    play_game_embedded: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['KeyP']) }]),
    stop_game_embedded: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['End']) }]),
    reset_position: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Shift', 'KeyW']) }]),
    reset_rotation: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Shift', 'KeyE']) }]),
    reset_scale: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['Shift', 'KeyR']) }]),
    select_object: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['MouseLeft']) }]),
    orbit_view: Object.freeze([
        Object.freeze({ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseMiddle']) }),
        Object.freeze({ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Alt', 'MouseLeft']) })
    ]),
    pan_view: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Shift', 'MouseMiddle']) }]),
    look_view: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseRight']) }]),
    zoom_view: Object.freeze([{ trigger: VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseWheel']) }])
});

function createDefaultViewportNavigationPreferences() {
    const defaultBindings = {};
    Object.keys(DEFAULT_VIEWPORT_NAVIGATION_BINDINGS).forEach((action) => {
        defaultBindings[action] = DEFAULT_VIEWPORT_NAVIGATION_BINDINGS[action].map((entry) => normalizeBindingComboEntry(entry, null)).filter(Boolean);
    });
    return {
        enabled: true,
        speed: 8.0,
        boostMultiplier: 2.0,
        bindings: defaultBindings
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

function normalizeBindingComboTokens(value, fallbackTokens = [], options = {}) {
    const preserveOrder = options.preserveOrder === true;
    const source = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : []);
    const deduped = [];
    const seen = new Set();
    source.forEach((entry) => {
        const token = String(entry || '').trim();
        if (!token) return;
        if (preserveOrder) {
            deduped.push(token);
            return;
        }
        const key = token.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        deduped.push(token);
    });
    const normalized = deduped.length > 0 ? deduped : (Array.isArray(fallbackTokens) ? fallbackTokens.slice() : []);
    return normalized.slice(0, MAX_VIEWPORT_NAVIGATION_TOKENS_PER_BINDING);
}

function clampNavigationBindingTiming(value, fallback, min, max) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
}

function isSequenceTrigger(trigger) {
    return String(trigger || '').trim().toLowerCase() === VIEWPORT_NAVIGATION_BINDING_TRIGGER_SEQUENCE;
}

function normalizeBindingComboTiming(entry = {}, trigger = VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD, fallbackEntry = null) {
    const fallbackHoldMs = clampNavigationBindingTiming(
        fallbackEntry && fallbackEntry.holdMs,
        VIEWPORT_NAVIGATION_HOLD_TIME_DEFAULT_MS,
        VIEWPORT_NAVIGATION_HOLD_TIME_MIN_MS,
        VIEWPORT_NAVIGATION_HOLD_TIME_MAX_MS
    );
    const fallbackDoubleClickMs = clampNavigationBindingTiming(
        fallbackEntry && fallbackEntry.doubleClickMs,
        VIEWPORT_NAVIGATION_DOUBLE_CLICK_DEFAULT_MS,
        VIEWPORT_NAVIGATION_DOUBLE_CLICK_MIN_MS,
        VIEWPORT_NAVIGATION_DOUBLE_CLICK_MAX_MS
    );
    const fallbackSequenceGapMs = clampNavigationBindingTiming(
        fallbackEntry && fallbackEntry.sequenceGapMs,
        VIEWPORT_NAVIGATION_SEQUENCE_DEFAULT_GAP_MS,
        VIEWPORT_NAVIGATION_SEQUENCE_MIN_GAP_MS,
        VIEWPORT_NAVIGATION_SEQUENCE_MAX_GAP_MS
    );

    const normalized = {
        holdMs: clampNavigationBindingTiming(
            entry && entry.holdMs,
            fallbackHoldMs,
            VIEWPORT_NAVIGATION_HOLD_TIME_MIN_MS,
            VIEWPORT_NAVIGATION_HOLD_TIME_MAX_MS
        ),
        doubleClickMs: clampNavigationBindingTiming(
            entry && entry.doubleClickMs,
            fallbackDoubleClickMs,
            VIEWPORT_NAVIGATION_DOUBLE_CLICK_MIN_MS,
            VIEWPORT_NAVIGATION_DOUBLE_CLICK_MAX_MS
        ),
        sequenceGapMs: clampNavigationBindingTiming(
            entry && entry.sequenceGapMs,
            fallbackSequenceGapMs,
            VIEWPORT_NAVIGATION_SEQUENCE_MIN_GAP_MS,
            VIEWPORT_NAVIGATION_SEQUENCE_MAX_GAP_MS
        )
    };

    if (trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD_TIME) {
        return { holdMs: normalized.holdMs };
    }
    if (trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK) {
        return { doubleClickMs: normalized.doubleClickMs };
    }
    if (trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_SEQUENCE) {
        return { sequenceGapMs: normalized.sequenceGapMs };
    }
    return {};
}

function normalizeBindingComboTrigger(value, fallbackTrigger = VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD) {
    const trigger = String(value || fallbackTrigger || '').trim().toLowerCase();
    if (VIEWPORT_NAVIGATION_ALLOWED_BINDING_TRIGGERS.includes(trigger)) return trigger;
    return VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD;
}

function normalizeBindingComboEntry(entry, fallbackEntry = null) {
    const fallbackTrigger = fallbackEntry && fallbackEntry.trigger ? fallbackEntry.trigger : VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const trigger = normalizeBindingComboTrigger(entry.trigger, fallbackTrigger);
        const tokens = normalizeBindingComboTokens(
            entry.tokens,
            fallbackEntry && fallbackEntry.tokens ? fallbackEntry.tokens : [],
            { preserveOrder: isSequenceTrigger(trigger) }
        );
        if (tokens.length > 0) {
            const metadata = normalizeBindingComboTiming(entry, trigger, fallbackEntry);
            return { trigger, tokens, ...metadata };
        }
        return null;
    }

    const token = String(entry || '').trim();
    if (token) return { trigger: fallbackTrigger, tokens: [token], ...normalizeBindingComboTiming({}, fallbackTrigger, fallbackEntry) };

    if (fallbackEntry && Array.isArray(fallbackEntry.tokens) && fallbackEntry.tokens.length > 0) {
        const trigger = normalizeBindingComboTrigger(fallbackEntry.trigger, VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD);
        return { trigger, tokens: fallbackEntry.tokens.slice(), ...normalizeBindingComboTiming({}, trigger, fallbackEntry) };
    }
    return null;
}

function normalizeBindingComboList(value, fallback = []) {
    const fallbackList = Array.isArray(fallback) ? fallback : [];
    if (Array.isArray(value) && value.length === 0) return [];
    const source = Array.isArray(value) ? value : (value != null ? [value] : []);
    const normalized = [];
    const seen = new Set();

    source.forEach((entry) => {
        if (normalized.length >= MAX_VIEWPORT_NAVIGATION_BINDINGS_PER_ACTION) return;
        const combo = normalizeBindingComboEntry(entry, fallbackList[0] || null);
        if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return;
        const tokenSignature = isSequenceTrigger(combo.trigger)
            ? combo.tokens.map((token) => String(token).toLowerCase()).join('>')
            : combo.tokens.map((token) => String(token).toLowerCase()).sort().join('+');
        const timingSignature = combo.trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD_TIME
            ? `:${combo.holdMs}`
            : combo.trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK
                ? `:${combo.doubleClickMs}`
                : combo.trigger === VIEWPORT_NAVIGATION_BINDING_TRIGGER_SEQUENCE
                    ? `:${combo.sequenceGapMs}`
                    : '';
        const signature = `${combo.trigger}:${tokenSignature}${timingSignature}`;
        if (!signature || seen.has(signature)) return;
        seen.add(signature);
        normalized.push(combo);
    });

    if (normalized.length > 0) return normalized;
    return fallbackList
        .slice(0, MAX_VIEWPORT_NAVIGATION_BINDINGS_PER_ACTION)
        .map((entry) => {
            const trigger = normalizeBindingComboTrigger(entry && entry.trigger, VIEWPORT_NAVIGATION_BINDING_TRIGGER_HOLD);
            return {
                trigger,
                tokens: normalizeBindingComboTokens(entry.tokens, [], { preserveOrder: isSequenceTrigger(trigger) }),
                ...normalizeBindingComboTiming(entry, trigger, entry)
            };
        });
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
        navigation.bindings[actionKey] = normalizeBindingComboList(
            existingBindings[actionKey],
            defaults.bindings[actionKey]
        );
    });

    preferences.viewportNavigation = navigation;
    return navigation;
}

function isLegacyStopGameEscapeBinding(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const trigger = String(entry.trigger || VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS).trim().toLowerCase();
    if (trigger !== VIEWPORT_NAVIGATION_BINDING_TRIGGER_PRESS) return false;
    const tokens = Array.isArray(entry.tokens) ? entry.tokens : [];
    return tokens.length === 1 && String(tokens[0] || '').trim().toLowerCase() === 'escape';
}

function migrateStopGameBindingContainer(bindings) {
    if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) return false;
    const current = Array.isArray(bindings.stop_game_embedded) ? bindings.stop_game_embedded : [];
    const withoutLegacyEscape = current.filter((entry) => !isLegacyStopGameEscapeBinding(entry));
    if (withoutLegacyEscape.length === current.length) return false;
    bindings.stop_game_embedded = withoutLegacyEscape.length > 0
        ? withoutLegacyEscape
        : DEFAULT_VIEWPORT_NAVIGATION_BINDINGS.stop_game_embedded.map((entry) => normalizeBindingComboEntry(entry, null)).filter(Boolean);
    return true;
}

function migrateKeymapDefaults(preferences) {
    const currentVersion = Number(preferences.keymapDefaultsVersion) || 0;
    if (currentVersion >= KEYMAP_DEFAULTS_VERSION) return false;

    migrateStopGameBindingContainer(preferences.viewportNavigation && preferences.viewportNavigation.bindings);

    const customProfiles = preferences.keymapProfiles
        && preferences.keymapProfiles.custom
        && typeof preferences.keymapProfiles.custom === 'object'
        && !Array.isArray(preferences.keymapProfiles.custom)
        ? preferences.keymapProfiles.custom
        : {};
    Object.values(customProfiles).forEach((profile) => {
        const navigation = profile && (profile.viewportNavigation || profile.navigation);
        migrateStopGameBindingContainer(navigation && navigation.bindings);
    });

    preferences.keymapDefaultsVersion = KEYMAP_DEFAULTS_VERSION;
    return true;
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
    migrateKeymapDefaults(preferences);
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



