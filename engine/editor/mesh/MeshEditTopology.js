const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function resizeMeshSelection(data, edges, mode, selection, shrink = false) {
    const count = mode === 'vertex' ? data.vertices.length : mode === 'edge' ? edges.length : data.faces.length;
    const selected = new Set([...selection].filter(id => id >= 0 && id < count));
    const result = new Set(selected), boundary = new Set();
    let groups;
    if (mode === 'vertex') groups = edges.map(edge => [edge.a, edge.b]);
    else if (mode === 'face') groups = edges.map(edge => edge.faces);
    else {
        groups = data.vertices.map(() => []);
        edges.forEach((edge, index) => { groups[edge.a].push(index); groups[edge.b].push(index); });
    }
    // Read only the original selection, so one invocation changes one layer.
    for (const group of groups) {
        if (shrink) {
            if (group.some(id => !selected.has(id))) group.forEach(id => result.delete(id));
        } else if (group.some(id => selected.has(id))) group.forEach(id => result.add(id));
    }
    if (shrink) {
        edges.forEach((edge, index) => {
            if (edge.faces.length >= 2) return;
            if (mode === 'vertex') { boundary.add(edge.a); boundary.add(edge.b); }
            else if (mode === 'edge') boundary.add(index);
            else edge.faces.forEach(id => boundary.add(id));
        });
        boundary.forEach(id => result.delete(id));
        if (mode === 'vertex') {
            const incident = new Set(edges.flatMap(edge => [edge.a, edge.b]));
            for (const id of result) if (!incident.has(id)) result.delete(id);
        }
    }
    return [...result];
}

export function collectLinkedMeshSelection(data, edges, mode, selection) {
    const pending = [];
    for (const id of selection) {
        if (mode === 'vertex' && data.vertices[id]) pending.push(id);
        else if (mode === 'edge' && edges[id]) pending.push(edges[id].a, edges[id].b);
        else if (mode === 'face' && data.faces[id]) pending.push(...data.faces[id].vertices);
    }
    const neighbors = data.vertices.map(() => []);
    edges.forEach(({a,b}) => { neighbors[a].push(b); neighbors[b].push(a); });
    const visited = new Set();
    while (pending.length) {
        const id = pending.pop();
        if (visited.has(id)) continue;
        visited.add(id);
        for (const neighbor of neighbors[id]) if (!visited.has(neighbor)) pending.push(neighbor);
    }
    if (mode === 'vertex') return [...visited];
    if (mode === 'edge') return edges.flatMap((edge, index) => visited.has(edge.a) ? [index] : []);
    return data.faces.flatMap((face, index) => face.vertices.some(id => visited.has(id)) ? [index] : []);
}

export function collectEdgeLoop(data, edges, startIndex) {
    const start = edges[startIndex];
    if (!start) return [];
    const atVertex = data.vertices.map(() => []);
    edges.forEach((edge, index) => {
        atVertex[edge.a]?.push(index);
        atVertex[edge.b]?.push(index);
    });
    const selected = new Set([startIndex]);
    for (const endpoint of [start.a, start.b]) {
        let vertex = endpoint, previous = startIndex;
        while (true) {
            const incident = atVertex[vertex] || [];
            let next = -1;
            if (edges[previous].faces.length === 1) {
                const boundary = incident.filter((index) => index !== previous && edges[index].faces.length === 1);
                if (boundary.length === 1) next = boundary[0];
            } else if (incident.length === 4) {
                const sharedFaces = new Set(edges[previous].faces);
                const opposite = incident.filter((index) => index !== previous
                    && !edges[index].faces.some((face) => sharedFaces.has(face)));
                if (opposite.length === 1) next = opposite[0];
            } else if (incident.length === 2) {
                next = incident.find((index) => index !== previous) ?? -1;
            }
            if (next < 0 || selected.has(next)) break;
            selected.add(next);
            const edge = edges[next];
            vertex = edge.a === vertex ? edge.b : edge.a;
            previous = next;
        }
    }
    return [...selected];
}

