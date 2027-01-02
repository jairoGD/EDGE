import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    createOutlinerModelFilterContext,
    isRenderableOutlinerModelNode,
    outlinerModelNodeMatchesFilters,
    OUTLINER_BONE_PHYSICS_FILTER,
    outlinerModelSubtreeMatchesFilters
} from './OutlinerModelFilter.js?v=3';
import { notifyDirectTransformCommit } from '../animation/DirectTransformCommit.js?v=1';
import { mirrorSelectedBonePoses } from '../animation/BonePoseClipboard.js?v=4';
import { createOutlinerSelectedOnlyFilter } from './OutlinerSelectedOnlyFilter.js?v=1';
import { removeDeletedIKConstraintTracks } from '../animation/ActionIKConstraintLifecycle.js?v=1';
import {
    copyGameObjectsToClipboard,
    cutGameObjectsToClipboard,
    hasCutGameObjectsInClipboard,
    hasGameObjectsInClipboard,
    isGameObjectCut,
    pasteGameObjectsFromClipboard
} from '../objects/ObjectClipboard.js?v=2';
import { exportGameObjectGeometry } from '../objects/GeometryExportController.js?v=2';
import {
    copyWorldTransform,
    hasCopiedWorldTransform,
    pasteWorldTransform
} from '../objects/WorldTransformClipboard.js?v=1';
import {
    createBoneConstraintCommand,
    createSetBoneConstraintsEnabledCommand,
    getCopyableBoneConstraints,
    selectedBoneTargets
} from './BoneConstraintActions.js?v=4';

