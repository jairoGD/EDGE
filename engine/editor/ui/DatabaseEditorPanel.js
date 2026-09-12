import { DATABASE_FIELD_TYPES } from '../../shared/DatabaseFieldTypes.js?v=1';
import {
    parseDatabaseDocument,
    serializeDatabaseDocument
} from '../../shared/DatabaseDocument.js?v=1';
import { extractScriptFunctionNames } from '../../shared/ScriptAttachment.js?v=1';

export const DATABASE_FUNCTION_SCRIPT_EXTENSIONS = Object.freeze(['.js', '.mjs', '.cjs', '.py']);
export const DATABASE_EDITOR_FIELD_TYPES = Object.freeze([
    ...DATABASE_FIELD_TYPES,
    'Format'
]);

export function isSupportedDatabaseFunctionScriptPath(scriptPath) {
    const normalizedPath = String(scriptPath || '').trim().toLowerCase();
    return DATABASE_FUNCTION_SCRIPT_EXTENSIONS.some((extension) => normalizedPath.endsWith(extension));
}

export function extractDatabaseScriptFunctionNames(source, scriptPath = '') {
    return extractScriptFunctionNames(source, scriptPath)
        .sort((left, right) => left.localeCompare(right));
}

const DATABASE_ASSET_FIELD_CONFIGS = Object.freeze({
    Texture: Object.freeze({
        label: 'Texture',
        folder: 'textures',
        placeholder: 'textures/items/icon.png',
        title: 'Select Texture',
        extensions: Object.freeze(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.ico', '.ktx2']),
        preview: 'image'
    }),
    Sound: Object.freeze({
        label: 'Sound',
        folder: 'sounds',
        placeholder: 'sounds/pickup.wav',
        title: 'Select Sound',
        extensions: Object.freeze(['.wav', '.mp3', '.ogg', '.m4a', '.flac', '.aac', '.opus']),
        preview: 'audio'
    }),
    Prefab: Object.freeze({
        label: 'Prefab',
        folder: 'prefabs',
        placeholder: 'item.prefab',
        title: 'Select Prefab',
        extensions: Object.freeze(['.prefab'])
    }),
    Model: Object.freeze({
        label: 'Model',
        folder: 'models',
        placeholder: 'models/item.model',
        title: 'Select Model',
        extensions: Object.freeze(['.model', '.glb', '.gltf', '.fbx', '.obj'])
    }),
    Material: Object.freeze({
        label: 'Material',
        folder: 'materials',
        placeholder: 'materials/item.mat',
        title: 'Select Material',
        extensions: Object.freeze(['.mat'])
    }),
    Scene: Object.freeze({
        label: 'Scene',
        folder: 'scenes',
        placeholder: 'scenes/mainScene.scene',
        title: 'Select Scene',
        extensions: Object.freeze(['.scene'])
    }),
    Logic: Object.freeze({
        label: 'Logic',
        folder: 'logics',
        placeholder: 'logics/item.logic',
        title: 'Select Logic',
        extensions: Object.freeze(['.logic'])
    }),
    Action: Object.freeze({
        label: 'Action',
        folder: 'actions',
        placeholder: 'actions/player/run.action',
        title: 'Select Action',
        extensions: Object.freeze(['.action'])
    }),
    Script: Object.freeze({
        label: 'Script',
        folder: 'scripts',
        placeholder: 'scripts/item.js',
        title: 'Select Script',
        extensions: Object.freeze(['.js', '.mjs', '.cjs', '.ts'])
    }),
    Database: Object.freeze({
        label: 'Database',
        folder: 'others',
        placeholder: 'others/items.db',
        title: 'Select Database',
        extensions: Object.freeze(['.db'])
    }),
    Font: Object.freeze({
        label: 'Font',
        folder: 'others',
        placeholder: 'others/fonts/main.ttf',
        title: 'Select Font',
        extensions: Object.freeze(['.ttf', '.otf', '.woff', '.woff2'])
    }),
    Video: Object.freeze({
        label: 'Video',
        folder: 'others',
        placeholder: 'others/video/intro.mp4',
        title: 'Select Video',
        extensions: Object.freeze(['.mp4', '.webm', '.mov', '.m4v']),
        preview: 'video'
    }),
    File: Object.freeze({
        label: 'File',
        folder: '',
        placeholder: 'textures/icon.png',
        title: 'Select Project File',
        extensions: null
    })
});

const DATABASE_INTERNAL_FIELD_NAMES = Object.freeze(['id']);
const DATABASE_REQUIRED_FIELD_DEFINITIONS = Object.freeze([
    Object.freeze({ name: 'name', type: 'String' })
]);
const DATABASE_RESERVED_FIELD_NAMES = Object.freeze([
    ...DATABASE_INTERNAL_FIELD_NAMES,
    ...DATABASE_REQUIRED_FIELD_DEFINITIONS.map((field) => field.name),
    'itemId',
    'itemid'
]);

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
    return DATABASE_EDITOR_FIELD_TYPES.includes(normalized) ? normalized : 'String';
}

function defaultValueForType(type) {
    switch (normalizeFieldType(type)) {
        case 'Float':
        case 'Int':
            return 0;
        case 'Boolean':
            return false;
        case 'Color':
            return '#ffffff';
        case 'Vector2':
            return { x: 0, y: 0 };
        case 'Vector3':
            return { x: 0, y: 0, z: 0 };
        case 'Func':
            return { script: '', functionName: '' };
        case 'Array':
            return [];
        case 'Object':
            return {};
        case 'JSON':
        case 'Any':
            return null;
        case 'Text':
        case 'URL':
        case 'Date':
        case 'Time':
        case 'DateTime':
        case 'Texture':
        case 'Sound':
        case 'Prefab':
        case 'Model':
        case 'Material':
        case 'Scene':
        case 'Logic':
        case 'Action':
        case 'Script':
        case 'Database':
        case 'Font':
        case 'Video':
        case 'File':
        case 'String':
        default:
            return '';
    }
}

function implicitDefaultValueForField(field) {
    const fieldType = normalizeFieldType(field && field.type);
    if (fieldType !== 'Format') return defaultValueForType(fieldType);

    const value = {};
    normalizeSchema(field && field.formatSchema).forEach((nestedField) => {
        value[nestedField.name] = cloneValue(defaultValueForField(nestedField));
    });
    return value;
}

function valuesEqual(left, right) {
    if (Object.is(left, right)) return true;
    try {
        return JSON.stringify(left) === JSON.stringify(right);
    } catch (_error) {
        return false;
    }
}

