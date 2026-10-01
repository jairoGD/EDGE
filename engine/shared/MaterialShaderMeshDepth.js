// Project the mesh's local bounds into camera space on every draw.
export function getMeshDepthViewBounds(object, camera) {
    if (!object || !camera) return null;
    const model = object.matrixWorld?.elements;
    const view = camera.matrixWorldInverse?.elements;
    if (!model || model.length < 16 || !view || view.length < 16) return null;

    let bounds = null;
    if ((object.isSkinnedMesh || object.isInstancedMesh) && typeof object.computeBoundingBox === 'function') {
        object.computeBoundingBox();
        bounds = object.boundingBox;
    }
    if (!bounds) {
        const geometry = object.geometry;
        if (geometry && !geometry.boundingBox && typeof geometry.computeBoundingBox === 'function') {
            geometry.computeBoundingBox();
        }
        bounds = geometry?.boundingBox;
    }
    if (!bounds || !bounds.min || !bounds.max) return null;

    let near = Infinity;
    let far = -Infinity;
    for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
                const wx = model[0] * x + model[4] * y + model[8] * z + model[12];
                const wy = model[1] * x + model[5] * y + model[9] * z + model[13];
                const wz = model[2] * x + model[6] * y + model[10] * z + model[14];
                const distance = -(view[2] * wx + view[6] * wy + view[10] * wz + view[14]);
                if (distance < near) near = distance;
                if (distance > far) far = distance;
            }
        }
    }
    return Number.isFinite(near) && Number.isFinite(far) ? { near, far } : null;
}
