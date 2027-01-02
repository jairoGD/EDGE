import { loadScriptMonaco, loadJavaScriptProjectTypes } from './ScriptEditorMonaco.js';

function enableJsonHighlighting(monaco) {
    if (monaco.languages.getLanguages().some(({ id }) => id === 'json')) return;
    monaco.languages.register({ id: 'json' });
    monaco.languages.setMonarchTokensProvider('json', {
        tokenizer: {
            root: [
                [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'string.key.json'],
                [/"(?:[^"\\]|\\.)*"/, 'string.value.json'],
                [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
                [/\b(?:true|false|null)\b/, 'keyword'],
                [/[{}[\]]/, '@brackets'],
                [/[:,]/, 'delimiter']
            ]
        }
    });
    monaco.languages.setLanguageConfiguration('json', {
        brackets: [['{', '}'], ['[', ']']],
        autoClosingPairs: [
            { open: '{', close: '}' },
            { open: '[', close: ']' },
            { open: '"', close: '"', notIn: ['string'] }
        ]
    });
}

export function mountScriptEditorPanel(container, panel) {
    container.id = 'panel-scripteditor-container';
    container.classList.add('editor-panel-surface', 'editor-panel-col');
    if (panel && !panel.state) panel.state = {};
    const state = panel?.state || {};

    container.innerHTML = `
        <div class="editor-panel-toolbar">
            <span id="script-editor-file-info" class="editor-panel-toolbar-info">No file selected</span>
            <span id="script-editor-compile-status" class="editor-panel-toolbar-info" role="status" style="margin-left: auto"></span>
            <button type="button" id="script-editor-compile-btn" class="gc-btn-small" hidden>Recompile Python</button>
            <button type="button" id="script-editor-save-btn" class="gc-btn-small" disabled>Save Script</button>
        </div>
        <div id="script-editor-monaco" class="editor-panel-fill"></div>`;

    const fileInfo = container.querySelector('#script-editor-file-info');
    const status = container.querySelector('#script-editor-compile-status');
    const compileButton = container.querySelector('#script-editor-compile-btn');
    const saveButton = container.querySelector('#script-editor-save-btn');
    const editorHost = container.querySelector('#script-editor-monaco');
    let currentDocument;
    let editor;
    let model;

    function disposeEditor() {
        editor?.dispose();
        model?.dispose();
        editor = model = null;
    }

    function showStatus(message, color = 'muted') {
        status.textContent = message;
        status.title = message;
        status.style.color = color === 'muted' ? 'var(--editor-text-muted)' : `var(--editor-${color})`;
    }

    async function openDocument(document) {
        currentDocument = document;
        disposeEditor();
        fileInfo.textContent = document.label;
        fileInfo.title = document.label;
        saveButton.textContent = document.saveLabel || 'Save Script';
        saveButton.disabled = true;
        compileButton.hidden = !document.compile;
        compileButton.onclick = document.compile || null;
        showStatus('');

        try {
            const [monaco, content] = await Promise.all([loadScriptMonaco(), document.read()]);
            if (document.language === 'javascript') await loadJavaScriptProjectTypes(monaco);
            if (currentDocument !== document || !container.isConnected) return;
            if (document.language === 'json') enableJsonHighlighting(monaco);
            const language = monaco.languages.getLanguages().some(({ id }) => id === document.language)
                ? document.language : 'plaintext';
            model = monaco.editor.createModel(content, language, document.path ? monaco.Uri.file(document.path) : undefined);
            editor = monaco.editor.create(editorHost, {
                model, theme: 'vs-dark', automaticLayout: true,
                minimap: { enabled: false },
                quickSuggestions: true,
                suggestOnTriggerCharacters: true
            });
            if (document.onChange) editor.onDidChangeModelContent(() => document.onChange(editor.getValue()));
            if (document.focus) editor.focus();
            saveButton.disabled = false;
            saveButton.onclick = async () => {
                saveButton.disabled = true;
                try {
                    await document.save(editor.getValue());
                } catch (error) {
                    if (currentDocument !== document) return;
                    showStatus(error.message, 'danger');
                    window.showToast?.(error.message, 'error');
                } finally {
                    if (currentDocument === document) saveButton.disabled = false;
                }
            };
        } catch (error) {
            if (currentDocument === document) showStatus(error.message, 'danger');
        }
    }

    function loadFile(path) {
        if (!path) return;
        const wasSameFile = state.openFilePath === path;
        if (!wasSameFile) delete state.unsavedContent;
        state.openFilePath = path;
        const extension = path.split('.').pop().toLowerCase();
        const language = { py: 'python', html: 'html', htm: 'html', css: 'css' }[extension] || 'javascript';
        const isPython = language === 'python';
        const document = {
            label: path.split('/').pop(),
            language,
            path,
            async read() {
                if (wasSameFile && typeof state.unsavedContent === 'string') return state.unsavedContent;
                const response = await fetch('/fs/read?path=' + encodeURIComponent(path));
                if (!response.ok) throw new Error(`Could not open script (${response.status})`);
                return response.text();
            },
            onChange(content) {
                state.unsavedContent = content;
            },
            async save(content) {
                const response = await fetch('/api/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path, content })
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(result.error || `Save failed (${response.status})`);
                if (isPython && result.compilation) setCompilationStatus(result.compilation);
                const compiled = !isPython || result.compilation?.status === 'compiled';
                window.showToast?.(
                    compiled ? 'Script saved!' : (result.compilation?.error || 'Saved with Python compilation errors.'),
                    compiled ? 'success' : 'error'
                );
                const engine = window.engineRef;
                engine?.projectScriptCache?.clear?.();
                if (isPython && engine) engine.pythonAssetManifestCache = null;
            }
        };

        function setCompilationStatus({ status: compilation = 'not-compiled', error = '' }) {
            if (currentDocument !== document) return;
            showStatus(`Python: ${compilation}`, compilation === 'compiled' ? 'success' : compilation === 'error' ? 'danger' : 'muted');
            status.title = error;
        }

        async function updateCompilation(url, options) {
            try {
                const response = await fetch(url, options);
                const result = await response.json();
                setCompilationStatus(result);
                return result;
            } catch (error) {
                setCompilationStatus({ status: 'error', error: error.message });
                return { status: 'error', error: error.message };
            }
        }

        if (isPython) {
            document.compile = async () => {
                setCompilationStatus({ status: 'compiling' });
                const result = await updateCompilation('/api/python/compile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path })
                });
                const compiled = result.status === 'compiled';
                window.showToast?.(compiled ? 'Python script compiled.' : (result.error || 'Python compilation failed.'),
                    compiled ? 'success' : 'error');
            };
        }
        openDocument(document);
        if (isPython) updateCompilation('/api/python/status?path=' + encodeURIComponent(path), { cache: 'no-store' });
    }

    container.openValue = ({ key, label, language, content, apply, successMessage = 'Value updated.' }) => {
        if (currentDocument?.key === key) {
            editor?.focus();
            return;
        }
        const document = {
            key, label, language, focus: true,
            saveLabel: 'Apply Value',
            read: () => content,
            async save(value) {
                await apply(value);
                if (currentDocument === document) showStatus(successMessage, 'success');
            },
            onChange: () => showStatus('')
        };
        openDocument(document);
    };
    window.uiScriptEditorLoad = loadFile;
    container._panelCleanup = () => {
        currentDocument = null;
        disposeEditor();
        if (window.uiScriptEditorLoad === loadFile) delete window.uiScriptEditorLoad;
    };
    if (state.openFilePath) {
        queueMicrotask(() => {
            if (container.isConnected && !currentDocument) loadFile(state.openFilePath);
        });
    }
}
