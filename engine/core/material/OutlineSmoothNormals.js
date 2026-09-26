// The source mesh may split vertices at UV and material seams. Its shading
// normals must stay untouched; the inverted hull needs continuous normals.
export function buildSmoothOutlineNormals(geometry) {
    const position = geometry.getAttribute('position');
    if (!position) return null;
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    const vertexKeys = new Array(position.count);
    const sums = new Map();
    const keyFor = (i) => {
        if (vertexKeys[i] === undefined) {
            vertexKeys[i] = `${Math.round(position.getX(i) * 1e5)},${Math.round(position.getY(i) * 1e5)},${Math.round(position.getZ(i) * 1e5)}`;
        }
        return vertexKeys[i];
    };
    const vertexIndex = (i) => index ? index.getX(i) : i;
    for (let i = 0; i + 2 < count; i += 3) {
        const a = vertexIndex(i), b = vertexIndex(i + 1), c = vertexIndex(i + 2);
        const abx = position.getX(b) - position.getX(a);
        const aby = position.getY(b) - position.getY(a);
        const abz = position.getZ(b) - position.getZ(a);
        const acx = position.getX(c) - position.getX(a);
        const acy = position.getY(c) - position.getY(a);
        const acz = position.getZ(c) - position.getZ(a);
        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;
        if (nx * nx + ny * ny + nz * nz < 1e-20) continue;
        for (const vertex of [a, b, c]) {
            const key = keyFor(vertex);
            let sum = sums.get(key);
            if (!sum) {
                sum = [0, 0, 0];
                sums.set(key, sum);
            }
            sum[0] += nx;
            sum[1] += ny;
            sum[2] += nz;
        }
    }
    const original = geometry.getAttribute('normal');
    const normals = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
        const sum = sums.get(keyFor(i));
        const useSum = sum && Math.hypot(...sum) > 1e-10;
        const x = useSum ? sum[0] : (original?.getX(i) ?? 0);
        const y = useSum ? sum[1] : (original?.getY(i) ?? 0);
        const z = useSum ? sum[2] : (original?.getZ(i) ?? 1);
        const length = Math.hypot(x, y, z) || 1;
        const nx = x / length, ny = y / length, nz = z / length;
        // Coincident points can belong to opposite sides of a thin surface.
        // Keep those vertices in their original hemisphere instead of
        // expanding one side of the hull through the other.
        const opposite = original && nx * original.getX(i) + ny * original.getY(i) + nz * original.getZ(i) < 0;
        normals[i * 3] = opposite ? original.getX(i) : nx;
        normals[i * 3 + 1] = opposite ? original.getY(i) : ny;
        normals[i * 3 + 2] = opposite ? original.getZ(i) : nz;
    }
    return normals;
}
