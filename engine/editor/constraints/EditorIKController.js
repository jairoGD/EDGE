import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    collectEditorBoneIKChain,
    normalizeEditorBoneIKSettingsList,
    upsertEditorBoneIKSettings
} from '../../shared/EditorBoneIK.js?v=4';

const IK_HANDLE_LAYER = 1;
const IK_SOLVER_ITERATIONS = 12;

function quaternionsMatch(a, b, epsilon = 1e-7) {
    if (!a || !b || typeof a.dot !== 'function') return false;
    return 1 - Math.abs(a.dot(b)) <= epsilon;
}

function setBoneWorldQuaternion(THREE, bone, worldQuaternion) {
    const parentWorldQuaternion = bone.parent && typeof bone.parent.getWorldQuaternion === 'function'
        ? bone.parent.getWorldQuaternion(new THREE.Quaternion())
        : new THREE.Quaternion();
    bone.quaternion.copy(parentWorldQuaternion.invert().multiply(worldQuaternion)).normalize();
    if (typeof bone.updateMatrix === 'function') bone.updateMatrix();
    if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(false, true);
}

function runCCDPass(THREE, chain, targetWorld, iterations) {
    const effector = chain[chain.length - 1];
    for (let iteration = 0; iteration < iterations; iteration++) {
        let changed = false;
        for (let index = chain.length - 2; index >= 0; index--) {
            const link = chain[index];
            if (typeof link.updateWorldMatrix === 'function') link.updateWorldMatrix(true, true);
            const linkPosition = link.getWorldPosition(new THREE.Vector3());
            const effectorPosition = effector.getWorldPosition(new THREE.Vector3());
            const toEffector = effectorPosition.sub(linkPosition);
            const toTarget = targetWorld.clone().sub(linkPosition);
            if (toEffector.lengthSq() < 1e-12 || toTarget.lengthSq() < 1e-12) continue;
            toEffector.normalize();
            toTarget.normalize();
            const dot = THREE.MathUtils.clamp(toEffector.dot(toTarget), -1, 1);
            if (dot > 0.999999) continue;
            const delta = new THREE.Quaternion().setFromUnitVectors(toEffector, toTarget);
            const currentWorld = link.getWorldQuaternion(new THREE.Quaternion());
            setBoneWorldQuaternion(THREE, link, delta.multiply(currentWorld).normalize());
            changed = true;
        }
        const remaining = effector.getWorldPosition(new THREE.Vector3()).distanceToSquared(targetWorld);
        if (!changed || remaining < 1e-10) break;
    }
}

function resolveStablePoleDirection(THREE, rootPosition, middlePosition, targetPosition, poleWorld, poleAngleRadians, continuity) {
    const axis = targetPosition.clone().sub(rootPosition);
    if (axis.lengthSq() < 1e-12) return null;
    axis.normalize();

    const projectToPlane = (value) => value.addScaledVector(axis, -value.dot(axis));
    const rawPole = poleWorld
        ? projectToPlane(poleWorld.clone().sub(rootPosition))
        : new THREE.Vector3();
    const currentBend = projectToPlane(middlePosition.clone().sub(rootPosition));
    const previous = continuity?.lastPoleDirection?.clone?.() || null;
    if (previous) projectToPlane(previous);

    let poleDirection = rawPole;
    let angleAlreadyApplied = false;
    const singularThresholdSq = 1e-8;
    if (poleDirection.lengthSq() < singularThresholdSq && previous?.lengthSq() >= singularThresholdSq) {
        poleDirection = previous;
        angleAlreadyApplied = true;
    }
    if (poleDirection.lengthSq() < singularThresholdSq && currentBend.lengthSq() >= singularThresholdSq) {
        poleDirection = currentBend;
    }
    if (poleDirection.lengthSq() < singularThresholdSq) {
        poleDirection.set(0, 0, 1);
        projectToPlane(poleDirection);
    }
    if (poleDirection.lengthSq() < singularThresholdSq) {
        poleDirection.set(1, 0, 0);
        projectToPlane(poleDirection);
    }
    if (poleDirection.lengthSq() < singularThresholdSq) return null;
    poleDirection.normalize();

    if (!angleAlreadyApplied && Number.isFinite(poleAngleRadians) && Math.abs(poleAngleRadians) > 1e-8) {
        poleDirection.applyQuaternion(
            new THREE.Quaternion().setFromAxisAngle(axis, poleAngleRadians)
        ).normalize();
    }
    if (continuity) continuity.lastPoleDirection = poleDirection.clone();
    return { axis, poleDirection };
}

