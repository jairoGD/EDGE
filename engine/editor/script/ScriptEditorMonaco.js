let monacoPromise;
let pythonProviderInstalled = false;
let javascriptStubProject = '';
let javascriptStubRegistration = null;

async function requestPythonLanguageService(route, model, position) {
    const path = model.uri.fsPath;
    const projectRoot = window.projectRoot || window.engineRef?.projectRoot;
    if (!projectRoot || !path.toLowerCase().endsWith('.py')) return null;
    const response = await fetch(`/api/python/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            projectRoot, path, content: model.getValue(),
            line: position.lineNumber - 1, character: position.column - 1
        })
    });
    if (!response.ok) throw new Error(`Python language service failed (${response.status})`);
    return response.json();
}

function documentationText(documentation) {
    if (typeof documentation === 'string') return documentation;
    return documentation?.value ? { value: documentation.value } : undefined;
}

export async function loadScriptMonaco() {
    if (!monacoPromise) {
        self.MonacoEnvironment = {
            getWorker(_moduleId, label) {
                const file = label === 'javascript' || label === 'typescript'
                    ? 'ts.worker.js' : 'editor.worker.js';
                return new Worker(new URL(`../../vendor/monaco/${file}`, import.meta.url), { type: 'module' });
            }
        };
        monacoPromise = import('../../vendor/monaco/monaco.js').then((monaco) => {
            installPythonCompletion(monaco);
            return monaco;
        });
    }
    return monacoPromise;
}

function installPythonCompletion(monaco) {
    if (pythonProviderInstalled) return;
    pythonProviderInstalled = true;
    const completionKinds = [
        'Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable',
        'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum',
        'Keyword', 'Snippet', 'Color', 'File', 'Reference', 'Folder',
        'EnumMember', 'Constant', 'Struct', 'Event', 'Operator', 'TypeParameter'
    ];
    monaco.languages.registerCompletionItemProvider('python', {
        triggerCharacters: ['.'],
        async provideCompletionItems(model, position, _context, cancellationToken) {
            try {
                const payload = await requestPythonLanguageService('completion', model, position);
                if (cancellationToken.isCancellationRequested) return { suggestions: [] };
                const word = model.getWordUntilPosition(position);
                const defaultRange = {
                    startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
                    startColumn: word.startColumn, endColumn: word.endColumn
                };
                const suggestions = (payload?.items || []).map((item) => {
                    const edit = item.textEdit;
                    const editRange = edit?.range;
                    const range = editRange ? {
                        startLineNumber: editRange.start.line + 1,
                        startColumn: editRange.start.character + 1,
                        endLineNumber: editRange.end.line + 1,
                        endColumn: editRange.end.character + 1
                    } : defaultRange;
                    return {
                        label: typeof item.label === 'string' ? item.label : item.label?.label || '',
                        kind: monaco.languages.CompletionItemKind[completionKinds[item.kind - 1]]
                            ?? monaco.languages.CompletionItemKind.Text,
                        insertText: edit?.newText || item.insertText || item.label,
                        detail: item.detail,
                        documentation: documentationText(item.documentation),
                        sortText: item.sortText,
                        filterText: item.filterText,
                        range
                    };
                });
                return { suggestions };
            } catch (error) {
                console.warn('Python autocomplete unavailable:', error);
                return { suggestions: [] };
            }
        }
    });
    monaco.languages.registerSignatureHelpProvider('python', {
        signatureHelpTriggerCharacters: ['(', ','],
        signatureHelpRetriggerCharacters: [','],
        async provideSignatureHelp(model, position, _context, cancellationToken) {
            try {
                const result = await requestPythonLanguageService('signature_help', model, position);
                if (cancellationToken.isCancellationRequested) return null;
                const signatures = (result?.signatures || []).map((signature) => ({
                    label: signature.label,
                    documentation: documentationText(signature.documentation),
                    parameters: (signature.parameters || []).map((parameter) => ({
                        label: parameter.label,
                        documentation: documentationText(parameter.documentation)
                    })),
                    activeParameter: signature.activeParameter
                }));
                if (!signatures.length) return null;
                return {
                    value: {
                        signatures,
                        activeSignature: result.activeSignature ?? 0,
                        activeParameter: result.activeParameter ?? 0
                    },
                    dispose() { }
                };
            } catch (error) {
                console.warn('Python parameter hints unavailable:', error);
                return null;
            }
        }
    });
}

export async function loadJavaScriptProjectTypes(monaco) {
    const projectRoot = window.projectRoot || window.engineRef?.projectRoot;
    if (!projectRoot || javascriptStubProject === projectRoot) return;
    const path = `${String(projectRoot).replace(/[\\/]+$/, '')}/types/edge.d.ts`;
    try {
        const response = await fetch('/fs/read?path=' + encodeURIComponent(path));
        if (!response.ok) return;
        const source = await response.text();
        javascriptStubRegistration?.dispose();
        javascriptStubRegistration = monaco.typescript.javascriptDefaults.addExtraLib(
            source, 'file:///edge-project-types/edge.d.ts');
        javascriptStubProject = projectRoot;
    } catch (error) {
        console.warn('JavaScript type stub unavailable:', error);
    }
}
