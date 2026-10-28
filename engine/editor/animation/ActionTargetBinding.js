import { getKeyframeInterpolation, getTrackStride } from './ActionClipModel.js?v=20';
import {
    sampleActionCurveSegment,
    sampleActionComponent,
    stabilizeActionQuaternionTrack
} from '../../shared/ActionCurveHandles.js?v=6';
import { upsertEditorBoneIKSettings } from '../../shared/EditorBoneIK.js?v=10';

const OBJECT_PROPERTIES = Object.freeze([
    { property: 'position', label: 'Position', type: 'vector' },
    { property: 'quaternion', label: 'Rotation', type: 'quaternion' },
    { property: 'scale', label: 'Scale', type: 'vector' },
    { property: 'visible', label: 'Visible', type: 'bool' }
]);

const WIDGET_PROPERTIES = Object.freeze([
    { property: 'x', label: 'Position X', type: 'number' },
    { property: 'y', label: 'Position Y', type: 'number' },
    { property: 'width', label: 'Width', type: 'number' },
    { property: 'height', label: 'Height', type: 'number' },
    { property: 'rotation', label: 'Rotation', type: 'number' },
    { property: 'scaleX', label: 'Scale X', type: 'number' },
    { property: 'scaleY', label: 'Scale Y', type: 'number' },
    { property: 'opacity', label: 'Opacity', type: 'number' },
    { property: 'visible', label: 'Visible', type: 'bool' },
    { property: 'enabled', label: 'Enabled', type: 'bool' }
]);

export const ACTION_KEYING_SETS = Object.freeze([
    { value: 'available', label: 'Available' },
    { value: 'location', label: 'Location' },
    { value: 'rotation', label: 'Rotation' },
    { value: 'scale', label: 'Scale' },
    { value: 'location_rotation', label: 'Loc & Rot' },
    { value: 'location_scale', label: 'Loc & Sca' },
    { value: 'rotation_scale', label: 'Rot & Sca' },
    { value: 'location_rotation_scale', label: 'Loc, Rot, Sca' }
]);

const KEYING_SET_PROPERTIES = Object.freeze({
    location: new Set(['position', 'x', 'y']),
    rotation: new Set(['quaternion', 'rotation']),
    scale: new Set(['scale', 'scalex', 'scaley'])
});

function normalizeName(value) {
    return String(value || '').trim();
}

function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function resolveReference(reference) {
    return typeof reference === 'function' ? reference() : reference;
}

function trackProperty(trackName) {
    const name = normalizeName(trackName);
    const separator = name.lastIndexOf('.');
    return separator >= 0 ? name.slice(separator + 1) : name;
}

function trackTarget(trackName) {
    const name = normalizeName(trackName);
    const separator = name.lastIndexOf('.');
    return separator > 0 ? name.slice(0, separator).replace(/^\./, '') : '';
}

function getDescriptorIKHandles(descriptor) {
    const handles = typeof descriptor?.getEditorIKHandles === 'function'
        ? descriptor.getEditorIKHandles()
        : descriptor?.editorIKHandles;
    return (Array.isArray(handles) ? handles : []).filter((handle) => (
        handle?.isEditorIKHandle === true
        && handle.mesh
        && normalizeName(handle.editorIKBoneName)
        && ['target', 'pole'].includes(normalizeName(handle.editorIKHandleType).toLowerCase())
    ));
}

export function areActionTargetIKChannelsCurrent(descriptor, channels) {
    if (descriptor?.kind !== 'object') return true;
    const handles = new Set(getDescriptorIKHandles(descriptor).map((handle) => String(handle.uuid || '')));
    const channelsHandles = new Set((channels || []).filter((channel) => channel.ikHandle)
        .map((channel) => String(channel.ikHandle.uuid || '')));
    return handles.size === channelsHandles.size
        && [...handles].every((id) => channelsHandles.has(id));
}

function getIKHandleTargetLabel(handle) {
    const boneName = normalizeName(handle?.editorIKBoneName) || 'Bone';
    const type = normalizeName(handle?.editorIKHandleType).toLowerCase();
    return `${boneName} IK ${type === 'pole' ? 'Pole' : 'Target'}`;
}

