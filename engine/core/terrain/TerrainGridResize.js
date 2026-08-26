const axisResolution = (value, fallback = 2) => ({
    x: Math.max(2, Math.floor(Number(value?.x) || fallback)),
    y: Math.max(2, Math.floor(Number(value?.y) || fallback)),
    z: Math.max(2, Math.floor(Number(value?.z) || fallback))
});

const gridIndex = (x, y, z, resolution) => (
    x + (resolution.x + 1) * (y + (resolution.y + 1) * z)
);

const flatDensity = (x, y, z, resolution, cellSize) => {
    const sizeX = resolution.x * cellSize;
    const sizeY = resolution.y * cellSize;
    const sizeZ = resolution.z * cellSize;
    const pointX = -sizeX * 0.5 + x * cellSize;
    const pointY = -sizeY * 0.5 + y * cellSize;
    const pointZ = -sizeZ * 0.5 + z * cellSize;
    return Math.min(
        -pointY,
        sizeX * 0.5 - Math.abs(pointX),
        sizeZ * 0.5 - Math.abs(pointZ),
        pointY + sizeY * 0.5
    );
};

/**
 * Resize a centered, uniformly-spaced density grid without resampling it.
 * Even cell counts make each offset integral, preserving every copied sample's
 * exact world coordinate. Newly exposed cells receive a flat terrain field.
 */
export function resizeUniformTerrainDensity(options = {}) {
    const sourceResolution = axisResolution(options.sourceResolution);
    const targetResolution = axisResolution(options.targetResolution);
    const cellSize = Math.max(0.0001, Number(options.cellSize) || 1);
    const source = options.source;
    const target = new Float32Array(
        (targetResolution.x + 1) * (targetResolution.y + 1) * (targetResolution.z + 1)
    );

    for (let z = 0; z <= targetResolution.z; z += 1) {
        for (let y = 0; y <= targetResolution.y; y += 1) {
            for (let x = 0; x <= targetResolution.x; x += 1) {
                target[gridIndex(x, y, z, targetResolution)] =
                    flatDensity(x, y, z, targetResolution, cellSize);
            }
        }
    }

    const offsetX = (targetResolution.x - sourceResolution.x) / 2;
    const offsetY = (targetResolution.y - sourceResolution.y) / 2;
    const offsetZ = (targetResolution.z - sourceResolution.z) / 2;
    if (!Number.isInteger(offsetX) || !Number.isInteger(offsetY) || !Number.isInteger(offsetZ)) {
        throw new Error('Uniform terrain resize requires even cell-count differences.');
    }

    // Old volume faces encode its closed boundary. Do not copy those faces into
    // the interior of an expanded volume or they would become phantom surfaces.
    for (let z = 1; z < sourceResolution.z; z += 1) {
        const targetZ = z + offsetZ;
        if (targetZ <= 0 || targetZ >= targetResolution.z) continue;
        for (let y = 1; y <= sourceResolution.y; y += 1) {
            const targetY = y + offsetY;
            if (targetY <= 0 || targetY > targetResolution.y) continue;
            for (let x = 1; x < sourceResolution.x; x += 1) {
                const targetX = x + offsetX;
                if (targetX <= 0 || targetX >= targetResolution.x) continue;
                target[gridIndex(targetX, targetY, targetZ, targetResolution)] =
                    source[gridIndex(x, y, z, sourceResolution)];
            }
        }
    }
    return target;
}