function solveTwoBoneIKChain(THREE, chain, targetWorld, poleWorld, poleAngleRadians, continuity) {
    if (chain.length !== 3) return false;
    const root = chain[0];
    const middle = chain[1];
    const effector = chain[2];
    root.updateWorldMatrix?.(true, true);

    const rootPosition = root.getWorldPosition(new THREE.Vector3());
    const middlePosition = middle.getWorldPosition(new THREE.Vector3());
    const effectorPosition = effector.getWorldPosition(new THREE.Vector3());
    const firstLength = Math.sqrt(middlePosition.distanceToSquared(rootPosition));
    const secondLength = Math.sqrt(effectorPosition.distanceToSquared(middlePosition));
    if (firstLength < 1e-8 || secondLength < 1e-8) return false;

    const targetVector = targetWorld.clone().sub(rootPosition);
    const targetDistance = Math.sqrt(targetVector.lengthSq());
    if (targetDistance < 1e-8) return false;
    const stablePole = resolveStablePoleDirection(
        THREE,
        rootPosition,
        middlePosition,
        targetWorld,
        poleWorld,
        poleAngleRadians,
        continuity
    );
    if (!stablePole) return false;

    const minimumReach = Math.abs(firstLength - secondLength) + 1e-7;
    const maximumReach = Math.max(minimumReach, firstLength + secondLength - 1e-7);
    const solvedDistance = THREE.MathUtils.clamp(targetDistance, minimumReach, maximumReach);
    const alongDistance = (
        (firstLength * firstLength)
        - (secondLength * secondLength)
        + (solvedDistance * solvedDistance)
    ) / (2 * solvedDistance);
    const bendDistance = Math.sqrt(Math.max(0, (firstLength * firstLength) - (alongDistance * alongDistance)));
    const desiredMiddle = rootPosition.clone()
        .addScaledVector(stablePole.axis, alongDistance)
        .addScaledVector(stablePole.poleDirection, bendDistance);

    const currentFirstDirection = middlePosition.clone().sub(rootPosition).normalize();
    const desiredFirstDirection = desiredMiddle.clone().sub(rootPosition).normalize();
    const rootDelta = new THREE.Quaternion().setFromUnitVectors(currentFirstDirection, desiredFirstDirection);
    const rootWorldQuaternion = root.getWorldQuaternion(new THREE.Quaternion());
    setBoneWorldQuaternion(THREE, root, rootDelta.multiply(rootWorldQuaternion).normalize());

    root.updateWorldMatrix?.(true, true);
    const solvedMiddlePosition = middle.getWorldPosition(new THREE.Vector3());
    const solvedEffectorPosition = effector.getWorldPosition(new THREE.Vector3());
    const currentSecondDirection = solvedEffectorPosition.clone().sub(solvedMiddlePosition);
    const desiredSecondDirection = targetWorld.clone().sub(solvedMiddlePosition);
    if (currentSecondDirection.lengthSq() < 1e-12 || desiredSecondDirection.lengthSq() < 1e-12) return true;
    currentSecondDirection.normalize();
    desiredSecondDirection.normalize();
    const middleDelta = new THREE.Quaternion().setFromUnitVectors(currentSecondDirection, desiredSecondDirection);
    const middleWorldQuaternion = middle.getWorldQuaternion(new THREE.Quaternion());
    setBoneWorldQuaternion(THREE, middle, middleDelta.multiply(middleWorldQuaternion).normalize());
    return true;
}

