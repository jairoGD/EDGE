// FBX 7.4 armature, baked animation takes, and optional geometry.
import { encodeFbx7400 } from './FbxBinaryWriter.js?v=5';
import { appendActionFbxGeometry, captureActionFbxMeshGeometry } from './ActionFbxGeometry.js?v=4';
const FBX_TICKS_PER_SECOND = 46186158000;
const DEG = 180 / Math.PI;

function quote(value) {
    return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ')}"`;
}

function number(value) {
    const result = Number(value);
    if (!Number.isFinite(result)) throw new Error('FBX export encountered a non-finite transform.');
    return Object.is(result, -0) ? 0 : result;
}

// FBX RotationOrder 0 is extrinsic XYZ (Rz * Ry * Rx). Three.js represents
// that matrix with its intrinsic ZYX order; Blender's FBX importer reads it
// as mathutils.Euler(..., 'XYZ').
function fbxEulerDegrees(quaternion) {
    const x = number(quaternion.x), y = number(quaternion.y);
    const z = number(quaternion.z), w = number(quaternion.w);
    const length = Math.hypot(x, y, z, w) || 1;
    const a = x / length, b = y / length, c = z / length, d = w / length;
    const m11 = 1 - 2 * (b * b + c * c);
    const m12 = 2 * (a * b - c * d);
    const m21 = 2 * (a * b + c * d);
    const m31 = 2 * (a * c - b * d);
    const m33 = 1 - 2 * (a * a + b * b);
    const m32 = 2 * (b * c + a * d);
    const m22 = 1 - 2 * (a * a + c * c);
    const yAngle = Math.asin(Math.max(-1, Math.min(1, -m31)));
    return [
        (Math.abs(m31) < 0.9999999 ? Math.atan2(m32, m33) : 0) * DEG,
        yAngle * DEG,
        (Math.abs(m31) < 0.9999999 ? Math.atan2(m21, m11) : Math.atan2(-m12, m22)) * DEG
    ].map(number);
}

function unwrapRotation(current, previous) {
    if (!previous) return current;
    if (Math.abs(Math.abs(current[1]) - 90) < 1e-5) {
        // At the pole X and Z collapse into one degree of freedom. Keep the
        // preceding X and transfer its difference to Z to preserve the pose.
        const sign = Math.sign(current[1]);
        const z = current[2] + sign * previous[0];
        return [previous[0], current[1], z + 360 * Math.round((previous[2] - z) / 360)];
    }
    // XYZ Euler angles have two equivalent branches. Pick the one nearest the
    // preceding key to avoid a full turn when crossing the middle-axis pole.
    const candidates = [current, [current[0] + 180, 180 - current[1], current[2] + 180]];
    const nearest = (angles) => angles.map((value, axis) => value + 360 * Math.round((previous[axis] - value) / 360));
    return candidates.map(nearest).sort((a, b) =>
        a.reduce((sum, value, axis) => sum + (value - previous[axis]) ** 2, 0)
        - b.reduce((sum, value, axis) => sum + (value - previous[axis]) ** 2, 0))[0];
}

function localTransform(object) {
    return {
        position: [number(object?.position?.x ?? 0), number(object?.position?.y ?? 0), number(object?.position?.z ?? 0)],
        rotation: fbxEulerDegrees(object?.quaternion || { x: 0, y: 0, z: 0, w: 1 }),
        scale: [number(object?.scale?.x ?? 1), number(object?.scale?.y ?? 1), number(object?.scale?.z ?? 1)],
        matrix: object?.matrixWorld?.elements ? Array.from(object.matrixWorld.elements, number) : null
    };
}

function rootWorldTransform(object) {
    const matrix = object?.matrixWorld;
    if (!matrix?.decompose || !object?.position?.clone || !object?.quaternion?.clone || !object?.scale?.clone) {
        return localTransform(object);
    }
    const position = object.position.clone();
    const quaternion = object.quaternion.clone();
    const scale = object.scale.clone();
    matrix.decompose(position, quaternion, scale);
    return localTransform({ position, quaternion, scale, matrixWorld: matrix });
}

