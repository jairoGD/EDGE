// Secondary renderers have their own WebGL context and must build their own
// shadow maps, even when the viewport's shadow cache is up to date.
export function prepareSecondarySceneShadows(engine, renderer, camera) {
    const shadowMap = renderer?.shadowMap;
    if (!engine?.scene || !shadowMap || !camera) return () => {};

    const viewportShadowMap = engine.renderer?.shadowMap;
    shadowMap.enabled = viewportShadowMap?.enabled === true;
    if (!shadowMap.enabled) return () => {};

    engine.directionalShadowOptimizer?.update?.(camera);
    shadowMap.type = viewportShadowMap?.type ?? shadowMap.type;
    shadowMap.needsUpdate = true;
    const lights = [];
    engine.scene.traverse?.((node) => {
        if (!node?.isLight || node.castShadow !== true || !node.shadow) return;
        lights.push([node, node.shadow.needsUpdate]);
        node.shadow.needsUpdate = true;
    });

    return () => {
        engine.directionalShadowOptimizer?.update?.(engine.camera);
        if (!engine.directionalShadowOptimizer) {
            lights.forEach(([light, needsUpdate]) => { light.shadow.needsUpdate = needsUpdate; });
        }
    };
}