function getIKHandleTrackName(handle, property) {
    const boneName = normalizeName(handle?.editorIKBoneName);
    const type = normalizeName(handle?.editorIKHandleType).toLowerCase();
    return `.ik[${boneName}][${type}].${property}`;
}

export function parseIKHandleTrackName(trackName) {
    const match = /^\.ik\[([^\]]+)\]\[(target|pole)\]\.(position|quaternion)$/.exec(String(trackName || ''));
    return match ? { boneName: match[1], handleType: match[2], property: match[3] } : null;
}

export function filterActionTargetKeyingChannels(channels, keyingSet = 'location_rotation_scale', targetLabels = []) {
    const source = Array.isArray(channels) ? channels : [];
    if (keyingSet === 'available') return source.slice();
    const groups = String(keyingSet || '').split('_').filter((group) => KEYING_SET_PROPERTIES[group]);
    const properties = new Set(groups.flatMap((group) => Array.from(KEYING_SET_PROPERTIES[group])));
    const targets = new Set((targetLabels || []).map((label) => normalizeName(label)).filter(Boolean));
    return source.filter((channel) => {
        const targetLabel = normalizeName(channel?.targetLabel);
        if (targets.size && !targets.has(targetLabel)) return false;
        const property = normalizeName(channel?.property || trackProperty(channel?.name)).toLowerCase();
        return properties.has(property);
    });
}

export function filterActionTargetKeyingChannelsForSelection(
    channels,
    keyingSet = 'location_rotation_scale',
    targetLabels = [],
    selectedIds = []
) {
    const source = Array.isArray(channels) ? channels : [];
    const filtered = filterActionTargetKeyingChannels(source, keyingSet, targetLabels);
    const selected = new Set((Array.isArray(selectedIds) ? selectedIds : []).map(String));
    const selectedIKChannels = filterActionTargetKeyingChannels(
        source.filter((channel) => channel?.editorSelectionId && selected.has(String(channel.editorSelectionId))),
        keyingSet
    );
    const byName = new Map();
    [...filtered, ...selectedIKChannels].forEach((channel) => {
        if (channel?.name && !byName.has(channel.name)) byName.set(channel.name, channel);
    });
    return [...byName.values()];
}

export function getActionKeyingTargetLabelsForSelection(descriptor, selectedIds = []) {
    if (descriptor?.kind !== 'object') return [];
    const objectLabel = normalizeName(descriptor.label) || 'Object';
    const ownerIds = new Set([
        descriptor.object?.uuid,
        descriptor.object?.id,
        descriptor.object?.mesh?.uuid
    ].filter((value) => value !== undefined && value !== null).map(String));
    const selectedBoneNames = [];
    const selectedIKHandleLabels = [];
    const ikHandlesById = new Map(getDescriptorIKHandles(descriptor).map((handle) => [
        String(handle.uuid || ''),
        getIKHandleTargetLabel(handle)
    ]));
    let rootSelected = false;
    (Array.isArray(selectedIds) ? selectedIds : []).map(String).forEach((selectedId) => {
        const ikHandleLabel = ikHandlesById.get(selectedId);
        if (ikHandleLabel) {
            selectedIKHandleLabels.push(ikHandleLabel);
            return;
        }
        const markerIndex = selectedId.indexOf('_node_');
        if (markerIndex >= 0) {
            const ownerId = selectedId.slice(0, markerIndex);
            const nodeName = selectedId.slice(markerIndex + '_node_'.length);
            if (ownerIds.has(ownerId) && nodeName) selectedBoneNames.push(nodeName);
            return;
        }
        if (ownerIds.has(selectedId)) rootSelected = true;
    });
    if (selectedBoneNames.length || selectedIKHandleLabels.length) {
        return Array.from(new Set([...selectedBoneNames, ...selectedIKHandleLabels]));
    }
    return rootSelected ? [objectLabel] : [];
}

function valueArray(source, property, type) {
    const value = source?.[property];
    if (type === 'vector') return [finiteNumber(value?.x), finiteNumber(value?.y), finiteNumber(value?.z)];
    if (type === 'quaternion') return [finiteNumber(value?.x), finiteNumber(value?.y), finiteNumber(value?.z), finiteNumber(value?.w, 1)];
    if (type === 'bool') return [value !== false];
    return [finiteNumber(value)];
}