export function createOutlinerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__outlinerController) return windowRef.__outlinerController;

    const CreateObjectCommand = options.CreateObjectCommand || globalThis.CreateObjectCommand;
    const DeleteObjectCommand = options.DeleteObjectCommand || globalThis.DeleteObjectCommand;
    const DuplicateObjectCommand = options.DuplicateObjectCommand || globalThis.DuplicateObjectCommand;
    const CompositeCommand = options.CompositeCommand || globalThis.CompositeCommand;
    const SelectionCommand = options.SelectionCommand || globalThis.SelectionCommand;
    const ReparentCommand = options.ReparentCommand || globalThis.ReparentCommand;
    const SetTransformCommand = options.SetTransformCommand || globalThis.SetTransformCommand;

    if (!windowRef.hierarchyExpandedState || typeof windowRef.hierarchyExpandedState !== 'object') {
        windowRef.hierarchyExpandedState = {};
    }

    function refreshInspectorValues() {
        if (typeof windowRef.updateInspectorValues === 'function') {
            windowRef.updateInspectorValues();
        }
    }

    function setObjectViewportVisibility(go) {
        if (!go) return;
        const shouldShow = go.enabled !== false && !go.invisible;
        if (go.mesh) go.mesh.visible = shouldShow;
    }

    const OUTLINER_OBJECT_ICON_FILES = Object.freeze({
        GameObject: 'gameObject.svg',
        SpriteObj: 'primitive-plane.svg',
        Empty: 'gameObject.svg',
        Camera: 'camera.svg',
        Text3D: 'label.svg',
        Speaker: 'speaker.svg',
        DirectionalLight: 'directionallight.svg',
        GlobalLight: 'directionallight.svg',
        PointLight: 'pointLght.svg',
        SpotLight: 'spotlight.svg',
        LightProbeGrid: 'lightprobegrid.svg',
        ParticleEmitter: 'particle.svg',
        TrailRenderer: 'trail.svg',
        Terrain: 'terrain.svg',
        PrefabActor: 'prefab.svg'
    });

    const OUTLINER_TYPE_FILTER_OPTIONS = Object.freeze([
        { value: 'All', label: 'All', iconFile: null },
        { value: 'GameObject', label: 'Game Object', iconFile: 'gameObject.svg' },
        { value: 'SpriteObj', label: 'Sprite object', iconFile: 'primitive-plane.svg' },
        { value: 'Camera', label: 'Camera', iconFile: 'camera.svg' },
        { value: 'Text3D', label: '3D Text', iconFile: 'label.svg' },
        { value: 'Speaker', label: 'Speaker', iconFile: 'speaker.svg' },
        { value: 'DirectionalLight', label: 'Directional Light', iconFile: 'directionallight.svg' },
        { value: 'PointLight', label: 'Point Light', iconFile: 'pointLght.svg' },
        { value: 'SpotLight', label: 'Spot Light', iconFile: 'spotlight.svg' },
        { value: 'LightProbeGrid', label: 'Light Probe Grid', iconFile: 'lightprobegrid.svg' },
        { value: 'ParticleEmitter', label: 'Particle Emitter', iconFile: 'particle.svg' },
        { value: 'TrailRenderer', label: 'Trail Renderer', iconFile: 'trail.svg' },
        { value: 'Terrain', label: 'Terrain', iconFile: 'terrain.svg' },
        { value: 'PrefabActor', label: 'Prefab', iconFile: 'prefab.svg' },
        { value: OUTLINER_BONE_PHYSICS_FILTER, label: 'Bone Physics', iconFile: 'physic.svg' }
    ]);

    function createOutlinerImageIcon(fileName) {
        const path = `engine/editor/ui/icons/${fileName}`;
        return `<span class="outliner-icon-mask" aria-hidden="true" style="
            display:inline-block;
            vertical-align:-2px;
            pointer-events:none;
            background:currentColor;
            -webkit-mask:url('${path}') center / contain no-repeat;
            mask:url('${path}') center / contain no-repeat;
        "></span>`;
    }

    function createOutlinerTypeIconHtml(fileName, size = 14) {
        if (!fileName) return '';
        const path = `engine/editor/ui/icons/${fileName}`;
        return `<span aria-hidden="true" style="
            width:${size}px;
            height:${size}px;
            display:inline-block;
            pointer-events:none;
            background:currentColor;
            -webkit-mask:url('${path}') center / contain no-repeat;
            mask:url('${path}') center / contain no-repeat;
        "></span>`;
    }

    function getGameObjectIcon(go) {
        const iconFile = go && OUTLINER_OBJECT_ICON_FILES[go.type];
        if (iconFile) return createOutlinerImageIcon(iconFile);
        if (go && (go.type === 'GlobalLight' || go.type === 'DirectionalLight')) return windowRef.uiIcon('light');
        return windowRef.uiIcon('object');
    }

    function createOutlinerStateIcon(fileName, title, color) {
        const path = `engine/editor/ui/icons/${fileName}`;
        return `<span title="${title}" aria-label="${title}" style="display:inline-block; width:12px; height:12px; margin-left:5px; background:${color}; -webkit-mask:url('${path}') center / contain no-repeat; mask:url('${path}') center / contain no-repeat; vertical-align:-1px; opacity:0.9;"></span>`;
    }

    function getGameObjectStateIcons(go) {
        if (!go) return '';
        const icons = [];
        if (go.invisible) {
            icons.push(createOutlinerStateIcon('hide.svg', 'Hidden in viewport', 'var(--editor-accent)'));
        }
        if (go.editorUnpickable) {
            icons.push(createOutlinerStateIcon('lock.svg', 'Viewport selection restricted', 'var(--editor-accent)'));
        }
        return icons.join('');
    }

    function getTypeFilterOption(value) {
        return OUTLINER_TYPE_FILTER_OPTIONS.find((option) => option.value === value) || OUTLINER_TYPE_FILTER_OPTIONS[0];
    }

    function getOutlinerTypeFilter() {
        const value = windowRef.__outlinerTypeFilter || 'All';
        return getTypeFilterOption(value).value;
    }

    function gameObjectMatchesTypeFilter(go, typeFilter) {
        if (!go || !typeFilter || typeFilter === 'All') return true;
        if (typeFilter === OUTLINER_BONE_PHYSICS_FILTER) return false;
        if (typeFilter === 'DirectionalLight') {
            return go.type === 'DirectionalLight' || go.type === 'GlobalLight';
        }
        return go.type === typeFilter;
    }

    function getSelectedObjectUUIDs() {
        if (typeof windowRef.getSelectedObjectUUIDs === 'function') {
            const selected = windowRef.getSelectedObjectUUIDs();
            return Array.isArray(selected) ? selected : [];
        }
        return [];
    }

    function getContextTargets(clickedObject) {
        const engine = windowRef.engineRef;
        if (!engine || !Array.isArray(engine.gameObjects) || !clickedObject) return [];

        const selectedUUIDs = getSelectedObjectUUIDs();
        const clickedIsSelected = selectedUUIDs.includes(clickedObject.uuid);
        if (!clickedIsSelected) return [clickedObject];

        const targets = selectedUUIDs
            .map((uuid) => engine.gameObjects.find((gameObject) => gameObject.uuid === uuid))
            .filter(Boolean);
        return targets.length > 0 ? targets : [clickedObject];
    }

    function syncObjectsAfterBatchChange() {
        if (windowRef.markSceneDirty) windowRef.markSceneDirty();
        refreshInspectorValues();
        refreshOutliner();
    }

    function setObjectsInvisible(objects, invisible) {
        objects.forEach((object) => {
            object.invisible = invisible;
            setObjectViewportVisibility(object);
        });
        syncObjectsAfterBatchChange();
    }

    function setObjectsViewportSelectionRestricted(objects, restricted) {
        objects.forEach((object) => {
            object.editorUnpickable = restricted;
        });
        syncObjectsAfterBatchChange();
    }

    function showGameObjectContextMenu(event, clickedObject, options = null) {
        const engine = windowRef.engineRef;
        if (!event || !engine || !Array.isArray(engine.gameObjects)) return false;

        const go = (typeof clickedObject === 'string')
            ? engine.gameObjects.find((gameObject) => gameObject.uuid === clickedObject)
            : clickedObject;
        if (!go) return false;

        const isBone = go.type === 'Bone' && go.mesh?.isBone === true;
        const transformTarget = go.mesh;
        const transformItems = [
            {
                label: 'Copy World Transform',
                disabled: !transformTarget,
                submenu: [
                    { label: 'Location', action: () => copyWorldTransform(transformTarget, { rotation: false, scale: false }) },
                    { label: 'Rotation', action: () => copyWorldTransform(transformTarget, { position: false, scale: false }) },
                    { label: 'Scale', action: () => copyWorldTransform(transformTarget, { position: false, rotation: false }) },
                    { label: 'Location, Rotation, Scale', action: () => copyWorldTransform(transformTarget) }
                ]
            },
            {
                label: 'Paste Transform',
                disabled: !transformTarget || !hasCopiedWorldTransform(),
                action: () => {
                    const target = go.mesh;
                    if (!target) return;
                    const before = {
                        position: target.position.clone(),
                        rotation: target.rotation.clone(),
                        scale: target.scale.clone()
                    };
                    if (!pasteWorldTransform(target)) return;
                    const after = {
                        position: target.position.clone(),
                        rotation: target.rotation.clone(),
                        scale: target.scale.clone()
                    };
                    const handled = notifyDirectTransformCommit(windowRef, [go]);
                    if (isBone && !handled) {
                        const apply = (state) => {
                            target.position.copy(state.position);
                            target.rotation.copy(state.rotation);
                            target.scale.copy(state.scale);
                            target.updateMatrixWorld(true);
                            windowRef.editorIKController?.update?.();
                            windowRef.updateGizmoVisibility?.();
                            refreshInspectorValues();
                            windowRef.markSceneDirty?.();
                        };
                        if (windowRef.historyRef) {
                            windowRef.historyRef.execute({
                                execute: () => apply(after),
                                undo: () => apply(before)
                            });
                        }
                    } else if (!handled) {
                        if (windowRef.historyRef && SetTransformCommand) {
                            windowRef.historyRef.execute(new SetTransformCommand(engine, go.uuid, before, after));
                        } else {
                            go.syncEditorTransform?.();
                        }
                    }
                    windowRef.markSceneDirty?.();
                    refreshInspectorValues();
                    windowRef.updateGizmoVisibility?.();
                }
            }
        ];

        if (isBone) {
            if (hasCutGameObjectsInClipboard()) {
                transformItems.unshift({
                    label: 'Paste Cut Here (Ctrl+V)',
                    action: () => pasteGameObjectsFromClipboard(engine, windowRef.historyRef, {
                        parentUUID: go.parent.uuid,
                        boneName: go.mesh.name
                    })
                }, { separator: true });
            }
            const selectedObjects = windowRef.getSelectedObjects?.() || [];
            const poseTargets = selectedObjects.some(object => object.uuid === go.uuid)
                ? selectedObjects
                : [{ ...go, isVirtual: true }];
            transformItems.push({
                label: 'Mirror Pose',
                action: () => {
                    const count = mirrorSelectedBonePoses({
                        engine,
                        history: windowRef.historyRef,
                        selectedObjects: poseTargets,
                        getEditorIKSelectionObjectsForOwner: windowRef.getEditorIKSelectionObjectsForOwner,
                        captureTransform: windowRef.captureTransform,
                        SetTransformCommand,
                        CompositeCommand,
                        onTransformCommit: (objects) => notifyDirectTransformCommit(windowRef, objects)
                    });
                    if (!count) {
                        windowRef.showToast?.('No matching mirrored bone poses found.', 'info');
                        return;
                    }
                    windowRef.markSceneDirty?.();
                    windowRef.updateGizmoVisibility?.();
                    refreshInspectorValues();
                }
            });
            const selected = selectedBoneTargets(selectedObjects);
            const source = selected.at(-1) || null;
            const copyTargets = selected.slice(0, -1);
            const entries = source && copyTargets.length
                ? getCopyableBoneConstraints(source.owner, source.boneName) : [];
            const hasSelectedConstraints = selected.some((bone) =>
                getCopyableBoneConstraints(bone.owner, bone.boneName).length > 0);
            const hasToggleableConstraints = selected.some((bone) =>
                getCopyableBoneConstraints(bone.owner, bone.boneName)
                    .some((entry) => entry.type !== 'virtualBone'));
            const ikConstraintsToClear = selected.filter((bone) => (
                (bone.owner.editorBoneIK || []).some((settings) => settings.boneName === bone.boneName)
            ));
            const runConstraintCommand = (command) => {
                if (!command) return;
                if (windowRef.historyRef) windowRef.historyRef.execute(command);
                else command.execute();
            };
            const onConstraintsChanged = (bones) => {
                const changedOwners = new Set(bones.map((bone) => bone.owner));
                changedOwners.forEach((owner) => owner.resetBonePhysicsRuntime?.(true));
                bones.forEach((bone) => windowRef.editorIKController?.notifySettingsChanged?.(bone.owner, bone.boneName));
                windowRef.markSceneDirty?.();
                refreshInspectorValues();
                refreshOutliner();
            };
            const onConstraintsToggled = (bones) => {
                onConstraintsChanged(bones);
                windowRef.uiActionEditorRefreshConstraintPreview?.([...new Set(bones.map((bone) => bone.owner))]);
                refreshInspectorValues();
            };
            const onConstraintsCleared = (bones) => {
                onConstraintsChanged(bones);
                ikConstraintsToClear.forEach((bone) => {
                    if ((bone.owner.editorBoneIK || []).some((settings) => settings.boneName === bone.boneName)) return;
                    removeDeletedIKConstraintTracks(bone.owner, bone.boneName, { windowRef })
                        .catch((error) => {
                            console.error('[ActionEditor] Could not remove deleted IK animation:', error);
                            windowRef.showToast?.('Could not remove the IK animation from the Action Source.', 'error');
                        });
                });
            };
            transformItems.push({
                label: 'Constraints',
                submenu: [
                    {
                        label: 'Enable',
                        disabled: !hasToggleableConstraints,
                        action: () => runConstraintCommand(createSetBoneConstraintsEnabledCommand({
                            targets: selected, enabled: true, windowRef, onChange: onConstraintsToggled
                        }))
                    },
                    {
                        label: 'Disable',
                        disabled: !hasToggleableConstraints,
                        action: () => runConstraintCommand(createSetBoneConstraintsEnabledCommand({
                            targets: selected, enabled: false, windowRef, onChange: onConstraintsToggled
                        }))
                    },
                    {
                        label: 'Copy',
                        disabled: entries.length === 0,
                        submenu: entries.map((entry, index) => ({
                            label: `${entry.label}${entries.filter((item) => item.type === entry.type).length > 1
                                ? ` ${entries.slice(0, index + 1).filter((item) => item.type === entry.type).length}` : ''}`,
                            action: () => runConstraintCommand(createBoneConstraintCommand({
                                source, entry, targets: copyTargets, onChange: onConstraintsChanged
                            }))
                        }))
                    },
                    {
                        label: 'Clear',
                        disabled: !hasSelectedConstraints,
                        action: () => runConstraintCommand(createBoneConstraintCommand({
                            targets: selected, clear: true, onChange: onConstraintsCleared
                        }))
                    }
                ]
            });
            event.preventDefault?.();
            windowRef.showContextMenu?.(event, transformItems);
            return true;
        }

        if (typeof event.preventDefault === 'function') event.preventDefault();
        const resolvedOptions = (options && typeof options === 'object') ? options : {};
        const shouldSelectOnOpen = resolvedOptions.selectOnOpen !== false;

        const wasSelected = getSelectedObjectUUIDs().includes(go.uuid);
        if (shouldSelectOnOpen && !wasSelected && typeof windowRef.selectGameObject === 'function') {
            windowRef.selectGameObject(go.uuid);
        }

        const targets = getContextTargets(go);
        const targetCount = targets.length;
        if (targetCount <= 0) return false;

        const targetLabel = targetCount > 1 ? 'Selected' : 'Object';
        const shouldHideTargets = targets.some((target) => !target.invisible);
        const shouldRestrictTargets = targets.some((target) => !target.editorUnpickable);
        const menuItems = [
            {
                label: shouldHideTargets ? 'Hide' : 'Show',
                action: () => {
                    setObjectsInvisible(targets, shouldHideTargets);
                }
            },
            {
                label: shouldRestrictTargets ? 'Lock' : 'Unlock',
                action: () => {
                    setObjectsViewportSelectionRestricted(targets, shouldRestrictTargets);
                }
            },
            { separator: true },
        ];

        menuItems.push({
            label: targetCount > 1 ? 'Rename Selected (F2)' : 'Rename (F2)',
            action: () => {
                windowRef.startRenaming(go.uuid);
            }
        });

        menuItems.push({
            label: targetCount > 1 ? 'Copy Selected (Ctrl+C)' : 'Copy (Ctrl+C)',
            action: () => {
                copyGameObjectsToClipboard(windowRef.engineRef, targets.map((target) => target.uuid));
                refreshOutliner();
            }
        });

        menuItems.push({
            label: targetCount > 1 ? 'Cut Selected (Ctrl+X)' : 'Cut (Ctrl+X)',
            disabled: targets.some((target) => target.type === 'Terrain' || target.editorTransformLocked === true),
            action: () => {
                cutGameObjectsToClipboard(engine, targets.map((target) => target.uuid));
                refreshOutliner();
            }
        });

        menuItems.push({
            label: targetCount > 1 ? 'Unparent Selected' : 'Unparent',
            disabled: !targets.some((target) => target.parent),
            action: () => executeReparentObjects(
                engine, targets.filter((target) => target.parent), null, null, 'Unparent Selected Objects'
            )
        });

        menuItems.push({ separator: true }, ...transformItems);

        if (hasGameObjectsInClipboard()) {
            menuItems.push({
                label: hasCutGameObjectsInClipboard() ? 'Paste Cut Here (Ctrl+V)' : 'Paste (Ctrl+V)',
                action: () => {
                    pasteGameObjectsFromClipboard(engine, windowRef.historyRef, { parentUUID: go.uuid });
                }
            });
        }

        menuItems.push({
            label: targetCount > 1 ? 'Duplicate Selected' : 'Duplicate (Ctrl+D)',
            action: () => {
                if (!windowRef.engineRef || !windowRef.historyRef || !DuplicateObjectCommand) return;
                const commands = targets.map((target) => new DuplicateObjectCommand(windowRef.engineRef, target.uuid));
                if (commands.length > 1 && CompositeCommand) {
                    windowRef.historyRef.execute(new CompositeCommand('Duplicate Selected Objects', commands));
                } else {
                    commands.forEach((command) => windowRef.historyRef.execute(command));
                }
                const duplicatedUUIDs = commands
                    .map((command) => command.newObjectUUID)
                    .filter(Boolean);
                if (duplicatedUUIDs.length > 0 && typeof windowRef.applySelectionState === 'function') {
                    windowRef.applySelectionState(duplicatedUUIDs);
                }
            }
        });

        if (!engine.isPlaying && !windowRef.__meshEditController?.isActive?.() && targetCount > 1
            && getSelectedObjectUUIDs().length === targetCount
            && targets.every(target => target.mesh?.userData?.isPrimitive === true)) {
            menuItems.push({
                label: 'Merge Objects',
                action: async () => {
                    const { createMergePrimitiveObjectsCommand } = await import('../objects/MergePrimitiveObjects.js?v=1');
                    if (windowRef.__meshEditController?.isActive?.()) return;
                    const command = createMergePrimitiveObjectsCommand(engine, targets, selection => {
                        windowRef.applySelectionState?.(selection);
                        syncObjectsAfterBatchChange();
                        windowRef.refreshInspector?.();
                    });
                    if (!command) {
                        windowRef.showToast?.('Could not merge the selected primitives.', 'error');
                        return;
                    }
                    if (windowRef.historyRef) windowRef.historyRef.execute(command);
                    else command.execute();
                }
            });
        }

        menuItems.push({
            label: targetCount > 1 ? 'Delete Selected' : 'Delete (Del)',
            action: () => {
                if (!windowRef.engineRef || !windowRef.historyRef || !DeleteObjectCommand) return;
                const commands = targets.map((target) => new DeleteObjectCommand(windowRef.engineRef, target.uuid));
                if (commands.length > 1 && CompositeCommand) {
                    windowRef.historyRef.execute(new CompositeCommand('Delete Selected Objects', commands));
                } else {
                    commands.forEach((command) => windowRef.historyRef.execute(command));
                }
                if (typeof windowRef.applySelectionState === 'function') {
                    windowRef.applySelectionState([]);
                }
            }
        });

        if (targetCount >= 1) {
            menuItems.push(
                { separator: true },
                {
                    label: targetCount > 1 ? 'Save Selected as Prefab' : 'Save as Prefab',
                    action: () => {
                        windowRef.uiSaveAsPrefab(targets.map((target) => target.uuid));
                    }
                }
            );
        }

        menuItems.push({
            label: targetCount > 1 ? 'Export Selected Geometry (.glb)' : 'Export Geometry (.glb)',
            action: async () => {
                try {
                    const result = await exportGameObjectGeometry({
                        windowRef,
                        THREE: windowRef.THREE,
                        objects: targets
                    });
                    if (!result.exported && result.reason === 'NO_GEOMETRY') {
                        if (typeof windowRef.showToast === 'function') {
                            windowRef.showToast('No exportable geometry found in the selected objects.', 'warning');
                        }
                        return;
                    }
                    if (!result.exported && result.reason === 'PICKER_UNAVAILABLE') {
                        if (typeof windowRef.showToast === 'function') {
                            windowRef.showToast('The engine file explorer is unavailable.', 'error');
                        }
                        return;
                    }
                    if (result.exported && typeof windowRef.showToast === 'function') {
                        windowRef.showToast(`Exported ${result.meshCount} mesh${result.meshCount === 1 ? '' : 'es'} to ${result.filePath}.`, 'success');
                    }
                } catch (error) {
                    console.error('Geometry export failed:', error);
                    if (typeof windowRef.showToast === 'function') {
                        windowRef.showToast(`Geometry export failed: ${error && error.message ? error.message : error}`, 'error');
                    }
                }
            }
        });

        const prefabTargets = targets.filter((target) => (
            target &&
            target.type === 'PrefabActor' &&
            typeof target.prefabPath === 'string' &&
            target.prefabPath.trim().length > 0
        ));
        if (prefabTargets.length > 0) {
            const unpackLabel = prefabTargets.length > 1 ? 'Unpack Selected Prefabs' : 'Unpack Prefab';
            menuItems.push({
                label: unpackLabel,
                action: () => {
                    if (typeof windowRef.uiUnpackPrefab !== 'function') return;
                    windowRef.uiUnpackPrefab(prefabTargets.map((target) => target.uuid));
                }
            });
        }

        if (typeof windowRef.showContextMenu !== 'function') return false;
        windowRef.showContextMenu(event, menuItems);
        return true;
    }

    function applyOutlinerSelection(nextSelection) {
        const normalizedSelection = Array.isArray(nextSelection)
            ? [...new Set(nextSelection.filter(Boolean))]
            : [];
        const oldSelection = [...getSelectedObjectUUIDs()];
        const oldSorted = [...oldSelection].sort();
        const nextSorted = [...normalizedSelection].sort();
        const isChanged = JSON.stringify(oldSorted) !== JSON.stringify(nextSorted);

        if (!isChanged) {
            if (typeof windowRef.applySelectionState === 'function') {
                windowRef.applySelectionState(normalizedSelection);
            }
            return;
        }

        if (windowRef.historyRef && windowRef.engineRef && SelectionCommand) {
            windowRef.historyRef.execute(new SelectionCommand(windowRef.engineRef, normalizedSelection, oldSelection));
            return;
        }

        if (typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(normalizedSelection);
        }
    }

    function selectOutlinerRange(clickedUUID, visibleObjectUUIDs) {
        const visibleUUIDs = Array.isArray(visibleObjectUUIDs) ? visibleObjectUUIDs : [];
        const anchorUUID = windowRef.__outlinerLastSelectedUUID;
        const clickedIndex = visibleUUIDs.indexOf(clickedUUID);
        const anchorIndex = visibleUUIDs.indexOf(anchorUUID);

        if (clickedIndex < 0 || anchorIndex < 0) {
            windowRef.selectGameObject(clickedUUID, false);
            windowRef.__outlinerLastSelectedUUID = clickedUUID;
            return;
        }

        const start = Math.min(anchorIndex, clickedIndex);
        const end = Math.max(anchorIndex, clickedIndex);
        applyOutlinerSelection(visibleUUIDs.slice(start, end + 1));
    }

    function isAncestorOf(possibleAncestor, object) {
        let current = object ? object.parent : null;
        while (current) {
            if (current === possibleAncestor || current.uuid === possibleAncestor.uuid) return true;
            current = current.parent;
        }
        return false;
    }

    function hasSelectedAncestor(object, selectedUUIDs) {
        const selectedSet = new Set(selectedUUIDs);
        let current = object ? object.parent : null;
        while (current) {
            if (selectedSet.has(current.uuid)) return true;
            current = current.parent;
        }
        return false;
    }

    function getDraggedObjectsForDrop(engine, draggedObject, dropParent = null) {
        if (!engine || !Array.isArray(engine.gameObjects) || !draggedObject) return [];

        const selectedUUIDs = getSelectedObjectUUIDs();
        const draggedIsSelected = selectedUUIDs.includes(draggedObject.uuid);
        const sourceObjects = draggedIsSelected
            ? selectedUUIDs
                .map((uuid) => engine.gameObjects.find((object) => object.uuid === uuid))
                .filter(Boolean)
            : [draggedObject];

        return sourceObjects.filter((object) => {
            if (!object) return false;
            if (hasSelectedAncestor(object, selectedUUIDs)) return false;
            if (!dropParent) return true;
            if (object.uuid === dropParent.uuid) return false;
            return !isAncestorOf(object, dropParent);
        });
    }

    function executeReparentObjects(engine, objects, newParentUUID, newBoneName, label) {
        if (!engine || !windowRef.historyRef || !ReparentCommand || !objects || objects.length === 0) return false;

        const commands = objects.map((object) => new ReparentCommand(
            engine,
            object.uuid,
            newParentUUID,
            object.parent ? object.parent.uuid : null,
            newBoneName,
            object.parentBoneName
        ));

        if (commands.length > 1 && CompositeCommand) {
            windowRef.historyRef.execute(new CompositeCommand(label || 'Reparent Selected Objects', commands));
        } else {
            commands.forEach((command) => windowRef.historyRef.execute(command));
        }

        if (windowRef.markSceneDirty) windowRef.markSceneDirty();
        refreshOutliner();
        return true;
    }

    function normalizeSearchQuery(value) {
        return String(value || '').trim().toLowerCase();
    }

    function closeOutlinerTypeMenu(container) {
        if (!container) return;
        const existingMenu = container.querySelector('.outliner-type-filter-menu');
        if (existingMenu) existingMenu.remove();
    }

    function renderOutlinerTypeButton(button) {
        if (!button) return;
        const option = getTypeFilterOption(getOutlinerTypeFilter());
        button.title = option.value === 'All' ? 'Filter type: All' : `Filter type: ${option.label}`;
        button.innerHTML = option.value === 'All'
            ? '<span style="font-size:11px; font-weight:700;">All</span>'
            : createOutlinerTypeIconHtml(option.iconFile, 16);
    }

    function syncOutlinerTypeFilterButtons() {
        documentRef.querySelectorAll('.outliner-type-filter-button').forEach((button) => {
            renderOutlinerTypeButton(button);
        });
    }

    function renderOutlinerSelectedOnlyButton(button) {
        if (!button) return;
        const enabled = windowRef.__outlinerSelectedOnly === true;
        button.title = enabled ? 'Show all objects' : 'Show selected objects';
        button.setAttribute('aria-label', 'Show selected objects');
        button.setAttribute('aria-pressed', String(enabled));
        button.style.background = enabled ? 'var(--editor-toggle-active)' : 'var(--editor-input-bg)';
        button.style.color = enabled ? 'var(--editor-toggle-active-text)' : 'var(--editor-text)';
        button.style.borderColor = enabled ? 'var(--editor-toggle-active)' : 'var(--editor-border-strong)';
    }

    function setOutlinerSelectedOnly(enabled) {
        windowRef.__outlinerSelectedOnly = enabled === true;
        documentRef.querySelectorAll('.outliner-selected-only-button').forEach(renderOutlinerSelectedOnlyButton);
        refreshOutliner();
    }

    function setOutlinerTypeFilter(value) {
        windowRef.__outlinerTypeFilter = getTypeFilterOption(value).value;
        syncOutlinerTypeFilterButtons();
        refreshOutliner();
    }

    function openOutlinerTypeMenu(container, button) {
        if (!container || !button) return;
        closeOutlinerTypeMenu(container);

        const menu = documentRef.createElement('div');
        menu.className = 'outliner-type-filter-menu';
        Object.assign(menu.style, {
            position: 'absolute',
            right: '8px',
            top: '35px',
            minWidth: '162px',
            padding: '4px',
            background: 'var(--editor-surface-2)',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '5px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            zIndex: '10020'
        });

        const currentType = getOutlinerTypeFilter();
        OUTLINER_TYPE_FILTER_OPTIONS.forEach((option) => {
            const row = documentRef.createElement('button');
            row.type = 'button';
            row.innerHTML = `
                <span style="display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px;">
                    ${option.iconFile ? createOutlinerTypeIconHtml(option.iconFile, 15) : ''}
                </span>
                <span style="flex:1; text-align:left;">${option.label}</span>
            `;
            Object.assign(row.style, {
                width: '100%',
                height: '26px',
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                border: '0',
                borderRadius: '4px',
                background: option.value === currentType ? 'var(--editor-accent-bg)' : 'transparent',
                color: option.value === currentType ? 'var(--editor-accent)' : 'var(--editor-text)',
                cursor: 'pointer',
                padding: '0 8px',
                fontSize: '12px',
                fontWeight: option.value === currentType ? '700' : '500'
            });
            row.onmouseenter = () => {
                if (option.value !== getOutlinerTypeFilter()) row.style.background = 'var(--editor-surface-hover)';
            };
            row.onmouseleave = () => {
                row.style.background = option.value === getOutlinerTypeFilter() ? 'var(--editor-accent-bg)' : 'transparent';
            };
            row.onclick = (event) => {
                event.stopPropagation();
                closeOutlinerTypeMenu(container);
                setOutlinerTypeFilter(option.value);
            };
            menu.appendChild(row);
        });

        container.appendChild(menu);
        windowRef.setTimeout(() => {
            const closeOnOutsideClick = (event) => {
                if (container.contains(event.target)) return;
                closeOutlinerTypeMenu(container);
                windowRef.removeEventListener('pointerdown', closeOnOutsideClick, true);
            };
            windowRef.addEventListener('pointerdown', closeOnOutsideClick, true);
        }, 0);
    }

    function ensureOutlinerSearchUi(contentDiv) {
        const container = contentDiv ? contentDiv.parentElement : null;
        if (!container) return;

        container.style.overflow = 'hidden';
        container.style.display = 'flex';
        container.style.flexDirection = 'column';
        contentDiv.style.flex = '1 1 auto';
        contentDiv.style.minHeight = '0';
        contentDiv.style.overflowY = 'auto';

        let searchBar = container.querySelector('.outliner-search-bar');
        if (searchBar) return;

        searchBar = documentRef.createElement('div');
        searchBar.className = 'outliner-search-bar';
        searchBar.style.padding = '7px 8px 6px';
        searchBar.style.borderBottom = '1px solid var(--editor-border)';
        searchBar.style.background = 'var(--editor-surface-0)';
        searchBar.style.flex = '0 0 auto';
        searchBar.style.position = 'relative';
        searchBar.style.display = 'flex';
        searchBar.style.alignItems = 'center';
        searchBar.style.gap = '6px';

        const typeButton = documentRef.createElement('button');
        typeButton.type = 'button';
        typeButton.className = 'outliner-type-filter-button';
        Object.assign(typeButton.style, {
            width: '28px',
            height: '26px',
            flex: '0 0 28px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-input-bg)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            padding: '0'
        });
        renderOutlinerTypeButton(typeButton);
        typeButton.onclick = (event) => {
            event.stopPropagation();
            const menuOpen = !!searchBar.querySelector('.outliner-type-filter-menu');
            closeOutlinerTypeMenu(searchBar);
            if (!menuOpen) openOutlinerTypeMenu(searchBar, typeButton);
        };

        const selectedOnlyButton = documentRef.createElement('button');
        selectedOnlyButton.type = 'button';
        selectedOnlyButton.className = 'outliner-selected-only-button';
        selectedOnlyButton.innerHTML = createOutlinerTypeIconHtml('cursor-select.svg', 16);
        Object.assign(selectedOnlyButton.style, {
            width: '28px', height: '26px', flex: '0 0 28px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid var(--editor-border-strong)', borderRadius: '4px',
            cursor: 'pointer', padding: '0'
        });
        renderOutlinerSelectedOnlyButton(selectedOnlyButton);
        selectedOnlyButton.onclick = (event) => {
            event.stopPropagation();
            setOutlinerSelectedOnly(windowRef.__outlinerSelectedOnly !== true);
        };

        const input = documentRef.createElement('input');
        input.type = 'text';
        input.className = 'outliner-search-input';
        input.placeholder = 'Search objects or bones...';
        input.value = windowRef.__outlinerSearchQuery || '';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.style.width = '100%';
        input.style.height = '26px';
        input.style.boxSizing = 'border-box';
        input.style.border = '1px solid var(--editor-border-strong)';
        input.style.borderRadius = '4px';
        input.style.background = 'var(--editor-input-bg)';
        input.style.color = 'var(--editor-text)';
        input.style.padding = '0 9px';
        input.style.fontSize = '12px';
        input.addEventListener('input', () => {
            filterOutlinerObjects(input.value);
        });

        searchBar.appendChild(input);
        searchBar.appendChild(typeButton);
        searchBar.appendChild(selectedOnlyButton);
        container.insertBefore(searchBar, contentDiv);
    }

    function getOutlinerSearchQuery(contentDiv) {
        const input = contentDiv && contentDiv.parentElement
            ? contentDiv.parentElement.querySelector('.outliner-search-input')
            : null;
        return normalizeSearchQuery(input ? input.value : windowRef.__outlinerSearchQuery);
    }

    function filterOutlinerObjects(value) {
        windowRef.__outlinerSearchQuery = String(value || '');
        documentRef.querySelectorAll('.outliner-search-input').forEach((input) => {
            if (input.value !== windowRef.__outlinerSearchQuery) {
                input.value = windowRef.__outlinerSearchQuery;
            }
        });
        refreshOutliner();
    }

    function refreshOutliner() {

            const engine = windowRef.engineRef;
            const containers = documentRef.querySelectorAll('.outliner-content-area');
            if (containers.length === 0 || !engine || !engine.gameObjects) return;

            if (typeof engine.ensureUniqueGameObjectNames === 'function') {
                const repairedNames = engine.ensureUniqueGameObjectNames();
                if (repairedNames > 0) {
                    if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
                    refreshInspectorValues();
                }
            }

            containers.forEach(contentDiv => {
                ensureOutlinerSearchUi(contentDiv);

                const scrollPos = contentDiv.scrollTop;
                contentDiv.innerHTML = '';
                const searchQuery = getOutlinerSearchQuery(contentDiv);
                const hasSearchQuery = searchQuery.length > 0;
                const typeFilter = getOutlinerTypeFilter();
                const hasTypeFilter = typeFilter !== 'All';
                const selectedOnly = windowRef.__outlinerSelectedOnly === true;
                const hasActiveFilter = hasSearchQuery || hasTypeFilter || selectedOnly;
                const modelFilterContexts = new Map();
                const selectionFilter = selectedOnly
                    ? createOutlinerSelectedOnlyFilter(
                        getSelectedObjectUUIDs(),
                        (go) => gameObjectMatchesSearch(go) && gameObjectMatchesTypeFilter(go, typeFilter),
                        (node, ownerGo) => outlinerModelNodeMatchesFilters(node, getModelFilterContext(ownerGo))
                    )
                    : null;
                let renderedObjectCount = 0;
                const visibleObjectUUIDs = [];

                // Drop on empty area to unparent
                contentDiv.ondragover = (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                };

                contentDiv.ondrop = (e) => {
                    e.preventDefault();
                    e.stopPropagation();

                    const draggedData = e.dataTransfer.getData('text/plain');
                    if (!draggedData) return;
                    const lowerData = draggedData.toLowerCase();

                    // CASE 1: PREFAB FROM ASSET BROWSER
                    if (lowerData.endsWith('.prefab')) {
                        windowRef.uiCreatePrefabProxy(draggedData);
                        return;
                    }

                    // CASE 2: MODEL FROM ASSET BROWSER (Create new GO with this mesh)
                    if (lowerData.endsWith('.model')) {
                        const name = draggedData.split('/').pop().replace('.model', '');
                        const cmd = new CreateObjectCommand(engine, name, 'GameObject');
                        windowRef.historyRef.execute(cmd);
                        const actor = engine.gameObjects.find(g => g.uuid === cmd.createdObjectUUID);
                        if (actor) {
                            windowRef.uiSetRenderMesh(actor.uuid, draggedData);
                        }
                        return;
                    }

                    // CASE 3: SCRIPT FROM ASSET BROWSER (Create empty GO with this script)
                    if (lowerData.endsWith('.js') || lowerData.endsWith('.py')) {
                        const name = draggedData.split('/').pop().replace(/\.(js|py)$/i, '');
                        const cmd = new CreateObjectCommand(engine, name, 'GameObject');
                        windowRef.historyRef.execute(cmd);
                        const actor = engine.gameObjects.find(g => g.uuid === cmd.createdObjectUUID);
                        if (actor) {
                            windowRef.uiAddScript(actor.uuid, draggedData);
                        }
                        return;
                    }

                    // CASE 4: REPARENTING GO WITHIN OUTLINER (Unparent if dropped on empty)
                    const draggedObj = engine.gameObjects.find(obj => obj.uuid === draggedData);

                    if (draggedObj && draggedObj.parent) {
                        // Only unparent if it has a parent
                        const targets = getDraggedObjectsForDrop(engine, draggedObj, null)
                            .filter((object) => object.parent);
                        executeReparentObjects(engine, targets, null, null, 'Unparent Selected Objects');
                    }
                };

                function checkNodeShouldRender(node, ownerGo) {
                    return isRenderableOutlinerModelNode(node, ownerGo);
                }

                function getModelFilterContext(ownerGo) {
                    if (!modelFilterContexts.has(ownerGo)) {
                        modelFilterContexts.set(ownerGo, createOutlinerModelFilterContext(ownerGo, searchQuery, typeFilter));
                    }
                    return modelFilterContexts.get(ownerGo);
                }

                function canModelNodesMatchActiveFilters() {
                    return selectedOnly || typeFilter === OUTLINER_BONE_PHYSICS_FILTER || (hasSearchQuery && !hasTypeFilter);
                }

                function modelNodeSubtreeMatchesFilters(node, ownerGo) {
                    if (!canModelNodesMatchActiveFilters()) return false;
                    if (selectionFilter) return selectionFilter.nodeSubtreeMatches(node, ownerGo);
                    return outlinerModelSubtreeMatchesFilters(node, getModelFilterContext(ownerGo));
                }

                function gameObjectModelSubtreeMatchesFilters(go) {
                    return !!(go && (go.type === 'GameObject' || selectedOnly)
                        && go.mesh && modelNodeSubtreeMatchesFilters(go.mesh, go));
                }

                function hasRenderableModelChildren(node, ownerGo) {
                    if (!node.children || node.children.length === 0) return false;

                    // Check direct model children
                    for (const child of node.children) {
                        if (checkNodeShouldRender(child, ownerGo)) return true;
                    }

                    // Check if any bone in this branch has GameObjects parented to it
                    const allGameObjects = windowRef.engineRef ? windowRef.engineRef.gameObjects : [];
                    const checkBonesRecursive = (n) => {
                        if (n.isBone) {
                            const hasGOChild = allGameObjects.some(go => go.parent === ownerGo && go.parentBoneName === n.name);
                            if (hasGOChild) return true;
                        }
                        if (n.children) {
                            for (const c of n.children) {
                                if (checkBonesRecursive(c)) return true;
                            }
                        }
                        return false;
                    };
                    if (checkBonesRecursive(node)) return true;

                    // Recursive check for more distant model nodes
                    for (const child of node.children) {
                        if (hasRenderableModelChildren(child, ownerGo)) return true;
                    }
                    return false;
                }

                function gameObjectMatchesSearch(go) {
                    if (!hasSearchQuery) return true;
                    return String(go && go.name ? go.name : '').toLowerCase().includes(searchQuery);
                }

                function gameObjectMatchesActiveFilters(go) {
                    if (selectionFilter) return selectionFilter.objectMatches(go);
                    return gameObjectMatchesSearch(go) && gameObjectMatchesTypeFilter(go, typeFilter);
                }

                function gameObjectSubtreeMatchesFilters(go) {
                    if (selectionFilter) return selectionFilter.objectSubtreeMatches(go);
                    if (!hasActiveFilter) return true;
                    if (gameObjectMatchesActiveFilters(go)) return true;
                    if (gameObjectModelSubtreeMatchesFilters(go)) return true;
                    if (!go || !go.children || go.children.length === 0) return false;
                    return go.children.some(child => gameObjectSubtreeMatchesFilters(child));
                }

                function renderGameObject(go, depth = 0) {
                    if (hasActiveFilter && !gameObjectSubtreeMatchesFilters(go)) return;

                    const selfMatchesActiveFilters = gameObjectMatchesActiveFilters(go);
                    const modelSubtreeMatches = gameObjectModelSubtreeMatchesFilters(go);
                    if ((hasTypeFilter || selectedOnly) && !selfMatchesActiveFilters && !modelSubtreeMatches) {
                        const promotedChildren = go.children
                            ? go.children.filter(child => gameObjectSubtreeMatchesFilters(child))
                            : [];
                        promotedChildren.forEach(child => renderGameObject(child, depth));
                        return;
                    }

                    const el = document.createElement('div');
                    el.className = 'outliner-item';
                    if (windowRef.isObjectSelected(go.uuid)) el.classList.add('selected');
                    if (isGameObjectCut(go.uuid)) el.style.opacity = '0.5';
                    el.setAttribute('data-uuid', go.uuid);
                    el.setAttribute('draggable', 'true');
                    el.style.paddingLeft = (depth * 20 + 10) + 'px';

                    const icon = getGameObjectIcon(go);
                    const stateIcons = getGameObjectStateIcons(go);
                    const itemTextStyle = go.invisible ? 'color:var(--editor-text-muted); opacity:0.58;' : '';

                    // Refinement: Only standard GameObjects show their model hierarchy if it has renderable nodes
                    const isStandardGO = go.type === 'GameObject' || selectedOnly;
                    const hasModel = isStandardGO && go.mesh && hasRenderableModelChildren(go.mesh, go);
                    const filterVisibleChildren = hasActiveFilter && go.children
                        ? go.children.filter(child => gameObjectSubtreeMatchesFilters(child))
                        : [];
                    const hasChildren = hasActiveFilter
                        ? filterVisibleChildren.length > 0 || modelSubtreeMatches
                        : (go.children && go.children.length > 0);

                    let expandBtn = '';
                    if (hasChildren || (!hasActiveFilter && hasModel)) {
                        const isExpanded = hasActiveFilter || windowRef.hierarchyExpandedState[go.uuid] === true;
                        expandBtn = `<span class="expand-btn" style="cursor:pointer; margin-right:5px; user-select:none;">${isExpanded ? '&#x25BE;' : '&#x25B8;'}</span>`;
                    } else {
                        expandBtn = '<span style="display:inline-block; width:16px; margin-right:5px;"></span>';
                    }

                    el.innerHTML = `${expandBtn}<span class="outliner-icon">${icon}</span><span class="outliner-name" style="${itemTextStyle}">${go.name}</span>${stateIcons}`;

                    // Click expand button
                    const expandBtnEl = el.querySelector('.expand-btn');
                    if (expandBtnEl) {
                        expandBtnEl.onclick = (e) => {
                            e.stopPropagation();
                            windowRef.hierarchyExpandedState[go.uuid] = !windowRef.hierarchyExpandedState[go.uuid];
                            refreshOutliner();
                        };
                    }

                    // Click to select (with Shift support)
                    el.onclick = (e) => {
                        if (e.target.classList.contains('expand-btn')) return;
                        if (e.shiftKey) {
                            selectOutlinerRange(go.uuid, visibleObjectUUIDs);
                            return;
                        }
                        windowRef.selectGameObject(go.uuid, e.ctrlKey || e.metaKey);
                        windowRef.__outlinerLastSelectedUUID = go.uuid;
                    };

                    // Context menu
                    el.oncontextmenu = (e) => {
                        showGameObjectContextMenu(e, go);
                    };

                    // Drag events
                    el.ondragstart = (e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', go.uuid);
                        el.style.opacity = '0.5';
                    };

                    el.ondragend = (e) => {
                        el.style.opacity = '1';
                    };

                    el.ondragover = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'move';
                        el.style.background = 'var(--editor-border-strong)';
                    };

                    el.ondragleave = (e) => {
                        el.style.background = '';
                    };

                    el.ondrop = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        el.style.background = '';

                        const draggedData = e.dataTransfer.getData('text/plain');
                        if (!draggedData) return;

                        const lowerData = draggedData.toLowerCase();

                        if (lowerData.endsWith('.model')) {
                            windowRef.uiSetRenderMesh(go.uuid, draggedData);
                            return;
                        }

                        if (lowerData.endsWith('.js') || lowerData.endsWith('.py')) {
                            windowRef.uiAddScript(go.uuid, draggedData);
                            return;
                        }

                        if (lowerData.endsWith('.mat')) {
                            windowRef.uiSetMaterial(go.uuid, draggedData);
                            return;
                        }

                        if (lowerData.endsWith('.prefab')) {
                            const name = draggedData.split('/').pop().replace('.prefab', '');
                            const relPath = windowRef.relativizePath(draggedData);
                            const cmd = new CreateObjectCommand(engine, name, 'PrefabActor', relPath);
                            windowRef.historyRef.execute(cmd);
                            const actor = engine.gameObjects.find(g => g.uuid === cmd.createdObjectUUID);
                            if (actor) {
                                const reparentCmd = new ReparentCommand(engine, actor.uuid, go.uuid, null);
                                windowRef.historyRef.execute(reparentCmd);
                            }
                            refreshOutliner();
                            return;
                        }

                        const draggedObj = engine.gameObjects.find(obj => obj.uuid === draggedData);
                        if (!draggedObj || draggedObj.uuid === go.uuid) return;

                        const targets = getDraggedObjectsForDrop(engine, draggedObj, go);
                        if (targets.length === 0) {
                            windowRef.showToast("Cannot parent to descendant!", "error");
                            return;
                        }

                        executeReparentObjects(engine, targets, go.uuid, null, 'Reparent Selected Objects');
                    };

                    const showObjectRow = !selectedOnly || selfMatchesActiveFilters;
                    if (showObjectRow) {
                        contentDiv.appendChild(el);
                        renderedObjectCount += 1;
                        visibleObjectUUIDs.push(go.uuid);
                    }

                    function renderModelNode(node, ownerGo, d) {
                        if (hasActiveFilter && !modelNodeSubtreeMatchesFilters(node, ownerGo)) return;
                        const shouldRender = checkNodeShouldRender(node, ownerGo)
                            && (!selectionFilter || selectionFilter.nodeMatches(node, ownerGo));

                        if (shouldRender) {
                            const nodeId = ownerGo.uuid + "_node_" + node.name;
                            const nodeEl = document.createElement('div');
                            nodeEl.className = 'outliner-item model-node';
                            if (windowRef.isObjectSelected(nodeId)) nodeEl.classList.add('selected');
                            nodeEl.style.paddingLeft = (d * 20 + 20) + 'px';
                            nodeEl.style.color = 'var(--editor-text-soft)';
                            nodeEl.style.fontSize = '11px';
                            nodeEl.style.fontStyle = 'italic';

                            const isBone = node.isBone;
                            const isArmature = node.name && node.name.toLowerCase().includes('armature');
                            const nodeIcon = isBone
                                ? createOutlinerImageIcon('bone.svg')
                                : (isArmature ? createOutlinerImageIcon('armature.svg') : createOutlinerImageIcon('mesh.svg'));
                            const modelFilterContext = getModelFilterContext(ownerGo);
                            const hasBonePhysics = isBone && modelFilterContext.enabledBoneNames.has(String(node.name || ''));
                            const bonePhysicsIcon = hasBonePhysics
                                ? createOutlinerStateIcon('physic.svg', 'Bone Physics enabled', 'var(--editor-accent)')
                                : '';
                            // nodeId already defined above

                            let nodeExpandBtn = '';
                            const hasModelChildren = hasActiveFilter
                                ? (node.children || []).some((child) => modelNodeSubtreeMatchesFilters(child, ownerGo))
                                : hasRenderableModelChildren(node, ownerGo);
                            const boneGameObjectChildren = isBone
                                ? ownerGo.children.filter((child) => (
                                    child.parentBoneName === node.name
                                    && (!hasActiveFilter || gameObjectSubtreeMatchesFilters(child))
                                ))
                                : [];
                            const hasChildren = hasModelChildren || boneGameObjectChildren.length > 0;

                            if (hasChildren) {
                                const isExpanded = hasActiveFilter || windowRef.hierarchyExpandedState[nodeId] === true;
                                nodeExpandBtn = `<span class="expand-btn" style="cursor:pointer; margin-right:5px; user-select:none;">${isExpanded ? '&#x25BE;' : '&#x25B8;'}</span>`;
                            } else {
                                nodeExpandBtn = '<span style="display:inline-block; width:16px; margin-right:5px;"></span>';
                            }

                            nodeEl.innerHTML = `${nodeExpandBtn}<span class="outliner-icon">${nodeIcon}</span>${node.name || 'Node'}${bonePhysicsIcon}`;

                            // Click to select
                            nodeEl.onclick = (e) => {
                                if (e.target.classList.contains('expand-btn')) return;
                                e.stopPropagation();
                                windowRef.selectGameObject(nodeId, e.shiftKey);
                            };
                            if (isBone) {
                                nodeEl.oncontextmenu = (e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (!windowRef.isObjectSelected(nodeId)) windowRef.selectGameObject(nodeId);
                                    showGameObjectContextMenu(e, {
                                        uuid: nodeId,
                                        type: 'Bone',
                                        mesh: node,
                                        parent: ownerGo
                                    }, { selectOnOpen: false });
                                };
                            }

                            const exBtn = nodeEl.querySelector('.expand-btn');
                            if (exBtn) {
                                exBtn.onclick = (e) => {
                                    e.stopPropagation();
                                    windowRef.hierarchyExpandedState[nodeId] = !windowRef.hierarchyExpandedState[nodeId];
                                    refreshOutliner();
                                }
                            }

                            if (isBone) {
                                nodeEl.ondragover = (e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    nodeEl.style.background = '#2c4f2c';
                                };
                                nodeEl.ondragleave = (e) => {
                                    nodeEl.style.background = '';
                                };
                                nodeEl.ondrop = (e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    nodeEl.style.background = '';
                                    const draggedUuid = e.dataTransfer.getData('text/plain');
                                    if (!draggedUuid) return;
                                    const dObj = engine.gameObjects.find(obj => obj.uuid === draggedUuid);
                                    if (!dObj || dObj.uuid === ownerGo.uuid) return;
                                    const targets = getDraggedObjectsForDrop(engine, dObj, ownerGo);
                                    if (targets.length === 0) {
                                        windowRef.showToast("Cannot parent to descendant!", "error");
                                        return;
                                    }
                                    executeReparentObjects(engine, targets, ownerGo.uuid, node.name, 'Reparent Selected Objects To Bone');
                                };
                            }

                            contentDiv.appendChild(nodeEl);
                            if (selectedOnly) renderedObjectCount += 1;

                            if (node.children && node.children.length > 0) {
                                const isExpanded = hasActiveFilter || windowRef.hierarchyExpandedState[nodeId] === true;
                                if (isExpanded) {
                                    node.children.forEach(child => renderModelNode(child, ownerGo, d + 1));
                                }
                            }

                            // RENDER GAMEOBJECTS PARENTED TO THIS BONE
                            if (isBone) {
                                const isExpanded = hasActiveFilter || windowRef.hierarchyExpandedState[nodeId] === true;
                                if (isExpanded) {
                                    boneGameObjectChildren.forEach(child => renderGameObject(child, d + 1));
                                }
                            }
                        } else {
                            // Transparent traverse: Skip this node but still traverse its children (at the same indentation level)
                            if (node.children) {
                                node.children.forEach(child => renderModelNode(child, ownerGo, d));
                            }
                            if (selectedOnly && node.isBone) {
                                ownerGo.children?.filter((child) => child.parentBoneName === node.name
                                    && gameObjectSubtreeMatchesFilters(child))
                                    .forEach((child) => renderGameObject(child, d));
                            }
                        }
                    }

                    const isExpanded = hasActiveFilter || windowRef.hierarchyExpandedState[go.uuid] === true;
                    if (isExpanded) {
                        if (go.children && go.children.length > 0) {
                            // Only render children that are NOT parented to bones (those will be rendered by renderModelNode)
                            const directChildren = selectedOnly
                                ? filterVisibleChildren.filter((child) => !child.parentBoneName
                                    || !go.mesh?.getObjectByName?.(child.parentBoneName))
                                : hasActiveFilter
                                ? filterVisibleChildren
                                : go.children.filter(c => !c.parentBoneName);
                            directChildren.forEach(child => renderGameObject(child, depth + (showObjectRow ? 1 : 0)));
                        }
                        if (hasModel && (!hasActiveFilter || modelSubtreeMatches)) {
                            go.mesh.children.forEach(child => renderModelNode(child, go, depth + (showObjectRow ? 1 : 0)));
                        }
                    }
                }

                // Render only root objects (those without parents)
                const rootObjects = engine.gameObjects.filter(go => !go.parent);
                rootObjects.forEach(go => renderGameObject(go, 0));

                if (hasActiveFilter && renderedObjectCount === 0) {
                    const empty = documentRef.createElement('div');
                    empty.style.padding = '14px 12px';
                    empty.style.color = 'var(--editor-text-muted)';
                    empty.style.fontSize = '12px';
                    empty.textContent = selectedOnly ? 'No selected objects or bones' : 'No objects found';
                    contentDiv.appendChild(empty);
                }

                contentDiv.scrollTop = scrollPos;
            });
    }

    const controller = {
        refreshOutliner,
        filterOutlinerObjects,
        showGameObjectContextMenu,
        installGlobals() {
            windowRef.refreshOutliner = refreshOutliner;
            windowRef.filterOutlinerObjects = filterOutlinerObjects;
            windowRef.showGameObjectContextMenu = showGameObjectContextMenu;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__outlinerController = controller;
    setEditorContextValue('outlinerController', controller);
    return controller;
}
