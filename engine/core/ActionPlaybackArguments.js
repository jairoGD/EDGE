const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function isPythonKeywordArguments(value) {
    return !!value
        && typeof value === 'object'
        && hasOwn(value, '__kwargtrans__');
}

export function resolveActionPlaybackArguments(rawArguments, leadingParameters = []) {
    const parameterNames = [
        ...leadingParameters,
        'actionName',
        'speed',
        'loop',
        'interruptMode',
        'blendIn',
        'blendOut',
        'influence',
        'playbackMode'
    ];
    const args = Array.from(rawArguments || []);
    const keywordIndex = args.findIndex(isPythonKeywordArguments);
    const keywordArguments = keywordIndex >= 0 ? args[keywordIndex] : null;
    const positionalArguments = keywordIndex >= 0 ? args.slice(0, keywordIndex) : args;
    const resolved = {};

    parameterNames.forEach((parameterName, index) => {
        resolved[parameterName] = positionalArguments[index];
    });

    if (keywordArguments) {
        parameterNames.forEach((parameterName) => {
            if (hasOwn(keywordArguments, parameterName)) {
                resolved[parameterName] = keywordArguments[parameterName];
            }
        });
        if (hasOwn(keywordArguments, 'mode')) {
            resolved.playbackMode = keywordArguments.mode;
        }
        if (hasOwn(keywordArguments, 'name') && !hasOwn(keywordArguments, 'actionName')) {
            resolved.actionName = keywordArguments.name;
        }
    }

    return resolved;
}