function writeValue(source, property, type, values) {
    if (!source || !property || !Array.isArray(values) || values.length === 0) return false;
    if (type === 'vector' || type === 'quaternion') {
        const componentCount = type === 'quaternion' ? 4 : 3;
        const nextValues = Array.from({ length: componentCount }, (_entry, index) => (
            finiteNumber(values[index], type === 'quaternion' && index === 3 ? 1 : 0)
        ));
        const target = source[property];
        if (target && typeof target.set === 'function') target.set(...nextValues);
        else {
            source[property] = {
                x: nextValues[0],
                y: nextValues[1],
                z: nextValues[2],
                ...(type === 'quaternion' ? { w: nextValues[3] } : {})
            };
        }
        if (type === 'quaternion' && typeof source[property]?.normalize === 'function') source[property].normalize();
    } else if (type === 'bool' || type === 'boolean') {
        source[property] = values[0] === true || values[0] === 1;
    } else {
        source[property] = finiteNumber(values[0]);
    }
    return true;
}

function makeChannel(
    name,
    label,
    type,
    sourceReference,
    property,
    targetLabel,
    updateRoot = sourceReference,
    afterWrite = null,
    afterBatchWrite = null
) {
    return {
        name,
        label,
        type,
        property,
        targetLabel,
        updateRoot,
        afterWrite,
        afterBatchWrite,
        read: () => valueArray(resolveReference(sourceReference), property, type),
        write: (values) => writeValue(resolveReference(sourceReference), property, type, values)
    };
}

function readWidgetLayoutValue(descriptor, resolveWidget, property, type) {
    const widget = resolveWidget();
    const guiEditor = descriptor?.guiEditor;
    if (guiEditor && (property === 'x' || property === 'y') && typeof guiEditor.getWidgetOffset === 'function') {
        const offset = guiEditor.getWidgetOffset(descriptor.interfaceId, widget?.id);
        if (offset) return [finiteNumber(offset[property])];
    }
    if (guiEditor && (property === 'width' || property === 'height') && typeof guiEditor.getWidgetLocalLayout === 'function') {
        const layout = guiEditor.getWidgetLocalLayout(descriptor.interfaceId, widget?.id);
        if (layout?.localRect) return [finiteNumber(layout.localRect[property], 1)];
    }
    return valueArray(widget, property, type);
}

function writeWidgetLayoutValue(descriptor, resolveWidget, property, type, values) {
    const widget = resolveWidget();
    if (!widget) return false;
    const guiEditor = descriptor?.guiEditor;
    const value = finiteNumber(values?.[0]);
    if (guiEditor && (property === 'x' || property === 'y')
        && typeof guiEditor.getWidgetOffset === 'function'
        && typeof guiEditor.setWidgetOffset === 'function') {
        const offset = guiEditor.getWidgetOffset(descriptor.interfaceId, widget.id) || {
            x: finiteNumber(widget.x),
            y: finiteNumber(widget.y)
        };
        return !!guiEditor.setWidgetOffset(
            descriptor.interfaceId,
            widget.id,
            property === 'x' ? value : offset.x,
            property === 'y' ? value : offset.y
        );
    }
    if (guiEditor && (property === 'width' || property === 'height')
        && typeof guiEditor.getWidgetLocalLayout === 'function'
        && typeof guiEditor.setWidgetSizeKeepingOffset === 'function') {
        const layout = guiEditor.getWidgetLocalLayout(descriptor.interfaceId, widget.id);
        const width = property === 'width' ? value : finiteNumber(layout?.localRect?.width ?? widget.width, 1);
        const height = property === 'height' ? value : finiteNumber(layout?.localRect?.height ?? widget.height, 1);
        return !!guiEditor.setWidgetSizeKeepingOffset(descriptor.interfaceId, widget.id, width, height);
    }
    return writeValue(widget, property, type, values);
}

function makeWidgetChannel(name, definition, descriptor, resolveWidget) {
    return {
        name,
        label: definition.label,
        type: definition.type,
        property: definition.property,
        targetLabel: descriptor.label || 'Widget',
        updateRoot: null,
        read: () => readWidgetLayoutValue(descriptor, resolveWidget, definition.property, definition.type),
        write: (values) => writeWidgetLayoutValue(descriptor, resolveWidget, definition.property, definition.type, values)
    };
}

