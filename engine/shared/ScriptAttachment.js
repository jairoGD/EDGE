export const SCRIPT_EXECUTION_MODES = Object.freeze({
    START: 'Start',
    UPDATE: 'Update',
    ON_CLICK: 'On Click'
});

export function normalizeScriptFunctionName(value) {
    const name = String(value || '').trim();
    return /^[A-Za-z_$][\w$]*$/.test(name) ? name : '';
}

export function normalizeScriptExecutionMode(value, allowOnClick = false) {
    const normalized = String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (normalized === 'update') return SCRIPT_EXECUTION_MODES.UPDATE;
    if (allowOnClick && (normalized === 'onclick' || normalized === 'click')) {
        return SCRIPT_EXECUTION_MODES.ON_CLICK;
    }
    return SCRIPT_EXECUTION_MODES.START;
}

function addFunctionName(output, seen, value) {
    const name = normalizeScriptFunctionName(value);
    if (!name || seen.has(name)) return;
    seen.add(name);
    output.push(name);
}

function extractPythonFunctionNames(source) {
    const output = [];
    const seen = new Set();
    const pattern = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gm;
    let match = null;
    while ((match = pattern.exec(source)) !== null) {
        addFunctionName(output, seen, match[1]);
    }
    return output;
}

function maskJavaScriptLiterals(source) {
    const input = String(source || '');
    let output = '';
    let state = 'code';
    let quote = '';

    for (let index = 0; index < input.length; index += 1) {
        const character = input[index];
        const next = input[index + 1];

        if (state === 'line-comment') {
            if (character === '\n') {
                state = 'code';
                output += '\n';
            } else {
                output += ' ';
            }
            continue;
        }

        if (state === 'block-comment') {
            if (character === '*' && next === '/') {
                output += '  ';
                index += 1;
                state = 'code';
            } else {
                output += character === '\n' ? '\n' : ' ';
            }
            continue;
        }

        if (state === 'string') {
            if (character === '\\') {
                output += ' ';
                if (index + 1 < input.length) {
                    output += input[index + 1] === '\n' ? '\n' : ' ';
                    index += 1;
                }
                continue;
            }
            if (character === quote) {
                state = 'code';
                quote = '';
            }
            output += character === '\n' ? '\n' : ' ';
            continue;
        }

        if (character === '/' && next === '/') {
            output += '  ';
            index += 1;
            state = 'line-comment';
            continue;
        }
        if (character === '/' && next === '*') {
            output += '  ';
            index += 1;
            state = 'block-comment';
            continue;
        }
        if (character === '"' || character === "'" || character === '`') {
            quote = character;
            state = 'string';
            output += ' ';
            continue;
        }
        output += character;
    }

    return output;
}

function extractJavaScriptFunctionNames(source) {
    const masked = maskJavaScriptLiterals(source);
    const output = [];
    const seen = new Set();
    const declarations = /^(?:\s*export\s+)?\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/;
    const assignments = /^(?:\s*export\s+)?\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>)/;
    let braceDepth = 0;

    masked.split(/\r?\n/).forEach((line) => {
        if (braceDepth === 0) {
            const match = declarations.exec(line) || assignments.exec(line);
            if (match) addFunctionName(output, seen, match[1]);
        }
        for (const character of line) {
            if (character === '{') braceDepth += 1;
            else if (character === '}') braceDepth = Math.max(0, braceDepth - 1);
        }
    });

    return output;
}

export function extractScriptFunctionNames(source, scriptPath = '') {
    const normalizedPath = String(scriptPath || '').trim().toLowerCase();
    if (normalizedPath.endsWith('.py')) return extractPythonFunctionNames(String(source || ''));
    if (normalizedPath.endsWith('.js') || normalizedPath.endsWith('.mjs') || normalizedPath.endsWith('.cjs') || !normalizedPath) {
        return extractJavaScriptFunctionNames(String(source || ''));
    }
    return [];
}

export function resolveScriptAttachmentMethod(script, lifecycleMethod, allowOnClick = false) {
    const functionName = normalizeScriptFunctionName(script && script.functionName);
    if (!functionName) return String(lifecycleMethod || '');

    const executionMode = normalizeScriptExecutionMode(script && script.executionMode, allowOnClick);
    const expectedMethod = executionMode === SCRIPT_EXECUTION_MODES.UPDATE
        ? 'update'
        : (executionMode === SCRIPT_EXECUTION_MODES.ON_CLICK ? 'onGUIClick' : 'start');
    return lifecycleMethod === expectedMethod ? functionName : '';
}
