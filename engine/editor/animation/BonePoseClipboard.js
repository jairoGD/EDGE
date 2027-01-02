import { flipActionBoneName as getMirroredBoneName } from './ActionMirroredPaste.js?v=2';

export { getMirroredBoneName };

let poseClipboard = null;

function cloneComponents(value, includeW = false) {
    if (!value) return null;
    const result = {
        x: Number(value.x) || 0,
        y: Number(value.y) || 0,
        z: Number(value.z) || 0
    };
    if (includeW) result.w = Number.isFinite(Number(value.w)) ? Number(value.w) : 1;
    return result;
}

function clonePoseTransform(transform) {
    return {
        position: cloneComponents(transform.position),
        rotation: cloneComponents(transform.rotation),
        quaternion: cloneComponents(transform.quaternion, true),
        scale: cloneComponents(transform.scale)
    };
}

function isBoneSelection(object) {
    return object?.isVirtual === true && object.type === 'Bone' && object.mesh?.isBone === true;
}

function isIKHandleSelection(object) {
    return object?.isVirtual === true
        && object.isEditorIKHandle === true
        && object.mesh;
}

function isPoseSelection(object) {
    return isBoneSelection(object) || isIKHandleSelection(object);
}

export function mirrorBonePoseTransform(transform) {
    if (!transform) return null;
    const mirrored = clonePoseTransform(transform);
    if (mirrored.position) mirrored.position.x *= -1;
    // Reflection across the local X plane: R' = S R S.
    if (mirrored.quaternion) {
        mirrored.quaternion.y *= -1;
        mirrored.quaternion.z *= -1;
    } else if (mirrored.rotation) {
        mirrored.rotation.y *= -1;
        mirrored.rotation.z *= -1;
    }
    return mirrored;
}

function capturePoseEntries(selectedObjects) {
    return (Array.isArray(selectedObjects) ? selectedObjects : [])
        .filter(isPoseSelection)
        .map((object) => {
            const isHandle = isIKHandleSelection(object);
            const transform = isHandle ? object.captureEditorPoseTransform?.() : {
                position: object.mesh.position,
                rotation: object.mesh.rotation,
                quaternion: object.mesh.quaternion,
                scale: object.mesh.scale
            };
            if (!transform) return null;
            return {
                kind: isHandle ? 'ikHandle' : 'bone',
                name: String(isHandle
                    ? object.editorIKBoneName
                    : (object.mesh.name || object.name || '')),
                handleType: isHandle ? object.editorIKHandleType : '',
                ...clonePoseTransform(transform)
            };
        })
        .filter((entry) => entry?.name);
}

export function copySelectedBonePoses(selectedObjects) {
    const entries = capturePoseEntries(selectedObjects);
    if (entries.length === 0) return 0;
    poseClipboard = { entries };
    return entries.length;
}

export function getBonePoseClipboardSnapshot() {
    if (!poseClipboard) return null;
    return {
        entries: poseClipboard.entries.map((entry) => ({
            kind: entry.kind,
            name: entry.name,
            handleType: entry.handleType,
            ...clonePoseTransform(entry)
        }))
    };
}

export function clearBonePoseClipboard() {
    poseClipboard = null;
}

function collectTargetOwners(selectedObjects) {
    const owners = new Map();
    (Array.isArray(selectedObjects) ? selectedObjects : []).forEach((object) => {
        if (isPoseSelection(object) && object.parent?.mesh) {
            owners.set(object.parent.uuid, object.parent);
        }
    });
    return Array.from(owners.values());
}

function applyPoseTransform(target, transform) {
    if (transform.position && target.position?.set) {
        target.position.set(transform.position.x, transform.position.y, transform.position.z);
    }
    if (transform.quaternion && target.quaternion?.set) {
        target.quaternion.set(
            transform.quaternion.x,
            transform.quaternion.y,
            transform.quaternion.z,
            transform.quaternion.w
        );
    } else if (transform.rotation && target.rotation?.set) {
        target.rotation.set(transform.rotation.x, transform.rotation.y, transform.rotation.z);
    }
    if (transform.scale && target.scale?.set) {
        target.scale.set(transform.scale.x, transform.scale.y, transform.scale.z);
    }
    target.updateMatrixWorld?.(true);
}

