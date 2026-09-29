import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createDataInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__dataInspectorController) return windowRef.__dataInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function computeDisplayDimensions(obj, target) {
        const root = obj && obj.mesh
            ? obj.mesh
            : (target && target.isObject3D ? target : null);
        if (!root) return { x: 0, y: 0, z: 0 };

        root.updateMatrixWorld(true);
        const bounds = new THREERef.Box3();
        const tempBounds = new THREERef.Box3();
        let hasBounds = false;

        const includeNode = (node) => {
            if (!node || !node.isMesh || !node.geometry) return;
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            if (!node.geometry.boundingBox) return;
            tempBounds.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
            if (!hasBounds) {
                bounds.copy(tempBounds);
                hasBounds = true;
            } else {
                bounds.union(tempBounds);
            }
        };

        const traverseOwned = (node) => {
            if (!node) return;
            const ownerRef = node.userData ? node.userData.gameObject : null;
            if (ownerRef && obj && ownerRef !== obj) return;
            includeNode(node);
            if (!Array.isArray(node.children)) return;
            for (let i = 0; i < node.children.length; i++) {
                traverseOwned(node.children[i]);
            }
        };

        traverseOwned(root);
        if (!hasBounds) return { x: 0, y: 0, z: 0 };

        const size = new THREERef.Vector3();
        bounds.getSize(size);
        return {
            x: Number(size.x) || 0,
            y: Number(size.y) || 0,
            z: Number(size.z) || 0
        };
    }

    function buildDataInspectorContent({ obj, target, isVirtual = false, isLockedVirtual = false, selectedBones = [] } = {}) {
        if (!obj || !target) return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();
        const dimensions = computeDisplayDimensions(obj, target);
        const renderModeValue = String(obj.editorRenderMode || 'Shaded');
        const supportsRenderMode = obj.type === 'GameObject' || obj.type === 'Text3D' || obj.type === 'Empty' || obj.type === 'PrefabActor' || obj.type === 'Terrain';
        const displayType = obj.type === 'Text3D' ? '3D Text' : obj.type;
        const isBone = isVirtual && obj.type === 'Bone';
        const inspectedBones = isBone
            ? [...new Map(
                [obj, ...(Array.isArray(selectedBones) ? selectedBones : [])]
                    .filter((bone) => bone?.isVirtual === true && bone.type === 'Bone' && bone.parent === obj.parent)
                    .map((bone) => [bone.uuid, bone])
            ).values()]
            : [];
        const boneAppearances = inspectedBones.map((bone) => {
            const override = Array.isArray(bone.parent?.boneShapeOverrides)
                ? (bone.parent.boneShapeOverrides.find((entry) => entry?.boneName === bone.name) || null)
                : null;
            return {
                shape: String(override?.shape || 'STICK').toUpperCase(),
                thickness: Math.max(0.05, Math.min(10, Number(override?.thickness) || 1)),
                length: Math.max(0.05, Math.min(10, Number(override?.length) || 1)),
                offsetX: Number.isFinite(Number(override?.offset?.x)) ? Number(override.offset.x) : 0,
                offsetY: Number.isFinite(Number(override?.offset?.y)) ? Number(override.offset.y) : 0,
                offsetZ: Number.isFinite(Number(override?.offset?.z)) ? Number(override.offset.z) : 0
            };
        });
        const sharedBoneValue = (property) => {
            if (boneAppearances.length === 0) return property === 'shape' ? 'STICK' : property.startsWith('offset') ? 0 : 1;
            const first = boneAppearances[0][property];
            return boneAppearances.every((appearance) => appearance[property] === first) ? first : null;
        };
        const boneShape = sharedBoneValue('shape');
        const boneShapeThickness = sharedBoneValue('thickness');
        const boneShapeLength = sharedBoneValue('length');
        const isMultiBoneSelection = inspectedBones.length > 1;
        const offsetInput = (axis, color) => {
            const value = sharedBoneValue(`offset${axis.toUpperCase()}`);
            return `<label title="Shape offset ${axis.toUpperCase()} in bone-local coordinates" style="display:flex; align-items:center; min-width:0; overflow:hidden; border:1px solid var(--editor-border-strong); background:var(--editor-surface-1);">
                <span style="padding:0 3px; font-size:9px; color:${color};">${axis.toUpperCase()}</span>
                <input type="number" id="inspector-bone-shape-offset-${axis}" value="${value === null ? '' : value.toFixed(2)}" ${value === null ? 'placeholder="Mixed"' : ''} step="0.05" ${boneShape === 'LINE' ? 'disabled' : ''} style="width:100%; min-width:0; border:0; padding:4px 1px; background:transparent; color:var(--editor-text); font-size:10px;">
            </label>`;
        };
        const boneShapeOffsetRow = `<div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
            <label style="font-size:11px; color:var(--editor-text-soft); min-width:45px;">Offset</label>
            <div style="display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; flex:1; min-width:0;">
                ${offsetInput('x', '#ff7272')}${offsetInput('y', '#72d989')}${offsetInput('z', '#77aaff')}
            </div>
        </div>`;

        if (isMultiBoneSelection) {
            const multiBoneGeneralContent = `
                <div style="padding: 0;">
                    <div style="font-size: 10px; color: var(--editor-text-soft); margin-bottom: 10px;">${inspectedBones.length} bones selected</div>
                    <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                        <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 45px;">Shape</label>
                        <select id="inspector-bone-shape" style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px;">
                            ${boneShape === null ? '<option value="" selected disabled>Mixed</option>' : ''}
                            <option value="LINE" ${boneShape === 'LINE' ? 'selected' : ''}>Line</option>
                            <option value="STICK" ${boneShape === 'STICK' ? 'selected' : ''}>Stick</option>
                            <option value="PRISM" ${boneShape === 'PRISM' ? 'selected' : ''}>Bone Prism</option>
                            <option value="SPHERE" ${boneShape === 'SPHERE' ? 'selected' : ''}>Sphere</option>
                            <option value="CUBE" ${boneShape === 'CUBE' ? 'selected' : ''}>Cube</option>
                            <option value="TORUS" ${boneShape === 'TORUS' ? 'selected' : ''}>Torus</option>
                            <option value="CAPSULE" ${boneShape === 'CAPSULE' ? 'selected' : ''}>Capsule</option>
                            <option value="CONE" ${boneShape === 'CONE' ? 'selected' : ''}>Cone</option>
                        </select>
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                        <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 45px;">Size</label>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; flex: 1; min-width: 0;">
                            <label title="Shape thickness multiplier" style="display: flex; align-items: center; min-width: 0; border: 1px solid var(--editor-border-strong); background: var(--editor-surface-1);">
                                <span style="padding: 0 5px; font-size: 9px; color: #ff7272;">T</span>
                                <input type="number" id="inspector-bone-shape-thickness" value="${boneShapeThickness === null ? '' : boneShapeThickness.toFixed(2)}" placeholder="Mixed" min="0.05" max="10" step="0.05" ${boneShape === 'LINE' ? 'disabled' : ''} style="width: 100%; min-width: 0; border: 0; padding: 4px 3px; background: transparent; color: var(--editor-text); font-size: 10px;">
                            </label>
                            <label title="Shape length multiplier" style="display: flex; align-items: center; min-width: 0; border: 1px solid var(--editor-border-strong); background: var(--editor-surface-1);">
                                <span style="padding: 0 5px; font-size: 9px; color: #72d989;">L</span>
                                <input type="number" id="inspector-bone-shape-length" value="${boneShapeLength === null ? '' : boneShapeLength.toFixed(2)}" placeholder="Mixed" min="0.05" max="10" step="0.05" ${boneShape === 'LINE' ? 'disabled' : ''} style="width: 100%; min-width: 0; border: 0; padding: 4px 3px; background: transparent; color: var(--editor-text); font-size: 10px;">
                            </label>
                        </div>
                    </div>
                    ${boneShapeOffsetRow}
                </div>
            `;
            return createInspectorSection('General', multiBoneGeneralContent, 'general');
        }

        const tagBadges = (obj.tags || []).map((tag) => `
            <div class="ins-tag-badge">
                ${tag}
                <span class="ins-tag-remove" onclick="uiRemoveTag('${obj.uuid}', '${tag}')" title="Remove tag">&times;</span>
            </div>
        `).join('');

        const generalContent = `
            <div style="padding: 0;">
                <div style="font-size: 10px; color: var(--editor-text-soft); margin-bottom: 8px;">Type: <span style="color: var(--editor-text-muted);">${displayType}</span></div>
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 35px;">Name</label>
                    <input type="text" id="inspector-name" value="${obj.name}"
                           ${isVirtual ? 'disabled' : ''}
                           style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px;">
                </div>
                ${isBone ? `
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 45px;">Shape</label>
                    <select id="inspector-bone-shape" style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px;">
                        <option value="LINE" ${boneShape === 'LINE' ? 'selected' : ''}>Line</option>
                        <option value="STICK" ${boneShape === 'STICK' ? 'selected' : ''}>Stick</option>
                        <option value="PRISM" ${boneShape === 'PRISM' ? 'selected' : ''}>Bone Prism</option>
                        <option value="SPHERE" ${boneShape === 'SPHERE' ? 'selected' : ''}>Sphere</option>
                        <option value="CUBE" ${boneShape === 'CUBE' ? 'selected' : ''}>Cube</option>
                        <option value="TORUS" ${boneShape === 'TORUS' ? 'selected' : ''}>Torus</option>
                        <option value="CAPSULE" ${boneShape === 'CAPSULE' ? 'selected' : ''}>Capsule</option>
                        <option value="CONE" ${boneShape === 'CONE' ? 'selected' : ''}>Cone</option>
                    </select>
                </div>
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 45px;">Size</label>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; flex: 1; min-width: 0;">
                        <label title="Shape thickness multiplier" style="display: flex; align-items: center; min-width: 0; border: 1px solid var(--editor-border-strong); background: var(--editor-surface-1);">
                            <span style="padding: 0 5px; font-size: 9px; color: #ff7272;">T</span>
                            <input type="number" id="inspector-bone-shape-thickness" value="${boneShapeThickness.toFixed(2)}" min="0.05" max="10" step="0.05" ${boneShape === 'LINE' ? 'disabled' : ''} style="width: 100%; min-width: 0; border: 0; padding: 4px 3px; background: transparent; color: var(--editor-text); font-size: 10px;">
                        </label>
                        <label title="Shape length multiplier" style="display: flex; align-items: center; min-width: 0; border: 1px solid var(--editor-border-strong); background: var(--editor-surface-1);">
                            <span style="padding: 0 5px; font-size: 9px; color: #72d989;">L</span>
                            <input type="number" id="inspector-bone-shape-length" value="${boneShapeLength.toFixed(2)}" min="0.05" max="10" step="0.05" ${boneShape === 'LINE' ? 'disabled' : ''} style="width: 100%; min-width: 0; border: 0; padding: 4px 3px; background: transparent; color: var(--editor-text); font-size: 10px;">
                        </label>
                    </div>
                </div>
                ${boneShapeOffsetRow}
                ` : ''}
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 35px;">Invisible</label>
                    <input type="checkbox" id="inspector-invisible" ${obj.invisible ? 'checked' : ''} style="cursor: pointer;">
                </div>
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 35px;">Lock</label>
                    <input type="checkbox" id="inspector-lock" ${obj.editorUnpickable ? 'checked' : ''} style="cursor: pointer;" title="Restrict viewport selection for this object">
                </div>
                ${supportsRenderMode ? `
                <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 35px;">Draw Type</label>
                    <select id="inspector-render-mode" style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px;">
                        <option value="Shaded" ${renderModeValue === 'Shaded' ? 'selected' : ''}>Shaded</option>
                        <option value="Wire" ${renderModeValue === 'Wire' ? 'selected' : ''}>Wire</option>
                        <option value="Bounds" ${renderModeValue === 'Bounds' ? 'selected' : ''}>Bounds</option>
                    </select>
                </div>
                ` : ''}
                <div style="display: flex; flex-direction: column; gap: 4px;">
                    <div class="ins-tag-header">
                        <label style="font-size: 11px; color:var(--editor-text-soft);">Tags</label>
                        <span class="ins-tag-manage-icon" onclick="uiShowTagManager(this)" title="Manage Project Tags">&#9881;</span>
                    </div>
                    <div class="ins-tag-list" style="margin-bottom: 8px;">
                        ${tagBadges || '<span style="color: var(--editor-border-strong); font-size: 10px; font-style: italic;">No tags</span>'}
                    </div>
                    <div class="ins-tag-add-btn" style="text-align: center; border-style: dashed; opacity: 0.6;"
                         onclick="uiShowTagPicker('${obj.uuid}', this)">
                        + Add Tag
                    </div>
                </div>
            </div>
        `;

        const transformContent = `
            <div style="padding: 0;">
                ${ui.header('Position')}
                <div class="ins-grid-3">
                    ${ui.input('inspector-pos-x', target.position ? target.position.x.toFixed(2) : '0.00', 'number', `step="0.1" ${isLockedVirtual ? 'disabled' : ''} placeholder="X"`)}
                    ${ui.input('inspector-pos-y', target.position ? target.position.y.toFixed(2) : '0.00', 'number', `step="0.1" ${isLockedVirtual ? 'disabled' : ''} placeholder="Y"`)}
                    ${ui.input('inspector-pos-z', target.position ? target.position.z.toFixed(2) : '0.00', 'number', `step="0.1" ${isLockedVirtual ? 'disabled' : ''} placeholder="Z"`)}
                </div>

                ${ui.header('Rotation')}
                <div class="ins-grid-3">
                    ${ui.input('inspector-rot-x', target.rotation ? THREERef.MathUtils.radToDeg(target.rotation.x).toFixed(1) : '0.0', 'number', `step="1" ${isLockedVirtual ? 'disabled' : ''} placeholder="X deg"`)}
                    ${ui.input('inspector-rot-y', target.rotation ? THREERef.MathUtils.radToDeg(target.rotation.y).toFixed(1) : '0.0', 'number', `step="1" ${isLockedVirtual ? 'disabled' : ''} placeholder="Y deg"`)}
                    ${ui.input('inspector-rot-z', target.rotation ? THREERef.MathUtils.radToDeg(target.rotation.z).toFixed(1) : '0.0', 'number', `step="1" ${isLockedVirtual ? 'disabled' : ''} placeholder="Z deg"`)}
                </div>

                ${ui.header('Scale')}
                <div class="ins-grid-3">
                    ${(obj.type === 'Camera' || obj.type === 'GlobalLight' || obj.type === 'DirectionalLight' || isVirtual) ? `
                        ${ui.input('', target.scale ? target.scale.x.toFixed(2) : '1.00', 'number', 'disabled title="Scale is locked"')}
                        ${ui.input('', target.scale ? target.scale.y.toFixed(2) : '1.00', 'number', 'disabled title="Scale is locked"')}
                        ${ui.input('', target.scale ? target.scale.z.toFixed(2) : '1.00', 'number', 'disabled title="Scale is locked"')}
                    ` : `
                        ${ui.input('inspector-scale-x', target.scale ? target.scale.x.toFixed(2) : '1.00', 'number', 'step="0.1" placeholder="X"')}
                        ${ui.input('inspector-scale-y', target.scale ? target.scale.y.toFixed(2) : '1.00', 'number', 'step="0.1" placeholder="Y"')}
                        ${ui.input('inspector-scale-z', target.scale ? target.scale.z.toFixed(2) : '1.00', 'number', 'step="0.1" placeholder="Z"')}
                    `}
                </div>

                ${ui.header('Dimensions')}
                <div class="ins-grid-3">
                    ${ui.input('inspector-dim-x', dimensions.x.toFixed(2), 'number', 'disabled title="Read-only model bounds size (X)"')}
                    ${ui.input('inspector-dim-y', dimensions.y.toFixed(2), 'number', 'disabled title="Read-only model bounds size (Y)"')}
                    ${ui.input('inspector-dim-z', dimensions.z.toFixed(2), 'number', 'disabled title="Read-only model bounds size (Z)"')}
                </div>
            </div>
        `;

        const transformSection = obj.type === 'Terrain'
            ? ''
            : createInspectorSection('Transform', transformContent, 'transform');
        return createInspectorSection('General', generalContent, 'general') + transformSection;
    }

    const controller = {
        buildDataInspectorContent,
        installGlobals() {
            windowRef.buildDataInspectorContent = buildDataInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__dataInspectorController = controller;
    setEditorContextValue('dataInspectorController', controller);
    return controller;
}
