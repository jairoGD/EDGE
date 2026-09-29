export function makeActionBakeFrames(startFrame, endFrame, step) {
    const first = Math.max(0, Math.round(Number(startFrame) || 0));
    const last = Math.max(first, Math.round(Number(endFrame) || 0));
    const stride = Math.max(1, Math.round(Number(step) || 1));
    const frames = [];
    for (let frame = first; frame <= last; frame += stride) frames.push(frame);
    if (frames[frames.length - 1] !== last) frames.push(last);
    return frames;
}

export function collectActionBakeTracks(frames, fps, sampleAtFrame) {
    const tracks = new Map();
    for (const frame of frames) {
        const time = frame / fps;
        for (const entry of sampleAtFrame(frame, time) || []) {
            if (!entry?.name || !Array.isArray(entry.values)) continue;
            let track = tracks.get(entry.name);
            if (!track) {
                track = { name: entry.name, type: entry.type, interpolation: 2301, times: [], values: [] };
                tracks.set(entry.name, track);
            }
            track.times.push(time);
            track.values.push(...entry.values);
        }
    }
    return [...tracks.values()];
}

export function readGlobalActionBakeTransform(THREE, target) {
    if (!THREE?.Matrix4 || !target?.matrixWorld) return null;
    target.updateWorldMatrix?.(true, false);
    let parent = target.parent || null;
    while (parent?.userData?.isEditorConstraintProxy === true) parent = parent.parent || null;
    parent?.updateWorldMatrix?.(true, false);
    const matrix = target.matrixWorld.clone();
    if (parent?.matrixWorld) matrix.premultiply(parent.matrixWorld.clone().invert());
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, quaternion, scale);
    quaternion.normalize();
    return {
        position: position.toArray(),
        quaternion: quaternion.toArray(),
        scale: scale.toArray()
    };
}
