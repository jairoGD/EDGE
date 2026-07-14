function readFiniteTransformValue(value, fallback) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : fallback;
}

export function captureNodeLocalTransformState(root) {
    const snapshot = [];
    if (!root || typeof root.traverse !== 'function') return snapshot;
    root.traverse((node) => {
        if (!node) return;
        snapshot.push({
            node,
            position: {
                x: readFiniteTransformValue(node.position?.x, 0),
                y: readFiniteTransformValue(node.position?.y, 0),
                z: readFiniteTransformValue(node.position?.z, 0)
            },
            quaternion: {
                x: readFiniteTransformValue(node.quaternion?.x, 0),
                y: readFiniteTransformValue(node.quaternion?.y, 0),
                z: readFiniteTransformValue(node.quaternion?.z, 0),
                w: readFiniteTransformValue(node.quaternion?.w, 1)
            },
            scale: {
                x: readFiniteTransformValue(node.scale?.x, 1),
                y: readFiniteTransformValue(node.scale?.y, 1),
                z: readFiniteTransformValue(node.scale?.z, 1)
            }
        });
    });
    return snapshot;
}

export function restoreNodeLocalTransformState(snapshot) {
    if (!Array.isArray(snapshot) || snapshot.length === 0) return;
    snapshot.forEach((entry) => {
        const node = entry?.node;
        if (!node) return;
        if (node.position && entry.position) {
            node.position.set(entry.position.x, entry.position.y, entry.position.z);
        }
        if (node.quaternion && entry.quaternion) {
            node.quaternion.set(entry.quaternion.x, entry.quaternion.y, entry.quaternion.z, entry.quaternion.w);
        }
        if (node.scale && entry.scale) {
            node.scale.set(entry.scale.x, entry.scale.y, entry.scale.z);
        }
    });
}
