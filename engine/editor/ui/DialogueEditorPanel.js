const DEFAULT_SHEET_ID = 'sheet_1';
const ROW_COLOR_A = 'var(--editor-surface-1)';
const ROW_COLOR_B = 'var(--editor-surface-2)';
const ROW_SELECTED_COLOR = 'rgba(52, 152, 219, 0.22)';
const COMMAND_COLOR = 'var(--editor-accent)';
const VALUE_COLOR = 'var(--editor-text)';
const MUTED_COLOR = 'var(--editor-text-soft)';
const COMMAND_ICON_PATHS = Object.freeze({
    text: 'engine/editor/ui/icons/dialogue.svg',
    choice: 'engine/editor/ui/icons/question.svg',
    function: 'engine/editor/ui/icons/Javascript.svg',
    setSheet: 'engine/editor/ui/icons/branch.svg',
    message: 'engine/editor/ui/icons/letter.svg'
});

function getWindowRef() {
    return typeof window !== 'undefined' ? window : globalThis.window;
}

function normalizePath(value) {
    const windowRef = getWindowRef();
    if (windowRef && typeof windowRef.normalizePath === 'function') {
        return String(windowRef.normalizePath(value || ''));
    }
    return String(value || '').replace(/\\/g, '/');
}

function getProjectRootPath() {
    const windowRef = getWindowRef();
    return normalizePath(windowRef && windowRef.projectRoot ? windowRef.projectRoot : '').replace(/\/$/, '');
}

function isPathInsideRoot(path, root) {
    const normalizedPath = normalizePath(path).replace(/\/$/, '');
    const normalizedRoot = normalizePath(root).replace(/\/$/, '');
    if (!normalizedPath || !normalizedRoot) return false;
    const lowerPath = normalizedPath.toLowerCase();
    const lowerRoot = normalizedRoot.toLowerCase();
    return lowerPath === lowerRoot || lowerPath.startsWith(lowerRoot + '/');
}

function toProjectRelativePath(path) {
    const windowRef = getWindowRef();
    const normalizedPath = normalizePath(path);
    if (windowRef && typeof windowRef.relativizePath === 'function') {
        return String(windowRef.relativizePath(normalizedPath) || '').replace(/^\/+/, '');
    }
    const projectRoot = getProjectRootPath();
    if (projectRoot && isPathInsideRoot(normalizedPath, projectRoot)) {
        return normalizedPath.slice(projectRoot.length).replace(/^\/+/, '');
    }
    return normalizedPath.replace(/^\/+/, '');
}

function showToast(message, type = 'info') {
    const windowRef = getWindowRef();
    if (windowRef && typeof windowRef.showToast === 'function') {
        windowRef.showToast(message, type);
    }
}

function getEditorModal() {
    const windowRef = getWindowRef();
    return windowRef && windowRef.EditorModal ? windowRef.EditorModal : null;
}

function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue(value) {
    return JSON.parse(JSON.stringify(value));
}

function createDefaultDialogueData() {
    return {
        version: 1,
        format: 'EDGE_DIALOGUE',
        initialSheet: DEFAULT_SHEET_ID,
        sheets: [
            {
                id: DEFAULT_SHEET_ID,
                name: 'Sheet 1',
                commands: []
            }
        ]
    };
}

function createTextCommand() {
    return { type: 'text', speaker: '', image: '', text: '' };
}

function createChoiceCommand() {
    return {
        type: 'choice',
        speaker: '',
        image: '',
        prompt: '',
        choices: [
            { label: 'Option 1', commands: [] },
            { label: 'Option 2', commands: [] }
        ]
    };
}

function createFunctionCommand() {
    return { type: 'function', script: '', functionName: '' };
}

function createSetSheetCommand(sheetId = '') {
    return { type: 'setSheet', sheet: sheetId };
}

function createMessageCommand() {
    return { type: 'message', message: '', content: '' };
}

function sanitizeId(value, fallback = 'sheet') {
    const safe = String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_ -]/g, '')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return safe || fallback;
}

function ensureUniqueSheetId(data, baseId) {
    const used = new Set((data.sheets || []).map((sheet) => String(sheet.id || '').toLowerCase()));
    const base = sanitizeId(baseId, 'sheet');
    if (!used.has(base.toLowerCase())) return base;
    let index = 2;
    while (used.has(`${base}_${index}`.toLowerCase())) index += 1;
    return `${base}_${index}`;
}

function normalizeCommand(raw) {
    if (!isPlainObject(raw)) return createTextCommand();
    const type = String(raw.type || 'text').trim();

    if (type === 'choice') {
        const hasChoices = Array.isArray(raw.choices);
        const choices = hasChoices ? raw.choices : createChoiceCommand().choices;
        return {
            type: 'choice',
            speaker: String(raw.speaker || raw.name || ''),
            image: String(raw.image || raw.texture || raw.portrait || ''),
            prompt: String(raw.prompt || ''),
            choices: choices.map((choice, index) => ({
                label: String(choice && choice.label ? choice.label : `Option ${index + 1}`),
                commands: Array.isArray(choice && choice.commands)
                    ? choice.commands.map(normalizeCommand)
                    : []
            }))
        };
    }

    if (type === 'function') {
        return {
            type: 'function',
            script: String(raw.script || ''),
            functionName: String(raw.functionName || raw.function || '')
        };
    }

    if (type === 'setSheet') {
        return {
            type: 'setSheet',
            sheet: String(raw.sheet || raw.sheetId || '')
        };
    }

    if (type === 'message') {
        return {
            type: 'message',
            message: String(raw.message || raw.messageName || raw.name || ''),
            content: String(raw.content || raw.value || '')
        };
    }

    return {
        type: 'text',
        speaker: String(raw.speaker || raw.name || ''),
        image: String(raw.image || raw.texture || raw.portrait || ''),
        text: String(raw.text || '')
    };
}

