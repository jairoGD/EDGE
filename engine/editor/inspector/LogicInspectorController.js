import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    normalizeScriptExecutionMode,
    normalizeScriptFunctionName,
    SCRIPT_EXECUTION_MODES
} from '../../shared/ScriptAttachment.js?v=1';
import {
    createBonePhysicsPresetSettings,
    findBonePhysicsSettings
} from '../../core/BonePhysicsRuntime.js?v=7';
import { findEditorBoneIKSettings } from '../../shared/EditorBoneIK.js?v=10';
import { getEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';
import { getEditorBoneDampedTrackSettings } from '../../shared/EditorBoneDampedTrack.js?v=1';
import { getOrderedBoneConstraints } from '../../shared/BoneConstraintOrder.js?v=4';
import { getSelectedBonePhysicsBones } from './SelectedBonePhysicsStrip.js?v=2';

const BONE_CONSTRAINT_DEFINITIONS = Object.freeze([
    Object.freeze({
        type: 'inverseKinematics',
        title: 'Inverse Kinematics',
        shortTitle: 'Inverse Kinematics',
        category: 'Tracking',
        sectionKey: 'boneIK',
        allowMultiple: false
    }),
    Object.freeze({
        type: 'childOf',
        title: 'Child Of',
        shortTitle: 'Child Of',
        category: 'Relationship',
        sectionKey: 'boneChildOf',
        allowMultiple: true
    }),
    Object.freeze({
        type: 'dampedTrack',
        title: 'Damped Track',
        shortTitle: 'Damped Track',
        category: 'Tracking',
        sectionKey: 'boneDampedTrack',
        allowMultiple: true
    }),
    Object.freeze({
        type: 'bonePhysics',
        title: 'Bone Physics',
        shortTitle: 'Bone Physics',
        category: 'Physics',
        sectionKey: 'bonePhysics',
        allowMultiple: false
    }),
    Object.freeze({
        type: 'virtualBone',
        title: 'Virtual Bone',
        shortTitle: 'Virtual Bone',
        category: 'Relationship',
        sectionKey: 'virtualBone',
        allowMultiple: true
    })
]);

export function createLogicInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__logicInspectorController) return windowRef.__logicInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function'
        ? options.getSelectedObjects() : windowRef.getSelectedObjects?.() || []);

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildBoneConstraintSection(definition, content, instanceId, sectionKey = definition.sectionKey, orderIndex = 0, orderCount = 1) {
        const sectionState = windowRef.inspectorSectionState || {};
        const isOpen = sectionState[sectionKey] !== false;
        const arrow = isOpen ? '&#x25BE;' : '&#x25B8;';
        const displayStyle = isOpen ? 'block' : 'none';
        return `
            <div class="inspector-section bone-constraint-card"
                 data-bone-constraint-type="${escapeHtml(definition.type)}"
                 data-constraint-instance-id="${escapeHtml(instanceId)}"
                 data-allows-multiple="${definition.allowMultiple ? 'true' : 'false'}">
                <div class="bone-constraint-card-header">
                    <button type="button"
                            class="section-header inspector-section-header bone-constraint-card-toggle"
                            data-bone-constraint-section="${escapeHtml(sectionKey)}"
                            aria-expanded="${isOpen ? 'true' : 'false'}">
                        <span class="ins-section-arrow">${arrow}</span>
                        <span class="ins-section-title">${escapeHtml(definition.title)}</span>
                    </button>
                    <button type="button" class="bone-constraint-move" data-bone-constraint-move="-1"
                            data-bone-constraint-type="${escapeHtml(definition.type)}"
                            data-constraint-instance-id="${escapeHtml(instanceId)}"
                            title="Move constraint up" aria-label="Move ${escapeHtml(definition.title)} up"
                            ${orderIndex === 0 ? 'disabled' : ''}>&#x25B2;</button>
                    <button type="button" class="bone-constraint-move" data-bone-constraint-move="1"
                            data-bone-constraint-type="${escapeHtml(definition.type)}"
                            data-constraint-instance-id="${escapeHtml(instanceId)}"
                            title="Move constraint down" aria-label="Move ${escapeHtml(definition.title)} down"
                            ${orderIndex >= orderCount - 1 ? 'disabled' : ''}>&#x25BC;</button>
                    <button type="button"
                            class="bone-constraint-remove"
                            data-bone-constraint-remove="${escapeHtml(definition.type)}"
                            data-constraint-instance-id="${escapeHtml(instanceId)}"
                            title="Remove ${escapeHtml(definition.title)}"
                            aria-label="Remove ${escapeHtml(definition.title)}">&times;</button>
                </div>
                <div id="section-${escapeHtml(sectionKey)}" class="inspector-section-content" style="display: ${displayStyle};">
                    ${content}
                </div>
            </div>`;
    }

    function buildBoneConstraintPicker(activeTypes) {
        const categories = [];
        BONE_CONSTRAINT_DEFINITIONS.forEach((definition) => {
            let category = categories.find((entry) => entry.name === definition.category);
            if (!category) {
                category = { name: definition.category, definitions: [] };
                categories.push(category);
            }
            category.definitions.push(definition);
        });
        const menu = categories.map((category) => `
            <div class="bone-constraint-menu-group">
                <div class="bone-constraint-menu-label">${escapeHtml(category.name)}</div>
                ${category.definitions.map((definition) => {
                    const unavailable = !definition.allowMultiple && activeTypes.has(definition.type);
                    return `<button type="button"
                                    class="bone-constraint-menu-item"
                                    data-add-bone-constraint="${escapeHtml(definition.type)}"
                                    role="menuitem"
                                    ${unavailable ? 'disabled' : ''}>
                                <span>${escapeHtml(definition.shortTitle)}</span>
                                ${unavailable ? '<span class="bone-constraint-menu-added">Added</span>' : ''}
                            </button>`;
                }).join('')}
            </div>`).join('');
        return `
            <div id="bone-constraint-picker" class="bone-constraint-picker">
                <button type="button" id="bone-constraint-add-button" class="bone-constraint-add-button" aria-haspopup="menu" aria-expanded="false">
                    <span class="bone-constraint-add-icon">+</span>
                    <span>Add Bone Constraint</span>
                    <span class="bone-constraint-add-caret">&#x25BE;</span>
                </button>
                <div id="bone-constraint-menu" class="bone-constraint-menu" role="menu" hidden>${menu}</div>
            </div>`;
    }

    function buildBonePhysicsInspectorContent(obj, orderIndex = 0, orderCount = 1) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        if (!owner || !boneName) return '';

        const saved = findBonePhysicsSettings(owner, boneName);
        const settings = saved || createBonePhysicsPresetSettings('hair', { boneName });
        const selectedCount = getSelectedBonePhysicsBones(obj, getSelectedObjects()).length;
        const stripCountLabel = selectedCount > 1 ? ` <span class="bone-physics-strip-count">x${selectedCount}</span>` : '';
        const numberField = (label, key, value, min, max, step, title = '') => `
            <label title="${escapeHtml(title)}" style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">${escapeHtml(label)}</span>
                <input type="number" class="bone-physics-field ins-input" data-key="${key}" value="${value}" min="${min}" max="${max}" step="${step}" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
            </label>`;
        const content = `
            <div id="bone-physics-panel" data-bone-name="${escapeHtml(boneName)}" style="display:flex; flex-direction:column; gap:8px; min-width:0;">
                <div style="font-size:9px; font-weight:700; color:var(--editor-accent); text-transform:uppercase; letter-spacing:.06em;">Setup</div>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Enable</span>
                    <span style="display:flex; justify-content:flex-end;"><input type="checkbox" id="bone-physics-active" aria-label="Enable Bone Physics constraint" ${settings.active !== false ? 'checked' : ''} style="cursor:pointer;"></span>
                </label>
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Enable Simulation</span>
                    <span style="display:flex; flex-direction:column; align-items:flex-end; gap:5px; min-width:0;">
                        <input type="checkbox" id="bone-physics-enabled" aria-label="Enable Simulation" ${settings.enabled ? 'checked' : ''} style="cursor:pointer;">
                        <button type="button" class="bone-physics-enabled-strip ins-button" title="Set Animation Strip for Enable Simulation" style="font-size:10px; white-space:nowrap;">Set Animation Strip${stripCountLabel}</button>
                    </span>
                </div>
                ${settings.enabled ? `<label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">While run anim</span>
                    <span style="display:flex; justify-content:flex-end;"><input type="checkbox" id="bone-physics-while-run-anim" ${settings.whileRunAnim ? 'checked' : ''} style="cursor:pointer;"></span>
                </label>` : ''}
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Effect</span>
                    <select id="bone-physics-preset" class="ins-input" style="width:100%; min-width:0; box-sizing:border-box;">
                        <option value="hair" ${settings.preset === 'hair' ? 'selected' : ''}>Hair</option>
                        <option value="cloth" ${settings.preset === 'cloth' ? 'selected' : ''}>Cloth</option>
                        <option value="spring" ${settings.preset === 'spring' ? 'selected' : ''}>Spring</option>
                        <option value="silk" ${settings.preset === 'silk' ? 'selected' : ''}>Silk</option>
                        <option value="weightless" ${settings.preset === 'weightless' ? 'selected' : ''}>Weightless</option>
                        <option value="jelly" ${settings.preset === 'jelly' ? 'selected' : ''}>Jelly</option>
                        <option value="rubber" ${settings.preset === 'rubber' ? 'selected' : ''}>Rubber</option>
                    </select>
                </label>
                ${numberField('Child Levels', 'childDepth', settings.childDepth, 0, 32, 1, 'Number of child-bone levels that inherit this effect. 0 affects only the selected bone.')}
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Simulation Rate</span>
                    <select id="bone-physics-simulation-rate" class="ins-input" style="width:100%; min-width:0; box-sizing:border-box;">
                        <option value="default" ${settings.simulationRate === 'default' ? 'selected' : ''}>Default (Every Frame)</option>
                        <option value="30" ${settings.simulationRate === '30' ? 'selected' : ''}>30 FPS</option>
                        <option value="60" ${settings.simulationRate === '60' ? 'selected' : ''}>60 FPS</option>
                        <option value="120" ${settings.simulationRate === '120' ? 'selected' : ''}>120 FPS</option>
                        <option value="custom" ${settings.simulationRate === 'custom' ? 'selected' : ''}>Custom</option>
                    </select>
                </label>
                ${settings.simulationRate === 'custom' ? numberField('Custom FPS', 'customSimulationFPS', settings.customSimulationFPS, 15, 240, 1) : ''}
                <div style="height:1px; background:var(--editor-border); margin:3px 0 1px;"></div>
                <div style="font-size:9px; font-weight:700; color:var(--editor-accent); text-transform:uppercase; letter-spacing:.06em;">Motion</div>
                ${numberField('Intensity', 'intensity', settings.intensity, 0, 1, 0.01, 'How strongly the simulated rotation affects the animated pose.')}
                ${numberField('Stiffness', 'stiffness', settings.stiffness, 0, 1, 0.01, 'How quickly bones return to their animated pose.')}
                ${numberField('Damping', 'damping', settings.damping, 0, 1, 0.01, 'How quickly oscillation loses energy.')}
                ${numberField('Weight', 'weight', settings.weight, 0, 2, 0.01, 'Downward weight applied to the simulated bone tips.')}
                ${numberField('Max Angle', 'maxAngle', settings.maxAngle, 0, 180, 1, 'Maximum angular deviation from the animated pose.')}
            </div>`;
        const definition = BONE_CONSTRAINT_DEFINITIONS.find((entry) => entry.type === 'bonePhysics');
        return buildBoneConstraintSection(definition, content, `bonePhysics:${boneName}`, definition.sectionKey, orderIndex, orderCount);
    }

    function buildBoneIKInspectorContent(obj, orderIndex = 0, orderCount = 1) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        if (!owner || !boneName) return '';

        const settings = findEditorBoneIKSettings(owner, boneName) || {
            enabled: false,
            parentDepth: 2,
            referenceBoneName: '',
            poleOffset: { x: 0, y: 0, z: 0.45 },
            poleAngle: 0,
            targetHandleSize: 1,
            preserveRootRoll: true,
            isolateRootRoll: false
        };
        const poleOffset = settings.poleOffset || { x: 0, y: 0, z: 0.45 };
        const boneNames = [];
        owner.mesh?.traverse?.((node) => {
            const name = String(node?.name || '').trim();
            if (node?.isBone === true && name && !boneNames.includes(name)) boneNames.push(name);
        });
        const referenceOptions = [
            `<option value="" ${settings.referenceBoneName ? '' : 'selected'}>Armature / Object</option>`,
            ...boneNames.map((name) => `<option value="${escapeHtml(name)}" ${settings.referenceBoneName === name ? 'selected' : ''}>${escapeHtml(name)}</option>`)
        ].join('');
        const vectorField = (axis, value) => `
            <label style="display:flex; align-items:center; gap:3px; min-width:0; flex:1;">
                <span style="font-size:9px; font-weight:700; color:var(--editor-text-muted); text-transform:uppercase;">${axis}</span>
                <input type="number" class="bone-ik-pole-offset ins-input" data-axis="${axis}" value="${Number(value) || 0}" step="0.05" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
            </label>`;
        const content = `
            <div id="bone-ik-panel" data-bone-name="${escapeHtml(boneName)}" style="display:flex; flex-direction:column; gap:8px; min-width:0;">
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Enable IK</span>
                    <span style="display:flex; flex-direction:column; align-items:flex-end; gap:5px; min-width:0;">
                        <input type="checkbox" id="bone-ik-enabled" aria-label="Enable IK" ${settings.enabled ? 'checked' : ''} style="cursor:pointer;">
                        <button type="button" class="bone-ik-enabled-strip ins-button" title="Set Animation Strip for Enable IK" style="font-size:10px; white-space:nowrap;">Set Animation Strip</button>
                    </span>
                </div>
                <label title="Number of parent-bone levels affected above this IK controller." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Parent Levels</span>
                    <input type="number" id="bone-ik-parent-depth" class="ins-input" value="${settings.parentDepth}" min="1" max="32" step="1" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
                </label>
                <label title="Bone used as the local reference for both IK handles." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Handle Root</span>
                    <select id="bone-ik-reference-bone" class="ins-input" style="width:100%; min-width:0; box-sizing:border-box;">${referenceOptions}</select>
                </label>
                <div title="Initial pole position relative to the chain midpoint, in editor units: X is lateral, Y follows the chain, and Z follows the natural bend direction." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Pole Offset</span>
                    <span style="display:flex; gap:5px; min-width:0;">${vectorField('x', poleOffset.x)}${vectorField('y', poleOffset.y)}${vectorField('z', poleOffset.z)}</span>
                </div>
                <label title="Relative roll around the root-to-effector axis. Use this to choose the plane in which the limb bends." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Pole Angle</span>
                    <span style="display:flex; align-items:center; gap:5px; min-width:0;">
                        <input type="number" id="bone-ik-pole-angle" class="ins-input" value="${Number(settings.poleAngle) || 0}" min="-180" max="180" step="1" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
                        <span style="font-size:10px; color:var(--editor-text-muted);">°</span>
                    </span>
                </label>
                <label title="Visual size of the billboard ring at the IK extremity." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">End Handle Size</span>
                    <input type="number" id="bone-ik-target-handle-size" class="ins-input" value="${Number(settings.targetHandleSize) || 1}" min="0.1" max="5" step="0.05" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
                </label>
                <label title="Preserve the root-most affected bone's roll while allowing its swing. Descendant bones absorb the IK correction." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Preserve Root Roll</span>
                    <span style="display:flex; justify-content:flex-end; min-width:0;">
                        <input type="checkbox" id="bone-ik-preserve-root-roll" ${settings.preserveRootRoll ? 'checked' : ''} style="cursor:pointer;">
                    </span>
                </label>
                <label title="Prevent manual root roll from propagating into the first child and the remaining descendant chain." style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Isolate Root Roll</span>
                    <span style="display:flex; justify-content:flex-end; min-width:0;">
                        <input type="checkbox" id="bone-ik-isolate-root-roll" ${settings.isolateRootRoll ? 'checked' : ''} style="cursor:pointer;">
                    </span>
                </label>
            </div>`;
        const definition = BONE_CONSTRAINT_DEFINITIONS.find((entry) => entry.type === 'inverseKinematics');
        return buildBoneConstraintSection(definition, content, `inverseKinematics:${boneName}`, definition.sectionKey, orderIndex, orderCount);
    }

    function buildBoneChildOfInspectorContent(obj, settings, index, orderIndex = 0, orderCount = 1) {
        const boneName = String(obj?.name || '').trim();
        const isSelfTarget = String(settings.targetObjectId || '') === String(obj?.parent?.uuid || '');
        const targetLabel = isSelfTarget
            ? `${obj.parent.name || 'Armature'} (Self)`
            : settings.targetObjectName || (settings.targetObjectId ? 'Missing Object' : 'None');
        const allObjects = [];
        const visit = (entry) => {
            if (!entry || allObjects.includes(entry)) return;
            allObjects.push(entry);
            (Array.isArray(entry.children) ? entry.children : []).forEach(visit);
        };
        (Array.isArray(getEngine()?.gameObjects) ? getEngine().gameObjects : []).forEach(visit);
        const targetObject = allObjects.find((entry) => (
            String(entry?.uuid || entry?.id || '') === String(settings.targetObjectId || '')
        ));
        const targetBoneNames = [];
        targetObject?.mesh?.traverse?.((node) => {
            const name = String(node?.name || '').trim();
            if (node?.isBone === true && name && !targetBoneNames.includes(name)) targetBoneNames.push(name);
        });
        const targetBoneOptions = [
            `<option value="" ${settings.targetBoneName ? '' : 'selected'}>Object Transform</option>`,
            ...targetBoneNames.map((name) => `<option value="${escapeHtml(name)}" ${settings.targetBoneName === name ? 'selected' : ''}>${escapeHtml(name)}</option>`)
        ].join('');
        const content = `
            <div class="bone-child-of-panel" data-bone-name="${escapeHtml(boneName)}" data-constraint-id="${escapeHtml(settings.id)}" style="display:flex; flex-direction:column; gap:8px; min-width:0;">
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Enabled</span>
                    <span style="display:flex; flex-direction:column; align-items:flex-end; gap:5px; min-width:0;">
                        <input type="checkbox" class="bone-child-of-enabled" aria-label="Enable Child Of" ${settings.enabled ? 'checked' : ''} style="cursor:pointer;">
                        <button type="button" class="bone-child-of-enabled-strip ins-button" title="Set Animation Strip for Child Of enabled state" style="font-size:10px; white-space:nowrap;">Set Animation Strip</button>
                    </span>
                </div>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Direction</span>
                    <select class="bone-child-of-direction ins-input" style="width:100%; min-width:0; box-sizing:border-box;">
                        <option value="ownerFollowsTarget" ${settings.direction === 'ownerFollowsTarget' ? 'selected' : ''}>Target controls Owner</option>
                        <option value="targetFollowsOwner" ${settings.direction === 'targetFollowsOwner' ? 'selected' : ''}>Owner controls Target</option>
                    </select>
                </label>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Owner Element</span>
                    <select class="bone-child-of-affect ins-input" style="width:100%; min-width:0; box-sizing:border-box;">
                        <option value="auto" ${settings.affect === 'auto' ? 'selected' : ''}>Auto (IK Handler / Bone)</option>
                        <option value="bone" ${settings.affect === 'bone' ? 'selected' : ''}>Bone</option>
                        <option value="ikTarget" ${settings.affect === 'ikTarget' ? 'selected' : ''}>IK Target Handler</option>
                    </select>
                </label>
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Parent Target</span>
                    <span style="display:flex; gap:4px; min-width:0;">
                        <input type="text" class="bone-child-of-target ins-input" value="${escapeHtml(targetLabel)}" readonly title="${escapeHtml(settings.targetObjectId)}" style="width:100%; min-width:0; box-sizing:border-box;">
                        <button type="button" class="bone-child-of-target-eyedrop ins-button" title="Pick object from viewport (Esc to cancel)" aria-label="Pick Parent Target from viewport" style="flex:0 0 auto; width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;"><span style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask-image:url('engine/editor/ui/icons/eyedropper.svg'); mask-image:url('engine/editor/ui/icons/eyedropper.svg'); -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain;"></span></button>
                        <button type="button" class="bone-child-of-target-pick ins-button" title="Choose object from list" style="flex:0 0 auto;">...</button>
                        <button type="button" class="bone-child-of-target-clear ins-button" title="Clear target" style="flex:0 0 auto;">&times;</button>
                    </span>
                </div>
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Target Bone</span>
                    <select class="bone-child-of-target-bone ins-input" ${targetObject ? '' : 'disabled'} style="width:100%; min-width:0; box-sizing:border-box;">${targetBoneOptions}</select>
                </div>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Influence</span>
                    <input type="number" class="bone-child-of-influence ins-input" value="${Number(settings.influence)}" min="0" max="1" step="0.01" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
                </label>
                <div style="display:flex; gap:5px;">
                    <button type="button" class="bone-child-of-set-inverse ins-button" style="flex:1;">Set Inverse</button>
                    <button type="button" class="bone-child-of-clear-inverse ins-button" style="flex:1;">Clear Inverse</button>
                </div>
            </div>`;
        const definition = BONE_CONSTRAINT_DEFINITIONS.find((entry) => entry.type === 'childOf');
        return buildBoneConstraintSection(
            definition,
            content,
            settings.id,
            `${definition.sectionKey}:${settings.id}:${index}`,
            orderIndex,
            orderCount
        );
    }

    function buildBoneDampedTrackInspectorContent(obj, settings, index, orderIndex = 0, orderCount = 1) {
        const boneName = String(obj?.name || '').trim();
        const isSelfTarget = String(settings.targetObjectId || '') === String(obj?.parent?.uuid || '');
        const targetLabel = isSelfTarget
            ? `${obj.parent.name || 'Armature'} (Self)`
            : settings.targetObjectName || (settings.targetObjectId ? 'Missing Object' : 'None');
        const allObjects = [];
        const visit = (entry) => {
            if (!entry || allObjects.includes(entry)) return;
            allObjects.push(entry);
            (Array.isArray(entry.children) ? entry.children : []).forEach(visit);
        };
        (Array.isArray(getEngine()?.gameObjects) ? getEngine().gameObjects : []).forEach(visit);
        const targetObject = allObjects.find((entry) => String(entry?.uuid || entry?.id || '') === String(settings.targetObjectId || ''));
        const targetBoneNames = [];
        targetObject?.mesh?.traverse?.((node) => {
            const name = String(node?.name || '').trim();
            if (node?.isBone === true && name && !targetBoneNames.includes(name)) targetBoneNames.push(name);
        });
        const targetBoneOptions = [
            `<option value="" ${settings.targetBoneName ? '' : 'selected'}>Object Transform</option>`,
            ...targetBoneNames.map((name) => `<option value="${escapeHtml(name)}" ${settings.targetBoneName === name ? 'selected' : ''}>${escapeHtml(name)}</option>`)
        ].join('');
        const axes = ['X', 'Y', 'Z', '-X', '-Y', '-Z'];
        const axisOptions = axes.map((axis) => `<option value="${axis}" ${settings.trackAxis === axis ? 'selected' : ''}>${axis}</option>`).join('');
        const content = `
            <div class="bone-damped-track-panel" data-bone-name="${escapeHtml(boneName)}" data-constraint-id="${escapeHtml(settings.id)}" style="display:flex; flex-direction:column; gap:8px; min-width:0;">
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Enabled</span>
                    <span style="display:flex; flex-direction:column; align-items:flex-end; gap:5px; min-width:0;">
                        <input type="checkbox" class="bone-damped-track-enabled" aria-label="Enable Damped Track" ${settings.enabled ? 'checked' : ''} style="cursor:pointer;">
                        <button type="button" class="bone-damped-track-enabled-strip ins-button" title="Set Animation Strip for Damped Track enabled state" style="font-size:10px; white-space:nowrap;">Set Animation Strip</button>
                    </span>
                </div>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Direction</span>
                    <select class="bone-damped-track-direction ins-input" style="width:100%; min-width:0; box-sizing:border-box;">
                        <option value="ownerFollowsTarget" ${settings.direction === 'ownerFollowsTarget' ? 'selected' : ''}>Target controls Owner</option>
                        <option value="targetFollowsOwner" ${settings.direction === 'targetFollowsOwner' ? 'selected' : ''}>Owner controls Target</option>
                    </select>
                </label>
                <div style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Target</span>
                    <span style="display:flex; gap:4px; min-width:0;">
                        <input type="text" class="bone-damped-track-target ins-input" value="${escapeHtml(targetLabel)}" readonly title="${escapeHtml(settings.targetObjectId)}" style="width:100%; min-width:0; box-sizing:border-box;">
                        <button type="button" class="bone-damped-track-target-eyedrop ins-button" title="Pick object from viewport (Esc to cancel)" aria-label="Pick Damped Track target from viewport" style="flex:0 0 auto; width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;"><span style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask-image:url('engine/editor/ui/icons/eyedropper.svg'); mask-image:url('engine/editor/ui/icons/eyedropper.svg'); -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain;"></span></button>
                        <button type="button" class="bone-damped-track-target-pick ins-button" title="Choose object from list" style="flex:0 0 auto;">...</button>
                        <button type="button" class="bone-damped-track-target-clear ins-button" title="Clear target" style="flex:0 0 auto;">&times;</button>
                    </span>
                </div>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Target Bone</span>
                    <select class="bone-damped-track-target-bone ins-input" ${targetObject ? '' : 'disabled'} style="width:100%; min-width:0; box-sizing:border-box;">${targetBoneOptions}</select>
                </label>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Track Axis</span>
                    <select class="bone-damped-track-axis ins-input" style="width:100%; min-width:0; box-sizing:border-box;">${axisOptions}</select>
                </label>
                <label style="display:grid; grid-template-columns:minmax(110px, 42%) minmax(0, 1fr); align-items:center; gap:10px; min-width:0;">
                    <span style="font-size:11px; color:var(--editor-text-soft); white-space:nowrap;">Influence</span>
                    <input type="number" class="bone-damped-track-influence ins-input" value="${Number(settings.influence)}" min="0" max="1" step="0.01" style="width:100%; min-width:0; box-sizing:border-box; text-align:right;">
                </label>
            </div>`;
        const definition = BONE_CONSTRAINT_DEFINITIONS.find((entry) => entry.type === 'dampedTrack');
        return buildBoneConstraintSection(definition, content, settings.id, `${definition.sectionKey}:${settings.id}:${index}`, orderIndex, orderCount);
    }

    function buildLogicInspectorContent(obj) {
        if (!obj) return '';
        if (obj.isVirtual === true && obj.type === 'Bone') {
            const owner = obj.parent;
            const boneName = String(obj.name || '').trim();
            const hasIK = !!findEditorBoneIKSettings(owner, boneName);
            const hasBonePhysics = !!findBonePhysicsSettings(owner, boneName);
            const virtualBones = (owner?.virtualBones || []).filter((item) => item.boneName === boneName);
            const childOfSettings = getEditorBoneChildOfSettings(owner, boneName);
            const dampedTrackSettings = getEditorBoneDampedTrackSettings(owner, boneName);
            const activeTypes = new Set([
                ...(hasIK ? ['inverseKinematics'] : []),
                ...(childOfSettings.length ? ['childOf'] : []),
                ...(dampedTrackSettings.length ? ['dampedTrack'] : []),
                ...(hasBonePhysics ? ['bonePhysics'] : []),
                ...(virtualBones.length ? ['virtualBone'] : [])
            ]);
            const ordered = getOrderedBoneConstraints(owner, boneName);
            const constraints = ordered.map((entry, orderIndex) => {
                if (entry.type === 'inverseKinematics') return buildBoneIKInspectorContent(obj, orderIndex, ordered.length);
                if (entry.type === 'bonePhysics') return buildBonePhysicsInspectorContent(obj, orderIndex, ordered.length);
                if (entry.type === 'virtualBone') {
                    const setting = virtualBones.find((item) => item.id === entry.id);
                    if (!setting) return '';
                    const definition = BONE_CONSTRAINT_DEFINITIONS.find((item) => item.type === 'virtualBone');
                    const content = `<div style="padding:8px 10px; font-size:11px;">Bone: <strong>${escapeHtml(setting.name)}</strong><br><span style="color:var(--editor-text-soft);">Select this bone in the Outliner to animate or parent objects to it.</span></div>`;
                    return buildBoneConstraintSection(definition, content, setting.id, `virtualBone:${setting.id}`, orderIndex, ordered.length);
                }
                if (entry.type === 'childOf') {
                    const index = childOfSettings.findIndex((item) => item.id === entry.id);
                    return buildBoneChildOfInspectorContent(obj, childOfSettings[index], index, orderIndex, ordered.length);
                }
                const index = dampedTrackSettings.findIndex((item) => item.id === entry.id);
                return buildBoneDampedTrackInspectorContent(obj, dampedTrackSettings[index], index, orderIndex, ordered.length);
            }).join('');
            const emptyState = activeTypes.size === 0
                ? '<div class="bone-constraint-empty">No constraints added to this bone.</div>'
                : '';
            return `${buildBoneConstraintPicker(activeTypes)}${emptyState}${constraints}`;
        }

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
            const logics = obj.scripts ? obj.scripts
                .map((script, scriptIndex) => ({ script, scriptIndex }))
                .filter(({ script }) => script.path.toLowerCase().endsWith('.logic')) : [];
            const logicsContent = `
                <div style="padding: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color:var(--editor-accent); font-size:10px; font-weight:bold; text-transform:uppercase;">Attached Logics</span>
                        <button class="gc-btn-small" onclick="uiShowLogicPicker('${obj.uuid}')" style="font-size: 10px; padding: 2px 8px; background:var(--editor-border-strong);">+ Add</button>
                    </div>
                    <div id="inspector-logics-list" style="display: flex; flex-direction: column; gap: 4px;">
                        ${logics.length > 0 ? logics.map(({ script, scriptIndex }) => `
                            <div style="display: flex; align-items: center; background: var(--editor-bg-elevated); padding: 4px 6px; border:1px solid var(--editor-border); border-radius: 3px;">
                                <input type="checkbox" ${script.enabled ? 'checked' : ''} class="ins-checkbox" onchange="uiToggleScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex})">
                                <span style="font-size: 11px; color: #bbb; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: 6px;" title="${script.path}">
                                    ${script.path.split('/').pop()}
                                </span>
                                <div style="display:flex; align-items:center; gap:4px; margin-left:6px;">
                                    <button class="gc-btn-small" onclick="uiRemoveScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex})" style="font-size: 10px; padding: 1px 6px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);">Unlink</button>
                                    <button class="gc-btn-small" onclick="uiEditScript('${script.path.replace(/'/g, "\\'")}', '${String(script.assetId || '').replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 8px;">Edit</button>
                                </div>
                            </div>
                        `).join('') : '<div style="color: var(--editor-border-strong); font-size: 11px; font-style: italic; padding:4px;">None</div>'}
                    </div>
                </div>
            `;
            html += createInspectorSection('Logics', logicsContent, 'logics');

            const scripts = obj.scripts ? obj.scripts.map((script, scriptIndex) => ({ script, scriptIndex })).filter(({ script }) => {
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
                        ${scripts.length > 0 ? scripts.map(({ script, scriptIndex }) => `
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:5px; background:var(--editor-bg-elevated); padding:5px 6px; border:1px solid var(--editor-border); border-radius:3px;">
                                <input type="checkbox" ${script.enabled ? 'checked' : ''} class="ins-checkbox" onchange="uiToggleScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex})">
                                <span style="font-size: 11px; color: #bbb; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: 6px;" title="${script.path}">
                                    ${script.path.split('/').pop()}${script.path.toLowerCase().endsWith('.py') ? ' · Python' : ''}
                                </span>
                                <div style="display:flex; align-items:center; gap:4px; margin-left:6px;">
                                    <button class="gc-btn-small" onclick="uiRemoveScript('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex})" style="font-size: 10px; padding: 1px 6px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);">Unlink</button>
                                    <button class="gc-btn-small" onclick="uiEditScript('${script.path.replace(/'/g, "\\'")}', '${String(script.assetId || '').replace(/'/g, "\\'")}')" style="font-size: 10px; padding: 1px 8px;">Edit</button>
                                </div>
                                <div style="display:grid; grid-template-columns:minmax(0, 1fr) 92px; gap:5px; flex-basis:100%;">
                                    <select class="go-script-function-picker" title="Function to execute. Leave empty to run the entire script." data-loaded="false"
                                        onpointerenter="if(this.dataset.loaded!=='true') uiPopulateScriptFunctionPicker(this, '${script.path.replace(/'/g, "\\'")}', '${normalizeScriptFunctionName(script.functionName)}')"
                                        onfocus="if(this.dataset.loaded!=='true') uiPopulateScriptFunctionPicker(this, '${script.path.replace(/'/g, "\\'")}', '${normalizeScriptFunctionName(script.functionName)}')"
                                        onchange="uiSetScriptFunction('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex}, this.value); this.nextElementSibling.disabled=!this.value;">
                                        <option value="">Entire script</option>
                                        ${normalizeScriptFunctionName(script.functionName) ? `<option value="${normalizeScriptFunctionName(script.functionName)}" selected>${normalizeScriptFunctionName(script.functionName)}</option>` : ''}
                                    </select>
                                    <select class="go-script-execution-picker" title="When the selected function runs" onchange="uiSetScriptExecutionMode('${obj.uuid}', '${script.path.replace(/'/g, "\\'")}', ${scriptIndex}, this.value)" ${normalizeScriptFunctionName(script.functionName) ? '' : 'disabled'}>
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
        buildBonePhysicsInspectorContent,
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
