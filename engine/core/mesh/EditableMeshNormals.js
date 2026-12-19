import * as THREE from 'three';

export function getFacesToFlipForOutwardNormals(data, selectedIndices) {
    const selected = new Set(selectedIndices);
    const edges = new Map();
    const faceEdges = data.faces.map((face, index) => face.vertices.map((a, corner) => {
        const b = face.vertices[(corner + 1) % face.vertices.length];
        const direction = a < b ? 1 : -1;
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!edges.has(key)) edges.set(key, []);
        const uses = edges.get(key);
        uses.push({ index, direction });
        return { uses, direction };
    }));
    const orientations = new Map();
    const toFlip = [];
    for (const seed of selected) {
        if (!data.faces[seed] || orientations.has(seed)) continue;
        const component = [seed];
        orientations.set(seed, 1);
        let closed = true;
        for (let cursor = 0; cursor < component.length; cursor++) {
            const index = component[cursor];
            for (const { uses, direction } of faceEdges[index]) {
                if (uses.length !== 2 || uses[0].index === uses[1].index) {
                    closed = false;
                    continue;
                }
                const neighbor = uses[uses[0].index === index ? 1 : 0];
                const orientation = -orientations.get(index) * direction * neighbor.direction;
                if (!orientations.has(neighbor.index)) {
                    orientations.set(neighbor.index, orientation);
                    component.push(neighbor.index);
                } else if (orientations.get(neighbor.index) !== orientation) {
                    closed = false;
                }
            }
        }

        const vertices = new Set(component.flatMap(index => data.faces[index].vertices));
        const bounds = new THREE.Box3();
        const point = new THREE.Vector3();
        for (const id of vertices) bounds.expandByPoint(point.fromArray(data.vertices[id]));
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const origin = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
        let volume = 0, majority = 0, untouched = 0;
        for (const index of component) {
            const ids = data.faces[index].vertices, orientation = orientations.get(index);
            majority += orientation;
            if (!selected.has(index)) untouched += orientation;
            origin.fromArray(data.vertices[ids[0]]).sub(center);
            for (let i = 1; i + 1 < ids.length; i++) {
                a.fromArray(data.vertices[ids[i]]).sub(center);
                b.fromArray(data.vertices[ids[i + 1]]).sub(center);
                volume += orientation * origin.dot(a.cross(b));
            }
        }
        // Closed shells have a meaningful volume. On an open patch, prefer
        // the surrounding unselected faces when a side cannot be inferred.
        const hasVolume = Math.abs(volume) > size.x * size.y * size.z * 1e-12;
        const outside = Math.sign((!closed && untouched) || (hasVolume && volume) || majority) || 1;
        for (const index of component) {
            if (selected.has(index) && orientations.get(index) !== outside) toFlip.push(index);
        }
    }
    return toFlip;
}
