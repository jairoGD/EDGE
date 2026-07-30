export function ensureImportedGeometryNormals(geometry) {
    if (!geometry) return false;

    const normalAttribute = typeof geometry.getAttribute === 'function'
        ? geometry.getAttribute('normal')
        : geometry.attributes?.normal;
    if (normalAttribute) return false;

    if (typeof geometry.computeVertexNormals !== 'function') return false;
    geometry.computeVertexNormals();
    return true;
}
