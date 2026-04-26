const DATABASE_FIELD_TYPES = Object.freeze(['Float', 'Int', 'String', 'Boolean', 'Array', 'Object']);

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

function getEditorModal() {
    const windowRef = getWindowRef();
    return windowRef && windowRef.EditorModal ? windowRef.EditorModal : null;
}

function showToast(message, type = 'info') {
    const windowRef = getWindowRef();
    if (windowRef && typeof windowRef.showToast === 'function') {
        windowRef.showToast(message, type);
    }
}

function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue(value) {
    if (Array.isArray(value) || isPlainObject(value)) {
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_error) {
            return Array.isArray(value) ? [] : {};
        }
    }
    return value;
}

function normalizeFieldType(type) {
    const normalized = String(type || '').trim();
    return DATABASE_FIELD_TYPES.includes(normalized) ? normalized : 'String';
}

function defaultValueForType(type) {
    switch (normalizeFieldType(type)) {
        case 'Float':
        case 'Int':
            return 0;
        case 'Boolean':
            return false;
        case 'Array':
            return [];
        case 'Object':
            return {};
        case 'String':
        default:
            return '';
    }
}

function normalizeValueForType(value, type) {
    switch (normalizeFieldType(type)) {
        case 'Float': {
            const numeric = Number.parseFloat(value);
            return Number.isFinite(numeric) ? numeric : 0;
        }
        case 'Int': {
            const numeric = Number.parseInt(value, 10);
            return Number.isFinite(numeric) ? Math.trunc(numeric) : 0;
        }
        case 'Boolean':
            return typeof value === 'string'
                ? value.trim().toLowerCase() === 'true'
                : !!value;
        case 'Array':
            return Array.isArray(value) ? cloneValue(value) : [];
        case 'Object':
            return isPlainObject(value) ? cloneValue(value) : {};
        case 'String':
        default:
            return value === null || value === undefined ? '' : String(value);
    }
}

function inferFieldType(value) {
    if (Array.isArray(value)) return 'Array';
    if (isPlainObject(value)) return 'Object';
    if (typeof value === 'boolean') return 'Boolean';
    if (typeof value === 'number') return Number.isInteger(value) ? 'Int' : 'Float';
    return 'String';
}

function mergeFieldType(currentType, nextType) {
    const current = normalizeFieldType(currentType);
    const next = normalizeFieldType(nextType);
    if (current === next) return current;
    if ((current === 'Int' && next === 'Float') || (current === 'Float' && next === 'Int')) {
        return 'Float';
    }
    return current;
}

function parseDatabaseContent(content) {
    const raw = String(content || '').trim();
    if (!raw) return [];

    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch (_jsonError) {
        try {
            parsed = Function('"use strict"; return (' + raw + ');')();
        } catch (evalError) {
            throw new Error(`Invalid database syntax: ${evalError.message}`);
        }
    }

    if (!Array.isArray(parsed)) {
        throw new Error('Database file must contain an array.');
    }

    return parsed.map((entry, index) => {
        if (isPlainObject(entry)) return { ...entry };
        if (entry === null || entry === undefined) return { id: index };
        return { id: index, value: entry };
    });
}

function serializeDatabaseItems(items) {
    return JSON.stringify(Array.isArray(items) ? items : [], null, 2);
}

function ensureSequentialIds(items) {
    const normalizedItems = Array.isArray(items) ? items : [];
    const usedIds = new Set();
    let nextId = 0;

    normalizedItems.forEach((item) => {
        if (!isPlainObject(item)) return;

        const numericId = Number(item.id);
        const hasValidId = Number.isInteger(numericId) && numericId >= 0 && !usedIds.has(numericId);
        if (hasValidId) {
            item.id = numericId;
            usedIds.add(numericId);
            nextId = Math.max(nextId, numericId + 1);
            return;
        }

        while (usedIds.has(nextId)) nextId += 1;
        item.id = nextId;
        usedIds.add(nextId);
        nextId += 1;
    });
}