function defaultValueForField(field) {
    if (field && Object.prototype.hasOwnProperty.call(field, 'fallback')) {
        return cloneValue(normalizeValueForField(field.fallback, field));
    }
    return implicitDefaultValueForField(field);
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
        case 'Color': {
            const text = String(value || '').trim();
            if (/^#[0-9a-f]{6}$/i.test(text)) return text;
            if (/^#[0-9a-f]{3}$/i.test(text)) {
                return '#' + text.slice(1).split('').map((part) => part + part).join('');
            }
            return '#ffffff';
        }
        case 'Vector2': {
            const source = isPlainObject(value) ? value : {};
            return {
                x: Number.isFinite(Number(source.x)) ? Number(source.x) : 0,
                y: Number.isFinite(Number(source.y)) ? Number(source.y) : 0
            };
        }
        case 'Vector3': {
            const source = isPlainObject(value) ? value : {};
            return {
                x: Number.isFinite(Number(source.x)) ? Number(source.x) : 0,
                y: Number.isFinite(Number(source.y)) ? Number(source.y) : 0,
                z: Number.isFinite(Number(source.z)) ? Number(source.z) : 0
            };
        }
        case 'Func': {
            if (typeof value === 'string') {
                return { script: '', functionName: value.trim() };
            }
            const source = isPlainObject(value) ? value : {};
            return {
                script: String(source.script ?? source.scriptPath ?? source.path ?? '').trim(),
                functionName: String(source.functionName ?? source.function ?? source.name ?? '').trim()
            };
        }
        case 'Array':
            return Array.isArray(value) ? cloneValue(value) : [];
        case 'Object':
            return isPlainObject(value) ? cloneValue(value) : {};
        case 'Format':
            return isPlainObject(value) ? cloneValue(value) : {};
        case 'JSON':
        case 'Any':
            return value === undefined ? null : cloneValue(value);
        case 'Text':
        case 'URL':
        case 'Date':
        case 'Time':
        case 'DateTime':
        case 'Texture':
        case 'Sound':
        case 'Prefab':
        case 'Model':
        case 'Material':
        case 'Scene':
        case 'Logic':
        case 'Action':
        case 'Script':
        case 'Database':
        case 'Font':
        case 'Video':
        case 'File':
        case 'String':
        default:
            return value === null || value === undefined ? '' : String(value);
    }
}

function normalizeValueForField(value, field) {
    const fieldType = normalizeFieldType(field && field.type);
    if (fieldType !== 'Format') return normalizeValueForType(value, fieldType);

    const source = isPlainObject(value) ? value : {};
    const formatSchema = normalizeSchema(field && field.formatSchema);
    if (!formatSchema.length) return {};

    const normalized = {};
    formatSchema.forEach((nestedField) => {
        const nestedValue = Object.prototype.hasOwnProperty.call(source, nestedField.name)
            ? source[nestedField.name]
            : defaultValueForField(nestedField);
        normalized[nestedField.name] = normalizeValueForField(nestedValue, nestedField);
    });
    return normalized;
}

function inferFieldType(value) {
    if (Array.isArray(value)) return 'Array';
    if (isPlainObject(value)) {
        const hasFunctionName = Object.prototype.hasOwnProperty.call(value, 'functionName')
            || Object.prototype.hasOwnProperty.call(value, 'function')
            || Object.prototype.hasOwnProperty.call(value, 'name');
        const hasScript = Object.prototype.hasOwnProperty.call(value, 'script')
            || Object.prototype.hasOwnProperty.call(value, 'scriptPath')
            || Object.prototype.hasOwnProperty.call(value, 'path');
        if (hasFunctionName && hasScript) return 'Func';
        const keys = Object.keys(value).sort().join(',');
        if (keys === 'x,y') return 'Vector2';
        if (keys === 'x,y,z') return 'Vector3';
        return 'Object';
    }
    if (typeof value === 'boolean') return 'Boolean';
    if (typeof value === 'number') return Number.isInteger(value) ? 'Int' : 'Float';
    if (typeof value === 'string') {
        const lower = value.trim().toLowerCase();
        if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(lower)) return 'Color';
        if (/\.(png|jpe?g|webp|gif|bmp|svg|ico|ktx2)$/i.test(lower)) return 'Texture';
        if (/\.(wav|mp3|ogg|m4a|flac|aac|opus)$/i.test(lower)) return 'Sound';
        if (/\.prefab$/i.test(lower)) return 'Prefab';
        if (/\.(model|glb|gltf|fbx|obj)$/i.test(lower)) return 'Model';
        if (/\.mat$/i.test(lower)) return 'Material';
        if (/\.scene$/i.test(lower)) return 'Scene';
        if (/\.logic$/i.test(lower)) return 'Logic';
        if (/\.action$/i.test(lower)) return 'Action';
        if (/\.(js|mjs|cjs|ts)$/i.test(lower)) return 'Script';
        if (/\.db$/i.test(lower)) return 'Database';
        if (/\.(ttf|otf|woff2?)$/i.test(lower)) return 'Font';
        if (/\.(mp4|webm|mov|m4v)$/i.test(lower)) return 'Video';
    }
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

function normalizeDatabaseItems(items) {
    return (Array.isArray(items) ? items : []).map((entry, index) => {
        if (isPlainObject(entry)) return { ...entry };
        if (entry === null || entry === undefined) return { id: index };
        return { id: index, value: entry };
    });
}

