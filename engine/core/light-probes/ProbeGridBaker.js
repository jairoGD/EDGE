import * as THREE from 'three';

const PI4 = Math.PI * 4;
const FACE_DIRECTIONS = [
    (x, y) => [1, y, -x],
    (x, y) => [-1, y, x],
    (x, y) => [x, 1, -y],
    (x, y) => [x, -1, y],
    (x, y) => [x, y, 1],
    (x, y) => [-x, y, -1]
];

export function projectCubePixelsToSH(faces, size) {
    const coefficients = new Float32Array(27);
    let totalWeight = 0;
    for (let face = 0; face < 6; face++) {
        const pixels = faces[face];
        for (let y = 0; y < size; y++) {
            const row = 2 * (y + 0.5) / size - 1;
            for (let x = 0; x < size; x++) {
                const col = 2 * (x + 0.5) / size - 1;
                const direction = FACE_DIRECTIONS[face](col, row);
                const lengthSquared = direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2;
                const weight = 4 / (Math.sqrt(lengthSquared) * lengthSquared);
                totalWeight += weight;
                const nx = direction[0] / Math.sqrt(lengthSquared);
                const ny = direction[1] / Math.sqrt(lengthSquared);
                const nz = direction[2] / Math.sqrt(lengthSquared);
                const basis = [
                    0.282095,
                    0.488603 * ny,
                    0.488603 * nz,
                    0.488603 * nx,
                    1.092548 * nx * ny,
                    1.092548 * ny * nz,
                    0.315392 * (3 * nz * nz - 1),
                    1.092548 * nx * nz,
                    0.546274 * (nx * nx - ny * ny)
                ];
                const pixelOffset = (y * size + x) * 4;
                for (let c = 0; c < 9; c++) {
                    for (let channel = 0; channel < 3; channel++) {
                        coefficients[c * 3 + channel] += pixels[pixelOffset + channel] / 255 * basis[c] * weight;
                    }
                }
            }
        }
    }
    const normalization = PI4 / totalWeight;
    for (let i = 0; i < coefficients.length; i++) coefficients[i] *= normalization;
    return coefficients;
}

export function createProbeGridTexture(coefficients, resolution) {
    const [nx, ny, nz] = resolution;
    const stride = nz + 2;
    const atlasDepth = stride * 9;
    const data = new Float32Array(nx * ny * atlasDepth * 4);
    for (let coefficient = 0; coefficient < 9; coefficient++) {
        for (let z = 0; z < stride; z++) {
            const probeZ = Math.min(nz - 1, Math.max(0, z - 1));
            for (let y = 0; y < ny; y++) {
                for (let x = 0; x < nx; x++) {
                    const probeIndex = x + y * nx + probeZ * nx * ny;
                    const source = probeIndex * 27 + coefficient * 3;
                    const target = ((coefficient * stride + z) * ny * nx + y * nx + x) * 4;
                    data[target] = coefficients[source];
                    data[target + 1] = coefficients[source + 1];
                    data[target + 2] = coefficients[source + 2];
                    data[target + 3] = 1;
                }
            }
        }
    }
    const texture = new THREE.Data3DTexture(data, nx, ny, atlasDepth);
    texture.format = THREE.RGBAFormat;
    texture.type = THREE.FloatType;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.ClampToEdgeWrapping;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
}

export async function bakeProbeGrid(grid, renderer, scene, onProgress = null) {
    const size = grid.cubemapSize;
    const target = new THREE.WebGLCubeRenderTarget(size, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter
    });
    const camera = new THREE.CubeCamera(grid.captureNear, grid.captureFar, target);
    const [nx, ny, nz] = grid.resolution;
    const total = nx * ny * nz;
    const result = new Float32Array(total * 27);
    const faces = Array.from({ length: 6 }, () => new Uint8Array(size * size * 4));
    const originalTarget = renderer.getRenderTarget();
    const originalAutoClear = renderer.autoClear;
    const originalShadowAutoUpdate = renderer.shadowMap?.autoUpdate;
    const originalShadowNeedsUpdate = renderer.shadowMap?.needsUpdate;
    grid.baking = true;
    try {
        renderer.autoClear = true;
        if (renderer.shadowMap) {
            renderer.shadowMap.autoUpdate = false;
            renderer.shadowMap.needsUpdate = true;
        }
        for (let z = 0; z < nz; z++) {
            for (let y = 0; y < ny; y++) {
                for (let x = 0; x < nx; x++) {
                    if (grid.invalid) throw new Error('Light Probe Grid was removed during baking.');
                    grid.getProbeWorldPosition(x, y, z, camera.position);
                    camera.update(renderer, scene);
                    for (let face = 0; face < 6; face++) {
                        renderer.readRenderTargetPixels(target, 0, 0, size, size, faces[face], face);
                    }
                    const index = x + y * nx + z * nx * ny;
                    result.set(projectCubePixelsToSH(faces, size), index * 27);
                    onProgress?.(index + 1, total);
                }
            }
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
    } finally {
        renderer.setRenderTarget(originalTarget);
        renderer.autoClear = originalAutoClear;
        if (renderer.shadowMap) {
            renderer.shadowMap.autoUpdate = originalShadowAutoUpdate;
            renderer.shadowMap.needsUpdate = originalShadowNeedsUpdate;
        }
        grid.baking = false;
        target.dispose();
    }
    return result;
}
