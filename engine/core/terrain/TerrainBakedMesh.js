import {
    buildTerrainChunkGeometry,
    createTerrainChunkDescriptors,
    getTerrainChunkCenter
} from './TerrainChunkMesher.js?v=6';
import { decodeTerrainBytes, decodeTerrainDensity, encodeTerrainBytes } from './TerrainDensityCodec.js?v=2';
import { applyTerrainPaintAttribute, createTerrainPaintWeights, normalizeTerrainTextureLayers } from './TerrainTexturePaint.js?v=5';

const ATTRIBUTE_NAMES = ['position', 'normal', 'uv', 'uv1', 'uv2', 'terrainPaintWeights'];

function encodeArray(array) {
    return encodeTerrainBytes(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
}

function decodeArray(encoded, length, ArrayType) {
    const bytes = decodeTerrainBytes(encoded, length * ArrayType.BYTES_PER_ELEMENT);
    if (!bytes) throw new Error('Invalid baked terrain geometry data.');
    return new ArrayType(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

export function bakeTerrainMeshAsset(source, options = {}, THREE) {
    if (!THREE?.BufferGeometry) throw new Error('THREE is required to bake Terrain geometry.');
    if (source?.metadata?.type !== 'EDGEVoxelTerrain') throw new Error('Invalid voxel Terrain asset.');
    const resolution = source.gridResolution;
    const size = source.size;
    if (!resolution || !size) throw new Error('Terrain grid metadata is missing.');
    const sampleCount = (resolution.x + 1) * (resolution.y + 1) * (resolution.z + 1);
    const density = decodeTerrainDensity(source.density, sampleCount);
    if (!density) throw new Error('Terrain density could not be decoded.');
    const weights = source.texturePaint?.weights
        ? decodeTerrainBytes(source.texturePaint.weights, sampleCount * 4)
        : createTerrainPaintWeights(resolution);
    if (!weights) throw new Error('Terrain texture weights could not be decoded.');
    const chunkCells = Number(options.chunkCells ?? source.chunkCells) || 8;
    const isoLevel = Number(options.isoLevel ?? source.isoLevel) || 0;
    const chunks = [];
    for (const descriptor of createTerrainChunkDescriptors(resolution, chunkCells)) {
        const geometry = buildTerrainChunkGeometry(THREE, {
            density, resolution, size, isoLevel, chunk: descriptor, lodStep: 1
        });
        const position = geometry.getAttribute('position');
        if (!position?.count) { geometry.dispose(); continue; }
        applyTerrainPaintAttribute(THREE, geometry, { weights, resolution, size, chunk: descriptor });
        const attributes = {};
        for (const name of ATTRIBUTE_NAMES) {
            const attribute = geometry.getAttribute(name);
            if (attribute) attributes[name] = {
                itemSize: attribute.itemSize, count: attribute.count, data: encodeArray(attribute.array)
            };
        }
        const index = geometry.getIndex();
        const center = getTerrainChunkCenter(THREE, descriptor, resolution, size);
        chunks.push({
            descriptor, center: [center.x, center.y, center.z], attributes,
            index: index ? { count: index.count, type: index.array instanceof Uint32Array ? 'uint32' : 'uint16', data: encodeArray(index.array) } : null
        });
        geometry.dispose();
    }
    return {
        metadata: { type: 'EDGEBakedTerrain', version: 1 },
        size, gridResolution: resolution, cellSize: source.cellSize,
        texturePaint: { layers: normalizeTerrainTextureLayers(source.texturePaint?.layers) },
        chunks
    };
}

export function decodeBakedTerrainChunk(chunk, THREE) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, entry] of Object.entries(chunk.attributes || {})) {
        if (!ATTRIBUTE_NAMES.includes(name)) continue;
        const values = decodeArray(entry.data, entry.count * entry.itemSize, Float32Array);
        geometry.setAttribute(name, new THREE.BufferAttribute(values, entry.itemSize));
    }
    if (chunk.index) {
        const ArrayType = chunk.index.type === 'uint32' ? Uint32Array : Uint16Array;
        geometry.setIndex(new THREE.BufferAttribute(decodeArray(chunk.index.data, chunk.index.count, ArrayType), 1));
    }
    if (!geometry.getAttribute('position')) throw new Error('Baked Terrain chunk has no positions.');
    return geometry;
}
