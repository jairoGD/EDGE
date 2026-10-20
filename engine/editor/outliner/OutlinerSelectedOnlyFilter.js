export function createOutlinerSelectedOnlyFilter(selectedUUIDs, matchesObject, matchesNode) {
    const selected = new Set(selectedUUIDs || []);
    const objectCache = new WeakMap();
    const nodeCache = new WeakMap();

    const objectMatches = (object) => !!object && selected.has(object.uuid) && matchesObject(object);
    const nodeMatches = (node, owner) => !!node?.isBone
        && selected.has(`${owner.uuid}_node_${node.name}`)
        && matchesNode(node, owner);

    function objectSubtreeMatches(object) {
        if (!object) return false;
        if (objectCache.has(object)) return objectCache.get(object);
        const matches = objectMatches(object)
            || (object.children || []).some(objectSubtreeMatches)
            || nodeSubtreeMatches(object.mesh, object);
        objectCache.set(object, matches);
        return matches;
    }

    function nodeSubtreeMatches(node, owner) {
        if (!node || (node.userData?.gameObject && node.userData.gameObject !== owner)) return false;
        if (nodeCache.has(node)) return nodeCache.get(node);
        const attachedObjectsMatch = node.isBone && (owner.children || []).some((child) =>
            child.parentBoneName === node.name && objectSubtreeMatches(child));
        const matches = nodeMatches(node, owner)
            || attachedObjectsMatch
            || (node.children || []).some((child) => nodeSubtreeMatches(child, owner));
        nodeCache.set(node, matches);
        return matches;
    }

    return { objectMatches, nodeMatches, objectSubtreeMatches, nodeSubtreeMatches };
}