function collectObjectNodes(root) {
    const nodes = [];
    if (!root) return nodes;
    if (typeof root.traverse === 'function') root.traverse((node) => nodes.push(node));
    else {
        const visit = (node) => {
            if (!node) return;
            nodes.push(node);
            (Array.isArray(node.children) ? node.children : []).forEach(visit);
        };
        visit(root);
    }
    return nodes;
}

function resolveObjectTrackSource(descriptor, trackName, ikHandles = null) {
    const root = descriptor?.object?.mesh || descriptor?.object || null;
    if (!root) return null;
    const targetName = trackTarget(trackName);
    const property = trackProperty(trackName);
    const propertyDefinition = OBJECT_PROPERTIES.find((entry) => entry.property === property);
    if (!propertyDefinition) return null;
    const matchingIKHandle = (Array.isArray(ikHandles) ? ikHandles : getDescriptorIKHandles(descriptor))
        .find((handle) => getIKHandleTrackName(handle, property) === trackName);
    if (matchingIKHandle) {
        return {
            source: matchingIKHandle.mesh,
            definition: propertyDefinition,
            targetLabel: getIKHandleTargetLabel(matchingIKHandle),
            ikHandle: matchingIKHandle
        };
    }
    if (!targetName || targetName.toLowerCase() === 'object') {
        return { source: root, definition: propertyDefinition, targetLabel: normalizeName(descriptor.label) || 'Object' };
    }
    const boneMatch = targetName.match(/(?:^|\.)bones\[([^\]]+)\]$/i);
    const requestedName = boneMatch ? boneMatch[1] : targetName;
    const nodes = collectObjectNodes(root);
    const matched = nodes.find((node) => normalizeName(node?.name) === requestedName);
    if (matched) return { source: matched, definition: propertyDefinition, targetLabel: requestedName };
    return null;
}