function inferSchema(items) {
    const fieldMap = new Map();
    (Array.isArray(items) ? items : []).forEach((item) => {
        if (!isPlainObject(item)) return;
        Object.keys(item).forEach((key) => {
            if (key === 'id') return;
            const inferredType = inferFieldType(item[key]);
            if (!fieldMap.has(key)) {
                fieldMap.set(key, { name: key, type: inferredType });
                return;
            }

            const existing = fieldMap.get(key);
            existing.type = mergeFieldType(existing.type, inferredType);
        });
    });
    return Array.from(fieldMap.values());
}

function normalizeSchema(schema) {
    if (!Array.isArray(schema)) return [];
    const usedNames = new Set();
    const normalized = [];

    schema.forEach((field) => {
        const rawName = String(field && field.name ? field.name : '').trim();
        if (!rawName || rawName === 'id' || usedNames.has(rawName)) return;
        usedNames.add(rawName);
        normalized.push({
            name: rawName,
            type: normalizeFieldType(field.type)
        });
    });

    return normalized;
}

function normalizeItemsToSchema(state) {
    ensureSequentialIds(state.items);
    state.schema = normalizeSchema(state.schema);

    state.items.forEach((item) => {
        if (!isPlainObject(item)) return;

        state.schema.forEach((field) => {
            if (!Object.prototype.hasOwnProperty.call(item, field.name)) {
                item[field.name] = defaultValueForType(field.type);
                return;
            }
            item[field.name] = normalizeValueForType(item[field.name], field.type);
        });

        Object.keys(item).forEach((key) => {
            if (key === 'id') return;
            const exists = state.schema.some((field) => field.name === key);
            if (!exists) delete item[key];
        });
    });
}

function createDefaultFieldName(schema) {
    const used = new Set((Array.isArray(schema) ? schema : []).map((field) => field.name));
    let index = 1;
    while (used.has(`field${index}`)) index += 1;
    return `field${index}`;
}

function getItemDisplayName(item, schema) {
    if (!item || typeof item !== 'object') return 'Unnamed';

    const directName = [item.Name, item.name].find((value) => typeof value === 'string' && value.trim());
    if (directName) return directName.trim();

    const firstStringField = (Array.isArray(schema) ? schema : []).find((field) => {
        if (!field) return false;
        const value = item[field.name];
        return typeof value === 'string' && value.trim();
    });
    if (firstStringField) return String(item[firstStringField.name]).trim();

    const fallbackField = (Array.isArray(schema) ? schema : []).find((field) => field && item[field.name] !== undefined && item[field.name] !== null);
    if (fallbackField) {
        const value = item[fallbackField.name];
        if (typeof value === 'object') return fallbackField.name;
        return String(value);
    }

    return 'Unnamed';
}

function matchesSearch(item, schema, searchTerm) {
    if (!searchTerm) return true;
    const text = String(searchTerm).trim().toLowerCase();
    if (!text) return true;

    const idText = String(item && item.id !== undefined ? item.id : '').toLowerCase();
    const labelText = getItemDisplayName(item, schema).toLowerCase();
    if (idText.includes(text) || labelText.includes(text)) return true;

    return (Array.isArray(schema) ? schema : []).some((field) => {
        if (!field) return false;
        const value = item ? item[field.name] : undefined;
        if (value === undefined || value === null) return false;
        if (typeof value === 'object') {
            try {
                return JSON.stringify(value).toLowerCase().includes(text);
            } catch (_error) {
                return false;
            }
        }
        return String(value).toLowerCase().includes(text);
    });
}

function getDatabaseRuntime(windowRef) {
    if (!windowRef.__databaseEditorRuntime) {
        windowRef.__databaseEditorRuntime = {
            activeEditorPanel: null,
            refreshMain: null,
            refreshFields: null
        };
    }
    return windowRef.__databaseEditorRuntime;
}

function findPanelByType(windowRef, type) {
    const layoutMgr = windowRef && windowRef.layoutMgr;
    if (!layoutMgr || !layoutMgr.panels) return null;
    for (const panel of layoutMgr.panels) {
        if (panel && panel.type === type) return panel;
    }
    return null;
}

function bringPanelToFront(windowRef, panel) {
    if (!windowRef || !panel || !windowRef.layoutMgr) return;
    if (panel.isFloating && typeof windowRef.layoutMgr.bringPanelToFront === 'function') {
        windowRef.layoutMgr.bringPanelToFront(panel);
    }
}

