import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS } from './GameControllerDefaults.js?v=4';
import { GLOBAL_VARIABLE_TYPES } from '../../shared/DatabaseFieldTypes.js?v=1';
import { createGlobalVariableCategoriesUI } from './GameControllerGlobalCategories.js?v=1';
import {
    readGameControllerLoadingScreen,
    applyGameControllerLoadingScreen,
    installGameControllerLoadingScreenUI
} from './GameControllerLoadingScreenUI.js?v=1';

export function createGameControllerUIController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__gameControllerUIController) return windowRef.__gameControllerUIController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const relativizePath = (...args) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(...args);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(...args);
        return String(args[0] || '');
    };
    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(...args);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(...args);
        return String(args[0] || '').replace(/\\/g, '/');
    };
    const fetchRef = (...args) => {
        if (typeof options.fetchFn === 'function') return options.fetchFn(...args);
        return windowRef.fetch(...args);
    };
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };
    const GLOBAL_VAR_TYPES = GLOBAL_VARIABLE_TYPES;
    const variableCategories = createGlobalVariableCategoriesUI(documentRef, getGameControllerPanel);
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

    function isPlainObject(value) {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    function cloneSerializableValue(value, fallback = null) {
        if (value === null || value === undefined) return fallback;
        if (typeof value !== 'object') return value;
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_error) {
            return fallback;
        }
    }

    function normalizeGlobalVarColor(value) {
        const text = String(value || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(text)) {
            return ('#' + text.slice(1).split('').map((part) => part + part).join('')).toLowerCase();
        }
        return '#ffffff';
    }

    function isGlobalVarStringType(type) {
        return [
            'String', 'Text', 'Texture', 'Sound', 'Prefab', 'Model', 'Material', 'Scene',
            'Logic', 'Action', 'Script', 'URL', 'Date', 'Time', 'DateTime', 'Database',
            'Font', 'Video', 'File'
        ].includes(type);
    }

    function isGlobalVarJsonType(type) {
        return ['Array', 'Dictionary', 'JSON', 'Any'].includes(type);
    }

    function getGlobalVarTypeClass(type) {
        const normalized = String(type || 'String').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        return `gc-global-var-row-type-${normalized || 'string'}`;
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function normalizeGlobalVariable(variable) {
        if (!variable || typeof variable !== 'object') {
            return { name: '', type: 'String', value: '', saveEnabled: false, debugEnabled: false };
        }
        if (Object.prototype.hasOwnProperty.call(variable, 'type') || Object.prototype.hasOwnProperty.call(variable, 'value')) {
            const type = GLOBAL_VAR_TYPES.includes(String(variable.type)) ? String(variable.type) : 'String';
            const saveEnabled = !!variable.saveEnabled;
            const debugEnabled = !!variable.debugEnabled;
            let value = variable.value;
            if (type === 'Vector2') {
                value = { x: Number(value && value.x) || 0, y: Number(value && value.y) || 0 };
            } else if (type === 'Vector3') {
                value = { x: Number(value && value.x) || 0, y: Number(value && value.y) || 0, z: Number(value && value.z) || 0 };
            } else if (type === 'Array') {
                value = cloneSerializableValue(Array.isArray(value) ? value : [], []);
            } else if (type === 'Dictionary') {
                value = cloneSerializableValue(isPlainObject(value) ? value : {}, {});
            } else if (type === 'JSON' || type === 'Any') {
                value = cloneSerializableValue(value, null);
            } else if (type === 'Func') {
                value = isPlainObject(value)
                    ? {
                        script: String(value.script || value.scriptPath || ''),
                        functionName: String(value.functionName || value.function || '')
                    }
                    : { script: '', functionName: '' };
            } else if (type === 'Boolean') {
                value = !!value;
            } else if (type === 'Color') {
                value = normalizeGlobalVarColor(value);
            } else if (type === 'Object') {
                value = value && typeof value === 'object' ? { uuid: value.uuid || '', name: value.name || '' } : null;
            } else if (type === 'Float' || type === 'Int') {
                const numeric = Number(value);
                value = Number.isFinite(numeric) ? (type === 'Int' ? Math.trunc(numeric) : numeric) : 0;
            } else if (isGlobalVarStringType(type)) {
                value = value == null ? '' : String(value);
                if (type !== 'Text') value = value.replace(/\\/g, '/');
            } else {
                value = value == null ? '' : value;
            }
            return { name: String(variable.name || ''), type, value, saveEnabled, debugEnabled };
        }
        return {
            name: String(variable.name || ''),
            type: 'String',
            value: variable.val == null ? '' : variable.val,
            saveEnabled: false,
            debugEnabled: false
        };
    }

    function getGlobalVarDefaultValue(type) {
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

    function getGlobalVarRowWidget(variable) {
        const type = String(variable.type || 'String');
        if (type === 'Boolean') {
            return `<input type="checkbox" class="gc-global-var-value" ${variable.value ? 'checked' : ''}>`;
        }
        if (type === 'Color') {
            const color = normalizeGlobalVarColor(variable.value);
            return `
                <input type="color" class="gc-global-var-color-picker" value="${color}" title="Pick color">
                <input type="text" class="gc-input gc-global-var-value gc-global-var-color-text gc-flex-fill" value="${color}" placeholder="#ffffff">`;
        }
        if (type === 'Text' || isGlobalVarJsonType(type)) {
            const text = type === 'Text' ? variable.value : JSON.stringify(variable.value, null, 2);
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
                <input type="text" class="gc-global-var-value gc-global-var-object-display gc-flex-fill" value="${escapeHtml(display)}" placeholder="Drag object here..." readonly>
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

    function buildGlobalVarRow(variable) {
        const normalized = normalizeGlobalVariable(variable);
        const type = normalized.type;
        const typeClass = getGlobalVarTypeClass(type);
        const saveEnabled = !!normalized.saveEnabled;
        const debugEnabled = !!normalized.debugEnabled;
        return `
            <div class="gc-list-item gc-global-var-row ${typeClass}" data-type="${escapeHtml(type)}" data-save-enabled="${saveEnabled ? 'true' : 'false'}" data-debug-enabled="${debugEnabled ? 'true' : 'false'}">
                <span class="go-var-indicator gc-global-var-indicator"></span>
                <label class="gc-global-var-save-toggle" title="Include this variable in Save Game / Load Game">
                    <input type="checkbox" class="gc-global-var-save-enabled" ${saveEnabled ? 'checked' : ''}>
                    <span aria-hidden="true" class="gc-global-var-save-icon"></span>
                </label>
                <label class="gc-global-var-debug-toggle" title="Show this variable in in-game Debug Info">
                    <input type="checkbox" class="gc-global-var-debug-enabled" ${debugEnabled ? 'checked' : ''}>
                    <span aria-hidden="true" class="gc-global-var-debug-icon"></span>
                </label>
                <input type="text" class="gc-input gc-global-var-name gc-flex-fill" placeholder="Name" value="${escapeHtml(normalized.name)}">
                <select class="gc-input gc-global-var-type">
                    ${GLOBAL_VAR_TYPES.map((entry) => `<option value="${entry}" ${entry === type ? 'selected' : ''}>${entry}</option>`).join('')}
                </select>
                <div class="gc-global-var-value-wrap gc-flex-fill">
                    ${getGlobalVarRowWidget(normalized)}
                </div>
                <select class="gc-input gc-global-var-category" aria-label="Category" title="Category"></select>
                <button type="button" class="gc-btn-small gc-global-var-del" title="Remove">&times;</button>
            </div>`;
    }

    function readGlobalVarRow(row) {
        if (!row) return null;
        const name = row.querySelector('.gc-global-var-name')?.value || '';
        const type = row.dataset.type || 'String';
        const saveEnabled = !!row.querySelector('.gc-global-var-save-enabled')?.checked;
        const debugEnabled = !!row.querySelector('.gc-global-var-debug-enabled')?.checked;
        let value = '';
        if (type === 'Boolean') {
            value = !!row.querySelector('.gc-global-var-value')?.checked;
        } else if (type === 'Color') {
            value = normalizeGlobalVarColor(row.querySelector('.gc-global-var-color-text')?.value);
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
            value = Number(row.querySelector('.gc-global-var-value')?.value) || 0;
        } else {
            value = row.querySelector('.gc-global-var-value')?.value || '';
        }
        const variable = normalizeGlobalVariable({ name, type, value, saveEnabled, debugEnabled });
        const category = row.querySelector('.gc-global-var-category')?.value;
        return category ? { ...variable, category } : variable;
    }

    function ensureAssetPickerHelper() {
        if (windowRef.uiShowAssetPicker) return;

        windowRef.uiShowAssetPicker = async function (callback, typeFilter = null) {
            const modal = documentRef.createElement('div');
            modal.id = 'asset-picker-modal';
            modal.className = 'gc-asset-picker-overlay';
            modal.innerHTML = `
                <div class="gc-asset-picker-dialog">
                    <h3 class="gc-asset-picker-title">Select Object</h3>
                    <input type="text" id="asset-picker-search" class="gc-asset-picker-search" placeholder="Search objects...">
                    <div id="asset-picker-list" class="gc-asset-picker-list">
                        Loading...
                    </div>
                    <button onclick="document.getElementById('asset-picker-modal').remove()" class="gc-asset-picker-cancel">Cancel</button>
                </div>
            `;
            documentRef.body.appendChild(modal);

            const listDiv = modal.querySelector('#asset-picker-list');
            const searchInput = modal.querySelector('#asset-picker-search');
            const engine = getEngine();

            const renderAssets = (filter = '') => {
                listDiv.innerHTML = '';
                const objects = Array.isArray(engine && engine.gameObjects) ? engine.gameObjects.filter((gameObject) => {
                    if (typeFilter && gameObject.type !== typeFilter) return false;
                    if (filter && !String(gameObject.name || '').toLowerCase().includes(filter.toLowerCase())) return false;
                    return true;
                }) : [];

                if (objects.length === 0) {
                    listDiv.innerHTML = '<div class="gc-asset-picker-empty">No objects found</div>';
                    return;
                }

                objects.forEach((gameObject) => {
                    const row = documentRef.createElement('div');
                    row.className = 'gc-asset-picker-row';
                    row.innerText = `${gameObject.name} (${gameObject.type})`;
                    row.onclick = () => {
                        callback(gameObject);
                        modal.remove();
                    };
                    listDiv.appendChild(row);
                });
            };

            searchInput.addEventListener('input', (event) => renderAssets(event.target.value));
            renderAssets();
        };
    }

    function getGameControllerPanel() {
        return documentRef.getElementById('panel-gamecontroller-container');
    }

    function setActiveGameControllerTab(tabId, panelOverride = null) {
        const panel = panelOverride || getGameControllerPanel();
        if (!panel) return false;
        const normalizedTabId = String(tabId || '').trim();
        if (!normalizedTabId) return false;

        const navItems = Array.from(panel.querySelectorAll('.gc-nav-item[data-gc-tab]'));
        const tabPanels = Array.from(panel.querySelectorAll('.gc-tab-panel[data-gc-panel]'));
        if (navItems.length === 0 || tabPanels.length === 0) return false;

        let found = false;
        navItems.forEach((item) => {
            const itemTab = String(item.getAttribute('data-gc-tab') || '').trim();
            const isActive = itemTab === normalizedTabId;
            if (isActive) found = true;
            item.classList.toggle('is-active', isActive);
            item.setAttribute('aria-selected', isActive ? 'true' : 'false');
            item.setAttribute('tabindex', isActive ? '0' : '-1');
        });
        if (!found) return false;

        tabPanels.forEach((section) => {
            const sectionTab = String(section.getAttribute('data-gc-panel') || '').trim();
            const isActive = sectionTab === normalizedTabId;
            section.classList.toggle('is-active', isActive);
            section.hidden = !isActive;
        });
        panel.setAttribute('data-gc-active-tab', normalizedTabId);
        return true;
    }

    function initializeGameControllerTabs(panelOverride = null) {
        const panel = panelOverride || getGameControllerPanel();
        if (!panel) return false;
        const navItems = Array.from(panel.querySelectorAll('.gc-nav-item[data-gc-tab]'));
        if (navItems.length === 0) return false;

        const requestedTab = String(panel.getAttribute('data-gc-active-tab') || '').trim();
        const defaultTab = String(navItems[0].getAttribute('data-gc-tab') || '').trim();
        const targetTab = requestedTab || defaultTab;
        if (!targetTab) return false;
        if (setActiveGameControllerTab(targetTab, panel)) return true;
        return setActiveGameControllerTab(defaultTab, panel);
    }

    function handleGameControllerTabClick(event) {
        const panel = getGameControllerPanel();
        if (!panel || !panel.contains(event.target)) return;
        const tabButton = event.target.closest('.gc-nav-item[data-gc-tab]');
        if (!tabButton) return;
        event.preventDefault();
        const tabId = tabButton.getAttribute('data-gc-tab');
        if (tabId) setActiveGameControllerTab(tabId, panel);
    }

    function getGlobalLogicInput() {
        return getGameControllerPanel()?.querySelector('#gc-global-logic-path') || null;
    }

    function getLogicRootPath() {
        const projectRoot = normalizePath(getProjectRoot()).replace(/\/$/, '');
        return projectRoot ? projectRoot + '/logics' : '';
    }

    function getScriptRootPath() {
        const projectRoot = normalizePath(getProjectRoot()).replace(/\/$/, '');
        return projectRoot ? projectRoot + '/scripts' : '';
    }

    function isPathInsideRoot(path, root) {
        const normalizedPath = normalizePath(path).replace(/\/$/, '');
        const normalizedRoot = normalizePath(root).replace(/\/$/, '');
        if (!normalizedPath || !normalizedRoot) return false;
        const lowerPath = normalizedPath.toLowerCase();
        const lowerRoot = normalizedRoot.toLowerCase();
        return lowerPath === lowerRoot || lowerPath.startsWith(lowerRoot + '/');
    }

    function getGlobalLogicPathValue() {
        const input = getGlobalLogicInput();
        if (input && String(input.value || '').trim()) return String(input.value || '').trim();
        return String(windowRef.gcData && windowRef.gcData.globalLogicPath || '').trim();
    }

    function buildDefaultGlobalLogicAsset() {
        const stateId = 'state_' + Math.random().toString(36).slice(2, 9);
        const globalStartNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const globalUpdateNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const startNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const updateNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        return {
            globalState: {
                id: '__global_main__',
                name: 'Main',
                color: '#1f7a3f',
                nodes: [
                    { id: globalStartNodeId, type: 'EDGE-start', x: 50, y: 50, data: {} },
                    { id: globalUpdateNodeId, type: 'EDGE-update', x: 50, y: 150, data: {} }
                ],
                links: [],
                comment: ''
            },
            states: [{
                id: stateId,
                name: 'Idle',
                color: '#1f5f8b',
                nodes: [
                    { id: startNodeId, type: 'EDGE-start', x: 50, y: 50, data: {} },
                    { id: updateNodeId, type: 'EDGE-update', x: 50, y: 150, data: {} }
                ],
                links: [],
                comment: ''
            }],
            activeStateId: stateId,
            startupStateId: stateId,
            transform: { x: 0, y: 0, zoom: 1 }
        };
    }

    async function persistGlobalLogicPath(relativePath, options = {}) {
        const normalizedRelative = String(relativePath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
        const input = getGlobalLogicInput();
        if (input) input.value = normalizedRelative;
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') windowRef.gcData = {};
        windowRef.gcData.globalLogicPath = normalizedRelative;
        if (options.save !== false && typeof windowRef.saveGameControllerData === 'function') {
            await windowRef.saveGameControllerData({ silentToast: true });
        }
        return normalizedRelative;
    }

    async function uiGCOpenGlobalLogic(pathOverride = '') {
        const relativePath = String(pathOverride || getGlobalLogicPathValue() || '').trim();
        if (!relativePath) {
            if (windowRef.showToast) windowRef.showToast('Select or create a global logic file first.', 'warning');
            return;
        }

        const absolutePath = normalizePath(windowRef.absolutizePath ? windowRef.absolutizePath(relativePath) : (normalizePath(getProjectRoot()).replace(/\/$/, '') + '/' + relativePath.replace(/^\/+/, '')));
        try {
            const res = await fetchRef('/fs/read?path=' + encodeURIComponent(absolutePath));
            if (!res.ok) {
                if (windowRef.showToast) windowRef.showToast('Global logic file not found.', 'warning');
                return;
            }
        } catch (error) {
            console.error('Failed to open global logic:', error);
            if (windowRef.showToast) windowRef.showToast('Failed to read global logic file.', 'error');
            return;
        }

        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
            windowRef.layoutMgr.openPanel('logiceditor');
        }
        setTimeout(() => {
            if (typeof windowRef.uiLogicEditorLoad === 'function') {
                windowRef.uiLogicEditorLoad(absolutePath);
            }
        }, 80);
    }

    async function uiGCBrowseGlobalLogic() {
        if (!windowRef.showPicker) return;

        const logicRoot = getLogicRootPath();
        if (!logicRoot) return;

        windowRef.showPicker('Select Global Logic (.logic)', logicRoot, async (pickedPath) => {
            if (!pickedPath) return;
            const normalizedPickedPath = normalizePath(pickedPath);
            if (!isPathInsideRoot(normalizedPickedPath, logicRoot)) {
                if (windowRef.showToast) windowRef.showToast('Only logic files inside the logics folder can be selected.', 'warning');
                return;
            }
            if (!String(normalizedPickedPath).toLowerCase().endsWith('.logic')) {
                if (windowRef.showToast) windowRef.showToast('Select a .logic file', 'warning');
                return;
            }
            const finalPath = relativizePath(normalizedPickedPath).replace(/^\/+/, '');
            await persistGlobalLogicPath(finalPath);
        }, ['.logic'], { rootPath: logicRoot });
    }

    async function uiGCCreateGlobalLogic() {
        const logicRoot = getLogicRootPath();
        if (!logicRoot) return;

        const modal = windowRef.EditorModal;
        const typedName = modal && typeof modal.prompt === 'function'
            ? await modal.prompt('Global Logic Name:', 'GlobalLogic')
            : null;
        if (!typedName) return;

        const safeName = String(typedName || '').trim();
        if (!safeName) return;

        const filename = safeName.toLowerCase().endsWith('.logic') ? safeName : safeName + '.logic';
        const fullPath = normalizePath(logicRoot.replace(/\/$/, '') + '/' + filename);

        try {
            const existing = await fetchRef('/fs/read?path=' + encodeURIComponent(fullPath));
            if (!existing.ok) {
                await fetchRef('/api/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        path: fullPath,
                        content: JSON.stringify(buildDefaultGlobalLogicAsset(), null, 4)
                    })
                });
            }

            const finalPath = relativizePath(fullPath).replace(/^\/+/, '');
            await persistGlobalLogicPath(finalPath);
            await uiGCOpenGlobalLogic(finalPath);
        } catch (error) {
            console.error('Failed to create global logic:', error);
            if (windowRef.showToast) windowRef.showToast('Failed to create global logic file.', 'error');
        }
    }

    function buildGlobalScriptRow(script = null) {
        const descriptor = typeof script === 'string'
            ? { path: script, enabled: true }
            : (script && typeof script === 'object' ? script : { path: '', enabled: true });
        const path = String(descriptor.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const enabled = descriptor.enabled !== false;
        return `
            <div class="gc-list-item gc-global-script-row">
                <label class="gc-checkbox-label gc-global-script-enabled-wrap" title="Run this script globally">
                    <input type="checkbox" class="gc-global-script-enabled" ${enabled ? 'checked' : ''}>
                </label>
                <input type="text" class="gc-input gc-global-script-path gc-flex-fill" value="${escapeHtml(path)}" placeholder="scripts/main.js">
                <button type="button" class="gc-btn-small gc-global-script-browse" title="Browse script">...</button>
                <button type="button" class="gc-btn-small gc-global-script-del" title="Remove">&times;</button>
            </div>
        `;
    }

    function readGlobalScriptRow(row) {
        if (!row) return null;
        const path = String(row.querySelector('.gc-global-script-path')?.value || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
        if (!path) return null;
        return {
            path,
            enabled: !!row.querySelector('.gc-global-script-enabled')?.checked
        };
    }

    function uiGCAddGlobalScript(script = null) {
        const panel = getGameControllerPanel();
        const list = panel?.querySelector('#gc-global-scripts-list');
        if (!list) return;
        const wrapper = documentRef.createElement('div');
        wrapper.innerHTML = buildGlobalScriptRow(script);
        const row = wrapper.firstElementChild;
        if (row) list.appendChild(row);
    }

    async function uiGCBrowseGlobalScript(row = null) {
        if (!showPicker) return;
        const scriptRoot = getScriptRootPath();
        if (!scriptRoot) return;

        showPicker('Select Global Script (.js or .py)', scriptRoot, async (pickedPath) => {
            if (!pickedPath) return;
            const normalizedPickedPath = normalizePath(pickedPath);
            if (!isPathInsideRoot(normalizedPickedPath, scriptRoot)) {
                if (windowRef.showToast) windowRef.showToast('Only scripts inside the scripts folder can be selected.', 'warning');
                return;
            }
            const lowerPath = String(normalizedPickedPath).toLowerCase();
            if (!lowerPath.endsWith('.js') && !lowerPath.endsWith('.py')) {
                if (windowRef.showToast) windowRef.showToast('Select a .js or .py file', 'warning');
                return;
            }

            const finalPath = relativizePath(normalizedPickedPath).replace(/^\/+/, '');
            const targetRow = row || getGameControllerPanel()?.querySelector('.gc-global-script-row:last-child');
            const input = targetRow?.querySelector('.gc-global-script-path');
            if (input) input.value = finalPath;
        }, ['.js', '.py'], { rootPath: scriptRoot });
    }

    function uiGCAddVar(variable = null, legacyValue = '') {
        const panel = getGameControllerPanel();
        const contentDiv = panel?.querySelector('#gc-vars-list');
        if (!contentDiv) return;

        const div = documentRef.createElement('div');
        const normalized = (variable && typeof variable === 'object' && !Array.isArray(variable))
            ? normalizeGlobalVariable(variable)
            : normalizeGlobalVariable({ name: variable || '', val: legacyValue });
        div.innerHTML = buildGlobalVarRow(normalized);
        variableCategories.addRow(div.firstElementChild, variable?.category, variable === null);
    }

    function replaceGlobalVarRow(row, variable) {
        const wrapper = documentRef.createElement('div');
        wrapper.innerHTML = buildGlobalVarRow(variable);
        variableCategories.replaceRow(row, wrapper.firstElementChild);
    }

    function getBindingDisplayValue(binding) {
        const type = String(binding?.type || '');
        const value = String(binding?.value ?? '');

        if (type === 'key') return `Key: ${value}`;
        if (type === 'mouse') {
            if (value === 'deltaX') return 'Mouse: X Axis';
            if (value === 'deltaY') return 'Mouse: Y Axis';
            if (value === 'wheelUp') return 'Mouse: Wheel Up';
            if (value === 'wheelDown') return 'Mouse: Wheel Down';
            return `Mouse: Button ${value}`;
        }
        if (type === 'gamepad-button') {
            const parts = value.split(':');
            const gamepadIndex = Number(parts[0]);
            const buttonIndex = parts[1];
            if (Number.isFinite(gamepadIndex) && buttonIndex !== undefined) {
                return `Gamepad ${gamepadIndex + 1}: Button ${buttonIndex}`;
            }
            return `Gamepad Button ${value}`;
        }
        if (type === 'gamepad-axis') {
            const parts = value.split(':');
            const gamepadIndex = Number(parts[0]);
            const axisIndex = parts[1];
            if (Number.isFinite(gamepadIndex) && axisIndex !== undefined) {
                return `Gamepad ${gamepadIndex + 1}: Axis ${axisIndex}`;
            }
            return `Gamepad Axis ${value}`;
        }
        return `${type}: ${value}`;
    }

    function parseBindingNumber(value, fallback) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : fallback;
    }

    function uiGCAddBindingUI(contentDiv, binding, mode, existingItem = null) {
        const div = existingItem || documentRef.createElement('div');
        div.className = 'gc-row gc-binding-item';
        div.dataset.type = binding.type;
        div.dataset.value = binding.value;
        div.dataset.mode = mode;
        if (binding.sensitivity !== undefined) div.dataset.sensitivity = String(binding.sensitivity);
        else delete div.dataset.sensitivity;
        if (binding.deadzone !== undefined) div.dataset.deadzone = String(binding.deadzone);
        else delete div.dataset.deadzone;
        if (binding.threshold !== undefined) div.dataset.threshold = String(binding.threshold);
        else delete div.dataset.threshold;

        const displayValue = getBindingDisplayValue(binding);
        let extraHTML = '';
        if (mode === 'axis') {
            const scaleValue = parseBindingNumber(binding?.scale, 1);
            extraHTML = `
                <span class="gc-binding-scale-label">Scale:</span>
                <input type="number" class="gc-binding-scale gc-binding-scale-input" value="${scaleValue}" step="0.1">
            `;
        }

        div.innerHTML = `
            <span class="gc-binding-value">${displayValue}</span>
            ${extraHTML}
            <button class="gc-btn-small gc-binding-btn" title="Edit Binding" onclick="window.uiGCEditBinding(this.parentElement)">Edit</button>
            <button class="gc-btn-small gc-binding-btn" title="Remove Binding" onclick="this.parentElement.remove()">&times;</button>
        `;
        if (!existingItem) contentDiv.appendChild(div);
    }

    function uiGCEditBinding(bindingItem) {
        if (!bindingItem) return;
        const mode = bindingItem.dataset.mode || 'action';
        const bindingList = bindingItem.parentElement;
        if (!bindingList) return;
        uiGCCaptureBinding(bindingList, mode, bindingItem);
    }

    function uiGCAddAction(action = null) {
        const panel = getGameControllerPanel();
        const list = panel?.querySelector('#gc-actions-list');
        if (!list) return;

        const div = documentRef.createElement('div');
        div.className = 'gc-section gc-mapping-card';
        div.innerHTML = `
            <div class="gc-row">
                <input type="text" class="gc-input gc-action-name gc-flex-fill" placeholder="Action Name" value="${action?.name || ''}">
                <button class="gc-btn-small" title="Remove Action" onclick="this.parentElement.parentElement.remove()">&times;</button>
            </div>
            <div class="gc-binding-list"></div>
            <button class="gc-btn-small gc-binding-add-btn" onclick="window.uiGCCaptureBinding(this.previousElementSibling, 'action')">+ Add Binding (Capture)</button>
        `;
        list.appendChild(div);

        const bindingList = div.querySelector('.gc-binding-list');
        if (action?.bindings) action.bindings.forEach((binding) => uiGCAddBindingUI(bindingList, binding, 'action'));
    }

    function uiGCAddAxis(axis = null) {
        const panel = getGameControllerPanel();
        const list = panel?.querySelector('#gc-axes-list');
        if (!list) return;

        const div = documentRef.createElement('div');
        div.className = 'gc-section gc-mapping-card';
        div.innerHTML = `
            <div class="gc-row">
                <input type="text" class="gc-input gc-axis-name gc-flex-fill" placeholder="Axis Name" value="${axis?.name || ''}">
                <button class="gc-btn-small" title="Remove Axis" onclick="this.parentElement.parentElement.remove()">&times;</button>
            </div>
            <div class="gc-binding-list"></div>
            <button class="gc-btn-small gc-binding-add-btn" onclick="window.uiGCCaptureBinding(this.previousElementSibling, 'axis')">+ Add Binding (Capture)</button>
        `;
        list.appendChild(div);

        const bindingList = div.querySelector('.gc-binding-list');
        if (axis?.bindings) axis.bindings.forEach((binding) => uiGCAddBindingUI(bindingList, binding, 'axis'));
    }

    function uiGCAddAxis2(axis2 = null) {
        const panel = getGameControllerPanel();
        const list = panel?.querySelector('#gc-axis2-list');
        if (!list) return;

        const div = documentRef.createElement('div');
        div.className = 'gc-section gc-mapping-card';
        div.innerHTML = `
            <div class="gc-row">
                <input type="text" class="gc-input gc-axis2-name gc-flex-fill" placeholder="Axis2 Name" value="${axis2?.name || ''}">
                <button class="gc-btn-small" title="Remove Axis2" onclick="this.parentElement.parentElement.remove()">&times;</button>
            </div>
            <div class="gc-row gc-axis2-row">
                <span class="gc-axis2-label">X Axis:</span>
                <input type="text" class="gc-input gc-axis2-x gc-flex-fill" placeholder="e.g. Horizontal" value="${axis2?.xAxis || ''}">
            </div>
            <div class="gc-row gc-axis2-row gc-axis2-row-tight">
                <span class="gc-axis2-label">Y Axis:</span>
                <input type="text" class="gc-input gc-axis2-y gc-flex-fill" placeholder="e.g. Vertical" value="${axis2?.yAxis || ''}">
            </div>
        `;
        list.appendChild(div);
    }

    function uiGCCaptureBinding(contentDiv, mode, existingBindingItem = null) {
        const overlay = documentRef.createElement('div');
        overlay.className = 'gc-capture-overlay';
        overlay.innerHTML = `
            <div class="gc-capture-title">Capturing Input...</div>
            <div class="gc-capture-subtitle">Press a key or button, or scroll the mouse wheel</div>
            <div class="gc-capture-hint">Move mouse or joystick axis for Axis mapping</div>
            <button class="pm-btn gc-capture-cancel">Cancel</button>
        `;
        documentRef.body.appendChild(overlay);

        let gamepadCaptureHandle = null;
        let gamepadCaptureUsesRaf = false;
        let captureArmed = false;
        const gamepadButtonState = new Map();
        const gamepadAxisState = new Map();
        const gamepadAxisThreshold = 0.5;
        const hintEl = overlay.querySelector('.gc-capture-hint');

        const cleanup = () => {
            if (gamepadCaptureHandle !== null) {
                if (gamepadCaptureUsesRaf && windowRef.cancelAnimationFrame) {
                    windowRef.cancelAnimationFrame(gamepadCaptureHandle);
                } else if (!gamepadCaptureUsesRaf && windowRef.clearTimeout) {
                    windowRef.clearTimeout(gamepadCaptureHandle);
                }
                gamepadCaptureHandle = null;
            }
            windowRef.removeEventListener('keydown', onKey, true);
            windowRef.removeEventListener('mousedown', onMouse, true);
            windowRef.removeEventListener('wheel', onWheel, true);
            if (overlay.isConnected) overlay.remove();
        };

        const commitBinding = (binding) => {
            if (existingBindingItem) uiGCAddBindingUI(contentDiv, binding, mode, existingBindingItem);
            else uiGCAddBindingUI(contentDiv, binding, mode);
            cleanup();
        };

        const onKey = (event) => {
            event.preventDefault();
            event.stopPropagation();
            commitBinding({ type: 'key', value: event.key.toLowerCase() });
        };

        const onMouse = (event) => {
            if (event.target.tagName === 'BUTTON') return;
            event.preventDefault();
            event.stopPropagation();
            commitBinding({ type: 'mouse', value: event.button.toString() });
        };

        const onWheel = (event) => {
            const deltaY = Number(event.deltaY) || 0;
            if (deltaY === 0) return;
            event.preventDefault();
            event.stopPropagation();
            commitBinding({ type: 'mouse', value: deltaY < 0 ? 'wheelUp' : 'wheelDown' });
        };

        windowRef.addEventListener('keydown', onKey, true);
        windowRef.addEventListener('mousedown', onMouse, true);
        windowRef.addEventListener('wheel', onWheel, { capture: true, passive: false });
        const cancelButton = overlay.querySelector('.gc-capture-cancel');
        if (cancelButton) {
            cancelButton.onclick = (event) => {
                event.stopPropagation();
                cleanup();
            };
        }

        const scheduleNextGamepadPoll = () => {
            if (windowRef.requestAnimationFrame) {
                gamepadCaptureUsesRaf = true;
                gamepadCaptureHandle = windowRef.requestAnimationFrame(pollGamepadCapture);
            } else {
                gamepadCaptureUsesRaf = false;
                gamepadCaptureHandle = windowRef.setTimeout(pollGamepadCapture, 16);
            }
        };

        const pollGamepadCapture = () => {
            if (!overlay.isConnected) return;

            const pads = (windowRef.navigator && typeof windowRef.navigator.getGamepads === 'function')
                ? windowRef.navigator.getGamepads()
                : [];

            const previousButtons = new Map(gamepadButtonState);
            const previousAxes = new Map(gamepadAxisState);
            gamepadButtonState.clear();
            gamepadAxisState.clear();

            let anyControlActive = false;
            let capturedBinding = null;

            for (let padIndex = 0; padIndex < pads.length; padIndex++) {
                const pad = pads[padIndex];
                if (!pad) continue;

                for (let buttonIndex = 0; buttonIndex < pad.buttons.length; buttonIndex++) {
                    const button = pad.buttons[buttonIndex];
                    if (!button) continue;

                    const key = `${pad.index}:${buttonIndex}`;
                    const pressed = !!button.pressed || (Number(button.value) || 0) > 0.5;
                    const wasPressed = previousButtons.get(key) === true;
                    gamepadButtonState.set(key, pressed);
                    if (pressed) anyControlActive = true;
                    if (!capturedBinding && captureArmed && pressed && !wasPressed) {
                        capturedBinding = { type: 'gamepad-button', value: key };
                    }
                }

                if (mode === 'axis') {
                    for (let axisIndex = 0; axisIndex < pad.axes.length; axisIndex++) {
                        const axisValue = Number(pad.axes[axisIndex]) || 0;
                        const key = `${pad.index}:${axisIndex}`;
                        const active = Math.abs(axisValue) >= gamepadAxisThreshold;
                        const wasActive = previousAxes.get(key) === true;
                        gamepadAxisState.set(key, active);
                        if (active) anyControlActive = true;
                        if (!capturedBinding && captureArmed && active && !wasActive) {
                            capturedBinding = { type: 'gamepad-axis', value: key, scale: 1, deadzone: 0.15 };
                        }
                    }
                }
            }

            if (!captureArmed) {
                if (!anyControlActive) {
                    captureArmed = true;
                    if (hintEl) hintEl.textContent = 'Ready: press a gamepad control to bind.';
                } else if (hintEl) {
                    hintEl.textContent = 'Release all gamepad controls, then press the new one.';
                }
                scheduleNextGamepadPoll();
                return;
            }

            if (capturedBinding) {
                commitBinding(capturedBinding);
                return;
            }

            scheduleNextGamepadPoll();
        };

        pollGamepadCapture();

        const deltaZone = documentRef.createElement('div');
        deltaZone.className = 'gc-capture-mouse-axis';
        deltaZone.innerHTML = `
            <button class="gc-btn-small gc-capture-axis-btn">Mouse X Axis</button>
            <button class="gc-btn-small gc-capture-axis-btn">Mouse Y Axis</button>
        `;
        overlay.appendChild(deltaZone);

        deltaZone.querySelectorAll('button').forEach((button) => {
            const value = button.innerText.includes('X') ? 'deltaX' : 'deltaY';
            button.onclick = (event) => {
                event.stopPropagation();
                commitBinding({ type: 'mouse', value, sensitivity: 0.01 });
            };
        });
    }

    function getGCDataFromUI() {
        const panel = getGameControllerPanel();
        if (!panel) {
            return windowRef.gcData || { initialScene: '', globalVars: [], actions: [], axes: [], axis2: [] };
        }

        const initialScene = panel.querySelector('#gc-initial-scene')?.value || '';
        const globalLogicPath = panel.querySelector('#gc-global-logic-path')?.value || '';
        const globalScripts = [];
        panel.querySelectorAll('.gc-global-script-row').forEach((row) => {
            const script = readGlobalScriptRow(row);
            if (script) globalScripts.push(script);
        });
        const windowWidth = parseInt(panel.querySelector('#gc-window-width')?.value || '1280', 10);
        const windowHeight = parseInt(panel.querySelector('#gc-window-height')?.value || '720', 10);
        const internalRes = parseFloat(panel.querySelector('#gc-internal-res')?.value || '1.0');
        const fpsLimit = parseInt(panel.querySelector('#gc-fps-limit')?.value || '0', 10);
        const antialias = panel.querySelector('#gc-antialias')?.checked ?? DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.antialias;
        const useMipmaps = panel.querySelector('#gc-mipmaps')?.checked ?? DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useMipmaps;
        const useInterfaceMipmaps = panel.querySelector('#gc-interface-mipmaps')?.checked ?? DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useInterfaceMipmaps;
        const vsync = panel.querySelector('#gc-vsync')?.checked ?? true;

        const vars = [];
        Array.from(panel.querySelectorAll('.gc-global-var-row'))
            .sort((a, b) => Number(a.dataset.varOrder) - Number(b.dataset.varOrder))
            .forEach((row) => {
                const variable = readGlobalVarRow(row);
                if (variable && String(variable.name || '').trim()) vars.push(variable);
            });

        const actions = [];
        panel.querySelectorAll('.gc-action-name').forEach((el) => {
            const name = el.value;
            const bindings = [];
            el.parentElement.parentElement.querySelectorAll('.gc-binding-item').forEach((item) => {
                const binding = { type: item.dataset.type, value: item.dataset.value };
                const sensitivity = parseFloat(item.dataset.sensitivity || '');
                const deadzone = parseFloat(item.dataset.deadzone || '');
                const threshold = parseFloat(item.dataset.threshold || '');
                if (Number.isFinite(sensitivity)) binding.sensitivity = sensitivity;
                if (Number.isFinite(deadzone)) binding.deadzone = deadzone;
                if (Number.isFinite(threshold)) binding.threshold = threshold;
                bindings.push(binding);
            });
            if (name) actions.push({ name, bindings });
        });

        const axes = [];
        panel.querySelectorAll('.gc-axis-name').forEach((el) => {
            const name = el.value;
            const bindings = [];
            el.parentElement.parentElement.querySelectorAll('.gc-binding-item').forEach((item) => {
                const scale = parseFloat(item.querySelector('.gc-binding-scale')?.value || 1);
                const binding = { type: item.dataset.type, value: item.dataset.value, scale };
                const sensitivity = parseFloat(item.dataset.sensitivity || '');
                const deadzone = parseFloat(item.dataset.deadzone || '');
                if (Number.isFinite(sensitivity)) binding.sensitivity = sensitivity;
                else if (binding.type === 'mouse' && String(binding.value).startsWith('delta')) binding.sensitivity = 0.01;
                if (Number.isFinite(deadzone)) binding.deadzone = deadzone;
                bindings.push(binding);
            });
            if (name) axes.push({ name, bindings });
        });

        const axis2 = [];
        panel.querySelectorAll('.gc-axis2-name').forEach((el, idx) => {
            const name = el.value;
            const xAxis = panel.querySelectorAll('.gc-axis2-x')[idx].value;
            const yAxis = panel.querySelectorAll('.gc-axis2-y')[idx].value;
            if (name) axis2.push({ name, xAxis, yAxis });
        });

        return {
            initialScene,
            globalLogicPath,
            globalScripts,
            windowWidth,
            windowHeight,
            internalRes,
            fpsLimit,
            antialias,
            useMipmaps,
            useInterfaceMipmaps,
            vsync,
            loadingScreen: readGameControllerLoadingScreen(panel),
            globalVariableCategories: variableCategories.getCategories(),
            globalVars: vars,
            actions,
            axes,
            axis2
        };
    }

    function setGCDataToUI(data) {
        if (!data) return;
        windowRef.gcData = data;

        const panel = getGameControllerPanel();
        if (!panel) return;
        initializeGameControllerTabs(panel);

        const applyDataToPanel = () => {
            const initSceneInput = panel.querySelector('#gc-initial-scene');
            if (initSceneInput) initSceneInput.value = data.initialScene || 'scenes/mainScene.scene';
            const globalLogicInput = panel.querySelector('#gc-global-logic-path');
            if (globalLogicInput) globalLogicInput.value = data.globalLogicPath || '';
            const globalScriptsList = panel.querySelector('#gc-global-scripts-list');
            if (globalScriptsList) {
                globalScriptsList.innerHTML = '';
                (Array.isArray(data.globalScripts) ? data.globalScripts : []).forEach((script) => uiGCAddGlobalScript(script));
            }

            if (panel.querySelector('#gc-window-width')) panel.querySelector('#gc-window-width').value = data.windowWidth || 1280;
            if (panel.querySelector('#gc-window-height')) panel.querySelector('#gc-window-height').value = data.windowHeight || 720;
            if (panel.querySelector('#gc-internal-res')) panel.querySelector('#gc-internal-res').value = data.internalRes || 1.0;
            if (panel.querySelector('#gc-fps-limit')) panel.querySelector('#gc-fps-limit').value = data.fpsLimit || 0;
            if (panel.querySelector('#gc-antialias')) panel.querySelector('#gc-antialias').checked = data.antialias !== undefined ? data.antialias : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.antialias;
            if (panel.querySelector('#gc-mipmaps')) panel.querySelector('#gc-mipmaps').checked = data.useMipmaps !== undefined ? data.useMipmaps : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useMipmaps;
            if (panel.querySelector('#gc-interface-mipmaps')) panel.querySelector('#gc-interface-mipmaps').checked = data.useInterfaceMipmaps !== undefined ? data.useInterfaceMipmaps : DEFAULT_GAME_CONTROLLER_RENDER_SETTINGS.useInterfaceMipmaps;
            if (panel.querySelector('#gc-vsync')) panel.querySelector('#gc-vsync').checked = data.vsync !== undefined ? data.vsync : true;
            applyGameControllerLoadingScreen(panel, data.loadingScreen);

            const varsList = panel.querySelector('#gc-vars-list');
            if (varsList) {
                variableCategories.load(data.globalVariableCategories);
                (data.globalVars || []).forEach((v) => uiGCAddVar(v));
            }

            const actionsList = panel.querySelector('#gc-actions-list');
            if (actionsList) {
                actionsList.innerHTML = '';
                (data.actions || []).forEach((a) => uiGCAddAction(a));
            }

            const axesList = panel.querySelector('#gc-axes-list');
            if (axesList) {
                axesList.innerHTML = '';
                (data.axes || []).forEach((a) => uiGCAddAxis(a));
            }

            const axis2List = panel.querySelector('#gc-axis2-list');
            if (axis2List) {
                axis2List.innerHTML = '';
                (data.axis2 || []).forEach((a) => uiGCAddAxis2(a));
            }

            if (data.inputMappings && (!data.actions || data.actions.length === 0)) {
                console.log('Migrating old input mappings to Actions...');
                data.inputMappings.forEach((mapping) => {
                    uiGCAddAction({ name: mapping.action, bindings: [{ type: 'key', value: mapping.key }] });
                });
            }

            if (typeof windowRef.uiRefreshProjectGUIViewport === 'function') windowRef.uiRefreshProjectGUIViewport(false);
        };

        return populateSceneDropdown().then(() => {
            applyDataToPanel();
        });
    }

    async function populateSceneDropdown() {
        const panel = getGameControllerPanel();
        const dropdown = panel?.querySelector('#gc-initial-scene');
        if (!dropdown) return Promise.resolve();

        const projectRoot = getProjectRoot();
        if (!projectRoot) return Promise.resolve();

        try {
            const res = await fetchRef(`/fs/search?query=.scene&root=${encodeURIComponent(projectRoot)}`);
            if (res.ok) {
                const data = await res.json();
                dropdown.innerHTML = '<option value="">-- Select Scene --</option>';

                data.items.forEach((item) => {
                    if (!item.name.toLowerCase().endsWith('.scene')) return;
                    const opt = documentRef.createElement('option');
                    let relPath = relativizePath(item.path);
                    if (relPath.startsWith('/')) relPath = relPath.substring(1);
                    opt.value = relPath;
                    opt.textContent = relPath;
                    dropdown.appendChild(opt);
                });

                if (windowRef.gcData && windowRef.gcData.initialScene) {
                    const expectedPath = String(windowRef.gcData.initialScene).replace(/\\/g, '/').replace(/^\/+/, '');
                    const hasOption = Array.from(dropdown.options).some((option) => option.value === expectedPath);
                    if (!hasOption && expectedPath) {
                        const opt = documentRef.createElement('option');
                        opt.value = expectedPath;
                        opt.textContent = expectedPath;
                        dropdown.appendChild(opt);
                    }
                    dropdown.value = windowRef.gcData.initialScene;
                }
            }
        } catch (error) {
            console.error('Error populating scenes:', error);
        }

        return Promise.resolve();
    }

    function handleRenderingSettingChange(event) {
        const target = event?.target;
        if (!target) return;

        const engine = getEngine();
        if (target.id === 'gc-mipmaps') {
            const useMip = target.checked;
            if (windowRef.gcData) windowRef.gcData.useMipmaps = useMip;
            if (engine && engine.applyMipmapSetting) engine.applyMipmapSetting(useMip);
            return;
        }

        if (target.id === 'gc-interface-mipmaps') {
            const useInterfaceMip = target.checked;
            if (windowRef.gcData) windowRef.gcData.useInterfaceMipmaps = useInterfaceMip;
            if (engine && engine.applyInterfaceMipmapSetting) engine.applyInterfaceMipmapSetting(useInterfaceMip);
            if (typeof windowRef.uiRefreshProjectGUIViewport === 'function') windowRef.uiRefreshProjectGUIViewport(false);
            return;
        }

        if (target.id === 'gc-vsync') {
            const vsync = target.checked;
            if (windowRef.gcData) windowRef.gcData.vsync = vsync;
            if (engine && engine.applyVsyncSetting) engine.applyVsyncSetting(vsync);
            return;
        }

        if (target.id === 'gc-antialias') {
            const antialias = target.checked;
            if (windowRef.gcData) windowRef.gcData.antialias = antialias;
            if (engine && engine.applyAntialiasSetting) engine.applyAntialiasSetting(antialias);
        }
    }

    function handleRenderingSizeInput(event) {
        const target = event?.target;
        const key = target?.id === 'gc-window-width' ? 'windowWidth'
            : target?.id === 'gc-window-height' ? 'windowHeight' : '';
        if (!key || !getGameControllerPanel()?.contains(target)) return;
        const value = Number(target.value);
        if (!Number.isFinite(value) || value <= 0) return;
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') windowRef.gcData = {};
        windowRef.gcData[key] = value;
    }

    function handleGlobalVarPanelClick(event) {
        const panel = getGameControllerPanel();
        if (!panel || !panel.contains(event.target)) return;

        const editButton = event.target.closest('.gc-global-var-edit');
        if (editButton) {
            const row = editButton.closest('.gc-global-var-row');
            const preview = row.querySelector('.gc-global-var-preview');
            const { name, type } = readGlobalVarRow(row);
            const projectRoot = getProjectRoot();
            const scriptPanel = windowRef.layoutMgr?.openPanel('scripteditor');
            scriptPanel?.content.firstElementChild?.openValue({
                key: preview,
                label: `Global Variable: ${name || type}`,
                language: type === 'Text' ? 'plaintext' : 'json',
                content: preview.value,
                apply(text) {
                    if (!preview.isConnected || getProjectRoot() !== projectRoot) {
                        throw new Error('This variable was changed or removed. Reopen it from Game Controller.');
                    }
                    if (type === 'Text') {
                        preview.value = text;
                        return;
                    }
                    const value = JSON.parse(text);
                    if (type === 'Array' && !Array.isArray(value)) throw new Error('Enter a JSON array.');
                    if (type === 'Dictionary' && !isPlainObject(value)) throw new Error('Enter a JSON object.');
                    preview.value = JSON.stringify(value, null, 2);
                }
            });
            return;
        }

        const deleteButton = event.target.closest('.gc-global-var-del');
        if (deleteButton) {
            const row = deleteButton.closest('.gc-global-var-row');
            if (row) variableCategories.removeRow(row);
            return;
        }

        const saveToggle = event.target.closest('.gc-global-var-save-toggle');
        if (saveToggle) {
            const checkbox = saveToggle.querySelector('.gc-global-var-save-enabled');
            if (checkbox) checkbox.checked = !checkbox.checked;
            const row = saveToggle.closest('.gc-global-var-row');
            if (row) replaceGlobalVarRow(row, readGlobalVarRow(row));
            return;
        }

        const debugToggle = event.target.closest('.gc-global-var-debug-toggle');
        if (debugToggle) {
            const checkbox = debugToggle.querySelector('.gc-global-var-debug-enabled');
            if (checkbox) checkbox.checked = !checkbox.checked;
            const row = debugToggle.closest('.gc-global-var-row');
            if (row) replaceGlobalVarRow(row, readGlobalVarRow(row));
            return;
        }

        const objectPickButton = event.target.closest('.gc-global-var-object-pick');
        const objectDisplayInput = event.target.closest('.gc-global-var-object-display');
        if (objectPickButton || objectDisplayInput) {
            ensureAssetPickerHelper();
            const row = (objectPickButton || objectDisplayInput).closest('.gc-global-var-row');
            if (!row) return;
            windowRef.uiShowAssetPicker((asset) => {
                const display = row.querySelector('.gc-global-var-object-display');
                const uuidInput = row.querySelector('.gc-global-var-object-uuid');
                const nameInput = row.querySelector('.gc-global-var-object-name');
                if (display) display.value = asset.name || '';
                if (uuidInput) uuidInput.value = asset.uuid || '';
                if (nameInput) nameInput.value = asset.name || '';
            });
            return;
        }

        const assetBrowseButton = event.target.closest('.gc-global-var-asset-browse');
        const funcBrowseButton = event.target.closest('.gc-global-var-func-browse');
        if (assetBrowseButton || funcBrowseButton) {
            const browseButton = assetBrowseButton || funcBrowseButton;
            const row = browseButton.closest('.gc-global-var-row');
            if (!row) return;
            const type = funcBrowseButton ? 'Script' : String(browseButton.dataset.assetType || row.dataset.type || 'File');
            const config = GLOBAL_VAR_ASSET_CONFIGS[type] || GLOBAL_VAR_ASSET_CONFIGS.File;
            const pathInput = funcBrowseButton
                ? row.querySelector('.gc-global-var-func-script')
                : row.querySelector('.gc-global-var-asset-path');
            const projectRoot = normalizePath(windowRef.projectRoot || '');
            const categoryRoot = projectRoot && config.folder
                ? `${projectRoot.replace(/\/$/, '')}/${config.folder}`
                : projectRoot;
            showPicker(`Select ${type}`, categoryRoot || projectRoot || 'C:/', (selectedPath) => {
                const normalized = normalizePath(selectedPath).trim();
                if (!normalized || !pathInput) return;
                pathInput.value = relativizePath(normalized).replace(/^\/+/, '');
            }, config.extensions, {
                rootPath: categoryRoot || projectRoot || null,
                rootLabel: type,
                confirmLabel: `Select ${type}`
            });
        }
    }

    function handleGlobalVarPanelInput(event) {
        const panel = getGameControllerPanel();
        if (!panel || !panel.contains(event.target)) return;

        const colorPicker = event.target.closest('.gc-global-var-color-picker');
        if (colorPicker) {
            const row = colorPicker.closest('.gc-global-var-row');
            const text = row?.querySelector('.gc-global-var-color-text');
            const color = normalizeGlobalVarColor(colorPicker.value);
            if (text) text.value = color;
        }
    }

    function handleGlobalVarPanelChange(event) {
        const panel = getGameControllerPanel();
        if (!panel || !panel.contains(event.target)) return;

        const colorText = event.target.closest('.gc-global-var-color-text');
        if (colorText) {
            const row = colorText.closest('.gc-global-var-row');
            const picker = row?.querySelector('.gc-global-var-color-picker');
            const color = normalizeGlobalVarColor(colorText.value);
            colorText.value = color;
            if (picker) picker.value = color;
            return;
        }

        const typeSelect = event.target.closest('.gc-global-var-type');
        if (!typeSelect) return;

        const row = typeSelect.closest('.gc-global-var-row');
        if (!row) return;
        const variable = readGlobalVarRow(row) || { name: '', type: 'String', value: '', saveEnabled: false, debugEnabled: false };
        variable.type = typeSelect.value;
        variable.value = getGlobalVarDefaultValue(variable.type);
        replaceGlobalVarRow(row, variable);
    }

    function handleGlobalScriptPanelClick(event) {
        const panel = getGameControllerPanel();
        if (!panel || !panel.contains(event.target)) return;

        const addButton = event.target.closest('#gc-add-global-script');
        if (addButton) {
            event.preventDefault();
            uiGCAddGlobalScript();
            return;
        }

        const deleteButton = event.target.closest('.gc-global-script-del');
        if (deleteButton) {
            event.preventDefault();
            const row = deleteButton.closest('.gc-global-script-row');
            if (row) row.remove();
            return;
        }

        const browseButton = event.target.closest('.gc-global-script-browse');
        if (browseButton) {
            event.preventDefault();
            uiGCBrowseGlobalScript(browseButton.closest('.gc-global-script-row'));
        }
    }

    function installGlobals() {
        windowRef.uiGCAddVar = uiGCAddVar;
        windowRef.uiGCAddAction = uiGCAddAction;
        windowRef.uiGCAddAxis = uiGCAddAxis;
        windowRef.uiGCAddAxis2 = uiGCAddAxis2;
        windowRef.uiGCCaptureBinding = uiGCCaptureBinding;
        windowRef.uiGCEditBinding = uiGCEditBinding;
        windowRef.uiGCOpenGlobalLogic = uiGCOpenGlobalLogic;
        windowRef.uiGCBrowseGlobalLogic = uiGCBrowseGlobalLogic;
        windowRef.uiGCCreateGlobalLogic = uiGCCreateGlobalLogic;
        windowRef.uiGCAddGlobalScript = uiGCAddGlobalScript;
        windowRef.uiGCBrowseGlobalScript = uiGCBrowseGlobalScript;
        windowRef.uiGCSetActiveTab = setActiveGameControllerTab;
        windowRef.initializeGameControllerTabs = initializeGameControllerTabs;
        windowRef.getGCDataFromUI = getGCDataFromUI;
        windowRef.setGCDataToUI = setGCDataToUI;
        windowRef.populateSceneDropdown = populateSceneDropdown;
    }

    function installListeners() {
        if (windowRef.__gameControllerUIChangeListenerInstalled) return;
        documentRef.addEventListener('change', handleRenderingSettingChange);
        documentRef.addEventListener('input', handleRenderingSizeInput);
        documentRef.addEventListener('click', handleGameControllerTabClick);
        documentRef.addEventListener('click', handleGlobalVarPanelClick);
        documentRef.addEventListener('click', handleGlobalScriptPanelClick);
        documentRef.addEventListener('change', handleGlobalVarPanelChange);
        documentRef.addEventListener('input', handleGlobalVarPanelInput);
        variableCategories.installListeners();
        installGameControllerLoadingScreenUI(documentRef, { getProjectRoot, showPicker, normalizePath, relativizePath });
        windowRef.__gameControllerUIChangeListenerInstalled = true;
    }

    const controller = {
        uiGCAddVar,
        uiGCAddAction,
        uiGCAddAxis,
        uiGCAddAxis2,
        uiGCCaptureBinding,
        uiGCEditBinding,
        uiGCOpenGlobalLogic,
        uiGCBrowseGlobalLogic,
        uiGCCreateGlobalLogic,
        uiGCAddGlobalScript,
        uiGCBrowseGlobalScript,
        uiGCSetActiveTab: setActiveGameControllerTab,
        initializeGameControllerTabs,
        getGCDataFromUI,
        setGCDataToUI,
        populateSceneDropdown,
        installGlobals,
        installListeners
    };

    installGlobals();
    installListeners();
    initializeGameControllerTabs();

    windowRef.__gameControllerUIController = controller;
    setEditorContextValue('gameControllerUIController', controller);
    return controller;
}
