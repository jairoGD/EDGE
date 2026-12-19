import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { enhanceInspectorSearchableSelect } from './InspectorSearchableSelect.js?v=2';
import { moveBoneConstraint } from '../../shared/BoneConstraintOrder.js?v=4';
import { applySelectedBoneConstraintPatch } from './SelectedBoneConstraintEnabled.js?v=3';
import { removeDeletedIKConstraintTracks } from '../animation/ActionIKConstraintLifecycle.js?v=1';
import { getSelectedBonePhysicsBones } from './SelectedBonePhysicsStrip.js?v=2';
import {
    createBonePhysicsPresetSettings,
    removeBonePhysicsSettings,
    upsertBonePhysicsSettings
} from '../../core/BonePhysicsRuntime.js?v=7';
import {
    removeEditorBoneIKSettings,
    upsertEditorBoneIKSettings
} from '../../shared/EditorBoneIK.js?v=10';
import {
    addEditorBoneChildOfSettings,
    removeEditorBoneChildOfSettings
} from '../../shared/EditorBoneChildOf.js?v=5';
import {
    addEditorBoneDampedTrackSettings,
    removeEditorBoneDampedTrackSettings
} from '../../shared/EditorBoneDampedTrack.js?v=1';

export function resolveChildOfViewportTarget(hits, sceneObjects) {
    const objects = new Set();
    const visit = (object) => {
        if (!object || objects.has(object)) return;
        objects.add(object);
        (Array.isArray(object.children) ? object.children : []).forEach(visit);
    };
    (Array.isArray(sceneObjects) ? sceneObjects : []).forEach(visit);
    for (const hit of hits || []) {
        for (let node = hit?.object; node; node = node.parent) {
            if (node.userData?.isHelper || node.userData?._sceneSystemVisual === true) break;
            const object = node.userData?.gameObject;
            if (!objects.has(object)) continue;
            if (object.editorUnpickable || object._editorViewportSuppressed === true) break;
            return object;
        }
    }
    return null;
}

