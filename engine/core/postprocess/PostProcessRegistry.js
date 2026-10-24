import { ambientOcclusionPostProcessEffect } from './effects/ambientOcclusionEffect.js?v=2';
import { vignettePostProcessEffect } from './effects/vignetteEffect.js';
import { bloomPostProcessEffect } from './effects/bloomEffect.js';
import { outlinePostProcessEffect } from './effects/outlineEffect.js';
import { toonLinePostProcessEffect } from './effects/toonLineEffect.js?v=10';
import { mosaicPostProcessEffect } from './effects/mosaicEffect.js?v=4';
import { monochromePostProcessEffect } from './effects/monochromeEffect.js';
import { colorAdjustmentsPostProcessEffect } from './effects/colorAdjustmentsEffect.js';
import { solidColorPostProcessEffect } from './effects/solidColorEffect.js';
import { invertColorPostProcessEffect } from './effects/invertColorEffect.js';

const EFFECTS = [
    ambientOcclusionPostProcessEffect,
    vignettePostProcessEffect,
    bloomPostProcessEffect,
    outlinePostProcessEffect,
    toonLinePostProcessEffect,
    mosaicPostProcessEffect,
    monochromePostProcessEffect,
    colorAdjustmentsPostProcessEffect,
    solidColorPostProcessEffect,
    invertColorPostProcessEffect
];

const EFFECT_BY_ID = new Map();
const ALIAS_TO_ID = new Map();

EFFECTS.forEach((effect) => {
    const id = String(effect.id || '').toLowerCase().trim();
    if (!id) return;
    EFFECT_BY_ID.set(id, effect);
    ALIAS_TO_ID.set(id, id);
    const aliases = Array.isArray(effect.aliases) ? effect.aliases : [];
    aliases.forEach((alias) => {
        const key = String(alias || '').toLowerCase().trim();
        if (!key) return;
        ALIAS_TO_ID.set(key, id);
    });
});

const sortByOrder = (a, b) => {
    const orderA = Number(a && a.order);
    const orderB = Number(b && b.order);
    if (Number.isFinite(orderA) && Number.isFinite(orderB) && orderA !== orderB) {
        return orderA - orderB;
    }
    const labelA = String(a && a.label ? a.label : a && a.id ? a.id : '').toLowerCase();
    const labelB = String(b && b.label ? b.label : b && b.id ? b.id : '').toLowerCase();
    return labelA.localeCompare(labelB);
};

export function getPostProcessEffectCatalog() {
    return [...EFFECTS].sort(sortByOrder);
}

export function getPostProcessEffectDescriptor(effectId) {
    const key = normalizePostProcessEffect(effectId);
    if (!key || key === 'none') return null;
    return EFFECT_BY_ID.get(key) || null;
}

export function normalizePostProcessEffect(effect) {
    const normalized = String(effect || 'none').trim().toLowerCase();
    if (!normalized || normalized === 'none') return 'none';
    return ALIAS_TO_ID.get(normalized) || 'none';
}

export function normalizePostProcessNameList(listValue) {
    if (Array.isArray(listValue)) {
        return listValue
            .map((name) => String(name || '').trim())
            .filter((name) => name.length > 0);
    }

    if (typeof listValue === 'string') {
        return listValue
            .split(/[\n,;]+/)
            .map((name) => name.trim())
            .filter((name) => name.length > 0);
    }

    if (listValue == null) return [];
    const single = String(listValue).trim();
    return single ? [single] : [];
}

export function createDefaultPostProcessConfig() {
    const defaults = {
        effect: 'none',
        enabled: true
    };

    EFFECTS.forEach((effect) => {
        const source = (effect && effect.defaults && typeof effect.defaults === 'object') ? effect.defaults : {};
        Object.assign(defaults, source);
    });

    if (!Array.isArray(defaults.outlineObjectNames)) defaults.outlineObjectNames = [];
    if (typeof defaults.outlineObjects !== 'string') defaults.outlineObjects = '';
    return defaults;
}

export function createDefaultScenePostProcessEntry(effect = 'ambient occlusion') {
    const normalizedEffect = normalizePostProcessEffect(effect);
    const descriptor = getPostProcessEffectDescriptor(normalizedEffect) || getPostProcessEffectDescriptor('ambient occlusion');
    const entry = {
        effect: descriptor ? descriptor.id : 'ambient occlusion',
        enabled: true
    };
    if (descriptor && descriptor.defaults && typeof descriptor.defaults === 'object') {
        Object.assign(entry, descriptor.defaults);
    }

    if (entry.outlineObjectNames && !Array.isArray(entry.outlineObjectNames)) {
        entry.outlineObjectNames = normalizePostProcessNameList(entry.outlineObjectNames);
    }
    if (entry.outlineObjectNames && typeof entry.outlineObjects !== 'string') {
        entry.outlineObjects = entry.outlineObjectNames.join(', ');
    }
    return entry;
}

export function normalizeScenePostProcessEntry(entry, fallbackEffect = 'ambient occlusion') {
    const source = (entry && typeof entry === 'object') ? entry : {};
    const effectId = normalizePostProcessEffect(source.effect || source.filter || fallbackEffect);
    if (effectId === 'none') return null;

    const descriptor = getPostProcessEffectDescriptor(effectId);
    if (!descriptor) return null;

    const normalized = {
        effect: descriptor.id,
        enabled: source.enabled === undefined ? true : !!source.enabled
    };

    if (descriptor.defaults && typeof descriptor.defaults === 'object') {
        Object.assign(normalized, descriptor.defaults);
    }

    if (typeof descriptor.normalizeConfig === 'function') {
        Object.assign(normalized, descriptor.normalizeConfig(source, {
            normalizeNameList: normalizePostProcessNameList
        }));
    }

    if (normalized.outlineObjectNames && !Array.isArray(normalized.outlineObjectNames)) {
        normalized.outlineObjectNames = normalizePostProcessNameList(normalized.outlineObjectNames);
    }
    if (Array.isArray(normalized.outlineObjectNames)) {
        normalized.outlineObjects = normalized.outlineObjectNames.join(', ');
    }

    return normalized;
}
