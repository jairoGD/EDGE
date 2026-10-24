import {
    PRINCIPLED_BSDF_NODE_ID,
    applyShaderGraphMaterialState,
    ensureMaterialShaderGraph,
    syncMaterialBaseColorNode
} from '../../shared/MaterialShaderGraph.js?v=78';
import {
    MAX_TERRAIN_TEXTURE_LAYERS,
    TERRAIN_PAINT_ATTRIBUTE,
    normalizeTerrainTextureLayers
} from './TerrainTexturePaint.js?v=5';

const GENERATED_PREFIX = 'terrain-paint-';
const WEIGHT_SOCKETS = Object.freeze(['R', 'G', 'B', 'Alpha']);
const PAINTED_SURFACE_SOCKETS = Object.freeze(['Base Color', 'Roughness', 'Normal']);
const TRIPLANAR_REGIONS = Object.freeze(['top', 'side', 'bottom']);

function getMaterialColorHex(material) {
    if (typeof material?.color === 'string') return material.color;
    if (typeof material?.color?.getHexString === 'function') return `#${material.color.getHexString()}`;
    return '#ffffff';
}

function scalarToHex(value) {
    const byte = Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 255)
        .toString(16).padStart(2, '0');
    return `#${byte}${byte}${byte}`;
}

function removeGeneratedGraphState(graph) {
    const removedIds = new Set(
        graph.nodes.filter((node) => node && String(node.id || '').startsWith(GENERATED_PREFIX))
            .map((node) => node.id)
    );
    graph.nodes = graph.nodes.filter((node) => !removedIds.has(node?.id));
    graph.links = graph.links.filter((link) => !removedIds.has(link?.from) && !removedIds.has(link?.to));
    graph.links = graph.links.filter((link) => !(
        link?.to === PRINCIPLED_BSDF_NODE_ID
        && PAINTED_SURFACE_SOCKETS.includes(link?.toSocket)
    ));
}

function getPreservedSurfaceLinks(material, graph) {
    if (Array.isArray(material.userData.terrainPaintSurfaceLinks)) {
        return material.userData.terrainPaintSurfaceLinks.map((link) => ({ ...link }));
    }
    const legacyBaseLinks = Array.isArray(material.userData.terrainPaintBaseColorLinks)
        ? material.userData.terrainPaintBaseColorLinks
        : [];
    if (legacyBaseLinks.length) {
        const otherSurfaceLinks = graph.links.filter((link) => (
            link?.to === PRINCIPLED_BSDF_NODE_ID
            && (link?.toSocket === 'Roughness' || link?.toSocket === 'Normal')
            && !String(link?.from || '').startsWith(GENERATED_PREFIX)
        ));
        return [...legacyBaseLinks, ...otherSurfaceLinks].map((link) => ({ ...link }));
    }
    return graph.links
        .filter((link) => link?.to === PRINCIPLED_BSDF_NODE_ID && PAINTED_SURFACE_SOCKETS.includes(link?.toSocket))
        .map((link) => ({ ...link }));
}

function restoreSurfaceLinks(graph, links, sockets = PAINTED_SURFACE_SOCKETS) {
    const allowed = new Set(sockets);
    links.filter((link) => allowed.has(link?.toSocket))
        .filter((link) => graph.nodes.some((node) => node?.id === link.from))
        .forEach((link) => graph.links.push({ ...link }));
}

function addRgbNode(graph, id, title, color, x, y) {
    graph.nodes.push({
        id, type: 'rgb', title, color, x, y, outputs: ['Color'], terrainPaintGenerated: true
    });
    return { nodeId: id, socket: 'Color' };
}

function addTextureNode(graph, options) {
    const id = options.id;
    graph.nodes.push({
        id,
        type: 'imageTexture',
        title: options.title,
        label: options.title,
        mapProp: options.mapProp,
        path: options.path,
        tiling: [options.tiling, options.tiling],
        offset: [0, 0],
        triplanarAxis: options.axis || '',
        triplanarBlend: options.triplanarBlend,
        x: options.x,
        y: options.y,
        outputs: ['Color', 'Alpha'],
        terrainPaintGenerated: true,
        terrainLayerId: options.layerId
    });
    graph.links.push({ from: options.mappingId, fromSocket: 'Vector', to: id, toSocket: 'Vector' });
    return { nodeId: id, socket: 'Color' };
}

