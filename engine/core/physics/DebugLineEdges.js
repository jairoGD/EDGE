// Rapier emits one line for each triangle edge. Adjacent terrain triangles can
// therefore send the same edge twice, often in opposite directions.
export function removeDuplicateDebugEdges(vertices, colors) {
    const segmentCount = Math.floor(vertices.length / 6);
    const vertexCount = segmentCount * 2;
    const colorStride = colors?.length >= vertexCount * 4 ? 4
        : colors?.length >= vertexCount * 3 ? 3 : 0;
    const positions = new Float32Array(segmentCount * 6);
    const rgb = new Float32Array(segmentCount * 6);
    const bits = new Int32Array(vertices.buffer, vertices.byteOffset, segmentCount * 6);
    const firstByHash = new Map();
    const next = new Int32Array(segmentCount);
    let kept = 0;

    const sameColor = (left, right, reversed) => {
        if (!colorStride) return true;
        for (let endpoint = 0; endpoint < 2; endpoint++) {
            const leftOffset = (left * 2 + endpoint) * colorStride;
            const rightOffset = (right * 2 + (reversed ? 1 - endpoint : endpoint)) * colorStride;
            for (let channel = 0; channel < 3; channel++) {
                if (colors[leftOffset + channel] !== colors[rightOffset + channel]) return false;
            }
        }
        return true;
    };

    for (let segment = 0; segment < segmentCount; segment++) {
        const offset = segment * 6;
        const reverse = bits[offset] > bits[offset + 3]
            || (bits[offset] === bits[offset + 3] && bits[offset + 1] > bits[offset + 4])
            || (bits[offset] === bits[offset + 3] && bits[offset + 1] === bits[offset + 4]
                && bits[offset + 2] > bits[offset + 5]);
        let hash = 2166136261;
        for (let endpoint = 0; endpoint < 2; endpoint++) {
            const source = offset + (reverse ? 1 - endpoint : endpoint) * 3;
            for (let axis = 0; axis < 3; axis++) {
                hash = Math.imul(hash ^ bits[source + axis], 16777619);
            }
        }
        let previous = firstByHash.get(hash) || 0;
        let duplicate = false;
        while (previous) {
            const other = previous - 1;
            const otherOffset = other * 6;
            let forward = true;
            let backward = true;
            for (let axis = 0; axis < 3; axis++) {
                forward &&= bits[offset + axis] === bits[otherOffset + axis]
                    && bits[offset + 3 + axis] === bits[otherOffset + 3 + axis];
                backward &&= bits[offset + axis] === bits[otherOffset + 3 + axis]
                    && bits[offset + 3 + axis] === bits[otherOffset + axis];
            }
            if ((forward && sameColor(segment, other, false))
                || (backward && sameColor(segment, other, true))) {
                duplicate = true;
                break;
            }
            previous = next[other];
        }
        if (duplicate) continue;

        next[segment] = firstByHash.get(hash) || 0;
        firstByHash.set(hash, segment + 1);
        const target = kept * 6;
        for (let endpoint = 0; endpoint < 2; endpoint++) {
            const sourcePosition = offset + endpoint * 3;
            const sourceColor = (segment * 2 + endpoint) * colorStride;
            for (let axis = 0; axis < 3; axis++) {
                positions[target + endpoint * 3 + axis] = vertices[sourcePosition + axis];
                rgb[target + endpoint * 3 + axis] = colorStride ? colors[sourceColor + axis] : 1;
            }
        }
        kept++;
    }

    return {
        positions: positions.slice(0, kept * 6),
        colors: rgb.slice(0, kept * 6),
        vertexCount: kept * 2
    };
}