function buildObjectChannels(descriptor, clip) {
    const root = descriptor?.object?.mesh || descriptor?.object || null;
    if (!root) return [];
    const objectNodes = collectObjectNodes(root);
    const bones = objectNodes.filter((node) => node?.isBone === true || String(node?.type || '') === 'Bone');
    const ikHandles = getDescriptorIKHandles(descriptor);
    const objectLabel = normalizeName(descriptor.label) || 'Object';
    const rootBone = bones.find((bone) => !(bone.parent?.isBone === true || String(bone.parent?.type || '') === 'Bone')) || bones[0];
    const armatureParent = rootBone?.parent?.userData?.EDGERootOrientation === true
        ? rootBone.parent.parent : rootBone?.parent;
    const armatureLabel = bones.length
        ? (normalizeName(armatureParent?.name) || normalizeName(root.name) || objectLabel || 'Armature')
        : '';
    const channels = [];
    const usedNames = new Set();
    const sourceKeys = new Set();
    const ikAfterWrites = new Map();
    const updateIKAfterBatch = typeof descriptor.updateEditorIK === 'function'
        ? () => descriptor.updateEditorIK()
        : null;
    const getIKAfterWrite = (handle) => {
        if (!handle) return null;
        const key = String(handle.uuid || `${handle.editorIKBoneName}:${handle.editorIKHandleType}`);
        if (!ikAfterWrites.has(key)) {
            ikAfterWrites.set(key, () => {
                handle.syncEditorTransform?.();
            });
        }
        return ikAfterWrites.get(key);
    };
    const addExact = (name, definition, source, targetLabel, ikHandle = null) => {
        if (usedNames.has(name)) return;
        usedNames.add(name);
        const sourceKey = `${source?.uuid || source?.name || targetLabel}:${definition.property}`;
        sourceKeys.add(sourceKey);
        const channel = makeChannel(
            name,
            definition.label,
            definition.type,
            source,
            definition.property,
            targetLabel,
            ikHandle?.mesh || root,
            getIKAfterWrite(ikHandle),
            ikHandle ? updateIKAfterBatch : null
        );
        channel.transformTarget = source;
        channel.getTransformParent = () => (
            ikHandle?.getEditorAnimationParent?.()
            || source?.parent
            || null
        );
        channel.getTransformWorldMatrix = () => (
            ikHandle?.getEditorAnimationWorldMatrix?.()
            || source?.matrixWorld?.clone?.()
            || null
        );
        channel.transformTargetKind = ikHandle
            ? 'ik-handler'
            : ((source?.isBone === true || String(source?.type || '') === 'Bone') ? 'bone' : 'object');
        channel.isTransformChannel = ['position', 'quaternion', 'scale'].includes(definition.property);
        if (ikHandle) channel.ikHandle = ikHandle;
        if (ikHandle) {
            channel.previewOrder = 100;
            channel.beforeBatchWrite = updateIKAfterBatch;
            if (typeof ikHandle.readEditorAnimationProperty === 'function') {
                channel.read = () => {
                    const values = ikHandle.readEditorAnimationProperty(definition.property);
                    return Array.isArray(values)
                        ? values.slice()
                        : valueArray(resolveReference(source), definition.property, definition.type);
                };
            }
            if (typeof ikHandle.writeEditorAnimationProperty === 'function') {
                channel.write = (values) => ikHandle.writeEditorAnimationProperty(
                    definition.property,
                    values
                ) === true;
            }
        }
        if (armatureLabel) {
            channel.groupLabel = armatureLabel;
            channel.hierarchyLabel = source?.isBone === true || String(source?.type || '') === 'Bone' || ikHandle
                ? `${targetLabel} · ${definition.label}`
                : definition.label;
        }
        if (ikHandle?.uuid) channel.editorSelectionId = String(ikHandle.uuid);
        channels.push(channel);
    };
    const addGenerated = (name, definition, source, targetLabel, ikHandle = null) => {
        const sourceKey = `${source?.uuid || source?.name || targetLabel}:${definition.property}`;
        if (usedNames.has(name) || sourceKeys.has(sourceKey)) return;
        addExact(name, definition, source, targetLabel, ikHandle);
    };
    (clip?.tracks || []).forEach((track) => {
        const resolved = resolveObjectTrackSource(descriptor, track.name, ikHandles);
        if (resolved) addExact(track.name, resolved.definition, resolved.source, resolved.targetLabel, resolved.ikHandle);
        else {
            const ikTrack = parseIKHandleTrackName(track.name);
            const configured = ikTrack && bones.some((bone) => normalizeName(bone.name) === ikTrack.boneName)
                && (descriptor.object?.editorBoneIK || [])
                .some((settings) => normalizeName(settings?.boneName) === ikTrack.boneName);
            if (!configured || usedNames.has(track.name)) return;
            const definition = OBJECT_PROPERTIES.find((entry) => entry.property === ikTrack.property);
            const targetLabel = `${ikTrack.boneName} IK ${ikTrack.handleType === 'pole' ? 'Pole' : 'Target'}`;
            const channel = makeChannel(track.name, definition.label, definition.type, root,
                definition.property, targetLabel);
            channel.read = () => {
                const settings = (descriptor.object?.editorBoneIK || [])
                    .find((entry) => normalizeName(entry?.boneName) === ikTrack.boneName);
                const value = ikTrack.property === 'quaternion'
                    ? (ikTrack.handleType === 'target' ? settings?.targetRotation : null)
                    : (ikTrack.handleType === 'target' ? settings?.targetPosition : settings?.polePosition);
                return ikTrack.property === 'quaternion'
                    ? [finiteNumber(value?.x), finiteNumber(value?.y), finiteNumber(value?.z), finiteNumber(value?.w, 1)]
                    : [finiteNumber(value?.x), finiteNumber(value?.y), finiteNumber(value?.z)];
            };
            channel.write = (values) => {
                const settings = (descriptor.object?.editorBoneIK || [])
                    .find((entry) => normalizeName(entry?.boneName) === ikTrack.boneName);
                if (!settings || !Array.isArray(values)
                    || (ikTrack.handleType === 'pole' && ikTrack.property === 'quaternion')) return false;
                const key = ikTrack.property === 'quaternion'
                    ? 'targetRotation'
                    : (ikTrack.handleType === 'target' ? 'targetPosition' : 'polePosition');
                const components = ikTrack.property === 'quaternion'
                    ? ['x', 'y', 'z', 'w']
                    : ['x', 'y', 'z'];
                if (values.length < components.length
                    || components.some((_, index) => !Number.isFinite(Number(values[index])))) return false;
                const next = Object.fromEntries(components.map((component, index) => [component, Number(values[index])]));
                if (components.every((component) => Math.abs(Number(settings[key]?.[component]) - next[component]) < 1e-9)) {
                    return true;
                }
                upsertEditorBoneIKSettings(descriptor.object, ikTrack.boneName, { [key]: next });
                return true;
            };
            channel.inactiveIK = true;
            channel.hierarchyLabel = `${targetLabel} · ${definition.label}`;
            if (armatureLabel) channel.groupLabel = armatureLabel;
            channels.push(channel);
            usedNames.add(track.name);
        }
    });
    OBJECT_PROPERTIES.forEach((definition) => addGenerated(
        `.${definition.property}`,
        definition,
        root,
        objectLabel
    ));
    bones.forEach((bone) => {
            const boneName = normalizeName(bone.name);
            if (!boneName) return;
            OBJECT_PROPERTIES.slice(0, 3).forEach((definition) => addGenerated(
                `${boneName}.${definition.property}`,
                definition,
                bone,
                boneName
            ));
        });
    ikHandles.forEach((handle) => {
        ['position', 'quaternion'].forEach((property) => {
            const definition = OBJECT_PROPERTIES.find((entry) => entry.property === property);
            addGenerated(
                getIKHandleTrackName(handle, property),
                definition,
                handle.mesh,
                getIKHandleTargetLabel(handle),
                handle
            );
        });
    });
    return channels;
}