function boneExportTransform(bone, armatureObject) {
    const parent = bone.parent;
    if (parent?.userData?.EDGERootOrientation !== true || parent === armatureObject) return localTransform(bone);
    // The fixed rest parent is internal to EDGE. Fold it back into the root
    // when exporting a skeleton whose armature is above that parent.
    parent.updateMatrix();
    bone.updateMatrix();
    const matrix = parent.matrix.clone().multiply(bone.matrix);
    const position = bone.position.clone();
    const quaternion = bone.quaternion.clone();
    const scale = bone.scale.clone();
    matrix.decompose(position, quaternion, scale);
    return localTransform({ position, quaternion, scale, matrixWorld: bone.matrixWorld });
}

export function captureActionFbxRestPose(root, bones, armatureObject, { includeGeometry = false } = {}) {
    const boneSet = new Set(bones);
    const skeletons = new Set();
    root?.traverse?.((node) => {
        const skeleton = node?.isSkinnedMesh ? node.skeleton : null;
        if (typeof skeleton?.pose === 'function' && skeleton.bones?.some((bone) => boneSet.has(bone))) {
            skeletons.add(skeleton);
        }
    });
    const covered = new Set([...skeletons].flatMap((skeleton) => skeleton.bones || []));
    if (bones.some((bone) => !covered.has(bone))) {
        throw new Error('FBX export needs a skinned skeleton with a bind pose for every bone.');
    }
    const originals = [...covered].map((bone) => ({
        bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone()
    }));
    try {
        skeletons.forEach((skeleton) => skeleton.pose());
        root.updateMatrixWorld?.(true);
        const meshes = new Map();
        if (includeGeometry) {
            const armatureInverse = armatureObject?.matrixWorld?.clone?.().invert?.();
            if (!armatureInverse) throw new Error('FBX geometry export needs the armature world transform.');
            root?.traverse?.((node) => {
                if (node?.isMesh && node.geometry?.getAttribute?.('position')) {
                    meshes.set(node, captureActionFbxMeshGeometry(node, armatureInverse));
                }
            });
        }
        return {
            armature: rootWorldTransform(armatureObject),
            bones: new Map(bones.map((bone) => [bone, boneExportTransform(bone, armatureObject)])),
            meshes
        };
    } finally {
        originals.forEach(({ bone, position, quaternion, scale }) => {
            bone.position.copy(position);
            bone.quaternion.copy(quaternion);
            bone.scale.copy(scale);
        });
        root.updateMatrixWorld?.(true);
    }
}

function array(values) {
    return `*${values.length} {\n      a: ${values.join(',')}\n    }`;
}

export function calculateActionFbxContentEnd(source) {
    const layers = Array.isArray(source?.layers) ? source.layers : [];
    const hasSolo = layers.some((layer) => layer?.solo === true && layer?.muted !== true);
    let end = 0;
    layers.forEach((layer) => {
        if (layer?.muted === true || (hasSolo && layer?.solo !== true)) return;
        const trackRanges = (layer?.clip?.tracks || []).map((track) => {
            let first = Infinity, last = -Infinity;
            (track?.times || []).forEach((time) => {
                const value = Number(time);
                if (Number.isFinite(value)) { first = Math.min(first, value); last = Math.max(last, value); }
            });
            return { first, last };
        }).filter(({ last }) => Number.isFinite(last));
        (layer.blocks || []).forEach((block) => {
            if (block?.enabled === false || block?.type !== 'keyframes') return;
            const start = Math.max(0, number(block.start || 0));
            const sourceStart = Math.max(0, number(block.sourceStart || 0));
            const scale = Math.max(0.0001, number(block.timeScale ?? 1));
            const blockEnd = block.end === null || block.end === undefined
                ? Infinity : Math.max(start, number(block.end));
            const sourceEnd = sourceStart + (blockEnd - start) * scale;
            trackRanges.forEach(({ first, last }) => {
                const finalSourceTime = first > sourceEnd || last <= sourceStart
                    ? sourceStart : Math.min(last, sourceEnd);
                end = Math.max(end, start + (finalSourceTime - sourceStart) / scale);
            });
        });
    });
    (source?.constraints || []).forEach((constraint) => {
        if (constraint?.type !== 'property-strip') return;
        (constraint.strips || []).forEach((strip) => {
            if (strip?.enabled !== false) end = Math.max(end, Math.max(0, number(strip?.end || 0)));
        });
    });
    return end;
}