function applyPoleDirection(THREE, chain, poleWorld, poleAngleRadians = 0) {
    if (!poleWorld || chain.length < 3) return;
    const root = chain[0];
    const effector = chain[chain.length - 1];
    const bendBone = chain[Math.max(1, Math.floor((chain.length - 1) / 2))];
    if (!bendBone || bendBone === effector) return;

    const rootPosition = root.getWorldPosition(new THREE.Vector3());
    const effectorPosition = effector.getWorldPosition(new THREE.Vector3());
    const axis = effectorPosition.clone().sub(rootPosition);
    if (axis.lengthSq() < 1e-12) return;
    axis.normalize();

    const bendDirection = bendBone.getWorldPosition(new THREE.Vector3()).sub(rootPosition);
    const poleDirection = poleWorld.clone().sub(rootPosition);
    bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
    poleDirection.addScaledVector(axis, -poleDirection.dot(axis));
    if (bendDirection.lengthSq() < 1e-12 || poleDirection.lengthSq() < 1e-12) return;
    bendDirection.normalize();
    poleDirection.normalize();
    if (Number.isFinite(poleAngleRadians) && Math.abs(poleAngleRadians) > 1e-8) {
        poleDirection.applyQuaternion(
            new THREE.Quaternion().setFromAxisAngle(axis, poleAngleRadians)
        ).normalize();
    }

    const sin = axis.dot(bendDirection.clone().cross(poleDirection));
    const cos = THREE.MathUtils.clamp(bendDirection.dot(poleDirection), -1, 1);
    const angle = Math.atan2(sin, cos);
    if (!Number.isFinite(angle) || Math.abs(angle) < 1e-8) return;
    const poleRotation = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    const rootWorldQuaternion = root.getWorldQuaternion(new THREE.Quaternion());
    setBoneWorldQuaternion(THREE, root, poleRotation.multiply(rootWorldQuaternion).normalize());
}

export function solveEditorBoneIKChain(THREE, chain, targetWorld, poleWorld = null, poleAngleRadians = 0, continuity = null) {
    if (!THREE || !Array.isArray(chain) || chain.length < 2 || !targetWorld) return false;
    if (chain.length === 3
        && solveTwoBoneIKChain(THREE, chain, targetWorld, poleWorld, poleAngleRadians, continuity)) {
        return true;
    }
    runCCDPass(THREE, chain, targetWorld, IK_SOLVER_ITERATIONS);
    applyPoleDirection(THREE, chain, poleWorld, poleAngleRadians);
    runCCDPass(THREE, chain, targetWorld, 3);
    return true;
}

function resolveBoneByName(owner, boneName) {
    if (!owner?.mesh || !boneName) return null;
    const direct = typeof owner.mesh.getObjectByName === 'function'
        ? owner.mesh.getObjectByName(boneName)
        : null;
    if (direct?.isBone === true) return direct;
    let found = null;
    owner.mesh.traverse?.((node) => {
        if (!found && node?.isBone === true && String(node.name || '') === boneName) found = node;
    });
    return found;
}

