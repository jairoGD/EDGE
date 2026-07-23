const SCRIPT_API_CONSTANTS = [
    { value: 'logic', caption: 'logic', meta: 'EDGE API' },
    { value: 'gui', caption: 'gui', meta: 'EDGE API' },
    { value: 'gameObject', caption: 'gameObject', meta: 'EDGE object' },
    { value: 'owner', caption: 'owner', meta: 'EDGE object' },
    { value: 'Input', caption: 'Input', meta: 'EDGE API' },
    { value: 'Time', caption: 'Time', meta: 'EDGE API' },
    { value: 'State', caption: 'State', meta: 'script state' },
    { value: 'deltaTime', caption: 'deltaTime', meta: 'number' }
];

const SCRIPT_API_FALLBACKS = [
    { value: 'lerp', caption: 'lerp(start, end, amount)', meta: 'number | Vector2 | Vector3' },
    { value: 'getSelf', caption: 'getSelf()', meta: 'EDGE API' },
    { value: 'getActiveCamera', caption: 'getActiveCamera()', meta: 'EDGE API' },
    { value: 'wait', caption: 'wait(timeMs, key?, options?)', meta: 'EDGE API' },
    { value: 'DoOnce', caption: 'DoOnce(key?, options?)', meta: 'EDGE API' },
    { value: 'doOnce', caption: 'doOnce(key?, options?)', meta: 'EDGE API' },
    { value: 'call', caption: 'call(scriptPath)', meta: 'EDGE API' }
];

const completionCache = new Map();

function normalizeSignature(text = '') {
    return String(text).replace(/\s+/g, ' ').trim();
}

function uniqueCompletions(entries = []) {
    const byName = new Map();
    entries.forEach((entry) => {
        const name = String(entry?.value || '').trim();
        if (!name) return;
        const existing = byName.get(name);
        if (!existing || String(entry.caption || '').length < String(existing.caption || '').length) {
            byName.set(name, { ...entry, value: name });
        }
    });
    return Array.from(byName.values()).sort((left, right) => left.value.localeCompare(right.value));
}

export function parsePythonScriptApiCompletions(source = '') {
    const entries = [];
    const pattern = /^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:->\s*([^:]+))?:/gm;
    let match;
    while ((match = pattern.exec(String(source)))) {
        const name = match[1];
        const parameters = normalizeSignature(match[2]).replace(/\s*=\s*\.\.\./g, '?');
        const resultType = normalizeSignature(match[3] || 'Any');
        entries.push({
            value: name,
            caption: `${name}(${parameters})`,
            meta: resultType
        });
    }
    return uniqueCompletions(entries);
}

export function parseJavaScriptApiCompletions(source = '') {
    const entries = [];
    const pattern = /^\s*function\s+([A-Za-z_]\w*)\s*\(([\s\S]*?)\)\s*:\s*([^;]+);/gm;
    let match;
    while ((match = pattern.exec(String(source)))) {
        const name = match[1];
        entries.push({
            value: name,
            caption: `${name}(${normalizeSignature(match[2])})`,
            meta: normalizeSignature(match[3])
        });
    }
    return uniqueCompletions(entries);
}

async function loadScriptApiCompletions(isPython) {
    const language = isPython ? 'python' : 'javascript';
    if (completionCache.has(language)) return completionCache.get(language);

    const loading = fetch(isPython ? './Documentation/types/edge.pyi' : './Documentation/types/edge.d.ts', {
        cache: 'no-store'
    })
        .then((response) => {
            if (!response.ok) throw new Error(`Stub load failed (${response.status})`);
            return response.text();
        })
        .then((source) => isPython
            ? parsePythonScriptApiCompletions(source)
            : parseJavaScriptApiCompletions(source))
        .catch(() => [])
        .then((entries) => uniqueCompletions([
            ...SCRIPT_API_CONSTANTS,
            ...SCRIPT_API_FALLBACKS,
            ...entries
        ]));

    completionCache.set(language, loading);
    return loading;
}

function ensureAutocompleteStyles() {
    if (document.getElementById('edge-script-autocomplete-styles')) return;
    const style = document.createElement('style');
    style.id = 'edge-script-autocomplete-styles';
    style.textContent = `
        .edge-script-autocomplete {
            position: fixed;
            z-index: 30000;
            display: none;
            min-width: 260px;
            max-width: min(520px, calc(100vw - 24px));
            max-height: 240px;
            overflow: auto;
            padding: 3px;
            border: 1px solid var(--editor-border, #555);
            border-radius: 4px;
            background: var(--editor-panel-bg, #252525);
            color: var(--editor-text, #eee);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
            font: 12px/1.45 Consolas, "Courier New", monospace;
        }
        .edge-script-autocomplete-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            padding: 4px 7px;
            border-radius: 3px;
            white-space: nowrap;
            cursor: default;
        }
        .edge-script-autocomplete-item.is-selected {
            background: var(--editor-accent, #3977c9);
            color: #fff;
        }
        .edge-script-autocomplete-meta {
            overflow: hidden;
            max-width: 190px;
            color: var(--editor-text-muted, #aaa);
            text-overflow: ellipsis;
        }
        .edge-script-autocomplete-item.is-selected .edge-script-autocomplete-meta {
            color: rgba(255, 255, 255, 0.82);
        }
    `;
    document.head.appendChild(style);
}