export function collectFaceLoop(data, edges, startIndex) {
    const start = edges[startIndex];
    if (!start) return [];
    const byKey = new Map(edges.map((edge, index) => [edgeKey(edge.a, edge.b), index]));
    const selected = new Set();
    for (const firstFace of start.faces) {
        let faceIndex = firstFace, entryEdge = startIndex;
        while (!selected.has(faceIndex)) {
            const face = data.faces[faceIndex];
            if (!face) break;
            selected.add(faceIndex);
            if (face.vertices.length !== 4) break;
            const side = face.vertices.findIndex((a, index) =>
                edgeKey(a, face.vertices[(index + 1) % 4])
                    === edgeKey(edges[entryEdge].a, edges[entryEdge].b));
            if (side < 0) break;
            const opposite = byKey.get(edgeKey(face.vertices[(side + 2) % 4], face.vertices[(side + 3) % 4]));
            if (opposite === undefined) break;
            const nextFace = edges[opposite].faces.find((index) => index !== faceIndex);
            if (nextFace === undefined) break;
            faceIndex = nextFace;
            entryEdge = opposite;
        }
    }
    return [...selected];
}

export function shortestMeshSelectionPath(data, edges, mode, start, end) {
    if (start === end) return [start];
    const count = mode === 'face' ? data.faces.length : edges.length;
    if ((mode !== 'face' && mode !== 'edge') || start < 0 || end < 0 || start >= count || end >= count) return [];
    const neighbors = Array.from({ length: count }, () => new Map());
    const center = mode === 'face'
        ? data.faces.map((face) => face.vertices.reduce((sum, id) =>
            sum.map((value, axis) => value + data.vertices[id][axis] / face.vertices.length), [0, 0, 0]))
        : edges.map(({ a, b }) => data.vertices[a].map((value, axis) =>
            (value + data.vertices[b][axis]) * 0.5));
    const link = (a, b) => {
        const distance = Math.hypot(...center[a].map((value, axis) => value - center[b][axis]));
        const cost = Math.max(distance, 1e-6);
        neighbors[a].set(b, cost);
        neighbors[b].set(a, cost);
    };
    if (mode === 'face') {
        edges.forEach((edge) => {
            if (edge.faces.length === 2) link(edge.faces[0], edge.faces[1]);
        });
    } else {
        const incident = data.vertices.map(() => []);
        edges.forEach(({ a, b }, index) => { incident[a].push(index); incident[b].push(index); });
        incident.forEach((indices) => {
            for (let i = 0; i < indices.length; i++) {
                for (let j = i + 1; j < indices.length; j++) link(indices[i], indices[j]);
            }
        });
    }
    const distances = Array(count).fill(Infinity), previous = Array(count).fill(-1);
    const heap = [];
    const push = (index, distance) => {
        let child = heap.length;
        heap.push({ index, distance });
        while (child > 0) {
            const parent = (child - 1) >> 1;
            if (heap[parent].distance <= distance) break;
            heap[child] = heap[parent];
            child = parent;
        }
        heap[child] = { index, distance };
    };
    const pop = () => {
        const first = heap[0], last = heap.pop();
        if (heap.length) {
            let parent = 0;
            while (parent * 2 + 1 < heap.length) {
                let child = parent * 2 + 1;
                if (child + 1 < heap.length && heap[child + 1].distance < heap[child].distance) child++;
                if (last.distance <= heap[child].distance) break;
                heap[parent] = heap[child];
                parent = child;
            }
            heap[parent] = last;
        }
        return first;
    };
    distances[start] = 0;
    push(start, 0);
    while (heap.length) {
        const { index: current, distance: currentDistance } = pop();
        if (currentDistance > distances[current] + 1e-9) continue;
        if (current === end) break;
        neighbors[current].forEach((cost, neighbor) => {
            const distance = currentDistance + cost;
            if (distance < distances[neighbor] - 1e-9) {
                distances[neighbor] = distance;
                previous[neighbor] = current;
                push(neighbor, distance);
            }
        });
    }
    if (!Number.isFinite(distances[end])) return [];
    const path = [];
    for (let index = end; index >= 0; index = previous[index]) path.push(index);
    return path.reverse();
}
