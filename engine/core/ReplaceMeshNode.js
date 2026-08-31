export function canUpdateReplaceMeshNodeInPlace(targetMesh, replacementMesh) {
    if (!targetMesh || !replacementMesh) return false;
    const targetRenderable = targetMesh.isMesh === true || targetMesh.isSkinnedMesh === true;
    const replacementRenderable = replacementMesh.isMesh === true || replacementMesh.isSkinnedMesh === true;
    if (!targetRenderable || !replacementRenderable) return false;
    return (targetMesh.isSkinnedMesh === true) === (replacementMesh.isSkinnedMesh === true);
}

export function collectReplaceMeshRenderableNodes(node) {
    if (!node) return [];
    if (node.isMesh === true || node.isSkinnedMesh === true) return [node];

    const renderables = [];
    if (typeof node.traverse === 'function') {
        node.traverse((child) => {
            if (child && (child.isMesh === true || child.isSkinnedMesh === true)) {
                renderables.push(child);
            }
        });
    }
    return renderables;
}

export function validateReplaceMeshNodeSets(sourceNode, targetTemplateNode, liveTargetNode) {
    const sourceMeshes = collectReplaceMeshRenderableNodes(sourceNode);
    const targetTemplateMeshes = collectReplaceMeshRenderableNodes(targetTemplateNode);
    const liveTargetMeshes = collectReplaceMeshRenderableNodes(liveTargetNode);
    return {
        compatible: sourceMeshes.length > 0
            && sourceMeshes.length === targetTemplateMeshes.length
            && sourceMeshes.length === liveTargetMeshes.length,
        sourceMeshes,
        targetTemplateMeshes,
        liveTargetMeshes
    };
}

export function resolveReplaceMeshSourceNode(
    sourceModel,
    targetModel,
    sourceMeshName,
    targetMeshName,
    findRenderableNode
) {
    if (typeof findRenderableNode !== 'function') {
        return { node: null, origin: '' };
    }

    const sourceNode = findRenderableNode(sourceModel, sourceMeshName);
    if (sourceNode) {
        return { node: sourceNode, origin: 'source-model' };
    }

    const requestedSourceName = String(sourceMeshName || '').trim().toLowerCase();
    const requestedTargetName = String(targetMeshName || '').trim().toLowerCase();
    if (!requestedSourceName || requestedSourceName !== requestedTargetName) {
        return { node: null, origin: '' };
    }

    const originalTargetNode = findRenderableNode(targetModel, targetMeshName);
    return originalTargetNode
        ? { node: originalTargetNode, origin: 'target-original' }
        : { node: null, origin: '' };
}

export function updateReplaceMeshNodeInPlace(targetMesh, replacementMesh, options = {}) {
    if (!canUpdateReplaceMeshNodeInPlace(targetMesh, replacementMesh)) return null;

    if (typeof options.releaseTargetResources === 'function') {
        options.releaseTargetResources(targetMesh);
    }

    targetMesh.geometry = replacementMesh.geometry;
    targetMesh.material = replacementMesh.material;

    if (replacementMesh.customDepthMaterial) {
        targetMesh.customDepthMaterial = replacementMesh.customDepthMaterial;
    } else if (targetMesh.customDepthMaterial) {
        delete targetMesh.customDepthMaterial;
    }

    if (replacementMesh.customDistanceMaterial) {
        targetMesh.customDistanceMaterial = replacementMesh.customDistanceMaterial;
    } else if (targetMesh.customDistanceMaterial) {
        delete targetMesh.customDistanceMaterial;
    }

    targetMesh.userData = targetMesh.userData || {};
    targetMesh.userData.__edgeReplaceMeshRuntimeGenerated = true;

    if (typeof targetMesh.updateMorphTargets === 'function') {
        targetMesh.updateMorphTargets();
    }
    return targetMesh;
}