function normalizeDialogueData(rawData) {
    const fallback = createDefaultDialogueData();
    const data = isPlainObject(rawData) ? rawData : fallback;
    const rawSheets = Array.isArray(data.sheets) ? data.sheets : [];
    const normalized = {
        version: 1,
        format: 'EDGE_DIALOGUE',
        initialSheet: String(data.initialSheet || ''),
        sheets: rawSheets.map((sheet, index) => {
            const rawName = String(sheet && sheet.name ? sheet.name : `Sheet ${index + 1}`);
            const legacyCutsceneMatch = rawName.trim().match(/^cutscene\s*(\d+)$/i);
            const name = legacyCutsceneMatch ? `Sheet ${legacyCutsceneMatch[1]}` : rawName;
            const id = String(sheet && sheet.id ? sheet.id : sanitizeId(name, `sheet_${index + 1}`));
            return {
                id,
                name,
                commands: Array.isArray(sheet && sheet.commands)
                    ? sheet.commands.map(normalizeCommand)
                    : []
            };
        })
    };

    if (normalized.sheets.length === 0) normalized.sheets = fallback.sheets;
    if (!normalized.initialSheet || !normalized.sheets.some((sheet) => sheet.id === normalized.initialSheet)) {
        normalized.initialSheet = normalized.sheets[0].id;
    }
    return normalized;
}

function serializeDialogueData(data) {
    return JSON.stringify(normalizeDialogueData(data), null, 4);
}

function getDialogueRuntime(windowRef) {
    if (!windowRef.__dialogueEditorRuntime) {
        windowRef.__dialogueEditorRuntime = {
            activeEditorPanel: null
        };
    }
    return windowRef.__dialogueEditorRuntime;
}

function createToolbarButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gc-btn-small';
    button.textContent = label;
    return button;
}

function createSmallButton(label) {
    const button = createToolbarButton(label);
    Object.assign(button.style, {
        minWidth: '24px',
        minHeight: '22px',
        lineHeight: '18px',
        padding: '0 6px'
    });
    return button;
}

function createCommandIcon(type, title = '') {
    const icon = document.createElement('span');
    const path = COMMAND_ICON_PATHS[type] || COMMAND_ICON_PATHS.text;
    Object.assign(icon.style, {
        width: '16px',
        height: '16px',
        flex: '0 0 16px',
        display: 'inline-block',
        opacity: '0.95',
        backgroundColor: VALUE_COLOR,
        maskImage: `url("${path}")`,
        WebkitMaskImage: `url("${path}")`,
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
        maskSize: 'contain',
        WebkitMaskSize: 'contain'
    });
    icon.title = title || type;
    return icon;
}

function createTexturePickerField(value, onChange) {
    const field = document.createElement('span');
    Object.assign(field.style, {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        minWidth: '150px'
    });

    const input = applyInputStyle(document.createElement('input'));
    input.value = value || '';
    input.placeholder = 'Speaker image';
    input.readOnly = true;
    Object.assign(input.style, {
        minWidth: '120px',
        width: '150px',
        color: VALUE_COLOR
    });
    field.appendChild(input);

    const pickBtn = createSmallButton('...');
    pickBtn.title = 'Select texture';
    pickBtn.onclick = (event) => {
        event.stopPropagation();
        const windowRef = getWindowRef();
        if (!windowRef || typeof windowRef.showPicker !== 'function') {
            showToast('Texture picker is not available.', 'warning');
            return;
        }

        const projectRoot = getProjectRootPath();
        const texturesRoot = projectRoot ? `${projectRoot}/textures` : 'C:/';
        const extensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.ico', '.ktx2'];
        windowRef.showPicker('Select Speaker Image', texturesRoot, (pickedPath) => {
            if (!pickedPath) return;
            const normalizedPickedPath = normalizePath(pickedPath);
            if (projectRoot && !isPathInsideRoot(normalizedPickedPath, texturesRoot)) {
                showToast('Select a texture inside the project textures folder.', 'warning');
                return;
            }
            const lowerPath = normalizedPickedPath.toLowerCase();
            if (!extensions.some((extension) => lowerPath.endsWith(extension))) {
                showToast('Select a valid texture file.', 'warning');
                return;
            }

            onChange(toProjectRelativePath(normalizedPickedPath));
        }, extensions, { rootPath: texturesRoot });
    };
    field.appendChild(pickBtn);

    const clearBtn = createSmallButton('×');
    clearBtn.title = 'Clear speaker image';
    clearBtn.onclick = (event) => {
        event.stopPropagation();
        onChange('');
    };
    field.appendChild(clearBtn);

    return field;
}