function buildWidgetChannels(descriptor, clip) {
    const widgetId = descriptor?.widgetId || descriptor?.widget?.id || '';
    const resolveWidget = () => {
        if (descriptor?.guiEditor && typeof descriptor.guiEditor.getWidgetById === 'function') {
            return descriptor.guiEditor.getWidgetById(descriptor.interfaceId, widgetId) || null;
        }
        return descriptor?.widget || null;
    };
    const widget = resolveWidget();
    if (!widget) return [];
    const properties = WIDGET_PROPERTIES.slice();
    if ('value' in widget) properties.push({ property: 'value', label: 'Value', type: 'number' });
    if ('checked' in widget) properties.push({ property: 'checked', label: 'Checked', type: 'bool' });
    const allowed = new Map(properties.map((entry) => [entry.property.toLowerCase(), entry]));
    const channels = [];
    const usedNames = new Set();
    const usedProperties = new Set();
    (clip?.tracks || []).forEach((track) => {
        const definition = allowed.get(trackProperty(track.name).toLowerCase());
        if (!definition || usedNames.has(track.name)) return;
        usedNames.add(track.name);
        usedProperties.add(definition.property);
        channels.push(makeWidgetChannel(track.name, definition, descriptor, resolveWidget));
    });
    properties.forEach((definition) => {
        if (usedProperties.has(definition.property)) return;
        usedProperties.add(definition.property);
        channels.push(makeWidgetChannel(`.${definition.property}`, definition, descriptor, resolveWidget));
    });
    return channels;
}

export function buildActionTargetChannels(descriptor, clip = null) {
    if (descriptor?.kind === 'widget') return buildWidgetChannels(descriptor, clip);
    if (descriptor?.kind === 'object') return buildObjectChannels(descriptor, clip);
    return [];
}

export function validateActionTargetCompatibility(clip, descriptor) {
    const tracks = Array.isArray(clip?.tracks) ? clip.tracks : [];
    if (!tracks.length) return { compatible: true, missingTracks: [] };
    const channels = buildActionTargetChannels(descriptor, clip);
    const names = new Set(channels.map((channel) => channel.name));
    const root = descriptor?.object?.mesh || descriptor?.object;
    const bones = new Set(collectObjectNodes(root)
        .filter((node) => node?.isBone === true || node?.type === 'Bone')
        .map((bone) => normalizeName(bone.name)));
    const configuredIKBones = new Set((descriptor?.object?.editorBoneIK || [])
        .map((settings) => normalizeName(settings?.boneName)));
    const missingTracks = tracks.map((track) => track.name).filter((name) => {
        if (names.has(name)) return false;
        // An action may retain IK keys after a constraint is disabled. Its
        // handles then disappear, but the action still belongs to this rig.
        const ikTrack = /^\.ik\[([^\]]+)\]\[(?:target|pole)\]\.(?:position|quaternion)$/.exec(name);
        if (ikTrack && bones.has(ikTrack[1]) && configuredIKBones.has(ikTrack[1])) return false;
        return true;
    });
    // Extra tracks are ignored by preview and playback; one matching channel
    // is enough to bind an action to a target.
    return { compatible: missingTracks.length < tracks.length, missingTracks };
}

