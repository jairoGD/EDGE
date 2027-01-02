const oppositeSides = { l: 'r', r: 'l', left: 'right', right: 'left' };

export function flipActionBoneName(name) {
    return String(name || '').replace(/left|right|(?<![\p{L}\p{N}])[lr](?![\p{L}\p{N}])/giu, (side) => {
        const opposite = oppositeSides[side.toLowerCase()];
        if (side === side.toUpperCase()) return opposite.toUpperCase();
        if (side[0] === side[0].toUpperCase()) return opposite[0].toUpperCase() + opposite.slice(1);
        return opposite;
    });
}

export function getMirroredActionTrackName(trackName, isBone = false) {
    const name = String(trackName || '');
    const bracketName = name.replace(/(\.(?:bones|ik)\[)([^\]]+)(\])/, (_match, prefix, boneName, suffix) => (
        `${prefix}${flipActionBoneName(boneName)}${suffix}`
    ));
    if (bracketName !== name || !isBone || /\.(?:bones|ik)\[/.test(name)) return bracketName;
    const propertyStart = name.lastIndexOf('.');
    if (propertyStart <= 0) return name;
    return `${flipActionBoneName(name.slice(0, propertyStart))}${name.slice(propertyStart)}`;
}

function shouldFlipComponent(trackName, componentIndex, isBone) {
    if (!isBone) return false;
    const property = trackName.slice(trackName.lastIndexOf('.') + 1).toLowerCase();
    if (property === 'position' || property === 'location') return componentIndex === 0;
    // EDGE stores quaternions as XYZW; Blender's WXYZ indices 2 and 3 are Y and Z.
    if (property === 'quaternion' || property === 'rotation_quaternion') {
        return componentIndex === 1 || componentIndex === 2;
    }
    if (property === 'rotation_axis_angle') return componentIndex === 2 || componentIndex === 3;
    if (property === 'rotation' || property === 'rotation_euler') {
        return componentIndex === 1 || componentIndex === 2;
    }
    return false;
}

export function mirrorActionClipboardEntry(entry, options = {}) {
    const isBone = entry.isBone === true || options.isBone === true
        || /\.(?:bones|ik)\[[^\]]+\]/.test(entry.trackName);
    const values = Array.isArray(entry?.values) ? entry.values.slice() : [];
    const handles = entry?.handles ? JSON.parse(JSON.stringify(entry.handles)) : null;
    values.forEach((value, componentIndex) => {
        if (!shouldFlipComponent(entry.trackName, componentIndex, isBone)) return;
        values[componentIndex] = -value;
        ['in', 'out'].forEach((direction) => {
            const handle = handles?.[direction]?.[componentIndex];
            if (handle && Number.isFinite(Number(handle.value))) handle.value = -Number(handle.value);
        });
    });
    return {
        ...entry,
        trackName: getMirroredActionTrackName(entry.trackName, isBone),
        isBone,
        values,
        handles
    };
}
