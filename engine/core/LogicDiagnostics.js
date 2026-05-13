const DEFAULT_LOGIC_DIAGNOSTIC_LOCALE = 'en';

const LOGIC_DIAGNOSTIC_CATALOGS = new Map();

function cloneMessages(messages) {
    const next = {};
    if (!messages || typeof messages !== 'object') return next;
    Object.keys(messages).forEach((key) => {
        next[String(key)] = String(messages[key]);
    });
    return next;
}

function normalizeLocale(locale) {
    return String(locale || '').trim();
}

function stableStringify(value) {
    if (value === null || value === undefined) return JSON.stringify(value);
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return '[' + value.map((item) => stableStringify(item)).join(',') + ']';
    }
    if (value instanceof Error) {
        return stableStringify({
            name: value.name || 'Error',
            message: value.message || String(value)
        });
    }
    if (typeof value === 'object') {
        const keys = Object.keys(value).sort();
        return '{' + keys.map((key) => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}';
    }
    return JSON.stringify(String(value));
}

function stringifyDiagnosticParam(value) {
    if (value === undefined) return 'undefined';
    if (value === null) return 'null';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (value instanceof Error) return value.message || String(value);
    if (typeof value === 'object') {
        if (value && typeof value.name === 'string' && value.name.trim()) return value.name;
        try {
            return JSON.stringify(value);
        } catch (_error) {
            return Object.prototype.toString.call(value);
        }
    }
    return String(value);
}

function formatLogicDiagnosticTemplate(template, params = {}) {
    return String(template || '').replace(/\{([^}]+)\}/g, (_match, rawKey) => {
        const key = String(rawKey || '').trim();
        return stringifyDiagnosticParam(params[key]);
    });
}

export function registerLogicDiagnosticMessages(locale, messages) {
    const normalizedLocale = normalizeLocale(locale) || DEFAULT_LOGIC_DIAGNOSTIC_LOCALE;
    const current = LOGIC_DIAGNOSTIC_CATALOGS.get(normalizedLocale) || {};
    LOGIC_DIAGNOSTIC_CATALOGS.set(normalizedLocale, {
        ...current,
        ...cloneMessages(messages)
    });
}

export function resolveLogicDiagnosticLocale(preferredLocale) {
    const preferred = normalizeLocale(preferredLocale);
    const candidates = [];
    if (preferred) {
        candidates.push(preferred);
        const dashIndex = preferred.indexOf('-');
        if (dashIndex > 0) candidates.push(preferred.slice(0, dashIndex));
    }
    candidates.push(DEFAULT_LOGIC_DIAGNOSTIC_LOCALE);

    for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (LOGIC_DIAGNOSTIC_CATALOGS.has(candidate)) return candidate;
    }
    return DEFAULT_LOGIC_DIAGNOSTIC_LOCALE;
}

export function createLogicDiagnosticSignature(id, params = {}) {
    return `${String(id || '')}::${stableStringify(params || {})}`;
}

export function createLogicDiagnosticMessage(id, params = {}, preferredLocale) {
    const normalizedId = String(id || '').trim();
    const locale = resolveLogicDiagnosticLocale(preferredLocale);
    const localeCatalog = LOGIC_DIAGNOSTIC_CATALOGS.get(locale) || {};
    const fallbackCatalog = LOGIC_DIAGNOSTIC_CATALOGS.get(DEFAULT_LOGIC_DIAGNOSTIC_LOCALE) || {};
    const template = localeCatalog[normalizedId] || fallbackCatalog[normalizedId] || normalizedId;

    return {
        id: normalizedId,
        locale,
        message: formatLogicDiagnosticTemplate(template, params || {}),
        signature: createLogicDiagnosticSignature(normalizedId, params || {})
    };
}

