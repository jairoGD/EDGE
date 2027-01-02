import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    createDefaultGameControllerData,
    DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS
} from './GameControllerDefaults.js?v=4';
import { GLOBAL_VARIABLE_TYPES } from '../../shared/DatabaseFieldTypes.js?v=1';
import { normalizeSceneAppearanceProfiles } from './SceneAppearanceProfiles.js?v=1';
import { normalizeLoadingScreenSettings } from '../../shared/LoadingScreenSettings.js?v=1';
import { findGlobalVariableCategory, normalizeGlobalVariableCategories } from './GameControllerGlobalCategories.js?v=1';

function buildDefaultGCData() {
    return createDefaultGameControllerData();
}

function normalizeProjectTags(tags) {
    const fallback = ['Untagged', 'Player', 'Enemy', 'Projectile', 'Obstacle'];
    if (!Array.isArray(tags)) return [...fallback];
    const unique = [];
    const seen = new Set();
    tags.forEach((entry) => {
        const text = String(entry || '').trim();
        if (!text || seen.has(text)) return;
        seen.add(text);
        unique.push(text);
    });
    return unique.length > 0 ? unique : [...fallback];
}

function normalizeGlobalVariable(variable) {
    if (!variable || typeof variable !== 'object') {
        return { name: '', type: 'String', value: '', saveEnabled: false, debugEnabled: false };
    }

    if (Object.prototype.hasOwnProperty.call(variable, 'type') || Object.prototype.hasOwnProperty.call(variable, 'value')) {
        const requestedType = String(variable.type || 'String');
        const type = GLOBAL_VARIABLE_TYPES.includes(requestedType) ? requestedType : 'String';
        const saveEnabled = !!variable.saveEnabled;
        const debugEnabled = !!variable.debugEnabled;
        let value = variable.value;
        if (type === 'Vector2') {
            value = {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0
            };
        } else if (type === 'Vector3') {
            value = {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0,
                z: Number(value && value.z) || 0
            };
        } else if (type === 'Array') {
            value = cloneGlobalVariableValue(Array.isArray(value) ? value : [], []);
        } else if (type === 'Dictionary') {
            value = cloneGlobalVariableValue(value && typeof value === 'object' && !Array.isArray(value) ? value : {}, {});
        } else if (type === 'JSON' || type === 'Any') {
            value = cloneGlobalVariableValue(value, null);
        } else if (type === 'Func') {
            value = value && typeof value === 'object' && !Array.isArray(value)
                ? {
                    script: String(value.script || value.scriptPath || ''),
                    functionName: String(value.functionName || value.function || '')
                }
                : { script: '', functionName: '' };
        } else if (type === 'Boolean') {
            value = !!value;
        } else if (type === 'Color') {
            value = normalizeGlobalVariableColor(value);
        } else if (type === 'Object') {
            value = value && typeof value === 'object'
                ? { uuid: value.uuid || '', name: value.name || '' }
                : null;
        } else if (type === 'Float' || type === 'Int') {
            const numeric = Number(value);
            value = Number.isFinite(numeric) ? (type === 'Int' ? Math.trunc(numeric) : numeric) : 0;
        } else if (type === 'Text') {
            value = value == null ? '' : String(value);
        } else {
            value = (value == null ? '' : String(value)).replace(/\\/g, '/');
        }

        return {
            name: String(variable.name || ''),
            type,
            value,
            saveEnabled,
            debugEnabled
        };
    }

    return {
        name: String(variable.name || ''),
        type: 'String',
        value: variable.val == null ? '' : variable.val,
        saveEnabled: false,
        debugEnabled: false
    };
}

function cloneGlobalVariableValue(value, fallback) {
    if (value === null || value === undefined) return fallback;
    if (typeof value !== 'object') return value;
    try {
        return JSON.parse(JSON.stringify(value));
    } catch (_error) {
        return fallback;
    }
}

function normalizeGlobalVariableColor(value) {
    const text = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) {
        return ('#' + text.slice(1).split('').map((part) => part + part).join('')).toLowerCase();
    }
    return '#ffffff';
}