function focusPanelByType(windowRef, type) {
    const panel = findPanelByType(windowRef, type);
    if (!panel) return null;
    bringPanelToFront(windowRef, panel);
    return panel;
}

async function saveDatabaseState(state) {
    const windowRef = getWindowRef();
    if (!windowRef || !state || !state.openFilePath) return false;

    normalizeItemsToSchema(state);

    const response = await windowRef.fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            path: state.openFilePath,
            content: serializeDatabaseItems(state.items)
        })
    });

    if (!response.ok) {
        throw new Error(await response.text());
    }

    state.dirty = false;
    return true;
}

function createToolbarButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gc-btn-small';
    button.textContent = label;
    return button;
}

function createMainEditorState(panel) {
    if (!panel.state) panel.state = {};
    return Object.assign(panel.state, {
        openFilePath: panel.state.openFilePath || '',
        items: Array.isArray(panel.state.items) ? panel.state.items : [],
        schema: Array.isArray(panel.state.schema) ? panel.state.schema : [],
        selectedIndex: Number.isInteger(panel.state.selectedIndex) ? panel.state.selectedIndex : 0,
        searchTerm: typeof panel.state.searchTerm === 'string' ? panel.state.searchTerm : '',
        dirty: panel.state.dirty === true,
        loadError: typeof panel.state.loadError === 'string' ? panel.state.loadError : ''
    });
}

function validateFieldRename(state, fieldIndex, nextName) {
    const trimmed = String(nextName || '').trim();
    if (!trimmed) return { valid: false, message: 'Field name cannot be empty.' };
    if (trimmed === 'id') return { valid: false, message: 'Field name "id" is reserved.' };
    const duplicateIndex = state.schema.findIndex((field, index) => index !== fieldIndex && field.name === trimmed);
    if (duplicateIndex !== -1) return { valid: false, message: `Field "${trimmed}" already exists.` };
    return { valid: true, name: trimmed };
}