registerLogicDiagnosticMessages('en', {
    'logic.nodeExecution.failed': 'Node execution failed.',
    'logic.nodeExecution.depthLimit': 'Node execution stopped due to safety depth limit (possible execution loop).',
    'logic.dataResolution.cycle': '{nodeLabel} detected a cyclic data dependency while resolving "{fieldId}".',
    'logic.getObject.notFound': 'GET OBJECT could not find "{objectName}".',
    'logic.group.definitionMissing': 'Group definition not found for group id "{groupId}".',
    'logic.group.cyclicDependency': 'Cyclic group dependency detected. Group expansion skipped for "{groupId}".',
    'logic.group.maxPassLimit': 'Group expansion stopped due to the max pass safety limit.',
    'logic.jit.compilationFailed': 'JIT compilation failed.',
    'logic.jit.executionFailed': 'JIT execution failed. Falling back to the interpreter.',
    'logic.target.unresolved': '{nodeLabel} could not resolve target "{targetHint}".',
    'logic.spawnPrefab.missingAsset': 'SPAWN PREFAB requires a prefab asset.',
    'logic.spawnPrefab.preloadFailed': 'Failed to preload prefab for SPAWN PREFAB: "{prefabPath}".',
    'logic.spawnPrefab.notReady': 'Prefab is not preloaded yet for SPAWN PREFAB: "{prefabPath}".',
    'logic.setScene.invalidPath': 'SET SCENE requires a scene inside the project scenes folder.',
    'logic.setScene.failed': 'SET SCENE failed.',
    'logic.reloadScene.missingCurrent': 'RELOAD SCENE could not find the current scene path.',
    'logic.reloadScene.failed': 'RELOAD SCENE failed.',
    'logic.setCamera.invalidTarget': 'SET CAMERA target is invalid or does not contain a camera component.',
    'logic.setFullscreen.editorUnsupported': 'SET FULLSCREEN is ignored while the game runs inside the editor.',
    'logic.setFullscreen.failed': 'SET FULLSCREEN failed.',
    'logic.setActive.invalidTarget': 'SET ACTIVE requires a valid target object.',
    'logic.destroy.invalidTarget': 'DESTROY OBJECT requires a valid target object.',
    'logic.setParent.invalidTarget': 'SET PARENT requires a valid target object.',
    'logic.setParent.invalidParent': 'SET PARENT requires a valid parent object.',
    'logic.setParent.invalidHierarchy': 'SET PARENT cannot parent an object to itself or to one of its own children.',
    'logic.clearParent.invalidTarget': 'CLEAR PARENT requires a valid target object.',
    'logic.lookAt.invalidTarget': 'LOOK AT requires a valid target object.',
    'logic.lookAt.invalidFocus': 'LOOK AT requires a valid object or position to look at.',
    'logic.setTimeScale.invalidValue': 'SET TIME SCALE requires a value greater than or equal to 0.',
    'logic.stopAction.invalidTarget': 'STOP ACTION requires a valid target object.',
    'logic.stopAction.missingAction': 'STOP ACTION could not find the requested action on "{objectName}".',
    'logic.setActionSpeed.invalidTarget': 'SET ACTION SPEED requires a valid target object.',
    'logic.setActionSpeed.missingAction': 'SET ACTION SPEED could not find the requested action on "{objectName}".',
    'logic.variable.overwritten': 'NEW VAR found existing variable "{varName}" on "{objectName}" and overwrote it.',
    'logic.variable.alreadyExists': 'The variable "{varName}" already exists in the object "{objectName}".',
    'logic.variable.operationTypeMismatch': '{nodeLabel} cannot apply "{operation}" to variable type "{variableType}" with value type "{valueType}".',
    'logic.trigger.invalidOwnerType': 'ON TRIGGER nodes only run on objects whose Physics Type is Trigger. "{objectName}" is not Trigger.',
    'logic.playSound.missingPath': 'PLAY SOUND requires a sound asset path.',
    'logic.replaceMesh.failed': 'REPLACE MESH failed.',
    'logic.replaceMesh.invalidTarget': 'REPLACE MESH requires a valid target object.',
    'logic.replaceMesh.missingSourceModel': 'REPLACE MESH requires a source model.',
    'logic.replaceMesh.missingTargetModel': 'REPLACE MESH target object has no .model (meshPath).',
    'logic.replaceMesh.reason': 'REPLACE MESH could not continue: {reason}.',
    'logic.2dAnimation.materialNotFound': '2D Animation could not find material "{materialName}".',
    'logic.2dAnimation.ownerMaterialMismatch': '2D Animation target "{objectName}" does not use material "{materialName}".',
    'logic.2dAnimation.noAnimatedLayer': '2D Animation could not find an animated sprite layer in material "{materialName}".',
    'logic.2dAnimation.animationNotFound': '2D Animation could not find animation "{animationName}" in material "{materialName}".'
});
