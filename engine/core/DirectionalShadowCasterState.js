// Capture once per frame; each cascade uses only the casters inside its light frustum.
// Transform/material changes invalidate static maps even when no script is attached.
export function collectDirectionalShadowCasters(scene, camera, optimizer) {
    const casters = [];
    const materialStates = new Map();
    scene.traverseVisible((node) => {
        if (!(node.isMesh || node.isLine || node.isPoints) || !node.castShadow || !node.layers.test(camera.layers)) return;
        if (node.userData?.isHelper || node.userData?._shadowOptimizationIgnore) return;
        const materials = (Array.isArray(node.material) ? node.material : [node.material]).filter((m) => m && m.visible !== false && m.userData?.materialCastShadow !== false);
        if (!materials.length) return;
        const sphere = optimizer._getWorldSphere(node)?.clone();
        const geometry = node.geometry;
        const parts = [node.id, ...node.matrixWorld.elements, geometry?.id, geometry?.index?.version,
            geometry?.drawRange.start, geometry?.drawRange.count, node.count, node.instanceMatrix?.version,
            node.instanceColor?.version, node.customDepthMaterial?.id, node.customDepthMaterial?.version];
        for (const attribute of Object.values(geometry?.attributes || {})) parts.push(attribute.version);
        for (const group of geometry?.groups || []) parts.push(group.start, group.count, group.materialIndex);
        let dynamic = !!(node.isSkinnedMesh || node.morphTargetInfluences?.length || node.isBatchedMesh || node.customDepthMaterial?.isShaderMaterial);
        for (const material of materials) {
            let state = materialStates.get(material);
            if (!state) {
                const values = [material.id, material.version, material.side, material.shadowSide,
                    material.userData?.materialCastShadow, material.userData?._edgeAlphaMapUsesAlpha,
                    material.alphaTest, material.opacity, material.displacementScale, material.displacementBias,
                    material.customDepthMaterial?.id, material.customDepthMaterial?.version];
                let animated = !!(material.isShaderMaterial || material.userData?._hasAnimatedTextureLayers);
                for (const texture of [material.map, material.alphaMap, material.displacementMap]) {
                    if (!texture) continue;
                    values.push(texture.id, texture.version, ...texture.offset.toArray(), ...texture.repeat.toArray(),
                        ...texture.center.toArray(), texture.rotation, texture.wrapS, texture.wrapT, texture.flipY);
                    if (texture.matrixAutoUpdate === false) values.push(...texture.matrix.elements);
                    animated ||= !!texture.isVideoTexture;
                }
                const program = material.userData?._shaderGraphGpuProgram;
                // Changes to color/emission alone do not invalidate a depth map.
                const depthUniforms = [...(program?.vertexOffset?.uniforms || []), ...(program?.expressions?.alpha?.uniforms || [])];
                animated ||= depthUniforms.some((u) => u.shaderGraphSource && u.shaderGraphSource !== 'synthetic');
                state = { signature: values.join(','), animated };
                materialStates.set(material, state);
            }
            parts.push(state.signature);
            dynamic ||= state.animated;
        }
        casters.push({ sphere, signature: parts.join(','), dynamic, uncullable: node.frustumCulled === false });
    });
    return casters;
}

export function updateDirectionalCascadeCache(light, casters, cacheEnabled, renderer, mapType) {
    const parts = [mapType, light.userData._shadowCasterCulling, light.shadow.mapSize.x, ...light.shadow.matrix.elements];
    let dynamic = false;
    for (const caster of casters) {
        if (light.userData._shadowCasterCulling !== false && !caster.uncullable && caster.sphere && !light.shadow.getFrustum().intersectsSphere(caster.sphere)) continue;
        parts.push(caster.signature);
        dynamic ||= caster.dynamic;
    }
    const signature = parts.join('|');
    // Preserve a pending update until a renderer has actually consumed it.
    const dirty = light.shadow.needsUpdate || !light.shadow.map || !cacheEnabled || dynamic || light.userData._shadowCacheSignature !== signature;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = !!dirty;
    light.userData._shadowCacheSignature = signature;
    if (dirty && renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
}