function readTrackKey(track, keyIndex, stride) {
    const offset = keyIndex * stride;
    const values = track?.values || [];
    return Array.from({ length: stride }, (_entry, componentIndex) => values[offset + componentIndex]);
}

function normalizeQuaternion(values) {
    const length = Math.hypot(...values);
    if (length <= 1e-8) return [0, 0, 0, 1];
    return values.map((value) => value / length);
}

function slerpQuaternion(start, end, alpha) {
    const left = normalizeQuaternion(start.slice(0, 4).map((value, index) => finiteNumber(value, index === 3 ? 1 : 0)));
    let right = normalizeQuaternion(end.slice(0, 4).map((value, index) => finiteNumber(value, index === 3 ? 1 : 0)));
    let cosine = left.reduce((sum, value, index) => sum + value * right[index], 0);
    if (cosine < 0) {
        cosine = -cosine;
        right = right.map((value) => -value);
    }
    if (cosine > 0.9995) {
        return normalizeQuaternion(left.map((value, index) => value + (right[index] - value) * alpha));
    }
    const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
    const sine = Math.sin(angle);
    const leftWeight = Math.sin((1 - alpha) * angle) / sine;
    const rightWeight = Math.sin(alpha * angle) / sine;
    return left.map((value, index) => value * leftWeight + right[index] * rightWeight);
}

export function sampleActionTrack(track, time = 0) {
    if (Array.isArray(track?.edgeComponentKeyMask)) {
        const stride = getTrackStride(track);
        const values = Array.from({ length: stride }, (_entry, componentIndex) => (
            sampleActionComponent(track, time, componentIndex)
        ));
        return String(track.type || '').toLowerCase() === 'quaternion' && stride === 4
            ? normalizeQuaternion(values) : values;
    }
    stabilizeActionQuaternionTrack(track);
    const times = track?.times || [];
    const stride = getTrackStride(track);
    if (!times.length || stride < 1) return [];
    const sampleTime = finiteNumber(time);
    if (times.length === 1 || sampleTime <= finiteNumber(times[0])) return readTrackKey(track, 0, stride);
    const finalIndex = times.length - 1;
    if (sampleTime >= finiteNumber(times[finalIndex])) return readTrackKey(track, finalIndex, stride);
    let searchStart = 1;
    let searchEnd = finalIndex;
    while (searchStart <= searchEnd) {
        const middleIndex = Math.floor((searchStart + searchEnd) / 2);
        if (finiteNumber(times[middleIndex]) <= sampleTime) searchStart = middleIndex + 1;
        else searchEnd = middleIndex - 1;
    }
    const upperIndex = searchStart;
    const lowerIndex = Math.max(0, upperIndex - 1);
    const type = String(track?.type || '').toLowerCase();
    const interpolation = getKeyframeInterpolation(track, lowerIndex);
    if (interpolation === 'constant' || type === 'bool' || type === 'boolean' || type === 'string') {
        return readTrackKey(track, lowerIndex, stride);
    }
    const startTime = finiteNumber(times[lowerIndex]);
    const endTime = finiteNumber(times[upperIndex]);
    const alpha = Math.max(0, Math.min(1, (sampleTime - startTime) / Math.max(1e-8, endTime - startTime)));
    const startValues = readTrackKey(track, lowerIndex, stride);
    const endValues = readTrackKey(track, upperIndex, stride);
    if (interpolation === 'smooth') {
        const values = Array.from({ length: stride }, (_entry, componentIndex) => (
            sampleActionCurveSegment(track, lowerIndex, upperIndex, sampleTime, componentIndex)
        ));
        return type === 'quaternion' && stride === 4 ? normalizeQuaternion(values) : values;
    }
    if (type === 'quaternion' && stride === 4) return slerpQuaternion(startValues, endValues, alpha);
    return Array.from({ length: stride }, (_entry, componentIndex) => {
        const startValue = finiteNumber(startValues[componentIndex]);
        return startValue + (finiteNumber(endValues[componentIndex]) - startValue) * alpha;
    });
}

