function cloneCustomMaterial(material) {
    if (!material || typeof material.clone !== 'function') return material;
    return material.clone();
}

export function prepareReplaceMeshMaterial(material, engine = null) {
    if (!material) return material;

    const originalSide = material.side;
    const cloned = cloneCustomMaterial(material);
    if (!cloned || cloned === material) return cloned;

    cloned.userData = cloned.userData || {};
    cloned.userData.__edgeReplaceMeshRuntimeClone = true;
    cloned.onBeforeCompile = material.onBeforeCompile;
    cloned.customProgramCacheKey = material.customProgramCacheKey;

    if (material.customDepthMaterial) {
        cloned.customDepthMaterial = cloneCustomMaterial(material.customDepthMaterial);
    }
    if (material.customDistanceMaterial) {
        cloned.customDistanceMaterial = cloneCustomMaterial(material.customDistanceMaterial);
    }

    if (cloned.userData?.shaderGraph && typeof engine?._applyManagedMaterialRuntimeState === 'function') {
        engine._applyManagedMaterialRuntimeState(cloned);
        if (engine.managedMaterials && typeof engine.managedMaterials.add === 'function') {
            engine.managedMaterials.add(cloned);
        }
    }

    // Runtime shader reconstruction must not alter the asset's culling mode.
    // In particular, replaceMesh() must preserve FrontSide, BackSide and
    // DoubleSide exactly as configured on its source material.
    if (originalSide !== undefined && cloned.side !== originalSide) {
        cloned.side = originalSide;
        cloned.needsUpdate = true;
    }

    return cloned;
}

export function prepareReplaceMeshMaterialSet(materialRef, engine = null) {
    if (Array.isArray(materialRef)) {
        return materialRef.map((material) => prepareReplaceMeshMaterial(material, engine));
    }
    return prepareReplaceMeshMaterial(materialRef, engine);
}

export function releaseReplaceMeshMaterial(material, engine = null) {
    if (!material?.userData?.__edgeReplaceMeshRuntimeClone) return false;

    if (engine?.managedMaterials && typeof engine.managedMaterials.delete === 'function') {
        engine.managedMaterials.delete(material);
    }

    if (material.customDepthMaterial && typeof material.customDepthMaterial.dispose === 'function') {
        material.customDepthMaterial.dispose();
    }
    if (
        material.customDistanceMaterial
        && material.customDistanceMaterial !== material.customDepthMaterial
        && typeof material.customDistanceMaterial.dispose === 'function'
    ) {
        material.customDistanceMaterial.dispose();
    }
    if (typeof material.dispose === 'function') material.dispose();
    return true;
}

export function releaseReplaceMeshMaterialSet(materialRef, engine = null) {
    const materials = Array.isArray(materialRef) ? materialRef : [materialRef];
    const released = new Set();
    let count = 0;
    materials.forEach((material) => {
        if (!material || released.has(material)) return;
        released.add(material);
        if (releaseReplaceMeshMaterial(material, engine)) count++;
    });
    return count;
}