function addRegionWeightNodes(graph, layerIndex, subLayers) {
    const geometryId = `${GENERATED_PREFIX}region-geometry-${layerIndex}`;
    const separateId = `${GENERATED_PREFIX}region-separate-${layerIndex}`;
    graph.nodes.push({
        id: geometryId, type: 'geometry', title: 'Terrain Surface Direction', x: -1160, y: 610,
        outputs: ['Position', 'Normal', 'True Normal', 'Tangent', 'Incoming', 'Backfacing'], terrainPaintGenerated: true
    });
    graph.nodes.push({
        id: separateId, type: 'separateXYZ', title: 'Separate Surface Axis', x: -930, y: 610,
        inputs: ['Vector'], outputs: ['X', 'Y', 'Z'], terrainPaintGenerated: true
    });
    graph.links.push({ from: geometryId, fromSocket: 'Normal', to: separateId, toSocket: 'Vector' });

    const absX = `${GENERATED_PREFIX}region-abs-${layerIndex}-x`;
    const absZ = `${GENERATED_PREFIX}region-abs-${layerIndex}-z`;
    [
        [absX, 'X', 560],
        [absZ, 'Z', 655]
    ].forEach(([id, socket, y]) => {
        graph.nodes.push({
            id, type: 'math', title: `${socket} Side Weight`, operation: 'Absolute',
            valueA: 0, valueB: 0, x: -700, y,
            inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true
        });
        graph.links.push({ from: separateId, fromSocket: socket, to: id, toSocket: 'Value A' });
    });

    const sideRaw = `${GENERATED_PREFIX}region-raw-${layerIndex}-side`;
    const topRaw = `${GENERATED_PREFIX}region-raw-${layerIndex}-top`;
    const invertY = `${GENERATED_PREFIX}region-invert-${layerIndex}-y`;
    const bottomRaw = `${GENERATED_PREFIX}region-raw-${layerIndex}-bottom`;
    graph.nodes.push(
        { id: sideRaw, type: 'math', title: 'Side Direction', operation: 'Maximum', valueA: 0, valueB: 0, x: -470, y: 610, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true },
        { id: topRaw, type: 'math', title: 'Upward Direction', operation: 'Maximum', valueA: 0, valueB: 0, x: -470, y: 500, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true },
        { id: invertY, type: 'math', title: 'Invert Vertical Direction', operation: 'Multiply', valueA: 0, valueB: -1, x: -700, y: 750, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true },
        { id: bottomRaw, type: 'math', title: 'Downward Direction', operation: 'Maximum', valueA: 0, valueB: 0, x: -470, y: 750, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true }
    );
    graph.links.push(
        { from: absX, fromSocket: 'Value', to: sideRaw, toSocket: 'Value A' },
        { from: absZ, fromSocket: 'Value', to: sideRaw, toSocket: 'Value B' },
        { from: separateId, fromSocket: 'Y', to: topRaw, toSocket: 'Value A' },
        { from: separateId, fromSocket: 'Y', to: invertY, toSocket: 'Value A' },
        { from: invertY, fromSocket: 'Value', to: bottomRaw, toSocket: 'Value A' }
    );

    const rawIds = { top: topRaw, side: sideRaw, bottom: bottomRaw };
    const sharpenedIds = {};
    TRIPLANAR_REGIONS.forEach((region, index) => {
        const id = `${GENERATED_PREFIX}region-sharp-${layerIndex}-${region}`;
        sharpenedIds[region] = id;
        graph.nodes.push({
            id, type: 'math', title: `${region} Blend Sharpness`, operation: 'Power',
            valueA: 0, valueB: subLayers[index].triplanarBlend, x: -480, y: 560 + index * 95,
            inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true
        });
        graph.links.push({ from: rawIds[region], fromSocket: 'Value', to: id, toSocket: 'Value A' });
    });
    const sumTopSide = `${GENERATED_PREFIX}region-sum-${layerIndex}-top-side`;
    const sumAll = `${GENERATED_PREFIX}region-sum-${layerIndex}-all`;
    graph.nodes.push({ id: sumTopSide, type: 'math', title: 'Top + Side Weight', operation: 'Add', valueA: 0, valueB: 0, x: -250, y: 600, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true });
    graph.nodes.push({ id: sumAll, type: 'math', title: 'Region Weight Total', operation: 'Add', valueA: 0, valueB: 0, x: -30, y: 650, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true });
    graph.links.push(
        { from: sharpenedIds.top, fromSocket: 'Value', to: sumTopSide, toSocket: 'Value A' },
        { from: sharpenedIds.side, fromSocket: 'Value', to: sumTopSide, toSocket: 'Value B' },
        { from: sumTopSide, fromSocket: 'Value', to: sumAll, toSocket: 'Value A' },
        { from: sharpenedIds.bottom, fromSocket: 'Value', to: sumAll, toSocket: 'Value B' }
    );
    const normalized = {};
    TRIPLANAR_REGIONS.forEach((region, index) => {
        const id = `${GENERATED_PREFIX}region-normalized-${layerIndex}-${region}`;
        normalized[region] = { nodeId: id, socket: 'Value' };
        graph.nodes.push({
            id, type: 'math', title: `${region} Triplanar Factor`, operation: 'Divide',
            valueA: 0, valueB: 1, x: -20, y: 560 + index * 95,
            inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'], terrainPaintGenerated: true
        });
        graph.links.push(
            { from: sharpenedIds[region], fromSocket: 'Value', to: id, toSocket: 'Value A' },
            { from: sumAll, fromSocket: 'Value', to: id, toSocket: 'Value B' }
        );
    });
    return normalized;
}