function applyInputStyle(input) {
    Object.assign(input.style, {
        minHeight: '22px',
        border: '1px solid transparent',
        background: 'transparent',
        color: 'inherit',
        outline: 'none',
        font: 'inherit',
        padding: '1px 4px'
    });
    input.onfocus = () => {
        input.style.borderColor = 'var(--editor-accent)';
        input.style.background = 'rgba(255,255,255,0.08)';
    };
    input.onblur = () => {
        input.style.borderColor = 'transparent';
        input.style.background = 'transparent';
    };
    input.onmousedown = (event) => event.stopPropagation();
    input.onclick = (event) => event.stopPropagation();
    return input;
}

function applySelectStyle(select) {
    applyInputStyle(select);
    Object.assign(select.style, {
        backgroundColor: 'var(--editor-surface-3)',
        color: 'var(--editor-text)',
        border: '1px solid var(--editor-border)',
        borderRadius: '3px',
        padding: '2px 6px',
        cursor: 'pointer',
        colorScheme: 'dark'
    });
    select.onfocus = () => {
        select.style.borderColor = 'var(--editor-accent)';
        select.style.background = 'var(--editor-surface-3)';
        select.style.color = 'var(--editor-text)';
    };
    select.onblur = () => {
        select.style.borderColor = 'var(--editor-border)';
        select.style.background = 'var(--editor-surface-3)';
        select.style.color = 'var(--editor-text)';
    };
    return select;
}

function createSelectOption(value, label, options = {}) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    option.disabled = options.disabled === true;
    Object.assign(option.style, {
        backgroundColor: '#2b2b2b',
        color: options.muted ? '#a8a8a8' : '#f0f0f0'
    });
    return option;
}

