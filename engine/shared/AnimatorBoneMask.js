// Paths are relative to the animated root, and contain names rather than instance UUIDs.
export function animatorBonePath(bone, root) {
    const names = [];
    for (let node = bone; node && node !== root; node = node.parent) names.unshift(node.name || node.type);
    return names.join('/');
}

export function animatorBoneHierarchy(root) {
    const rows = [];
    root?.traverse?.((node) => {
        if (!node.isBone) return;
        let depth = 0;
        for (let parent = node.parent; parent && parent !== root; parent = parent.parent) if (parent.isBone) depth++;
        rows.push({ path: animatorBonePath(node, root), name: node.name || 'Bone', depth });
    });
    return rows;
}

export function animatorMaskIncludes(mask, node, root) {
    return !mask || (node?.isBone === true && mask.bones.includes(animatorBonePath(node, root)));
}