function readDatabaseContent(content) {
    try {
        const document = parseDatabaseDocument(content);
        return {
            items: normalizeDatabaseItems(document.items),
            schema: normalizeSchema(document.schema),
            legacy: document.legacy
        };
    } catch (error) {
        throw new Error(`Invalid database syntax: ${error.message}`);
    }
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

function isReservedDatabaseFieldName(name) {
    const normalized = String(name || '').trim().toLowerCase();
    return DATABASE_RESERVED_FIELD_NAMES.some((reserved) => String(reserved).toLowerCase() === normalized);
}

function ensureRequiredItemFields(item) {
    if (!isPlainObject(item)) return;
    if (Object.prototype.hasOwnProperty.call(item, 'itemId')) delete item.itemId;
    if (Object.prototype.hasOwnProperty.call(item, 'itemid')) delete item.itemid;
    if (item.name === undefined || item.name === null) {
        item.name = '';
    } else {
        item.name = String(item.name);
    }
}

function inferSchema(items) {
    const fieldMap = new Map();
    (Array.isArray(items) ? items : []).forEach((item) => {
        if (!isPlainObject(item)) return;
        Object.keys(item).forEach((key) => {
            if (isReservedDatabaseFieldName(key)) return;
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
        if (!rawName || isReservedDatabaseFieldName(rawName) || usedNames.has(rawName)) return;
        usedNames.add(rawName);
        const normalizedField = {
            name: rawName,
            type: normalizeFieldType(field.type)
        };
        if (normalizedField.type === 'Format') {
            normalizedField.format = String(field.format || field.database || '').trim().replace(/\\/g, '/');
            normalizedField.formatSchema = normalizeSchema(field.formatSchema);
        }
        normalizedField.fallback = Object.prototype.hasOwnProperty.call(field, 'fallback')
            ? normalizeValueForField(field.fallback, normalizedField)
            : implicitDefaultValueForField(normalizedField);
        normalized.push(normalizedField);
    });

    return normalized;
}

function normalizeItemsToSchema(state) {
    ensureSequentialIds(state.items);
    state.schema = normalizeSchema(state.schema);

    state.items.forEach((item) => {
        if (!isPlainObject(item)) return;
        ensureRequiredItemFields(item);

        state.schema.forEach((field) => {
            if (!Object.prototype.hasOwnProperty.call(item, field.name)) {
                item[field.name] = defaultValueForField(field);
                return;
            }
            item[field.name] = normalizeValueForField(item[field.name], field);
        });

        Object.keys(item).forEach((key) => {
            if (isReservedDatabaseFieldName(key)) return;
            const exists = state.schema.some((field) => field.name === key);
            if (!exists) delete item[key];
        });

        const orderedItem = {};
        DATABASE_INTERNAL_FIELD_NAMES.forEach((key) => {
            if (Object.prototype.hasOwnProperty.call(item, key)) orderedItem[key] = item[key];
        });
        DATABASE_REQUIRED_FIELD_DEFINITIONS.forEach((field) => {
            orderedItem[field.name] = item[field.name];
        });
        state.schema.forEach((field) => {
            orderedItem[field.name] = item[field.name];
        });
        Object.keys(item).forEach((key) => delete item[key]);
        Object.assign(item, orderedItem);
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
            content: serializeDatabaseDocument(state.items, state.schema)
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

function getProjectRootPath() {
    const windowRef = getWindowRef();
    if (!windowRef || !windowRef.projectRoot) return '';
    return normalizePath(windowRef.projectRoot).replace(/\/$/, '');
}

function isPathInsideRoot(path, root) {
    const normalizedPath = normalizePath(path).replace(/\/$/, '');
    const normalizedRoot = normalizePath(root).replace(/\/$/, '');
    if (!normalizedPath || !normalizedRoot) return false;
    const lowerPath = normalizedPath.toLowerCase();
    const lowerRoot = normalizedRoot.toLowerCase();
    return lowerPath === lowerRoot || lowerPath.startsWith(lowerRoot + '/');
}

function getAssetFieldConfig(type) {
    return DATABASE_ASSET_FIELD_CONFIGS[normalizeFieldType(type)] || null;
}

function getFieldAssetRoot(config) {
    const projectRoot = getProjectRootPath();
    if (!projectRoot) return 'C:/';
    const folder = String(config && config.folder ? config.folder : '').replace(/^\/+|\/+$/g, '');
    return folder ? `${projectRoot}/${folder}` : projectRoot;
}

function toProjectRelativePath(path) {
    const windowRef = getWindowRef();
    if (windowRef && typeof windowRef.relativizePath === 'function') {
        return windowRef.relativizePath(path);
    }
    const projectRoot = getProjectRootPath();
    const normalized = normalizePath(path);
    if (projectRoot && isPathInsideRoot(normalized, projectRoot)) {
        return normalized.slice(projectRoot.length).replace(/^\/+/, '');
    }
    return normalized;
}

export function toCategoryRelativePath(path, folderName) {
    const relativePath = String(toProjectRelativePath(path) || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = relativePath.split('/').filter(Boolean);
    const category = String(folderName || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
    if (category && segments[0]?.toLowerCase() === category) segments.shift();
    return segments.join('/');
}

function createSmallButton(label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    Object.assign(button.style, {
        minWidth: '28px',
        minHeight: '34px',
        padding: '0 8px',
        border: '1px solid var(--editor-border)',
        background: 'var(--editor-surface-3)',
        color: 'var(--editor-text)',
        cursor: 'pointer',
        fontSize: '11px'
    });
    return button;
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

function styleDatabaseValueInput(input, options = {}) {
    Object.assign(input.style, {
        width: '100%',
        minWidth: '0',
        minHeight: options.multiline ? '64px' : '32px',
        padding: '6px 8px',
        color: 'var(--editor-text)',
        background: 'var(--editor-surface-1)',
        border: '1px solid var(--editor-border)',
        boxSizing: 'border-box',
        fontFamily: options.code ? 'Consolas, Monaco, monospace' : 'inherit',
        fontSize: '11px'
    });
}

function createDatabaseFallbackEditor(field, value, onCommit) {
    const fieldType = normalizeFieldType(field && field.type);
    const normalizedValue = normalizeValueForField(value, field);
    const commit = (nextValue) => onCommit(normalizeValueForField(nextValue, field));

    if (fieldType === 'Boolean') {
        const wrap = document.createElement('label');
        Object.assign(wrap.style, {
            minHeight: '32px',
            display: 'flex',
            alignItems: 'center',
            padding: '0 8px',
            border: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-1)'
        });
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!normalizedValue;
        input.onchange = () => commit(input.checked);
        wrap.appendChild(input);
        return wrap;
    }

    if (fieldType === 'Color') {
        const wrap = document.createElement('div');
        Object.assign(wrap.style, { display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr)', gap: '6px' });
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.value = normalizedValue;
        styleDatabaseValueInput(colorInput);
        const textInput = document.createElement('input');
        textInput.type = 'text';
        textInput.value = normalizedValue;
        styleDatabaseValueInput(textInput);
        const applyColor = (nextColor) => {
            const normalizedColor = normalizeValueForType(nextColor, 'Color');
            colorInput.value = normalizedColor;
            textInput.value = normalizedColor;
            commit(normalizedColor);
        };
        colorInput.onchange = () => applyColor(colorInput.value);
        textInput.onchange = () => applyColor(textInput.value);
        wrap.appendChild(colorInput);
        wrap.appendChild(textInput);
        return wrap;
    }

    if (fieldType === 'Vector2' || fieldType === 'Vector3') {
        const axes = fieldType === 'Vector2' ? ['x', 'y'] : ['x', 'y', 'z'];
        const vector = normalizeValueForType(normalizedValue, fieldType);
        const wrap = document.createElement('div');
        Object.assign(wrap.style, {
            display: 'grid',
            gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))`,
            gap: '6px'
        });
        axes.forEach((axis) => {
            const input = document.createElement('input');
            input.type = 'number';
            input.step = '0.01';
            input.value = String(vector[axis]);
            input.title = axis.toUpperCase();
            styleDatabaseValueInput(input);
            input.onchange = () => {
                vector[axis] = Number.isFinite(Number(input.value)) ? Number(input.value) : 0;
                commit(vector);
            };
            wrap.appendChild(input);
        });
        return wrap;
    }

    if (fieldType === 'Format') {
        const wrap = document.createElement('div');
        Object.assign(wrap.style, {
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: '7px',
            border: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-1)'
        });
        const formatSchema = normalizeSchema(field && field.formatSchema);
        if (!formatSchema.length) {
            const empty = document.createElement('div');
            empty.textContent = 'Choose a format database first.';
            Object.assign(empty.style, { color: 'var(--editor-text-soft)', fontSize: '10px' });
            wrap.appendChild(empty);
            return wrap;
        }

        const formatValue = normalizeValueForField(normalizedValue, field);
        formatSchema.forEach((nestedField) => {
            const row = document.createElement('div');
            Object.assign(row.style, {
                display: 'grid',
                gridTemplateColumns: '100px minmax(0, 1fr)',
                gap: '6px',
                alignItems: 'start'
            });
            const label = document.createElement('div');
            label.textContent = nestedField.name;
            Object.assign(label.style, {
                minHeight: '32px',
                display: 'flex',
                alignItems: 'center',
                padding: '0 7px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-2)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box',
                fontSize: '10px'
            });
            row.appendChild(label);
            row.appendChild(createDatabaseFallbackEditor(
                nestedField,
                formatValue[nestedField.name],
                (nextNestedValue) => {
                    formatValue[nestedField.name] = nextNestedValue;
                    commit(formatValue);
                }
            ));
            wrap.appendChild(row);
        });
        return wrap;
    }

    if (fieldType === 'Array' || fieldType === 'Object' || fieldType === 'JSON' || fieldType === 'Any' || fieldType === 'Func') {
        const textarea = document.createElement('textarea');
        textarea.value = JSON.stringify(normalizedValue, null, 2);
        textarea.rows = 3;
        styleDatabaseValueInput(textarea, { multiline: true, code: true });
        const applyJson = () => {
            try {
                const parsed = JSON.parse(textarea.value || 'null');
                textarea.style.borderColor = 'var(--editor-border)';
                commit(parsed);
            } catch (_error) {
                textarea.style.borderColor = 'var(--editor-danger)';
            }
        };
        textarea.onchange = applyJson;
        textarea.onblur = () => {
            if (textarea.style.borderColor === 'var(--editor-danger)') {
                textarea.value = JSON.stringify(normalizedValue, null, 2);
                textarea.style.borderColor = 'var(--editor-border)';
            }
        };
        return textarea;
    }

    if (fieldType === 'Text') {
        const textarea = document.createElement('textarea');
        textarea.value = String(normalizedValue ?? '');
        textarea.rows = 3;
        styleDatabaseValueInput(textarea, { multiline: true });
        textarea.onchange = () => commit(textarea.value);
        return textarea;
    }

    const config = getAssetFieldConfig(fieldType);
    const input = document.createElement('input');
    input.type = fieldType === 'Float' || fieldType === 'Int'
        ? 'number'
        : (fieldType === 'Date' ? 'date' : (fieldType === 'Time' ? 'time' : (fieldType === 'DateTime' ? 'datetime-local' : (fieldType === 'URL' ? 'url' : 'text'))));
    if (fieldType === 'Float') input.step = '0.01';
    if (fieldType === 'Int') input.step = '1';
    input.value = String(normalizedValue ?? '');
    input.placeholder = config ? config.placeholder : '';
    styleDatabaseValueInput(input);
    input.onchange = () => commit(input.value);
    if (!config) return input;

    const wrap = document.createElement('div');
    Object.assign(wrap.style, { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 34px 34px', gap: '6px' });
    wrap.appendChild(input);
    const browseBtn = createSmallButton('...');
    browseBtn.title = `Pick fallback ${config.label || fieldType}`;
    browseBtn.onclick = () => {
        const windowRef = getWindowRef();
        if (!windowRef || typeof windowRef.showPicker !== 'function') return;
        const rootPath = getFieldAssetRoot(config);
        windowRef.showPicker(config.title || `Select ${fieldType}`, rootPath, (pickedPath) => {
            if (!pickedPath) return;
            const normalizedPath = normalizePath(pickedPath);
            if (!isPathInsideRoot(normalizedPath, rootPath)) {
                showToast(`Only files inside ${config.folder || 'the project'} can be selected.`, 'warning');
                return;
            }
            const extensions = Array.isArray(config.extensions) ? config.extensions : null;
            if (extensions && !extensions.some((extension) => normalizedPath.toLowerCase().endsWith(extension))) {
                showToast(`Select a valid ${config.label || fieldType} file.`, 'warning');
                return;
            }
            const nextPath = fieldType === 'Prefab'
                ? toCategoryRelativePath(normalizedPath, config.folder)
                : toProjectRelativePath(normalizedPath);
            commit(nextPath);
        }, config.extensions || null, { rootPath });
    };
    wrap.appendChild(browseBtn);
    const clearBtn = createSmallButton('×');
    clearBtn.title = 'Clear fallback';
    clearBtn.onclick = () => commit('');
    wrap.appendChild(clearBtn);
    return wrap;
}

export function resolveProjectFileReadPath(scriptPath) {
    const normalized = normalizePath(scriptPath).replace(/^\/+/, '');
    if (!normalized) return '';
    if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/')) return normalizePath(scriptPath);
    const projectRoot = getProjectRootPath();
    const relativePath = normalized.toLowerCase().startsWith('scripts/')
        ? normalized
        : `scripts/${normalized}`;
    return projectRoot ? `${projectRoot}/${relativePath}` : relativePath;
}

export function resolveProjectAssetReadPath(assetPath) {
    const normalized = normalizePath(assetPath).replace(/^\/+/, '');
    if (!normalized) return '';
    if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/')) return normalizePath(assetPath);
    const projectRoot = getProjectRootPath();
    return projectRoot ? `${projectRoot}/${normalized}` : normalized;
}

async function loadDatabaseSchema(databasePath) {
    const windowRef = getWindowRef();
    const readPath = resolveProjectAssetReadPath(databasePath);
    if (!windowRef || typeof windowRef.fetch !== 'function' || !readPath) return [];

    const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(readPath) + '&t=' + Date.now());
    if (!response.ok) throw new Error(await response.text());
    const database = readDatabaseContent(await response.text());
    return database.legacy ? inferSchema(database.items) : database.schema;
}

async function refreshFormatSchemas(state, expectedFilePath = state && state.openFilePath) {
    if (!state || !Array.isArray(state.schema)) return false;
    let changed = false;

    for (const field of state.schema) {
        if (normalizeFieldType(field && field.type) !== 'Format' || !field.format) continue;
        try {
            const nextSchema = normalizeSchema(await loadDatabaseSchema(field.format));
            if (state.openFilePath !== expectedFilePath) return false;
            if (JSON.stringify(nextSchema) === JSON.stringify(normalizeSchema(field.formatSchema))) continue;
            field.formatSchema = nextSchema;
            changed = true;
        } catch (error) {
            console.warn(`Failed to refresh format database "${field.format}":`, error);
        }
    }

    if (changed && state.openFilePath === expectedFilePath) normalizeItemsToSchema(state);
    return changed;
}

async function loadScriptFunctionNames(scriptPath) {
    const readPath = resolveProjectFileReadPath(scriptPath);
    if (!readPath) return [];
    try {
        const response = await fetch('/fs/read?path=' + encodeURIComponent(readPath) + '&t=' + Date.now());
        if (!response.ok) return [];
        const source = await response.text();
        return extractDatabaseScriptFunctionNames(source, scriptPath);
    } catch (_error) {
        return [];
    }
}

function getAssetPreviewSrc(value) {
    const path = String(value || '').trim();
    if (!path) return '';
    if (/^(https?:|data:|blob:)/i.test(path)) return path;
    const projectRoot = getProjectRootPath();
    const normalizedPath = normalizePath(path);
    let absolutePath = normalizedPath;
    if (projectRoot && !/^[a-z]:\//i.test(normalizedPath) && !normalizedPath.startsWith('//')) {
        absolutePath = `${projectRoot}/${normalizedPath.replace(/^\/+/, '')}`;
    }
    return `/fs/read?path=${encodeURIComponent(normalizePath(absolutePath))}&t=${Date.now()}`;
}

function createMainEditorState(panel) {
    if (!panel.state) panel.state = {};
    return Object.assign(panel.state, {
        openFilePath: panel.state.openFilePath || '',
        items: Array.isArray(panel.state.items) ? panel.state.items : [],
        schema: Array.isArray(panel.state.schema) ? panel.state.schema : [],
        selectedIndex: Number.isInteger(panel.state.selectedIndex) ? panel.state.selectedIndex : 0,
        searchTerm: typeof panel.state.searchTerm === 'string' ? panel.state.searchTerm : '',
        collapsedFormats: isPlainObject(panel.state.collapsedFormats) ? panel.state.collapsedFormats : {},
        dirty: panel.state.dirty === true,
        loadError: typeof panel.state.loadError === 'string' ? panel.state.loadError : ''
    });
}

function validateFieldRename(state, fieldIndex, nextName) {
    const trimmed = String(nextName || '').trim();
    if (!trimmed) return { valid: false, message: 'Field name cannot be empty.' };
    if (isReservedDatabaseFieldName(trimmed)) return { valid: false, message: `Field "${trimmed}" is required and cannot be edited here.` };
    const duplicateIndex = state.schema.findIndex((field, index) => index !== fieldIndex && field.name === trimmed);
    if (duplicateIndex !== -1) return { valid: false, message: `Field "${trimmed}" already exists.` };
    return { valid: true, name: trimmed };
}

export {
    defaultValueForField as createDefaultDatabaseFieldValue,
    normalizeSchema as normalizeDatabaseSchema,
    normalizeValueForField as normalizeDatabaseFieldValue
};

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

    const moveItem = (fromIndex, delta) => {
        if (fromIndex < 0 || fromIndex >= state.items.length) return;
        const toIndex = fromIndex + delta;
        if (toIndex < 0 || toIndex >= state.items.length) return;
        const [item] = state.items.splice(fromIndex, 1);
        state.items.splice(toIndex, 0, item);
        state.selectedIndex = toIndex;
        markDirty();
        renderAll();
    };

    const deleteItem = async (itemIndex) => {
        if (itemIndex < 0 || itemIndex >= state.items.length) return;
        const item = state.items[itemIndex];
        const itemName = getItemDisplayName(item, state.schema);
        const modal = getEditorModal();
        const shouldDelete = modal && typeof modal.confirm === 'function'
            ? await modal.confirm('Delete Item', `Delete item "${itemName}"?`, true)
            : true;
        if (!shouldDelete) return;

        state.items.splice(itemIndex, 1);
        if (state.selectedIndex >= state.items.length) state.selectedIndex = state.items.length - 1;
        if (state.selectedIndex < 0) state.selectedIndex = 0;
        markDirty();
        renderAll();
    };

    const showItemContextMenu = (event, itemIndex) => {
        if (!windowRef || typeof windowRef.showContextMenu !== 'function') return;
        state.selectedIndex = itemIndex;
        renderAll();
        windowRef.showContextMenu(event, [
            {
                label: 'Delete',
                action: () => {
                    deleteItem(itemIndex);
                }
            },
            { separator: true },
            {
                label: 'Move Up',
                disabled: itemIndex <= 0,
                action: () => {
                    moveItem(itemIndex, -1);
                }
            },
            {
                label: 'Move Down',
                disabled: itemIndex >= state.items.length - 1,
                action: () => {
                    moveItem(itemIndex, 1);
                }
            }
        ]);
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
            row.oncontextmenu = (event) => {
                showItemContextMenu(event, actualIndex);
            };
            listContainer.appendChild(row);
        });
    };

    const renderFieldEditor = (field, item, fieldPath = field.name) => {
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
        const fieldType = normalizeFieldType(field.type);
        const commitFieldValue = (nextValue, { refresh = true } = {}) => {
            item[field.name] = normalizeValueForField(nextValue, field);
            markDirty();
            if (refresh) renderItemList();
        };
        let control = null;

        if (fieldType === 'Boolean') {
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
                commitFieldValue(input.checked);
            };
            checkboxWrap.appendChild(input);
            control = checkboxWrap;
        } else if (fieldType === 'Text') {
            const textarea = document.createElement('textarea');
            textarea.value = String(value ?? '');
            Object.assign(textarea.style, {
                width: '100%',
                minHeight: '80px',
                resize: 'vertical',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box',
                fontFamily: 'inherit'
            });
            textarea.addEventListener('input', () => commitFieldValue(textarea.value));
            control = textarea;
        } else if (fieldType === 'Color') {
            const colorWrap = document.createElement('div');
            Object.assign(colorWrap.style, {
                display: 'flex',
                gap: '6px',
                alignItems: 'center'
            });

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.value = normalizeValueForType(value, 'Color');
            Object.assign(colorInput.style, {
                width: '44px',
                minHeight: '34px',
                padding: '2px',
                border: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-1)'
            });

            const textInput = document.createElement('input');
            textInput.type = 'text';
            textInput.value = colorInput.value;
            Object.assign(textInput.style, {
                flex: '1',
                minHeight: '34px',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box'
            });

            const setColor = (nextColor) => {
                const normalized = normalizeValueForType(nextColor, 'Color');
                colorInput.value = normalized;
                textInput.value = normalized;
                commitFieldValue(normalized);
            };
            colorInput.addEventListener('input', () => setColor(colorInput.value));
            textInput.addEventListener('change', () => setColor(textInput.value));
            colorWrap.appendChild(colorInput);
            colorWrap.appendChild(textInput);
            control = colorWrap;
        } else if (fieldType === 'Vector2' || fieldType === 'Vector3') {
            const vector = normalizeValueForType(value, fieldType);
            const axes = fieldType === 'Vector2' ? ['x', 'y'] : ['x', 'y', 'z'];
            const vectorWrap = document.createElement('div');
            Object.assign(vectorWrap.style, {
                display: 'grid',
                gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))`,
                gap: '6px'
            });
            axes.forEach((axis) => {
                const axisWrap = document.createElement('label');
                Object.assign(axisWrap.style, {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    fontSize: '10px',
                    color: 'var(--editor-text-soft)'
                });
                axisWrap.textContent = axis.toUpperCase();

                const input = document.createElement('input');
                input.type = 'number';
                input.step = '0.01';
                input.value = String(vector[axis] ?? 0);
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
                input.addEventListener('input', () => {
                    const nextVector = normalizeValueForType(item[field.name], fieldType);
                    nextVector[axis] = Number.isFinite(Number(input.value)) ? Number(input.value) : 0;
                    commitFieldValue(nextVector);
                });
                axisWrap.appendChild(input);
                vectorWrap.appendChild(axisWrap);
            });
            control = vectorWrap;
        } else if (fieldType === 'Func') {
            const funcValue = normalizeValueForType(value, 'Func');
            const funcWrap = document.createElement('div');
            Object.assign(funcWrap.style, {
                display: 'grid',
                gridTemplateColumns: 'minmax(160px, 1fr) 34px minmax(150px, 0.8fr) 34px',
                gap: '6px',
                alignItems: 'center'
            });

            const scriptInput = document.createElement('input');
            scriptInput.type = 'text';
            scriptInput.value = funcValue.script;
            scriptInput.placeholder = 'item_actions.py';
            scriptInput.readOnly = true;
            Object.assign(scriptInput.style, {
                width: '100%',
                minHeight: '34px',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box'
            });
            funcWrap.appendChild(scriptInput);

            const browseBtn = createSmallButton('...');
            browseBtn.title = 'Select script';
            browseBtn.onclick = () => {
                const windowRef = getWindowRef();
                if (!windowRef || typeof windowRef.showPicker !== 'function') {
                    showToast('File picker is not available.', 'warning');
                    return;
                }

                const projectRoot = getProjectRootPath();
                const scriptsRoot = projectRoot ? `${projectRoot}/scripts` : 'C:/';
                windowRef.showPicker('Select Function Script (.js or .py)', scriptsRoot, (pickedPath) => {
                    if (!pickedPath) return;
                    const normalizedPickedPath = normalizePath(pickedPath);
                    if (projectRoot && !isPathInsideRoot(normalizedPickedPath, scriptsRoot)) {
                        showToast('Select a script inside the project scripts folder.', 'warning');
                        return;
                    }
                    if (!isSupportedDatabaseFunctionScriptPath(normalizedPickedPath)) {
                        showToast('Select a JavaScript or Python file.', 'warning');
                        return;
                    }
                    commitFieldValue({
                        script: toCategoryRelativePath(normalizedPickedPath, 'scripts'),
                        functionName: ''
                    });
                    renderAll();
                }, [...DATABASE_FUNCTION_SCRIPT_EXTENSIONS], { rootPath: scriptsRoot });
            };
            funcWrap.appendChild(browseBtn);

            const functionSelect = document.createElement('select');
            Object.assign(functionSelect.style, {
                width: '100%',
                minHeight: '34px',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box',
                colorScheme: 'dark'
            });

            const setFunctionOptions = (functionNames = []) => {
                const currentValue = String(funcValue.functionName || '').trim();
                functionSelect.innerHTML = '';
                functionSelect.appendChild(createSelectOption(
                    '',
                    funcValue.script ? 'Select function...' : 'Select script first',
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
                commitFieldValue({
                    script: funcValue.script,
                    functionName: functionSelect.value
                });
            };
            funcWrap.appendChild(functionSelect);

            if (funcValue.script) {
                loadScriptFunctionNames(funcValue.script).then((functionNames) => {
                    if (!functionSelect.isConnected) return;
                    setFunctionOptions(functionNames);
                });
            }

            const clearBtn = createSmallButton('×');
            clearBtn.title = 'Clear function';
            clearBtn.onclick = () => {
                commitFieldValue({ script: '', functionName: '' });
                renderAll();
            };
            funcWrap.appendChild(clearBtn);

            control = funcWrap;
        } else if (fieldType === 'Format') {
            const formatWrap = document.createElement('div');
            Object.assign(formatWrap.style, {
                display: 'flex',
                flexDirection: 'column',
                border: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-2)'
            });

            const formatPath = String(field.format || '').trim();
            const formatSchema = normalizeSchema(field.formatSchema);
            const collapseKey = String(fieldPath || field.name);
            const isCollapsed = state.collapsedFormats[collapseKey] === true;
            const toggleButton = document.createElement('button');
            toggleButton.type = 'button';
            toggleButton.setAttribute('aria-expanded', String(!isCollapsed));
            toggleButton.title = isCollapsed ? 'Expand format fields' : 'Collapse format fields';
            Object.assign(toggleButton.style, {
                width: '100%',
                minHeight: '34px',
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '7px 9px',
                border: '0',
                borderBottom: isCollapsed ? '0' : '1px solid var(--editor-border)',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-3)',
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '11px'
            });
            const arrow = document.createElement('span');
            arrow.textContent = isCollapsed ? '▶' : '▼';
            arrow.style.fontSize = '9px';
            toggleButton.appendChild(arrow);
            const headerText = document.createElement('span');
            headerText.textContent = formatPath ? `Format: ${formatPath}` : 'Format: not selected';
            Object.assign(headerText.style, {
                minWidth: '0',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
            });
            toggleButton.appendChild(headerText);
            toggleButton.onclick = () => {
                state.collapsedFormats[collapseKey] = !isCollapsed;
                renderDetailPane();
            };
            formatWrap.appendChild(toggleButton);

            if (!isCollapsed && !formatPath) {
                const empty = document.createElement('div');
                empty.textContent = 'Choose a .db format in Edit Fields.';
                Object.assign(empty.style, {
                    padding: '8px',
                    color: 'var(--editor-text-soft)',
                    fontSize: '11px'
                });
                formatWrap.appendChild(empty);
            } else if (!isCollapsed && !formatSchema.length) {
                const empty = document.createElement('div');
                empty.textContent = `${formatPath} has no custom fields.`;
                Object.assign(empty.style, {
                    padding: '8px',
                    color: 'var(--editor-text-soft)',
                    fontSize: '11px'
                });
                formatWrap.appendChild(empty);
            } else if (!isCollapsed) {
                const nestedFields = document.createElement('div');
                Object.assign(nestedFields.style, {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    padding: '8px'
                });

                const formattedValue = normalizeValueForField(value, field);
                item[field.name] = formattedValue;
                formatSchema.forEach((nestedField) => {
                    nestedFields.appendChild(renderFieldEditor(
                        nestedField,
                        formattedValue,
                        `${collapseKey}.${nestedField.name}`
                    ));
                });
                formatWrap.appendChild(nestedFields);
            }
            control = formatWrap;
        } else if (fieldType === 'Array' || fieldType === 'Object' || fieldType === 'JSON' || fieldType === 'Any') {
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
                    const parsed = JSON.parse(textarea.value || (fieldType === 'Array' ? '[]' : (fieldType === 'Object' ? '{}' : 'null')));
                    if (fieldType === 'Array' && !Array.isArray(parsed)) {
                        throw new Error('Value must be a JSON array.');
                    }
                    if (fieldType === 'Object' && !isPlainObject(parsed)) {
                        throw new Error('Value must be a JSON object.');
                    }
                    textarea.style.borderColor = 'var(--editor-border)';
                    commitFieldValue(parsed);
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
        } else if (getAssetFieldConfig(fieldType)) {
            const config = getAssetFieldConfig(fieldType);
            const assetWrap = document.createElement('div');
            Object.assign(assetWrap.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
            });

            const inputRow = document.createElement('div');
            Object.assign(inputRow.style, {
                display: 'flex',
                gap: '6px'
            });

            const input = document.createElement('input');
            input.type = 'text';
            input.value = String(value ?? '');
            input.placeholder = config.placeholder || '';
            Object.assign(input.style, {
                flex: '1',
                minWidth: '0',
                minHeight: '34px',
                padding: '8px 10px',
                fontSize: '11px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-1)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box'
            });
            input.addEventListener('input', () => {
                commitFieldValue(input.value);
            });

            const browseBtn = createSmallButton('...');
            browseBtn.title = `Pick ${config.label || fieldType} from project`;
            browseBtn.onclick = () => {
                const windowRef = getWindowRef();
                if (!windowRef || typeof windowRef.showPicker !== 'function') return;

                const rootPath = getFieldAssetRoot(config);
                windowRef.showPicker(config.title || `Select ${fieldType}`, rootPath, (pickedPath) => {
                    if (!pickedPath) return;
                    const normalizedPickedPath = normalizePath(pickedPath);
                    if (!isPathInsideRoot(normalizedPickedPath, rootPath)) {
                        showToast(`Only files inside ${config.folder || 'the project'} can be selected.`, 'warning');
                        return;
                    }
                    const extensions = Array.isArray(config.extensions) ? config.extensions : null;
                    if (extensions && extensions.length) {
                        const lower = normalizedPickedPath.toLowerCase();
                        const allowed = extensions.some((extension) => lower.endsWith(String(extension).toLowerCase()));
                        if (!allowed) {
                            showToast(`Select a valid ${config.label || fieldType} file.`, 'warning');
                            return;
                        }
                    }
                    const finalPath = fieldType === 'Prefab'
                        ? toCategoryRelativePath(normalizedPickedPath, config.folder)
                        : toProjectRelativePath(normalizedPickedPath);
                    commitFieldValue(finalPath);
                    renderAll();
                }, config.extensions || null, { rootPath });
            };

            const clearBtn = createSmallButton('×');
            clearBtn.title = 'Clear value';
            clearBtn.onclick = () => {
                commitFieldValue('');
                renderAll();
            };

            inputRow.appendChild(input);
            inputRow.appendChild(browseBtn);
            inputRow.appendChild(clearBtn);
            assetWrap.appendChild(inputRow);

            const previewSrc = getAssetPreviewSrc(value);
            if (previewSrc && config.preview === 'image') {
                const preview = document.createElement('img');
                preview.src = previewSrc;
                preview.alt = String(value || '');
                Object.assign(preview.style, {
                    width: '48px',
                    height: '48px',
                    objectFit: 'contain',
                    border: '1px solid var(--editor-border)',
                    background: 'var(--editor-surface-2)'
                });
                preview.onerror = () => {
                    preview.style.display = 'none';
                };
                assetWrap.appendChild(preview);
            } else if (previewSrc && config.preview === 'audio') {
                const audio = document.createElement('audio');
                audio.controls = true;
                audio.src = previewSrc;
                Object.assign(audio.style, {
                    width: '100%',
                    height: '32px'
                });
                assetWrap.appendChild(audio);
            } else if (previewSrc && config.preview === 'video') {
                const video = document.createElement('video');
                video.controls = true;
                video.src = previewSrc;
                Object.assign(video.style, {
                    width: '160px',
                    maxWidth: '100%',
                    maxHeight: '90px',
                    border: '1px solid var(--editor-border)',
                    background: '#000'
                });
                assetWrap.appendChild(video);
            }

            control = assetWrap;
        } else {
            const input = document.createElement('input');
            input.type = fieldType === 'Float' || fieldType === 'Int'
                ? 'number'
                : (fieldType === 'Date' ? 'date' : (fieldType === 'Time' ? 'time' : (fieldType === 'DateTime' ? 'datetime-local' : (fieldType === 'URL' ? 'url' : 'text'))));
            if (fieldType === 'Float') input.step = '0.01';
            if (fieldType === 'Int') input.step = '1';
            input.value = (fieldType === 'Float' || fieldType === 'Int') ? String(value ?? 0) : String(value ?? '');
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
                if (fieldType !== 'Float' && fieldType !== 'Int') {
                    commitFieldValue(input.value);
                    return;
                }

                if (input.value === '' && !finalize) return;
                const nextValue = normalizeValueForType(input.value, fieldType);
                commitFieldValue(nextValue);
                if (finalize) input.value = String(nextValue);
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

        DATABASE_REQUIRED_FIELD_DEFINITIONS.forEach((field) => {
            detailContainer.appendChild(renderFieldEditor(field, item));
        });

        if (!state.schema.length) {
            const noFields = document.createElement('div');
            noFields.textContent = 'No custom fields yet. Use "Edit Fields" to add one.';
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
        const nextItem = {
            id: nextId,
            name: `Item ${nextId}`
        };
        state.schema.forEach((field) => {
            nextItem[field.name] = cloneValue(defaultValueForField(field));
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
            const database = readDatabaseContent(content);
            state.items = database.items;
            ensureSequentialIds(state.items);
            state.schema = database.legacy ? inferSchema(state.items) : database.schema;
            normalizeItemsToSchema(state);
            state.selectedIndex = state.items.length ? Math.max(0, Math.min(state.selectedIndex, state.items.length - 1)) : 0;
            state.searchTerm = '';
            state.dirty = false;
            state.loadError = '';
            renderAll();
            refreshFormatSchemas(state, normalizedPath).then((changed) => {
                if (!changed || runtime.activeEditorPanel !== panel || state.openFilePath !== normalizedPath) return;
                state.dirty = true;
                renderAll();
                showToast('Format fields were updated from their databases.', 'info');
            });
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

    const moveFieldAt = (fieldIndex, delta) => {
        const state = getActiveState();
        if (!state || !state.schema[fieldIndex]) return;
        const toIndex = fieldIndex + delta;
        if (toIndex < 0 || toIndex >= state.schema.length) return;
        const [field] = state.schema.splice(fieldIndex, 1);
        state.schema.splice(toIndex, 0, field);
        refreshViews();
    };

    const updateFieldFallback = (state, field, nextFallback) => {
        const previousFallback = cloneValue(defaultValueForField(field));
        field.fallback = cloneValue(normalizeValueForField(nextFallback, field));
        const normalizedFallback = cloneValue(defaultValueForField(field));
        state.items.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            if (!Object.prototype.hasOwnProperty.call(item, field.name)
                || valuesEqual(item[field.name], previousFallback)) {
                item[field.name] = cloneValue(normalizedFallback);
            }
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
            DATABASE_EDITOR_FIELD_TYPES.forEach((type) => {
                const option = document.createElement('option');
                option.value = type;
                option.textContent = type;
                if (field.type === type) option.selected = true;
                typeSelect.appendChild(option);
            });
            typeSelect.addEventListener('change', () => {
                const previousType = normalizeFieldType(field.type);
                field.type = normalizeFieldType(typeSelect.value);
                delete field.fallback;
                if (field.type === 'Format') {
                    field.format = '';
                    field.formatSchema = [];
                } else {
                    delete field.format;
                    delete field.formatSchema;
                }
                field.fallback = cloneValue(implicitDefaultValueForField(field));
                state.items.forEach((item) => {
                    if (!item || typeof item !== 'object') return;
                    item[field.name] = previousType === 'Format' || field.type === 'Format'
                        ? cloneValue(defaultValueForField(field))
                        : normalizeValueForField(item[field.name], field);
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
                    item[nextName] = currentValue !== undefined ? currentValue : cloneValue(defaultValueForField(field));
                });

                field.name = nextName;
                refreshViews();
            });

            row.appendChild(typeSelect);
            row.appendChild(nameInput);

            if (normalizeFieldType(field.type) === 'Format') {
                const formatPicker = document.createElement('div');
                Object.assign(formatPicker.style, {
                    gridColumn: '1 / -1',
                    display: 'grid',
                    gridTemplateColumns: '130px minmax(0, 1fr) 34px 34px',
                    gap: '8px',
                    alignItems: 'center'
                });

                const formatLabel = document.createElement('div');
                formatLabel.textContent = 'Format';
                Object.assign(formatLabel.style, {
                    minHeight: '32px',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 8px',
                    color: 'var(--editor-text)',
                    background: 'var(--editor-surface-3)',
                    border: '1px solid var(--editor-border)',
                    boxSizing: 'border-box',
                    fontSize: '11px'
                });
                formatPicker.appendChild(formatLabel);

                const formatInput = document.createElement('input');
                formatInput.type = 'text';
                formatInput.readOnly = true;
                formatInput.value = String(field.format || '');
                formatInput.placeholder = 'Choose a .db file...';
                Object.assign(formatInput.style, {
                    width: '100%',
                    minWidth: '0',
                    minHeight: '32px',
                    padding: '6px 8px',
                    color: 'var(--editor-text)',
                    background: 'var(--editor-surface-1)',
                    border: '1px solid var(--editor-border)',
                    boxSizing: 'border-box',
                    fontSize: '11px'
                });
                formatPicker.appendChild(formatInput);

                const browseFormatBtn = createSmallButton('...');
                browseFormatBtn.title = 'Choose the database that defines this format';
                browseFormatBtn.onclick = () => {
                    if (!windowRef || typeof windowRef.showPicker !== 'function') return;
                    const config = DATABASE_ASSET_FIELD_CONFIGS.Database;
                    const rootPath = getFieldAssetRoot(config);
                    windowRef.showPicker('Select Format Database', rootPath, async (pickedPath) => {
                        if (!pickedPath) return;
                        const normalizedPickedPath = normalizePath(pickedPath);
                        if (!isPathInsideRoot(normalizedPickedPath, rootPath) || !normalizedPickedPath.toLowerCase().endsWith('.db')) {
                            showToast('Select a .db file inside the project others folder.', 'warning');
                            return;
                        }
                        if (normalizePath(state.openFilePath).toLowerCase() === normalizedPickedPath.toLowerCase()) {
                            showToast('A database cannot use itself as a format.', 'warning');
                            return;
                        }

                        const nextFormatPath = toProjectRelativePath(normalizedPickedPath);
                        browseFormatBtn.disabled = true;
                        formatInput.value = 'Loading format...';
                        try {
                            const nextFormatSchema = normalizeSchema(await loadDatabaseSchema(nextFormatPath));
                            field.format = nextFormatPath;
                            field.formatSchema = nextFormatSchema;
                            field.fallback = normalizeValueForField(field.fallback, field);
                            state.items.forEach((item) => {
                                if (!item || typeof item !== 'object') return;
                                item[field.name] = normalizeValueForField(item[field.name], field);
                            });
                            refreshViews();
                            if (!nextFormatSchema.length) {
                                showToast('The selected database has no custom fields yet.', 'warning');
                            }
                        } catch (error) {
                            formatInput.value = String(field.format || '');
                            browseFormatBtn.disabled = false;
                            showToast(`Failed to read format database: ${error.message}`, 'error');
                        }
                    }, ['.db'], { rootPath });
                };
                formatPicker.appendChild(browseFormatBtn);

                const clearFormatBtn = createSmallButton('×');
                clearFormatBtn.title = 'Clear format';
                clearFormatBtn.onclick = () => {
                    field.format = '';
                    field.formatSchema = [];
                    field.fallback = {};
                    state.items.forEach((item) => {
                        if (!item || typeof item !== 'object') return;
                        item[field.name] = {};
                    });
                    refreshViews();
                };
                formatPicker.appendChild(clearFormatBtn);
                row.appendChild(formatPicker);
            }

            const fallbackRow = document.createElement('div');
            Object.assign(fallbackRow.style, {
                gridColumn: '1 / -1',
                display: 'grid',
                gridTemplateColumns: '130px minmax(0, 1fr)',
                gap: '8px',
                alignItems: 'start'
            });
            const fallbackLabel = document.createElement('div');
            fallbackLabel.textContent = 'Fallback';
            Object.assign(fallbackLabel.style, {
                minHeight: '32px',
                display: 'flex',
                alignItems: 'center',
                padding: '0 8px',
                color: 'var(--editor-text)',
                background: 'var(--editor-surface-3)',
                border: '1px solid var(--editor-border)',
                boxSizing: 'border-box',
                fontSize: '11px'
            });
            fallbackRow.appendChild(fallbackLabel);
            fallbackRow.appendChild(createDatabaseFallbackEditor(
                field,
                defaultValueForField(field),
                (nextFallback) => updateFieldFallback(state, field, nextFallback)
            ));
            row.appendChild(fallbackRow);

            row.oncontextmenu = (event) => {
                if (!windowRef || typeof windowRef.showContextMenu !== 'function') return;
                windowRef.showContextMenu(event, [
                    {
                        label: 'Delete',
                        action: () => {
                            removeFieldAt(fieldIndex);
                        }
                    },
                    { separator: true },
                    {
                        label: 'Move Up',
                        disabled: fieldIndex <= 0,
                        action: () => {
                            moveFieldAt(fieldIndex, -1);
                        }
                    },
                    {
                        label: 'Move Down',
                        disabled: fieldIndex >= state.schema.length - 1,
                        action: () => {
                            moveFieldAt(fieldIndex, 1);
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
            type: 'String',
            fallback: ''
        };
        state.schema.push(nextField);
        state.items.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            item[nextField.name] = defaultValueForField(nextField);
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
