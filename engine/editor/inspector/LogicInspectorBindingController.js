import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    createBonePhysicsPresetSettings,
    removeBonePhysicsSettings,
    upsertBonePhysicsSettings
} from '../../core/BonePhysicsRuntime.js?v=1';
import {
    removeEditorBoneIKSettings,
    upsertEditorBoneIKSettings
} from '../../shared/EditorBoneIK.js?v=10';

export function createLogicInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__logicInspectorBindingController) return windowRef.__logicInspectorBindingController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const normalizePath = (value) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(value);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };

    function bindBonePhysicsControls(obj) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        const panel = document.getElementById('bone-physics-panel');
        if (!owner || !boneName || !panel) return;

        const commit = (patch, refresh = false, refreshTree = false) => {
            if (typeof owner.setBonePhysicsSettings === 'function') {
                owner.setBonePhysicsSettings(boneName, patch);
            } else {
                upsertBonePhysicsSettings(owner, boneName, patch);
                if (typeof owner.resetBonePhysicsRuntime === 'function') owner.resetBonePhysicsRuntime(true);
            }
            markSceneDirty();
            if (refreshTree && typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
            if (refresh) refreshInspector();
        };

        const enabledInput = panel.querySelector('#bone-physics-enabled');
        if (enabledInput) {
            enabledInput.addEventListener('change', () => commit({ enabled: enabledInput.checked }, true, true));
        }

        const presetInput = panel.querySelector('#bone-physics-preset');
        if (presetInput) {
            presetInput.addEventListener('change', () => {
                const currentEnabled = enabledInput ? enabledInput.checked : false;
                const childDepthInput = panel.querySelector('.bone-physics-field[data-key="childDepth"]');
                const childDepth = childDepthInput ? Number(childDepthInput.value) || 0 : 0;
                const presetSettings = createBonePhysicsPresetSettings(presetInput.value, {
                    boneName,
                    enabled: currentEnabled,
                    childDepth
                });
                commit(presetSettings, true);
            });
        }

        panel.querySelectorAll('.bone-physics-field').forEach((input) => {
            input.addEventListener('change', () => {
                const key = String(input.dataset.key || '');
                if (!key) return;
                commit({ [key]: Number(input.value) });
            });
        });
    }

    function bindBoneIKControls(obj) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        const panel = document.getElementById('bone-ik-panel');
        if (!owner || !boneName || !panel) return;

        const commit = (patch, refresh = false) => {
            if (typeof owner.setEditorBoneIKSettings === 'function') {
                owner.setEditorBoneIKSettings(boneName, patch);
            } else {
                upsertEditorBoneIKSettings(owner, boneName, patch);
            }
            windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
            markSceneDirty();
            if (refresh) refreshInspector();
        };

        const enabledInput = panel.querySelector('#bone-ik-enabled');
        enabledInput?.addEventListener('change', () => {
            if (typeof windowRef.editorIKController?.setConstraintEnabled === 'function') {
                windowRef.editorIKController.setConstraintEnabled(owner, boneName, enabledInput.checked);
                markSceneDirty();
                refreshInspector();
                return;
            }
            commit({ enabled: enabledInput.checked }, true);
        });

        const parentDepthInput = panel.querySelector('#bone-ik-parent-depth');
        parentDepthInput?.addEventListener('change', () => {
            commit({ parentDepth: Number(parentDepthInput.value) || 1 });
        });

        const referenceBoneInput = panel.querySelector('#bone-ik-reference-bone');
        referenceBoneInput?.addEventListener('change', () => {
            commit({
                referenceBoneName: String(referenceBoneInput.value || ''),
                targetPosition: null,
                targetRotation: null,
                polePosition: null
            });
        });

        panel.querySelectorAll('.bone-ik-pole-offset').forEach((input) => {
            input.addEventListener('change', () => {
                const values = { x: 0, y: 0, z: 0 };
                panel.querySelectorAll('.bone-ik-pole-offset').forEach((field) => {
                    values[String(field.dataset.axis || '').toLowerCase()] = Number(field.value) || 0;
                });
                commit({ poleOffset: values, polePosition: null });
            });
        });

        const poleAngleInput = panel.querySelector('#bone-ik-pole-angle');
        poleAngleInput?.addEventListener('change', () => {
            commit({ poleAngle: Number(poleAngleInput.value) || 0 });
        });

        const targetHandleSizeInput = panel.querySelector('#bone-ik-target-handle-size');
        targetHandleSizeInput?.addEventListener('change', () => {
            commit({ targetHandleSize: Number(targetHandleSizeInput.value) || 1 });
        });

        const preserveRootRollInput = panel.querySelector('#bone-ik-preserve-root-roll');
        preserveRootRollInput?.addEventListener('change', () => {
            commit({ preserveRootRoll: preserveRootRollInput.checked });
        });

        const isolateRootRollInput = panel.querySelector('#bone-ik-isolate-root-roll');
        isolateRootRollInput?.addEventListener('change', () => {
            commit({ isolateRootRoll: isolateRootRollInput.checked });
        });
    }

    function bindBoneConstraintControls(obj) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        const picker = document.getElementById('bone-constraint-picker');
        if (!owner || !boneName || !picker) return;

        const addButton = picker.querySelector('#bone-constraint-add-button');
        const menu = picker.querySelector('#bone-constraint-menu');
        const constraintRoot = picker.parentElement || document;
        const setMenuOpen = (open) => {
            if (!addButton || !menu) return;
            menu.hidden = !open;
            addButton.setAttribute('aria-expanded', open ? 'true' : 'false');
        };

        addButton?.addEventListener('click', (event) => {
            event.stopPropagation();
            setMenuOpen(menu?.hidden !== false);
        });
        menu?.addEventListener('click', (event) => {
            const item = event.target.closest('[data-add-bone-constraint]');
            if (!item || item.disabled) return;
            const type = String(item.dataset.addBoneConstraint || '');
            if (type === 'inverseKinematics') {
                if (typeof owner.setEditorBoneIKSettings === 'function') owner.setEditorBoneIKSettings(boneName, {});
                else upsertEditorBoneIKSettings(owner, boneName, {});
                windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
            } else if (type === 'bonePhysics') {
                const settings = createBonePhysicsPresetSettings('hair', { boneName });
                if (typeof owner.setBonePhysicsSettings === 'function') owner.setBonePhysicsSettings(boneName, settings);
                else {
                    upsertBonePhysicsSettings(owner, boneName, settings);
                    owner.resetBonePhysicsRuntime?.(true);
                }
            } else {
                return;
            }
            markSceneDirty();
            refreshInspector();
        });

        addButton?.addEventListener('blur', () => {
            windowRef.setTimeout?.(() => {
                if (!picker.contains(document.activeElement)) setMenuOpen(false);
            }, 0);
        });
        picker.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                setMenuOpen(false);
                addButton?.focus();
            }
        });

        constraintRoot.querySelectorAll('.bone-constraint-card-toggle').forEach((button) => {
            button.addEventListener('click', () => {
                const sectionKey = String(button.dataset.boneConstraintSection || '');
                if (!sectionKey || typeof windowRef.toggleInspectorSection !== 'function') return;
                windowRef.toggleInspectorSection(sectionKey);
            });
        });

        constraintRoot.querySelectorAll('[data-bone-constraint-remove]').forEach((button) => {
            button.addEventListener('click', () => {
                const type = String(button.dataset.boneConstraintRemove || '');
                let removed = false;
                if (type === 'inverseKinematics') {
                    removed = typeof owner.removeEditorBoneIKSettings === 'function'
                        ? owner.removeEditorBoneIKSettings(boneName)
                        : removeEditorBoneIKSettings(owner, boneName);
                    if (removed) windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
                } else if (type === 'bonePhysics') {
                    removed = typeof owner.removeBonePhysicsSettings === 'function'
                        ? owner.removeBonePhysicsSettings(boneName)
                        : removeBonePhysicsSettings(owner, boneName);
                    if (removed) {
                        owner.resetBonePhysicsRuntime?.(true);
                        windowRef.refreshOutliner?.();
                    }
                }
                if (!removed) return;
                markSceneDirty();
                refreshInspector();
            });
        });
    }

    function ensureAssetPickerHelper() {
        if (windowRef.uiShowAssetPicker) return;

        windowRef.uiShowAssetPicker = async function (callback, typeFilter = null) {
            const modal = document.createElement('div');
            modal.id = 'asset-picker-modal';
            Object.assign(modal.style, {
                position: 'fixed',
                top: '0',
                left: '0',
                width: '100%',
                height: '100%',
                background: 'rgba(0,0,0,0.8)',
                zIndex: '10000',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center'
            });
            modal.innerHTML = `
                <div style="background: var(--editor-surface-3); padding: 20px; border-radius: 5px; width: 400px; max-height: 80vh; display: flex; flex-direction: column;">
                    <h3 style="color: #dcb67a; margin-top: 0;">Select Object</h3>
                    <input type="text" id="asset-picker-search" placeholder="Search objects..." style="width: 100%; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 8px; margin-bottom: 15px; box-sizing: border-box;">
                    <div id="asset-picker-list" style="flex: 1; overflow-y: auto; background: var(--editor-surface-1); border: 1px solid var(--editor-border-strong); padding: 5px;">
                        Loading...
                    </div>
                    <button onclick="document.getElementById('asset-picker-modal').remove()" style="margin-top: 15px; padding: 8px; background: var(--editor-border-strong); color: white; border: none; cursor: pointer;">Cancel</button>
                </div>
            `;
            document.body.appendChild(modal);

            const listDiv = modal.querySelector('#asset-picker-list');
            const searchInput = modal.querySelector('#asset-picker-search');
            const engine = getEngine();

            const renderAssets = (filter = '') => {
                listDiv.innerHTML = '';
                const objects = engine.gameObjects.filter((gameObject) => {
                    if (typeFilter && gameObject.type !== typeFilter) return false;
                    if (filter && !gameObject.name.toLowerCase().includes(filter.toLowerCase())) return false;
                    return true;
                });

                if (objects.length === 0) {
                    listDiv.innerHTML = '<div style="color: #666; padding: 10px; font-style: italic;">No objects found</div>';
                    return;
                }

                objects.forEach((gameObject) => {
                    const row = document.createElement('div');
                    row.style.padding = '8px 12px';
                    row.style.cursor = 'pointer';
                    row.style.color = 'var(--editor-text)';
                    row.style.borderBottom = '1px solid var(--editor-input-bg)';
                    row.innerText = `${gameObject.name} (${gameObject.type})`;
                    row.onmouseover = () => { row.style.background = 'var(--editor-border)'; };
                    row.onmouseout = () => { row.style.background = 'transparent'; };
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

    function bindLogicInspectorControls(obj) {
        if (!obj) return;
        if (obj.isVirtual === true && obj.type === 'Bone') {
            bindBoneConstraintControls(obj);
            bindBoneIKControls(obj);
            bindBonePhysicsControls(obj);
            return;
        }
        ensureAssetPickerHelper();
        const ensureVectorValue = (variable, dims = 2) => {
            if (!variable || typeof variable !== 'object') return;
            if (!variable.value || typeof variable.value !== 'object' || Array.isArray(variable.value)) {
                variable.value = dims === 2 ? { x: 0, y: 0 } : { x: 0, y: 0, z: 0 };
                return;
            }
            variable.value.x = Number(variable.value.x) || 0;
            variable.value.y = Number(variable.value.y) || 0;
            if (dims >= 3) variable.value.z = Number(variable.value.z) || 0;
        };

        const varPanel = document.getElementById('go-vars-panel');
        if (!varPanel) return;

        varPanel.addEventListener('click', (event) => {
            const deleteButton = event.target.closest('.go-var-del');
            if (deleteButton) {
                const index = parseInt(deleteButton.dataset.vi, 10);
                obj.vars.splice(index, 1);
                markSceneDirty();
                refreshInspector();
                return;
            }

            const addButton = event.target.closest('#go-var-add');
            if (addButton) {
                if (!obj.vars) obj.vars = [];
                obj.vars.push({ name: 'newVar', type: 'Float', value: 0, saveEnabled: false, debugEnabled: false });
                markSceneDirty();
                refreshInspector();
                return;
            }

            const saveToggle = event.target.closest('.go-var-save-toggle');
            if (saveToggle) {
                const checkbox = saveToggle.querySelector('.go-var-save-enabled');
                const index = parseInt(checkbox?.dataset.vi, 10);
                if (checkbox && obj.vars[index]) {
                    checkbox.checked = !checkbox.checked;
                    obj.vars[index].saveEnabled = checkbox.checked;
                    markSceneDirty();
                    refreshInspector();
                }
                return;
            }

            const debugToggle = event.target.closest('.go-var-debug-toggle');
            if (debugToggle) {
                const checkbox = debugToggle.querySelector('.go-var-debug-enabled');
                const index = parseInt(checkbox?.dataset.vi, 10);
                if (checkbox && obj.vars[index]) {
                    checkbox.checked = !checkbox.checked;
                    obj.vars[index].debugEnabled = checkbox.checked;
                    markSceneDirty();
                    refreshInspector();
                }
                return;
            }

            const valueInput = event.target.closest('.go-var-val');
            if (valueInput && obj.vars[valueInput.dataset.vi].type === 'Object') {
                windowRef.uiShowAssetPicker((asset) => {
                    const index = parseInt(valueInput.dataset.vi, 10);
                    obj.vars[index].value = { uuid: asset.uuid, name: asset.name };
                    markSceneDirty();
                    refreshInspector();
                });
                return;
            }

            const prefabBrowseButton = event.target.closest('.go-var-prefab-browse');
            if (prefabBrowseButton) {
                const index = parseInt(prefabBrowseButton.dataset.vi, 10);
                if (!obj.vars[index]) return;
                const projectRoot = normalizePath(windowRef.projectRoot || '');
                const prefabsRoot = projectRoot ? `${projectRoot.replace(/\/$/, '')}/prefabs` : '';
                showPicker('Select Prefab', prefabsRoot || projectRoot || 'C:/', (selectedPath) => {
                    const normalized = normalizePath(selectedPath).trim();
                    if (!normalized) return;
                    obj.vars[index].value = relativizePath(normalized).replace(/^\/+/, '');
                    markSceneDirty();
                    refreshInspector();
                }, ['.prefab'], {
                    rootPath: prefabsRoot || projectRoot || null,
                    rootLabel: 'Prefabs',
                    confirmLabel: 'Select Prefab'
                });
            }
        });

        varPanel.addEventListener('input', (event) => {
            const nameInput = event.target.closest('.go-var-name');
            if (nameInput) {
                const index = parseInt(nameInput.dataset.vi, 10);
                if (obj.vars[index]) obj.vars[index].name = nameInput.value;
                return;
            }

            const valueInput = event.target.closest('.go-var-val');
            if (valueInput && !valueInput.readOnly && valueInput.type !== 'checkbox') {
                const index = parseInt(valueInput.dataset.vi, 10);
                const variable = obj.vars[index];
                if (!variable) return;
                if (variable.type === 'Float' || variable.type === 'Int') variable.value = parseFloat(valueInput.value) || 0;
                else if (variable.type === 'String') variable.value = valueInput.value;
                else if (variable.type === 'Prefab') variable.value = String(valueInput.value || '').trim();
                else if (variable.type === 'Vector2') {
                    ensureVectorValue(variable, 2);
                    variable.value[valueInput.dataset.axis] = parseFloat(valueInput.value) || 0;
                } else if (variable.type === 'Vector3') {
                    ensureVectorValue(variable, 3);
                    variable.value[valueInput.dataset.axis] = parseFloat(valueInput.value) || 0;
                }
            }
        });

        varPanel.addEventListener('change', (event) => {
            const nameInput = event.target.closest('.go-var-name');
            if (nameInput) {
                const index = parseInt(nameInput.dataset.vi, 10);
                obj.vars[index].name = nameInput.value;
                markSceneDirty();
                return;
            }

            const typeSelect = event.target.closest('.go-var-type');
            if (typeSelect) {
                const index = parseInt(typeSelect.dataset.vi, 10);
                const nextType = typeSelect.value;
                if (obj.vars[index].type !== nextType) {
                    obj.vars[index].type = nextType;
                    if (nextType === 'Boolean') obj.vars[index].value = false;
                    else if (nextType === 'String') obj.vars[index].value = '';
                    else if (nextType === 'Array') obj.vars[index].value = [];
                    else if (nextType === 'Object') obj.vars[index].value = null;
                    else if (nextType === 'Vector2') obj.vars[index].value = { x: 0, y: 0 };
                    else if (nextType === 'Vector3') obj.vars[index].value = { x: 0, y: 0, z: 0 };
                    else if (nextType === 'Prefab') obj.vars[index].value = '';
                    else obj.vars[index].value = 0;
                    markSceneDirty();
                    refreshInspector();
                }
                return;
            }

            const saveCheckbox = event.target.closest('.go-var-save-enabled');
            if (saveCheckbox) {
                const index = parseInt(saveCheckbox.dataset.vi, 10);
                if (obj.vars[index]) obj.vars[index].saveEnabled = !!saveCheckbox.checked;
                markSceneDirty();
                return;
            }

            const debugCheckbox = event.target.closest('.go-var-debug-enabled');
            if (debugCheckbox) {
                const index = parseInt(debugCheckbox.dataset.vi, 10);
                if (obj.vars[index]) obj.vars[index].debugEnabled = !!debugCheckbox.checked;
                markSceneDirty();
                return;
            }

            const valueInput = event.target.closest('.go-var-val');
            if (valueInput) {
                const index = parseInt(valueInput.dataset.vi, 10);
                const variable = obj.vars[index];
                if (variable.type === 'Boolean') variable.value = valueInput.checked;
                else if (variable.type === 'Float' || variable.type === 'Int') variable.value = parseFloat(valueInput.value);
                else if (variable.type === 'String') variable.value = valueInput.value;
                else if (variable.type === 'Prefab') variable.value = String(valueInput.value || '').trim();
                else if (variable.type === 'Vector2') {
                    ensureVectorValue(variable, 2);
                    variable.value[valueInput.dataset.axis] = parseFloat(valueInput.value) || 0;
                } else if (variable.type === 'Vector3') {
                    ensureVectorValue(variable, 3);
                    variable.value[valueInput.dataset.axis] = parseFloat(valueInput.value) || 0;
                }
                markSceneDirty();
            }
        });
    }

    const controller = {
        ensureAssetPickerHelper,
        bindBoneConstraintControls,
        bindBonePhysicsControls,
        bindBoneIKControls,
        bindLogicInspectorControls,
        installGlobals() {
            windowRef.bindLogicInspectorControls = bindLogicInspectorControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__logicInspectorBindingController = controller;
    setEditorContextValue('logicInspectorBindingController', controller);
    return controller;
}