function getLayerMapPaths(layer, field) {
    if (!layer.multiTexture) return [layer[field] || ''];
    return TRIPLANAR_REGIONS.map((region, index) => {
        const subLayer = layer.subLayers.find((entry) => entry.region === region) || layer.subLayers[index] || {};
        return Object.prototype.hasOwnProperty.call(subLayer, field) ? (subLayer[field] || '') : (layer[field] || '');
    });
}

function layerHasMap(layer, field) {
    return getLayerMapPaths(layer, field).some(Boolean);
}

function addWeightedColorChain(graph, prefix, sources, factors, x, y) {
    const black = addRgbNode(graph, `${prefix}-black`, 'Blend Base', '#000000', x, y);
    let previous = black;
    sources.forEach((source, index) => {
        const id = `${prefix}-mix-${index}`;
        graph.nodes.push({
            id, type: 'mixColor', title: `Weighted Blend ${index + 1}`, mode: 'Add', factor: 1,
            colorA: '#000000', colorB: '#ffffff', x: x + 220 + index * 205, y,
            inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'], terrainPaintGenerated: true
        });
        graph.links.push(
            { from: factors[index].nodeId, fromSocket: factors[index].socket, to: id, toSocket: 'Factor' },
            { from: previous.nodeId, fromSocket: previous.socket, to: id, toSocket: 'Color A' },
            { from: source.nodeId, fromSocket: source.socket, to: id, toSocket: 'Color B' }
        );
        previous = { nodeId: id, socket: 'Color' };
    });
    return previous;
}

function addLayerMapSource(graph, layer, layerIndex, field, mappingIds, regionWeights, fallbackColor) {
    const kind = field === 'texturePath' ? 'albedo' : field === 'normalPath' ? 'normal' : 'roughness';
    const mapProp = field === 'texturePath' ? 'map' : field === 'normalPath' ? 'normalMap' : 'roughnessMap';
    const paths = getLayerMapPaths(layer, field);
    if (!layer.multiTexture) {
        if (!paths[0]) {
            return addRgbNode(graph, `${GENERATED_PREFIX}${kind}-fallback-${layerIndex}`, `${layer.name} ${kind}`, fallbackColor, -560, layerIndex * 250);
        }
        return addTextureNode(graph, {
            id: `${GENERATED_PREFIX}${kind}-${layerIndex}`,
            title: `${layer.name} ${kind}`,
            mapProp, path: paths[0], mappingId: mappingIds, tiling: layer.tiling, triplanarBlend: layer.triplanarBlend,
            x: -560, y: layerIndex * 250, layerId: layer.id
        });
    }

    const sources = TRIPLANAR_REGIONS.map((region, regionIndex) => {
        const path = paths[regionIndex];
        const subLayer = layer.subLayers[regionIndex];
        if (!path) {
            return addRgbNode(graph, `${GENERATED_PREFIX}${kind}-${layerIndex}-${region}-fallback`, `${layer.name} ${region} ${kind}`, fallbackColor, -560, layerIndex * 300 + regionIndex * 82);
        }
        return addTextureNode(graph, {
            id: `${GENERATED_PREFIX}${kind}-${layerIndex}-${region}`,
            title: `${layer.name} ${region} ${kind}`,
            mapProp, path, mappingId: mappingIds[regionIndex], tiling: subLayer.tiling,
            axis: subLayer.mapping === 'uv' ? '' : region, triplanarBlend: subLayer.triplanarBlend,
            x: -560, y: layerIndex * 300 + regionIndex * 82, layerId: layer.id
        });
    });
    return addWeightedColorChain(graph, `${GENERATED_PREFIX}${kind}-region-${layerIndex}`, sources, TRIPLANAR_REGIONS.map((region) => regionWeights[region]), 80, layerIndex * 300);
}

