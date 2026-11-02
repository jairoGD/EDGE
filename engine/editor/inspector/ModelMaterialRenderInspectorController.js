import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function modelHasBones(modelRoot) {
    if (!modelRoot || typeof modelRoot.traverse !== 'function') return false;
    let hasBones = false;
    modelRoot.traverse((node) => {
        if (node?.isBone === true) hasBones = true;
    });
    return hasBones;
}

export function createModelMaterialRenderInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__modelMaterialRenderInspectorController) return windowRef.__modelMaterialRenderInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getCachedModelList = () => (typeof options.getCachedModelList === 'function' ? options.getCachedModelList() : windowRef.cachedModelList || []);

    function buildModelMaterialRenderInspectorState(obj, engine) {
        if (!obj || obj.type !== 'GameObject' || !engine) {
            return { modelSectionHtml: '', materialSlotsContent: '', activeMaterialPath: null };
        }

        const createInspectorSection = getCreateInspectorSection();
        const cachedModelList = getCachedModelList();

        const modelDisplayName = obj.meshPath
            ? (cachedModelList.find((entry) => entry.path === obj.meshPath)?.name || obj.meshPath.split('/').pop())
            : 'Default Cube';
        const escapeHtml = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const meshEntries = typeof obj.getMeshes === 'function'
            ? obj.getMeshes()
            : (typeof engine.logic?.getMeshes === 'function' ? engine.logic.getMeshes(obj) : []);
        const hasBones = modelHasBones(obj.mesh);
        const blendShapeNames = Object.keys(obj.blendShape || {});
        const blendShapeContent = blendShapeNames.length
            ? blendShapeNames.map((name) => {
                const weight = Number(obj.blendShape[name]) || 0;
                return `<div style="padding:5px 6px; border-bottom:1px solid var(--editor-border);">
                    <div style="display:flex; justify-content:space-between; gap:8px; font-size:11px;">
                        <span title="${escapeHtml(name)}" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(name)}</span>
                        <span class="inspector-blend-shape-value">${weight.toFixed(2)}</span>
                    </div>
                    <input type="range" class="inspector-blend-shape-slider" data-object-uuid="${escapeHtml(obj.uuid)}" data-shape-name="${escapeHtml(name)}" min="0" max="1" step="0.01" value="${Math.max(0, Math.min(1, weight))}" style="width:100%; margin:3px 0 0;">
                </div>`;
            }).join('')
            : '<div style="padding:6px; color:var(--editor-text-soft); font-size:11px;">No blend shapes loaded.</div>';
        const isPrimitive = /^engine\/editor\/basicGeometry\/(Cube|Sphere|Cylinder|Capsule|Plane)\.model$/i
            .test(String(obj.meshPath || '').replace(/\\/g, '/'));
        const isEditingMesh = windowRef.__meshEditController?.isEditing(obj) === true;
        const meshListContent = meshEntries.length > 0
            ? meshEntries.map((mesh) => {
                const meshName = String(mesh.name || `Mesh ${Number(mesh.index || 0) + 1}`);
                const meshReference = String(mesh.uuid || meshName);
                const visible = mesh.visible !== false;
                const visibilityIcon = visible ? 'show.svg' : 'hide.svg';
                const visibilityTitle = visible ? 'Mesh visible (click to hide)' : 'Mesh hidden (click to show)';
                return `
                    <div style="display:flex; align-items:center; gap:6px; min-width:0; padding:4px 6px; border-bottom:1px solid var(--editor-border);">
                        <button type="button" class="gc-btn-small inspector-model-mesh-visible" data-mesh-reference="${escapeHtml(meshReference)}" data-mesh-visible="${visible}" title="${visibilityTitle}" style="width:22px; height:22px; padding:0; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <span class="inspector-model-mesh-visibility-icon" style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask:url('engine/editor/ui/icons/${visibilityIcon}') center / contain no-repeat; mask:url('engine/editor/ui/icons/${visibilityIcon}') center / contain no-repeat;"></span>
                        </button>
                        <span class="inspector-model-mesh-name" title="${escapeHtml(meshName)}" style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:11px; color:${visible ? 'var(--editor-text)' : 'var(--editor-text-muted)'};">${escapeHtml(meshName)}</span>
                        <button type="button" class="gc-btn-small inspector-model-mesh-copy" data-mesh-name="${escapeHtml(meshName)}" title="Copy mesh name" style="width:22px; height:22px; padding:0; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <span style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask:url('engine/editor/ui/icons/copy.svg') center / contain no-repeat; mask:url('engine/editor/ui/icons/copy.svg') center / contain no-repeat;"></span>
                        </button>
                    </div>
                `;
            }).join('')
            : '<div style="padding:6px; color:var(--editor-text-soft); font-size:11px;">No renderable meshes loaded.</div>';

        const modelContent = `
            <div style="margin-bottom: 12px;">
                <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Mesh (.model)</label>
                <div style="display: flex; gap: 5px;">
                    <div onclick="uiShowModelPicker('${obj.uuid}', this)"
                         style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px; cursor: pointer; display: flex; align-items: center; justify-content: space-between;">
                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${modelDisplayName}
                        </span>
                        <span style="font-size: 10px; color: var(--editor-text-soft);">v</span>
                    </div>
                    <button class="gc-btn-small" onclick="window.updateModelList().then(refreshInspector)" title="Refresh Model List" style="font-size: 10px;">?</button>
                </div>
                <div style="display: flex; gap: 8px; align-items: center; margin-top: 10px;">
                    <label style="font-size: 11px; color:var(--editor-text-soft); min-width: 35px;">Invisible</label>
                    <input type="checkbox" id="inspector-model-invisible" ${obj.runtimeInvisible ? 'checked' : ''} style="cursor: pointer;" title="Set Visibility Ingame">
                </div>
                <div style="display: flex; gap: 8px; align-items: center; margin-top: 8px;">
                    <label style="font-size: 11px; color:${hasBones ? 'var(--editor-text-soft)' : 'var(--editor-text-muted)'}; min-width: 70px;">Show bones</label>
                    <input type="checkbox" id="inspector-model-show-bones" ${obj.editorShowBones ? 'checked' : ''} ${hasBones ? '' : 'disabled'} style="cursor: ${hasBones ? 'pointer' : 'not-allowed'};" title="${hasBones ? 'Show the model skeleton in the 3D View' : 'This model has no bones'}">
                </div>
                <div style="margin-top:12px;">
                    <button type="button" id="inspector-model-mesh-list-toggle" aria-expanded="false" style="width:100%; display:flex; align-items:center; gap:6px; padding:0; margin:0 0 4px; border:0; background:transparent; color:var(--editor-text-soft); font-size:11px; cursor:pointer; text-align:left;">
                        <span id="inspector-model-mesh-list-arrow" style="font-size:10px;">&#9654;</span>
                        <span>Meshes (${meshEntries.length})</span>
                    </button>
                    <div id="inspector-model-mesh-list" style="display:none; background:var(--editor-surface-1); border:1px solid var(--editor-border-strong); max-height:180px; overflow-y:auto;">
                        ${meshListContent}
                    </div>
                </div>
                <div style="margin-top:8px;">
                    <button type="button" id="inspector-blend-shape-list-toggle" aria-expanded="false" style="width:100%; display:flex; align-items:center; gap:6px; padding:0; margin:0 0 4px; border:0; background:transparent; color:var(--editor-text-soft); font-size:11px; cursor:pointer; text-align:left;">
                        <span id="inspector-blend-shape-list-arrow" style="font-size:10px;">&#9654;</span>
                        <span>Blend Shapes (${blendShapeNames.length})</span>
                    </button>
                    <div id="inspector-blend-shape-list" style="display:none; background:var(--editor-surface-1); border:1px solid var(--editor-border-strong); max-height:180px; overflow-y:auto;">
                        ${blendShapeContent}
                    </div>
                </div>
                ${isPrimitive ? `<div style="display:flex; gap:6px; margin-top:10px;">
                    <button type="button" class="gc-btn-small" id="inspector-edit-mesh" onclick="window.uiEditMesh('${escapeHtml(obj.uuid)}')" style="flex:1; padding:7px;">${isEditingMesh ? 'Finish editing mesh' : 'Edit mesh'}</button>
                    <button type="button" class="gc-btn-small" id="inspector-edit-uv" onclick="window.uiEditUV('${escapeHtml(obj.uuid)}')" style="flex:1; padding:7px;">Edit UV</button>
                </div>` : ''}
            </div>
        `;

        const slots = (obj.materialSlots && obj.materialSlots.length > 0) ? obj.materialSlots : [];
        const activeIndex = (obj.activeMaterialSlotIndex !== undefined) ? obj.activeMaterialSlotIndex : 0;
        const slotNames = obj.materialSlotNames || [];

        let materialSlotsContent = `
            <div style="margin-bottom: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Slots</label>
                </div>
                <div style="background: var(--editor-surface-1); border: 1px solid var(--editor-border-strong); max-height: 100px; overflow-y: auto; margin-bottom: 6px;">
        `;

        slots.forEach((matPath, index) => {
            const slotDisplayName = slotNames[index] || `Slot ${index}`;
            const matFileName = matPath ? matPath.split('/').pop() : '(Empty)';
            let slotColorHex = '#555';

            if (matPath) {
                const absPath = engine.absolutizePath(matPath);
                const cachedMat = engine.materialCache.get(absPath);
                if (cachedMat && cachedMat.color) {
                    slotColorHex = '#' + cachedMat.color.getHexString();
                }
            }

            const isActive = index === activeIndex;
            materialSlotsContent += `
                <div onclick="uiSelectMaterialSlot('${obj.uuid}', ${index})"
                     style="padding: 4px 6px; font-size: 11px; cursor: pointer; color: ${isActive ? '#fff' : 'var(--editor-text-muted)'}; background: ${isActive ? '#37373d' : 'transparent'}; display: flex; align-items: center; gap: 6px;">
                    <div style="width: 12px; height: 12px; background: ${slotColorHex}; border-radius: 50%; border: 1px solid var(--editor-border); flex-shrink:0; box-shadow: inset 0 0 2px rgba(0,0,0,0.5);"></div>
                    <div style="flex: 1; overflow: hidden; display: flex; flex-direction: column;">
                        <span style="font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${slotDisplayName}</span>
                        <span style="font-size: 9px; opacity: 0.6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${matFileName}</span>
                    </div>
                    ${isPrimitive && index > 0 ? `<button type="button" class="gc-btn-small" title="Delete material slot" aria-label="Delete material slot ${index}" onclick="event.stopPropagation(); uiRemoveMaterialSlot('${escapeHtml(obj.uuid)}', ${index})" style="flex-shrink:0; width:22px; height:22px; padding:0; font-size:16px; line-height:1;">&times;</button>` : ''}
                </div>
            `;
        });

        materialSlotsContent += `
                </div>
                <div style="display: flex; gap: 5px;">
                    <div onclick="uiShowMaterialPicker('${obj.uuid}', ${activeIndex}, this)"
                        style="flex: 1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 4px; font-size: 11px; cursor: pointer; display: flex; align-items: center; justify-content: space-between;">
                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${slots[activeIndex] ? slots[activeIndex].split('/').pop() : 'Select Material...'}
                        </span>
                        <span style="font-size: 10px; color: var(--editor-text-soft);">v</span>
                    </div>
                    <button class="gc-btn-small" onclick="uiSetMaterialSlot('${obj.uuid}', ${activeIndex}, null)" title="Clear Slot" style="font-size: 10px;"></button>
                </div>
            </div>
        `;

        return {
            modelSectionHtml: createInspectorSection('Model', modelContent, 'modelMaterial'),
            materialSlotsContent: materialSlotsContent,
            activeMaterialPath: slots[activeIndex] || null
        };
    }

    const controller = {
        buildModelMaterialRenderInspectorState,
        installGlobals() {
            windowRef.buildModelMaterialRenderInspectorState = buildModelMaterialRenderInspectorState;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__modelMaterialRenderInspectorController = controller;
    setEditorContextValue('modelMaterialRenderInspectorController', controller);
    return controller;
}
