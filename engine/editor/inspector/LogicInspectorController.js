import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    normalizeScriptExecutionMode,
    normalizeScriptFunctionName,
    SCRIPT_EXECUTION_MODES
} from '../../shared/ScriptAttachment.js?v=1';

export function createLogicInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__logicInspectorController) return windowRef.__logicInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function buildLogicInspectorContent(obj) {
        if (!obj) return '';

        const createInspectorSection = getCreateInspectorSection();
        const editorUI = getEditorUI();
        let html = '';
        const supportsVariables = Array.isArray(obj.vars);
        const supportsScripts = Array.isArray(obj.scripts);

        if (supportsVariables) {
            const varTypeColor = {
                Float: '#4fc1ff',
                Int: '#9cdcfe',
                String: '#ce9178',
                Boolean: 'var(--editor-success)',
                Array: '#dcdcaa',
                Object: '#c586c0',
                Vector2: '#56b6c2',
                Vector3: '#61afef',
                Prefab: '#d19a66'
            };

            const buildVarRow = (variable, index) => {
                if (!variable) return '';
                const color = varTypeColor[variable.type] || 'var(--editor-text-muted)';
                const saveEnabled = !!variable.saveEnabled;
                const debugEnabled = !!variable.debugEnabled;
                let valueWidget = '';

                if (variable.type === 'Boolean') {
                    valueWidget = `<input type="checkbox" class="go-var-val" data-vi="${index}" ${variable.value ? 'checked' : ''}>`;
                } else if (variable.type === 'Object') {
                    const display = (variable.value && typeof variable.value === 'object')
                        ? (variable.value.name || '[Object]')
                        : (variable.value || '');
                    valueWidget = `<input type="text" class="go-var-val" data-vi="${index}" value="${display}" placeholder="Drag object here..." readonly style="cursor:pointer;">`;
                } else if (variable.type === 'Prefab') {
                    const display = variable.value == null ? '' : String(variable.value);
                    valueWidget = `
                        <div style="display:flex; gap:4px; min-width:0; flex:1;">
                            <input type="text" class="go-var-val go-var-prefab-path" data-vi="${index}" value="${display}" placeholder="prefabs/MyPrefab.prefab" style="min-width:0; flex:1;">
                            <button type="button" class="go-var-prefab-browse" data-vi="${index}" title="Browse prefab" style="width:24px; padding:0;">...</button>
                        </div>`;
                } else if (variable.type === 'Vector2') {
                    const x = variable.value && typeof variable.value === 'object' ? (Number(variable.value.x) || 0) : 0;
                    const y = variable.value && typeof variable.value === 'object' ? (Number(variable.value.y) || 0) : 0;
                    valueWidget = `
                        <div style="display:flex; gap:4px; min-width:0; flex:1;">
                            <input type="number" class="go-var-val go-var-vec" data-vi="${index}" data-axis="x" value="${x}" step="0.01" placeholder="X" style="width:50%;">
                            <input type="number" class="go-var-val go-var-vec" data-vi="${index}" data-axis="y" value="${y}" step="0.01" placeholder="Y" style="width:50%;">
                        </div>`;
                } else if (variable.type === 'Vector3') {
                    const x = variable.value && typeof variable.value === 'object' ? (Number(variable.value.x) || 0) : 0;
                    const y = variable.value && typeof variable.value === 'object' ? (Number(variable.value.y) || 0) : 0;
                    const z = variable.value && typeof variable.value === 'object' ? (Number(variable.value.z) || 0) : 0;
                    valueWidget = `
                        <div style="display:flex; gap:4px; min-width:0; flex:1;">
                            <input type="number" class="go-var-val go-var-vec" data-vi="${index}" data-axis="x" value="${x}" step="0.01" placeholder="X" style="width:33.33%;">
                            <input type="number" class="go-var-val go-var-vec" data-vi="${index}" data-axis="y" value="${y}" step="0.01" placeholder="Y" style="width:33.33%;">
                            <input type="number" class="go-var-val go-var-vec" data-vi="${index}" data-axis="z" value="${z}" step="0.01" placeholder="Z" style="width:33.33%;">
                        </div>`;
                } else if (variable.type === 'Array') {
                    const display = Array.isArray(variable.value) ? `[${variable.value.length} items]` : '[]';
                    valueWidget = `<input type="text" class="go-var-val" data-vi="${index}" value="${display}" placeholder="[ ]" readonly>`;
                } else {
                    const kind = (variable.type === 'Float' || variable.type === 'Int') ? 'number' : 'text';
                    const step = variable.type === 'Float' ? 'step="0.01"' : variable.type === 'Int' ? 'step="1"' : '';
                    valueWidget = `<input type="${kind}" class="go-var-val" data-vi="${index}" value="${variable.value ?? ''}" ${step}>`;
                }

                return `<div class="go-var-row" data-vi="${index}">
                    <span class="go-var-indicator" style="background:${color};"></span>
                    <label class="go-var-save-toggle" title="Include this variable in Save Game / Load Game" style="display:flex; align-items:center; justify-content:center; width:22px; height:22px; cursor:pointer; flex:none; border:1px solid ${saveEnabled ? 'var(--editor-accent)' : 'var(--editor-border)'}; border-radius:4px; background:${saveEnabled ? 'rgba(59,130,246,0.18)' : 'var(--editor-bg-elevated)'};">
                        <input type="checkbox" class="go-var-save-enabled" data-vi="${index}" ${saveEnabled ? 'checked' : ''} style="display:none;">
                        <span aria-hidden="true" style="width:14px; height:14px; pointer-events:none; background:${saveEnabled ? 'var(--editor-success)' : 'var(--editor-accent-strong)'}; -webkit-mask-image:url('engine/editor/ui/icons/save.svg'); -webkit-mask-repeat:no-repeat; -webkit-mask-position:center; -webkit-mask-size:contain; mask-image:url('engine/editor/ui/icons/save.svg'); mask-repeat:no-repeat; mask-position:center; mask-size:contain;"></span>
                    </label>
                    <label class="go-var-debug-toggle" title="Show this variable in in-game Debug Info" style="display:flex; align-items:center; justify-content:center; width:22px; height:22px; cursor:pointer; flex:none; border:1px solid ${debugEnabled ? 'var(--editor-accent)' : 'var(--editor-border)'}; border-radius:4px; background:${debugEnabled ? 'rgba(59,130,246,0.18)' : 'var(--editor-bg-elevated)'};">
                        <input type="checkbox" class="go-var-debug-enabled" data-vi="${index}" ${debugEnabled ? 'checked' : ''} style="display:none;">
                        <span aria-hidden="true" style="width:14px; height:14px; pointer-events:none; background:${debugEnabled ? 'var(--editor-success)' : 'var(--editor-accent-strong)'}; -webkit-mask-image:url('engine/editor/ui/icons/info.svg'); -webkit-mask-repeat:no-repeat; -webkit-mask-position:center; -webkit-mask-size:contain; mask-image:url('engine/editor/ui/icons/info.svg'); mask-repeat:no-repeat; mask-position:center; mask-size:contain;"></span>
                    </label>
                    <input type="text" class="go-var-name" data-vi="${index}" value="${variable.name}" placeholder="name">
                    <select class="go-var-type" data-vi="${index}" style="color:${color};">
                        ${['Float', 'Int', 'String', 'Boolean', 'Array', 'Object', 'Vector2', 'Vector3', 'Prefab'].map((type) => `<option value="${type}" ${variable.type === type ? 'selected' : ''}>${type}</option>`).join('')}
                    </select>
                    ${valueWidget}
                    <button class="go-var-del" data-vi="${index}" title="Delete">&times;</button>
                </div>`;
            };

            const varsContent = `<div id="go-vars-panel">
                ${obj.vars.map((variable, index) => buildVarRow(variable, index)).join('')}
                <button id="go-var-add">+ Add Variable</button>
            </div>`;
            html += createInspectorSection('Variables', varsContent, 'variables');
        }

        if (supportsScripts) {
            const logics = obj.scripts ? obj.scripts.filter((script) => script.path.toLowerCase().endsWith('.logic')) : [];
            const logicsContent = `
                <div style="padding: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color:var(--editor-accent); font-size:10px; font-weight:bold; text-transform:uppercase;">Attached Logics</span>
                        <button class="gc-btn-small" onclick="uiShowLogicPicker('${obj.uuid}')" style="font-size: 10px; padding: 2px 8px; background:var(--editor-border-strong);">+ Add</button>
                    </div>
                    <div id="inspector-logics-list" style="display: flex; flex-direction: column; gap: 4px;">
                        ${logics.length > 0 ? logics.map((script) => `
                            <div style="display: flex; align-items: center; background: var(--editor-bg-elevated); padding: 4px 6px; border:1px solid var(--editor-border); border-radius: 3px;">
                                ${editorUI.checkbox('', script.enabled)}
                                <span style="font-size: 11px; color: #bbb; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: 6px;" title="${script.path}">
                                    ${script.path.split('/').pop()}
                                </span>
                                <div style="display:flex; align-items:center; gap:4px; margin-left:6px;">
                                    <button class="gc-btn-small" onclick="uiRemoveScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 6px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);">Unlink</button>
                                    <button class="gc-btn-small" onclick="uiEditScript('${script.path.replace(/'/g, "\\'")}', '${String(script.assetId || '').replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 8px;">Edit</button>
                                </div>
                            </div>
                        `).join('') : '<div style="color: var(--editor-border-strong); font-size: 11px; font-style: italic; padding:4px;">None</div>'}
                    </div>
                </div>
            `;
            html += createInspectorSection('Logics', logicsContent, 'logics');

            const scripts = obj.scripts ? obj.scripts.filter((script) => {
                const path = script.path.toLowerCase();
                return path.endsWith('.js') || path.endsWith('.py');
            }) : [];
            const scriptsContent = `
                <div style="padding: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color:var(--editor-accent); font-size:10px; font-weight:bold; text-transform:uppercase;">Attached Scripts</span>
                        <div style="display:flex; gap:4px;">
                            <button class="gc-btn-small" onclick="uiShowScriptSelector('${obj.uuid}')" style="font-size: 10px; padding: 2px 8px; background:var(--editor-border-strong);">+ JS</button>
                            <button class="gc-btn-small" onclick="uiShowPythonScriptSelector('${obj.uuid}')" style="font-size: 10px; padding: 2px 8px; background:var(--editor-border-strong);">+ Python</button>
                        </div>
                    </div>
                    <div id="inspector-scripts-list" style="display: flex; flex-direction: column; gap: 4px;">
                        ${scripts.length > 0 ? scripts.map((script) => `
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:5px; background:var(--editor-bg-elevated); padding:5px 6px; border:1px solid var(--editor-border); border-radius:3px;">
                                ${editorUI.checkbox('', script.enabled)}
                                <span style="font-size: 11px; color: #bbb; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: 6px;" title="${script.path}">
                                    ${script.path.split('/').pop()}${script.path.toLowerCase().endsWith('.py') ? ' · Python' : ''}
                                </span>
                                <div style="display:flex; align-items:center; gap:4px; margin-left:6px;">
                                    <button class="gc-btn-small" onclick="uiRemoveScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 6px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);">Unlink</button>
                                    <button class="gc-btn-small" onclick="uiEditScript('${script.path.replace(/'/g, "\\'")}', '${String(script.assetId || '').replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 8px;">Edit</button>
                                </div>
                                <div style="display:grid; grid-template-columns:minmax(0, 1fr) 92px; gap:5px; flex-basis:100%;">
                                    <select class="go-script-function-picker" title="Function to execute. Leave empty to run the entire script." data-loaded="false"
                                        onpointerenter="if(this.dataset.loaded!=='true') uiPopulateScriptFunctionPicker(this, '${script.path.replace(/'/g, "\\'")}', '${normalizeScriptFunctionName(script.functionName)}')"
                                        onfocus="if(this.dataset.loaded!=='true') uiPopulateScriptFunctionPicker(this, '${script.path.replace(/'/g, "\\'")}', '${normalizeScriptFunctionName(script.functionName)}')"
                                        onchange="uiSetScriptFunction('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', this.value); this.nextElementSibling.disabled=!this.value;">
                                        <option value="">Entire script</option>
                                        ${normalizeScriptFunctionName(script.functionName) ? `<option value="${normalizeScriptFunctionName(script.functionName)}" selected>${normalizeScriptFunctionName(script.functionName)}</option>` : ''}
                                    </select>
                                    <select class="go-script-execution-picker" title="When the selected function runs" onchange="uiSetScriptExecutionMode('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', this.value)" ${normalizeScriptFunctionName(script.functionName) ? '' : 'disabled'}>
                                        <option value="${SCRIPT_EXECUTION_MODES.START}" ${normalizeScriptExecutionMode(script.executionMode, false) === SCRIPT_EXECUTION_MODES.START ? 'selected' : ''}>Start</option>
                                        <option value="${SCRIPT_EXECUTION_MODES.UPDATE}" ${normalizeScriptExecutionMode(script.executionMode, false) === SCRIPT_EXECUTION_MODES.UPDATE ? 'selected' : ''}>Update</option>
                                    </select>
                                </div>
                            </div>
                        `).join('') : '<div style="color: var(--editor-border-strong); font-size: 11px; font-style: italic; padding:4px;">None</div>'}
                    </div>
                </div>
            `;
            html += createInspectorSection('Scripts', scriptsContent, 'scripts');
        }

        if (!supportsVariables && !supportsScripts) {
            html += '<div style="padding: 20px; color: #666; font-size: 11px; text-align: center; font-style: italic;">Logic not applicable to this object type</div>';
        }

        return html;
    }

    const controller = {
        buildLogicInspectorContent,
        installGlobals() {
            windowRef.buildLogicInspectorContent = buildLogicInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__logicInspectorController = controller;
    setEditorContextValue('logicInspectorController', controller);
    return controller;
}
