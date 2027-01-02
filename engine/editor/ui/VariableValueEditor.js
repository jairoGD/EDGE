const GLOBAL_VAR_ASSET_CONFIGS = Object.freeze({
    Texture: Object.freeze({ folder: 'textures', extensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.ico', '.ktx2'], placeholder: 'textures/image.png' }),
    Sound: Object.freeze({ folder: 'sounds', extensions: ['.wav', '.mp3', '.ogg', '.m4a', '.flac', '.aac', '.opus'], placeholder: 'sounds/audio.mp3' }),
    Prefab: Object.freeze({ folder: 'prefabs', extensions: ['.prefab'], placeholder: 'prefabs/item.prefab' }),
    Model: Object.freeze({ folder: 'models', extensions: ['.model', '.glb', '.gltf', '.fbx', '.obj'], placeholder: 'models/item.model' }),
    Material: Object.freeze({ folder: 'materials', extensions: ['.mat'], placeholder: 'materials/item.mat' }),
    Scene: Object.freeze({ folder: 'scenes', extensions: ['.scene'], placeholder: 'scenes/main.scene' }),
    Logic: Object.freeze({ folder: 'logics', extensions: ['.logic'], placeholder: 'logics/action.logic' }),
    Action: Object.freeze({ folder: 'actions', extensions: ['.action'], placeholder: 'actions/animation.action' }),
    Script: Object.freeze({ folder: 'scripts', extensions: ['.js', '.mjs', '.cjs', '.ts', '.py'], placeholder: 'scripts/main.js' }),
    Database: Object.freeze({ folder: 'others', extensions: ['.db'], placeholder: 'others/data.db' }),
    Font: Object.freeze({ folder: 'others', extensions: ['.ttf', '.otf', '.woff', '.woff2'], placeholder: 'others/font.ttf' }),
    Video: Object.freeze({ folder: 'textures', extensions: ['.mp4', '.webm', '.mov', '.m4v'], placeholder: 'textures/video.mp4' }),
    File: Object.freeze({ folder: '', extensions: null, placeholder: 'project/file.ext' })
});

export function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeVariableColor(value) {
    const text = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) {
        return ('#' + text.slice(1).split('').map((part) => part + part).join('')).toLowerCase();
    }
    return '#ffffff';
}

function isGlobalVarJsonType(type) {
    return ['Array', 'Dictionary', 'JSON', 'Any'].includes(type);
}

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function getDefaultVariableValue(type) {
    if (type === 'Boolean') return false;
    if (type === 'Array') return [];
    if (type === 'Dictionary') return {};
    if (type === 'Object') return null;
    if (type === 'JSON' || type === 'Any') return null;
    if (type === 'Func') return { script: '', functionName: '' };
    if (type === 'Color') return '#ffffff';
    if (type === 'Vector2') return { x: 0, y: 0 };
    if (type === 'Vector3') return { x: 0, y: 0, z: 0 };
    if (type === 'Float' || type === 'Int') return 0;
    return '';
}

export function renderVariableValue(variable) {
    const type = String(variable.type || 'String');
    if (type === 'Boolean') {
        return `<input type="checkbox" class="gc-global-var-value" ${variable.value ? 'checked' : ''}>`;
    }
    if (type === 'Color') {
        const color = normalizeVariableColor(variable.value);
        return `
            <input type="color" class="gc-global-var-color-picker" value="${color}" title="Pick color">
            <input type="text" class="gc-input gc-global-var-value gc-global-var-color-text gc-flex-fill" value="${color}" placeholder="#ffffff">`;
    }
    if (type === 'Text' || isGlobalVarJsonType(type)) {
        const value = variable.value ?? getDefaultVariableValue(type);
        const text = type === 'Text' ? String(value) : JSON.stringify(value, null, 2);
        const previewClass = type === 'Text' ? '' : 'gc-global-var-json';
        return `<textarea readonly class="gc-input gc-global-var-preview ${previewClass} gc-flex-fill" aria-label="Value preview">
${escapeHtml(text)}</textarea>
            <button type="button" class="gc-btn-small gc-global-var-edit" title="Edit in Script Editor" aria-label="Edit in Script Editor">
                <span aria-hidden="true"></span>
            </button>`;
    }
    if (type === 'Object') {
        const display = variable.value && typeof variable.value === 'object'
            ? (variable.value.name || '[Object]')
            : '';
        const uuid = variable.value && typeof variable.value === 'object' ? String(variable.value.uuid || '') : '';
        const name = variable.value && typeof variable.value === 'object' ? String(variable.value.name || '') : '';
        return `
            <input type="text" class="gc-input gc-global-var-object-display gc-flex-fill" value="${escapeHtml(display)}" placeholder="Drag object here..." readonly>
            <button type="button" class="gc-btn-small gc-global-var-object-pick" title="Select object">Pick</button>
            <input type="hidden" class="gc-global-var-object-uuid" value="${escapeHtml(uuid)}">
            <input type="hidden" class="gc-global-var-object-name" value="${escapeHtml(name)}">`;
    }
    const assetConfig = GLOBAL_VAR_ASSET_CONFIGS[type];
    if (assetConfig) {
        return `
            <input type="text" class="gc-input gc-global-var-value gc-global-var-asset-path gc-flex-fill" data-asset-type="${escapeHtml(type)}" value="${escapeHtml(String(variable.value || ''))}" placeholder="${escapeHtml(assetConfig.placeholder)}">
            <button type="button" class="gc-btn-small gc-global-var-asset-browse" data-asset-type="${escapeHtml(type)}" title="Browse ${escapeHtml(type)}">...</button>`;
    }
    if (type === 'Vector2') {
        const value = variable.value && typeof variable.value === 'object' ? variable.value : { x: 0, y: 0 };
        return `
            <input type="number" class="gc-input gc-global-var-value gc-global-var-vec gc-global-var-vec-half" data-axis="x" value="${Number(value.x) || 0}" step="0.01" placeholder="X">
            <input type="number" class="gc-input gc-global-var-value gc-global-var-vec gc-global-var-vec-half" data-axis="y" value="${Number(value.y) || 0}" step="0.01" placeholder="Y">`;
    }
    if (type === 'Vector3') {
        const value = variable.value && typeof variable.value === 'object' ? variable.value : { x: 0, y: 0, z: 0 };
        return `
            <input type="number" class="gc-input gc-global-var-value gc-global-var-vec gc-global-var-vec-third" data-axis="x" value="${Number(value.x) || 0}" step="0.01" placeholder="X">
            <input type="number" class="gc-input gc-global-var-value gc-global-var-vec gc-global-var-vec-third" data-axis="y" value="${Number(value.y) || 0}" step="0.01" placeholder="Y">
            <input type="number" class="gc-input gc-global-var-value gc-global-var-vec gc-global-var-vec-third" data-axis="z" value="${Number(value.z) || 0}" step="0.01" placeholder="Z">`;
    }
    if (type === 'Func') {
        const value = isPlainObject(variable.value) ? variable.value : {};
        return `
            <input type="text" class="gc-input gc-global-var-func-script gc-flex-fill" value="${escapeHtml(value.script || '')}" placeholder="scripts/main.js">
            <button type="button" class="gc-btn-small gc-global-var-func-browse" title="Browse Script">...</button>
            <input type="text" class="gc-input gc-global-var-func-name gc-flex-fill" value="${escapeHtml(value.functionName || '')}" placeholder="functionName">`;
    }
    const inputType = type === 'Float' || type === 'Int'
        ? 'number'
        : (type === 'URL'
            ? 'url'
            : (type === 'Date' ? 'date' : (type === 'Time' ? 'time' : (type === 'DateTime' ? 'datetime-local' : 'text'))));
    const step = type === 'Float' ? '0.01' : (type === 'Int' ? '1' : null);
    const stepAttr = step ? ` step="${step}"` : '';
    return `<input type="${inputType}" class="gc-input gc-global-var-value gc-flex-fill" value="${escapeHtml(variable.value)}"${stepAttr}>`;
}

export function readVariableValue(row, type) {
    let value = '';
    if (type === 'Boolean') {
        value = !!row.querySelector('.gc-global-var-value')?.checked;
    } else if (type === 'Color') {
        value = normalizeVariableColor(row.querySelector('.gc-global-var-color-text')?.value);
    } else if (type === 'Object') {
        const uuid = row.querySelector('.gc-global-var-object-uuid')?.value || '';
        const objectName = row.querySelector('.gc-global-var-object-name')?.value || '';
        value = uuid || objectName ? { uuid, name: objectName } : null;
    } else if (GLOBAL_VAR_ASSET_CONFIGS[type]) {
        value = String(row.querySelector('.gc-global-var-asset-path')?.value || '').trim();
    } else if (type === 'Vector2') {
        value = {
            x: Number(row.querySelector('.gc-global-var-vec[data-axis="x"]')?.value) || 0,
            y: Number(row.querySelector('.gc-global-var-vec[data-axis="y"]')?.value) || 0
        };
    } else if (type === 'Vector3') {
        value = {
            x: Number(row.querySelector('.gc-global-var-vec[data-axis="x"]')?.value) || 0,
            y: Number(row.querySelector('.gc-global-var-vec[data-axis="y"]')?.value) || 0,
            z: Number(row.querySelector('.gc-global-var-vec[data-axis="z"]')?.value) || 0
        };
    } else if (type === 'Text' || isGlobalVarJsonType(type)) {
        const text = row.querySelector('.gc-global-var-preview').value;
        value = type === 'Text' ? text : JSON.parse(text);
    } else if (type === 'Func') {
        value = {
            script: String(row.querySelector('.gc-global-var-func-script')?.value || '').trim(),
            functionName: String(row.querySelector('.gc-global-var-func-name')?.value || '').trim()
        };
    } else if (type === 'Float' || type === 'Int') {
        const number = Number(row.querySelector('.gc-global-var-value')?.value);
        value = Number.isFinite(number) ? (type === 'Int' ? Math.trunc(number) : number) : 0;
    } else {
        value = row.querySelector('.gc-global-var-value')?.value || '';
    }
    return value;
}

export function syncVariableColor(row, input, commit) {
    if (input.classList.contains('gc-global-var-color-picker')) {
        row.querySelector('.gc-global-var-color-text').value = input.value;
    } else if (commit && input.classList.contains('gc-global-var-color-text')) {
        input.value = normalizeVariableColor(input.value);
        row.querySelector('.gc-global-var-color-picker').value = input.value;
    }
}

export function createVariableValueActions({ windowRef, getProjectRoot, normalizePath, relativizePath, showPicker, ensureAssetPickerHelper }) {
    return function handleVariableValueClick(target, row, {
        name, type, key = row, isCurrent = () => row.isConnected, commit,
        apply = (value, updatePreview) => { commit(value); updatePreview(); },
        successMessage
    }) {
        const projectRoot = getProjectRoot();
        const current = () => getProjectRoot() === projectRoot && isCurrent();

        if (target.closest('.gc-global-var-edit')) {
            const preview = row.querySelector('.gc-global-var-preview');
            const scriptPanel = windowRef.layoutMgr?.openPanel('scripteditor');
            scriptPanel?.content.firstElementChild?.openValue({
                key,
                label: name || type,
                language: type === 'Text' ? 'plaintext' : 'json',
                content: preview.value,
                successMessage,
                async apply(text) {
                    if (!current()) throw new Error('This variable was changed or removed. Reopen it to edit the current value.');
                    const value = type === 'Text' ? text : JSON.parse(text);
                    if (type === 'Array' && !Array.isArray(value)) throw new Error('Enter a JSON array.');
                    if (type === 'Dictionary' && !isPlainObject(value)) throw new Error('Enter a JSON object.');
                    const formatted = type === 'Text' ? value : JSON.stringify(value, null, 2);
                    await apply(type === 'Text' ? value : JSON.parse(formatted), () => { preview.value = formatted; });
                }
            });
            return;
        }
        if (target.closest('.gc-global-var-object-pick, .gc-global-var-object-display')) {
            ensureAssetPickerHelper();
            windowRef.uiShowAssetPicker(asset => {
                if (!current()) return;
                const value = { uuid: asset.uuid || '', name: asset.name || '' };
                row.querySelector('.gc-global-var-object-display').value = value.name;
                row.querySelector('.gc-global-var-object-uuid').value = value.uuid;
                row.querySelector('.gc-global-var-object-name').value = value.name;
                commit?.(value);
            });
            return;
        }
        const browseButton = target.closest('.gc-global-var-asset-browse, .gc-global-var-func-browse');
        if (!browseButton) return;
        const isFunction = type === 'Func';
        const assetType = isFunction ? 'Script' : type;
        const config = GLOBAL_VAR_ASSET_CONFIGS[assetType];
        const input = row.querySelector(isFunction ? '.gc-global-var-func-script' : '.gc-global-var-asset-path');
        const root = normalizePath(projectRoot || '').replace(/\/$/, '');
        const directory = root && config.folder ? `${root}/${config.folder}` : root;
        showPicker(`Select ${assetType}`, directory || 'C:/', selectedPath => {
            const normalized = normalizePath(selectedPath).trim();
            if (!current() || !normalized) return;
            input.value = relativizePath(normalized).replace(/^\/+/, '');
            if (commit) commit(readVariableValue(row, type));
        }, config.extensions, {
            rootPath: directory || null,
            rootLabel: assetType,
            confirmLabel: `Select ${assetType}`
        });
    };
}
