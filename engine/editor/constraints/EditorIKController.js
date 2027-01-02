import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    prepareEditorBonePhysicsPreview,
    updateEditorBonePhysicsPreview,
    resetEditorBonePhysicsPreview
} from './EditorBonePhysicsPreview.js?v=5';
import {
    collectEditorBoneIKChain,
    normalizeEditorBoneIKSettingsList,
    upsertEditorBoneIKSettings
} from '../../shared/EditorBoneIK.js?v=10';
import {
    findEditorBoneChildOfSettings,
    getEditorBoneChildOfSettings,
    normalizeEditorBoneChildOfSettingsList,
    updateEditorBoneChildOfSettings
} from '../../shared/EditorBoneChildOf.js?v=5';
import { normalizeEditorBoneDampedTrackSettingsList } from '../../shared/EditorBoneDampedTrack.js?v=1';
import { boneConstraintRank, getBoneConstraintPassOrder } from '../../shared/BoneConstraintOrder.js?v=4';
import { solveDampedTrackWorldQuaternion } from '../../shared/DampedTrackSolver.js?v=1';
import {
    buildChildOfInverseKey,
    blendChildOfLocalMatrices,
    clampChildOfInfluence,
    computeChildOfInverseMatrix,
    evaluateChildOfLocalMatrix,
    isLegacyIKHandleInverseKey,
    matrixAlmostEqual,
    normalizeChildOfDirection,
    resolveChildOfAffect,
    toSpaceLocalMatrix,
    toSpaceWorldMatrix
} from '../../shared/ChildOfSolver.js?v=2';

const IK_HANDLE_LAYER = 1;
const IK_SOLVER_ITERATIONS = 12;

function findSkeletonContainingBone(owner, bone) {
    if (!owner?.mesh || !bone || typeof owner.mesh.traverse !== 'function') return null;
    let result = null;
    owner.mesh.traverse((node) => {
        const skeleton = node?.isSkinnedMesh === true ? node.skeleton : null;
        if (!result && Array.isArray(skeleton?.bones) && skeleton.bones.includes(bone)) result = skeleton;
    });
    return result;
}

export function captureEditorIKRestTargetTransform(THREE, owner, bone, reference = null) {
    if (!THREE || !bone) return null;
    const skeleton = findSkeletonContainingBone(owner, bone);
    if (!skeleton || typeof skeleton.pose !== 'function') return null;
    const bones = Array.isArray(skeleton.bones) ? skeleton.bones.filter(Boolean) : [];
    const snapshots = bones.map((entry) => ({
        bone: entry,
        position: entry.position?.clone?.() || null,
        rotation: entry.rotation?.clone?.() || null,
        quaternion: entry.quaternion?.clone?.() || null,
        scale: entry.scale?.clone?.() || null
    }));

    try {
        skeleton.pose();
        bones
            .filter((entry) => entry.parent?.isBone !== true)
            .forEach((entry) => entry.updateMatrixWorld?.(true));
        bone.updateWorldMatrix?.(true, false);
        reference?.updateWorldMatrix?.(true, false);

        const position = bone.getWorldPosition(new THREE.Vector3());
        if (reference?.worldToLocal) reference.worldToLocal(position);
        const quaternion = bone.getWorldQuaternion(new THREE.Quaternion()).normalize();
        if (reference?.getWorldQuaternion) {
            quaternion.premultiply(
                reference.getWorldQuaternion(new THREE.Quaternion()).invert()
            ).normalize();
        }
        return {
            position: { x: position.x, y: position.y, z: position.z },
            rotation: { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }
        };
    } finally {
        snapshots.forEach((snapshot) => {
            const entry = snapshot.bone;
            if (snapshot.position && entry.position?.copy) entry.position.copy(snapshot.position);
            if (snapshot.rotation && entry.rotation?.copy) entry.rotation.copy(snapshot.rotation);
            if (snapshot.quaternion && entry.quaternion?.copy) entry.quaternion.copy(snapshot.quaternion);
            if (snapshot.scale && entry.scale?.copy) entry.scale.copy(snapshot.scale);
            entry.updateMatrix?.();
        });
        bones
            .filter((entry) => entry.parent?.isBone !== true)
            .forEach((entry) => entry.updateMatrixWorld?.(true));
    }
}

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

export function applyEditorIKEffectorRotation(THREE, effector, targetWorldQuaternion) {
    if (!THREE || !effector?.quaternion || !targetWorldQuaternion) return false;
    setBoneWorldQuaternion(THREE, effector, targetWorldQuaternion);
    return true;
}

