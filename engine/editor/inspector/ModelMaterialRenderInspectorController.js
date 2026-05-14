import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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
