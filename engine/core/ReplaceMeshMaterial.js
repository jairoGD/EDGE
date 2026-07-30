function cloneCustomMaterial(material) {
    if (!material || typeof material.clone !== 'function') return material;
    return material.clone();
}

export function prepareReplaceMeshMaterial(material, engine = null) {
    if (!material) return material;

    if (engine?.managedMaterials?.has(material)) {
        return material;
    }

    const cloned = cloneCustomMaterial(material);
    if (!cloned || cloned === material) return cloned;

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

    return cloned;
}

export function prepareReplaceMeshMaterialSet(materialRef, engine = null) {
    if (Array.isArray(materialRef)) {
        return materialRef.map((material) => prepareReplaceMeshMaterial(material, engine));
    }
    return prepareReplaceMeshMaterial(materialRef, engine);
}
