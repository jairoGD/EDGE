function variableValue(variables, name) {
    const variable = Array.isArray(variables)
        ? variables.find((entry) => String(entry?.name || '').trim() === name)
        : null;
    return variable ? variable.value : undefined;
}

function boolValue(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return value.trim().toLowerCase() === 'true';
    return false;
}

export function animatorConditionMatches(condition, parameter, objectVariables, globalVariables) {
    if (!parameter) return false;
    const variables = parameter.scope === 'global' ? globalVariables : objectVariables;
    const value = variableValue(variables, parameter.name);
    if (value === undefined) return false;
    if (parameter.type === 'bool') {
        const expected = condition.operator === 'false' ? false : true;
        return boolValue(value) === expected;
    }
    if (parameter.type === 'string') {
        if (typeof value !== 'string') return false;
        const expected = String(condition.value ?? '');
        if (condition.operator === 'equal') return value === expected;
        if (condition.operator === 'notEqual') return value !== expected;
        return false;
    }
    const actual = Number(value);
    const expected = Number(condition.value);
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
    switch (condition.operator) {
        case 'equal': return actual === expected;
        case 'notEqual': return actual !== expected;
        case 'greater': return actual > expected;
        case 'less': return actual < expected;
        default: return false;
    }
}

export function chooseAnimatorTransition(document, stateId, normalizedTime, objectVariables, globalVariables) {
    const parameters = new Map((document.parameters || []).map((entry) => [entry.id, entry]));
    return (document.transitions || []).find((transition) => {
        if (transition.from !== stateId) return false;
        if (transition.hasExitTime && normalizedTime < transition.exitTime) return false;
        return (transition.conditions || []).every((condition) => animatorConditionMatches(
            condition, parameters.get(condition.parameterId), objectVariables, globalVariables
        ));
    }) || null;
}