export function syncTerrainPaintMaterialGraph(material, layers, options = {}) {
    if (!material) return null;
    material.userData = material.userData || {};
    const normalizedLayers = normalizeTerrainTextureLayers(layers)
        .filter((layer) => layer.texturePath)
        .slice(0, MAX_TERRAIN_TEXTURE_LAYERS);
    let graph = ensureMaterialShaderGraph(material);
    const hadGeneratedNodes = graph.nodes.some((node) => String(node?.id || '').startsWith(GENERATED_PREFIX));
    const preservedLinks = getPreservedSurfaceLinks(material, graph);
    if (normalizedLayers.length && !hadGeneratedNodes && !Array.isArray(material.userData.terrainPaintSurfaceLinks)) {
        material.userData.terrainPaintSurfaceLinks = preservedLinks.map((link) => ({ ...link }));
    }
    syncMaterialBaseColorNode(material, '#ffffff');
    graph = ensureMaterialShaderGraph(material);
    removeGeneratedGraphState(graph);
    material.userData.shaderGraph = graph;

    if (!normalizedLayers.length) {
        restoreSurfaceLinks(graph, preservedLinks);
        const hasBaseColorLink = graph.links.some((link) => link?.to === PRINCIPLED_BSDF_NODE_ID && link?.toSocket === 'Base Color');
        if (!hasBaseColorLink) {
            material.userData.shaderGraph = graph;
            syncMaterialBaseColorNode(material, getMaterialColorHex(material));
            graph = ensureMaterialShaderGraph(material);
        }
        delete material.userData.terrainPaintBaseColorLinks;
        delete material.userData.terrainPaintSurfaceLinks;
        delete material.userData.terrainPaintLayers;
        material.userData.terrainPaintGraphVersion = 2;
        material.userData.terrainPaintLayerCount = 0;
        material.userData.shaderGraph = graph;
        if (options.skipApply !== true) {
            applyShaderGraphMaterialState(material, { ...options, graph, forceApply: true });
        }
        return graph;
    }

    const weightsId = `${GENERATED_PREFIX}weights`;
    graph.nodes.push({ id: weightsId, type: 'vertexColor', title: 'Terrain Paint Weights', attributeName: TERRAIN_PAINT_ATTRIBUTE, x: -1180, y: 320, outputs: ['Color', 'Alpha', 'R', 'G', 'B'], terrainPaintGenerated: true });
    const paintFactors = normalizedLayers.map((_layer, index) => ({ nodeId: weightsId, socket: WEIGHT_SOCKETS[index] }));
    const regionWeightsByLayer = new Map();
    normalizedLayers.forEach((layer, index) => {
        if (layer.multiTexture) regionWeightsByLayer.set(index, addRegionWeightNodes(graph, index, layer.subLayers));
    });
    const mappingIds = normalizedLayers.map((layer, index) => {
        if (layer.multiTexture) return layer.subLayers.map((subLayer, regionIndex) => {
            const region = TRIPLANAR_REGIONS[regionIndex];
            const id = `${GENERATED_PREFIX}mapping-${index}-${region}`;
            graph.nodes.push({ id, type: 'mapping', title: `${layer.name} ${region} Mapping`, mappingType: subLayer.mapping === 'uv' ? 'Linear / UV' : 'Triplanar', location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], x: -880, y: index * 280 + regionIndex * 82, outputs: ['Vector'], terrainPaintGenerated: true, terrainLayerId: layer.id });
            return id;
        });
        const id = `${GENERATED_PREFIX}mapping-${index}`;
        graph.nodes.push({ id, type: 'mapping', title: `${layer.name} Mapping`, mappingType: layer.mapping === 'uv' ? 'Linear / UV' : 'Triplanar', location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], x: -880, y: index * 280, outputs: ['Vector'], terrainPaintGenerated: true, terrainLayerId: layer.id });
        return id;
    });

    const albedoSources = normalizedLayers.map((layer, index) => addLayerMapSource(graph, layer, index, 'texturePath', mappingIds[index], regionWeightsByLayer.get(index), '#ffffff'));
    const baseColor = addWeightedColorChain(graph, `${GENERATED_PREFIX}albedo-layer`, albedoSources, paintFactors, 700, 80);
    graph.links.push({ from: baseColor.nodeId, fromSocket: baseColor.socket, to: PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' });

    const hasRoughnessMaps = normalizedLayers.some((layer) => layerHasMap(layer, 'roughnessPath'));
    if (hasRoughnessMaps) {
        const roughnessFallback = scalarToHex(Number.isFinite(Number(material.roughness)) ? material.roughness : 0.9);
        const roughnessSources = normalizedLayers.map((layer, index) => addLayerMapSource(graph, layer, index, 'roughnessPath', mappingIds[index], regionWeightsByLayer.get(index), roughnessFallback));
        const roughnessColor = addWeightedColorChain(graph, `${GENERATED_PREFIX}roughness-layer`, roughnessSources, paintFactors, 700, 360);
        const toValueId = `${GENERATED_PREFIX}roughness-value`;
        graph.nodes.push({ id: toValueId, type: 'rgbToBw', title: 'Terrain Roughness', x: 1650, y: 360, inputs: ['Color'], outputs: ['Value'], terrainPaintGenerated: true });
        graph.links.push({ from: roughnessColor.nodeId, fromSocket: roughnessColor.socket, to: toValueId, toSocket: 'Color' }, { from: toValueId, fromSocket: 'Value', to: PRINCIPLED_BSDF_NODE_ID, toSocket: 'Roughness' });
    } else {
        restoreSurfaceLinks(graph, preservedLinks, ['Roughness']);
    }

    const hasNormalMaps = normalizedLayers.some((layer) => layerHasMap(layer, 'normalPath'));
    if (hasNormalMaps) {
        const normalSources = normalizedLayers.map((layer, index) => addLayerMapSource(graph, layer, index, 'normalPath', mappingIds[index], regionWeightsByLayer.get(index), '#8080ff'));
        const normalColor = addWeightedColorChain(graph, `${GENERATED_PREFIX}normal-layer`, normalSources, paintFactors, 700, 640);
        const normalNodeId = `${GENERATED_PREFIX}normal-map`;
        graph.nodes.push({ id: normalNodeId, type: 'normalMap', title: 'Terrain Normal', space: 'Tangent', strength: 1, x: 1650, y: 640, inputs: ['Color', 'Strength'], outputs: ['Normal'], terrainPaintGenerated: true });
        graph.links.push({ from: normalColor.nodeId, fromSocket: normalColor.socket, to: normalNodeId, toSocket: 'Color' }, { from: normalNodeId, fromSocket: 'Normal', to: PRINCIPLED_BSDF_NODE_ID, toSocket: 'Normal' });
    } else {
        restoreSurfaceLinks(graph, preservedLinks, ['Normal']);
    }

    material.userData.shaderGraph = graph;
    material.userData.terrainPaintGraphVersion = 2;
    material.userData.terrainPaintLayerCount = normalizedLayers.length;
    material.userData.terrainPaintLayers = normalizedLayers.map((layer) => ({ ...layer, subLayers: layer.subLayers.map((subLayer) => ({ ...subLayer })) }));
    if (options.skipApply !== true) {
        applyShaderGraphMaterialState(material, { ...options, graph, forceApply: true });
    }
    return graph;
}