function resolvePoseTarget(targets, name, mirrored) {
    if (!mirrored || targets.has(name)) return targets.get(name);
    const lowerName = name.toLowerCase();
    let match;
    for (const [candidate, target] of targets) {
        if (candidate.toLowerCase() !== lowerName) continue;
        if (match) return null;
        match = target;
    }
    return match;
}

function applyBonePoses(ownerPoses, options, mirrored, label) {
    const captureTransform = options.captureTransform;
    const SetTransformCommand = options.SetTransformCommand;
    const history = options.history;
    if (ownerPoses.length === 0 || typeof captureTransform !== 'function' || !SetTransformCommand || !history) return 0;

    const commands = [];
    const pastedObjects = [];
    ownerPoses.forEach(({ owner, entries }) => {
        const bonesByName = new Map();
        owner.mesh?.traverse?.((node) => {
            if (node?.isBone === true && node.name) bonesByName.set(node.name, node);
        });
        const handles = typeof options.getEditorIKSelectionObjectsForOwner === 'function'
            ? options.getEditorIKSelectionObjectsForOwner(owner)
            : [];
        const handlesByName = new Map();
        for (const handle of Array.isArray(handles) ? handles : []) {
            if (!handle?.editorIKBoneName) continue;
            handlesByName.set(`${handle.editorIKHandleType}:${handle.editorIKBoneName}`, handle);
        }
        entries.forEach((entry) => {
            const targetName = mirrored ? getMirroredBoneName(entry.name) : entry.name;
            let object = null;
            if (entry.kind === 'ikHandle') {
                object = resolvePoseTarget(handlesByName, `${entry.handleType}:${targetName}`, mirrored);
            } else {
                const bone = resolvePoseTarget(bonesByName, targetName, mirrored);
                if (!bone) return;
                object = {
                    uuid: `${owner.uuid}_node_${bone.name}`,
                    name: bone.name,
                    type: 'Bone',
                    isVirtual: true,
                    parent: owner,
                    mesh: bone
                };
            }
            if (!object?.mesh) return;
            const isHandle = entry.kind === 'ikHandle';
            const before = isHandle ? object.captureEditorPoseTransform?.() : captureTransform(object);
            if (!before) return;
            const transform = mirrored ? mirrorBonePoseTransform(entry) : entry;
            if (isHandle) {
                if (!object.applyEditorPoseTransform?.(transform)) return;
            } else {
                applyPoseTransform(object.mesh, transform);
            }
            const after = isHandle ? object.captureEditorPoseTransform?.() : captureTransform(object);
            if (!after) return;
            commands.push(isHandle
                ? new SetTransformCommand(options.engine, object.uuid, clonePoseTransform(before), clonePoseTransform(after), { editorPose: true })
                : new SetTransformCommand(options.engine, object.uuid, before, after));
            pastedObjects.push(object);
        });
        owner.mesh?.updateMatrixWorld?.(true);
    });

    if (commands.length === 0) return 0;
    if (options.onTransformCommit?.(pastedObjects) === true) return commands.length;
    if (commands.length === 1 || !options.CompositeCommand) {
        commands.forEach((command) => history.execute(command));
    } else {
        history.execute(new options.CompositeCommand(label, commands));
    }
    return commands.length;
}

export function pasteBonePoses(options = {}) {
    if (!poseClipboard?.entries.length) return 0;
    const mirrored = options.mirrored === true;
    const ownerPoses = collectTargetOwners(options.selectedObjects).map(owner => ({ owner, entries: poseClipboard.entries }));
    return applyBonePoses(ownerPoses, options, mirrored, mirrored ? 'Paste Mirrored Bone Pose' : 'Paste Bone Pose');
}

export function mirrorSelectedBonePoses(options = {}) {
    const selectedObjects = options.selectedObjects || [];
    const ownerPoses = collectTargetOwners(selectedObjects).map(owner => ({
        owner,
        entries: capturePoseEntries(selectedObjects.filter(object => object?.parent?.uuid === owner.uuid))
    }));
    return applyBonePoses(ownerPoses, options, true, 'Mirror Bone Pose');
}
