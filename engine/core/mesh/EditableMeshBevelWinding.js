// Keep the winding of retained EDGE faces and propagate it across the new
// topology. Kokraf's zero-width corner construction cannot infer every winding.
export function orientBevelFaces(faces, generated) {
    const adjacency = new Map();
    faces.forEach((face, index) => face.vertices.forEach((a, corner) => {
        const b = face.vertices[(corner + 1) % face.vertices.length];
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!adjacency.has(key)) adjacency.set(key, []);
        adjacency.get(key).push({ index, direction: a < b ? 1 : -1 });
    }));
    const orientation = new Map();
    const visit = seed => {
        if (orientation.has(seed)) return;
        orientation.set(seed, 1);
        const queue = [seed];
        for (let cursor = 0; cursor < queue.length; cursor++) {
            const index = queue[cursor], face = faces[index];
            face.vertices.forEach((a, corner) => {
                const b = face.vertices[(corner + 1) % face.vertices.length];
                const entries = adjacency.get(a < b ? `${a}:${b}` : `${b}:${a}`);
                if (entries.length !== 2) return;
                const current = entries.find(entry => entry.index === index);
                const other = entries.find(entry => entry.index !== index);
                if (!other || orientation.has(other.index)) return;
                orientation.set(other.index, -orientation.get(index) * current.direction * other.direction);
                queue.push(other.index);
            });
        }
    };
    faces.forEach((_, index) => { if (!generated.has(index)) visit(index); });
    faces.forEach((_, index) => visit(index));
    for (const [index, direction] of orientation) {
        if (direction < 0) { faces[index].vertices.reverse(); faces[index].uvs.reverse(); }
    }
}