export function createEditorIKController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREE = options.THREE || globalThis.THREE;
    if (!windowRef || !documentRef || !THREE) return null;
    if (windowRef.__editorIKController) return windowRef.__editorIKController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function'
        ? (options.getSelectedObjects() || [])
        : (windowRef.getSelectedObjects?.() || []));
    const states = new Map();
    const helperEntries = new Map();
    const selectionObjects = new Map();
    let helpersRoot = null;
    let animationFrame = null;
    let suspended = false;

    function stateKey(owner, boneName) {
        return `${String(owner?.uuid || '')}:${String(boneName || '')}`;
    }

    function setObjectLayer(object) {
        object?.traverse?.((node) => node.layers?.set?.(IK_HANDLE_LAYER));
    }

    function ensureHelpersRoot() {
        const engine = getEngine();
        if (helpersRoot || !engine?.gizmoScene) return helpersRoot;
        helpersRoot = new THREE.Group();
        helpersRoot.name = 'EditorIKHelpers';
        helpersRoot.visible = false;
        setObjectLayer(helpersRoot);
        engine.gizmoScene.add(helpersRoot);
        return helpersRoot;
    }

    function createHelperEntry(key) {
        const root = ensureHelpersRoot();
        if (!root) return null;
        if (helperEntries.has(key)) return helperEntries.get(key);

        const group = new THREE.Group();
        group.name = `EditorIKConstraint_${key}`;
        group.userData.editorIKKey = key;

        const targetHandle = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.16, 0),
            new THREE.MeshBasicMaterial({ color: 0xffb13b, depthTest: false, depthWrite: false, transparent: true, opacity: 0.96 })
        );
        targetHandle.name = 'EditorIKTargetHandle';
        targetHandle.renderOrder = 2300;
        targetHandle.userData.editorIKHandle = 'target';
        targetHandle.userData.editorIKKey = key;

        const poleHandle = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 14, 10),
            new THREE.MeshBasicMaterial({ color: 0x42d6ff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.96 })
        );
        poleHandle.name = 'EditorIKPoleHandle';
        poleHandle.renderOrder = 2300;
        poleHandle.userData.editorIKHandle = 'pole';
        poleHandle.userData.editorIKKey = key;

        const lineGeometry = new THREE.BufferGeometry();
        lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
        const guideLines = new THREE.LineSegments(
            lineGeometry,
            new THREE.LineDashedMaterial({ color: 0x65cfff, dashSize: 0.12, gapSize: 0.08, depthTest: false, depthWrite: false, transparent: true, opacity: 0.72 })
        );
        guideLines.name = 'EditorIKGuideLines';
        guideLines.renderOrder = 2299;
        group.add(guideLines, targetHandle, poleHandle);
        setObjectLayer(group);
        root.add(group);
        const entry = { key, group, targetHandle, poleHandle, guideLines, context: null };
        const createSelectionObject = (type, mesh) => {
            const uuid = `editor-ik-handle:${key}:${type}`;
            const object = {
                uuid,
                name: type === 'target' ? 'IK Target' : 'IK Pole',
                type: 'IKHandle',
                mesh,
                isVirtual: true,
                isEditorIKHandle: true,
                editorIKHandleType: type,
                editorIKKey: key,
                parent: null,
                syncEditorTransform() {
                    syncHelperEntry(entry, type);
                }
            };
            mesh.userData.gameObject = object;
            selectionObjects.set(uuid, object);
            return object;
        };
        entry.targetSelection = createSelectionObject('target', targetHandle);
        entry.poleSelection = createSelectionObject('pole', poleHandle);
        helperEntries.set(key, entry);
        return entry;
    }

    function hideHelpers() {
        if (helpersRoot) helpersRoot.visible = false;
        helperEntries.forEach((entry) => {
            entry.group.visible = false;
            entry.context = null;
        });
    }

    function collectOwners(engine) {
        const result = [];
        const seen = new Set();
        const visit = (owner) => {
            if (!owner || seen.has(owner)) return;
            seen.add(owner);
            result.push(owner);
            (Array.isArray(owner.children) ? owner.children : []).forEach(visit);
        };
        (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []).forEach(visit);
        return result;
    }

    function restoreState(state) {
        if (!state?.chain || !state.baseQuaternions) return;
        state.chain.slice(0, -1).forEach((bone) => {
            const base = state.baseQuaternions.get(bone);
            if (!base || !bone?.quaternion) return;
            bone.quaternion.copy(base);
            bone.updateMatrix?.();
        });
        state.chain[0]?.updateWorldMatrix?.(true, true);
    }

    function clearState(key) {
        const state = states.get(key);
        if (state) restoreState(state);
        states.delete(key);
    }

    function prepareState(owner, settings, chain) {
        const key = stateKey(owner, settings.boneName);
        const signature = `${chain.map((bone) => String(bone.uuid || bone.name || '')).join('|')}@${settings.referenceBoneName}`;
        let state = states.get(key);
        if (!state || state.signature !== signature) {
            if (state) restoreState(state);
            state = {
                owner,
                settings,
                chain,
                signature,
                baseQuaternions: new Map(),
                appliedQuaternions: new Map(),
                defaultTargetPosition: null,
                defaultPolePosition: null,
                lastPoleDirection: null
            };
            chain.slice(0, -1).forEach((bone) => state.baseQuaternions.set(bone, bone.quaternion.clone()));
            states.set(key, state);
        } else {
            state.settings = settings;
            state.chain = chain;
            chain.slice(0, -1).forEach((bone) => {
                const applied = state.appliedQuaternions.get(bone);
                if (applied && quaternionsMatch(bone.quaternion, applied)) {
                    const base = state.baseQuaternions.get(bone);
                    if (base) bone.quaternion.copy(base);
                } else {
                    state.baseQuaternions.set(bone, bone.quaternion.clone());
                }
                bone.updateMatrix?.();
            });
            chain[0]?.updateWorldMatrix?.(true, true);
        }
        state.appliedQuaternions.clear();
        return state;
    }

    function resolveHandleReference(owner, settings) {
        return resolveBoneByName(owner, settings.referenceBoneName) || owner?.mesh || null;
    }

    function storedPositionToWorld(reference, stored) {
        if (!stored || !reference) return null;
        reference.updateWorldMatrix?.(true, false);
        return reference.localToWorld(new THREE.Vector3(stored.x, stored.y, stored.z));
    }

    function worldPositionToStored(reference, worldPosition) {
        if (!reference) return { x: worldPosition.x, y: worldPosition.y, z: worldPosition.z };
        reference.updateWorldMatrix?.(true, false);
        const local = reference.worldToLocal(worldPosition.clone());
        return { x: local.x, y: local.y, z: local.z };
    }

    function syncHelperEntry(entry, handleType) {
        const context = entry?.context;
        const selection = handleType === 'target' ? entry?.targetSelection : entry?.poleSelection;
        const handle = selection?.mesh;
        if (!context?.state?.owner || !handle) return false;
        handle.updateWorldMatrix?.(true, false);
        const worldPosition = handle.getWorldPosition(new THREE.Vector3());
        const patchKey = handleType === 'target' ? 'targetPosition' : 'polePosition';
        const next = upsertEditorBoneIKSettings(
            context.state.owner,
            context.state.settings.boneName,
            { [patchKey]: worldPositionToStored(context.reference, worldPosition) }
        );
        context.state.settings = next;
        windowRef.markSceneDirty?.();
        return true;
    }

    function createDefaultPoleWorld(state, rootWorld, effectorWorld) {
        const axis = effectorWorld.clone().sub(rootWorld);
        if (axis.lengthSq() < 1e-10) axis.set(0, 1, 0);
        axis.normalize();
        const midpoint = rootWorld.clone().lerp(effectorWorld, 0.5);
        const bendIndex = Math.max(1, Math.floor((state.chain.length - 1) / 2));
        const bendBone = state.chain[Math.min(bendIndex, state.chain.length - 2)];
        const bendDirection = bendBone.getWorldPosition(new THREE.Vector3()).sub(midpoint);
        bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
        if (bendDirection.lengthSq() < 1e-10) {
            const rootWorldQuaternion = state.chain[0].getWorldQuaternion(new THREE.Quaternion());
            bendDirection.set(0, 0, 1).applyQuaternion(rootWorldQuaternion);
            bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
        }
        if (bendDirection.lengthSq() < 1e-10) {
            bendDirection.set(1, 0, 0);
            bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
        }
        bendDirection.normalize();
        const lateralDirection = axis.clone().cross(bendDirection).normalize();
        const offset = state.settings.poleOffset || { x: 0, y: 0, z: 0.45 };
        return midpoint
            .addScaledVector(lateralDirection, offset.x)
            .addScaledVector(axis, offset.y)
            .addScaledVector(bendDirection, offset.z);
    }

    function resolveConstraintPositions(state) {
        const root = state.chain[0];
        const effector = state.chain[state.chain.length - 1];
        const rootWorld = root.getWorldPosition(new THREE.Vector3());
        const effectorWorld = effector.getWorldPosition(new THREE.Vector3());
        const reference = resolveHandleReference(state.owner, state.settings);
        if (!state.defaultTargetPosition) {
            state.defaultTargetPosition = worldPositionToStored(reference, effectorWorld);
        }
        if (!state.defaultPolePosition) {
            state.defaultPolePosition = worldPositionToStored(
                reference,
                createDefaultPoleWorld(state, rootWorld, effectorWorld)
            );
        }
        return {
            reference,
            targetWorld: storedPositionToWorld(
                reference,
                state.settings.targetPosition || state.defaultTargetPosition
            ),
            poleWorld: storedPositionToWorld(
                reference,
                state.settings.polePosition || state.defaultPolePosition
            )
        };
    }

    function updateConstraint(owner, settings) {
        const root = resolveBoneByName(owner, settings.boneName);
        const chain = collectEditorBoneIKChain(root, settings.parentDepth);
        if (chain.length < 2) {
            clearState(stateKey(owner, settings.boneName));
            return null;
        }
        const state = prepareState(owner, settings, chain);
        const positions = resolveConstraintPositions(state);
        const poleAngleRadians = (Number(settings.poleAngle) || 0) * (Math.PI / 180);
        solveEditorBoneIKChain(THREE, chain, positions.targetWorld, positions.poleWorld, poleAngleRadians, state);
        chain.slice(0, -1).forEach((bone) => state.appliedQuaternions.set(bone, bone.quaternion.clone()));
        return { state, ...positions };
    }

    function updateGuideGeometry(entry, context) {
        if (!entry?.guideLines || !context) return;
        const root = context.state.chain[0].getWorldPosition(new THREE.Vector3());
        const bendIndex = Math.max(1, Math.floor((context.state.chain.length - 1) / 2));
        const bend = context.state.chain[bendIndex].getWorldPosition(new THREE.Vector3());
        const positions = entry.guideLines.geometry.getAttribute('position');
        positions.setXYZ(0, root.x, root.y, root.z);
        positions.setXYZ(1, context.targetWorld.x, context.targetWorld.y, context.targetWorld.z);
        positions.setXYZ(2, bend.x, bend.y, bend.z);
        positions.setXYZ(3, context.poleWorld.x, context.poleWorld.y, context.poleWorld.z);
        positions.needsUpdate = true;
        entry.guideLines.computeLineDistances();
    }

    function updateHelpers(activeContexts) {
        const engine = getEngine();
        if (!ensureHelpersRoot() || engine?.isPlaying === true) {
            hideHelpers();
            return;
        }
        const selectedObjects = getSelectedObjects();
        const selectedBone = selectedObjects.find((object) => object?.isVirtual === true && object.type === 'Bone');
        const selectedHandle = selectedObjects.find((object) => object?.isEditorIKHandle === true);
        const selectedKey = selectedHandle?.editorIKKey || (selectedBone?.parent && selectedBone?.name
            ? stateKey(selectedBone.parent, selectedBone.name)
            : '');
        helperEntries.forEach((entry, key) => {
            if (activeContexts.has(key)) return;
            entry.group.visible = false;
            entry.context = null;
        });
        activeContexts.forEach((context, key) => {
            const entry = createHelperEntry(key);
            if (!entry) return;
            entry.context = context;
            entry.targetSelection.parent = context.state.owner;
            entry.poleSelection.parent = context.state.owner;
            entry.targetSelection.name = `${context.state.settings.boneName} IK Target`;
            entry.poleSelection.name = `${context.state.settings.boneName} IK Pole`;
            entry.targetHandle.position.copy(context.targetWorld);
            entry.poleHandle.position.copy(context.poleWorld);
            entry.targetHandle.quaternion.identity();
            entry.poleHandle.quaternion.identity();
            const camera = engine?.camera;
            const distance = camera?.position ? camera.position.distanceTo(context.targetWorld) : 8;
            const scale = Math.max(0.5, distance * 0.04);
            entry.targetHandle.scale.setScalar(scale);
            entry.poleHandle.scale.setScalar(scale);
            const constraintSelected = key === selectedKey;
            const targetSelected = selectedHandle?.uuid === entry.targetSelection.uuid
                || (!selectedHandle && constraintSelected);
            const poleSelected = selectedHandle?.uuid === entry.poleSelection.uuid
                || (!selectedHandle && constraintSelected);
            entry.targetHandle.material.color.setHex(targetSelected ? 0xffd075 : 0xff9d24);
            entry.poleHandle.material.color.setHex(poleSelected ? 0x91efff : 0x2cbfe5);
            entry.guideLines.material.opacity = constraintSelected ? 0.82 : 0.52;
            updateGuideGeometry(entry, context);
            entry.group.visible = true;
        });
        helpersRoot.visible = activeContexts.size > 0;
    }

    function resolveSelectionObject(uuid) {
        const object = selectionObjects.get(String(uuid || '')) || null;
        if (!object) return null;
        const entry = helperEntries.get(object.editorIKKey);
        return entry?.group?.visible && entry.context ? object : null;
    }

    function raycastHandle(raycasterRef) {
        if (!raycasterRef || !helpersRoot?.visible) return null;
        const handles = [];
        helperEntries.forEach((entry) => {
            if (!entry.group.visible || !entry.context) return;
            handles.push(entry.targetHandle, entry.poleHandle);
        });
        if (!handles.length) return null;
        const hit = raycasterRef.intersectObjects(handles, false)[0];
        const key = hit?.object?.userData?.editorIKKey;
        const type = hit?.object?.userData?.editorIKHandle;
        const entry = key ? helperEntries.get(key) : null;
        const object = type === 'target' ? entry?.targetSelection : entry?.poleSelection;
        if (!object) return null;
        return { ...object, viewportHitDistance: Number(hit.distance) || 0 };
    }

    function update() {
        const engine = getEngine();
        if (suspended || !engine || engine.isEditorMode === false || engine.isPlaying === true) {
            states.forEach((state) => restoreState(state));
            states.clear();
            hideHelpers();
            return false;
        }

        const activeKeys = new Set();
        const activeContexts = new Map();
        collectOwners(engine).forEach((owner) => {
            const settingsList = normalizeEditorBoneIKSettingsList(owner.editorBoneIK);
            settingsList.forEach((settings) => {
                if (!settings.enabled) return;
                const key = stateKey(owner, settings.boneName);
                activeKeys.add(key);
                const context = updateConstraint(owner, settings);
                if (context) activeContexts.set(key, context);
            });
        });
        [...states.keys()].forEach((key) => {
            if (!activeKeys.has(key)) clearState(key);
        });
        updateHelpers(activeContexts);
        return activeContexts.size > 0;
    }

    function notifySettingsChanged(owner, boneName) {
        clearState(stateKey(owner, boneName));
        update();
    }

    function frame() {
        update();
        if (typeof windowRef.requestAnimationFrame === 'function') {
            animationFrame = windowRef.requestAnimationFrame(frame);
        }
    }

    windowRef.resolveEditorIKSelectionObject = resolveSelectionObject;
    windowRef.raycastEditorIKHandle = raycastHandle;
    if (typeof windowRef.requestAnimationFrame === 'function') animationFrame = windowRef.requestAnimationFrame(frame);

    const controller = {
        update,
        notifySettingsChanged,
        resetConstraint: notifySettingsChanged,
        suspend() {
            suspended = true;
            states.forEach((state) => restoreState(state));
            states.clear();
            hideHelpers();
        },
        resume() {
            suspended = false;
            update();
        },
        dispose() {
            if (animationFrame != null && typeof windowRef.cancelAnimationFrame === 'function') {
                windowRef.cancelAnimationFrame(animationFrame);
            }
            states.forEach((state) => restoreState(state));
            states.clear();
            helpersRoot?.parent?.remove?.(helpersRoot);
            if (windowRef.resolveEditorIKSelectionObject === resolveSelectionObject) {
                delete windowRef.resolveEditorIKSelectionObject;
            }
            if (windowRef.raycastEditorIKHandle === raycastHandle) {
                delete windowRef.raycastEditorIKHandle;
            }
        }
    };
    windowRef.editorIKController = controller;
    windowRef.__editorIKController = controller;
    setEditorContextValue('editorIKController', controller);
    return controller;
}