function runCCDPass(THREE, chain, targetWorld, iterations, minimumLinkIndex = 0) {
    const effector = chain[chain.length - 1];
    for (let iteration = 0; iteration < iterations; iteration++) {
        let changed = false;
        for (let index = chain.length - 2; index >= minimumLinkIndex; index--) {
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

function extractQuaternionTwist(THREE, quaternion, localAxis) {
    const axis = localAxis.clone().normalize();
    const projection = (quaternion.x * axis.x)
        + (quaternion.y * axis.y)
        + (quaternion.z * axis.z);
    const twist = new THREE.Quaternion(
        axis.x * projection,
        axis.y * projection,
        axis.z * projection,
        quaternion.w
    );
    const lengthSq = (twist.x * twist.x)
        + (twist.y * twist.y)
        + (twist.z * twist.z)
        + (twist.w * twist.w);
    if (lengthSq < 1e-12) return new THREE.Quaternion();
    return twist.normalize();
}

export function compensateEditorIKRootRollInheritance(THREE, root, firstChild, previousRootQuaternion) {
    if (!THREE || !root?.quaternion || !firstChild?.quaternion || !previousRootQuaternion) return false;
    const localRollAxis = firstChild.position?.clone?.();
    if (!localRollAxis || localRollAxis.lengthSq() < 1e-12) return false;
    localRollAxis.normalize();

    const relativeRotation = previousRootQuaternion.clone()
        .invert()
        .multiply(root.quaternion)
        .normalize();
    const inheritedTwist = extractQuaternionTwist(THREE, relativeRotation, localRollAxis);
    const identityAlignment = Math.abs(inheritedTwist.w);
    if (1 - identityAlignment < 1e-10) return false;

    const inverseTwist = inheritedTwist.clone().invert();
    firstChild.quaternion.copy(
        inverseTwist.multiply(firstChild.quaternion)
    ).normalize();
    firstChild.updateMatrix?.();
    root.updateWorldMatrix?.(true, true);
    return true;
}

export function applyEditorIKRootRollLock(THREE, chain, baseRootQuaternion, targetWorld) {
    if (!THREE || !Array.isArray(chain) || chain.length < 3
        || !baseRootQuaternion || !targetWorld) return false;
    const root = chain[0];
    const firstChild = chain[1];
    const localRollAxis = firstChild?.position?.clone?.();
    if (!root?.quaternion || !localRollAxis || localRollAxis.lengthSq() < 1e-12) return false;
    localRollAxis.normalize();

    const solvedTwist = extractQuaternionTwist(THREE, root.quaternion, localRollAxis);
    const preservedTwist = extractQuaternionTwist(THREE, baseRootQuaternion, localRollAxis);
    const swing = root.quaternion.clone().multiply(solvedTwist.clone().invert()).normalize();
    root.quaternion.copy(swing.multiply(preservedTwist).normalize());
    root.updateMatrix?.();
    root.updateWorldMatrix?.(true, true);

    // Re-aim only the descendants. The root twist remains locked while the
    // remaining links absorb the correction needed to keep the effector pinned.
    runCCDPass(THREE, chain, targetWorld, 4, 1);
    return true;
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

function worldPositionToIKStorage(reference, worldPosition) {
    if (!reference?.worldToLocal) {
        return { x: worldPosition.x, y: worldPosition.y, z: worldPosition.z };
    }
    reference.updateWorldMatrix?.(true, false);
    const local = reference.worldToLocal(worldPosition.clone());
    return { x: local.x, y: local.y, z: local.z };
}

function worldRotationToIKStorage(THREE, reference, worldRotation) {
    const local = worldRotation.clone().normalize();
    if (reference?.getWorldQuaternion) {
        reference.updateWorldMatrix?.(true, false);
        local.premultiply(reference.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    }
    return { x: local.x, y: local.y, z: local.z, w: local.w };
}

export function captureEditorIKFKPoseSettings(THREE, owner, settings) {
    if (!THREE || !owner || !settings?.boneName) return null;
    const effector = resolveBoneByName(owner, settings.boneName);
    const chain = collectEditorBoneIKChain(effector, settings.parentDepth);
    if (chain.length < 2) return null;

    const root = chain[0];
    const bendIndex = Math.max(1, Math.floor((chain.length - 1) / 2));
    const bendBone = chain[Math.min(bendIndex, chain.length - 2)];
    root.updateWorldMatrix?.(true, true);
    const rootWorld = root.getWorldPosition(new THREE.Vector3());
    const effectorWorld = effector.getWorldPosition(new THREE.Vector3());
    const effectorWorldRotation = effector.getWorldQuaternion(new THREE.Quaternion()).normalize();
    const axis = effectorWorld.clone().sub(rootWorld);
    const reach = Math.sqrt(axis.lengthSq());
    if (reach < 1e-8) return null;
    axis.normalize();

    const bendDirection = bendBone.getWorldPosition(new THREE.Vector3()).sub(rootWorld);
    bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
    if (bendDirection.lengthSq() < 1e-10) {
        bendDirection.set(0, 0, 1).applyQuaternion(
            root.getWorldQuaternion(new THREE.Quaternion())
        );
        bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
    }
    if (bendDirection.lengthSq() < 1e-10) {
        bendDirection.set(1, 0, 0);
        bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
    }
    if (bendDirection.lengthSq() < 1e-10) return null;
    bendDirection.normalize();

    const poleAngleRadians = (Number(settings.poleAngle) || 0) * (Math.PI / 180);
    if (Math.abs(poleAngleRadians) > 1e-8) {
        bendDirection.applyQuaternion(
            new THREE.Quaternion().setFromAxisAngle(axis, -poleAngleRadians)
        ).normalize();
    }
    const poleWorld = rootWorld.clone()
        .addScaledVector(axis, reach * 0.5)
        .addScaledVector(bendDirection, Math.max(reach * 0.5, 0.45));
    const reference = resolveBoneByName(owner, settings.referenceBoneName) || owner.mesh || null;
    return {
        targetPosition: worldPositionToIKStorage(reference, effectorWorld),
        targetRotation: worldRotationToIKStorage(THREE, reference, effectorWorldRotation),
        polePosition: worldPositionToIKStorage(reference, poleWorld)
    };
}

export function resolveEditorIKTargetVisualCorrection(THREE, effectorBone) {
    let connectedChild = null;
    let connectedOffsetSq = Infinity;
    const usableChildren = [];
    (Array.isArray(effectorBone?.children) ? effectorBone.children : []).forEach((child) => {
        if (child?.isBone !== true || child.parent !== effectorBone || !child.position?.clone) return;
        const x = Number(child.position.x);
        const y = Number(child.position.y);
        const z = Number(child.position.z);
        if (![x, y, z].every(Number.isFinite)) return;
        const offsetSq = (x * x) + (y * y) + (z * z);
        if (offsetSq <= 1e-12) return;
        usableChildren.push(child);
        const offsetLength = Math.sqrt(offsetSq);
        const spatiallyConnected = Math.abs(y) > 1e-6
            && (Math.hypot(x, z) / offsetLength) <= 0.1;
        if (!spatiallyConnected || offsetSq >= connectedOffsetSq) return;
        connectedChild = child;
        connectedOffsetSq = offsetSq;
    });
    const visualChild = connectedChild || (usableChildren.length === 1 ? usableChildren[0] : null);
    if (!visualChild) return new THREE.Quaternion();
    return new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        visualChild.position.clone().normalize()
    ).normalize();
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
    let states = new Map();
    const helperEntries = new Map();
    const selectionObjects = new Map();
    let externalChildOfStates = new Map();
    let dampedTrackStates = new Map();
    let helpersRoot = null;
    let animationFrame = null;
    let suspended = false;
    let externalUpdateSerial = 0;
    let lastActiveContexts = new Map();
    // Anchor captured in memory per constraint instance, so a writer that drops
    // the space key from the saved settings cannot cause a per-frame re-anchor.
    let inverseCache = new Map();
    let bakingAction = false;
    // While this is > 0 the timeline/Action system is writing elements' OWN
    // transforms. Any other change to a constrained element is a user edit of the
    // pose on screen (gizmo, inspector, script) and has to be converted back.
    let authoredWriteDepth = 0;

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

        const targetHandle = new THREE.Group();
        targetHandle.name = 'EditorIKTargetHandle';
        targetHandle.userData.editorIKHandle = 'target';
        targetHandle.userData.editorIKKey = key;

        const targetVisual = new THREE.Mesh(
            new THREE.RingGeometry(0.163, 0.24, 64),
            new THREE.MeshBasicMaterial({
                color: 0xffb13b,
                side: THREE.DoubleSide,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.55,
                toneMapped: false
            })
        );
        targetVisual.name = 'EditorIKTargetRing';
        targetVisual.renderOrder = 2300;
        targetVisual.userData.editorIKHandle = 'target';
        targetVisual.userData.editorIKKey = key;
        targetHandle.add(targetVisual);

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
        const entry = { key, group, targetHandle, targetVisual, poleHandle, guideLines, context: null };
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
                editorIKBoneName: '',
                getEditorAnimationParent() {
                    return entry.context?.reference || null;
                },
                getEditorAnimationWorldMatrix() {
                    return captureHelperEntryAnimationWorldMatrix(entry, type);
                },
                syncEditorTransform() {
                    syncHelperEntry(entry, type);
                },
                readEditorAnimationProperty(property) {
                    return readHelperEntryAnimationProperty(entry, type, property);
                },
                writeEditorAnimationProperty(property, values) {
                    return writeHelperEntryAnimationProperty(entry, type, property, values);
                },
                setEditorHidden(hidden) {
                    return setHelperEntryHidden(entry, type, hidden);
                },
                getEditorResetTransform() {
                    return getHelperEntryResetTransform(entry, type);
                },
                getEditorRestRotation() {
                    return type === 'target' ? entry.context?.state.defaultTargetRotation || null : null;
                },
                captureEditorPoseTransform() {
                    return captureHelperEntryPoseTransform(entry, type);
                },
                applyEditorPoseTransform(transform) {
                    return applyHelperEntryPoseTransform(entry, type, transform);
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
        state.chain.forEach((bone) => {
            const base = state.baseQuaternions.get(bone);
            if (!base || !bone?.quaternion) return;
            bone.quaternion.copy(base);
            bone.updateMatrix?.();
        });
        state.chain[0]?.updateWorldMatrix?.(true, true);
    }

    function clearState(key, preserveSolvedPose = false) {
        const state = states.get(key);
        const solvedPose = preserveSolvedPose && state?.chain
            ? state.chain.map((bone) => ({
                bone,
                position: bone.position?.clone?.() || null,
                quaternion: bone.quaternion?.clone?.() || null,
                scale: bone.scale?.clone?.() || null
            }))
            : null;
        if (state) restoreState(state);
        solvedPose?.forEach((snapshot) => {
            if (snapshot.position && snapshot.bone.position?.copy) snapshot.bone.position.copy(snapshot.position);
            if (snapshot.quaternion && snapshot.bone.quaternion?.copy) snapshot.bone.quaternion.copy(snapshot.quaternion);
            if (snapshot.scale && snapshot.bone.scale?.copy) snapshot.bone.scale.copy(snapshot.scale);
            snapshot.bone.updateMatrix?.();
        });
        solvedPose?.[0]?.bone?.updateWorldMatrix?.(true, true);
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
                defaultTargetRotation: null,
                defaultPolePosition: null,
                targetVisualCorrection: resolveEditorIKTargetVisualCorrection(
                    THREE,
                    chain[chain.length - 1]
                ),
                lastPoleDirection: null
            };
            chain.forEach((bone) => state.baseQuaternions.set(bone, bone.quaternion.clone()));
            states.set(key, state);
        } else {
            state.settings = settings;
            state.chain = chain;
            const root = chain[0];
            const previousAppliedRoot = state.appliedQuaternions.get(root);
            if (settings.isolateRootRoll === true
                && previousAppliedRoot
                && !quaternionsMatch(root.quaternion, previousAppliedRoot)) {
                compensateEditorIKRootRollInheritance(
                    THREE,
                    root,
                    chain[1],
                    previousAppliedRoot
                );
            }
            chain.forEach((bone) => {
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
        return worldPositionToIKStorage(reference, worldPosition);
    }

    function storedRotationToWorld(reference, stored) {
        if (!stored) return null;
        const local = new THREE.Quaternion(stored.x, stored.y, stored.z, stored.w).normalize();
        if (!reference) return local;
        reference.updateWorldMatrix?.(true, false);
        return reference.getWorldQuaternion(new THREE.Quaternion()).multiply(local).normalize();
    }

    function worldRotationToStored(reference, worldRotation) {
        return worldRotationToIKStorage(THREE, reference, worldRotation);
    }

    function resolveChildOfTarget(settings) {
        const targetId = String(settings?.targetObjectId || '');
        if (!targetId) return null;
        return collectOwners(getEngine()).find((candidate) => (
            String(candidate?.uuid || candidate?.id || '') === targetId
        )) || null;
    }

    function resolveChildOfTargetObject(settings) {
        const target = resolveChildOfTarget(settings);
        if (!target?.mesh) return null;
        const boneName = String(settings?.targetBoneName || '').trim();
        if (!boneName) return target.mesh;
        return resolveBoneByName(target, boneName);
    }

    function findEnabledEditorIKSettings(owner, boneName) {
        return normalizeEditorBoneIKSettingsList(owner?.editorBoneIK)
            .find((entry) => entry.boneName === String(boneName || '') && entry.enabled) || null;
    }

    function ikHandleIdentity(owner, settings) {
        const ownerId = owner.uuid || owner.id;
        return {
            stableId: `ik-handle:${ownerId}:${settings.boneName}`,
            stableSpaceParentId: `ik-reference:${ownerId}:${settings.referenceBoneName || 'armature'}`
        };
    }

    function resolveIKHandleEndpoint(owner, settings, activeContexts, stableIdentity = false) {
        const context = activeContexts.get(stateKey(owner, settings.boneName));
        if (!context) return null;
        return {
            kind: 'matrix',
            // The authored handle transform belongs to the IK reference space.
            spaceParentObject: resolveHandleReference(owner, settings),
            spaceParentWorldMatrix: stableIdentity ? null : context.referenceWorldMatrix,
            matrixWorld: new THREE.Matrix4().compose(
                context.targetWorld.clone(),
                context.targetWorldRotation.clone(),
                new THREE.Vector3(1, 1, 1)
            ),
            localMatrix: context.resolveTargetLocalMatrix().clone(),
            ...ikHandleIdentity(owner, settings)
        };
    }

    function resolveChildOfOwnerElement(owner, settings, activeContexts = lastActiveContexts) {
        const ikSettings = findEnabledEditorIKSettings(owner, settings.boneName);
        const affect = resolveChildOfAffect(settings.affect, !!ikSettings);
        if (affect === 'ikTarget') {
            return resolveIKHandleEndpoint(owner, ikSettings, activeContexts);
        }
        const bone = resolveBoneByName(owner, settings.boneName);
        return bone ? { kind: 'object', object: bone, wrapper: null, owner } : null;
    }

    function endpointWorldMatrix(endpoint) {
        if (endpoint?.kind === 'matrix') return endpoint.matrixWorld.clone();
        const object = endpoint?.object || endpoint;
        if (!object) return null;
        object.updateWorldMatrix?.(true, false);
        return object.matrixWorld?.clone?.() || null;
    }

    /**
     * The space the controlled element's local matrix lives in: its parent, or
     * the IK reference object for a virtual IK handle.
     */
    function resolveEndpointSpaceParentWorld(endpoint) {
        if (endpoint?.spaceParentWorldMatrix) return endpoint.spaceParentWorldMatrix.clone();
        const spaceParentObject = endpoint?.spaceParentObject;
        if (spaceParentObject) {
            spaceParentObject.updateWorldMatrix?.(true, false);
            return spaceParentObject.matrixWorld?.clone?.() || new THREE.Matrix4();
        }
        const object = endpoint?.object;
        if (!object) return null;
        // A constrained element is moved under an editor proxy; its real parent
        // space stays the one it had before the constraint took over.
        const state = externalChildOfStates.get(object);
        const parent = state?.parentingMode ? state.originalParent : object.parent;
        if (!parent) return new THREE.Matrix4();
        parent.updateWorldMatrix?.(true, false);
        return parent.matrixWorld?.clone?.() || new THREE.Matrix4();
    }

    /**
     * A Child Of instance that drives a scene object is implemented as REAL
     * parenting, exactly like a GameObject parented to another GameObject:
     *
     *   - a proxy node is inserted where the element used to live,
     *   - the element is moved under that proxy without touching its transform,
     *   - the proxy carries the driver (plus the captured offset) every frame.
     *
     * The element's own transform therefore stays its LOCAL space. Animation,
     * keying, dragging and the inspector all write local values and the scene
     * graph composes them with the driver, instead of the constraint rewriting
     * the element and then trying to recover what it wrote.
     */
    function isProxyableChildOfObject(endpoint) {
        const object = endpoint?.object;
        return !!object
            && object.isBone !== true
            && typeof object.add === 'function'
            && typeof object.remove === 'function';
    }

    function attachChildOfProxy(state) {
        if (state.proxy && state.object?.parent !== state.proxy) {
            // Scene loading can attach the mesh to the scene after the constraint
            // has already installed its proxy. The old proxy then drives nothing.
            state.proxy.parent?.remove?.(state.proxy);
            state.proxy = null;
            state.originalParent = state.object?.parent || state.originalParent || null;
        }
        if (state.proxy) return state.proxy;
        const object = state.object;
        if (!object) return null;
        const proxy = new THREE.Group();
        proxy.name = 'EDGE Child Of Proxy';
        proxy.userData.isEditorConstraintProxy = true;
        // `originalParent` is captured once when the state is created (a null value
        // means the element lives at the scene root) and must never be re-read from
        // the object, which by now hangs under the proxy.
        const originalParent = state.originalParent ?? null;
        state.proxy = proxy;
        if (originalParent) originalParent.add(proxy);
        proxy.add(object);
        return proxy;
    }

    function updateChildOfProxy(state, driverWorld, parentWorld, inverseMatrix, influence) {
        const proxy = state.proxy;
        if (!proxy || !driverWorld || !parentWorld) return;
        const desired = toSpaceLocalMatrix(THREE, driverWorld, parentWorld).multiply(inverseMatrix);
        const blended = blendChildOfLocalMatrices(THREE, new THREE.Matrix4(), desired, influence);
        blended.decompose(proxy.position, proxy.quaternion, proxy.scale);
        proxy.updateMatrix();
        proxy.updateMatrixWorld?.(true, true);
    }

    function detachChildOfProxy(state) {
        const proxy = state?.proxy;
        if (!proxy) return false;
        const object = state.object;
        const originalParent = state.originalParent || null;
        state.proxy = null;
        // The element's own transform was never rewritten, so moving it back is
        // all that is needed to undo the constraint.
        if (originalParent) originalParent.add(object);
        else object?.parent?.remove?.(object);
        proxy.parent?.remove?.(proxy);
        object?.updateMatrixWorld?.(true);
        return true;
    }

    function matricesMatch(a, b) {
        return matrixAlmostEqual(a, b);
    }

    function applyEndpointLocalMatrix(endpoint, localMatrix) {
        const object = endpoint?.object;
        if (!object || !localMatrix) return false;
        localMatrix.decompose(object.position, object.quaternion, object.scale);
        object.updateMatrix?.();
        object.updateWorldMatrix?.(false, true);
        syncControlledWrapper(endpoint);
        return true;
    }

    function syncControlledWrapper(endpoint) {
        const wrapper = endpoint?.wrapper;
        const object = endpoint?.object;
        if (!wrapper || !object) return;
        wrapper.position?.copy?.(object.position);
        wrapper.rotation?.copy?.(object.rotation);
        wrapper.scale?.copy?.(object.scale);
    }

    function restoreExternalChildOfState(state) {
        const object = state?.object;
        if (!object || !state.baseLocal) return;
        // Parented elements were never rewritten, so there is nothing to restore:
        // their own transform already is the authored value.
        if (state.parentingMode === true) return;
        object.updateMatrix?.();
        // The timeline just authored the element's own transform, so that value
        // IS its transform: restoring the stale owned one would discard the
        // keyframe (this is what made a release key look ignored during playback
        // while scrubbing appeared to work).
        if (authoredWriteDepth > 0) return;
        if (state.appliedLocal && !matricesMatch(object.matrix, state.appliedLocal)) return;
        state.baseLocal.decompose(object.position, object.quaternion, object.scale);
        object.updateMatrix?.();
        object.updateWorldMatrix?.(false, true);
        syncControlledWrapper(state.endpoint);
    }

    /**
     * Picks up the controlled element's own transform for this frame.
     *
     * `baseLocal` is what the element owns (its animation/inspector value) and
     * `stackLocal` is the input of the next constraint in the stack, so several
     * Child Of instances on the same element compose like Blender's stack.
     */
    function prepareExternalControlledEndpoint(endpoint, spaceKey = '') {
        const object = endpoint?.object;
        if (!object) return null;
        let state = externalChildOfStates.get(object);
        if (!state) {
            object.updateMatrix?.();
            state = {
                object,
                endpoint,
                baseLocal: object.matrix.clone(),
                appliedLocal: null,
                stackLocal: null,
                spaceKey: '',
                serial: -1,
                active: false
            };
            externalChildOfStates.set(object, state);
        }
        state.endpoint = endpoint;
        state.active = true;
        if (state.serial === externalUpdateSerial) return state;
        state.serial = externalUpdateSerial;

        object.updateMatrix?.();
        const currentLocal = object.matrix.clone();
        const appliedMatches = !!state.appliedLocal && matricesMatch(currentLocal, state.appliedLocal);

        const pendingFromCapture = state.pendingDisplayedLocal;
        if (state.spaceKey !== spaceKey) {
            // The constraint setup changed (new target, direction, affect or a
            // brand new instance). Adopt the pose that is currently on screen as
            // the element's own transform so it never jumps, then let the new
            // driver anchor its offset from here.
            state.baseLocal = currentLocal;
            state.spaceKey = spaceKey;
            state.pendingDisplayedLocal = null;
        } else if (pendingFromCapture) {
            // An explicit commit (captureChildOfLocalEdit) already claimed this
            // pose; the solve pass converts it back into the owned transform.
        } else if (appliedMatches) {
            // Nothing else touched the element since our last write, so the
            // element's own transform is still authoritative.
            state.pendingDisplayedLocal = null;
        } else if (authoredWriteDepth > 0) {
            // The Action/timeline wrote the element's own transform: use it as is.
            state.baseLocal = currentLocal;
            state.pendingDisplayedLocal = null;
        } else {
            // Anything else edits the pose the user sees. Keep it on screen by
            // solving the constraint backwards: displayed = chain * owned, so
            // owned = chain^-1 * displayed. The chain is resolved in the solve
            // pass, which knows every driver and inverse for this element.
            state.pendingDisplayedLocal = currentLocal;
        }
        state.stackLocal = state.baseLocal.clone();
        object.updateWorldMatrix?.(true, false);
        return state;
    }

    /**
     * Builds the identity of the space a constraint currently solves in. Storing
     * it next to the inverse is what stops a retarget (or a direction/affect
     * change) from reusing an offset that belongs to another configuration.
     */
    function buildChildOfEntrySpaceKey(owner, constraint, controlled, state = null) {
        // A parented element lives under the editor proxy, so its real parent space
        // is the one it had before the constraint took over. That one may be null
        // (scene root), so never fall back to the current parent: after the first
        // pass that is the proxy itself, which would change the key every frame and
        // make the constraint re-anchor (losing the carry).
        const parentObject = state?.parentingMode === true
            ? (state.originalParent || null)
            : (controlled?.object?.parent || null);
        const boneOwnerId = controlled?.owner?.uuid || controlled?.owner?.id || owner?.uuid || owner?.id || '';
        const boneId = (object) => {
            if (object?.isBone !== true) return '';
            const path = [];
            for (let current = object; current?.isBone === true; current = current.parent) {
                path.unshift(String(current.name || ''));
            }
            return `bone:${boneOwnerId}:${path.join('/')}`;
        };
        return buildChildOfInverseKey({
            ownerId: owner?.uuid || owner?.id || '',
            boneName: constraint.boneName,
            direction: normalizeChildOfDirection(constraint.direction),
            affect: resolveChildOfAffect(
                constraint.affect,
                !!findEnabledEditorIKSettings(owner, constraint.boneName)
            ),
            controlledId: boneId(controlled?.object)
                || controlled?.stableId
                || controlled?.wrapper?.uuid
                || controlled?.object?.userData?.gameObject?.uuid
                || controlled?.object?.uuid
                || controlled?.object?.id
                || controlled?.spaceParentObject?.uuid
                || '',
            driverId: constraint.targetObjectId,
            driverBoneName: constraint.targetBoneName,
            spaceParentId: boneId(parentObject)
                || controlled?.stableSpaceParentId
                || (controlled?.object?.isBone === true && parentObject
                    ? `owner:${boneOwnerId}` : '')
                || controlled?.spaceParentObject?.userData?.gameObject?.uuid
                || controlled?.spaceParentObject?.uuid
                || parentObject?.userData?.gameObject?.uuid
                || (parentObject?.isScene ? 'scene' : parentObject?.uuid)
                || (!parentObject ? 'scene' : '')
                || ''
        });
    }

    function isLegacyChildOfInverseKey(storedKey, currentKey) {
        if (isLegacyIKHandleInverseKey(storedKey, currentKey)) return true;
        const storedParts = String(storedKey || '').split('|');
        const currentParts = String(currentKey || '').split('|');
        if (storedParts.length === 9 && currentParts.length === 9
            && storedParts[0] === 'v2' && currentParts[0] === 'v2'
            && currentParts[5].startsWith('bone:') && !storedParts[5].startsWith('bone:')) {
            // Earlier v2 keys included the model loader's transient bone UUIDs.
            // The owner, named bone and target still identify the same constraint.
            return [0, 1, 2, 3, 4, 6, 7].every((index) => storedParts[index] === currentParts[index]);
        }
        if (storedParts.length !== 8 || currentParts.length !== 9 || currentParts[0] !== 'v2') return false;
        // Older scenes stored ephemeral mesh and Scene UUIDs in positions 4
        // and 7. The owner, bone, direction, affect and target are persistent.
        return [0, 1, 2, 3, 5, 6].every((index) => (
            storedParts[index] === currentParts[index + 1]
        ));
    }

    function readStoredChildOfInverse(constraint) {
        return Array.isArray(constraint?.inverseMatrix) && constraint.inverseMatrix.length === 16
            ? new THREE.Matrix4().fromArray(constraint.inverseMatrix)
            : null;
    }

    /**
     * Returns the offset for this constraint, capturing it once per space (the
     * equivalent of Blender's "Set Inverse"). A stale offset is never reused:
     * when the configuration changed the constraint re-anchors on the current
     * pose instead of applying an offset that belongs to another setup.
     */
    function ensureChildOfInverse(owner, constraint, spaceKey, driverLocalMatrix) {
        const cacheId = `${String(owner?.uuid || owner?.id || '')}|${constraint.id}`;
        const stored = readStoredChildOfInverse(constraint);
        const cached = inverseCache.get(cacheId);
        if (stored && constraint.inverseSpaceKey === spaceKey) {
            if (!cached || cached.key !== spaceKey || !matricesMatch(cached.matrix, stored)) {
                inverseCache.set(cacheId, { key: spaceKey, matrix: stored.clone() });
            }
            return stored;
        }
        if (stored && isLegacyChildOfInverseKey(constraint.inverseSpaceKey, spaceKey)) {
            inverseCache.set(cacheId, { key: spaceKey, matrix: stored.clone() });
            updateEditorBoneChildOfSettings(owner, constraint.id, { inverseSpaceKey: spaceKey });
            if (!bakingAction) windowRef.markSceneDirty?.();
            return stored;
        }
        // A settings writer that drops `inverseSpaceKey` (an older module instance
        // or an older saved scene) must not make the constraint re-anchor on every
        // frame: that silently removes the carry. Keep the anchor we captured.
        if (cached && cached.key === spaceKey) return cached.matrix.clone();
        const inverseMatrix = computeChildOfInverseMatrix(THREE, driverLocalMatrix);
        inverseCache.set(cacheId, { key: spaceKey, matrix: inverseMatrix.clone() });
        updateEditorBoneChildOfSettings(owner, constraint.id, {
            inverseMatrix: inverseMatrix.toArray(),
            inverseSpaceKey: spaceKey
        });
        if (!bakingAction) windowRef.markSceneDirty?.();
        return inverseMatrix;
    }

    /**
     * IK-handle variant of Child Of. The handle is authored inside the IK
     * reference space, so the whole solve happens there and the resulting
     * handle matrix is converted back to world space afterwards.
     */
    function applyChildOfConstraints(state, targetWorld, targetWorldRotation, resolveTargetLocalMatrix) {
        const ownConstraints = getEditorBoneChildOfSettings(state.owner, state.settings.boneName)
            .sort((a, b) => boneConstraintRank(state.owner, a.boneName, 'childOf', a.id)
                - boneConstraintRank(state.owner, b.boneName, 'childOf', b.id));
        const entries = ownConstraints
            .filter((constraint) => normalizeChildOfDirection(constraint.direction) === 'ownerFollowsTarget')
            .map((constraint) => ({
                owner: state.owner,
                constraint,
                driverObject: resolveChildOfTargetObject(constraint),
                stableIdentity: false
            }));
        // A reverse Child Of on bone A can target bone B's IK handle. Evaluate
        // it here, before B's IK chain is solved, instead of moving B afterwards.
        collectOwners(getEngine()).forEach((owner) => {
            normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf).forEach((constraint) => {
                if (normalizeChildOfDirection(constraint.direction) !== 'targetFollowsOwner'
                    || constraint.targetBoneName !== state.settings.boneName
                    || resolveChildOfTarget(constraint) !== state.owner) return;
                entries.push({
                    owner,
                    constraint,
                    driverObject: resolveBoneByName(owner, constraint.boneName),
                    stableIdentity: true
                });
            });
        });
        if (!entries.length) return { targetWorld, targetWorldRotation };

        const reference = resolveHandleReference(state.owner, state.settings);
        reference?.updateWorldMatrix?.(true, false);
        const spaceParentWorld = reference?.matrixWorld?.clone?.() || null;
        if (!spaceParentWorld) return { targetWorld, targetWorldRotation };

        let localMatrix = null;
        let changed = false;
        entries.forEach(({ owner, constraint, driverObject, stableIdentity }) => {
            if (!stableIdentity) {
                const affect = resolveChildOfAffect(
                    constraint.affect,
                    !!findEnabledEditorIKSettings(state.owner, state.settings.boneName)
                );
                if (affect !== 'ikTarget') return;
                if (resolveChildOfTarget(constraint) === state.owner && !constraint.targetBoneName) return;
            }
            if (!driverObject || driverObject === state.chain[state.chain.length - 1]) return;
            driverObject.updateWorldMatrix?.(true, false);
            const driverWorld = driverObject.matrixWorld;
            if (!driverWorld) return;

            const controlled = {
                kind: 'matrix',
                spaceParentObject: reference,
                ...ikHandleIdentity(state.owner, state.settings)
            };
            const spaceKey = buildChildOfEntrySpaceKey(owner, constraint, controlled);
            const driverLocalMatrix = toSpaceLocalMatrix(THREE, driverWorld, spaceParentWorld);
            const inverseMatrix = ensureChildOfInverse(
                owner,
                constraint,
                spaceKey,
                driverLocalMatrix
            );
            if (!constraint.enabled || clampChildOfInfluence(constraint.influence) <= 0) return;
            // The first active instance composes against the authored IK handle.
            if (!localMatrix) localMatrix = resolveTargetLocalMatrix().clone();
            const solved = evaluateChildOfLocalMatrix(THREE, {
                driverLocalMatrix,
                inverseMatrix,
                baseLocalMatrix: localMatrix,
                influence: clampChildOfInfluence(constraint.influence)
            });
            if (solved) {
                localMatrix = solved;
                changed = true;
            }
        });

        // Keep the authored world target untouched when no constraint applied, so
        // IK stays bit-identical to the unconstrained case.
        if (!changed) return { targetWorld, targetWorldRotation };
        const worldMatrix = toSpaceWorldMatrix(THREE, localMatrix, spaceParentWorld);
        if (!worldMatrix) return { targetWorld, targetWorldRotation };
        // Keep the evaluated Child Of offset separate from the authored IK
        // target. Gizmo edits must be mapped back through this offset; storing
        // the displayed position as the target would apply Child Of twice.
        const handleCorrectionLocalMatrix = localMatrix.clone()
            .multiply(resolveTargetLocalMatrix().clone().invert());
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        worldMatrix.decompose(position, rotation, scale);
        return {
            targetWorld: position,
            targetWorldRotation: rotation.normalize(),
            handleCorrectionLocalMatrix
        };
    }

    function resolveChildOfTargetEndpoint(settings, options = {}) {
        const targetOwner = resolveChildOfTarget(settings);
        const object = resolveChildOfTargetObject(settings);
        if (!targetOwner || !object) return null;
        if (options.redirectIK === true && settings.targetBoneName) {
            const ikSettings = findEnabledEditorIKSettings(targetOwner, settings.targetBoneName);
            if (ikSettings) {
                return resolveIKHandleEndpoint(
                    targetOwner, ikSettings,
                    options.activeContexts || lastActiveContexts,
                    true
                );
            }
        }
        return {
            kind: 'object',
            object,
            wrapper: settings.targetBoneName ? null : targetOwner,
            owner: targetOwner
        };
    }

    function restoreDampedTrackStates() {
        dampedTrackStates.forEach((state, object) => {
            if (object?.quaternion && quaternionsMatch(object.quaternion, state.applied)) {
                object.quaternion.copy(state.base);
                object.updateMatrix?.();
                object.updateWorldMatrix?.(false, true);
            }
        });
        dampedTrackStates.clear();
    }

    function applyDampedTrackConstraints(engine) {
        collectOwners(engine).forEach((owner) => {
            normalizeEditorBoneDampedTrackSettingsList(owner.editorBoneDampedTrack)
                .sort((a, b) => boneConstraintRank(owner, a.boneName, 'dampedTrack', a.id)
                    - boneConstraintRank(owner, b.boneName, 'dampedTrack', b.id))
                .forEach((constraint) => {
                if (!constraint.enabled || constraint.influence <= 0 || !constraint.targetObjectId) return;
                const ownerObject = resolveBoneByName(owner, constraint.boneName);
                const targetEndpoint = resolveChildOfTargetEndpoint(constraint);
                const targetObject = targetEndpoint?.object;
                if (!ownerObject || !targetObject) return;
                const controlled = constraint.direction === 'targetFollowsOwner' ? targetObject : ownerObject;
                const driver = constraint.direction === 'targetFollowsOwner' ? ownerObject : targetObject;
                if (controlled === driver) return;
                // Aiming an ancestor at its own descendant would move the target
                // during evaluation and create a feedback loop.
                for (let parent = driver.parent; parent; parent = parent.parent) {
                    if (parent === controlled) return;
                }
                controlled.updateWorldMatrix?.(true, false);
                driver.updateWorldMatrix?.(true, false);
                const origin = controlled.getWorldPosition(new THREE.Vector3());
                const target = driver.getWorldPosition(new THREE.Vector3());
                const currentWorld = controlled.getWorldQuaternion(new THREE.Quaternion());
                const solvedWorld = solveDampedTrackWorldQuaternion(
                    THREE, currentWorld, origin, target, constraint.trackAxis, constraint.influence
                );
                if (quaternionsMatch(currentWorld, solvedWorld)) return;
                let state = dampedTrackStates.get(controlled);
                if (!state) {
                    state = { base: controlled.quaternion.clone(), applied: null };
                    dampedTrackStates.set(controlled, state);
                }
                setBoneWorldQuaternion(THREE, controlled, solvedWorld);
                state.applied = controlled.quaternion.clone();
            });
        });
    }

    /**
     * Collects Child Of instances for scene objects (bones included), even at
     * zero influence so their inverse is captured before playback or seeking.
     * Instances that only move a virtual IK handle are solved by the IK pass.
     */
    function collectExternalChildOfEntries(owners, activeContexts) {
        const entries = [];
        owners.forEach((owner) => {
            normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf)
                .sort((a, b) => boneConstraintRank(owner, a.boneName, 'childOf', a.id)
                    - boneConstraintRank(owner, b.boneName, 'childOf', b.id))
                .forEach((constraint) => {
                if (!constraint.targetObjectId) return;

                const direction = normalizeChildOfDirection(constraint.direction);
                const affect = resolveChildOfAffect(
                    constraint.affect,
                    !!findEnabledEditorIKSettings(owner, constraint.boneName)
                );
                // ownerFollowsTarget + ikTarget is applied while solving the IK chain.
                if (direction === 'ownerFollowsTarget' && affect === 'ikTarget') return;

                const ownerEndpoint = resolveChildOfOwnerElement(owner, constraint, activeContexts);
                const targetEndpoint = resolveChildOfTargetEndpoint(constraint, {
                    redirectIK: direction === 'targetFollowsOwner',
                    activeContexts
                });
                if (!ownerEndpoint || !targetEndpoint) return;

                const controlled = direction === 'targetFollowsOwner' ? targetEndpoint : ownerEndpoint;
                const driver = direction === 'targetFollowsOwner' ? ownerEndpoint : targetEndpoint;
                if (controlled.kind !== 'object') return;
                if (controlled.object === driver.object) return;
                // Driving an ancestor from its own descendant creates a feedback
                // loop. Sibling bones in the same armature are valid targets.
                for (let parent = driver.object?.parent; parent; parent = parent.parent) {
                    if (parent === controlled.object) return;
                }

                entries.push({
                    owner, constraint, direction, affect, controlled, driver,
                    active: constraint.enabled && clampChildOfInfluence(constraint.influence) > 0
                });
            });
        });
        return entries;
    }

    /**
     * Dependency ordering so a chain of constraints (A drives B, B drives C)
     * resolves in one deterministic pass. Entries left in a cycle keep their
     * stack order.
     */
    function orderExternalChildOfEntries(entries) {
        if (entries.length < 2) return entries;
        const objectKey = (endpoint) => String(endpoint?.object?.uuid || endpoint?.object?.id || '');
        const producers = new Map();
        entries.forEach((entry) => {
            const key = objectKey(entry.controlled);
            if (!producers.has(key)) producers.set(key, []);
            producers.get(key).push(entry);
        });
        const ordered = [];
        const emitted = new Set();
        const pending = entries.slice();
        let progressed = true;
        while (pending.length && progressed) {
            progressed = false;
            for (let index = 0; index < pending.length; index += 1) {
                const entry = pending[index];
                const blockers = (producers.get(objectKey(entry.driver)) || [])
                    .filter((producer) => producer !== entry && !emitted.has(producer));
                if (blockers.length) continue;
                pending.splice(index, 1);
                emitted.add(entry);
                ordered.push(entry);
                progressed = true;
                index -= 1;
            }
        }
        pending.forEach((entry) => ordered.push(entry));
        return ordered;
    }

    /**
     * Solves every Child Of instance driving one element, as a single chain.
     *
     * `displayed = (driverLocal_n · inverse_n) · ... · (driverLocal_1 · inverse_1) · owned`
     *
     * Because the element's transform is used for display, an on-screen edit is
     * converted back through that chain first, so what the user manipulates is
     * exactly what the element keeps as its own transform.
     */
    /**
     * Carries an element by giving it a real parent: the proxy holds the driver's
     * transform plus the captured offset, and the element keeps its own local
     * transform. Animation, keying and dragging therefore compose with the carry
     * exactly like a GameObject parented to another GameObject.
     */
    function applyChildOfAsParenting(entry) {
        const endpoint = entry.controlled;
        const object = endpoint?.object;
        if (!object) return false;
        let state = externalChildOfStates.get(object);
        if (state && state.parentingMode !== true) {
            detachChildOfProxy(state);
            externalChildOfStates.delete(object);
            state = null;
        }
        if (!state) {
            object.updateMatrix?.();
            state = {
                parentingMode: true,
                object,
                endpoint,
                proxy: null,
                originalParent: object.parent || null,
                baseLocal: object.matrix.clone(),
                appliedLocal: null,
                stackLocal: null,
                spaceKey: '',
                serial: -1,
                active: false,
                pendingDisplayedLocal: null
            };
            externalChildOfStates.set(object, state);
        }
        state.endpoint = endpoint;
        state.active = true;
        if (state.serial === externalUpdateSerial) return !!state.proxy;
        state.serial = externalUpdateSerial;

        const driverWorld = endpointWorldMatrix(entry.driver);
        if (!driverWorld) return false;
        attachChildOfProxy(state);
        const originalParent = state.originalParent || null;
        originalParent?.updateWorldMatrix?.(true, false);
        const parentWorld = originalParent?.matrixWorld?.clone?.() || new THREE.Matrix4();

        const spaceKey = buildChildOfEntrySpaceKey(entry.owner, entry.constraint, endpoint, state);
        state.spaceKey = spaceKey;

        const driverLocalMatrix = toSpaceLocalMatrix(THREE, driverWorld, parentWorld);
        // Capture the anchor even at zero influence. Otherwise the first frame
        // with nonzero influence decides the inverse, so playback and a direct
        // seek can produce different poses for the same time.
        const inverseMatrix = ensureChildOfInverse(entry.owner, entry.constraint, spaceKey, driverLocalMatrix);

        // Keep the element in the same local space while the constraint is
        // animated off. An identity proxy has exactly the original parent's
        // transform; removing/recreating it at the influence key would make
        // adjacent animation samples use different parent spaces.
        if (entry.active === false) {
            state.proxy.position.set(0, 0, 0);
            state.proxy.quaternion.identity();
            state.proxy.scale.set(1, 1, 1);
            state.proxy.updateMatrix();
            state.proxy.updateMatrixWorld?.(true, true);
            return true;
        }

        updateChildOfProxy(
            state,
            driverWorld,
            parentWorld,
            inverseMatrix,
            clampChildOfInfluence(entry.constraint.influence)
        );
        return true;
    }

    function solveChildOfChain(entries, spaceKey) {
        const chainObject = entries[0].controlled?.object;
        const existingState = chainObject ? externalChildOfStates.get(chainObject) : null;
        if (existingState?.parentingMode) {
            // Several instances now drive the same element: fall back to the matrix
            // chain, so undo the single-instance parenting first.
            detachChildOfProxy(existingState);
            externalChildOfStates.delete(chainObject);
        }
        const state = prepareExternalControlledEndpoint(entries[0].controlled, spaceKey);
        if (!state) return null;
        const object = state.object;

        const resolved = entries.map((entry) => {
            const driverWorld = endpointWorldMatrix(entry.driver);
            const spaceParentWorld = resolveEndpointSpaceParentWorld(entry.controlled);
            if (!driverWorld || !spaceParentWorld) return null;
            const driverLocalMatrix = toSpaceLocalMatrix(THREE, driverWorld, spaceParentWorld);
            const inverseKey = buildChildOfEntrySpaceKey(entry.owner, entry.constraint, entry.controlled, state);
            const inverseMatrix = ensureChildOfInverse(entry.owner, entry.constraint, inverseKey, driverLocalMatrix);
            return { entry, driverLocalMatrix, inverseMatrix };
        }).filter(Boolean);
        if (!resolved.length) return null;

        if (state.pendingDisplayedLocal) {
            const chain = new THREE.Matrix4();
            resolved.forEach(({ driverLocalMatrix, inverseMatrix }) => {
                const step = driverLocalMatrix.clone().multiply(inverseMatrix);
                chain.multiplyMatrices(step, chain);
            });
            state.baseLocal = chain.invert().multiply(state.pendingDisplayedLocal);
            state.pendingDisplayedLocal = null;
        }

        state.stackLocal = state.baseLocal.clone();
        resolved.forEach(({ entry, driverLocalMatrix, inverseMatrix }) => {
            const solved = evaluateChildOfLocalMatrix(THREE, {
                driverLocalMatrix,
                inverseMatrix,
                baseLocalMatrix: state.stackLocal.clone(),
                influence: clampChildOfInfluence(entry.constraint.influence)
            });
            if (!solved) return;
            applyEndpointLocalMatrix(entry.controlled, solved);
            state.stackLocal = solved.clone();
            state.appliedLocal = object.matrix.clone();
        });
        return { object, state };
    }

    function applyExternalChildOfConstraints(activeContexts) {
        externalUpdateSerial += 1;
        const entries = orderExternalChildOfEntries(
            collectExternalChildOfEntries(collectOwners(getEngine()), activeContexts)
        );

        // The signature covers every constraint that drives the same element, so
        // adding, removing or retargeting one of them re-anchors the element
        // instead of jumping it.
        const entriesByObject = new Map();
        const spaceKeys = new Map();
        entries.forEach((entry) => {
            const object = entry.controlled.object;
            const key = buildChildOfEntrySpaceKey(
                entry.owner, entry.constraint, entry.controlled,
                externalChildOfStates.get(object)
            );
            if (entry.active) spaceKeys.set(object, `${spaceKeys.get(object) || ''}||${key}`);
            if (!entriesByObject.has(object)) entriesByObject.set(object, []);
            entriesByObject.get(object).push(entry);
        });

        const activeObjects = new Set();
        entriesByObject.forEach((objectEntries, object) => {
            const activeEntries = objectEntries.filter((entry) => entry.active);
            const applicableEntries = activeEntries.length ? activeEntries : objectEntries.slice(0, 1);
            // An inactive sibling in a stack still needs a fixed inverse. Its
            // first active sample must not choose a new anchor based on seek order.
            objectEntries.filter((entry) => !entry.active && entry !== applicableEntries[0]).forEach((entry) => {
                const driverWorld = endpointWorldMatrix(entry.driver);
                const parentWorld = resolveEndpointSpaceParentWorld(entry.controlled);
                if (!driverWorld || !parentWorld) return;
                const inverseKey = buildChildOfEntrySpaceKey(
                    entry.owner, entry.constraint, entry.controlled,
                    externalChildOfStates.get(object)
                );
                ensureChildOfInverse(
                    entry.owner, entry.constraint, inverseKey,
                    toSpaceLocalMatrix(THREE, driverWorld, parentWorld)
                );
            });
            // A single instance driving a scene object is plain parenting: the
            // element keeps its own local transform and a proxy node carries it.
            if (applicableEntries.length === 1 && isProxyableChildOfObject(applicableEntries[0].controlled)) {
                if (applyChildOfAsParenting(applicableEntries[0])) activeObjects.add(object);
                return;
            }
            if (!activeEntries.length) return;
            const solved = solveChildOfChain(activeEntries, spaceKeys.get(object) || '');
            if (!solved) return;
            activeObjects.add(object);
        });

        [...externalChildOfStates.entries()].forEach(([object, state]) => {
            if (activeObjects.has(object)) return;
            detachChildOfProxy(state);
            restoreExternalChildOfState(state);
            externalChildOfStates.delete(object);
        });
    }

    function setObjectWorldTransform(object, worldPosition, worldQuaternion, scale = null) {
        if (!object) return false;
        if (worldPosition) {
            const localPosition = worldPosition.clone();
            if (object.parent?.worldToLocal) {
                object.parent.updateWorldMatrix?.(true, false);
                object.parent.worldToLocal(localPosition);
            }
            object.position.copy(localPosition);
        }
        if (worldQuaternion) {
            const localQuaternion = worldQuaternion.clone();
            if (object.parent?.getWorldQuaternion) {
                object.parent.updateWorldMatrix?.(true, false);
                localQuaternion.premultiply(
                    object.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
                );
            }
            object.quaternion.copy(localQuaternion.normalize());
        }
        if (scale && object.scale?.copy) object.scale.copy(scale);
        object.updateMatrixWorld?.(true);
        return true;
    }

    function getHelperEntryResetTransform(entry, handleType) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        const chain = context?.state?.chain;
        const effector = Array.isArray(chain) ? chain[chain.length - 1] : null;
        if (!handle || !effector) return null;
        effector.updateWorldMatrix?.(true, false);
        const resetStoredPosition = handleType === 'pole'
            ? context.state.defaultPolePosition
            : context.state.defaultTargetPosition;
        const referenceWorld = context.referenceWorldMatrix || context.reference?.matrixWorld;
        const resetLocal = resetStoredPosition && referenceWorld
            ? new THREE.Matrix4().compose(
                new THREE.Vector3(resetStoredPosition.x, resetStoredPosition.y, resetStoredPosition.z),
                handleType === 'target' && context.state.defaultTargetRotation
                    ? new THREE.Quaternion(
                        context.state.defaultTargetRotation.x,
                        context.state.defaultTargetRotation.y,
                        context.state.defaultTargetRotation.z,
                        context.state.defaultTargetRotation.w
                    )
                    : new THREE.Quaternion(),
                new THREE.Vector3(1, 1, 1)
            )
            : null;
        const displayedLocal = resetLocal && handleType === 'target' && context.handleCorrectionLocalMatrix
            ? context.handleCorrectionLocalMatrix.clone().multiply(resetLocal)
            : resetLocal;
        const displayedWorld = displayedLocal
            ? toSpaceWorldMatrix(THREE, displayedLocal, referenceWorld)
            : null;
        const worldPosition = displayedWorld
            ? new THREE.Vector3().setFromMatrixPosition(displayedWorld)
            : effector.getWorldPosition(new THREE.Vector3());
        const worldQuaternion = new THREE.Quaternion();
        if (displayedWorld && handleType === 'target') {
            displayedWorld.decompose(worldPosition, worldQuaternion, new THREE.Vector3());
            worldQuaternion.multiply(context.state.targetVisualCorrection || new THREE.Quaternion()).normalize();
        } else {
            effector.getWorldQuaternion(worldQuaternion);
        }
        const localPosition = worldPosition.clone();
        const localQuaternion = worldQuaternion.clone();
        if (handle.parent?.worldToLocal) {
            handle.parent.updateWorldMatrix?.(true, false);
            handle.parent.worldToLocal(localPosition);
            localQuaternion.premultiply(
                handle.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
            );
        }
        const rotation = handle.rotation.clone();
        rotation.setFromQuaternion(localQuaternion.normalize(), rotation.order);
        return {
            position: localPosition,
            rotation,
            scale: new THREE.Vector3(1, 1, 1)
        };
    }

    function captureHelperEntryPoseTransform(entry, handleType) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.state || !handle) return null;
        const { settings, defaultTargetPosition, defaultTargetRotation, defaultPolePosition } = context.state;
        return {
            position: handleType === 'target'
                ? settings.targetPosition || defaultTargetPosition
                : settings.polePosition || defaultPolePosition,
            quaternion: handleType === 'target' ? settings.targetRotation || defaultTargetRotation : null,
            scale: handle.scale.clone()
        };
    }

    function captureHelperEntryAnimationWorldMatrix(entry, handleType) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle) return null;
        const settings = context.state?.settings || {};
        const storedPosition = handleType === 'target'
            ? settings.targetPosition || context.state.defaultTargetPosition
            : settings.polePosition || context.state.defaultPolePosition;
        const referenceMatrix = context.referenceWorldMatrix || context.reference.matrixWorld;
        const worldPosition = storedPosition
            ? new THREE.Vector3(storedPosition.x, storedPosition.y, storedPosition.z)
                .applyMatrix4(referenceMatrix)
            : handle.getWorldPosition(new THREE.Vector3());
        const referenceRotation = new THREE.Quaternion().setFromRotationMatrix(referenceMatrix);
        const storedRotation = settings.targetRotation || context.state.defaultTargetRotation;
        const worldQuaternion = handleType === 'target' && storedRotation
            ? referenceRotation.multiply(new THREE.Quaternion(
                storedRotation.x, storedRotation.y, storedRotation.z, storedRotation.w
            ))
            : new THREE.Quaternion();
        return new THREE.Matrix4().compose(
            worldPosition,
            worldQuaternion.normalize(),
            new THREE.Vector3(1, 1, 1)
        );
    }

    function applyHelperEntryPoseTransform(entry, handleType, transform) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle || !transform?.position) return false;
        const position = new THREE.Vector3().copy(transform.position);
        let patch;
        if (handleType === 'target') {
            if (!transform.quaternion) return false;
            const { x, y, z, w } = transform.quaternion;
            const rotation = new THREE.Quaternion(x, y, z, w).normalize();
            setHelperEntryAuthoredTargetTransform(context, handle, position, rotation, transform.scale);
            patch = { targetPosition: position, targetRotation: rotation };
        } else {
            const referenceWorld = context.referenceWorldMatrix || context.reference.matrixWorld;
            setObjectWorldTransform(handle, position.clone().applyMatrix4(referenceWorld), null, transform.scale);
            patch = { polePosition: position };
        }
        return storeHelperEntryTransform(context, patch);
    }

    function setHelperEntryHidden(entry, handleType, hidden) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.state?.owner || !handle) return false;
        const patchKey = handleType === 'target' ? 'targetHidden' : 'poleHidden';
        const next = upsertEditorBoneIKSettings(
            context.state.owner,
            context.state.settings.boneName,
            { [patchKey]: hidden === true }
        );
        context.state.settings = next;
        handle.visible = hidden !== true;
        entry.guideLines.visible = entry.targetHandle.visible || entry.poleHandle.visible;
        windowRef.markSceneDirty?.();
        return true;
    }

    function resolveAuthoredTargetWorldMatrix(context, handle) {
        const reference = context.reference;
        if (!reference || !handle) return null;
        handle.updateWorldMatrix?.(true, false);
        const displayedPosition = handle.getWorldPosition(new THREE.Vector3());
        const displayedRotation = handle.getWorldQuaternion(new THREE.Quaternion())
            .multiply((context.state.targetVisualCorrection || new THREE.Quaternion()).clone().invert())
            .normalize();
        const displayedWorld = new THREE.Matrix4().compose(
            displayedPosition, displayedRotation, new THREE.Vector3(1, 1, 1)
        );
        // The reference bone may itself be rotated by this IK solve. Read the
        // space it had before solving, the same one used to evaluate Child Of.
        const referenceWorld = context.referenceWorldMatrix || reference.matrixWorld;
        const displayedLocal = toSpaceLocalMatrix(THREE, displayedWorld, referenceWorld);
        const correction = context.handleCorrectionLocalMatrix;
        const authoredLocal = correction
            ? correction.clone().invert().multiply(displayedLocal)
            : displayedLocal;
        return toSpaceWorldMatrix(THREE, authoredLocal, referenceWorld);
    }

    function worldMatrixToStoredHandleTransform(context, worldMatrix) {
        const referenceWorld = context.referenceWorldMatrix || context.reference.matrixWorld;
        const local = toSpaceLocalMatrix(THREE, worldMatrix, referenceWorld);
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        local.decompose(position, rotation, new THREE.Vector3());
        return { position, rotation: rotation.normalize() };
    }

    function syncHelperEntry(entry, handleType) {
        const context = entry?.context;
        const selection = handleType === 'target' ? entry?.targetSelection : entry?.poleSelection;
        const handle = selection?.mesh;
        if (!context?.state?.owner || !handle) return false;
        handle.updateWorldMatrix?.(true, false);
        const authoredWorld = handleType === 'target'
            ? resolveAuthoredTargetWorldMatrix(context, handle)
            : null;
        const authored = handleType === 'target'
            ? worldMatrixToStoredHandleTransform(context, authoredWorld)
            : null;
        const poleWorld = handleType === 'pole'
            ? worldMatrixToStoredHandleTransform(context, handle.matrixWorld).position
            : null;
        const patch = handleType === 'target'
            ? {
                targetPosition: authored.position,
                targetRotation: authored.rotation
            }
            : { polePosition: poleWorld };
        return storeHelperEntryTransform(context, patch);
    }

    function storeHelperEntryTransform(context, patch) {
        context.state.settings = upsertEditorBoneIKSettings(
            context.state.owner,
            context.state.settings.boneName,
            patch
        );
        windowRef.markSceneDirty?.();
        return true;
    }

    function readHelperEntryAnimationProperty(entry, handleType, property) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle) return null;
        handle.updateWorldMatrix?.(true, false);
        const authoredWorld = handleType === 'target'
            ? resolveAuthoredTargetWorldMatrix(context, handle)
            : null;
        if (property === 'position') {
            const stored = worldMatrixToStoredHandleTransform(
                context, authoredWorld || handle.matrixWorld
            ).position;
            return [stored.x, stored.y, stored.z];
        }
        if (property === 'quaternion') {
            const stored = worldMatrixToStoredHandleTransform(
                context, authoredWorld || handle.matrixWorld
            ).rotation;
            return [stored.x, stored.y, stored.z, stored.w];
        }
        return null;
    }

    function setHelperEntryAuthoredTargetTransform(context, handle, position, rotation, scale = null) {
        const authoredLocal = new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1));
        const displayedLocal = context.handleCorrectionLocalMatrix
            ? context.handleCorrectionLocalMatrix.clone().multiply(authoredLocal)
            : authoredLocal;
        const referenceWorld = context.referenceWorldMatrix || context.reference.matrixWorld;
        const displayedWorld = toSpaceWorldMatrix(THREE, displayedLocal, referenceWorld);
        const displayedPosition = new THREE.Vector3();
        const displayedRotation = new THREE.Quaternion();
        displayedWorld.decompose(displayedPosition, displayedRotation, new THREE.Vector3());
        displayedRotation.multiply(context.state.targetVisualCorrection || new THREE.Quaternion());
        return setObjectWorldTransform(handle, displayedPosition, displayedRotation.normalize(), scale);
    }

    function writeHelperEntryAnimationProperty(entry, handleType, property, values) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle || !Array.isArray(values)) return false;
        const referenceWorld = context.referenceWorldMatrix || context.reference.matrixWorld;
        if (handleType === 'target' && (property === 'position' || property === 'quaternion')) {
            const currentAuthored = worldMatrixToStoredHandleTransform(
                context, resolveAuthoredTargetWorldMatrix(context, handle)
            );
            const position = property === 'position' && values.length >= 3
                ? new THREE.Vector3(Number(values[0]) || 0, Number(values[1]) || 0, Number(values[2]) || 0)
                : currentAuthored.position;
            const rotation = property === 'quaternion' && values.length >= 4
                ? new THREE.Quaternion(
                    Number(values[0]) || 0, Number(values[1]) || 0, Number(values[2]) || 0,
                    Number.isFinite(Number(values[3])) ? Number(values[3]) : 1
                ).normalize()
                : currentAuthored.rotation;
            return setHelperEntryAuthoredTargetTransform(context, handle, position, rotation);
        }
        if (property === 'position' && values.length >= 3) {
            const worldPosition = new THREE.Vector3(
                Number(values[0]) || 0,
                Number(values[1]) || 0,
                Number(values[2]) || 0
            ).applyMatrix4(referenceWorld);
            return setObjectWorldTransform(handle, worldPosition, null);
        }
        if (property === 'quaternion' && values.length >= 4) {
            const worldQuaternion = new THREE.Quaternion()
                .setFromRotationMatrix(referenceWorld)
                .multiply(new THREE.Quaternion(
                    Number(values[0]) || 0,
                    Number(values[1]) || 0,
                    Number(values[2]) || 0,
                    Number.isFinite(Number(values[3])) ? Number(values[3]) : 1
                ).normalize());
            return setObjectWorldTransform(handle, null, worldQuaternion);
        }
        return false;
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
        reference?.updateWorldMatrix?.(true, false);
        const referenceWorldMatrix = reference?.matrixWorld?.clone?.() || null;
        const restTarget = (!state.defaultTargetPosition || !state.defaultTargetRotation)
            ? captureEditorIKRestTargetTransform(THREE, state.owner, effector, reference)
            : null;
        if (!state.defaultTargetPosition) {
            state.defaultTargetPosition = restTarget?.position
                || worldPositionToStored(reference, effectorWorld);
        }
        if (!state.defaultTargetRotation) {
            state.defaultTargetRotation = restTarget?.rotation
                || worldRotationToStored(
                    reference,
                    effector.getWorldQuaternion(new THREE.Quaternion())
                );
        }
        if (!state.defaultPolePosition) {
            state.defaultPolePosition = worldPositionToStored(
                reference,
                createDefaultPoleWorld(state, rootWorld, effectorWorld)
            );
        }
        const targetWorld = storedPositionToWorld(
            reference,
            state.settings.targetPosition || state.defaultTargetPosition
        );
        const targetWorldRotation = storedRotationToWorld(
            reference,
            state.settings.targetRotation || state.defaultTargetRotation
        );
        const storedTargetPosition = state.settings.targetPosition || state.defaultTargetPosition;
        const storedTargetRotation = state.settings.targetRotation || state.defaultTargetRotation;
        // The handle's own local matrix is only needed when a Child Of instance
        // actually drives it, so it is built on demand. The IK path without any
        // constraint therefore stays exactly as it was.
        let targetLocalMatrix = null;
        const resolveTargetLocalMatrix = () => {
            if (!targetLocalMatrix) {
                targetLocalMatrix = new THREE.Matrix4().compose(
                    new THREE.Vector3(
                        Number(storedTargetPosition?.x) || 0,
                        Number(storedTargetPosition?.y) || 0,
                        Number(storedTargetPosition?.z) || 0
                    ),
                    new THREE.Quaternion(
                        Number(storedTargetRotation?.x) || 0,
                        Number(storedTargetRotation?.y) || 0,
                        Number(storedTargetRotation?.z) || 0,
                        Number.isFinite(Number(storedTargetRotation?.w)) ? Number(storedTargetRotation.w) : 1
                    ).normalize(),
                    new THREE.Vector3(1, 1, 1)
                );
            }
            return targetLocalMatrix;
        };
        const constrainedTarget = applyChildOfConstraints(
            state,
            targetWorld,
            targetWorldRotation,
            resolveTargetLocalMatrix
        );
        return {
            reference,
            referenceWorldMatrix,
            resolveTargetLocalMatrix,
            targetWorld: constrainedTarget.targetWorld,
            targetWorldRotation: constrainedTarget.targetWorldRotation,
            handleCorrectionLocalMatrix: constrainedTarget.handleCorrectionLocalMatrix || null,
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
        if (settings.preserveRootRoll === true) {
            applyEditorIKRootRollLock(
                THREE,
                chain,
                state.baseQuaternions.get(chain[0]),
                positions.targetWorld
            );
        }
        applyEditorIKEffectorRotation(
            THREE,
            chain[chain.length - 1],
            positions.targetWorldRotation
        );
        chain.forEach((bone) => state.appliedQuaternions.set(bone, bone.quaternion.clone()));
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

    function updateTargetBillboard(entry, camera) {
        if (!entry?.targetHandle || !entry?.targetVisual || !camera?.getWorldQuaternion) return;
        entry.targetHandle.updateWorldMatrix?.(true, false);
        const handleWorldRotation = entry.targetHandle.getWorldQuaternion(new THREE.Quaternion());
        const cameraWorldRotation = camera.getWorldQuaternion(new THREE.Quaternion());
        entry.targetVisual.quaternion.copy(
            handleWorldRotation.invert().multiply(cameraWorldRotation).normalize()
        );
        entry.targetVisual.updateMatrixWorld?.(true);
    }

    function updateHelpers(activeContexts) {
        const engine = getEngine();
        if (!ensureHelpersRoot() || engine?.isPlaying === true) {
            hideHelpers();
            return;
        }
        const selectedObjects = getSelectedObjects();
        const selectedHandles = new Set(selectedObjects
            .filter((object) => object?.isEditorIKHandle === true)
            .map((object) => object.uuid));
        const selectedKeys = new Set(selectedObjects
            .filter((object) => object?.isEditorIKHandle === true)
            .map((object) => object.editorIKKey));
        selectedObjects.filter((object) => object?.isVirtual === true && object.type === 'Bone')
            .forEach((bone) => {
                if (bone.parent && bone.name) selectedKeys.add(stateKey(bone.parent, bone.name));
            });
        helperEntries.forEach((entry, key) => {
            if (activeContexts.has(key)) return;
            entry.group.visible = false;
            entry.context = null;
        });
        let visibleContextCount = 0;
        activeContexts.forEach((context, key) => {
            const entry = createHelperEntry(key);
            if (!entry) return;
            entry.context = context;
            entry.targetSelection.parent = context.state.owner;
            entry.poleSelection.parent = context.state.owner;
            entry.targetSelection.name = `${context.state.settings.boneName} IK Target`;
            entry.poleSelection.name = `${context.state.settings.boneName} IK Pole`;
            entry.targetSelection.editorIKBoneName = context.state.settings.boneName;
            entry.poleSelection.editorIKBoneName = context.state.settings.boneName;
            entry.targetHandle.position.copy(context.targetWorld);
            entry.poleHandle.position.copy(context.poleWorld);
            entry.targetHandle.quaternion.copy(context.targetWorldRotation)
                .multiply(context.state.targetVisualCorrection || new THREE.Quaternion())
                .normalize();
            entry.poleHandle.quaternion.identity();
            entry.targetHandle.visible = context.state.settings.targetHidden !== true;
            entry.poleHandle.visible = context.state.settings.poleHidden !== true;
            entry.guideLines.visible = entry.targetHandle.visible || entry.poleHandle.visible;
            const camera = engine?.camera;
            const distance = camera?.position ? camera.position.distanceTo(context.targetWorld) : 8;
            const scale = Math.max(0.5, distance * 0.04);
            entry.targetHandle.scale.setScalar(
                scale * (Number(context.state.settings.targetHandleSize) || 1)
            );
            entry.poleHandle.scale.setScalar(scale);
            updateTargetBillboard(entry, camera);
            const constraintSelected = selectedKeys.has(key);
            const targetSelected = selectedHandles.has(entry.targetSelection.uuid)
                || (selectedHandles.size === 0 && constraintSelected);
            const poleSelected = selectedHandles.has(entry.poleSelection.uuid)
                || (selectedHandles.size === 0 && constraintSelected);
            entry.targetVisual.material.color.setHex(targetSelected ? 0xffef78 : 0xffd632);
            entry.targetVisual.material.opacity = targetSelected ? 0.66 : 0.55;
            entry.poleHandle.material.color.setHex(poleSelected ? 0x91efff : 0x2cbfe5);
            entry.guideLines.material.opacity = constraintSelected ? 0.82 : 0.52;
            updateGuideGeometry(entry, context);
            entry.group.visible = context.state.owner?.editorShowBones === true;
            if (entry.group.visible) visibleContextCount += 1;
        });
        helpersRoot.visible = visibleContextCount > 0;
    }

    function resolveSelectionObject(uuid) {
        const object = selectionObjects.get(String(uuid || '')) || null;
        if (!object) return null;
        const entry = helperEntries.get(object.editorIKKey);
        return entry?.group?.visible && entry.context ? object : null;
    }

    function getSelectionObjectsForOwner(owner) {
        if (!owner) return [];
        const result = [];
        helperEntries.forEach((entry) => {
            if (!entry?.group?.visible || entry.context?.state?.owner !== owner) return;
            if (entry.targetSelection && entry.targetHandle.visible) result.push(entry.targetSelection);
            if (entry.poleSelection && entry.poleHandle.visible) result.push(entry.poleSelection);
        });
        return result;
    }

    function getAnimationObjectsForOwner(owner) {
        if (!owner) return [];
        const collect = () => {
            const result = [];
            helperEntries.forEach((entry) => {
                if (entry?.context?.state?.owner !== owner) return;
                if (entry.targetSelection) result.push(entry.targetSelection);
                if (entry.poleSelection) result.push(entry.poleSelection);
            });
            return result;
        };
        let result = collect();
        if (result.length === 0
            && normalizeEditorBoneIKSettingsList(owner.editorBoneIK).some((settings) => settings.enabled)) {
            update();
            result = collect();
        }
        return result;
    }

    function raycastHandle(raycasterRef) {
        if (!raycasterRef || !helpersRoot?.visible || getEngine()?.editorViewportGizmosVisible === false) return null;
        const handles = [];
        helperEntries.forEach((entry) => {
            if (!entry.group.visible || !entry.context) return;
            if (entry.targetHandle.visible) handles.push(entry.targetVisual);
            if (entry.poleHandle.visible) handles.push(entry.poleHandle);
        });
        if (!handles.length) return null;
        const hit = raycasterRef.intersectObjects(handles, false)[0] || null;
        const key = hit?.object?.userData?.editorIKKey;
        const type = hit?.object?.userData?.editorIKHandle;
        const entry = key ? helperEntries.get(key) : null;
        const object = type === 'target' ? entry?.targetSelection : entry?.poleSelection;
        if (!object) return null;
        return { ...object, viewportHitDistance: Number(hit.distance) || 0 };
    }

    function revealAllHandles() {
        const engine = getEngine();
        let changed = false;
        collectOwners(engine).forEach((owner) => {
            normalizeEditorBoneIKSettingsList(owner.editorBoneIK).forEach((settings) => {
                if (!settings.targetHidden && !settings.poleHidden) return;
                upsertEditorBoneIKSettings(owner, settings.boneName, {
                    targetHidden: false,
                    poleHidden: false
                });
                changed = true;
            });
        });
        if (changed) {
            windowRef.markSceneDirty?.();
            update();
        }
        return changed;
    }

    function update(options = {}) {
        const engine = getEngine();
        const actionEditorOpen = (Number(windowRef.__edgeActionEditorGlobalTimeline?.activePanels) || 0) > 0;
        const animationPlaying = typeof options.bonePhysicsPlaying === 'boolean'
            ? options.bonePhysicsPlaying
            : (windowRef.__edgeActionEditorGlobalTimeline?.playingSources?.size || 0) > 0;
        const previewOwners = !suspended && engine?.isEditorMode !== false && engine?.isPlaying !== true
            ? collectOwners(engine)
            : [];
        const physicsOwners = options.skipBonePhysics === true ? [] : prepareEditorBonePhysicsPreview(
            options.bakeOwner ? previewOwners.filter((owner) => owner === options.bakeOwner) : previewOwners,
            animationPlaying
        );
        restoreDampedTrackStates();
        if (suspended || !engine || engine.isEditorMode === false || engine.isPlaying === true) {
            states.forEach((state) => restoreState(state));
            states.clear();
            externalChildOfStates.forEach(detachChildOfProxy);
            externalChildOfStates.forEach(restoreExternalChildOfState);
            externalChildOfStates.clear();
            lastActiveContexts = new Map();
            hideHelpers();
            return false;
        }

        const activeKeys = new Set();
        const activeContexts = new Map();
        const reverseDrivenIKHandles = new Set();
        previewOwners.forEach((owner) => {
            normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf).forEach((constraint) => {
                if (!constraint.enabled || !constraint.targetObjectId || !constraint.targetBoneName
                    || clampChildOfInfluence(constraint.influence) <= 0
                    || normalizeChildOfDirection(constraint.direction) !== 'targetFollowsOwner') return;
                const targetOwner = resolveChildOfTarget(constraint);
                if (targetOwner && findEnabledEditorIKSettings(targetOwner, constraint.targetBoneName)) {
                    reverseDrivenIKHandles.add(stateKey(targetOwner, constraint.targetBoneName));
                    // If IK was just enabled, release any earlier Child Of solve
                    // that was writing directly into this bone before IK reads it.
                    const targetBone = resolveBoneByName(targetOwner, constraint.targetBoneName);
                    const oldState = externalChildOfStates.get(targetBone);
                    if (oldState) {
                        detachChildOfProxy(oldState);
                        restoreExternalChildOfState(oldState);
                        externalChildOfStates.delete(targetBone);
                    }
                }
            });
        });
        const applyIK = () => {
            previewOwners.forEach((owner) => {
                const settingsList = normalizeEditorBoneIKSettingsList(owner.editorBoneIK);
                const childOfConstraints = normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf);
                settingsList.forEach((settings) => {
                    if (!settings.enabled) return;
                    const drivesIKHandle = childOfConstraints.some((constraint) => (
                        constraint.boneName === settings.boneName
                        && constraint.enabled
                        && !!constraint.targetObjectId
                        && clampChildOfInfluence(constraint.influence) > 0
                        && resolveChildOfAffect(constraint.affect, true) === 'ikTarget'
                    ));
                    const key = stateKey(owner, settings.boneName);
                    if (!actionEditorOpen && owner !== options.bakeOwner
                        && !drivesIKHandle && !reverseDrivenIKHandles.has(key)) return;
                    activeKeys.add(key);
                    const context = updateConstraint(owner, settings);
                    if (context) activeContexts.set(key, context);
                });
            });
            [...states.keys()].forEach((key) => {
                if (!activeKeys.has(key)) clearState(key, bakingAction);
            });
            lastActiveContexts = activeContexts;
        };
        getBoneConstraintPassOrder(previewOwners).forEach((type) => {
            if (type === 'inverseKinematics') applyIK();
            else if (type === 'childOf') applyExternalChildOfConstraints(activeContexts);
            else if (type === 'dampedTrack') applyDampedTrackConstraints(engine);
            else if (type === 'bonePhysics' && options.skipBonePhysics !== true) {
                updateEditorBonePhysicsPreview(
                    physicsOwners, options.bonePhysicsDeltaTime ?? engine.time?.deltaTime,
                    animationPlaying
                );
            }
        });
        if (!bakingAction) updateHelpers(activeContexts);
        return activeContexts.size > 0;
    }

    function withActionBake(callback) {
        // Sample with independent solver state while preserving live poses and parenting proxies.
        const owners = collectOwners(getEngine());
        const poses = new Map();
        const capture = (object) => {
            if (object?.position?.clone && object?.quaternion?.clone && object?.scale?.clone) {
                poses.set(object, [object.position.clone(), object.quaternion.clone(), object.scale.clone()]);
            }
        };
        owners.forEach((owner) => {
            capture(owner);
            capture(owner.mesh);
            owner.mesh?.traverse?.((node) => { if (node.isBone) capture(node); });
        });
        const preview = { states, externalChildOfStates, dampedTrackStates, inverseCache, lastActiveContexts, externalUpdateSerial };
        const proxies = [];
        externalChildOfStates.forEach((state) => {
            if (state.proxy) proxies.push([state, state.proxy]);
            detachChildOfProxy(state);
            restoreExternalChildOfState(state);
        });
        dampedTrackStates = new Map(dampedTrackStates);
        restoreDampedTrackStates();
        states.forEach(restoreState);
        states = new Map();
        externalChildOfStates = new Map();
        inverseCache = new Map();
        bakingAction = true;
        try {
            return callback();
        } finally {
            externalChildOfStates.forEach(detachChildOfProxy);
            ({ states, externalChildOfStates, dampedTrackStates, inverseCache, lastActiveContexts, externalUpdateSerial } = preview);
            for (const [state, proxy] of proxies) {
                state.originalParent?.add(proxy);
                proxy.add(state.object);
                state.proxy = proxy;
                proxy.updateMatrixWorld?.(true);
            }
            poses.forEach(([position, quaternion, scale], object) => {
                object.position.copy(position);
                object.quaternion.copy(quaternion);
                object.scale.copy(scale);
                object.updateMatrix?.();
            });
            owners.forEach((owner) => owner.mesh?.updateWorldMatrix?.(true, true));
            bakingAction = false;
        }
    }

    function notifySettingsChanged(owner, boneName) {
        const settings = normalizeEditorBoneIKSettingsList(owner?.editorBoneIK)
            .find((entry) => entry.boneName === String(boneName || '')) || null;
        clearState(stateKey(owner, boneName), settings?.enabled !== true);
        update();
    }

    function setConstraintEnabled(owner, boneName, enabled) {
        const name = String(boneName || '').trim();
        if (!owner || !name) return null;
        const current = normalizeEditorBoneIKSettingsList(owner.editorBoneIK)
            .find((entry) => entry.boneName === name) || null;
        const nextEnabled = enabled === true;
        if (current?.enabled === nextEnabled) return current;

        if (!nextEnabled) {
            const next = upsertEditorBoneIKSettings(owner, name, { enabled: false });
            notifySettingsChanged(owner, name);
            return next;
        }

        clearState(stateKey(owner, name));
        let next = upsertEditorBoneIKSettings(owner, name, { enabled: true });
        const fkMatch = captureEditorIKFKPoseSettings(THREE, owner, next);
        if (fkMatch) next = upsertEditorBoneIKSettings(owner, name, fkMatch);
        update();
        return next;
    }

    /**
     * Blender's "Set Inverse" / "Clear Inverse".
     *
     * Set Inverse stores the offset that puts the controlled element back on its
     * own transform at the driver's current pose, so it never jumps afterwards.
     * Clear Inverse stores the identity offset, which snaps the element onto the
     * driver's frame.
     */
    function setChildOfInverse(owner, constraintId, clear = false) {
        update();
        const constraint = findEditorBoneChildOfSettings(owner, constraintId);
        if (!constraint) return false;
        const previousInverse = {
            inverseMatrix: constraint.inverseMatrix?.slice() || null,
            inverseSpaceKey: constraint.inverseSpaceKey
        };
        const direction = normalizeChildOfDirection(constraint.direction);
        const targetEndpoint = resolveChildOfTargetEndpoint(constraint, {
            redirectIK: direction === 'targetFollowsOwner'
        });
        const ownerEndpoint = direction === 'targetFollowsOwner' && targetEndpoint?.kind === 'matrix'
            ? { kind: 'object', object: resolveBoneByName(owner, constraint.boneName), owner }
            : resolveChildOfOwnerElement(owner, constraint, lastActiveContexts);
        if (!ownerEndpoint || !targetEndpoint) return false;
        const controlled = direction === 'targetFollowsOwner' ? targetEndpoint : ownerEndpoint;
        const driver = direction === 'targetFollowsOwner' ? ownerEndpoint : targetEndpoint;
        const driverWorld = endpointWorldMatrix(driver);
        let spaceParentWorld = resolveEndpointSpaceParentWorld(controlled);
        // A target bone below the IK reference inherits the reference's solved
        // rotation. Use the same live space for both sides of Set Inverse so
        // their shared motion cancels, as it does before the IK solve.
        if (direction === 'ownerFollowsTarget' && controlled?.kind === 'matrix'
            && driver?.object && controlled.spaceParentObject) {
            for (let ancestor = driver.object; ancestor; ancestor = ancestor.parent) {
                if (ancestor !== controlled.spaceParentObject) continue;
                controlled.spaceParentObject.updateWorldMatrix?.(true, false);
                spaceParentWorld = controlled.spaceParentObject.matrixWorld.clone();
                break;
            }
        }
        if (!driverWorld || !spaceParentWorld) return false;

        const spaceKey = buildChildOfEntrySpaceKey(
            owner, constraint, controlled,
            externalChildOfStates.get(controlled.object)
        );
        const inverseMatrix = clear
            ? new THREE.Matrix4()
            : computeChildOfInverseMatrix(
                THREE,
                toSpaceLocalMatrix(THREE, driverWorld, spaceParentWorld)
            );
        updateEditorBoneChildOfSettings(owner, constraint.id, {
            inverseMatrix: inverseMatrix.toArray(),
            inverseSpaceKey: spaceKey
        });
        // "Set Inverse" / "Clear Inverse" always win over the in-memory anchor.
        inverseCache.set(`${String(owner?.uuid || owner?.id || '')}|${constraint.id}`, {
            key: spaceKey,
            matrix: inverseMatrix.clone()
        });
        update();
        const nextConstraint = findEditorBoneChildOfSettings(owner, constraint.id);
        const nextInverse = {
            inverseMatrix: nextConstraint?.inverseMatrix?.slice() || null,
            inverseSpaceKey: nextConstraint?.inverseSpaceKey || ''
        };
        const savedInActionSource = windowRef.uiActionEditorRecordChildOfInverse?.(
            owner, constraint.id, nextInverse
        ) === true;
        if (!savedInActionSource) windowRef.markSceneDirty?.();
        if (JSON.stringify(previousInverse) !== JSON.stringify(nextInverse)) {
            const history = typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef;
            if (!savedInActionSource && history?.execute) {
                const cacheId = `${String(owner?.uuid || owner?.id || '')}|${constraint.id}`;
                const restore = (snapshot) => {
                    if (!findEditorBoneChildOfSettings(owner, constraint.id)) return;
                    updateEditorBoneChildOfSettings(owner, constraint.id, snapshot);
                    if (snapshot.inverseMatrix?.length === 16) {
                        inverseCache.set(cacheId, {
                            key: snapshot.inverseSpaceKey,
                            matrix: new THREE.Matrix4().fromArray(snapshot.inverseMatrix)
                        });
                    } else {
                        inverseCache.delete(cacheId);
                    }
                    windowRef.markSceneDirty?.();
                    update();
                };
                let alreadyApplied = true;
                history.execute({
                    execute() {
                        if (alreadyApplied) { alreadyApplied = false; return; }
                        restore(nextInverse);
                    },
                    undo() { restore(previousInverse); }
                });
            }
        }
        return true;
    }

    function captureChildOfLocalEdit(object) {
        const target = object?.mesh || object;
        const state = externalChildOfStates.get(target);
        if (!state) return false;
        target.updateMatrix?.();
        // Treat the pose on screen as the edit being committed and re-solve, so
        // the element keeps exactly what it shows while the transform it owns is
        // updated to the matching value.
        state.pendingDisplayedLocal = target.matrix.clone();
        update();
        return true;
    }

    /**
     * The transform a Child Of controlled element owns *before* the constraint
     * runs, i.e. the value the solver consumes as its local input.
     *
     * The constraint has to write its solved pose into the element so the
     * viewport can show it, but authoring (keying, Action evaluation) must be
     * expressed in this value's space. Recording the solved pose instead makes
     * playback apply the driver a second time, which is why animating a
     * constrained element used to drift away from its driver.
     */
    function resolveChildOfAuthoredTransform(object) {
        const target = object?.mesh || object;
        if (!target) return null;
        const state = externalChildOfStates.get(target);
        if (state?.parentingMode) {
            // Parented elements already hold their own local transform: that IS the
            // authored value the action curve stores.
            target.updateMatrix?.();
            const position = new THREE.Vector3();
            const rotation = new THREE.Quaternion();
            const scale = new THREE.Vector3();
            target.matrix.decompose(position, rotation, scale);
            return {
                position: position.toArray(),
                quaternion: rotation.toArray(),
                scale: scale.toArray()
            };
        }
        if (!state?.baseLocal) return null;
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        state.baseLocal.decompose(position, rotation, scale);
        return {
            position: position.toArray(),
            quaternion: rotation.toArray(),
            scale: scale.toArray()
        };
    }

    function isChildOfControlled(object) {
        const target = object?.mesh || object;
        return !!target && externalChildOfStates.has(target);
    }

    function frame() {
        const timelinePlaying = (windowRef.__edgeActionEditorGlobalTimeline?.playingSources?.size || 0) > 0;
        update({ skipBonePhysics: timelinePlaying });
        if (typeof windowRef.requestAnimationFrame === 'function') {
            animationFrame = windowRef.requestAnimationFrame(frame);
        }
    }

    windowRef.resolveEditorIKSelectionObject = resolveSelectionObject;
    windowRef.getEditorIKSelectionObjectsForOwner = getSelectionObjectsForOwner;
    windowRef.getEditorIKAnimationObjectsForOwner = getAnimationObjectsForOwner;
    windowRef.revealAllEditorIKHandles = revealAllHandles;
    windowRef.raycastEditorIKHandle = raycastHandle;
    if (typeof windowRef.requestAnimationFrame === 'function') animationFrame = windowRef.requestAnimationFrame(frame);

    const controller = {
        update,
        withActionBake,
        getRotationResetHandle(owner, boneName) {
            const entry = helperEntries.get(stateKey(owner, boneName));
            return entry?.group.visible && entry.context ? entry.targetSelection : null;
        },
        notifySettingsChanged,
        setConstraintEnabled,
        setChildOfInverse,
        captureChildOfLocalEdit,
        resolveChildOfAuthoredTransform,
        isChildOfControlled,
        releaseControlledMeshForReplacement(object) {
            const state = externalChildOfStates.get(object);
            if (!state?.parentingMode) return false;
            detachChildOfProxy(state);
            externalChildOfStates.delete(object);
            return true;
        },
        /**
         * Marks a window in which the caller writes elements' OWN transforms
         * (Action/timeline evaluation). Outside such a window a change to a
         * constrained element is treated as an edit of the displayed pose.
         */
        beginAuthoredWrite() {
            authoredWriteDepth += 1;
            return authoredWriteDepth;
        },
        endAuthoredWrite() {
            authoredWriteDepth = Math.max(0, authoredWriteDepth - 1);
            return authoredWriteDepth;
        },
        /**
         * Runs `callback` with every parenting proxy removed, so scene
         * serialization stores the elements' own transforms and their real
         * parents. The proxies and the carry come back on the next update.
         */
        withChildOfProxiesDetached(callback) {
            if (typeof callback !== 'function') return undefined;
            const detached = [];
            externalChildOfStates.forEach((state) => {
                if (!state.proxy) return;
                detachChildOfProxy(state);
                detached.push(state);
            });
            try {
                return callback();
            } finally {
                detached.forEach((state) => attachChildOfProxy(state));
                if (detached.length) update();
            }
        },
        withDampedTrackRestored(callback) {
            if (typeof callback !== 'function') return undefined;
            const shouldResume = dampedTrackStates.size > 0;
            restoreDampedTrackStates();
            try {
                return callback();
            } finally {
                if (shouldResume) update();
            }
        },
        resetConstraint: notifySettingsChanged,
        suspend() {
            suspended = true;
            resetEditorBonePhysicsPreview(collectOwners(getEngine()));
            restoreDampedTrackStates();
            states.forEach((state) => restoreState(state));
            states.clear();
            externalChildOfStates.forEach(detachChildOfProxy);
            externalChildOfStates.forEach(restoreExternalChildOfState);
            externalChildOfStates.clear();
            lastActiveContexts = new Map();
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
            resetEditorBonePhysicsPreview(collectOwners(getEngine()));
            states.forEach((state) => restoreState(state));
            restoreDampedTrackStates();
            states.clear();
            externalChildOfStates.forEach(detachChildOfProxy);
            externalChildOfStates.forEach(restoreExternalChildOfState);
            externalChildOfStates.clear();
            helpersRoot?.parent?.remove?.(helpersRoot);
            if (windowRef.resolveEditorIKSelectionObject === resolveSelectionObject) {
                delete windowRef.resolveEditorIKSelectionObject;
            }
            if (windowRef.getEditorIKSelectionObjectsForOwner === getSelectionObjectsForOwner) {
                delete windowRef.getEditorIKSelectionObjectsForOwner;
            }
            if (windowRef.getEditorIKAnimationObjectsForOwner === getAnimationObjectsForOwner) {
                delete windowRef.getEditorIKAnimationObjectsForOwner;
            }
            if (windowRef.revealAllEditorIKHandles === revealAllHandles) {
                delete windowRef.revealAllEditorIKHandles;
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
