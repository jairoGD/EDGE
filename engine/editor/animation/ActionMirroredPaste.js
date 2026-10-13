function oppositeSide(letter) {
    return { L: 'R', R: 'L', l: 'r', r: 'l' }[letter] || letter;
}

/** Match the side-name forms handled by Blender's BLI_string_flip_side_name. */
export function flipActionBoneName(name) {
    const original = String(name || '');
    if (original.length < 3) return original;
    const numberMatch = original.match(/\.\d+$/);
    const number = numberMatch?.[0] || '';
    const base = number ? original.slice(0, -number.length) : original;
    if (base.length < 3) return original;

    const suffix = base.match(/^(.*[. _-])([lLrR])$/);
    if (suffix) return `${suffix[1]}${oppositeSide(suffix[2])}${number}`;
    const prefix = base.match(/^([lLrR])([. _-].*)$/);
    if (prefix) return `${oppositeSide(prefix[1])}${prefix[2]}${number}`;

    for (const [side, opposite] of [['right', 'left'], ['left', 'right']]) {
        const index = base.toLowerCase().indexOf(side);
        if (index < 0 || (index !== 0 && index !== base.length - side.length)) continue;
        const originalSide = base.slice(index, index + side.length);
        const replacement = originalSide === originalSide.toUpperCase()
            ? opposite.toUpperCase()
            : originalSide[0] === originalSide[0].toUpperCase()
                ? `${opposite[0].toUpperCase()}${opposite.slice(1)}`
                : opposite;
        return `${base.slice(0, index)}${replacement}${base.slice(index + side.length)}${number}`;
    }
    return original;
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