function normalizeGlobalScripts(scripts) {
    if (!Array.isArray(scripts)) return [];
    const seen = new Set();
    const normalized = [];
    scripts.forEach((entry) => {
        const rawPath = typeof entry === 'string'
            ? entry
            : (entry && typeof entry === 'object' ? entry.path : '');
        const path = String(rawPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
        if (!path || seen.has(path)) return;
        seen.add(path);
        normalized.push({
            path,
            enabled: !(entry && typeof entry === 'object' && entry.enabled === false)
        });
    });
    return normalized;
}

export function createGameControllerDataController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__gameControllerDataController) return windowRef.__gameControllerDataController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getGCDataFromUI = () => {
        if (typeof options.getGCDataFromUI === 'function') return options.getGCDataFromUI();
        if (typeof windowRef.getGCDataFromUI === 'function') return windowRef.getGCDataFromUI();
        return windowRef.gcData || buildDefaultGCData();
    };
    const setGCDataToUI = (data) => {
        if (typeof options.setGCDataToUI === 'function') return options.setGCDataToUI(data);
        if (typeof windowRef.setGCDataToUI === 'function') return windowRef.setGCDataToUI(data);
        return undefined;
    };
    const populateSceneDropdown = () => {
        if (typeof options.populateSceneDropdown === 'function') return options.populateSceneDropdown();
        if (typeof windowRef.populateSceneDropdown === 'function') return windowRef.populateSceneDropdown();
        return Promise.resolve();
    };
    const refreshProjectGUIViewport = (force = false) => {
        if (typeof options.uiRefreshProjectGUIViewport === 'function') return options.uiRefreshProjectGUIViewport(force);
        if (typeof windowRef.uiRefreshProjectGUIViewport === 'function') return windowRef.uiRefreshProjectGUIViewport(force);
        return undefined;
    };
    const syncInputConfigs = () => {
        if (typeof options.syncInputConfigs === 'function') return options.syncInputConfigs();
        if (typeof windowRef.syncInputConfigs === 'function') return windowRef.syncInputConfigs();
        return undefined;
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    function ensureGCDataShape(data = {}) {
        const globalVariableCategories = normalizeGlobalVariableCategories(data?.globalVariableCategories);
        const normalizedGlobalVars = Array.isArray(data?.globalVars)
            ? data.globalVars.map((variable) => {
                const normalized = normalizeGlobalVariable(variable);
                const category = findGlobalVariableCategory(globalVariableCategories, variable?.category);
                return category ? { ...normalized, category } : normalized;
            })
            : [];
        return {
            ...buildDefaultGCData(),
            ...(data || {}),
            projectTags: normalizeProjectTags(data && data.projectTags),
            sceneAppearanceProfiles: normalizeSceneAppearanceProfiles(data && data.sceneAppearanceProfiles),
            globalScripts: normalizeGlobalScripts(data && data.globalScripts),
            loadingScreen: normalizeLoadingScreenSettings(data && data.loadingScreen),
            globalVariableCategories,
            globalVars: normalizedGlobalVars
        };
    }

    function setGCData(data = {}) {
        windowRef.gcData = ensureGCDataShape(data);
        return windowRef.gcData;
    }

    function ensureFallbackDisplayState() {
        const merged = {
            ...(windowRef.gcData || buildDefaultGCData()),
            windowWidth: 1280,
            windowHeight: 720
        };
        setGCData(merged);
        if (typeof windowRef.reloadProjectTagsForCurrentProject === 'function') {
            windowRef.reloadProjectTagsForCurrentProject();
        } else {
            windowRef.projectTags = normalizeProjectTags((windowRef.gcData || {}).projectTags);
        }
        refreshProjectGUIViewport(false);

        const panel = documentRef.getElementById('panel-gamecontroller-container');
        if (panel) populateSceneDropdown();
    }

    let pendingSave = Promise.resolve();

    function queueSave(save) {
        const result = pendingSave.then(save);
        pendingSave = result.catch(() => {});
        return result;
    }

    async function writeGameControllerData(path, data) {
        const response = await windowRef.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, content: JSON.stringify(data, null, 2) })
        });
        if (!response.ok) {
            const result = await response.json().catch(() => ({}));
            throw new Error(result.error || `Save failed (${response.status})`);
        }
    }

    function saveGameControllerData(options = {}) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) return;
        return queueSave(() => saveSettings(projectRoot, options)).catch(error => {
            console.error('Save error:', error);
            alertUser('Error saving settings: ' + error);
        });
    }

    async function saveSettings(projectRoot, options) {
        if (getProjectRoot() !== projectRoot) return;
        const silentToast = options === true || !!options.silentToast;

        const baseData = ensureGCDataShape(windowRef.gcData || {});
        const snapshot = getGCDataFromUI();
        const uiData = ensureGCDataShape(snapshot);
        const mergedData = {
            ...baseData,
            ...uiData
        };
        if (Array.isArray(windowRef.projectTags) && windowRef.projectTags.length > 0) {
            mergedData.projectTags = normalizeProjectTags(windowRef.projectTags);
        }
        if (Array.isArray(windowRef.gcData?.sceneAppearanceProfiles)) {
            mergedData.sceneAppearanceProfiles = normalizeSceneAppearanceProfiles(windowRef.gcData.sceneAppearanceProfiles);
        }
        const data = ensureGCDataShape(mergedData);
        await writeGameControllerData(projectRoot + '/gameController.json', data);
        if (getProjectRoot() !== projectRoot) return;
        windowRef.__gameControllerUIController?.markGlobalRowsSaved(snapshot);
        setGCData(data);
        windowRef.projectTags = normalizeProjectTags(data.projectTags);
        syncInputConfigs();
        await applyGlobalLogicConfigToEngine(data, { forceReload: !!(getEngine() && getEngine().isPlaying) });
        await applyGlobalScriptsConfigToEngine(data, { forceReload: !!(getEngine() && getEngine().isPlaying) });
        if (!silentToast) showToast('Settings Applied', 'success');
    }

    function saveGlobalVariable(getChange) {
        const projectRoot = getProjectRoot();
        return queueSave(async () => {
            if (!projectRoot || getProjectRoot() !== projectRoot) {
                throw new Error('Open the project before saving this variable.');
            }
            const path = projectRoot + '/gameController.json';
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path), { cache: 'no-store' });
            if (!response.ok && response.status !== 404) throw new Error(`Could not read project settings (${response.status}).`);
            const data = response.ok ? await response.json() : buildDefaultGCData();
            if (getProjectRoot() !== projectRoot) throw new Error('The active project changed.');

            const { variable, slot, updatePreview } = getChange();
            const vars = Array.isArray(data.globalVars) ? [...data.globalVars] : [];
            const index = slot.index ?? vars.length;
            if (slot.index !== undefined && (!vars[index] || vars[index].name !== slot.name)) {
                throw new Error('The saved variable changed. Reopen Game Controller and try again.');
            }
            const previousCategories = Array.isArray(data.globalVariableCategories) ? data.globalVariableCategories : [];
            const categories = normalizeGlobalVariableCategories([...previousCategories, variable.category]);
            const category = findGlobalVariableCategory(categories, variable.category);
            vars[index] = category ? { ...normalizeGlobalVariable(variable), category } : normalizeGlobalVariable(variable);
            data.globalVars = vars;
            data.globalVariableCategories = categories;
            await writeGameControllerData(path, data);
            if (getProjectRoot() !== projectRoot) return;
            slot.index = index;
            slot.name = vars[index].name;
            updatePreview();
            const updated = { ...windowRef.gcData, globalVars: vars, globalVariableCategories: categories };
            setGCData(updated);
        });
    }

    function applyRenderingConfigToEngine(data) {
        const engine = getEngine();
        if (!engine || !data) return;

        const mip = data.useMipmaps !== undefined ? data.useMipmaps : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useMipmaps;
        const interfaceMip = data.useInterfaceMipmaps !== undefined ? data.useInterfaceMipmaps : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useInterfaceMipmaps;
        const aa = data.antialias !== undefined ? data.antialias : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.antialias;
        const vs = data.vsync !== undefined ? data.vsync : true;

        if (engine.applyMipmapSetting) engine.applyMipmapSetting(mip);
        if (engine.applyInterfaceMipmapSetting) engine.applyInterfaceMipmapSetting(interfaceMip);
        if (engine.applyAntialiasSetting) engine.applyAntialiasSetting(aa);
        if (engine.applyVsyncSetting) engine.applyVsyncSetting(vs);
    }

    async function applyGlobalLogicConfigToEngine(data, options = {}) {
        const engine = getEngine();
        if (!engine || typeof engine.configureGlobalLogicFromGameControllerData !== 'function') return;
        try {
            await engine.configureGlobalLogicFromGameControllerData(data, options);
        } catch (error) {
            console.error('Failed to apply global logic config:', error);
        }
    }

    async function applyGlobalScriptsConfigToEngine(data, options = {}) {
        const engine = getEngine();
        if (!engine || typeof engine.configureGlobalScriptsFromGameControllerData !== 'function') return;
        try {
            await engine.configureGlobalScriptsFromGameControllerData(data, options);
        } catch (error) {
            console.error('Failed to apply global scripts config:', error);
        }
    }

    async function loadGameControllerData() {
        const projectRoot = getProjectRoot();
        if (!projectRoot) return;

        const path = projectRoot + '/gameController.json';
        try {
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path));
            if (res.ok) {
                const data = ensureGCDataShape(await res.json());
                setGCData(data);
                if (typeof windowRef.reloadProjectTagsForCurrentProject === 'function') {
                    windowRef.reloadProjectTagsForCurrentProject();
                } else {
                    windowRef.projectTags = normalizeProjectTags(data.projectTags);
                }
                refreshProjectGUIViewport(false);
                applyRenderingConfigToEngine(data);
                await applyGlobalLogicConfigToEngine(data, { forceReload: false });
                await applyGlobalScriptsConfigToEngine(data, { forceReload: false });

                const panel = documentRef.getElementById('panel-gamecontroller-container');
                if (panel) setGCDataToUI(data);
            } else {
                ensureFallbackDisplayState();
            }
        } catch (error) {
            console.log('No gameController.json found or error loading it.');
            ensureFallbackDisplayState();
        }
    }

    const controller = {
        buildDefaultGCData,
        ensureGCDataShape,
        setGCData,
        saveGameControllerData,
        saveGlobalVariable,
        loadGameControllerData,
        installGlobals() {
            const merged = ensureGCDataShape(windowRef.gcData || {});
            windowRef.gcData = merged;
            windowRef.saveGameControllerData = saveGameControllerData;
            windowRef.loadGameControllerData = loadGameControllerData;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__gameControllerDataController = controller;
    setEditorContextValue('gameControllerDataController', controller);
    return controller;
}