function extractScriptFunctionNames(source) {
    const code = String(source || '');
    const names = [];
    const seen = new Set();
    const reserved = new Set([
        'if', 'for', 'while', 'switch', 'catch', 'function', 'return',
        'class', 'constructor', 'do', 'else', 'try', 'finally'
    ]);
    const push = (name) => {
        const safe = String(name || '').trim();
        if (!safe || reserved.has(safe)) return;
        const key = safe.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        names.push(safe);
    };

    [
        /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
        /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g,
        /\bthis\.([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g,
        /^\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm
    ].forEach((pattern) => {
        let match = null;
        while ((match = pattern.exec(code)) !== null) push(match[1]);
    });

    return names.sort((a, b) => a.localeCompare(b));
}

function resolveProjectFileReadPath(scriptPath) {
    const normalized = normalizePath(scriptPath).replace(/^\/+/, '');
    if (!normalized) return '';
    if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/')) return normalizePath(scriptPath);
    const projectRoot = getProjectRootPath();
    return projectRoot ? `${projectRoot}/${normalized}` : normalized;
}

async function loadScriptFunctionNames(scriptPath) {
    const readPath = resolveProjectFileReadPath(scriptPath);
    if (!readPath) return [];
    try {
        const response = await fetch('/fs/read?path=' + encodeURIComponent(readPath) + '&t=' + Date.now());
        if (!response.ok) return [];
        const source = await response.text();
        return extractScriptFunctionNames(source);
    } catch (_error) {
        return [];
    }
}

function renderDialogueEditorPanel(panel) {
    const windowRef = getWindowRef();
    const runtime = getDialogueRuntime(windowRef);
    runtime.activeEditorPanel = panel;

    const state = panel.__dialogueEditorState || {
        openFilePath: '',
        data: createDefaultDialogueData(),
        selectedSheetId: DEFAULT_SHEET_ID,
        selection: null,
        dirty: false,
        loadError: ''
    };
    panel.__dialogueEditorState = state;

    const container = document.createElement('div');
    Object.assign(container.style, {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--editor-surface-1)',
        color: 'var(--editor-text)'
    });

    const toolbar = document.createElement('div');
    Object.assign(toolbar.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 8px',
        borderBottom: '1px solid var(--editor-border)',
        background: 'var(--editor-surface-3)'
    });
    container.appendChild(toolbar);

    const addTextBtn = createToolbarButton('Add Dialogue');
    const addChoiceBtn = createToolbarButton('Add Choice');
    const addFunctionBtn = createToolbarButton('Call Function');
    const addSetSheetBtn = createToolbarButton('Set Dialogue Sheet');
    const addMessageBtn = createToolbarButton('Message');
    const saveBtn = createToolbarButton('Save');
    toolbar.appendChild(addTextBtn);
    toolbar.appendChild(addChoiceBtn);
    toolbar.appendChild(addFunctionBtn);
    toolbar.appendChild(addSetSheetBtn);
    toolbar.appendChild(addMessageBtn);
    toolbar.appendChild(saveBtn);

    const fileInfo = document.createElement('div');
    Object.assign(fileInfo.style, {
        marginLeft: 'auto',
        minWidth: '0',
        fontSize: '11px',
        color: 'var(--editor-text-soft)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
    });
    toolbar.appendChild(fileInfo);

    const body = document.createElement('div');
    Object.assign(body.style, {
        flex: '1',
        minHeight: '0',
        display: 'flex'
    });
    container.appendChild(body);

    const sidebar = document.createElement('div');
    Object.assign(sidebar.style, {
        width: '160px',
        minWidth: '160px',
        borderRight: '1px solid var(--editor-border)',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--editor-surface-2)'
    });
    body.appendChild(sidebar);

    const sheetHeader = document.createElement('div');
    Object.assign(sheetHeader.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '8px',
        borderBottom: '1px solid var(--editor-border)'
    });
    sidebar.appendChild(sheetHeader);

    const sheetTitle = document.createElement('div');
    sheetTitle.textContent = 'Sheets';
    Object.assign(sheetTitle.style, {
        flex: '1',
        fontSize: '11px',
        fontWeight: '700',
        color: 'var(--editor-text-soft)',
        textTransform: 'uppercase'
    });
    sheetHeader.appendChild(sheetTitle);

    const addSheetBtn = createToolbarButton('+');
    addSheetBtn.title = 'Add dialogue sheet';
    Object.assign(addSheetBtn.style, { minWidth: '26px', padding: '0 6px' });
    sheetHeader.appendChild(addSheetBtn);

    const sheetList = document.createElement('div');
    Object.assign(sheetList.style, {
        flex: '1',
        minHeight: '0',
        overflowY: 'auto',
        padding: '8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px'
    });
    sidebar.appendChild(sheetList);

    const editor = document.createElement('div');
    Object.assign(editor.style, {
        flex: '1',
        minWidth: '0',
        overflow: 'auto',
        background: 'var(--editor-surface-1)',
        color: 'var(--editor-text)',
        fontFamily: 'Consolas, "Courier New", monospace',
        fontSize: '13px'
    });
    body.appendChild(editor);

    const getActiveSheet = () => {
        state.data = normalizeDialogueData(state.data);
        let sheet = state.data.sheets.find((entry) => entry.id === state.selectedSheetId);
        if (!sheet) {
            sheet = state.data.sheets[0];
            state.selectedSheetId = sheet.id;
        }
        return sheet;
    };

    const markDirty = () => {
        state.dirty = true;
        updateToolbarState();
    };

    const updateToolbarState = () => {
        const filename = state.openFilePath ? state.openFilePath.split('/').pop() : 'No file selected';
        fileInfo.textContent = state.openFilePath ? `${filename}${state.dirty ? ' - modified' : ''}` : filename;
        saveBtn.textContent = state.dirty ? 'Save *' : 'Save';
        saveBtn.disabled = !state.openFilePath;
        saveBtn.style.opacity = saveBtn.disabled ? '0.65' : '1';
    };

    const getCommandListFromPath = (sheet, path, stopBeforeLast = false) => {
        let list = sheet.commands;
        const max = stopBeforeLast ? Math.max(0, path.length - 1) : path.length;
        for (let i = 0; i < max; i += 1) {
            const step = path[i];
            const command = list[step.cmd];
            if (!command || command.type !== 'choice') return null;
            const option = command.choices && command.choices[step.option];
            if (!option) return null;
            if (!Array.isArray(option.commands)) option.commands = [];
            list = option.commands;
        }
        return list;
    };

    const getCommandByPath = (sheet, path) => {
        if (!Array.isArray(path) || path.length === 0) return null;
        const list = getCommandListFromPath(sheet, path, true);
        if (!list) return null;
        const last = path[path.length - 1];
        return list[last.cmd] || null;
    };

    const getInsertionTarget = () => {
        const sheet = getActiveSheet();
        if (!state.selection) return { list: sheet.commands, index: sheet.commands.length - 1 };

        if (state.selection.type === 'option') {
            const command = getCommandByPath(sheet, state.selection.path);
            const option = command && command.type === 'choice'
                ? command.choices[state.selection.optionIndex]
                : null;
            if (!option) return { list: sheet.commands, index: sheet.commands.length - 1 };
            if (!Array.isArray(option.commands)) option.commands = [];
            return { list: option.commands, index: option.commands.length - 1 };
        }

        if (state.selection.type === 'command') {
            const list = getCommandListFromPath(sheet, state.selection.path, true);
            const last = Array.isArray(state.selection.path) ? state.selection.path[state.selection.path.length - 1] : null;
            if (list && last) return { list, index: last.cmd };
        }

        return { list: sheet.commands, index: sheet.commands.length - 1 };
    };

    const selectCommand = (path) => {
        state.selection = { type: 'command', sheetId: state.selectedSheetId, path: cloneValue(path) };
        renderAll();
    };

    const selectOption = (path, optionIndex) => {
        state.selection = { type: 'option', sheetId: state.selectedSheetId, path: cloneValue(path), optionIndex };
        renderAll();
    };

    const isSelectedCommand = (path) => {
        return state.selection
            && state.selection.type === 'command'
            && state.selection.sheetId === state.selectedSheetId
            && JSON.stringify(state.selection.path) === JSON.stringify(path);
    };

    const isSelectedOption = (path, optionIndex) => {
        return state.selection
            && state.selection.type === 'option'
            && state.selection.sheetId === state.selectedSheetId
            && state.selection.optionIndex === optionIndex
            && JSON.stringify(state.selection.path) === JSON.stringify(path);
    };

    const insertCommand = (command) => {
        const target = getInsertionTarget();
        target.list.splice(target.index + 1, 0, command);
        markDirty();
        renderAll();
    };

    const deleteCommand = (path) => {
        const sheet = getActiveSheet();
        const list = getCommandListFromPath(sheet, path, true);
        const last = path[path.length - 1];
        if (!list || !last) return;
        list.splice(last.cmd, 1);
        state.selection = null;
        markDirty();
        renderAll();
    };

    const moveCommand = (path, delta) => {
        const sheet = getActiveSheet();
        const list = getCommandListFromPath(sheet, path, true);
        const last = path[path.length - 1];
        if (!list || !last) return;
        const nextIndex = last.cmd + delta;
        if (nextIndex < 0 || nextIndex >= list.length) return;
        const [command] = list.splice(last.cmd, 1);
        list.splice(nextIndex, 0, command);
        state.selection = { type: 'command', sheetId: state.selectedSheetId, path: [...path.slice(0, -1), { ...last, cmd: nextIndex }] };
        markDirty();
        renderAll();
    };

    const addChoiceOption = (command) => {
        if (!command || command.type !== 'choice') return;
        command.choices.push({ label: `Option ${command.choices.length + 1}`, commands: [] });
        markDirty();
        renderAll();
    };

    const deleteChoiceOption = (command, optionIndex) => {
        if (!command || command.type !== 'choice' || !Array.isArray(command.choices)) return;
        command.choices.splice(optionIndex, 1);
        state.selection = null;
        markDirty();
        renderAll();
    };

    const renameSheet = async (sheet) => {
        if (!sheet) return;
        const modal = getEditorModal();
        const currentName = String(sheet.name || '').trim() || 'Sheet';
        const nextName = modal && typeof modal.prompt === 'function'
            ? await modal.prompt('Rename Sheet', currentName)
            : currentName;
        if (nextName == null) return;
        const safeName = String(nextName || '').trim();
        if (!safeName || safeName === currentName) return;
        sheet.name = safeName;
        markDirty();
        renderAll();
    };

    const deleteSheet = async (sheet) => {
        if (!sheet || state.data.sheets.length <= 1) return;
        const modal = getEditorModal();
        const sheetName = String(sheet.name || sheet.id || 'Sheet');
        const confirmed = modal && typeof modal.confirm === 'function'
            ? await modal.confirm('Delete Sheet', `Delete sheet "${sheetName}"?`, true)
            : true;
        if (!confirmed) return;
        const index = state.data.sheets.findIndex((entry) => entry.id === sheet.id);
        if (index >= 0) state.data.sheets.splice(index, 1);
        if (state.data.initialSheet === sheet.id) state.data.initialSheet = state.data.sheets[0].id;
        if (state.selectedSheetId === sheet.id) state.selectedSheetId = state.data.sheets[0].id;
        state.selection = null;
        markDirty();
        renderAll();
    };

    const openSheetContextMenu = (event, sheet) => {
        event.preventDefault();
        event.stopPropagation();
        if (!windowRef || typeof windowRef.showContextMenu !== 'function') return;
        const items = [
            { label: 'Rename', action: () => renameSheet(sheet) }
        ];
        if (state.data.sheets.length > 1) {
            items.push({ label: 'Delete', action: () => deleteSheet(sheet) });
        }
        windowRef.showContextMenu(event, items);
    };

    const renderSheetList = () => {
        sheetList.innerHTML = '';
        state.data.sheets.forEach((sheet) => {
            const item = document.createElement('div');
            Object.assign(item.style, {
                border: '1px solid var(--editor-border)',
                background: sheet.id === state.selectedSheetId ? 'var(--editor-accent)' : 'var(--editor-surface-1)',
                color: sheet.id === state.selectedSheetId ? '#fff' : 'var(--editor-text)',
                padding: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
            });
            item.onclick = () => {
                state.selectedSheetId = sheet.id;
                state.selection = null;
                renderAll();
            };
            item.oncontextmenu = (event) => openSheetContextMenu(event, sheet);

            const label = document.createElement('div');
            label.textContent = sheet.name;
            label.title = sheet.id === state.data.initialSheet ? 'Initial sheet' : 'Dialogue sheet';
            Object.assign(label.style, {
                minWidth: '0',
                flex: '1',
                color: 'inherit',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontWeight: sheet.id === state.data.initialSheet ? '700' : '500',
                userSelect: 'none'
            });
            item.appendChild(label);

            const initialBtn = createToolbarButton(sheet.id === state.data.initialSheet ? '★' : '☆');
            initialBtn.title = 'Set as initial sheet';
            Object.assign(initialBtn.style, { minWidth: '24px', padding: '0 4px' });
            initialBtn.onclick = (event) => {
                event.stopPropagation();
                state.data.initialSheet = sheet.id;
                markDirty();
                renderAll();
            };
            item.appendChild(initialBtn);

            sheetList.appendChild(item);
        });
    };

    const createRow = (depth, selected = false) => {
        const row = document.createElement('div');
        Object.assign(row.style, {
            minHeight: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '2px',
            paddingLeft: `${8 + depth * 18}px`,
            background: selected ? ROW_SELECTED_COLOR : '',
            outline: selected ? '1px solid var(--editor-accent)' : 'none'
        });
        return row;
    };

    const createActionButtons = (path) => {
        const actions = document.createElement('span');
        Object.assign(actions.style, {
            marginLeft: 'auto',
            display: 'inline-flex',
            gap: '3px',
            paddingRight: '5px'
        });
        [
            ['↑', () => moveCommand(path, -1)],
            ['↓', () => moveCommand(path, 1)],
            ['×', () => deleteCommand(path)]
        ].forEach(([label, handler]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.className = 'gc-btn-small';
            Object.assign(button.style, {
                minWidth: '22px',
                padding: '0 4px',
                lineHeight: '18px',
                minHeight: '18px'
            });
            button.onclick = (event) => {
                event.stopPropagation();
                handler();
            };
            actions.appendChild(button);
        });
        return actions;
    };

    const renderCommand = (command, path, depth, rowIndexRef) => {
        const selected = isSelectedCommand(path);
        const row = createRow(depth, selected);
        row.style.background = selected ? ROW_SELECTED_COLOR : (rowIndexRef.index % 2 === 0 ? ROW_COLOR_A : ROW_COLOR_B);
        rowIndexRef.index += 1;
        row.onclick = () => selectCommand(path);

        const iconType = command.type === 'choice'
            ? 'choice'
            : (command.type === 'function' ? 'function' : (command.type === 'setSheet' ? 'setSheet' : (command.type === 'message' ? 'message' : 'text')));
        row.appendChild(createCommandIcon(iconType, iconType));

        if (command.type === 'choice') {
            const label = document.createElement('span');
            label.textContent = 'Show Choices';
            label.style.color = COMMAND_COLOR;
            row.appendChild(label);

            const speaker = applyInputStyle(document.createElement('input'));
            speaker.value = command.speaker || '';
            speaker.placeholder = 'Speaker';
            speaker.style.color = VALUE_COLOR;
            speaker.style.minWidth = '120px';
            speaker.oninput = () => {
                command.speaker = speaker.value;
                markDirty();
            };
            row.appendChild(speaker);

            row.appendChild(createTexturePickerField(command.image || '', (value) => {
                command.image = value;
                markDirty();
                renderAll();
            }));

            const separator = document.createElement('span');
            separator.textContent = ':';
            separator.style.color = MUTED_COLOR;
            row.appendChild(separator);

            const prompt = applyInputStyle(document.createElement('input'));
            prompt.value = command.prompt || '';
            prompt.placeholder = 'Question / prompt';
            prompt.oninput = () => {
                command.prompt = prompt.value;
                markDirty();
            };
            row.appendChild(prompt);

            const summary = document.createElement('span');
            summary.textContent = `: ${(command.choices || []).map((choice) => choice.label).join(', ')}`;
            summary.style.color = MUTED_COLOR;
            row.appendChild(summary);

            const addOptionBtn = createToolbarButton('+ Option');
            Object.assign(addOptionBtn.style, { minHeight: '18px', lineHeight: '18px', padding: '0 6px' });
            addOptionBtn.onclick = (event) => {
                event.stopPropagation();
                addChoiceOption(command);
            };
            row.appendChild(addOptionBtn);
            row.appendChild(createActionButtons(path));
            editor.appendChild(row);

            command.choices.forEach((choice, optionIndex) => {
                const optionSelected = isSelectedOption(path, optionIndex);
                const optionRow = createRow(depth + 1, optionSelected);
                optionRow.style.background = optionSelected ? ROW_SELECTED_COLOR : (rowIndexRef.index % 2 === 0 ? ROW_COLOR_A : ROW_COLOR_B);
                rowIndexRef.index += 1;
                optionRow.onclick = () => selectOption(path, optionIndex);

                const collapse = document.createElement('span');
                collapse.textContent = '⊟';
                collapse.style.color = MUTED_COLOR;
                optionRow.appendChild(collapse);

                const prefix = document.createElement('span');
                prefix.textContent = ': When';
                prefix.style.color = COMMAND_COLOR;
                optionRow.appendChild(prefix);

                const labelInput = applyInputStyle(document.createElement('input'));
                labelInput.value = choice.label || '';
                labelInput.placeholder = `Option ${optionIndex + 1}`;
                labelInput.oninput = () => {
                    choice.label = labelInput.value;
                    markDirty();
                };
                optionRow.appendChild(labelInput);

                const removeOptionBtn = createToolbarButton('×');
                Object.assign(removeOptionBtn.style, {
                    minWidth: '22px',
                    minHeight: '18px',
                    lineHeight: '18px',
                    padding: '0 4px',
                    marginLeft: 'auto'
                });
                removeOptionBtn.onclick = (event) => {
                    event.stopPropagation();
                    deleteChoiceOption(command, optionIndex);
                };
                optionRow.appendChild(removeOptionBtn);
                editor.appendChild(optionRow);

                const childCommands = Array.isArray(choice.commands) ? choice.commands : [];
                choice.commands = childCommands;
                const childPathPrefix = [
                    ...path.slice(0, -1),
                    { ...path[path.length - 1], option: optionIndex }
                ];
                childCommands.forEach((childCommand, childIndex) => {
                    renderCommand(childCommand, [...childPathPrefix, { cmd: childIndex }], depth + 2, rowIndexRef);
                });
            });
            return;
        }

        if (command.type === 'function') {
            const label = document.createElement('span');
            label.textContent = 'Call Function';
            label.style.color = COMMAND_COLOR;
            row.appendChild(label);

            const script = applyInputStyle(document.createElement('input'));
            script.value = command.script || '';
            script.placeholder = 'scripts/npc.js';
            script.readOnly = true;
            script.style.minWidth = '180px';
            script.oninput = () => {
                command.script = script.value;
                markDirty();
            };
            row.appendChild(script);

            const pickScriptBtn = createSmallButton('...');
            pickScriptBtn.title = 'Select script';
            pickScriptBtn.onclick = (event) => {
                event.stopPropagation();
                if (!windowRef || typeof windowRef.showPicker !== 'function') {
                    showToast('File picker is not available.', 'warning');
                    return;
                }
                const projectRoot = getProjectRootPath();
                const scriptsRoot = projectRoot ? `${projectRoot}/scripts` : 'C:/';
                windowRef.showPicker('Select Script (.js)', scriptsRoot, (pickedPath) => {
                    if (!pickedPath) return;
                    const normalizedPickedPath = normalizePath(pickedPath);
                    if (projectRoot && !isPathInsideRoot(normalizedPickedPath, scriptsRoot)) {
                        showToast('Select a script inside the project scripts folder.', 'warning');
                        return;
                    }
                    const lowerPath = normalizedPickedPath.toLowerCase();
                    if (!lowerPath.endsWith('.js') && !lowerPath.endsWith('.mjs') && !lowerPath.endsWith('.cjs')) {
                        showToast('Select a JavaScript file.', 'warning');
                        return;
                    }
                    command.script = toProjectRelativePath(normalizedPickedPath);
                    command.functionName = '';
                    markDirty();
                    renderAll();
                }, ['.js', '.mjs', '.cjs'], { rootPath: scriptsRoot });
            };
            row.appendChild(pickScriptBtn);

            const separator = document.createElement('span');
            separator.textContent = ':';
            row.appendChild(separator);

            const functionSelect = applySelectStyle(document.createElement('select'));
            functionSelect.style.minWidth = '160px';
            const setFunctionOptions = (functionNames = []) => {
                const currentValue = String(command.functionName || '').trim();
                functionSelect.innerHTML = '';
                functionSelect.appendChild(createSelectOption(
                    '',
                    command.script ? 'Select function...' : 'Select script first',
                    { muted: true }
                ));

                const seen = new Set();
                const addOption = (name) => {
                    const safeName = String(name || '').trim();
                    if (!safeName) return;
                    const key = safeName.toLowerCase();
                    if (seen.has(key)) return;
                    seen.add(key);
                    functionSelect.appendChild(createSelectOption(safeName, safeName));
                };
                addOption(currentValue);
                (Array.isArray(functionNames) ? functionNames : []).forEach(addOption);
                functionSelect.value = currentValue;
            };
            setFunctionOptions([]);
            functionSelect.onchange = () => {
                command.functionName = functionSelect.value;
                markDirty();
            };
            row.appendChild(functionSelect);
            if (command.script) {
                loadScriptFunctionNames(command.script).then((functionNames) => {
                    if (!functionSelect.isConnected) return;
                    setFunctionOptions(functionNames);
                });
            }
            row.appendChild(createActionButtons(path));
            editor.appendChild(row);
            return;
        }

        if (command.type === 'setSheet') {
            const label = document.createElement('span');
            label.textContent = 'Set Dialogue Sheet';
            label.style.color = COMMAND_COLOR;
            row.appendChild(label);

            const select = applySelectStyle(document.createElement('select'));
            state.data.sheets.forEach((sheet) => {
                select.appendChild(createSelectOption(sheet.id, sheet.name || sheet.id));
            });
            select.value = command.sheet || state.data.initialSheet;
            select.onchange = () => {
                command.sheet = select.value;
                markDirty();
            };
            row.appendChild(select);
            row.appendChild(createActionButtons(path));
            editor.appendChild(row);
            return;
        }

        if (command.type === 'message') {
            const label = document.createElement('span');
            label.textContent = 'Send Message';
            label.style.color = COMMAND_COLOR;
            row.appendChild(label);

            const message = applyInputStyle(document.createElement('input'));
            message.value = command.message || '';
            message.placeholder = 'Message';
            message.style.minWidth = '180px';
            message.style.color = VALUE_COLOR;
            message.oninput = () => {
                command.message = message.value;
                markDirty();
            };
            row.appendChild(message);

            const separator = document.createElement('span');
            separator.textContent = ':';
            separator.style.color = MUTED_COLOR;
            row.appendChild(separator);

            const content = applyInputStyle(document.createElement('input'));
            content.value = command.content || '';
            content.placeholder = 'Content';
            content.style.flex = '1';
            content.style.color = VALUE_COLOR;
            content.oninput = () => {
                command.content = content.value;
                markDirty();
            };
            row.appendChild(content);

            row.appendChild(createActionButtons(path));
            editor.appendChild(row);
            return;
        }

        const label = document.createElement('span');
        label.textContent = 'Text';
        label.style.color = COMMAND_COLOR;
        row.appendChild(label);

        const speaker = applyInputStyle(document.createElement('input'));
        speaker.value = command.speaker || '';
        speaker.placeholder = 'Speaker';
        speaker.style.color = VALUE_COLOR;
        speaker.oninput = () => {
            command.speaker = speaker.value;
            markDirty();
        };
        row.appendChild(speaker);

        row.appendChild(createTexturePickerField(command.image || '', (value) => {
            command.image = value;
            markDirty();
            renderAll();
        }));

        const separator = document.createElement('span');
        separator.textContent = ':';
        separator.style.color = MUTED_COLOR;
        row.appendChild(separator);

        const text = applyInputStyle(document.createElement('input'));
        text.value = command.text || '';
        text.placeholder = 'Dialogue text';
        text.style.flex = '1';
        text.style.color = VALUE_COLOR;
        text.oninput = () => {
            command.text = text.value;
            markDirty();
        };
        row.appendChild(text);
        row.appendChild(createActionButtons(path));
        editor.appendChild(row);
    };

    const renderEditor = () => {
        editor.innerHTML = '';
        if (state.loadError) {
            const error = document.createElement('div');
            error.textContent = state.loadError;
            Object.assign(error.style, {
                padding: '16px',
                color: 'var(--editor-danger)'
            });
            editor.appendChild(error);
            return;
        }

        const sheet = getActiveSheet();
        const rowIndexRef = { index: 0 };
        if (!Array.isArray(sheet.commands)) sheet.commands = [];
        sheet.commands.forEach((command, index) => {
            renderCommand(command, [{ cmd: index }], 0, rowIndexRef);
        });
        if (sheet.commands.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = 'Use the toolbar to add dialogue commands.';
            Object.assign(empty.style, {
                padding: '16px',
                color: MUTED_COLOR
            });
            editor.appendChild(empty);
        }
    };

    const renderAll = () => {
        state.data = normalizeDialogueData(state.data);
        if (!state.selectedSheetId || !state.data.sheets.some((sheet) => sheet.id === state.selectedSheetId)) {
            state.selectedSheetId = state.data.initialSheet || state.data.sheets[0].id;
        }
        renderSheetList();
        renderEditor();
        updateToolbarState();
    };

    const save = async () => {
        if (!state.openFilePath) return;
        try {
            const response = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: state.openFilePath,
                    content: serializeDialogueData(state.data)
                })
            });
            if (!response.ok) throw new Error(await response.text());
            state.dirty = false;
            updateToolbarState();
            showToast('Dialogue saved!', 'success');
        } catch (error) {
            console.error('Failed to save dialogue:', error);
            showToast(`Failed to save dialogue: ${error.message}`, 'error');
        }
    };

    addTextBtn.onclick = () => insertCommand(createTextCommand());
    addChoiceBtn.onclick = () => insertCommand(createChoiceCommand());
    addFunctionBtn.onclick = () => insertCommand(createFunctionCommand());
    addSetSheetBtn.onclick = () => insertCommand(createSetSheetCommand(state.data.initialSheet));
    addMessageBtn.onclick = () => insertCommand(createMessageCommand());
    saveBtn.onclick = save;
    addSheetBtn.onclick = () => {
        const sheetId = ensureUniqueSheetId(state.data, `sheet_${state.data.sheets.length + 1}`);
        state.data.sheets.push({
            id: sheetId,
            name: `Sheet ${state.data.sheets.length + 1}`,
            commands: []
        });
        state.selectedSheetId = sheetId;
        state.selection = null;
        markDirty();
        renderAll();
    };

    container.addEventListener('mousedown', () => {
        runtime.activeEditorPanel = panel;
    });

    windowRef.uiDialogueEditorLoad = async function (path) {
        const normalizedPath = normalizePath(path);
        runtime.activeEditorPanel = panel;
        state.openFilePath = normalizedPath;
        state.loadError = '';

        try {
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(normalizedPath));
            if (!response.ok) throw new Error(await response.text());
            const content = await response.text();
            const rawData = content.trim() ? JSON.parse(content) : createDefaultDialogueData();
            state.data = normalizeDialogueData(rawData);
            state.selectedSheetId = state.data.initialSheet || state.data.sheets[0].id;
            state.selection = null;
            state.dirty = false;
            state.loadError = '';
            renderAll();
        } catch (error) {
            console.error('Failed to load dialogue:', error);
            state.data = createDefaultDialogueData();
            state.selectedSheetId = DEFAULT_SHEET_ID;
            state.selection = null;
            state.dirty = false;
            state.loadError = error.message || 'Failed to load dialogue.';
            renderAll();
            showToast(`Failed to open dialogue: ${state.loadError}`, 'error');
        }
    };

    container._panelCleanup = () => {
        if (windowRef.uiDialogueEditorLoad && runtime.activeEditorPanel === panel) {
            delete windowRef.uiDialogueEditorLoad;
        }
        if (runtime.activeEditorPanel === panel) {
            runtime.activeEditorPanel = null;
        }
    };

    renderAll();
    return container;
}

export function createDialoguePanelContent(type, panel) {
    if (type === 'dialogueeditor') {
        return renderDialogueEditorPanel(panel);
    }
    return null;
}

export function createDefaultDialogueAssetContent() {
    return serializeDialogueData(createDefaultDialogueData());
}
