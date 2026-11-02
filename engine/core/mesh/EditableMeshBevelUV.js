import * as THREE from 'three';
import { buildEditableGeometry } from './EditableMesh.js?v=7';

// Preserve UV seams on retained faces; new bevel faces sample a single source
// face so their corners do not jump between UV islands.
export function createBevelUvSampler(data) {
    const geometry = buildEditableGeometry(data);
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const triangles = geometry.userData.triangleFaceIndices.map((face, index) => ({ face,
        triangle: new THREE.Triangle(...[0, 1, 2].map(corner =>
            new THREE.Vector3().fromBufferAttribute(position, index * 3 + corner))),
        uvs: [0, 1, 2].map(corner => new THREE.Vector2().fromBufferAttribute(uv, index * 3 + corner)) }));
    geometry.dispose();
    return (points, sourceFace) => {
        const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(points.length);
        let candidates = triangles.filter(entry => entry.face === sourceFace);
        if (!candidates.length) {
            const closest = triangles.reduce((best, entry) => {
                const distance = entry.triangle.closestPointToPoint(center, new THREE.Vector3()).distanceToSquared(center);
                return !best || distance < best.distance ? { entry, distance } : best;
            }, null);
            candidates = triangles.filter(entry => entry.face === closest.entry.face);
        }
        return points.map(point => {
            let best = null;
            for (const entry of candidates) {
                const projected = entry.triangle.closestPointToPoint(point, new THREE.Vector3());
                const distance = projected.distanceToSquared(point);
                if (!best || distance < best.distance) best = { entry, projected, distance };
            }
            const bary = best.entry.triangle.getBarycoord(best.projected, new THREE.Vector3());
            if (!bary) return best.entry.uvs[0].toArray();
            return best.entry.uvs.reduce((sum, value, index) => sum.addScaledVector(value, bary.getComponent(index)),
                new THREE.Vector2()).toArray();
        });
    };
}