function renderDatabaseEditorPanel(panel) {
    const windowRef = getWindowRef();
    const runtime = getDatabaseRuntime(windowRef);
    const state = createMainEditorState(panel);
    runtime.activeEditorPanel = panel;

    const container = document.createElement('div');
    Object.assign(container.style, {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--editor-surface-1)'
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

    const addItemBtn = createToolbarButton('Add Item');
    const editFieldsBtn = createToolbarButton('Edit Fields');
    const saveBtn = createToolbarButton('Save');
    toolbar.appendChild(addItemBtn);
    toolbar.appendChild(editFieldsBtn);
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
        width: '220px',
        minWidth: '220px',
        borderRight: '1px solid var(--editor-border)',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--editor-surface-2)'
    });
    body.appendChild(sidebar);

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Search...';
    Object.assign(searchInput.style, {
        margin: '8px',
        padding: '6px 8px',
        fontSize: '11px',
        color: 'var(--editor-text)',
        background: 'var(--editor-surface-1)',
        border: '1px solid var(--editor-border)',
        outline: 'none'
    });
    sidebar.appendChild(searchInput);

    const listLabel = document.createElement('div');
    listLabel.textContent = 'ID / Name';
    Object.assign(listLabel.style, {
        padding: '0 8px 6px',
        fontSize: '10px',
        color: 'var(--editor-text-soft)',
        textTransform: 'uppercase',
        letterSpacing: '0.05em'
    });
    sidebar.appendChild(listLabel);

    const listContainer = document.createElement('div');
    Object.assign(listContainer.style, {
        flex: '1',
        minHeight: '0',
        overflowY: 'auto',
        padding: '0 6px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px'
    });
    sidebar.appendChild(listContainer);

    const detailContainer = document.createElement('div');
    Object.assign(detailContainer.style, {
        flex: '1',
        minWidth: '0',
        overflowY: 'auto',
        padding: '10px'
    });
    body.appendChild(detailContainer);

    const updateToolbarState = () => {
        const filename = state.openFilePath ? state.openFilePath.split('/').pop() : 'No file selected';
        fileInfo.textContent = state.openFilePath ? `${filename}${state.dirty ? ' - modified' : ''}` : filename;
        saveBtn.textContent = state.dirty ? 'Save *' : 'Save';
        saveBtn.disabled = !state.openFilePath;
        saveBtn.style.opacity = saveBtn.disabled ? '0.65' : '1';
        editFieldsBtn.disabled = !state.openFilePath;
        editFieldsBtn.style.opacity = editFieldsBtn.disabled ? '0.65' : '1';
        addItemBtn.disabled = !state.openFilePath;
        addItemBtn.style.opacity = addItemBtn.disabled ? '0.65' : '1';
    };

    const markDirty = () => {
        state.dirty = true;
        updateToolbarState();
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    };

    const renderItemList = () => {
        listContainer.innerHTML = '';
        const filteredItems = state.items.filter((item) => matchesSearch(item, state.schema, state.searchTerm));

        if (!filteredItems.length) {
            const empty = document.createElement('div');
            empty.textContent = state.items.length ? 'No matching items.' : 'No items yet.';
            Object.assign(empty.style, {
                padding: '10px 8px',
                fontSize: '11px',
                color: 'var(--editor-text-soft)',
                textAlign: 'center',
                border: '1px dashed var(--editor-border)'
            });
            listContainer.appendChild(empty);
            return;
        }

        filteredItems.forEach((item) => {
            const actualIndex = state.items.indexOf(item);
            const row = document.createElement('button');
            row.type = 'button';
            row.textContent = `${item.id}  ${getItemDisplayName(item, state.schema)}`;
            Object.assign(row.style, {
                width: '100%',
                padding: '6px 8px',
                textAlign: 'left',
                fontSize: '11px',
                color: actualIndex === state.selectedIndex ? '#fff' : 'var(--editor-text)',
                background: actualIndex === state.selectedIndex ? 'var(--editor-accent)' : 'var(--editor-surface-1)',
                border: '1px solid ' + (actualIndex === state.selectedIndex ? 'var(--editor-accent)' : 'var(--editor-border)'),
                cursor: 'pointer'
            });
            row.onclick = () => {
                state.selectedIndex = actualIndex;
                renderAll();
            };
            listContainer.appendChild(row);
        });
    };

    const renderFieldEditor = (field, item) => {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'grid',
            gridTemplateColumns: '160px minmax(0, 1fr)',
            gap: '8px',
            alignItems: 'start',
            marginBottom: '8px'
        });

        const label = document.createElement('label');
        label.textContent = field.name;
        Object.assign(label.style, {
            padding: '8px 10px',
            border: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-2)',
            fontSize: '11px',
            color: 'var(--editor-text)',
            boxSizing: 'border-box'
        });
        row.appendChild(label);

        const value = item[field.name];
        let control = null;

        if (field.type === 'Boolean') {
            const checkboxWrap = document.createElement('div');
            Object.assign(checkboxWrap.style, {
                display: 'flex',
                alignItems: 'center',
                minHeight: '34px',
                padding: '0 10px',
                border: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-1)'
            });

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = !!value;
            input.onchange = () => {
                item[field.name] = input.checked;
                markDirty();
                renderItemList();
            };
            checkboxWrap.appendChild(input);
            control = checkboxWrap;
        } else if (field.type === 'Array' || field.type === 'Object') {
            const textarea = document.createElement('textarea');
            textarea.value = JSON.stringify(value, null, 2);
            Object.assign(textarea.style, {
                width: '100%',
                minHeight: '72px',
                resize: 'vertical',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box',
                fontFamily: 'Consolas, Monaco, monospace'
            });

            const commitJsonValue = () => {
                try {
                    const parsed = JSON.parse(textarea.value || (field.type === 'Array' ? '[]' : '{}'));
                    if (field.type === 'Array' && !Array.isArray(parsed)) {
                        throw new Error('Value must be a JSON array.');
                    }
                    if (field.type === 'Object' && !isPlainObject(parsed)) {
                        throw new Error('Value must be a JSON object.');
                    }
                    textarea.style.borderColor = 'var(--editor-border)';
                    item[field.name] = parsed;
                    markDirty();
                    renderItemList();
                    return true;
                } catch (_error) {
                    textarea.style.borderColor = 'var(--editor-danger)';
                    return false;
                }
            };

            textarea.addEventListener('input', () => {
                commitJsonValue();
            });
            textarea.addEventListener('blur', () => {
                if (!commitJsonValue()) {
                    textarea.value = JSON.stringify(item[field.name], null, 2);
                    textarea.style.borderColor = 'var(--editor-border)';
                }
            });
            control = textarea;
        } else {
            const input = document.createElement('input');
            input.type = field.type === 'Float' || field.type === 'Int' ? 'number' : 'text';
            if (field.type === 'Float') input.step = '0.01';
            if (field.type === 'Int') input.step = '1';
            input.value = field.type === 'String' ? String(value ?? '') : String(value ?? 0);
            Object.assign(input.style, {
                width: '100%',
                minHeight: '34px',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box'
            });

            const commitInputValue = (finalize = false) => {
                if (field.type === 'String') {
                    item[field.name] = input.value;
                    markDirty();
                    renderItemList();
                    return;
                }

                if (input.value === '' && !finalize) return;
                const nextValue = normalizeValueForType(input.value, field.type);
                item[field.name] = nextValue;
                if (finalize) input.value = String(nextValue);
                markDirty();
                renderItemList();
            };

            input.addEventListener('input', () => commitInputValue(false));
            input.addEventListener('blur', () => commitInputValue(true));
            control = input;
        }

        row.appendChild(control);
        return row;
    };

    const renderDetailPane = () => {
        detailContainer.innerHTML = '';

        if (state.loadError) {
            const errorBox = document.createElement('div');
            errorBox.textContent = state.loadError;
            Object.assign(errorBox.style, {
                padding: '12px',
                border: '1px solid var(--editor-danger)',
                color: 'var(--editor-danger)',
                background: 'rgba(255, 90, 90, 0.08)',
                fontSize: '11px'
            });
            detailContainer.appendChild(errorBox);
            return;
        }

        if (!state.items.length) {
            const empty = document.createElement('div');
            empty.textContent = state.openFilePath
                ? 'Click "Add Item" to create the first entry.'
                : 'Open a .db file to start editing.';
            Object.assign(empty.style, {
                padding: '18px',
                border: '1px dashed var(--editor-border)',
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                textAlign: 'center'
            });
            detailContainer.appendChild(empty);
            return;
        }

        if (state.selectedIndex < 0 || state.selectedIndex >= state.items.length) {
            state.selectedIndex = 0;
        }

        const item = state.items[state.selectedIndex];
        if (!item) return;

        const idRow = document.createElement('div');
        Object.assign(idRow.style, {
            display: 'grid',
            gridTemplateColumns: '160px minmax(0, 1fr)',
            gap: '8px',
            marginBottom: '8px'
        });
        idRow.innerHTML = `
            <div style="padding:8px 10px; border:1px solid var(--editor-border); background:var(--editor-surface-2); font-size:11px; color:var(--editor-text);">ID</div>
            <div style="padding:8px 10px; border:1px solid var(--editor-border); background:var(--editor-surface-1); font-size:11px; color:var(--editor-text-soft);">${item.id}</div>
        `;
        detailContainer.appendChild(idRow);

        if (!state.schema.length) {
            const noFields = document.createElement('div');
            noFields.textContent = 'No editable fields yet. Use "Edit Fields" to add one.';
            Object.assign(noFields.style, {
                padding: '12px',
                border: '1px dashed var(--editor-border)',
                color: 'var(--editor-text-soft)',
                fontSize: '11px'
            });
            detailContainer.appendChild(noFields);
            return;
        }

        state.schema.forEach((field) => {
            detailContainer.appendChild(renderFieldEditor(field, item));
        });
    };

    const renderAll = () => {
        normalizeItemsToSchema(state);
        searchInput.value = state.searchTerm;
        renderItemList();
        renderDetailPane();
        updateToolbarState();
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    };

    addItemBtn.onclick = () => {
        if (!state.openFilePath) return;
        normalizeItemsToSchema(state);
        const nextId = state.items.reduce((maxValue, item) => Math.max(maxValue, Number(item && item.id) || 0), -1) + 1;
        const nextItem = { id: nextId };
        state.schema.forEach((field) => {
            nextItem[field.name] = cloneValue(defaultValueForType(field.type));
        });
        state.items.push(nextItem);
        state.selectedIndex = state.items.length - 1;
        markDirty();
        renderAll();
    };

    editFieldsBtn.onclick = () => {
        if (!windowRef || !windowRef.layoutMgr || !state.openFilePath) return;
        windowRef.layoutMgr.openPanel('databasefields', {
            fixedTitle: 'Editing Database Fields',
            width: 520,
            height: 360
        });
        focusPanelByType(windowRef, 'databasefields');
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    };

    saveBtn.onclick = async () => {
        if (!state.openFilePath) return;
        try {
            await saveDatabaseState(state);
            updateToolbarState();
            showToast('Database saved!', 'success');
        } catch (error) {
            console.error('Failed to save database:', error);
            showToast(`Failed to save database: ${error.message}`, 'error');
        }
    };

    searchInput.addEventListener('input', () => {
        state.searchTerm = searchInput.value;
        renderItemList();
    });

    container.addEventListener('mousedown', () => {
        runtime.activeEditorPanel = panel;
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    });

    windowRef.uiDatabaseEditorLoad = async function (path) {
        const normalizedPath = normalizePath(path);
        runtime.activeEditorPanel = panel;
        state.openFilePath = normalizedPath;
        state.loadError = '';

        try {
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(normalizedPath));
            if (!response.ok) {
                throw new Error(await response.text());
            }

            const content = await response.text();
            state.items = parseDatabaseContent(content);
            ensureSequentialIds(state.items);
            state.schema = inferSchema(state.items);
            normalizeItemsToSchema(state);
            state.selectedIndex = state.items.length ? Math.max(0, Math.min(state.selectedIndex, state.items.length - 1)) : 0;
            state.searchTerm = '';
            state.dirty = false;
            state.loadError = '';
            renderAll();
        } catch (error) {
            console.error('Failed to load database:', error);
            state.items = [];
            state.schema = [];
            state.selectedIndex = 0;
            state.searchTerm = '';
            state.dirty = false;
            state.loadError = error.message || 'Failed to load database.';
            renderAll();
            showToast(`Failed to open database: ${state.loadError}`, 'error');
        }
    };

    runtime.refreshMain = () => {
        if (runtime.activeEditorPanel === panel) renderAll();
    };

    container._panelCleanup = () => {
        if (windowRef.uiDatabaseEditorLoad && runtime.activeEditorPanel === panel) {
            delete windowRef.uiDatabaseEditorLoad;
        }
        if (runtime.activeEditorPanel === panel) {
            runtime.activeEditorPanel = null;
        }
        if (runtime.refreshMain) {
            runtime.refreshMain = null;
        }
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    };

    renderAll();
    return container;
}