export function createLogicInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__logicInspectorBindingController) return windowRef.__logicInspectorBindingController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function'
        ? options.getSelectedObjects()
        : windowRef.getSelectedObjects?.() || []);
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
    function commitSelectedConstraint(bone, type, instanceId, patch, refresh = false) {
        const changed = applySelectedBoneConstraintPatch(
            bone, getSelectedObjects(), type, instanceId, patch, { windowRef }
        );
        if (changed > 0) {
            markSceneDirty();
            if (Object.prototype.hasOwnProperty.call(patch, 'enabled')
                && (type === 'inverseKinematics' || type === 'childOf')) {
                const owners = [...new Set([bone, ...getSelectedObjects()].map((item) => item?.parent).filter(Boolean))];
                windowRef.uiActionEditorRefreshConstraintPreview?.(owners);
            }
            if (type === 'bonePhysics' && (Object.prototype.hasOwnProperty.call(patch, 'enabled')
                || Object.prototype.hasOwnProperty.call(patch, 'active'))) {
                windowRef.refreshOutliner?.();
            }
        }
        if (refresh || Object.prototype.hasOwnProperty.call(patch, 'enabled')
            || Object.prototype.hasOwnProperty.call(patch, 'active')) refreshInspector();
    }
    let cancelChildOfViewportPick = null;

    function startChildOfViewportPick(button, onPicked) {
        cancelChildOfViewportPick?.();
        const engine = getEngine();
        const canvas = document.querySelector('#gl-canvas') || engine?.canvas;
        const THREERef = options.THREE || windowRef.THREE || globalThis.THREE;
        if (!canvas || !engine?.scene || !engine?.camera || !THREERef?.Raycaster) {
            windowRef.showToast?.('Viewport picker is unavailable.', 'warning');
            return;
        }
        const previousCursor = canvas.style.cursor;
        canvas.style.cursor = 'crosshair';
        button.classList.add('is-active');
        button.setAttribute('aria-pressed', 'true');
        const cleanup = () => {
            canvas.style.cursor = previousCursor;
            button.classList.remove('is-active');
            button.setAttribute('aria-pressed', 'false');
            windowRef.removeEventListener('pointerdown', onPointerDown, true);
            windowRef.removeEventListener('keydown', onKeyDown, true);
            if (cancelChildOfViewportPick === cleanup) cancelChildOfViewportPick = null;
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') cleanup();
        };
        const onPointerDown = (event) => {
            if (event.button !== 0 || event.target !== canvas) return;
            const rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
            const raycaster = new THREERef.Raycaster();
            raycaster.layers.enable(0);
            raycaster.layers.enable(1);
            raycaster.setFromCamera({ x, y }, engine.getEditorViewportCamera?.() || engine.camera);
            engine.scene.updateMatrixWorld?.(true);
            const target = resolveChildOfViewportTarget(
                raycaster.intersectObject(engine.scene, true),
                engine.gameObjects
            );
            if (!target) {
                windowRef.showToast?.('No scene object under the pointer.', 'warning');
                return;
            }
            cleanup();
            onPicked(target);
        };
        cancelChildOfViewportPick = cleanup;
        windowRef.addEventListener('pointerdown', onPointerDown, true);
        windowRef.addEventListener('keydown', onKeyDown, true);
    }

    function bindConstraintPropertyStripMenu(input, button, owner, boneName, constraintType, propertyLabel, constraintId = '', getGroupBones = null) {
        if (!input || !owner || !boneName) return;
        const setAnimationStrip = () => {
            if (typeof windowRef.uiActionEditorSetPropertyStrip !== 'function') {
                windowRef.showToast?.('Open the Action Editor to set an animation strip.', 'warning');
                return;
            }
            const groupBones = typeof getGroupBones === 'function' ? getGroupBones() : [];
            const boneNames = groupBones.length > 1 ? groupBones.map((bone) => bone.name) : [];
            windowRef.uiActionEditorSetPropertyStrip({
                label: boneNames.length > 1
                    ? `${boneName} +${boneNames.length - 1} (${propertyLabel})`
                    : `${boneName} (${propertyLabel})`,
                valueType: 'boolean',
                value: input.checked === true,
                defaultValue: input.checked !== true,
                target: boneNames.length > 1 ? {
                    kind: 'bone-constraint-group',
                    ownerId: String(owner.uuid || owner.id || owner.mesh?.uuid || ''),
                    boneNames,
                    constraintType,
                    property: 'enabled'
                } : {
                    kind: 'bone-constraint',
                    ownerId: String(owner.uuid || owner.id || owner.mesh?.uuid || ''),
                    boneName,
                    constraintType,
                    constraintId: String(constraintId || ''),
                    property: 'enabled'
                }
            });
        };
        button?.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            setAnimationStrip();
        });
        input.addEventListener('contextmenu', (event) => {
            if (typeof windowRef.showContextMenu !== 'function') return;
            event.preventDefault();
            event.stopPropagation();
            const canCreate = typeof windowRef.uiActionEditorSetPropertyStrip === 'function';
            windowRef.showContextMenu(event, [{
                label: 'Set Animation Strip',
                disabled: !canCreate,
                action: setAnimationStrip
            }]);
        });
    }

    function bindConstraintNumberStripMenu(input, owner, boneName, constraintType, property, propertyLabel, constraintId = '') {
        if (!input || !owner || !boneName) return;
        input.addEventListener('contextmenu', (event) => {
            if (typeof windowRef.showContextMenu !== 'function') return;
            event.preventDefault();
            event.stopPropagation();
            const value = Number(input.value);
            const canCreate = Number.isFinite(value) && typeof windowRef.uiActionEditorSetPropertyStrip === 'function';
            windowRef.showContextMenu(event, [{
                label: 'Set Animation Strip',
                disabled: !canCreate,
                action: () => windowRef.uiActionEditorSetPropertyStrip?.({
                    label: `${boneName} (${propertyLabel})`,
                    valueType: 'number',
                    value,
                    defaultValue: property === 'influence' ? 0 : value,
                    target: {
                        kind: 'bone-constraint',
                        ownerId: String(owner.uuid || owner.id || owner.mesh?.uuid || ''),
                        boneName,
                        constraintType,
                        constraintId: String(constraintId || ''),
                        property
                    }
                })
            }]);
        });
    }

    function bindBonePhysicsControls(obj) {
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        const panel = document.getElementById('bone-physics-panel');
        if (!owner || !boneName || !panel) return;

        const commit = (patch, refresh = false) => commitSelectedConstraint(obj, 'bonePhysics', '', patch, refresh);

        panel.querySelector('#bone-physics-active')?.addEventListener('change', (event) => {
            commit({ active: event.currentTarget.checked });
        });

        const enabledInput = panel.querySelector('#bone-physics-enabled');
        if (enabledInput) {
            enabledInput.addEventListener('change', () => commitSelectedConstraint(
                obj, 'bonePhysics', '', { enabled: enabledInput.checked }
            ));
            bindConstraintPropertyStripMenu(
                enabledInput, panel.querySelector('.bone-physics-enabled-strip'),
                owner, boneName, 'bonePhysics', 'Enable Simulation', '',
                () => getSelectedBonePhysicsBones(obj, getSelectedObjects())
            );
        }

        const whileRunAnimInput = panel.querySelector('#bone-physics-while-run-anim');
        whileRunAnimInput?.addEventListener('change', () => {
            commit({ whileRunAnim: whileRunAnimInput.checked });
        });

        const presetInput = panel.querySelector('#bone-physics-preset');
        if (presetInput) {
            presetInput.addEventListener('change', () => {
                const presetSettings = createBonePhysicsPresetSettings(presetInput.value, { boneName });
                const { preset, intensity, stiffness, damping, weight, maxAngle } = presetSettings;
                commit({ preset, intensity, stiffness, damping, weight, maxAngle }, true);
            });
        }

        panel.querySelector('#bone-physics-simulation-rate')?.addEventListener('change', (event) => {
            commit({ simulationRate: event.currentTarget.value }, true);
        });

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

        const commit = (patch, refresh = false) => commitSelectedConstraint(obj, 'inverseKinematics', '', patch, refresh);

        const enabledInput = panel.querySelector('#bone-ik-enabled');
        bindConstraintPropertyStripMenu(
            enabledInput, panel.querySelector('.bone-ik-enabled-strip'),
            owner, boneName, 'inverseKinematics', 'Enable IK'
        );
        enabledInput?.addEventListener('change', () => {
            commit({ enabled: enabledInput.checked });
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

    function bindBoneChildOfControls(obj) {
        cancelChildOfViewportPick?.();
        const owner = obj && obj.parent;
        const boneName = String(obj && obj.name || '').trim();
        if (!owner || !boneName) return;
        document.querySelectorAll('.bone-child-of-panel').forEach((panel) => {
            if (String(panel.dataset.boneName || '') !== boneName) return;
            const constraintId = String(panel.dataset.constraintId || '');
            if (!constraintId) return;
            const targetDisplayName = String(panel.querySelector('.bone-child-of-target')?.value || 'Child Of');
            const commit = (patch, refresh = false) => commitSelectedConstraint(obj, 'childOf', constraintId, patch, refresh);

            panel.querySelector('.bone-child-of-enabled')?.addEventListener('change', (event) => {
                commit({ enabled: event.currentTarget.checked });
            });
            bindConstraintPropertyStripMenu(
                panel.querySelector('.bone-child-of-enabled'),
                panel.querySelector('.bone-child-of-enabled-strip'),
                owner,
                boneName,
                'childOf',
                `Enable Child Of: ${targetDisplayName}`,
                constraintId
            );
            panel.querySelector('.bone-child-of-direction')?.addEventListener('change', (event) => {
                commit({ direction: String(event.currentTarget.value || 'ownerFollowsTarget'), inverseMatrix: null }, true);
            });
            panel.querySelector('.bone-child-of-affect')?.addEventListener('change', (event) => {
                commit({ affect: String(event.currentTarget.value || 'auto'), inverseMatrix: null }, true);
            });
            panel.querySelector('.bone-child-of-influence')?.addEventListener('change', (event) => {
                commit({ influence: Number(event.currentTarget.value) });
            });
            bindConstraintNumberStripMenu(
                panel.querySelector('.bone-child-of-influence'),
                owner,
                boneName,
                'childOf',
                'influence',
                `Child Of Influence: ${targetDisplayName}`,
                constraintId
            );
            const targetBoneSelect = panel.querySelector('.bone-child-of-target-bone');
            targetBoneSelect?.addEventListener('change', (event) => {
                commit({ targetBoneName: String(event.currentTarget.value || ''), inverseMatrix: null });
            });
            enhanceInspectorSearchableSelect(targetBoneSelect, { windowRef });
            panel.querySelector('.bone-child-of-target-pick')?.addEventListener('click', () => {
                ensureAssetPickerHelper();
                windowRef.uiShowAssetPicker?.((target) => {
                    if (!target) return;
                    commit({
                        targetObjectId: String(target.uuid || target.id || ''),
                        targetObjectName: String(target.name || 'Object'),
                        targetBoneName: '',
                        inverseMatrix: null
                    }, true);
                });
            });
            panel.querySelector('.bone-child-of-target-eyedrop')?.addEventListener('click', (event) => {
                startChildOfViewportPick(event.currentTarget, (target) => {
                    commit({
                        targetObjectId: String(target.uuid || target.id || ''),
                        targetObjectName: String(target.name || 'Object'),
                        targetBoneName: '',
                        inverseMatrix: null
                    }, true);
                });
            });
            panel.querySelector('.bone-child-of-target-clear')?.addEventListener('click', () => {
                commit({ targetObjectId: '', targetObjectName: '', targetBoneName: '', inverseMatrix: null }, true);
            });
            panel.querySelector('.bone-child-of-set-inverse')?.addEventListener('click', () => {
                if (!windowRef.editorIKController?.setChildOfInverse?.(owner, constraintId, false)) {
                    windowRef.showToast?.('Enable IK and choose a valid target before setting the inverse.', 'warning');
                    return;
                }
            });
            panel.querySelector('.bone-child-of-clear-inverse')?.addEventListener('click', () => {
                if (!windowRef.editorIKController?.setChildOfInverse?.(owner, constraintId, true)) {
                    windowRef.showToast?.('Choose a valid target before clearing the inverse.', 'warning');
                    return;
                }
            });
        });
    }

    function bindBoneDampedTrackControls(obj) {
        const owner = obj && obj.parent;
        const boneName = String(obj?.name || '').trim();
        if (!owner || !boneName) return;
        document.querySelectorAll('.bone-damped-track-panel').forEach((panel) => {
            if (String(panel.dataset.boneName || '') !== boneName) return;
            const id = String(panel.dataset.constraintId || '');
            if (!id) return;
            const targetDisplayName = String(panel.querySelector('.bone-damped-track-target')?.value || 'Damped Track');
            const commit = (patch, refresh = false) => commitSelectedConstraint(obj, 'dampedTrack', id, patch, refresh);
            const enabled = panel.querySelector('.bone-damped-track-enabled');
            enabled?.addEventListener('change', (event) => commit({ enabled: event.currentTarget.checked }));
            bindConstraintPropertyStripMenu(
                enabled, panel.querySelector('.bone-damped-track-enabled-strip'),
                owner, boneName, 'dampedTrack', `Enable Damped Track: ${targetDisplayName}`, id
            );
            panel.querySelector('.bone-damped-track-direction')?.addEventListener('change', (event) => {
                commit({ direction: String(event.currentTarget.value || 'ownerFollowsTarget') });
            });
            panel.querySelector('.bone-damped-track-axis')?.addEventListener('change', (event) => {
                commit({ trackAxis: String(event.currentTarget.value || 'Y') });
            });
            const influence = panel.querySelector('.bone-damped-track-influence');
            influence?.addEventListener('change', (event) => commit({ influence: Number(event.currentTarget.value) }));
            bindConstraintNumberStripMenu(influence, owner, boneName, 'dampedTrack', 'influence', `Damped Track Influence: ${targetDisplayName}`, id);
            panel.querySelector('.bone-damped-track-target-bone')?.addEventListener('change', (event) => {
                commit({ targetBoneName: String(event.currentTarget.value || '') });
            });
            const setTarget = (target) => commit({
                targetObjectId: String(target.uuid || target.id || ''),
                targetObjectName: String(target.name || 'Object'),
                targetBoneName: ''
            }, true);
            panel.querySelector('.bone-damped-track-target-pick')?.addEventListener('click', () => {
                ensureAssetPickerHelper();
                windowRef.uiShowAssetPicker?.((target) => { if (target) setTarget(target); });
            });
            panel.querySelector('.bone-damped-track-target-eyedrop')?.addEventListener('click', (event) => {
                startChildOfViewportPick(event.currentTarget, setTarget);
            });
            panel.querySelector('.bone-damped-track-target-clear')?.addEventListener('click', () => {
                commit({ targetObjectId: '', targetObjectName: '', targetBoneName: '' }, true);
            });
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
            } else if (type === 'childOf') {
                if (typeof owner.addEditorBoneChildOfSettings === 'function') {
                    owner.addEditorBoneChildOfSettings(boneName, {});
                } else {
                    addEditorBoneChildOfSettings(owner, boneName, {});
                }
            } else if (type === 'dampedTrack') {
                if (typeof owner.addEditorBoneDampedTrackSettings === 'function') owner.addEditorBoneDampedTrackSettings(boneName, {});
                else addEditorBoneDampedTrackSettings(owner, boneName, {});
            } else if (type === 'virtualBone') {
                if (!owner.addVirtualBone?.(boneName)) return;
                windowRef.refreshOutliner?.();
                windowRef.refreshEditorBoneHelpers?.();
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

        constraintRoot.querySelectorAll('[data-bone-constraint-move]').forEach((button) => {
            button.addEventListener('click', () => {
                const direction = Number(button.dataset.boneConstraintMove);
                const type = String(button.dataset.boneConstraintType || '');
                const id = String(button.dataset.constraintInstanceId || '');
                if (!moveBoneConstraint(owner, boneName, type, id, direction)) return;
                markSceneDirty();
                windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
                refreshInspector();
            });
        });

        constraintRoot.querySelectorAll('[data-bone-constraint-remove]').forEach((button) => {
            button.addEventListener('click', async () => {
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
                } else if (type === 'childOf') {
                    const constraintId = String(button.dataset.constraintInstanceId || '');
                    removed = typeof owner.removeEditorBoneChildOfSettings === 'function'
                        ? owner.removeEditorBoneChildOfSettings(constraintId)
                        : removeEditorBoneChildOfSettings(owner, constraintId);
                    if (removed) windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
                } else if (type === 'dampedTrack') {
                    const id = String(button.dataset.constraintInstanceId || '');
                    removed = typeof owner.removeEditorBoneDampedTrackSettings === 'function'
                        ? owner.removeEditorBoneDampedTrackSettings(id)
                        : removeEditorBoneDampedTrackSettings(owner, id);
                    if (removed) windowRef.editorIKController?.notifySettingsChanged?.(owner, boneName);
                } else if (type === 'virtualBone') {
                    removed = owner.removeVirtualBone?.(String(button.dataset.constraintInstanceId || '')) === true;
                    if (removed) {
                        windowRef.refreshOutliner?.();
                        windowRef.refreshEditorBoneHelpers?.();
                    }
                }
                if (!removed) return;
                markSceneDirty();
                refreshInspector();
                if (type === 'inverseKinematics') {
                    try {
                        await removeDeletedIKConstraintTracks(owner, boneName, { windowRef });
                    } catch (error) {
                        console.error('[ActionEditor] Could not remove deleted IK animation:', error);
                        windowRef.showToast?.('Could not remove the IK animation from the Action Source.', 'error');
                    }
                }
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
                const allObjects = [];
                const seen = new Set();
                const visit = (gameObject) => {
                    if (!gameObject || seen.has(gameObject)) return;
                    seen.add(gameObject);
                    allObjects.push(gameObject);
                    (Array.isArray(gameObject.children) ? gameObject.children : []).forEach(visit);
                };
                (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []).forEach(visit);
                const objects = allObjects.filter((gameObject) => {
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
            ensureAssetPickerHelper();
            bindBoneConstraintControls(obj);
            bindBoneIKControls(obj);
            bindBoneChildOfControls(obj);
            bindBoneDampedTrackControls(obj);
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
        bindBoneChildOfControls,
        bindBoneDampedTrackControls,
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
