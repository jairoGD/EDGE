const uid = () => globalThis.crypto?.randomUUID?.() || `animator-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.min(max, Math.max(min, finite(value, min)));

export const ANIMATOR_PARAMETER_TYPES = Object.freeze(['bool', 'int', 'float', 'string']);
export const ANIMATOR_START_ID = '__start__';
const ENGINE_TYPES = Object.freeze({ Boolean: 'bool', Int: 'int', Float: 'float', String: 'string' });

export function getAnimatorGlobalVariables(gcData) {
    const variables = Array.isArray(gcData?.globalVars) ? gcData.globalVars : [];
    const seen = new Set();
    return variables.flatMap((variable) => {
        const name = String(variable?.name || '').trim();
        const type = ENGINE_TYPES[variable?.type];
        if (!name || !type || seen.has(name)) return [];
        seen.add(name);
        return [{ name, type }];
    }).sort((a, b) => a.name.localeCompare(b.name));
}

export function createAnimatorDocument(name = 'Animator') {
    return {
        assetType: 'edge-animator', version: 2, name, parameters: [], masks: [],
        layers: [createAnimatorLayer('Base')]
    };
}

export function createAnimatorLayer(name = 'Layer') {
    return {
        id: uid(), name, mode: 'override', maskId: '', weight: 1,
        weightParameterId: '', smoothTime: 0, referenceTime: 0,
        start: { x: 40, y: 130 }, defaultStateId: null, states: [], transitions: []
    };
}

export function createAnimatorMask(name = 'Mask') {
    return { id: uid(), name, bones: [] };
}

export function createAnimatorState(name = 'State', x = 80, y = 80) {
    return { id: uid(), name, actionPath: '', x, y, speed: 1, loop: true };
}

export function createAnimatorTransition(from, to) {
    return {
        id: uid(), from, to, hasExitTime: true, exitTime: 0.75,
        duration: 0.25, durationUnit: 'seconds', offset: 0,
        blendCurve: 'smooth', conditions: []
    };
}

export function createAnimatorParameter(name = 'Parameter', type = 'bool') {
    const normalizedType = ANIMATOR_PARAMETER_TYPES.includes(type) ? type : 'bool';
    return { id: uid(), scope: 'local', name, type: normalizedType };
}

export function createAnimatorCondition(parameter) {
    const numeric = parameter.type === 'float' || parameter.type === 'int';
    return {
        id: uid(), parameterId: parameter.id,
        operator: numeric || parameter.type === 'string' ? 'equal' : 'true',
        value: numeric ? 0 : parameter.type === 'string' ? '' : true
    };
}

export function normalizeAnimatorDocument(raw) {
    if (!raw || raw.assetType !== 'edge-animator' || ![1, 2].includes(raw.version)) {
        throw new Error('This file is not an EDGE Animator asset.');
    }
    const document = createAnimatorDocument(String(raw.name || 'Animator'));
    document.parameters = (Array.isArray(raw.parameters) ? raw.parameters : []).map((entry) => {
        const type = ANIMATOR_PARAMETER_TYPES.includes(entry?.type) ? entry.type : 'bool';
        return {
            id: String(entry?.id || uid()), scope: entry?.scope === 'global' ? 'global' : 'local',
            name: String(entry?.name || 'Parameter'), type
        };
    });
    document.masks = (Array.isArray(raw.masks) ? raw.masks : []).map((entry) => ({
        id: String(entry.id || uid()), name: String(entry.name || 'Mask'),
        bones: [...new Set((Array.isArray(entry.bones) ? entry.bones : []).map(String).filter(Boolean))]
    }));
    // Upgrade the old single graph once; the editor and runtime only use layers.
    const layers = raw.version === 1 ? [{ ...raw, name: 'Base' }] : raw.layers;
    document.layers = (Array.isArray(layers) && layers.length ? layers : [{}]).map((source, index) => {
        const layer = { ...createAnimatorLayer(index ? 'Layer' : 'Base'),
            id: String(source.id || uid()), name: String(source.name || (index ? 'Layer' : 'Base')),
            mode: index && source.mode === 'additive' ? 'additive' : 'override',
            maskId: index ? String(source.maskId || '') : '',
            weight: index ? clamp(source.weight ?? 1, 0, 1) : 1,
            weightParameterId: index ? String(source.weightParameterId || '') : '',
            smoothTime: Math.max(0, finite(source.smoothTime)),
            referenceTime: Math.max(0, finite(source.referenceTime)),
            start: { x: finite(source.start?.x, 40), y: finite(source.start?.y, 130) }
        };
        layer.states = (Array.isArray(source.states) ? source.states : []).map((entry) => ({
            id: String(entry?.id || uid()), name: String(entry?.name || 'State'),
            actionPath: String(entry?.actionPath || '').replace(/\\/g, '/'),
            x: finite(entry?.x, 80), y: finite(entry?.y, 80),
            speed: Math.max(0.01, finite(entry?.speed, 1)), loop: entry?.loop !== false
        }));
        const stateIds = new Set(layer.states.map((state) => state.id));
        layer.defaultStateId = stateIds.has(source.defaultStateId) ? source.defaultStateId : (layer.states[0]?.id || null);
        const parameterIds = new Set(document.parameters.map((parameter) => parameter.id));
        layer.transitions = (Array.isArray(source.transitions) ? source.transitions : [])
            .filter((entry) => stateIds.has(entry?.from) && stateIds.has(entry?.to) && entry.from !== entry.to)
            .map((entry) => ({
                id: String(entry.id || uid()), from: entry.from, to: entry.to,
                hasExitTime: entry.hasExitTime !== false, exitTime: Math.max(0, finite(entry.exitTime, 0.75)),
                duration: Math.max(0, finite(entry.duration, 0.25)),
                durationUnit: entry.durationUnit === 'normalized' ? 'normalized' : 'seconds',
                offset: clamp(entry.offset, 0, 1), blendCurve: entry.blendCurve === 'linear' ? 'linear' : 'smooth',
                conditions: (Array.isArray(entry.conditions) ? entry.conditions : [])
                    .filter((condition) => parameterIds.has(condition?.parameterId))
                    .map((condition) => ({
                        id: String(condition.id || uid()), parameterId: condition.parameterId,
                        operator: String(condition.operator || 'true'), value: condition.value
                    }))
            }));
        return layer;
    });
    return document;
}

export function validateAnimatorDocument(document, globalVariables = null) {
    if (!document.layers?.length) return 'An Animator needs a Base layer.';
    const names = new Set();
    for (const parameter of document.parameters) {
        const name = parameter.name.trim();
        if (!name) return parameter.scope === 'global' ? 'Select a global variable.' : 'Every local variable needs a name.';
        if (!ANIMATOR_PARAMETER_TYPES.includes(parameter.type)) return `Unsupported parameter type: ${parameter.type}`;
        if (parameter.scope !== 'local' && parameter.scope !== 'global') return `Invalid parameter scope: ${parameter.scope}`;
        const key = `${parameter.scope}:${name}`;
        if (names.has(key)) return `Duplicate parameter: ${name}`;
        names.add(key);
        if (parameter.scope === 'global' && globalVariables) {
            const global = globalVariables.find((variable) => variable.name === name);
            if (!global) return `Missing global variable: ${name}`;
            if (global.type !== parameter.type) return `Global variable type changed: ${name}`;
        }
    }
    const layerNames = new Set();
    for (const layer of document.layers) {
        if (!layer.name.trim() || layerNames.has(layer.name.trim())) return 'Every layer needs a unique name.';
        layerNames.add(layer.name.trim());
        if (layer.maskId && !document.masks.some((mask) => mask.id === layer.maskId)) return `Missing mask on layer ${layer.name}.`;
        if (layer.weightParameterId && !document.parameters.some((parameter) => parameter.id === layer.weightParameterId && parameter.type === 'float')) {
            return `Layer ${layer.name} needs a Float weight variable.`;
        }
        if (layer.states.length && !layer.states.some((state) => state.id === layer.defaultStateId)) return 'Start needs a destination state.';
        for (const transition of layer.transitions) {
            if (!transition.hasExitTime && !transition.conditions.length) {
                return 'A transition without Exit Time needs at least one condition.';
            }
            if (transition.conditions.some((condition) => !document.parameters.some((parameter) => parameter.id === condition.parameterId))) {
                return 'A transition refers to a missing parameter.';
            }
        }
    }
    return '';
}