function getWordPrefix(editor) {
    const cursor = editor.getCursorPosition();
    const beforeCursor = editor.session.getLine(cursor.row).slice(0, cursor.column);
    const match = beforeCursor.match(/[A-Za-z_]\w*$/);
    if (!match) return null;
    const prefix = match[0];
    const precedingCharacter = beforeCursor[cursor.column - prefix.length - 1] || '';
    if (precedingCharacter === '.') return null;
    return { cursor, prefix };
}

export function installScriptEditorAutocomplete(editor, isPython = false) {
    if (!editor || typeof document === 'undefined') return null;
    if (editor.__edgeScriptAutocomplete) {
        editor.__edgeScriptAutocomplete.setLanguage(isPython);
        return editor.__edgeScriptAutocomplete;
    }

    ensureAutocompleteStyles();
    const menu = document.createElement('div');
    menu.className = 'edge-script-autocomplete';
    menu.setAttribute('role', 'listbox');
    document.body.appendChild(menu);

    const state = {
        completions: [],
        filtered: [],
        selectedIndex: 0,
        requestId: 0,
        suppressUpdate: false
    };

    const close = () => {
        menu.style.display = 'none';
        menu.replaceChildren();
        state.filtered = [];
        state.selectedIndex = 0;
    };

    const render = () => {
        menu.replaceChildren();
        state.filtered.forEach((entry, index) => {
            const item = document.createElement('div');
            item.className = `edge-script-autocomplete-item${index === state.selectedIndex ? ' is-selected' : ''}`;
            item.setAttribute('role', 'option');

            const caption = document.createElement('span');
            caption.textContent = entry.caption;
            item.appendChild(caption);

            const meta = document.createElement('span');
            meta.className = 'edge-script-autocomplete-meta';
            meta.textContent = entry.meta || 'EDGE API';
            item.appendChild(meta);

            item.addEventListener('mousedown', (event) => {
                event.preventDefault();
                state.selectedIndex = index;
                accept();
            });
            menu.appendChild(item);
        });

        const selected = menu.children[state.selectedIndex];
        if (selected) selected.scrollIntoView({ block: 'nearest' });
    };

    const accept = () => {
        const entry = state.filtered[state.selectedIndex];
        const word = getWordPrefix(editor);
        if (!entry || !word) {
            close();
            return;
        }
        const Range = ace.require('ace/range').Range;
        state.suppressUpdate = true;
        editor.session.replace(
            new Range(word.cursor.row, word.cursor.column - word.prefix.length, word.cursor.row, word.cursor.column),
            entry.value
        );
        close();
        editor.focus();
        queueMicrotask(() => {
            state.suppressUpdate = false;
        });
    };

    const update = () => {
        if (state.suppressUpdate) {
            close();
            return;
        }
        const word = getWordPrefix(editor);
        if (!word || !word.prefix) {
            close();
            return;
        }

        const prefix = word.prefix.toLowerCase();
        state.filtered = state.completions
            .filter((entry) => entry.value.toLowerCase().startsWith(prefix))
            .slice(0, 30);
        state.selectedIndex = 0;
        if (state.filtered.length === 0) {
            close();
            return;
        }

        const coordinates = editor.renderer.textToScreenCoordinates(
            word.cursor.row,
            word.cursor.column - word.prefix.length
        );
        const menuWidth = 360;
        menu.style.left = `${Math.max(8, Math.min(coordinates.pageX, window.innerWidth - menuWidth - 8))}px`;
        menu.style.top = `${Math.min(coordinates.pageY + editor.renderer.lineHeight, window.innerHeight - 250)}px`;
        menu.style.display = 'block';
        render();
    };

    const setLanguage = async (nextIsPython) => {
        const requestId = ++state.requestId;
        const completions = await loadScriptApiCompletions(Boolean(nextIsPython));
        if (requestId !== state.requestId) return;
        state.completions = completions;
        update();
    };

    editor.container.addEventListener('keydown', (event) => {
        if (menu.style.display === 'none') return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            state.selectedIndex = (state.selectedIndex + direction + state.filtered.length) % state.filtered.length;
            render();
            return;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            event.stopPropagation();
            accept();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    }, true);

    editor.on('change', () => queueMicrotask(update));
    editor.selection.on('changeCursor', () => queueMicrotask(update));
    editor.on('blur', () => setTimeout(close, 0));
    window.addEventListener('resize', close);

    const controller = { setLanguage, close, update };
    editor.__edgeScriptAutocomplete = controller;
    setLanguage(isPython);
    return controller;
}