function reduceCurveKeys(ticks, values) {
    if (values.length <= 1) return [0];
    const magnitude = values.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 1);
    // One float32 unit at typical FBX curve magnitudes. Never discard a
    // sampled shape change larger than the precision of the stored curve.
    const tolerance = Math.max(1e-7, magnitude * 1e-7);
    if (values.every((value) => Math.abs(value - values[0]) <= tolerance)) return [0];
    const kept = new Set([0, values.length - 1]);
    const visit = (first, last) => {
        if (last - first <= 1) return;
        let worst = -1, worstError = tolerance;
        const span = ticks[last] - ticks[first];
        for (let index = first + 1; index < last; index += 1) {
            const alpha = span ? (ticks[index] - ticks[first]) / span : 0;
            const predicted = values[first] + (values[last] - values[first]) * alpha;
            const error = Math.abs(values[index] - predicted);
            if (error > worstError) { worst = index; worstError = error; }
        }
        if (worst < 0) return;
        kept.add(worst);
        visit(first, worst);
        visit(worst, last);
    };
    visit(0, values.length - 1);
    return [...kept].sort((a, b) => a - b);
}

export function resolveFbxPath(selection, fallback = 'Action') {
    if (!selection || typeof selection !== 'object') return '';
    const selected = String(selection.path || '').replace(/\\/g, '/').replace(/\/+$/g, '');
    const directory = /\.fbx$/i.test(selected) ? selected.slice(0, selected.lastIndexOf('/')) : selected;
    if (!directory) return '';
    const rawName = String(selection.fileName || (/\.fbx$/i.test(selected) ? selected.split('/').pop() : fallback));
    const stem = rawName.replace(/\.fbx$/i, '').replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').replace(/[. ]+$/g, '') || 'Action';
    return `${directory}/${stem}.fbx`;
}

