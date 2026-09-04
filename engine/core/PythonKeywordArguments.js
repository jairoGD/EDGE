const PYTHON_KEYWORD_MARKER = '__kwargtrans__';
const TRANSCRYPT_OBJECT_CONSTRUCTOR = 'constructor';
const WRAPPED_METHOD = Symbol.for('edge.pythonKeywordArguments.wrappedMethod');
const INSTALLED_TARGET = Symbol.for('edge.pythonKeywordArguments.installedTarget');

export function isPythonKeywordArguments(value) {
    return !!(
        value
        && typeof value === 'object'
        && Object.prototype.hasOwnProperty.call(value, PYTHON_KEYWORD_MARKER)
    );
}

function findParameterList(source) {
    const openIndex = source.indexOf('(');
    if (openIndex < 0) {
        const arrowMatch = /^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*=>/.exec(source);
        return arrowMatch ? arrowMatch[1] : '';
    }

    let depth = 0;
    let quote = '';
    let escaped = false;
    for (let index = openIndex; index < source.length; index++) {
        const character = source[index];
        if (quote) {
            if (escaped) {
                escaped = false;
            } else if (character === '\\') {
                escaped = true;
            } else if (character === quote) {
                quote = '';
            }
            continue;
        }
        if (character === '"' || character === "'" || character === '`') {
            quote = character;
            continue;
        }
        if (character === '(') depth += 1;
        if (character === ')') {
            depth -= 1;
            if (depth === 0) return source.slice(openIndex + 1, index);
        }
    }
    return '';
}

function splitTopLevelParameters(source) {
    const parameters = [];
    let start = 0;
    let depth = 0;
    let quote = '';
    let escaped = false;
    for (let index = 0; index <= source.length; index++) {
        const character = source[index] || ',';
        if (quote) {
            if (escaped) {
                escaped = false;
            } else if (character === '\\') {
                escaped = true;
            } else if (character === quote) {
                quote = '';
            }
            continue;
        }
        if (character === '"' || character === "'" || character === '`') {
            quote = character;
            continue;
        }
        if (character === '(' || character === '[' || character === '{') depth += 1;
        if (character === ')' || character === ']' || character === '}') depth = Math.max(0, depth - 1);
        if (character === ',' && depth === 0) {
            const parameter = source.slice(start, index).trim();
            if (parameter) parameters.push(parameter);
            start = index + 1;
        }
    }
    return parameters;
}

export function getCallableParameterNames(callable) {
    if (typeof callable !== 'function') return [];
    const source = Function.prototype.toString.call(callable);
    const parameterList = findParameterList(source);
    if (!parameterList.trim()) return [];
    return splitTopLevelParameters(parameterList)
        .map((parameter) => {
            const normalized = parameter.replace(/^\.\.\.\s*/, '').trim();
            const match = /^([A-Za-z_$][\w$]*)/.exec(normalized);
            return match ? match[1] : '';
        })
        .filter(Boolean);
}

function normalizeSignature(parameterNames) {
    return (Array.isArray(parameterNames) ? parameterNames : []).map((entry) => {
        const aliases = Array.isArray(entry) ? entry : String(entry || '').split('|');
        return aliases.map((name) => String(name || '').trim()).filter(Boolean);
    });
}

export function resolvePythonKeywordArguments(callArguments, parameterNames, callableName = 'function') {
    const supplied = Array.from(callArguments || []);
    const keywordArguments = supplied.length > 0 && isPythonKeywordArguments(supplied[supplied.length - 1])
        ? supplied.pop()
        : null;
    if (!keywordArguments) return supplied;

    const signature = normalizeSignature(parameterNames);
    const parameterIndexByName = new Map();
    signature.forEach((aliases, index) => aliases.forEach((name) => parameterIndexByName.set(name, index)));
    const positionalCount = supplied.length;

    Object.keys(keywordArguments).forEach((name) => {
        // Transcrypt's __kwargtrans__ helper mutates every keyword container with
        // both `__kwargtrans__ = null` and `constructor = Object`. Neither entry
        // was written by the Python caller, so they must not participate in
        // JavaScript signature validation.
        if (name === PYTHON_KEYWORD_MARKER || name === TRANSCRYPT_OBJECT_CONSTRUCTOR) return;
        const parameterIndex = parameterIndexByName.get(name);
        if (parameterIndex === undefined) {
            throw new TypeError(`${callableName}() got an unexpected keyword argument '${name}'`);
        }
        if (parameterIndex < positionalCount) {
            throw new TypeError(`${callableName}() got multiple values for argument '${name}'`);
        }
        while (supplied.length <= parameterIndex) supplied.push(undefined);
        supplied[parameterIndex] = keywordArguments[name];
    });
    return supplied;
}

export function wrapPythonKeywordCallable(callable, parameterNames = null, callableName = '') {
    if (typeof callable !== 'function' || callable[WRAPPED_METHOD]) return callable;
    const signature = normalizeSignature(parameterNames || getCallableParameterNames(callable));
    if (signature.length === 0) return callable;
    const displayName = callableName || callable.name || 'function';

    const wrapped = function (...args) {
        if (!isPythonKeywordArguments(args[args.length - 1])) {
            return Reflect.apply(callable, this, args);
        }
        const resolved = resolvePythonKeywordArguments(args, signature, displayName);
        return Reflect.apply(callable, this, resolved);
    };
    Object.defineProperty(wrapped, WRAPPED_METHOD, {
        configurable: false,
        enumerable: false,
        value: { callable, signature }
    });
    return wrapped;
}

export function installPythonKeywordArgumentSupport(target, options = {}) {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) return 0;
    const include = Array.isArray(options.include) ? new Set(options.include) : null;
    const exclude = new Set(Array.isArray(options.exclude) ? options.exclude : []);
    const signatures = options.signatures && typeof options.signatures === 'object'
        ? options.signatures
        : {};
    const includeInherited = options.includeInherited === true;
    let installedCount = 0;
    let cursor = target;
    const visitedNames = new Set();

    while (cursor && cursor !== Object.prototype) {
        for (const name of Object.getOwnPropertyNames(cursor)) {
            if (name === 'constructor' || name.startsWith('_') || visitedNames.has(name)) continue;
            visitedNames.add(name);
            if ((include && !include.has(name)) || exclude.has(name)) continue;
            const descriptor = Object.getOwnPropertyDescriptor(cursor, name);
            if (!descriptor || typeof descriptor.value !== 'function') continue;
            const signature = signatures[name] || getCallableParameterNames(descriptor.value);
            const wrapped = wrapPythonKeywordCallable(descriptor.value, signature, name);
            if (wrapped === descriptor.value) continue;
            Object.defineProperty(cursor, name, { ...descriptor, value: wrapped });
            installedCount += 1;
        }
        if (!includeInherited) break;
        cursor = Object.getPrototypeOf(cursor);
    }

    if (Object.isExtensible(target) && !Object.prototype.hasOwnProperty.call(target, INSTALLED_TARGET)) {
        Object.defineProperty(target, INSTALLED_TARGET, {
            configurable: false,
            enumerable: false,
            value: true
        });
    }
    return installedCount;
}
