import { setEditorContextValue } from '../app/EditorContext.js?v=1';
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
} from '../../shared/EditorBoneChildOf.js?v=1';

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
    const states = new Map();
    const helperEntries = new Map();
    const selectionObjects = new Map();
    const externalChildOfStates = new Map();
    let helpersRoot = null;
    let animationFrame = null;
    let suspended = false;
    let externalUpdateSerial = 0;
    let lastActiveContexts = new Map();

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

    function resolveChildOfOwnerElement(owner, settings, activeContexts = lastActiveContexts) {
        const ikSettings = normalizeEditorBoneIKSettingsList(owner?.editorBoneIK)
            .find((entry) => entry.boneName === settings.boneName && entry.enabled) || null;
        const affect = settings.affect === 'auto'
            ? (ikSettings ? 'ikTarget' : 'bone')
            : settings.affect;
        if (affect === 'ikTarget') {
            const context = activeContexts.get(stateKey(owner, settings.boneName));
            if (!context) return null;
            return {
                kind: 'matrix',
                matrixWorld: new THREE.Matrix4().compose(
                    context.targetWorld.clone(),
                    context.targetWorldRotation.clone(),
                    new THREE.Vector3(1, 1, 1)
                )
            };
        }
        const bone = resolveBoneByName(owner, settings.boneName);
        return bone ? { kind: 'object', object: bone, wrapper: null } : null;
    }

    function endpointWorldMatrix(endpoint) {
        if (endpoint?.kind === 'matrix') return endpoint.matrixWorld.clone();
        const object = endpoint?.object || endpoint;
        if (!object) return null;
        object.updateWorldMatrix?.(true, false);
        return object.matrixWorld?.clone?.() || null;
    }

    function matricesMatch(a, b, epsilon = 1e-7) {
        if (!a?.elements || !b?.elements) return false;
        return a.elements.every((value, index) => Math.abs(value - b.elements[index]) <= epsilon);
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
        object.updateMatrix?.();
        if (state.appliedLocal && !matricesMatch(object.matrix, state.appliedLocal)) return;
        state.baseLocal.decompose(object.position, object.quaternion, object.scale);
        object.updateMatrix?.();
        object.updateWorldMatrix?.(false, true);
        syncControlledWrapper(state.endpoint);
    }

    function prepareExternalControlledEndpoint(endpoint) {
        const object = endpoint?.object;
        if (!object) return null;
        let state = externalChildOfStates.get(object);
        if (!state) {
            object.updateMatrix?.();
            state = { object, endpoint, baseLocal: object.matrix.clone(), appliedLocal: null, serial: 0, active: false };
            externalChildOfStates.set(object, state);
        }
        state.endpoint = endpoint;
        state.active = true;
        if (state.serial === externalUpdateSerial) return state;
        object.updateMatrix?.();
        if (state.appliedLocal && matricesMatch(object.matrix, state.appliedLocal)) {
            state.baseLocal.decompose(object.position, object.quaternion, object.scale);
            object.updateMatrix?.();
        } else {
            state.baseLocal = object.matrix.clone();
        }
        object.updateWorldMatrix?.(true, false);
        state.serial = externalUpdateSerial;
        return state;
    }

    function setEndpointWorldMatrix(endpoint, worldMatrix) {
        const object = endpoint?.object;
        if (!object || !worldMatrix) return false;
        const localMatrix = worldMatrix.clone();
        if (object.parent?.matrixWorld) {
            object.parent.updateWorldMatrix?.(true, false);
            localMatrix.premultiply(object.parent.matrixWorld.clone().invert());
        }
        localMatrix.decompose(object.position, object.quaternion, object.scale);
        object.updateMatrix?.();
        object.updateWorldMatrix?.(false, true);
        syncControlledWrapper(endpoint);
        const state = externalChildOfStates.get(object);
        if (state) state.appliedLocal = object.matrix.clone();
        return true;
    }

    function blendChildOfWorldMatrix(currentMatrix, constrainedMatrix, influence) {
        if (influence >= 1 - 1e-8) return constrainedMatrix;
        const currentPosition = new THREE.Vector3();
        const currentRotation = new THREE.Quaternion();
        const currentScale = new THREE.Vector3();
        const constrainedPosition = new THREE.Vector3();
        const constrainedRotation = new THREE.Quaternion();
        const constrainedScale = new THREE.Vector3();
        currentMatrix.decompose(currentPosition, currentRotation, currentScale);
        constrainedMatrix.decompose(constrainedPosition, constrainedRotation, constrainedScale);
        currentPosition.lerp(constrainedPosition, influence);
        currentRotation.slerp(constrainedRotation, influence).normalize();
        currentScale.lerp(constrainedScale, influence);
        return new THREE.Matrix4().compose(currentPosition, currentRotation, currentScale);
    }

    function applyChildOfConstraints(state, targetWorld, targetWorldRotation) {
        const constraints = getEditorBoneChildOfSettings(state.owner, state.settings.boneName);
        if (!constraints.length) return { targetWorld, targetWorldRotation };
        let worldMatrix = new THREE.Matrix4().compose(
            targetWorld.clone(),
            targetWorldRotation.clone().normalize(),
            new THREE.Vector3(1, 1, 1)
        );
        constraints.forEach((constraint) => {
            const affect = constraint.affect === 'auto' ? 'ikTarget' : constraint.affect;
            if (!constraint.enabled || constraint.influence <= 0
                || constraint.direction !== 'ownerFollowsTarget' || affect !== 'ikTarget') return;
            const targetOwner = resolveChildOfTarget(constraint);
            const targetObject = resolveChildOfTargetObject(constraint);
            if (!targetObject || (targetOwner === state.owner && !constraint.targetBoneName)) return;
            targetObject.updateWorldMatrix?.(true, false);
            let inverseMatrix = constraint.inverseMatrix
                ? new THREE.Matrix4().fromArray(constraint.inverseMatrix)
                : null;
            if (!inverseMatrix) {
                inverseMatrix = targetObject.matrixWorld.clone().invert().multiply(worldMatrix.clone());
                updateEditorBoneChildOfSettings(state.owner, constraint.id, {
                    inverseMatrix: inverseMatrix.toArray()
                });
                windowRef.markSceneDirty?.();
            }
            const constrainedMatrix = targetObject.matrixWorld.clone().multiply(inverseMatrix);
            const influence = Math.max(0, Math.min(1, Number(constraint.influence) || 0));
            worldMatrix = blendChildOfWorldMatrix(worldMatrix, constrainedMatrix, influence);
        });
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        worldMatrix.decompose(position, rotation, scale);
        return { targetWorld: position, targetWorldRotation: rotation.normalize() };
    }

    function resolveChildOfTargetEndpoint(settings) {
        const targetOwner = resolveChildOfTarget(settings);
        const object = resolveChildOfTargetObject(settings);
        if (!targetOwner || !object) return null;
        return {
            kind: 'object',
            object,
            wrapper: settings.targetBoneName ? null : targetOwner,
            owner: targetOwner
        };
    }

    function applyExternalChildOfConstraints(activeContexts) {
        externalUpdateSerial += 1;
        externalChildOfStates.forEach((state) => { state.active = false; });
        collectOwners(getEngine()).forEach((owner) => {
            normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf).forEach((constraint) => {
                if (!constraint.enabled || constraint.influence <= 0 || !constraint.targetObjectId) return;
                const ownerEndpoint = resolveChildOfOwnerElement(owner, constraint, activeContexts);
                const targetEndpoint = resolveChildOfTargetEndpoint(constraint);
                if (!ownerEndpoint || !targetEndpoint) return;
                const ownerObject = ownerEndpoint.object || null;
                const targetObject = targetEndpoint.object || null;
                if (ownerObject && ownerObject === targetObject) return;
                if (constraint.direction === 'targetFollowsOwner' && targetEndpoint.owner === owner) return;

                const controlled = constraint.direction === 'targetFollowsOwner'
                    ? targetEndpoint
                    : ownerEndpoint;
                const driver = constraint.direction === 'targetFollowsOwner'
                    ? ownerEndpoint
                    : targetEndpoint;
                if (controlled.kind !== 'object') return;
                const effectiveAffect = constraint.affect === 'auto'
                    ? (activeContexts.has(stateKey(owner, constraint.boneName)) ? 'ikTarget' : 'bone')
                    : constraint.affect;
                if (constraint.direction === 'ownerFollowsTarget' && effectiveAffect === 'ikTarget') return;

                const controlledState = prepareExternalControlledEndpoint(controlled);
                if (!controlledState) return;
                const controlledWorld = endpointWorldMatrix(controlled);
                const driverWorld = endpointWorldMatrix(driver);
                if (!controlledWorld || !driverWorld) return;
                let inverseMatrix = constraint.inverseMatrix
                    ? new THREE.Matrix4().fromArray(constraint.inverseMatrix)
                    : null;
                if (!inverseMatrix) {
                    inverseMatrix = driverWorld.clone().invert().multiply(controlledWorld.clone());
                    updateEditorBoneChildOfSettings(owner, constraint.id, {
                        inverseMatrix: inverseMatrix.toArray()
                    });
                    windowRef.markSceneDirty?.();
                }
                const constrainedWorld = driverWorld.clone().multiply(inverseMatrix);
                const influence = Math.max(0, Math.min(1, Number(constraint.influence) || 0));
                setEndpointWorldMatrix(
                    controlled,
                    blendChildOfWorldMatrix(controlledWorld, constrainedWorld, influence)
                );
            });
        });
        [...externalChildOfStates.entries()].forEach(([object, state]) => {
            if (state.active) return;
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
        const worldPosition = storedPositionToWorld(
            context.reference,
            resetStoredPosition
        ) || effector.getWorldPosition(new THREE.Vector3());
        const worldQuaternion = handleType === 'target'
            ? (storedRotationToWorld(
                context.reference,
                context.state.defaultTargetRotation
            ) || effector.getWorldQuaternion(new THREE.Quaternion()))
                .multiply(context.state.targetVisualCorrection || new THREE.Quaternion())
                .normalize()
            : new THREE.Quaternion();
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
        const ownerRoot = context?.state?.owner?.mesh;
        if (!handle || !ownerRoot) return null;
        handle.updateWorldMatrix?.(true, false);
        ownerRoot.updateWorldMatrix?.(true, false);
        const position = ownerRoot.worldToLocal(handle.getWorldPosition(new THREE.Vector3()));
        const quaternion = ownerRoot.getWorldQuaternion(new THREE.Quaternion())
            .invert()
            .multiply(handle.getWorldQuaternion(new THREE.Quaternion()))
            .normalize();
        return {
            position,
            rotation: handle.rotation.clone(),
            quaternion,
            scale: handle.scale.clone()
        };
    }

    function captureHelperEntryAnimationWorldMatrix(entry, handleType) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle) return null;
        const settings = context.state?.settings || {};
        const storedPosition = handleType === 'target' ? settings.targetPosition : settings.polePosition;
        const worldPosition = storedPositionToWorld(context.reference, storedPosition)
            || handle.getWorldPosition(new THREE.Vector3());
        const worldQuaternion = handleType === 'target'
            ? (storedRotationToWorld(context.reference, settings.targetRotation)
                || handle.getWorldQuaternion(new THREE.Quaternion()))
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
        const ownerRoot = context?.state?.owner?.mesh;
        if (!handle || !ownerRoot || !transform) return false;
        ownerRoot.updateWorldMatrix?.(true, false);
        const localPosition = transform.position
            ? new THREE.Vector3(transform.position.x, transform.position.y, transform.position.z)
            : ownerRoot.worldToLocal(handle.getWorldPosition(new THREE.Vector3()));
        const localQuaternion = transform.quaternion
            ? new THREE.Quaternion(
                transform.quaternion.x,
                transform.quaternion.y,
                transform.quaternion.z,
                transform.quaternion.w
            ).normalize()
            : handle.quaternion.clone();
        const worldPosition = ownerRoot.localToWorld(localPosition);
        const worldQuaternion = ownerRoot.getWorldQuaternion(new THREE.Quaternion())
            .multiply(localQuaternion)
            .normalize();
        const scale = transform.scale
            ? new THREE.Vector3(transform.scale.x, transform.scale.y, transform.scale.z)
            : handle.scale.clone();
        setObjectWorldTransform(handle, worldPosition, worldQuaternion, scale);
        return syncHelperEntry(entry, handleType);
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

    function syncHelperEntry(entry, handleType) {
        const context = entry?.context;
        const selection = handleType === 'target' ? entry?.targetSelection : entry?.poleSelection;
        const handle = selection?.mesh;
        if (!context?.state?.owner || !handle) return false;
        handle.updateWorldMatrix?.(true, false);
        const worldPosition = handle.getWorldPosition(new THREE.Vector3());
        const patch = handleType === 'target'
            ? {
                targetPosition: worldPositionToStored(context.reference, worldPosition),
                targetRotation: worldRotationToStored(
                    context.reference,
                    handle.getWorldQuaternion(new THREE.Quaternion())
                        .multiply(
                            (context.state.targetVisualCorrection || new THREE.Quaternion())
                                .clone()
                                .invert()
                        )
                        .normalize()
                )
            }
            : { polePosition: worldPositionToStored(context.reference, worldPosition) };
        const next = upsertEditorBoneIKSettings(
            context.state.owner,
            context.state.settings.boneName,
            patch
        );
        context.state.settings = next;
        windowRef.markSceneDirty?.();
        return true;
    }

    function readHelperEntryAnimationProperty(entry, handleType, property) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle) return null;
        handle.updateWorldMatrix?.(true, false);
        if (property === 'position') {
            const stored = worldPositionToStored(
                context.reference,
                handle.getWorldPosition(new THREE.Vector3())
            );
            return [stored.x, stored.y, stored.z];
        }
        if (property === 'quaternion') {
            const stored = worldRotationToStored(
                context.reference,
                handle.getWorldQuaternion(new THREE.Quaternion())
            );
            return [stored.x, stored.y, stored.z, stored.w];
        }
        return null;
    }

    function writeHelperEntryAnimationProperty(entry, handleType, property, values) {
        const context = entry?.context;
        const handle = handleType === 'target' ? entry?.targetHandle : entry?.poleHandle;
        if (!context?.reference || !handle || !Array.isArray(values)) return false;
        if (property === 'position' && values.length >= 3) {
            const worldPosition = storedPositionToWorld(context.reference, {
                x: Number(values[0]) || 0,
                y: Number(values[1]) || 0,
                z: Number(values[2]) || 0
            });
            return setObjectWorldTransform(handle, worldPosition, null);
        }
        if (property === 'quaternion' && values.length >= 4) {
            const worldQuaternion = storedRotationToWorld(context.reference, {
                x: Number(values[0]) || 0,
                y: Number(values[1]) || 0,
                z: Number(values[2]) || 0,
                w: Number.isFinite(Number(values[3])) ? Number(values[3]) : 1
            });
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
        const constrainedTarget = applyChildOfConstraints(state, targetWorld, targetWorldRotation);
        return {
            reference,
            targetWorld: constrainedTarget.targetWorld,
            targetWorldRotation: constrainedTarget.targetWorldRotation,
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
            const constraintSelected = key === selectedKey;
            const targetSelected = selectedHandle?.uuid === entry.targetSelection.uuid
                || (!selectedHandle && constraintSelected);
            const poleSelected = selectedHandle?.uuid === entry.poleSelection.uuid
                || (!selectedHandle && constraintSelected);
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
        if (!raycasterRef || !helpersRoot?.visible) return null;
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

    function update() {
        const engine = getEngine();
        if (suspended || !engine || engine.isEditorMode === false || engine.isPlaying === true) {
            states.forEach((state) => restoreState(state));
            states.clear();
            externalChildOfStates.forEach(restoreExternalChildOfState);
            externalChildOfStates.clear();
            lastActiveContexts = new Map();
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
        lastActiveContexts = activeContexts;
        applyExternalChildOfConstraints(activeContexts);
        updateHelpers(activeContexts);
        return activeContexts.size > 0;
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

    function setChildOfInverse(owner, constraintId, clear = false) {
        update();
        const constraint = findEditorBoneChildOfSettings(owner, constraintId);
        if (!constraint) return false;
        const ownerEndpoint = resolveChildOfOwnerElement(owner, constraint, lastActiveContexts);
        const targetEndpoint = resolveChildOfTargetEndpoint(constraint);
        if (!ownerEndpoint || !targetEndpoint) return false;
        const controlled = constraint.direction === 'targetFollowsOwner' ? targetEndpoint : ownerEndpoint;
        const driver = constraint.direction === 'targetFollowsOwner' ? ownerEndpoint : targetEndpoint;
        const controlledWorld = endpointWorldMatrix(controlled);
        const driverWorld = endpointWorldMatrix(driver);
        if (!controlledWorld || !driverWorld) return false;
        let inverseMatrix = new THREE.Matrix4();
        if (!clear) {
            inverseMatrix = driverWorld.clone().invert().multiply(controlledWorld.clone());
        }
        updateEditorBoneChildOfSettings(owner, constraint.id, { inverseMatrix: inverseMatrix.toArray() });
        windowRef.markSceneDirty?.();
        update();
        return true;
    }

    function frame() {
        update();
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
        notifySettingsChanged,
        setConstraintEnabled,
        setChildOfInverse,
        resetConstraint: notifySettingsChanged,
        suspend() {
            suspended = true;
            states.forEach((state) => restoreState(state));
            states.clear();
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
            states.forEach((state) => restoreState(state));
            states.clear();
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