export function buildActionFbxAscii({ name = 'Action', armatureName = 'Armature', armatureObject = null, bones, restPose = null, duration = 0, fps = 60, sampleAtTime, clips = null, geometryRoot = null }) {
    if (!Array.isArray(bones) || !bones.length) throw new Error('FBX export requires an armature.');
    const takes = Array.isArray(clips) && clips.length ? clips : [{ name, duration, fps, sampleAtTime }];
    if (takes.some((take) => typeof take?.sampleAtTime !== 'function')) throw new Error('FBX export requires a pose sampler.');
    const takeNames = takes.map((take) => String(take.name || '').trim());
    if (takeNames.some((takeName) => !takeName) || new Set(takeNames.map((takeName) => takeName.toLowerCase())).size !== takeNames.length) {
        throw new Error('FBX export requires unique, nonempty clip names.');
    }
    const named = bones.filter((bone) => bone?.isBone && String(bone.name || '').trim());
    if (named.length !== bones.length || new Set(named.map((bone) => bone.name)).size !== bones.length) {
        throw new Error('FBX export requires unique, named bones.');
    }
    const skeletonName = String(armatureName || '').trim() || 'Armature';
    if (named.some((bone) => bone.name === skeletonName)) {
        throw new Error('The armature object and a bone cannot share the same FBX name.');
    }
    let armaturePose = restPose?.armature || null;
    const sampledTakes = takes.map((take) => {
        const rate = Math.max(1, Math.min(240, Math.round(number(take.fps ?? fps))));
        const length = Math.max(0, number(take.duration ?? duration));
        const times = Array.from({ length: Math.floor(length * rate + 1e-8) + 1 }, (_, index) => index / rate);
        if (length - times[times.length - 1] > 1e-8) times.push(length);
        else times[times.length - 1] = length;
        const ticks = times.map((time) => Math.round(time * FBX_TICKS_PER_SECOND));
        const data = named.map((bone) => ({ bone, channels: [[], [], []] }));
        times.forEach((time, index) => {
            take.sampleAtTime(time);
            if (index === 0 && !armaturePose) armaturePose = {
                position: [number(armatureObject?.position?.x || 0), number(armatureObject?.position?.y || 0), number(armatureObject?.position?.z || 0)],
                rotation: fbxEulerDegrees(armatureObject?.quaternion || { x: 0, y: 0, z: 0, w: 1 }),
                scale: [number(armatureObject?.scale?.x ?? 1), number(armatureObject?.scale?.y ?? 1), number(armatureObject?.scale?.z ?? 1)]
            };
            data.forEach(({ bone, channels }) => {
                const transform = boneExportTransform(bone, armatureObject);
                channels[0].push(transform.position);
                channels[1].push(unwrapRotation(transform.rotation, channels[1].at(-1)));
                channels[2].push(transform.scale);
            });
        });
        return { name: String(take.name).trim(), rate, ticks, data };
    });

    let nextId = 1000000;
    const id = () => nextId++;
    const armatureId = id();
    const modelIds = new Map(named.map((bone) => [bone, id()]));
    const objects = [], connections = [];
    const armaturePosition = armaturePose.position;
    const armatureRotation = armaturePose.rotation;
    const armatureScale = armaturePose.scale;
    objects.push(`  Model: ${armatureId}, ${quote(`Model::${skeletonName}`)}, "Null" {\n    Version: 232\n    Properties70: {\n      P: "Lcl Translation", "Lcl Translation", "", "A",${armaturePosition.join(',')}\n      P: "Lcl Rotation", "Lcl Rotation", "", "A",${armatureRotation.join(',')}\n      P: "Lcl Scaling", "Lcl Scaling", "", "A",${armatureScale.join(',')}\n    }\n    Shading: T\n    Culling: "CullingOff"\n  }`);
    connections.push(`  C: "OO",${armatureId},0`);
    const armatureAttributeId = id();
    objects.push(`  NodeAttribute: ${armatureAttributeId}, ${quote(`NodeAttribute::${skeletonName}`)}, "Null" {\n    TypeFlags: "Null"\n  }`);
    connections.push(`  C: "OO",${armatureAttributeId},${armatureId}`);
    sampledTakes[0].data.forEach(({ bone, channels }) => {
        const modelId = modelIds.get(bone);
        const parentId = modelIds.get(bone.parent) || armatureId;
        const type = 'LimbNode';
        const rest = restPose?.bones?.get(bone);
        const [translation, rotation, scale] = rest
            ? [rest.position, rest.rotation, rest.scale]
            : channels.map((channel) => channel[0]);
        objects.push(`  Model: ${modelId}, ${quote(`Model::${bone.name}`)}, ${quote(type)} {\n    Version: 232\n    Properties70: {\n      P: "Lcl Translation", "Lcl Translation", "", "A",${translation.join(',')}\n      P: "Lcl Rotation", "Lcl Rotation", "", "A",${rotation.join(',')}\n      P: "Lcl Scaling", "Lcl Scaling", "", "A",${scale.join(',')}\n    }\n    Shading: T\n    Culling: "CullingOff"\n  }`);
        connections.push(`  C: "OO",${modelId},${parentId}`);
        const attributeId = id();
        objects.push(`  NodeAttribute: ${attributeId}, ${quote(`NodeAttribute::${bone.name}`)}, "Skeleton" {\n    TypeFlags: "Skeleton"\n    Properties70: {\n      P: "Size", "double", "Number", "",1\n    }\n  }`);
        connections.push(`  C: "OO",${attributeId},${modelId}`);
    });
    sampledTakes.forEach((take) => {
        const { ticks, data } = take;
        const stackId = id(), layerId = id();
        data.forEach(({ bone, channels }) => {
            const modelId = modelIds.get(bone);
            const rest = restPose?.bones?.get(bone);
            const [translation, rotation, scale] = rest
                ? [rest.position, rest.rotation, rest.scale]
                : channels.map((channel) => channel[0]);
            ['T', 'R', 'S'].forEach((kind, channelIndex) => {
                const nodeId = id();
                const property = ['Lcl Translation', 'Lcl Rotation', 'Lcl Scaling'][channelIndex];
                const defaultValues = [translation, rotation, scale][channelIndex];
                objects.push(`  AnimationCurveNode: ${nodeId}, ${quote(`AnimCurveNode::${kind}`)}, "" {\n    Properties70: {\n      P: "d|X", "Number", "", "A",${defaultValues[0]}\n      P: "d|Y", "Number", "", "A",${defaultValues[1]}\n      P: "d|Z", "Number", "", "A",${defaultValues[2]}\n    }\n  }`);
                connections.push(`  C: "OO",${nodeId},${layerId}`);
                connections.push(`  C: "OP",${nodeId},${modelId},${quote(property)}`);
                for (let axis = 0; axis < 3; axis += 1) {
                    const curveId = id();
                    const values = channels[channelIndex].map((sample) => sample[axis]);
                    const keyIndices = reduceCurveKeys(ticks, values);
                    const keyTimes = keyIndices.map((index) => ticks[index]);
                    const keyValues = keyIndices.map((index) => values[index]);
                    objects.push(`  AnimationCurve: ${curveId}, ${quote('AnimCurve::')}, "" {\n    Default: ${defaultValues[axis]}\n    KeyVer: 4008\n    KeyTime: ${array(keyTimes)}\n    KeyValueFloat: ${array(keyValues)}\n    KeyAttrFlags: ${array(keyValues.map(() => 4))}\n    KeyAttrDataFloat: ${array(keyValues.flatMap(() => [0, 0, 0, 0]))}\n    KeyAttrRefCount: ${array(keyValues.map(() => 1))}\n  }`);
                    connections.push(`  C: "OP",${curveId},${nodeId},${quote(`d|${'XYZ'[axis]}`)}`);
                }
            });
        });
        objects.push(`  AnimationStack: ${stackId}, ${quote(`AnimStack::${take.name}`)}, "" {\n    Properties70: {\n      P: "LocalStart", "KTime", "Time", "",0\n      P: "LocalStop", "KTime", "Time", "",${ticks.at(-1)}\n      P: "ReferenceStart", "KTime", "Time", "",0\n      P: "ReferenceStop", "KTime", "Time", "",${ticks.at(-1)}\n    }\n  }`);
        objects.push(`  AnimationLayer: ${layerId}, ${quote(`AnimLayer::${take.name}`)}, "" {\n    Properties70: {\n      P: "Weight", "Number", "", "A",100\n    }\n  }`);
        connections.push(`  C: "OO",${layerId},${stackId}`);
    });
    const meshPoseNodes = geometryRoot ? appendActionFbxGeometry({
        root: geometryRoot, armatureObject, armatureId, modelIds, restPose,
        id, objects, connections, quote, array, number
    }) : [];
    if (restPose?.armature?.matrix?.length === 16
        && named.every((bone) => restPose.bones.get(bone)?.matrix?.length === 16)) {
        const poseId = id();
        const poseNodes = [[armatureId, restPose.armature.matrix],
            ...named.map((bone) => [modelIds.get(bone), restPose.bones.get(bone).matrix]),
            ...meshPoseNodes];
        objects.push(`  Pose: ${poseId}, ${quote(`Pose::${skeletonName}`)}, "BindPose" {\n    Type: "BindPose"\n    Version: 100\n    NbPoseNodes: ${poseNodes.length}\n${poseNodes.map(([nodeId, matrix]) => `    PoseNode: {\n      Node: ${nodeId}\n      Matrix: ${array(matrix.map(number))}\n    }`).join('\n')}\n  }`);
    }
    const counts = new Map();
    objects.forEach((object) => {
        const kind = object.match(/^  (\w+):/)?.[1];
        counts.set(kind, (counts.get(kind) || 0) + 1);
    });
    const definitions = [...counts].map(([kind, count]) => `  ObjectType: ${quote(kind)} {\n    Count: ${count}\n  }`).join('\n');
    const takeRecords = sampledTakes.map((take) => `  Take: ${quote(take.name)} {\n    FileName: ${quote(`${take.name}.tak`)}\n    LocalTime: 0,${take.ticks.at(-1)}\n    ReferenceTime: 0,${take.ticks.at(-1)}\n  }`).join('\n');
    const timeSpanStop = Math.max(...sampledTakes.map((take) => take.ticks.at(-1)));
    return `; FBX 7.4.0 project file\n; Generated by EDGE\nFBXHeaderExtension: {\n  FBXHeaderVersion: 1003\n  FBXVersion: 7400\n  EncryptionType: 0\n  CreationTimeStamp: {\n    Version: 1000\n    Year: 1970\n    Month: 1\n    Day: 1\n    Hour: 10\n    Minute: 0\n    Second: 0\n    Millisecond: 0\n  }\n  Creator: "EDGE"\n  SceneInfo: "GlobalInfo::SceneInfo", "UserData" {\n    Type: "UserData"\n    Version: 100\n    MetaData: {\n      Version: 100\n      Title: ""\n      Subject: ""\n      Author: ""\n      Keywords: ""\n      Revision: ""\n      Comment: ""\n    }\n  }\n}\nFileId: "28b32aebb624ccc2bfc8b02aa92bfcf1"\nCreationTime: "1970-01-01 10:00:00:000"\nCreator: "EDGE"\nGlobalSettings: {\n  Version: 1000\n  Properties70: {\n    P: "UpAxis", "int", "Integer", "",1\n    P: "UpAxisSign", "int", "Integer", "",1\n    P: "FrontAxis", "int", "Integer", "",2\n    P: "FrontAxisSign", "int", "Integer", "",1\n    P: "CoordAxis", "int", "Integer", "",0\n    P: "CoordAxisSign", "int", "Integer", "",1\n    P: "OriginalUpAxis", "int", "Integer", "",-1\n    P: "OriginalUpAxisSign", "int", "Integer", "",1\n    P: "UnitScaleFactor", "double", "Number", "",100\n    P: "OriginalUnitScaleFactor", "double", "Number", "",100\n    P: "TimeMode", "enum", "", "",14\n    P: "TimeSpanStart", "KTime", "Time", "",0\n    P: "TimeSpanStop", "KTime", "Time", "",${timeSpanStop}\n    P: "CustomFrameRate", "double", "Number", "",${sampledTakes[0].rate}\n  }\n}\nDocuments: {\n  Count: 1\n  Document: 1, "EDGE Scene", "Scene" {\n    RootNode: 0\n  }\n}\nReferences: {\n}\nDefinitions: {\n  Version: 100\n  Count: ${objects.length}\n${definitions}\n}\nObjects: {\n${objects.join('\n')}\n}\nConnections: {\n${connections.join('\n')}\n}\nTakes: {\n  Current: ${quote(sampledTakes[0].name)}\n${takeRecords}\n}\n`.replace(/^( +)/gm, (spaces) => '\t'.repeat(spaces.length / 2));
}

export function exportActionFbx(options) {
    return encodeFbx7400(buildActionFbxAscii(options));
}
