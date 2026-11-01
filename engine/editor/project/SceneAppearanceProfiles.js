import { normalizeSceneSkySettings } from '../../core/SceneSkySettings.js?v=1';
import { normalizeSceneAmbientSettings } from '../../core/SceneAmbientLighting.js';

export const SCENE_APPEARANCE_PROFILE_VERSION = 1;

function cloneJson(value, fallback) {
    if (value === undefined || value === null) return fallback;
    try {
        return JSON.parse(JSON.stringify(value));
    } catch (_error) {
        return fallback;
    }
}

function normalizeProfileName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
}

function normalizeProfileId(value, fallback) {
    const normalized = String(value || '').trim().replace(/[^a-zA-Z0-9_.:-]+/g, '-').slice(0, 120);
    return normalized || fallback;
}

function cloneLightingWithoutSceneBinding(value) {
    const lighting = cloneJson(value, {});
    if (lighting && typeof lighting === 'object') delete lighting.directionalLightUUID;
    return lighting;
}

export function normalizeSceneAppearanceSettings(source = {}) {
    const intensity = Number(source.ambientIntensity);
    return {
        ambientIntensity: Number.isFinite(intensity) ? intensity : 0.5,
        ambientColor: source.ambientColor !== undefined ? cloneJson(source.ambientColor, 0xffffff) : 0xffffff,
        sceneAmbient: normalizeSceneAmbientSettings(source.sceneAmbient),
        isLit: source.isLit !== false,
        sceneLighting: cloneLightingWithoutSceneBinding(source.sceneLighting),
        sceneSky: normalizeSceneSkySettings(source.sceneSky),
        sceneBackground: cloneJson(source.sceneBackground, {}),
        sceneClouds: cloneJson(source.sceneClouds, {}),
        sceneMist: cloneJson(source.sceneMist, {}),
        scenePostProcessStack: Array.isArray(source.scenePostProcessStack)
            ? cloneJson(source.scenePostProcessStack, [])
            : []
    };
}

export function normalizeSceneAppearanceProfiles(source) {
    if (!Array.isArray(source)) return [];
    const profiles = [];
    const usedIds = new Set();
    const usedNames = new Set();
    source.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') return;
        const name = normalizeProfileName(entry.name);
        if (!name || usedNames.has(name.toLowerCase())) return;
        let id = normalizeProfileId(entry.id, `scene-profile-${index + 1}`);
        const baseId = id;
        let suffix = 2;
        while (usedIds.has(id)) {
            id = `${baseId}-${suffix}`;
            suffix += 1;
        }
        usedIds.add(id);
        usedNames.add(name.toLowerCase());
        profiles.push({
            id,
            name,
            version: SCENE_APPEARANCE_PROFILE_VERSION,
            settings: normalizeSceneAppearanceSettings(entry.settings)
        });
    });
    return profiles;
}

export function createSceneAppearanceProfileId(name, existingProfiles = []) {
    const base = normalizeProfileName(name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'profile';
    const used = new Set(normalizeSceneAppearanceProfiles(existingProfiles).map((profile) => profile.id));
    let id = `scene-profile:${base}`;
    let suffix = 2;
    while (used.has(id)) {
        id = `scene-profile:${base}-${suffix}`;
        suffix += 1;
    }
    return id;
}

export function captureSceneAppearanceSettings(engine) {
    if (!engine) return normalizeSceneAppearanceSettings();
    return normalizeSceneAppearanceSettings({
        ambientIntensity: engine.ambientIntensity,
        ambientColor: engine.ambientColor,
        sceneAmbient: engine.sceneAmbient,
        isLit: engine.isLit,
        sceneLighting: engine.sceneLighting,
        sceneSky: engine.sceneSky,
        sceneBackground: engine.sceneBackground,
        sceneClouds: engine.sceneClouds,
        sceneMist: engine.sceneMist,
        scenePostProcessStack: typeof engine.getScenePostProcessStack === 'function'
            ? engine.getScenePostProcessStack()
            : engine.scenePostProcessStack
    });
}

export function sceneAppearanceSettingsEqual(left, right) {
    return JSON.stringify(normalizeSceneAppearanceSettings(left))
        === JSON.stringify(normalizeSceneAppearanceSettings(right));
}

export function applySceneAppearanceSettings(engine, source = {}) {
    if (!engine) return null;
    const settings = normalizeSceneAppearanceSettings(source);
    const directionalLightUUID = String(engine.sceneLighting?.directionalLightUUID || '');

    if (typeof engine.setAmbientLight === 'function') {
        engine.setAmbientLight(settings.ambientIntensity, settings.ambientColor);
    }
    if (typeof engine.setSceneAmbientSettings === 'function') {
        engine.setSceneAmbientSettings(settings.sceneAmbient);
    }
    if (typeof engine.setLightingEnabled === 'function') {
        engine.setLightingEnabled(settings.isLit);
    }
    if (typeof engine.setSceneLightingSettings === 'function') {
        engine.setSceneLightingSettings({
            ...settings.sceneLighting,
            directionalLightUUID
        });
    }
    if (typeof engine.setSceneSkySettings === 'function') {
        engine.setSceneSkySettings(settings.sceneSky);
    }
    if (typeof engine.setSceneBackgroundSettings === 'function') {
        engine.setSceneBackgroundSettings(settings.sceneBackground);
    }
    if (typeof engine.setSceneCloudSettings === 'function') {
        engine.setSceneCloudSettings(settings.sceneClouds);
    }
    if (typeof engine.setSceneMistSettings === 'function') {
        engine.setSceneMistSettings(settings.sceneMist);
    }
    if (typeof engine.setScenePostProcessStack === 'function') {
        engine.setScenePostProcessStack(settings.scenePostProcessStack);
    }
    if (typeof engine.updateLighting === 'function') engine.updateLighting();
    return captureSceneAppearanceSettings(engine);
}