export function applyActionTargetPreview(clip, channels, time = 0) {
    const channelsByName = new Map((channels || []).map((channel) => [channel.name, channel]));
    const appliedChannels = [];
    const afterWrites = new Set();
    const afterBatchWrites = new Set();
    const writes = (clip?.tracks || []).map((track, index) => ({
        channel: channelsByName.get(track?.name),
        values: sampleActionTrack(track, time),
        index
    })).filter((entry) => entry.channel && typeof entry.channel.write === 'function' && entry.values.length)
        .sort((left, right) => (
            finiteNumber(left.channel.previewOrder) - finiteNumber(right.channel.previewOrder)
            || left.index - right.index
        ));
    let activeOrder = null;
    let updateRoots = new Set();
    const beforeBatchWrites = new Set();
    const flushMatrices = () => {
        updateRoots.forEach((root) => root?.updateMatrixWorld?.(true));
        updateRoots = new Set();
    };
    writes.forEach(({ channel, values }) => {
        const order = finiteNumber(channel.previewOrder);
        if (activeOrder !== null && order !== activeOrder) flushMatrices();
        activeOrder = order;
        if (typeof channel.beforeBatchWrite === 'function'
            && !beforeBatchWrites.has(channel.beforeBatchWrite)) {
            beforeBatchWrites.add(channel.beforeBatchWrite);
            channel.beforeBatchWrite();
        }
        if (channel.write(values) !== true) return;
        appliedChannels.push(channel);
        const updateRoot = resolveReference(channel.updateRoot);
        if (updateRoot) updateRoots.add(updateRoot);
        if (typeof channel.afterWrite === 'function') afterWrites.add(channel.afterWrite);
        if (typeof channel.afterBatchWrite === 'function') afterBatchWrites.add(channel.afterBatchWrite);
    });
    flushMatrices();
    afterWrites.forEach((callback) => callback());
    afterBatchWrites.forEach((callback) => callback());
    return appliedChannels;
}

export function captureActionTargetState(channels) {
    return (channels || [])
        .filter((channel) => channel && typeof channel.read === 'function' && typeof channel.write === 'function')
        .map((channel) => ({ channel, values: channel.read().slice() }));
}

export function extendActionTargetState(snapshot, channels) {
    const existing = Array.isArray(snapshot) ? snapshot : [];
    const names = new Set(existing.map((entry) => entry.channel?.name));
    return [...existing, ...captureActionTargetState(channels)
        .filter((entry) => !names.has(entry.channel.name))];
}

export function restoreActionTargetState(snapshot) {
    let restoredCount = 0;
    const afterWrites = new Set();
    const afterBatchWrites = new Set();
    const writes = (snapshot || []).map((entry, index) => ({ ...entry, index }))
        .filter((entry) => entry?.channel && typeof entry.channel.write === 'function')
        .sort((left, right) => (
            finiteNumber(left.channel.previewOrder) - finiteNumber(right.channel.previewOrder)
            || left.index - right.index
        ));
    let activeOrder = null;
    let updateRoots = new Set();
    const flushMatrices = () => {
        updateRoots.forEach((root) => root?.updateMatrixWorld?.(true));
        updateRoots = new Set();
    };
    writes.forEach((entry) => {
        const order = finiteNumber(entry.channel.previewOrder);
        if (activeOrder !== null && order !== activeOrder) flushMatrices();
        activeOrder = order;
        if (entry?.channel?.write?.(entry.values) !== true) return;
        restoredCount += 1;
        const updateRoot = resolveReference(entry.channel.updateRoot);
        if (updateRoot) updateRoots.add(updateRoot);
        if (typeof entry.channel.afterWrite === 'function') afterWrites.add(entry.channel.afterWrite);
        if (typeof entry.channel.afterBatchWrite === 'function') afterBatchWrites.add(entry.channel.afterBatchWrite);
    });
    flushMatrices();
    afterWrites.forEach((callback) => callback());
    afterBatchWrites.forEach((callback) => callback());
    return restoredCount;
}