function renderDatabaseFieldsPanel(panel) {
    const windowRef = getWindowRef();
    const runtime = getDatabaseRuntime(windowRef);

    const container = document.createElement('div');
    Object.assign(container.style, {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--editor-surface-1)'
    });

    const toolbar = document.createElement('div');
    Object.assign(toolbar.style, {
        padding: '8px',
        borderBottom: '1px solid var(--editor-border)',
        background: 'var(--editor-surface-3)'
    });
    container.appendChild(toolbar);

    const addFieldBtn = createToolbarButton('Add Field');
    toolbar.appendChild(addFieldBtn);

    const content = document.createElement('div');
    Object.assign(content.style, {
        flex: '1',
        minHeight: '0',
        overflowY: 'auto',
        padding: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px'
    });
    container.appendChild(content);

    const getActiveState = () => {
        const activePanel = runtime.activeEditorPanel;
        if (!activePanel || !activePanel.state) return null;
        return activePanel.state;
    };

    const refreshViews = () => {
        const activeState = getActiveState();
        if (activeState) {
            normalizeItemsToSchema(activeState);
            activeState.dirty = true;
        }
        if (typeof runtime.refreshMain === 'function') runtime.refreshMain();
        if (typeof runtime.refreshFields === 'function') runtime.refreshFields();
    };

    const removeFieldAt = async (fieldIndex) => {
        const state = getActiveState();
        if (!state || !state.schema[fieldIndex]) return;
        const field = state.schema[fieldIndex];

        const modal = getEditorModal();
        const shouldRemove = modal && typeof modal.confirm === 'function'
            ? await modal.confirm('Remove Field', `Delete field "${field.name}" from all items?`, true)
            : true;
        if (!shouldRemove) return;

        state.schema.splice(fieldIndex, 1);
        state.items.forEach((item) => {
            if (item && typeof item === 'object') delete item[field.name];
        });
        refreshViews();
    };

    const renderFields = () => {
        const state = getActiveState();
        content.innerHTML = '';

        if (!state || !state.openFilePath) {
            const empty = document.createElement('div');
            empty.textContent = 'Open a database in Data Base Editor to edit its fields.';
            Object.assign(empty.style, {
                padding: '12px',
                border: '1px dashed var(--editor-border)',
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                textAlign: 'center'
            });
            content.appendChild(empty);
            addFieldBtn.disabled = true;
            addFieldBtn.style.opacity = '0.65';
            return;
        }

        addFieldBtn.disabled = false;
        addFieldBtn.style.opacity = '1';

        if (!state.schema.length) {
            const empty = document.createElement('div');
            empty.textContent = 'No custom fields yet. Click "Add Field" to create one.';
            Object.assign(empty.style, {
                padding: '12px',
                border: '1px dashed var(--editor-border)',
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                textAlign: 'center'
            });
            content.appendChild(empty);
            return;
        }

        state.schema.forEach((field, fieldIndex) => {
            const row = document.createElement('div');
            Object.assign(row.style, {
                display: 'grid',
                gridTemplateColumns: '130px minmax(0, 1fr)',
                gap: '8px',
                padding: '8px',
                border: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-2)'
            });

            const typeSelect = document.createElement('select');
            Object.assign(typeSelect.style, {
                width: '100%',
                minHeight: '32px',
                padding: '4px 6px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)'
            });
            DATABASE_FIELD_TYPES.forEach((type) => {
                const option = document.createElement('option');
                option.value = type;
                option.textContent = type;
                if (field.type === type) option.selected = true;
                typeSelect.appendChild(option);
            });
            typeSelect.addEventListener('change', () => {
                field.type = normalizeFieldType(typeSelect.value);
                state.items.forEach((item) => {
                    if (!item || typeof item !== 'object') return;
                    item[field.name] = normalizeValueForType(item[field.name], field.type);
                });
                refreshViews();
            });

            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.value = field.name;
            Object.assign(nameInput.style, {
                width: '100%',
                minHeight: '32px',
                padding: '6px 8px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box'
            });
            nameInput.addEventListener('change', () => {
                const validation = validateFieldRename(state, fieldIndex, nameInput.value);
                if (!validation.valid) {
                    nameInput.value = field.name;
                    showToast(validation.message, 'warning');
                    return;
                }

                const previousName = field.name;
                const nextName = validation.name;
                if (previousName === nextName) return;

                state.items.forEach((item) => {
                    if (!item || typeof item !== 'object') return;
                    const currentValue = item[previousName];
                    delete item[previousName];
                    item[nextName] = currentValue !== undefined ? currentValue : cloneValue(defaultValueForType(field.type));
                });

                field.name = nextName;
                refreshViews();
            });

            row.appendChild(typeSelect);
            row.appendChild(nameInput);

            row.oncontextmenu = (event) => {
                if (!windowRef || typeof windowRef.showContextMenu !== 'function') return;
                windowRef.showContextMenu(event, [
                    {
                        label: 'Remove Field',
                        action: () => {
                            removeFieldAt(fieldIndex);
                        }
                    }
                ]);
            };

            content.appendChild(row);
        });
    };

    addFieldBtn.onclick = () => {
        const state = getActiveState();
        if (!state) return;

        const nextField = {
            name: createDefaultFieldName(state.schema),
            type: 'String'
        };
        state.schema.push(nextField);
        state.items.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            item[nextField.name] = defaultValueForType(nextField.type);
        });
        refreshViews();
    };

    runtime.refreshFields = renderFields;

    container._panelCleanup = () => {
        if (runtime.refreshFields === renderFields) {
            runtime.refreshFields = null;
        }
    };

    renderFields();
    return container;
}

export function createDatabasePanelContent(type, panel) {
    if (type === 'databaseeditor') {
        return renderDatabaseEditorPanel(panel);
    }
    if (type === 'databasefields') {
        return renderDatabaseFieldsPanel(panel);
    }
    return null;
}
