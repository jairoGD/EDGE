import {
    ensureMaterialShaderColorRampStopIds,
    getMaterialShaderColorRampStopSocket,
    isMaterialShaderColorRampStopSocket
} from "./MaterialShaderColorRamp.js?v=1";
import { getMeshDepthViewBounds } from './MaterialShaderMeshDepth.js?v=1';
import { EMPTY_SHADER_OBJECT_TRANSFORM, getShaderObjectTransformMatrix } from './MaterialShaderObjectTransform.js?v=1';
import { isTriplanarMapping, TRIPLANAR_MASK_OUTPUTS, TRIPLANAR_MASK_DECLARATION } from './MaterialShaderTriplanar.js?v=2';
import { createHoldoutFragmentMask, HOLDOUT_DEPTH_UNIFORM, resolveShaderGraphHoldoutSurface } from './MaterialShaderHoldout.js?v=1';

export const MATERIAL_OUTPUT_NODE_ID = 'material-output';
export const PRINCIPLED_BSDF_NODE_ID = 'principled-bsdf';

export const MATERIAL_OUTPUT_INPUTS = Object.freeze([
    'Surface',
    'Vertex Offset',
    'Outline'
]);

const MATERIAL_OUTPUT_LEGACY_INPUTS = Object.freeze([
    'Base Color',
    'Normal',
    'AO',
    'Roughness',
    'Metalness',
    'Emissive',
    'Alpha',
    'Displacement'
]);

export const MATERIAL_OUTPUT_DEFAULTS = Object.freeze({
    baseColor: Object.freeze({ kind: 'color', value: Object.freeze({ r: 1, g: 1, b: 1 }) }),
    emissive: Object.freeze({ kind: 'color', value: Object.freeze({ r: 0, g: 0, b: 0 }) }),
    roughness: Object.freeze({ kind: 'float', value: 1 }),
    metalness: Object.freeze({ kind: 'float', value: 0 }),
    alpha: Object.freeze({ kind: 'float', value: 1 })
});

const MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS = 8;
const MAX_SHADER_GRAPH_GPU_NOISE_OCTAVES = 6;
export const MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES = 256;
const MATERIAL_SHADER_GRAPH_WATER_RIPPLE_SCALAR_INPUTS = Object.freeze([
    Object.freeze({ socket: 'Total Limit', key: 'totalLimit', fallback: 100, min: 1, max: MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, integer: true }),
    Object.freeze({ socket: 'Radius', key: 'radius', fallback: 3, min: 0.0001 }),
    Object.freeze({ socket: 'Strength', key: 'strength', fallback: 0.2, min: 0 }),
    Object.freeze({ socket: 'Wave Frequency', key: 'frequency', fallback: 2, min: 0.0001 }),
    Object.freeze({ socket: 'Speed', key: 'speed', fallback: 2, min: 0.0001 }),
    Object.freeze({ socket: 'Falloff', key: 'falloff', fallback: 2, min: 0.0001 }),
    Object.freeze({ socket: 'Fade In', key: 'fadeInDuration', fallback: 0.08, min: 0.0001 }),
    Object.freeze({ socket: 'Fade Out', key: 'fadeOutDuration', fallback: 1, min: 0.0001 }),
    Object.freeze({ socket: 'Size Influence', key: 'sizeInfluence', fallback: 1, min: 0 }),
    Object.freeze({ socket: 'Contact Distance', key: 'contactDistance', fallback: 0.15, min: 0 }),
    Object.freeze({ socket: 'Move Threshold', key: 'movementThreshold', fallback: 0.1, min: 0 }),
    Object.freeze({ socket: 'Emission Frequency', key: 'emitFrequency', fallback: 5, min: 0 })
]);
const MATERIAL_SHADER_GRAPH_VEC4_ARRAY8_LENGTH = 8;
const MATERIAL_SHADER_GRAPH_GPU_BACKEND_RUNTIME_VERSION = 28;
const MATERIAL_SHADER_GRAPH_OBJECT_DATA_CACHE_BY_ENGINE = new WeakMap();
const MATERIAL_SHADER_GRAPH_OBJECT_RADIUS_CACHE = new WeakMap();
const MATERIAL_SHADER_GRAPH_SHADOW_SOURCE_MATERIALS = new WeakMap();

export const MATERIAL_SHADER_GRAPH_RUNTIME_USERDATA_KEYS = Object.freeze([
    '_edgeAlphaMapUsesAlpha',
    '_shaderGraphGpuBackend',
    '_shaderGraphGpuProgram',
    '_compiledShaderGraphGpuShader',
    '_shaderGraphGpuAddedUseUv',
    '_shaderGraphGpuSuppressedMap',
    '_shaderGraphGpuSuppressedVertexColors',
    '_shaderGraphObjectDataState',
    '_shaderGraphWaterRippleState',
    '_shaderGraphWaterRippleTime'
]);

const MATERIAL_SHADER_GRAPH_APPLY_REVISION_USERDATA_KEY = '_shaderGraphApplyRevision';
const MATERIAL_SHADER_TRANSPARENCY_MODES = Object.freeze(['blended', 'dithered', 'cutout']);

const MATERIAL_OUTPUT_VALUE_SOCKETS = Object.freeze({
    baseColor: 'Base Color',
    normal: 'Normal',
    ao: 'AO',
    roughness: 'Roughness',
    metalness: 'Metalness',
    emissive: 'Emissive',
    alpha: 'Alpha'
});

const MATERIAL_SURFACE_OUTPUT_KEYS = Object.freeze([
    'baseColor',
    'normal',
    'ao',
    'roughness',
    'metalness',
    'emissive',
    'alpha'
]);

const PRINCIPLED_BSDF_OUTPUT_SPECS = Object.freeze({
    baseColor: Object.freeze({ socket: 'Base Color', fallbackKind: 'color', fallbackValue: '#ffffff', uniformKey: 'baseColor', glslType: 'vec3' }),
    normal: Object.freeze({ socket: 'Normal', fallbackKind: null, fallbackValue: null, uniformKey: null, glslType: null }),
    ao: Object.freeze({ socket: 'AO', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'ao', glslType: 'float' }),
    roughness: Object.freeze({ socket: 'Roughness', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'roughness', glslType: 'float' }),
    metalness: Object.freeze({ socket: 'Metallic', fallbackKind: 'float', fallbackValue: 0, uniformKey: 'metallic', glslType: 'float' }),
    emissive: Object.freeze({ socket: 'Emission', fallbackKind: 'color', fallbackValue: '#000000', uniformKey: 'emission', glslType: 'vec3' }),
    alpha: Object.freeze({ socket: 'Alpha', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'alpha', glslType: 'float' })
});

const OPTICS_BSDF_OUTPUT_SPECS = Object.freeze({
    baseColor: Object.freeze({ socket: 'Base Color', fallbackKind: 'color', fallbackValue: '#ffffff', uniformKey: 'baseColor', glslType: 'vec3' }),
    normal: Object.freeze({ socket: 'Normal', fallbackKind: null, fallbackValue: null, uniformKey: null, glslType: null }),
    ao: Object.freeze({ socket: 'AO', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'ao', glslType: 'float' }),
    roughness: Object.freeze({ socket: 'Roughness', fallbackKind: 'float', fallbackValue: 0.1, uniformKey: 'roughness', glslType: 'float' }),
    metalness: Object.freeze({ socket: 'Metallic', fallbackKind: 'float', fallbackValue: 0, uniformKey: null, glslType: 'float' }),
    emissive: Object.freeze({ socket: 'Emission', fallbackKind: 'color', fallbackValue: '#000000', uniformKey: null, glslType: 'vec3' }),
    alpha: Object.freeze({ socket: 'Alpha', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'alpha', glslType: 'float' })
});

const SUBSURFACE_BSDF_OUTPUT_SPECS = Object.freeze({
    baseColor: Object.freeze({ socket: 'Base Color', fallbackKind: 'color', fallbackValue: '#ffffff', uniformKey: 'baseColor', glslType: 'vec3' }),
    normal: Object.freeze({ socket: 'Normal', fallbackKind: null, fallbackValue: null, uniformKey: null, glslType: null }),
    ao: Object.freeze({ socket: 'AO', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'ao', glslType: 'float' }),
    roughness: Object.freeze({ socket: 'Roughness', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'roughness', glslType: 'float' }),
    metalness: Object.freeze({ socket: 'Metallic', fallbackKind: 'float', fallbackValue: 0, uniformKey: null, glslType: 'float' }),
    emissive: Object.freeze({ socket: 'Emission', fallbackKind: 'color', fallbackValue: '#000000', uniformKey: 'emission', glslType: 'vec3' }),
    alpha: Object.freeze({ socket: 'Alpha', fallbackKind: 'float', fallbackValue: 1, uniformKey: 'alpha', glslType: 'float' })
});

export const MATERIAL_MAP_NODE_SPECS = Object.freeze({
    map: Object.freeze({ label: 'Albedo', inputSocket: 'Base Color', principledInputSocket: 'Base Color', outputSocket: 'Color', x: 260, y: 120 }),
    normalMap: Object.freeze({ label: 'Normal', inputSocket: 'Normal', principledInputSocket: 'Normal', outputSocket: 'Color', x: 260, y: 230 }),
    aoMap: Object.freeze({ label: 'AO', inputSocket: 'AO', principledInputSocket: 'AO', outputSocket: 'Color', x: 260, y: 340 }),
    roughnessMap: Object.freeze({ label: 'Roughness', inputSocket: 'Roughness', principledInputSocket: 'Roughness', outputSocket: 'Color', x: 260, y: 450 }),
    metalnessMap: Object.freeze({ label: 'Metalness', inputSocket: 'Metalness', principledInputSocket: 'Metallic', outputSocket: 'Color', x: 260, y: 560 }),
    emissiveMap: Object.freeze({ label: 'Emissive', inputSocket: 'Emissive', principledInputSocket: 'Emission', outputSocket: 'Color', x: 260, y: 670 }),
    alphaMap: Object.freeze({ label: 'Alpha', inputSocket: 'Alpha', principledInputSocket: 'Alpha', outputSocket: 'Alpha', x: 260, y: 780 }),
    bumpMap: Object.freeze({ label: 'Bump', inputSocket: 'Normal', principledInputSocket: 'Normal', outputSocket: 'Color', x: 260, y: 890 })
});

export function createDefaultMaterialShaderGraph() {
    return {
        version: 1,
        nodes: [
            {
                id: MATERIAL_OUTPUT_NODE_ID,
                type: 'output',
                title: 'Material Output',
                x: 620,
                y: 220,
                inputs: [...MATERIAL_OUTPUT_INPUTS]
            }
        ],
        links: []
    };
}

export function cloneMaterialShaderGraph(source) {
    if (!source || typeof source !== 'object') return createDefaultMaterialShaderGraph();
    try {
        const cloned = JSON.parse(JSON.stringify(source));
        if (!Array.isArray(cloned.nodes)) cloned.nodes = [];
        if (!Array.isArray(cloned.links)) cloned.links = [];
        cloned.version = Number(cloned.version) || 1;
        ensureMaterialOutputNode(cloned);
        return cloned;
    } catch (_error) {
        return createDefaultMaterialShaderGraph();
    }
}

export function clearMaterialShaderGraphRuntimeUserData(target) {
    const userData = target && target.userData ? target.userData : target;
    if (!userData || typeof userData !== 'object') return false;
    const rippleState = userData._shaderGraphWaterRippleState;
    if (rippleState && rippleState.nodes) {
        Object.values(rippleState.nodes).forEach((nodeState) => {
            if (nodeState && nodeState.dataTexture && typeof nodeState.dataTexture.dispose === 'function') {
                nodeState.dataTexture.dispose();
            }
        });
    }
    let changed = false;
    MATERIAL_SHADER_GRAPH_RUNTIME_USERDATA_KEYS.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(userData, key)) {
            delete userData[key];
            changed = true;
        }
    });
    return changed;
}

function getMaterialShaderGraphApplyRevision(material) {
    const userData = material && material.userData;
    return Number(userData && userData[MATERIAL_SHADER_GRAPH_APPLY_REVISION_USERDATA_KEY]) || 0;
}

function beginMaterialShaderGraphApplyRevision(material, forcedRevision = null) {
    if (!material) return 0;
    material.userData = material.userData || {};
    if (Number.isFinite(Number(forcedRevision)) && Number(forcedRevision) > 0) {
        material.userData[MATERIAL_SHADER_GRAPH_APPLY_REVISION_USERDATA_KEY] = Number(forcedRevision);
        return Number(forcedRevision);
    }
    const nextRevision = getMaterialShaderGraphApplyRevision(material) + 1;
    material.userData[MATERIAL_SHADER_GRAPH_APPLY_REVISION_USERDATA_KEY] = nextRevision;
    return nextRevision;
}

function isMaterialShaderGraphApplyRevisionCurrent(material, revision) {
    if (!material) return false;
    const expectedRevision = Number(revision);
    if (!Number.isFinite(expectedRevision) || expectedRevision <= 0) return true;
    return getMaterialShaderGraphApplyRevision(material) === expectedRevision;
}

export function ensureMaterialOutputNode(graph) {
    if (!graph || typeof graph !== 'object') return createDefaultMaterialShaderGraph();
    graph.nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    graph.links = Array.isArray(graph.links) ? graph.links : [];
    let outputNode = graph.nodes.find((node) => node && node.id === MATERIAL_OUTPUT_NODE_ID);
    if (!outputNode) {
        outputNode = createDefaultMaterialShaderGraph().nodes[0];
        graph.nodes.push(outputNode);
    }
    outputNode.type = 'output';
    outputNode.title = 'Material Output';
    outputNode.inputs = [...MATERIAL_OUTPUT_INPUTS];
    outputNode.x = Number.isFinite(Number(outputNode.x)) ? Number(outputNode.x) : 620;
    outputNode.y = Number.isFinite(Number(outputNode.y)) ? Number(outputNode.y) : 220;
    return graph;
}

export function ensureMaterialShaderGraph(material) {
    if (!material) return createDefaultMaterialShaderGraph();
    material.userData = material.userData || {};
    material.userData.shaderGraph = cloneMaterialShaderGraph(material.userData.shaderGraph);
    return material.userData.shaderGraph;
}

export function getMaterialShaderGraphOpticsCaptureSettings(graph) {
    const clonedGraph = cloneMaterialShaderGraph(graph);
    const settings = {
        usesSceneCapture: false,
        usesCubeCapture: false,
        usesPlanarCapture: false,
        usesRefraction: false,
        resolution: 128,
        updateMode: 1
    };

    const nodes = Array.isArray(clonedGraph.nodes) ? clonedGraph.nodes : [];
    nodes.forEach((node) => {
        if (!node || normalizeShaderNodeType(node.type) !== 'opticsBsdf') return;
        const reflectionLinked = isShaderGraphNodeInputLinked(clonedGraph, node.id, 'Reflection');
        const refractionLinked = isShaderGraphNodeInputLinked(clonedGraph, node.id, 'Refraction');
        const reflectionStrength = reflectionLinked ? 1 : clamp01(node.reflection, 0);
        const refractionStrength = refractionLinked ? 1 : clamp01(node.refraction, 0);
        if (refractionStrength > 0.0001) settings.usesRefraction = true;
        if (Math.max(reflectionStrength, refractionStrength) <= 0.0001) return;

        const source = normalizeOpticsSourceMode(node.source);
        if (source !== 'Scene Capture') return;

        settings.usesSceneCapture = true;
        if (refractionStrength > 0.0001 || (reflectionStrength > 0.0001 && normalizeOpticsReflectionMode(node.reflectionMode) === 'Local')) {
            settings.usesCubeCapture = true;
        }
        if (reflectionStrength > 0.0001 && normalizeOpticsReflectionMode(node.reflectionMode) === 'Planar') {
            settings.usesPlanarCapture = true;
        }
        settings.resolution = Math.max(settings.resolution, normalizeOpticsSceneResolution(node.sceneResolution));
        settings.updateMode = Math.min(settings.updateMode, normalizeOpticsSceneUpdateModeValue(node.sceneUpdateMode));
    });

    return settings;
}

export function getMaterialImageTextureNodeId(mapProp) {
    return `image-texture-${String(mapProp || '').trim()}`;
}

function getMaterialBumpNodeId(mapProp) {
    return `bump-node-${String(mapProp || 'bumpMap').trim()}`;
}

export const MATERIAL_BASE_COLOR_NODE_ID = 'base-color-rgb';
export const MATERIAL_EMISSIVE_COLOR_NODE_ID = 'emissive-color-rgb';

const MATERIAL_VALUE_NODE_SPECS = Object.freeze({
    roughness: Object.freeze({ id: 'material-value-roughness', label: 'Roughness', inputSocket: 'Roughness', principledInputSocket: 'Roughness', x: 260, y: 450, fallback: 1 }),
    metalness: Object.freeze({ id: 'material-value-metalness', label: 'Metalness', inputSocket: 'Metalness', principledInputSocket: 'Metallic', x: 260, y: 560, fallback: 0 }),
    alpha: Object.freeze({ id: 'material-value-alpha', label: 'Alpha', inputSocket: 'Alpha', principledInputSocket: 'Alpha', x: 260, y: 780, fallback: 1 })
});

function getMaterialValueNodeSpec(outputKey) {
    return MATERIAL_VALUE_NODE_SPECS[String(outputKey || '').trim()] || null;
}

function getPrincipledOutputSpec(outputKey) {
    return PRINCIPLED_BSDF_OUTPUT_SPECS[String(outputKey || '').trim()] || null;
}

function getOpticsBsdfOutputSpec(outputKey) {
    return OPTICS_BSDF_OUTPUT_SPECS[String(outputKey || '').trim()] || null;
}

function getSubsurfaceBsdfOutputSpec(outputKey) {
    return SUBSURFACE_BSDF_OUTPUT_SPECS[String(outputKey || '').trim()] || null;
}

function normalizePrincipledShadingModel(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'principled' || normalized === 'standard' || normalized === 'pbr' || normalized === 'lit') return 'pbr';
    if (normalized === 'phong') return 'phong';
    if (normalized === 'lambert') return 'lambert';
    if (normalized === 'toon') return 'toon';
    return 'pbr';
}

function getPrincipledSurfaceMode(value) {
    const model = normalizePrincipledShadingModel(value);
    return model === 'pbr' ? 'lit' : model;
}

function getPhongRoughnessFromShininess(value) {
    const shininess = Math.max(1, Math.min(120, Number(value) || 30));
    return Math.max(0.05, 1 - (shininess / 120));
}

function createPrincipledBsdfNode() {
    return {
        id: PRINCIPLED_BSDF_NODE_ID,
        type: 'principledBsdf',
        title: 'Principled BSDF',
        x: 300,
        y: 160,
        inputs: ['Base Color', 'Metallic', 'Roughness', 'Specular', 'Shininess', 'Shadow Threshold', 'Normal', 'Emission', 'Alpha', 'AO'],
        outputs: ['BSDF'],
        shadingModel: 'pbr',
        baseColor: '#ffffff',
        metallic: 0,
        roughness: 1,
        specular: 0.5,
        shininess: 30,
        shadowThreshold: 0.7,
        ior: 1.5,
        emission: '#000000',
        alpha: 1,
        transparencyMode: 'blended',
        transparencyOverlap: true,
        alphaThreshold: 0.5,
        ao: 1
    };
}

function normalizeMaterialShaderTransparencyMode(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'dethered') return 'dithered';
    if (MATERIAL_SHADER_TRANSPARENCY_MODES.includes(normalized)) return normalized;
    return 'blended';
}

function ensurePrincipledBsdfNode(graph) {
    if (!graph || typeof graph !== 'object') return null;
    graph.nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    let node = graph.nodes.find((entry) => entry && entry.id === PRINCIPLED_BSDF_NODE_ID);
    if (!node) {
        node = createPrincipledBsdfNode();
        graph.nodes.push(node);
        return node;
    }
    const defaults = createPrincipledBsdfNode();
    Object.assign(node, {
        type: 'principledBsdf',
        title: 'Principled BSDF',
        inputs: [...defaults.inputs],
        outputs: [...defaults.outputs],
        x: Number.isFinite(Number(node.x)) ? Number(node.x) : defaults.x,
        y: Number.isFinite(Number(node.y)) ? Number(node.y) : defaults.y,
        shadingModel: normalizePrincipledShadingModel(node.shadingModel || defaults.shadingModel),
        baseColor: typeof node.baseColor === 'string' ? node.baseColor : defaults.baseColor,
        metallic: Number.isFinite(Number(node.metallic)) ? Number(node.metallic) : defaults.metallic,
        roughness: Number.isFinite(Number(node.roughness)) ? Number(node.roughness) : defaults.roughness,
        specular: Number.isFinite(Number(node.specular)) ? Number(node.specular) : defaults.specular,
        shininess: Number.isFinite(Number(node.shininess)) ? Number(node.shininess) : defaults.shininess,
        shadowThreshold: Number.isFinite(Number(node.shadowThreshold)) ? Number(node.shadowThreshold) : defaults.shadowThreshold,
        ior: Number.isFinite(Number(node.ior)) ? Number(node.ior) : defaults.ior,
        emission: typeof node.emission === 'string' ? node.emission : defaults.emission,
        alpha: Number.isFinite(Number(node.alpha)) ? Number(node.alpha) : defaults.alpha,
        transparencyMode: normalizeMaterialShaderTransparencyMode(node.transparencyMode || defaults.transparencyMode),
        transparencyOverlap: node.transparencyOverlap !== false,
        alphaThreshold: clamp01(node.alphaThreshold, defaults.alphaThreshold),
        ao: Number.isFinite(Number(node.ao)) ? Number(node.ao) : defaults.ao
    });
    return node;
}

function ensurePrincipledSurfaceOutputLink(graph, principledNodeId = PRINCIPLED_BSDF_NODE_ID) {
    if (!graph || typeof graph !== 'object') return;
    graph.links = Array.isArray(graph.links) ? graph.links : [];
    const hasLink = graph.links.some((link) => (
        link
        && link.from === principledNodeId
        && link.fromSocket === 'BSDF'
        && link.to === MATERIAL_OUTPUT_NODE_ID
        && link.toSocket === 'Surface'
    ));
    if (!hasLink) {
        graph.links.push({
            from: principledNodeId,
            fromSocket: 'BSDF',
            to: MATERIAL_OUTPUT_NODE_ID,
            toSocket: 'Surface'
        });
    }
}

function removeLinksToNodeSocket(graph, nodeId, socketName) {
    if (!graph || !Array.isArray(graph.links)) return;
    graph.links = graph.links.filter((link) => !(link && link.to === nodeId && link.toSocket === socketName));
}

export function syncMaterialBaseColorNode(material, colorValue) {
    if (!material) return null;
    const color = parseColorValue(colorValue, '#ffffff');
    if (!color) return ensureMaterialShaderGraph(material);

    const graph = ensureMaterialShaderGraph(material);
    ensureMaterialOutputNode(graph);
    ensurePrincipledBsdfNode(graph);
    ensurePrincipledSurfaceOutputLink(graph);

    graph.links = Array.isArray(graph.links)
        ? graph.links.filter((link) => {
            if (!link) return false;
            if (link.to === PRINCIPLED_BSDF_NODE_ID && link.toSocket === 'Base Color') return false;
            return !(link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Base Color');
        })
        : [];

    const existingIndex = graph.nodes.findIndex((node) => node && node.id === MATERIAL_BASE_COLOR_NODE_ID);
    const node = {
        id: MATERIAL_BASE_COLOR_NODE_ID,
        type: 'rgb',
        title: 'RGB',
        label: 'Base Color',
        color: color.hex || colorToHex(color),
        x: 260,
        y: 90,
        outputs: ['Color']
    };

    if (existingIndex >= 0) {
        graph.nodes[existingIndex] = {
            ...graph.nodes[existingIndex],
            ...node,
            x: Number.isFinite(Number(graph.nodes[existingIndex].x)) ? Number(graph.nodes[existingIndex].x) : node.x,
            y: Number.isFinite(Number(graph.nodes[existingIndex].y)) ? Number(graph.nodes[existingIndex].y) : node.y
        };
    } else {
        graph.nodes.push(node);
    }

    graph.links.push({
        from: MATERIAL_BASE_COLOR_NODE_ID,
        fromSocket: 'Color',
        to: PRINCIPLED_BSDF_NODE_ID,
        toSocket: 'Base Color'
    });

    return graph;
}

export function syncMaterialEmissiveColorNode(material, colorValue) {
    if (!material) return null;
    const color = parseColorValue(colorValue, '#000000');
    if (!color) return ensureMaterialShaderGraph(material);

    const graph = ensureMaterialShaderGraph(material);
    ensureMaterialOutputNode(graph);
    ensurePrincipledBsdfNode(graph);
    ensurePrincipledSurfaceOutputLink(graph);

    graph.links = Array.isArray(graph.links)
        ? graph.links.filter((link) => {
            if (!link) return false;
            if (link.to === PRINCIPLED_BSDF_NODE_ID && link.toSocket === 'Emission') return false;
            return !(link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Emissive');
        })
        : [];

    const existingIndex = graph.nodes.findIndex((node) => node && node.id === MATERIAL_EMISSIVE_COLOR_NODE_ID);
    const node = {
        id: MATERIAL_EMISSIVE_COLOR_NODE_ID,
        type: 'rgb',
        title: 'RGB',
        label: 'Emissive',
        color: color.hex || colorToHex(color),
        x: 260,
        y: 670,
        outputs: ['Color']
    };

    if (existingIndex >= 0) {
        graph.nodes[existingIndex] = {
            ...graph.nodes[existingIndex],
            ...node,
            x: Number.isFinite(Number(graph.nodes[existingIndex].x)) ? Number(graph.nodes[existingIndex].x) : node.x,
            y: Number.isFinite(Number(graph.nodes[existingIndex].y)) ? Number(graph.nodes[existingIndex].y) : node.y
        };
    } else {
        graph.nodes.push(node);
    }

    graph.links.push({
        from: MATERIAL_EMISSIVE_COLOR_NODE_ID,
        fromSocket: 'Color',
        to: PRINCIPLED_BSDF_NODE_ID,
        toSocket: 'Emission'
    });

    return graph;
}

export function syncMaterialValueNode(material, outputKey, value) {
    const spec = getMaterialValueNodeSpec(outputKey);
    if (!material || !spec) return null;
    const numericValue = Number(value);
    const safeValue = clamp01(Number.isFinite(numericValue) ? numericValue : spec.fallback, spec.fallback);

    const graph = ensureMaterialShaderGraph(material);
    ensureMaterialOutputNode(graph);
    ensurePrincipledBsdfNode(graph);
    ensurePrincipledSurfaceOutputLink(graph);

    graph.links = Array.isArray(graph.links)
        ? graph.links.filter((link) => {
            if (!link) return false;
            if (link.from === spec.id) return false;
            if (link.to === PRINCIPLED_BSDF_NODE_ID && link.toSocket === spec.principledInputSocket) return false;
            return !(link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === spec.inputSocket);
        })
        : [];

    const existingIndex = graph.nodes.findIndex((node) => node && node.id === spec.id);
    const node = {
        id: spec.id,
        type: 'value',
        title: 'Value',
        label: spec.label,
        value: safeValue,
        x: spec.x,
        y: spec.y,
        outputs: ['Value']
    };

    if (existingIndex >= 0) {
        graph.nodes[existingIndex] = {
            ...graph.nodes[existingIndex],
            ...node,
            x: Number.isFinite(Number(graph.nodes[existingIndex].x)) ? Number(graph.nodes[existingIndex].x) : node.x,
            y: Number.isFinite(Number(graph.nodes[existingIndex].y)) ? Number(graph.nodes[existingIndex].y) : node.y
        };
    } else {
        graph.nodes.push(node);
    }

    graph.links.push({
        from: spec.id,
        fromSocket: 'Value',
        to: PRINCIPLED_BSDF_NODE_ID,
        toSocket: spec.principledInputSocket
    });

    return graph;
}

export function syncMaterialTextureNode(material, mapProp, texturePath) {
    const spec = MATERIAL_MAP_NODE_SPECS[mapProp];
    if (!material || !spec) return null;

    const graph = ensureMaterialShaderGraph(material);
    ensureMaterialOutputNode(graph);
    ensurePrincipledBsdfNode(graph);
    ensurePrincipledSurfaceOutputLink(graph);

    const nodeId = getMaterialImageTextureNodeId(mapProp);
    const generatedBumpNodeId = mapProp === 'bumpMap' ? getMaterialBumpNodeId(mapProp) : '';
    graph.links = graph.links.filter((link) => {
        if (!link) return false;
        if (link.from === nodeId) return false;
        if (generatedBumpNodeId && (link.from === generatedBumpNodeId || link.to === generatedBumpNodeId)) return false;
        if (link.to === PRINCIPLED_BSDF_NODE_ID && link.toSocket === spec.principledInputSocket) return false;
        return !(link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === spec.inputSocket);
    });

    const normalizedTexturePath = typeof texturePath === 'string' ? texturePath.replace(/\\/g, '/').trim() : '';
    const existingIndex = graph.nodes.findIndex((node) => node && node.id === nodeId);
    const existingBumpIndex = generatedBumpNodeId
        ? graph.nodes.findIndex((node) => node && node.id === generatedBumpNodeId)
        : -1;

    if (!normalizedTexturePath) {
        if (existingIndex >= 0) graph.nodes.splice(existingIndex, 1);
        const nextBumpIndex = generatedBumpNodeId
            ? graph.nodes.findIndex((node) => node && node.id === generatedBumpNodeId)
            : -1;
        if (nextBumpIndex >= 0) graph.nodes.splice(nextBumpIndex, 1);
        return graph;
    }

    const node = {
        id: nodeId,
        type: 'imageTexture',
        title: 'Image Texture',
        label: spec.label,
        mapProp,
        path: normalizedTexturePath,
        x: spec.x,
        y: spec.y,
        outputs: ['Color', 'Alpha']
    };

    if (existingIndex >= 0) {
        graph.nodes[existingIndex] = {
            ...graph.nodes[existingIndex],
            ...node,
            x: Number.isFinite(Number(graph.nodes[existingIndex].x)) ? Number(graph.nodes[existingIndex].x) : node.x,
            y: Number.isFinite(Number(graph.nodes[existingIndex].y)) ? Number(graph.nodes[existingIndex].y) : node.y
        };
    } else {
        graph.nodes.push(node);
    }

    if (mapProp === 'bumpMap') {
        const bumpScale = Number(material.bumpScale);
        const bumpNode = {
            id: generatedBumpNodeId,
            type: 'bump',
            title: 'Bump',
            label: spec.label,
            strength: Number.isFinite(bumpScale) ? Math.max(0, bumpScale) : 1,
            distance: 1,
            x: spec.x + 260,
            y: spec.y,
            inputs: ['Height', 'Strength', 'Distance', 'Normal'],
            outputs: ['Normal']
        };
        if (existingBumpIndex >= 0) {
            graph.nodes[existingBumpIndex] = {
                ...graph.nodes[existingBumpIndex],
                ...bumpNode,
                x: Number.isFinite(Number(graph.nodes[existingBumpIndex].x)) ? Number(graph.nodes[existingBumpIndex].x) : bumpNode.x,
                y: Number.isFinite(Number(graph.nodes[existingBumpIndex].y)) ? Number(graph.nodes[existingBumpIndex].y) : bumpNode.y
            };
        } else {
            graph.nodes.push(bumpNode);
        }
        graph.links.push({
            from: nodeId,
            fromSocket: spec.outputSocket,
            to: generatedBumpNodeId,
            toSocket: 'Height'
        });
        graph.links.push({
            from: generatedBumpNodeId,
            fromSocket: 'Normal',
            to: PRINCIPLED_BSDF_NODE_ID,
            toSocket: spec.principledInputSocket
        });
    } else {
        graph.links.push({
            from: nodeId,
            fromSocket: spec.outputSocket,
            to: PRINCIPLED_BSDF_NODE_ID,
            toSocket: spec.principledInputSocket
        });
    }

    return graph;
}

export function syncMaterialStandardTextureNodes(material) {
    if (!material || !material.userData) return null;
    const standardTexturePaths = material.userData.standardTexturePaths || {};
    Object.keys(MATERIAL_MAP_NODE_SPECS).forEach((mapProp) => {
        const path = typeof standardTexturePaths[mapProp] === 'string'
            ? standardTexturePaths[mapProp]
            : '';
        syncMaterialTextureNode(material, mapProp, path);
    });
    return ensureMaterialShaderGraph(material);
}

export function createMaterialShaderGraphFromTexturePaths(texturePaths = {}, options = {}) {
    const material = { userData: {} };
    ensureMaterialShaderGraph(material);

    const normalizedTexturePaths = {};
    Object.keys(MATERIAL_MAP_NODE_SPECS).forEach((mapProp) => {
        const path = normalizeTexturePath(texturePaths[mapProp]);
        if (!path) return;
        normalizedTexturePaths[mapProp] = path;
        syncMaterialTextureNode(material, mapProp, path);
    });

    if (!normalizedTexturePaths.map && options.baseColor !== undefined) {
        syncMaterialBaseColorNode(material, options.baseColor);
    }
    if (!normalizedTexturePaths.emissiveMap && options.emissive !== undefined) {
        syncMaterialEmissiveColorNode(material, options.emissive);
    }
    if (!normalizedTexturePaths.roughnessMap && options.roughness !== undefined) {
        syncMaterialValueNode(material, 'roughness', options.roughness);
    }
    if (!normalizedTexturePaths.metalnessMap && options.metalness !== undefined) {
        syncMaterialValueNode(material, 'metalness', options.metalness);
    }
    if (!normalizedTexturePaths.alphaMap && options.alpha !== undefined) {
        syncMaterialValueNode(material, 'alpha', options.alpha);
    }
    const graph = ensureMaterialShaderGraph(material);
    const principledNode = ensurePrincipledBsdfNode(graph);
    if (principledNode) {
        principledNode.transparencyMode = normalizeMaterialShaderTransparencyMode(options.transparencyMode);
        principledNode.alphaThreshold = clamp01(options.alphaThreshold, 0.5);
    }

    return cloneMaterialShaderGraph(material.userData.shaderGraph);
}

function normalizeTexturePath(value) {
    return typeof value === 'string' ? value.replace(/\\/g, '/').trim() : '';
}

function findMaterialMapPropForOutputLink(link, sourceNode) {
    if (!link || link.to !== MATERIAL_OUTPUT_NODE_ID) return null;
    const nodeMapProp = sourceNode && typeof sourceNode.mapProp === 'string'
        ? sourceNode.mapProp
        : '';
    if (nodeMapProp && MATERIAL_MAP_NODE_SPECS[nodeMapProp]) {
        const spec = MATERIAL_MAP_NODE_SPECS[nodeMapProp];
        if (spec.inputSocket === link.toSocket) return nodeMapProp;
    }
    const entries = Object.entries(MATERIAL_MAP_NODE_SPECS);
    const exact = entries.find(([_mapProp, spec]) => (
        spec.inputSocket === link.toSocket
        && (!link.fromSocket || spec.outputSocket === link.fromSocket)
    ));
    if (exact) return exact[0];
    const byInput = entries.find(([_mapProp, spec]) => spec.inputSocket === link.toSocket);
    return byInput ? byInput[0] : null;
}

export function getMaterialShaderGraphTexturePaths(source) {
    return analyzeMaterialShaderGraph(source).texturePaths;
}

function getMaterialShaderGraphOutputKeyForMapProp(mapProp) {
    if (mapProp === 'map') return 'baseColor';
    if (mapProp === 'roughnessMap') return 'roughness';
    if (mapProp === 'metalnessMap') return 'metalness';
    if (mapProp === 'emissiveMap') return 'emissive';
    if (mapProp === 'aoMap') return 'ao';
    if (mapProp === 'alphaMap') return 'alpha';
    if (mapProp === 'normalMap' || mapProp === 'bumpMap') return 'normal';
    return null;
}

function resolveMaterialShaderGraphNativeTexturePaths(compiledGraph) {
    const sourceCompiledGraph = compiledGraph && compiledGraph.shaderToRgb && compiledGraph.shaderToRgb.sourceCompiledGraph
        ? compiledGraph.shaderToRgb.sourceCompiledGraph
        : compiledGraph;
    const outputValues = sourceCompiledGraph && sourceCompiledGraph.outputValues;
    if (!sourceCompiledGraph || !sourceCompiledGraph.graph || !outputValues) return {};

    const texturePaths = {};
    Object.keys(MATERIAL_MAP_NODE_SPECS).forEach((mapProp) => {
        const outputKey = getMaterialShaderGraphOutputKeyForMapProp(mapProp);
        if (!outputKey) return;
        const outputValue = getMaterialShaderGraphOutputValueForMapProp(outputValues, mapProp);
        if (!isTextureOutputValue(outputValue)) return;
        if (!canMaterialShaderGraphOutputUseNativeTexturePath(sourceCompiledGraph, outputKey)) return;
        const path = normalizeTexturePath(outputValue.value);
        if (path) texturePaths[mapProp] = path;
    });
    return texturePaths;
}

export function getMaterialShaderGraphNativeTexturePaths(source) {
    return resolveMaterialShaderGraphNativeTexturePaths(analyzeMaterialShaderGraph(source));
}

export function syncMaterialTexturePathsFromShaderGraph(material) {
    if (!material) return {};
    material.userData = material.userData || {};
    const texturePaths = getMaterialShaderGraphNativeTexturePaths(material);
    assignMaterialTexturePaths(material, texturePaths);
    return texturePaths;
}

function assignMaterialTexturePaths(material, texturePaths) {
    if (!material) return {};
    material.userData = material.userData || {};
    texturePaths = texturePaths || {};
    if (material.userData.shaderGraph) {
        texturePaths = getMaterialShaderGraphNativeTexturePaths(material);
    }
    const nextPaths = {};
    Object.keys(MATERIAL_MAP_NODE_SPECS).forEach((mapProp) => {
        if (texturePaths[mapProp]) nextPaths[mapProp] = texturePaths[mapProp];
    });
    if (Object.keys(nextPaths).length > 0) {
        material.userData.standardTexturePaths = nextPaths;
    } else {
        delete material.userData.standardTexturePaths;
    }
    return nextPaths;
}

function normalizeShaderNodeType(type) {
    const normalized = String(type || '').trim();
    if (normalized === 'texture') return 'imageTexture';
    if (normalized === 'color') return 'rgb';
    return normalized;
}

function isShaderGraphTextureSampleNodeType(type) {
    const normalized = normalizeShaderNodeType(type);
    return normalized === 'imageTexture' || normalized === 'playVideo';
}

function isShaderGraphSurfaceNodeType(type) {
    const normalized = normalizeShaderNodeType(type);
    return normalized === 'principledBsdf'
        || normalized === 'subsurfaceBsdf'
        || normalized === 'opticsBsdf'
        || normalized === 'mixShader'
        || normalized === 'unlit'
        || normalized === 'emission'
        || normalized === 'additive';
}

function clamp01(value, fallback = 0) {
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) return fallback;
    return Math.max(0, Math.min(1, numberValue));
}

function parseHexColor(value) {
    const text = String(value || '').trim();
    const match = text.match(/^#?([0-9a-f]{6})$/i);
    if (!match) return null;
    const hex = match[1];
    return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        hex: `#${hex.toLowerCase()}`
    };
}

function parseColorValue(value, fallback = '#ffffff') {
    const hex = parseHexColor(value);
    if (hex) return hex;
    if (Array.isArray(value)) {
        return {
            r: clamp01(value[0], 1),
            g: clamp01(value[1], 1),
            b: clamp01(value[2], 1)
        };
    }
    if (value && typeof value === 'object') {
        return {
            r: clamp01(value.r ?? value.x, 1),
            g: clamp01(value.g ?? value.y, 1),
            b: clamp01(value.b ?? value.z, 1)
        };
    }
    return parseHexColor(fallback);
}

function colorToHex(color) {
    if (!color) return '#ffffff';
    const toPart = (value) => Math.round(clamp01(value, 0) * 255).toString(16).padStart(2, '0');
    return `#${toPart(color.r)}${toPart(color.g)}${toPart(color.b)}`;
}

function rgbToHsv(color) {
    const r = clamp01(color.r), g = clamp01(color.g), b = clamp01(color.b);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;
    if (delta !== 0) {
        if (max === r) h = ((g - b) / delta) % 6;
        else if (max === g) h = (b - r) / delta + 2;
        else h = (r - g) / delta + 4;
        h /= 6;
        if (h < 0) h += 1;
    }
    return { h, s: max === 0 ? 0 : delta / max, v: max };
}

function hsvToRgb(hsv) {
    const h = ((Number(hsv.h) || 0) % 1 + 1) % 1;
    const s = clamp01(hsv.s);
    const v = clamp01(hsv.v);
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    switch (i % 6) {
        case 0: return { r: v, g: t, b: p };
        case 1: return { r: q, g: v, b: p };
        case 2: return { r: p, g: v, b: t };
        case 3: return { r: p, g: q, b: v };
        case 4: return { r: t, g: p, b: v };
        default: return { r: v, g: p, b: q };
    }
}

function rgbToHsl(color) {
    const r = clamp01(color.r), g = clamp01(color.g), b = clamp01(color.b);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;
    const l = (max + min) / 2;
    let s = 0;
    if (delta !== 0) {
        s = delta / (1 - Math.abs(2 * l - 1));
        if (max === r) h = ((g - b) / delta) % 6;
        else if (max === g) h = (b - r) / delta + 2;
        else h = (r - g) / delta + 4;
        h /= 6;
        if (h < 0) h += 1;
    }
    return { h, s, l };
}

function hslToRgb(hsl) {
    const h = ((Number(hsl.h) || 0) % 1 + 1) % 1;
    const s = clamp01(hsl.s);
    const l = clamp01(hsl.l);
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const hp = h * 6;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r = 0, g = 0, b = 0;
    if (hp < 1) { r = c; g = x; }
    else if (hp < 2) { r = x; g = c; }
    else if (hp < 3) { g = c; b = x; }
    else if (hp < 4) { g = x; b = c; }
    else if (hp < 5) { r = x; b = c; }
    else { r = c; b = x; }
    const m = l - c / 2;
    return { r: r + m, g: g + m, b: b + m };
}

function interpolateHue(a, b, t, mode = 'Near') {
    const hueA = ((Number(a) || 0) % 1 + 1) % 1;
    const hueB = ((Number(b) || 0) % 1 + 1) % 1;
    let delta = hueB - hueA;
    if (mode === 'CW') {
        if (delta > 0) delta -= 1;
    } else if (mode === 'CCW') {
        if (delta < 0) delta += 1;
    } else if (mode === 'Far') {
        if (Math.abs(delta) < 0.5) delta += delta < 0 ? 1 : -1;
    } else if (Math.abs(delta) > 0.5) {
        delta += delta > 0 ? -1 : 1;
    }
    return ((hueA + delta * t) % 1 + 1) % 1;
}

function normalizeColorRampData(value) {
    const source = value && typeof value === 'object' ? value : {};
    const stops = Array.isArray(source.stops) && source.stops.length > 0
        ? source.stops
        : [
            { position: 0, color: '#000000', alpha: 1 },
            { position: 1, color: '#ffffff', alpha: 1 }
        ];
    const normalizedStops = ensureMaterialShaderColorRampStopIds(stops)
        .map((stop) => ({
            id: stop.id,
            position: clamp01(stop && stop.position, 0),
            color: parseColorValue(stop && stop.color, '#ffffff') || parseColorValue('#ffffff'),
            alpha: clamp01(stop && stop.alpha, 1)
        }))
        .sort((a, b) => a.position - b.position);
    while (normalizedStops.length < 2) {
        normalizedStops.push({
            id: `stop-${normalizedStops.length}`,
            position: normalizedStops.length,
            color: parseColorValue('#ffffff'),
            alpha: 1
        });
    }
    return {
        colorMode: ['RGB', 'HSV', 'HSL'].includes(source.colorMode) ? source.colorMode : 'RGB',
        interpolation: ['Ease', 'Cardinal', 'Linear', 'B-Spline', 'Constant'].includes(source.interpolation) ? source.interpolation : 'Linear',
        hueInterpolation: ['Near', 'Far', 'CW', 'CCW'].includes(source.hueInterpolation) ? source.hueInterpolation : 'Near',
        min: Number.isFinite(Number(source.min)) ? Number(source.min) : 0,
        max: Number.isFinite(Number(source.max)) ? Number(source.max) : 1,
        stops: normalizedStops
    };
}

function getGpuColorRampStops(rampValue) {
    const ramp = normalizeColorRampData(rampValue);
    const sourceStops = ramp.stops.length > MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS
        ? [
            ...ramp.stops.slice(0, MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS - 1),
            ramp.stops[ramp.stops.length - 1]
        ]
        : [...ramp.stops];
    const activeStopCount = sourceStops.length;
    const lastStop = sourceStops[sourceStops.length - 1] || { position: 1, color: parseColorValue('#ffffff'), alpha: 1 };
    while (sourceStops.length < MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS) {
        sourceStops.push({
            id: lastStop.id,
            position: lastStop.position,
            color: lastStop.color,
            alpha: lastStop.alpha
        });
    }
    return { ramp, stops: sourceStops, activeStopCount };
}

function createGpuColorRampUniformSpecs(node) {
    const { ramp, stops: sourceStops } = getGpuColorRampStops(node && node.colorRamp);
    const range = Math.abs(ramp.max - ramp.min) < 0.000001 ? 1 : ramp.max - ramp.min;
    const specs = [
        { key: 'factor', type: 'float', value: clamp01(node && node.factor, 0.5) },
        { key: 'rampMin', type: 'float', value: ramp.min },
        { key: 'rampRange', type: 'float', value: range }
    ];
    sourceStops.forEach((stop, index) => {
        specs.push({ key: `stop${index}Position`, type: 'float', value: stop.position });
        specs.push({ key: `stop${index}Color`, type: 'color3', value: stop.color });
        specs.push({ key: `stop${index}Alpha`, type: 'float', value: stop.alpha });
    });
    return specs;
}

function applyRampInterpolation(t, interpolation) {
    const value = clamp01(t, 0);
    if (interpolation === 'Constant') return 0;
    if (interpolation === 'Ease') return value * value * (3 - 2 * value);
    if (interpolation === 'B-Spline') return value * value * value * (value * (value * 6 - 15) + 10);
    if (interpolation === 'Cardinal') return value < 0.5
        ? 2 * value * value
        : 1 - Math.pow(-2 * value + 2, 2) / 2;
    return value;
}

function interpolateColorRampColor(left, right, t, ramp) {
    const mix = applyRampInterpolation(t, ramp.interpolation);
    if (ramp.interpolation === 'Constant') return { color: left.color, alpha: left.alpha };
    const alpha = left.alpha + (right.alpha - left.alpha) * mix;
    if (ramp.colorMode === 'HSV') {
        const hsvA = rgbToHsv(left.color);
        const hsvB = rgbToHsv(right.color);
        return {
            color: hsvToRgb({
                h: interpolateHue(hsvA.h, hsvB.h, mix, ramp.hueInterpolation),
                s: hsvA.s + (hsvB.s - hsvA.s) * mix,
                v: hsvA.v + (hsvB.v - hsvA.v) * mix
            }),
            alpha
        };
    }
    if (ramp.colorMode === 'HSL') {
        const hslA = rgbToHsl(left.color);
        const hslB = rgbToHsl(right.color);
        return {
            color: hslToRgb({
                h: interpolateHue(hslA.h, hslB.h, mix, ramp.hueInterpolation),
                s: hslA.s + (hslB.s - hslA.s) * mix,
                l: hslA.l + (hslB.l - hslA.l) * mix
            }),
            alpha
        };
    }
    return {
        color: mixColors(left.color, right.color, mix),
        alpha
    };
}

export function evaluateNormalizedColorRamp(ramp, factorValue) {
    const min = Number(ramp.min);
    const max = Number(ramp.max);
    const range = Math.abs(max - min) < 0.000001 ? 1 : max - min;
    const position = clamp01((Number(factorValue) - min) / range, 0);
    const stops = ramp.stops;
    if (position <= stops[0].position) return { color: stops[0].color, alpha: stops[0].alpha };
    const last = stops[stops.length - 1];
    if (position >= last.position) return { color: last.color, alpha: last.alpha };
    for (let index = 0; index < stops.length - 1; index += 1) {
        const left = stops[index];
        const right = stops[index + 1];
        if (position < left.position || position > right.position) continue;
        const segmentRange = Math.max(0.000001, right.position - left.position);
        return interpolateColorRampColor(left, right, (position - left.position) / segmentRange, ramp);
    }
    return { color: last.color, alpha: last.alpha };
}

export function evaluateColorRamp(rampValue, factorValue) {
    const ramp = normalizeColorRampData(rampValue);
    return evaluateNormalizedColorRamp(ramp, factorValue);
}

function resolveShaderGraphColorRampStopColors(context, node) {
    const ramp = normalizeColorRampData(node && node.colorRamp);
    const stops = ramp.stops.map((stop) => {
        const socketName = getMaterialShaderColorRampStopSocket(stop);
        const colorState = getLinkedInputState(context, node, socketName, {
            kind: 'color',
            value: stop.color
        });
        const colorResult = coerceShaderGraphResult(getResolvedInputStateValue(colorState), 'color');
        return {
            ...stop,
            color: colorResult && colorResult.kind === 'color'
                ? colorResult.value
                : stop.color
        };
    });
    return { ...ramp, stops };
}

function getTextureImageSize(image) {
    if (!image) return { width: 0, height: 0 };
    return {
        width: Number(image.naturalWidth || image.videoWidth || image.width || 0),
        height: Number(image.naturalHeight || image.videoHeight || image.height || 0)
    };
}

function isTextureImageReady(texture) {
    const image = texture && texture.image;
    if (!image) return false;
    const size = getTextureImageSize(image);
    if (size.width <= 0 || size.height <= 0) return false;
    if (typeof image.complete === 'boolean') return image.complete === true;
    if (typeof image.readyState === 'number') return image.readyState >= 2;
    return true;
}

function getPixelFactor(data, index, channel = 'Color') {
    const r = data[index] / 255;
    const g = data[index + 1] / 255;
    const b = data[index + 2] / 255;
    const a = data[index + 3] / 255;
    if (channel === 'Alpha') return a;
    if (channel === 'R') return r;
    if (channel === 'G') return g;
    if (channel === 'B') return b;
    return (r * 0.2126) + (g * 0.7152) + (b * 0.0722);
}

function updateColorRampTexturePixels(targetTexture, sourceTexture, rampValue, channel = 'Color', onUpdate = null) {
    const canvas = targetTexture && targetTexture.image;
    const sourceImage = sourceTexture && sourceTexture.image;
    if (!canvas || !sourceImage || typeof canvas.getContext !== 'function') return false;
    if (!isTextureImageReady(sourceTexture)) return false;

    const size = getTextureImageSize(sourceImage);
    if (size.width <= 0 || size.height <= 0) return false;

    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;

    try {
        ctx.clearRect(0, 0, size.width, size.height);
        ctx.drawImage(sourceImage, 0, 0, size.width, size.height);
        const imageData = ctx.getImageData(0, 0, size.width, size.height);
        const data = imageData.data;
        const normalizedRamp = normalizeColorRampData(rampValue);
        for (let index = 0; index < data.length; index += 4) {
            const sourceAlpha = data[index + 3] / 255;
            const evaluated = evaluateNormalizedColorRamp(normalizedRamp, getPixelFactor(data, index, channel));
            data[index] = Math.round(clamp01(evaluated.color.r, 0) * 255);
            data[index + 1] = Math.round(clamp01(evaluated.color.g, 0) * 255);
            data[index + 2] = Math.round(clamp01(evaluated.color.b, 0) * 255);
            data[index + 3] = Math.round(clamp01(sourceAlpha * evaluated.alpha, 0) * 255);
        }
        ctx.putImageData(imageData, 0, 0);
        targetTexture.needsUpdate = true;
        if (typeof onUpdate === 'function') onUpdate(targetTexture);
        return true;
    } catch (error) {
        console.warn('[MaterialShaderGraph] Failed to apply ColorRamp texture:', error);
        return false;
    }
}

function canReuseColorRampTexture(texture, sourceTexture) {
    if (!texture || texture.isTexture !== true) return false;
    const userData = texture.userData || {};
    if (userData.colorRampGenerated !== true) return false;
    const sourcePath = String(sourceTexture && sourceTexture.userData && sourceTexture.userData.sourcePath || '').trim();
    const textureSourcePath = String(userData.colorRampSourcePath || '').trim();
    if (sourcePath && textureSourcePath && sourcePath !== textureSourcePath) return false;
    const image = texture.image;
    return !!(image && typeof image.getContext === 'function');
}

function syncColorRampTextureMetadata(texture, sourceTexture) {
    if (!texture || !sourceTexture) return texture;
    texture.name = `${sourceTexture.name || 'Texture'} ColorRamp`;
    texture.flipY = sourceTexture.flipY;
    texture.wrapS = sourceTexture.wrapS;
    texture.wrapT = sourceTexture.wrapT;
    texture.repeat && sourceTexture.repeat && texture.repeat.copy && texture.repeat.copy(sourceTexture.repeat);
    texture.offset && sourceTexture.offset && texture.offset.copy && texture.offset.copy(sourceTexture.offset);
    texture.colorSpace = sourceTexture.colorSpace;
    texture.encoding = sourceTexture.encoding;
    texture.generateMipmaps = sourceTexture.generateMipmaps;
    texture.minFilter = sourceTexture.minFilter;
    texture.magFilter = sourceTexture.magFilter;
    texture.userData = {
        ...(sourceTexture.userData || {}),
        colorRampGenerated: true,
        colorRampSourcePath: sourceTexture.userData && sourceTexture.userData.sourcePath
    };
    return texture;
}

function createColorRampTexture(sourceTexture, rampValue, channel, THREERef, onUpdate = null, existingTexture = null) {
    if (!sourceTexture || !THREERef || typeof document === 'undefined') return sourceTexture || null;
    const reusableTexture = canReuseColorRampTexture(existingTexture, sourceTexture) ? existingTexture : null;
    const canvas = reusableTexture && reusableTexture.image
        ? reusableTexture.image
        : document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const fallback = evaluateColorRamp(rampValue, 0.5);
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (ctx && typeof ctx.fillRect === 'function') {
        ctx.fillStyle = `rgba(${Math.round(clamp01(fallback.color.r, 1) * 255)}, ${Math.round(clamp01(fallback.color.g, 1) * 255)}, ${Math.round(clamp01(fallback.color.b, 1) * 255)}, ${clamp01(fallback.alpha, 1)})`;
        ctx.fillRect(0, 0, 1, 1);
    }
    const texture = reusableTexture || (
        typeof THREERef.CanvasTexture === 'function'
            ? new THREERef.CanvasTexture(canvas)
            : sourceTexture.clone ? sourceTexture.clone() : sourceTexture
    );
    if (texture === sourceTexture) return sourceTexture;

    syncColorRampTextureMetadata(texture, sourceTexture);
    updateColorRampTexturePixels(texture, sourceTexture, rampValue, channel, onUpdate);
    return texture;
}

function applyColorRampTextureToMaterial(material, sourceTexture, outputValue, THREERef, markMaterialUpdated, nextTextures, existingTexture = null) {
    if (!sourceTexture) return false;
    if (!isTextureImageReady(sourceTexture)) {
        material.map = sourceTexture;
        nextTextures.add(sourceTexture);
        return false;
    }
    const rampTexture = createColorRampTexture(
        sourceTexture,
        outputValue.ramp,
        outputValue.channel,
        THREERef,
        markMaterialUpdated,
        existingTexture || (material && material.map)
    );
    if (!rampTexture) {
        material.map = sourceTexture;
        nextTextures.add(sourceTexture);
        return false;
    }
    if ('colorSpace' in rampTexture && THREERef && THREERef.SRGBColorSpace !== undefined) rampTexture.colorSpace = THREERef.SRGBColorSpace;
    if ('encoding' in rampTexture && THREERef && THREERef.sRGBEncoding !== undefined) rampTexture.encoding = THREERef.sRGBEncoding;
    material.map = rampTexture;
    nextTextures.add(rampTexture);
    return true;
}

function shouldDisposeShaderGraphPreviewTexture(texture) {
    return !!(
        texture
        && texture.isTexture
        && texture.userData
        && texture.userData.colorRampGenerated === true
        && typeof texture.dispose === 'function'
    );
}

function makeColorResult(value, fallback = '#ffffff') {
    const color = parseColorValue(value, fallback);
    return color ? { kind: 'color', value: color } : null;
}

function makeFloatResult(value, fallback = 0) {
    const numberValue = Number(value);
    return { kind: 'float', value: Number.isFinite(numberValue) ? numberValue : fallback };
}

function makeVectorResult(value, fallback = [0, 0, 0]) {
    const source = Array.isArray(value)
        ? value
        : [value && value.x, value && value.y, value && value.z];
    const nextValue = [0, 1, 2].map((index) => {
        const component = Number(source[index]);
        const fallbackComponent = Number(fallback[index]);
        return Number.isFinite(component)
            ? component
            : (Number.isFinite(fallbackComponent) ? fallbackComponent : 0);
    });
    return { kind: 'vector', value: nextValue };
}

function makeSurfaceResult(value = {}) {
    return { kind: 'surface', value };
}

function createDefaultSurfaceOutputResult(outputKey) {
    if (outputKey === 'baseColor') return makeColorResult(MATERIAL_OUTPUT_DEFAULTS.baseColor.value, '#ffffff');
    if (outputKey === 'emissive') return makeColorResult(MATERIAL_OUTPUT_DEFAULTS.emissive.value, '#000000');
    if (outputKey === 'roughness') return makeFloatResult(MATERIAL_OUTPUT_DEFAULTS.roughness.value, 1);
    if (outputKey === 'metalness') return makeFloatResult(MATERIAL_OUTPUT_DEFAULTS.metalness.value, 0);
    if (outputKey === 'alpha') return makeFloatResult(MATERIAL_OUTPUT_DEFAULTS.alpha.value, 1);
    if (outputKey === 'ao') return makeFloatResult(1, 1);
    return null;
}

function coerceShaderGraphResultToSurfaceValue(result) {
    if (!result) return null;
    if (result.kind === 'surface' && result.value) return result.value;
    const preview = coerceShaderGraphSurfacePreviewResult(result);
    if (!preview) return null;
    return {
        mode: 'unlit',
        blendMode: 'normal',
        baseColor: preview
    };
}

function mixSurfaceChannelResults(outputKey, mode, valueA, valueB, factor) {
    const blendMode = normalizeShaderBlendMode(mode);
    const rawFactor = Number.isFinite(Number(factor)) ? Number(factor) : 0;
    const t = blendMode === 'Add' ? clamp01(rawFactor, 0) : rawFactor;
    if (blendMode === 'Mix' || blendMode === 'Add') {
        if (t <= 0) return valueA;
        if (t >= 1) return valueB;
    }
    if (!valueA && !valueB) return null;
    if (!valueA) return valueB;
    if (!valueB) return valueA;

    if (valueA.kind === 'color' && valueB.kind === 'color') {
        return {
            kind: 'color',
            value: blendMixShaderColorValues(blendMode, valueA.value, valueB.value, t)
        };
    }
    if (valueA.kind === 'float' && valueB.kind === 'float') {
        return makeFloatResult(
            blendMixShaderScalarValues(
                blendMode,
                getFloatResultValue(valueA, 0),
                getFloatResultValue(valueB, 0),
                t
            ),
            0
        );
    }
    if (outputKey === 'normal') {
        return t < 0.5 ? valueA : valueB;
    }
    return null;
}

function mixShaderSurfaceValues(surfaceA, surfaceB, factor, mode = 'Mix') {
    const surfaceValueA = surfaceA || {};
    const surfaceValueB = surfaceB || {};
    const blendMode = normalizeShaderBlendMode(mode);
    const rawFactor = Number.isFinite(Number(factor)) ? Number(factor) : 0;
    const t = blendMode === 'Add' ? clamp01(rawFactor, 0) : rawFactor;
    const modeA = String(surfaceValueA.mode || 'lit');
    const modeB = String(surfaceValueB.mode || 'lit');
    const mixed = {
        mode: modeA === modeB ? modeA : (modeA === 'unlit' && modeB === 'unlit' ? 'unlit' : 'lit'),
        blendMode: (
            String(surfaceValueA.blendMode || 'normal') === 'additive'
            && String(surfaceValueB.blendMode || 'normal') === 'additive'
        ) ? 'additive' : 'normal',
        transparencyMode: (
            normalizeMaterialShaderTransparencyMode(surfaceValueA.transparencyMode) === normalizeMaterialShaderTransparencyMode(surfaceValueB.transparencyMode)
        ) ? normalizeMaterialShaderTransparencyMode(surfaceValueA.transparencyMode) : 'blended',
        transparencyOverlap: surfaceValueA.transparencyOverlap !== false && surfaceValueB.transparencyOverlap !== false,
        alphaThreshold: (
            normalizeMaterialShaderTransparencyMode(surfaceValueA.transparencyMode) === normalizeMaterialShaderTransparencyMode(surfaceValueB.transparencyMode)
        )
            ? Math.max(
                0,
                Math.min(
                    1,
                    (clamp01(surfaceValueA.alphaThreshold, 0.5) * (1 - t)) + (clamp01(surfaceValueB.alphaThreshold, 0.5) * t)
                )
            )
            : 0.5
    };
    MATERIAL_SURFACE_OUTPUT_KEYS.forEach((outputKey) => {
        const mixedValue = mixSurfaceChannelResults(
            outputKey,
            blendMode,
            surfaceValueA[outputKey] || createDefaultSurfaceOutputResult(outputKey),
            surfaceValueB[outputKey] || createDefaultSurfaceOutputResult(outputKey),
            t
        );
        if (mixedValue) mixed[outputKey] = mixedValue;
    });
    return mixed;
}

function getLinkedInputState(context, node, inputSocket, fallbackResult) {
    const link = context.links.find((entry) => (
        entry
        && entry.to === node.id
        && entry.toSocket === inputSocket
    ));
    if (!link) return { linked: false, value: fallbackResult };
    const linkedSocket = resolveShaderGraphGetVarLinkedSocket(
        context,
        link,
        fallbackResult && fallbackResult.kind
    );
    const result = evaluateShaderNodeOutput(context, link.from, linkedSocket);
    const currentFrame = context.dependencyFrames && context.dependencyFrames[context.dependencyFrames.length - 1];
    if (currentFrame) {
        const linkedKey = `${link.from}:${linkedSocket}`;
        const linkedDependencies = context.dependenciesByKey && context.dependenciesByKey.get(linkedKey);
        if (linkedDependencies) {
            linkedDependencies.forEach((nodeId) => currentFrame.nodeIds.add(nodeId));
        } else if (link.from) {
            currentFrame.nodeIds.add(link.from);
        }
    }
    return { linked: true, value: result };
}

function getLinkedInputValue(context, node, inputSocket, fallbackResult) {
    const state = getLinkedInputState(context, node, inputSocket, fallbackResult);
    if (!state.linked) return state.value || fallbackResult;
    return state.value || null;
}

function trackShaderNodeOutputDependencies(context, nodeId, socketName) {
    const currentFrame = context && context.dependencyFrames
        ? context.dependencyFrames[context.dependencyFrames.length - 1]
        : null;
    if (!currentFrame) return;
    const dependencyKey = `${nodeId}:${socketName}`;
    const linkedDependencies = context.dependenciesByKey && context.dependenciesByKey.get(dependencyKey);
    if (linkedDependencies) {
        linkedDependencies.forEach((dependencyNodeId) => currentFrame.nodeIds.add(dependencyNodeId));
    } else if (nodeId) {
        currentFrame.nodeIds.add(String(nodeId));
    }
}

function evaluateShaderNodeOutputTracked(context, nodeId, socketName) {
    const result = evaluateShaderNodeOutput(context, nodeId, socketName);
    trackShaderNodeOutputDependencies(context, nodeId, socketName);
    return result;
}

function getResolvedInputStateValue(state) {
    return state && state.value ? state.value : null;
}

function allInputStatesResolved(...states) {
    return states.every((state) => !!(state && state.value));
}

function mixColors(colorA, colorB, factor) {
    const t = Number.isFinite(Number(factor)) ? Number(factor) : 0;
    return {
        r: colorA.r + (colorB.r - colorA.r) * t,
        g: colorA.g + (colorB.g - colorA.g) * t,
        b: colorA.b + (colorB.b - colorA.b) * t
    };
}

function normalizeShaderBlendMode(mode) {
    const normalized = String(mode || 'Mix').trim();
    const allowedModes = new Set(['Mix', 'Add', 'Multiply', 'Screen', 'Overlay', 'Subtract', 'Divide', 'Difference', 'Darken', 'Lighten']);
    return allowedModes.has(normalized) ? normalized : 'Mix';
}

function blendOverlayScalar(a, b) {
    return a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
}

function blendScalarValues(mode, valueA, valueB, factor) {
    const a = Number.isFinite(Number(valueA)) ? Number(valueA) : 0;
    const b = Number.isFinite(Number(valueB)) ? Number(valueB) : 0;
    const t = Number.isFinite(Number(factor)) ? Number(factor) : 0;
    const blendMode = normalizeShaderBlendMode(mode);
    let blended = b;
    if (blendMode === 'Add') blended = a + b;
    else if (blendMode === 'Multiply') blended = a * b;
    else if (blendMode === 'Screen') blended = 1 - (1 - a) * (1 - b);
    else if (blendMode === 'Overlay') blended = blendOverlayScalar(a, b);
    else if (blendMode === 'Subtract') blended = a - b;
    else if (blendMode === 'Divide') blended = a / (Math.abs(b) > 0.000001 ? b : (b < 0 ? -0.000001 : 0.000001));
    else if (blendMode === 'Difference') blended = Math.abs(a - b);
    else if (blendMode === 'Darken') blended = Math.min(a, b);
    else if (blendMode === 'Lighten') blended = Math.max(a, b);
    return a + (blended - a) * t;
}

function blendColorValues(mode, colorA, colorB, factor) {
    return {
        r: blendScalarValues(mode, colorA.r, colorB.r, factor),
        g: blendScalarValues(mode, colorA.g, colorB.g, factor),
        b: blendScalarValues(mode, colorA.b, colorB.b, factor)
    };
}

function blendMixShaderScalarValues(mode, valueA, valueB, factor) {
    const blendMode = normalizeShaderBlendMode(mode);
    if (blendMode !== 'Add') return blendScalarValues(blendMode, valueA, valueB, factor);
    const a = Number.isFinite(Number(valueA)) ? Number(valueA) : 0;
    const b = Number.isFinite(Number(valueB)) ? Number(valueB) : 0;
    const t = clamp01(factor, 0);
    return (a * (1 - t)) + (b * t);
}

function blendMixShaderColorValues(mode, colorA, colorB, factor) {
    return {
        r: blendMixShaderScalarValues(mode, colorA.r, colorB.r, factor),
        g: blendMixShaderScalarValues(mode, colorA.g, colorB.g, factor),
        b: blendMixShaderScalarValues(mode, colorA.b, colorB.b, factor)
    };
}

function getFloatResultValue(result, fallback = 0) {
    if (result && result.kind === 'float' && Number.isFinite(Number(result.value))) return Number(result.value);
    return fallback;
}

function getColorResultValue(result, fallback = '#ffffff') {
    if (result && result.kind === 'color') return parseColorValue(result.value, fallback);
    return parseColorValue(fallback);
}

function getEmissionRadiance(color, strength) {
    const power = Math.max(0, Number(strength) || 0);
    const red = Math.max(0, color.r) * power;
    const green = Math.max(0, color.g) * power;
    const blue = Math.max(0, color.b) * power;
    const peak = Math.max(red, green, blue);
    const white = Math.max(peak - 1, 0) * 0.15;
    return { r: red + white, g: green + white, b: blue + white };
}

function getVectorResultValue(result, fallback = [0, 0, 0]) {
    if (result && result.kind === 'vector' && Array.isArray(result.value)) {
        return [0, 1, 2].map((index) => Number(result.value[index]) || 0);
    }
    return [0, 1, 2].map((index) => Number(fallback[index]) || 0);
}

function coerceShaderGraphResult(result, targetKind) {
    if (!result || !targetKind) return null;
    if (result.kind === targetKind) return result;
    if (targetKind === 'float' && result.kind === 'color') {
        return makeFloatResult(colorToLuminance(result.value), 0);
    }
    if (targetKind === 'float' && result.kind === 'vector') {
        const vector = getVectorResultValue(result, [0, 0, 0]);
        return makeFloatResult((vector[0] + vector[1] + vector[2]) / 3, 0);
    }
    if (targetKind === 'color' && result.kind === 'float') {
        const value = getFloatResultValue(result, 0);
        return {
            kind: 'color',
            value: clampColorValue({ r: value, g: value, b: value })
        };
    }
    if (targetKind === 'color' && result.kind === 'vector') {
        const vector = getVectorResultValue(result, [0, 0, 0]);
        return {
            kind: 'color',
            value: clampColorValue({ r: vector[0], g: vector[1], b: vector[2] })
        };
    }
    if (targetKind === 'vector' && result.kind === 'float') {
        const value = getFloatResultValue(result, 0);
        return makeVectorResult([value, value, value], [0, 0, 0]);
    }
    if (targetKind === 'vector' && result.kind === 'color') {
        return makeVectorResult([result.value.r, result.value.g, result.value.b], [0, 0, 0]);
    }
    return null;
}

function normalizeShaderGraphTextureLikeResult(result) {
    if (!result) return null;
    if (result.kind === 'texture' || result.kind === 'colorRampTexture') return result;
    if (result.kind === 'normalTexture' || result.kind === 'bumpTexture') {
        const path = normalizeTexturePath(result.value);
        if (!path) return null;
        return {
            kind: 'texture',
            value: path,
            channel: result.channel || 'Color',
            nodeId: result.sourceNodeId || result.nodeId || '',
            mapProp: result.sourceMapProp || result.mapProp || ''
        };
    }
    return null;
}

function hasExplicitSurfaceAlphaMask(result) {
    if (!result) return false;
    if (result.kind === 'float') return Math.abs(getFloatResultValue(result, 1) - 1) > 0.000001;
    return true;
}

function coerceShaderGraphResultToAlphaMask(result) {
    if (!result) return null;
    const textureLike = normalizeShaderGraphTextureLikeResult(result);
    if (textureLike) return textureLike;
    if (result.kind === 'surface' && result.value) {
        const surfaceAlpha = result.value.alpha || null;
        if (hasExplicitSurfaceAlphaMask(surfaceAlpha)) {
            const explicitAlpha = coerceShaderGraphResultToAlphaMask(surfaceAlpha);
            if (explicitAlpha) return explicitAlpha;
        }
        return coerceShaderGraphResultToAlphaMask(coerceShaderGraphSurfacePreviewResult(result));
    }
    return coerceShaderGraphResult(result, 'float');
}

function coerceShaderGraphResultToMaskFloat(result) {
    const mask = coerceShaderGraphResultToAlphaMask(result);
    return mask && mask.kind === 'float' ? mask : null;
}

function coerceShaderGraphResultToScalarChannel(result, surfaceKey = 'roughness') {
    if (!result) return null;
    const textureLike = normalizeShaderGraphTextureLikeResult(result);
    if (textureLike) return textureLike;
    if (result.kind === 'surface' && result.value) {
        const explicit = result.value[surfaceKey] || null;
        if (explicit) {
            if (surfaceKey === 'alpha') {
                const explicitAlpha = coerceShaderGraphResultToAlphaMask(explicit);
                if (explicitAlpha) return explicitAlpha;
            } else {
                const explicitScalar = coerceShaderGraphResultToScalarChannel(explicit, surfaceKey);
                if (explicitScalar) return explicitScalar;
            }
        }
        return coerceShaderGraphResultToScalarChannel(
            coerceShaderGraphSurfacePreviewResult(result),
            surfaceKey
        );
    }
    return coerceShaderGraphResult(result, 'float');
}

function coerceShaderGraphSurfacePreviewResult(result) {
    if (!result) return null;
    if (
        result.kind === 'color'
        || result.kind === 'texture'
        || result.kind === 'colorRampTexture'
    ) {
        return result;
    }
    if (result.kind === 'normalTexture' || result.kind === 'bumpTexture') {
        const path = normalizeTexturePath(result.value);
        if (!path) return null;
        return {
            kind: 'texture',
            value: path,
            channel: result.channel || 'Color',
            nodeId: result.sourceNodeId || result.nodeId || '',
            mapProp: result.sourceMapProp || result.mapProp || ''
        };
    }
    if (result.kind === 'surface' && result.value) {
        return (
            coerceShaderGraphSurfacePreviewResult(result.value.baseColor)
            || coerceShaderGraphSurfacePreviewResult(result.value.emissive)
            || coerceShaderGraphSurfacePreviewResult(result.value.alpha)
            || coerceShaderGraphSurfacePreviewResult(result.value.ao)
            || coerceShaderGraphSurfacePreviewResult(result.value.roughness)
            || coerceShaderGraphSurfacePreviewResult(result.value.metalness)
            || coerceShaderGraphSurfacePreviewResult(result.value.normal)
        );
    }
    return coerceShaderGraphResult(result, 'color');
}

function clampColorValue(color) {
    return {
        r: clamp01(color && color.r, 0),
        g: clamp01(color && color.g, 0),
        b: clamp01(color && color.b, 0)
    };
}

function normalizeFloatCurvePoints(curveValue) {
    const rawPoints = [];
    if (Array.isArray(curveValue)) {
        curveValue.forEach((entry) => {
            if (Array.isArray(entry) && entry.length >= 2) {
                rawPoints.push([entry[0], entry[1]]);
                return;
            }
            if (entry && typeof entry === 'object') {
                rawPoints.push([entry.x, entry.y]);
            }
        });
    } else {
        String(curveValue || '0,0;1,1')
            .split(';')
            .map((entry) => entry.trim())
            .filter(Boolean)
            .forEach((entry) => {
                const values = entry.split(',').map((value) => Number(value.trim()));
                if (values.length >= 2) rawPoints.push([values[0], values[1]]);
            });
    }

    const points = rawPoints
        .map(([x, y]) => ({ x: Number(x), y: Number(y) }))
        .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
        .sort((a, b) => a.x - b.x);

    if (points.length === 0) {
        return [
            { x: 0, y: 0 },
            { x: 1, y: 1 }
        ];
    }

    const deduped = [];
    points.forEach((point) => {
        const previous = deduped[deduped.length - 1];
        if (previous && Math.abs(previous.x - point.x) < 0.000001) previous.y = point.y;
        else deduped.push({ x: point.x, y: point.y });
    });

    if (deduped.length === 1) {
        const point = deduped[0];
        deduped.push({ x: point.x + 1, y: point.y });
    }

    return deduped;
}

function evaluateFloatCurve(points, inputValue) {
    const curvePoints = normalizeFloatCurvePoints(points);
    const value = Number(inputValue);
    if (!Number.isFinite(value)) return curvePoints[0].y;
    if (value <= curvePoints[0].x) return curvePoints[0].y;
    if (value >= curvePoints[curvePoints.length - 1].x) return curvePoints[curvePoints.length - 1].y;

    for (let index = 0; index < curvePoints.length - 1; index += 1) {
        const start = curvePoints[index];
        const end = curvePoints[index + 1];
        if (value < start.x || value > end.x) continue;
        const range = end.x - start.x;
        if (Math.abs(range) < 0.000001) return end.y;
        const t = (value - start.x) / range;
        return start.y + (end.y - start.y) * t;
    }

    return curvePoints[curvePoints.length - 1].y;
}

function adjustHueSaturationColor(color, hue = 0.5, saturation = 1, value = 1, factor = 1) {
    const source = clampColorValue(color);
    const hsv = rgbToHsv(source);
    const adjusted = hsvToRgb({
        h: hsv.h + (Number(hue) - 0.5),
        s: Math.max(0, hsv.s * (Number.isFinite(Number(saturation)) ? Number(saturation) : 1)),
        v: Math.max(0, hsv.v * (Number.isFinite(Number(value)) ? Number(value) : 1))
    });
    return mixColors(source, clampColorValue(adjusted), factor);
}

function adjustBrightnessContrastColor(color, brightness = 0, contrast = 0) {
    const source = clampColorValue(color);
    const safeBrightness = Number.isFinite(Number(brightness)) ? Number(brightness) : 0;
    const safeContrast = Math.max(0, (Number.isFinite(Number(contrast)) ? Number(contrast) : 0) + 1);
    return clampColorValue({
        r: (source.r - 0.5) * safeContrast + 0.5 + safeBrightness,
        g: (source.g - 0.5) * safeContrast + 0.5 + safeBrightness,
        b: (source.b - 0.5) * safeContrast + 0.5 + safeBrightness
    });
}

function adjustGammaColor(color, gamma = 1) {
    const source = clampColorValue(color);
    const safeGamma = Math.max(0.000001, Number.isFinite(Number(gamma)) ? Number(gamma) : 1);
    const exponent = 1 / safeGamma;
    return clampColorValue({
        r: Math.pow(Math.max(source.r, 0), exponent),
        g: Math.pow(Math.max(source.g, 0), exponent),
        b: Math.pow(Math.max(source.b, 0), exponent)
    });
}

function invertColorValue(color, factor = 1) {
    const source = clampColorValue(color);
    return mixColors(source, {
        r: 1 - source.r,
        g: 1 - source.g,
        b: 1 - source.b
    }, factor);
}

function remapRangeValue(value, fromMin = 0, fromMax = 1, toMin = 0, toMax = 1, shouldClamp = true, mode = 'Linear') {
    const input = Number.isFinite(Number(value)) ? Number(value) : 0;
    const sourceMin = Number.isFinite(Number(fromMin)) ? Number(fromMin) : 0;
    const sourceMax = Number.isFinite(Number(fromMax)) ? Number(fromMax) : 1;
    const targetMin = Number.isFinite(Number(toMin)) ? Number(toMin) : 0;
    const targetMax = Number.isFinite(Number(toMax)) ? Number(toMax) : 1;
    const range = sourceMax - sourceMin;
    let t = Math.abs(range) < 0.000001 ? 0 : (input - sourceMin) / range;
    if (shouldClamp || mode === 'Smooth Step' || mode === 'Smoother Step') t = clamp01(t, 0);
    if (mode === 'Smooth Step') t = t * t * (3 - 2 * t);
    else if (mode === 'Smoother Step') t = t * t * t * (t * (t * 6 - 15) + 10);
    return targetMin + (targetMax - targetMin) * t;
}

function clampRangeValue(value, min = 0, max = 1) {
    const input = Number.isFinite(Number(value)) ? Number(value) : 0;
    const a = Number.isFinite(Number(min)) ? Number(min) : 0;
    const b = Number.isFinite(Number(max)) ? Number(max) : 1;
    return Math.max(Math.min(a, b), Math.min(Math.max(a, b), input));
}

function colorToLuminance(color) {
    const source = clampColorValue(color);
    return source.r * 0.2126 + source.g * 0.7152 + source.b * 0.0722;
}

function getSeparateColorComponents(color, mode = 'RGB') {
    const source = clampColorValue(color);
    if (mode === 'HSV') {
        const hsv = rgbToHsv(source);
        return [hsv.h, hsv.s, hsv.v];
    }
    if (mode === 'HSL') {
        const hsl = rgbToHsl(source);
        return [hsl.h, hsl.s, hsl.l];
    }
    return [source.r, source.g, source.b];
}

function makeColorFromComponents(a = 0, b = 0, c = 0, mode = 'RGB') {
    const first = Number.isFinite(Number(a)) ? Number(a) : 0;
    const second = Number.isFinite(Number(b)) ? Number(b) : 0;
    const third = Number.isFinite(Number(c)) ? Number(c) : 0;
    if (mode === 'HSV') return clampColorValue(hsvToRgb({ h: first, s: second, v: third }));
    if (mode === 'HSL') return clampColorValue(hslToRgb({ h: first, s: second, l: third }));
    return clampColorValue({ r: first, g: second, b: third });
}

function normalizeVectorTransformSpace(value) {
    const normalized = String(value || 'Object').trim().toLowerCase();
    if (normalized === 'world') return 'World';
    if (normalized === 'camera') return 'Camera';
    return 'Object';
}

function normalizeVectorTransformType(value) {
    const normalized = String(value || 'Vector').trim().toLowerCase();
    if (normalized === 'point') return 'Point';
    if (normalized === 'normal') return 'Normal';
    return 'Vector';
}

function normalizeVectorRotateMode(value) {
    const normalized = String(value || 'Axis Angle').trim().toLowerCase();
    if (normalized === 'x axis') return 'X Axis';
    if (normalized === 'y axis') return 'Y Axis';
    if (normalized === 'z axis') return 'Z Axis';
    if (normalized === 'euler') return 'Euler';
    return 'Axis Angle';
}

function normalizeShaderGraphMappingType(value) {
    const normalized = String(value || 'Linear / UV').trim().toLowerCase();
    if (normalized === 'matcap') return 'Matcap';
    if (normalized === 'directional matcap' || normalized === 'directional-matcap' || normalized === 'world matcap') return 'Directional Matcap';
    if (normalized === 'triplanar') return 'Triplanar';
    if (normalized === 'box / cubic' || normalized === 'box' || normalized === 'cubic') return 'Box / Cubic';
    if (normalized === 'cylindrical') return 'Cylindrical';
    if (normalized === 'spherical') return 'Spherical';
    if (normalized === 'screen-space' || normalized === 'screen space') return 'Screen-space';
    if (normalized === 'view projection' || normalized === 'view-projection') return 'View projection';
    if (normalized === 'world-space mapping' || normalized === 'world-space' || normalized === 'world space') return 'World-space';
    if (normalized === 'object-space mapping' || normalized === 'object-space' || normalized === 'object space') return 'Object-space';
    if (normalized === 'object transform') return 'Object Transform';
    return 'Linear / UV';
}

function normalizeOpticsSourceMode(value) {
    return String(value || 'Background').trim().toLowerCase() === 'scene capture' ? 'Scene Capture' : 'Background';
}

function normalizeOpticsReflectionMode(value) {
    return String(value || 'Local').trim().toLowerCase() === 'planar' ? 'Planar' : 'Local';
}

function normalizeOpticsSceneResolution(value) {
    const numeric = Math.floor(Number(value) || 128);
    if (numeric <= 64) return 64;
    if (numeric <= 128) return 128;
    if (numeric <= 256) return 256;
    return 512;
}

function normalizeOpticsSceneUpdateMode(value) {
    return String(value || 'Realtime').trim().toLowerCase() === 'on move' ? 'On Move' : 'Realtime';
}

function normalizeOpticsSceneUpdateModeValue(value) {
    return normalizeOpticsSceneUpdateMode(value) === 'Realtime' ? 0 : 1;
}

function createIdentityMatrix4Elements() {
    return [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    ];
}

function createIdentityMatrix3Elements() {
    return [
        1, 0, 0,
        0, 1, 0,
        0, 0, 1
    ];
}

function cloneMatrixElements(elements, size) {
    const targetSize = size === 9 ? 9 : 16;
    const fallback = targetSize === 9 ? createIdentityMatrix3Elements() : createIdentityMatrix4Elements();
    if (!Array.isArray(elements) && !(elements && typeof elements.length === 'number')) return fallback;
    const next = [];
    for (let index = 0; index < targetSize; index += 1) {
        const component = Number(elements[index]);
        next.push(Number.isFinite(component) ? component : fallback[index]);
    }
    return next;
}

function getMatrixElementsFromValue(value, size = 16) {
    if (value && Array.isArray(value.elements)) return cloneMatrixElements(value.elements, size);
    if (Array.isArray(value)) return cloneMatrixElements(value, size);
    return size === 9 ? createIdentityMatrix3Elements() : createIdentityMatrix4Elements();
}

function multiplyMatrix4Elements(a, b) {
    const left = getMatrixElementsFromValue(a, 16);
    const right = getMatrixElementsFromValue(b, 16);
    const out = new Array(16).fill(0);
    for (let column = 0; column < 4; column += 1) {
        for (let row = 0; row < 4; row += 1) {
            out[column * 4 + row] =
                left[0 * 4 + row] * right[column * 4 + 0] +
                left[1 * 4 + row] * right[column * 4 + 1] +
                left[2 * 4 + row] * right[column * 4 + 2] +
                left[3 * 4 + row] * right[column * 4 + 3];
        }
    }
    return out;
}

function multiplyMatrix3Elements(a, b) {
    const left = getMatrixElementsFromValue(a, 9);
    const right = getMatrixElementsFromValue(b, 9);
    const out = new Array(9).fill(0);
    for (let column = 0; column < 3; column += 1) {
        for (let row = 0; row < 3; row += 1) {
            out[column * 3 + row] =
                left[0 * 3 + row] * right[column * 3 + 0] +
                left[1 * 3 + row] * right[column * 3 + 1] +
                left[2 * 3 + row] * right[column * 3 + 2];
        }
    }
    return out;
}

function transformVectorByMatrix4(elements, vector, w = 0) {
    const matrix = getMatrixElementsFromValue(elements, 16);
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    return [
        matrix[0] * source[0] + matrix[4] * source[1] + matrix[8] * source[2] + matrix[12] * w,
        matrix[1] * source[0] + matrix[5] * source[1] + matrix[9] * source[2] + matrix[13] * w,
        matrix[2] * source[0] + matrix[6] * source[1] + matrix[10] * source[2] + matrix[14] * w
    ];
}

function transformVectorByMatrix3(elements, vector) {
    const matrix = getMatrixElementsFromValue(elements, 9);
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    return [
        matrix[0] * source[0] + matrix[3] * source[1] + matrix[6] * source[2],
        matrix[1] * source[0] + matrix[4] * source[1] + matrix[7] * source[2],
        matrix[2] * source[0] + matrix[5] * source[1] + matrix[8] * source[2]
    ];
}

function transposeMatrix3Elements(elements) {
    const matrix = getMatrixElementsFromValue(elements, 9);
    return [
        matrix[0], matrix[3], matrix[6],
        matrix[1], matrix[4], matrix[7],
        matrix[2], matrix[5], matrix[8]
    ];
}

function extractMatrix3FromMatrix4(elements) {
    const matrix = getMatrixElementsFromValue(elements, 16);
    return [
        matrix[0], matrix[1], matrix[2],
        matrix[4], matrix[5], matrix[6],
        matrix[8], matrix[9], matrix[10]
    ];
}

function invertMatrix4Elements(elements) {
    const m = getMatrixElementsFromValue(elements, 16);
    const inv = new Array(16);

    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];

    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (Math.abs(det) < 0.0000001) return createIdentityMatrix4Elements();
    det = 1 / det;
    for (let index = 0; index < 16; index += 1) inv[index] *= det;
    return inv;
}

function normalizeVector3Length(vector, fallback = [0, 0, 1]) {
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, fallback);
    const length = Math.hypot(source[0], source[1], source[2]);
    if (length <= 0.000001) return normalizeShaderGraphVectorUniformValue(fallback, 3, [0, 0, 1]);
    return [source[0] / length, source[1] / length, source[2] / length];
}

function addVector3(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtractVector3(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scaleVector3(vector, scalar) {
    return [vector[0] * scalar, vector[1] * scalar, vector[2] * scalar];
}

function dotVector3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function crossVector3(a, b) {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
    ];
}

function rotateVectorAroundAxis(vector, axis, angle) {
    const normalizedAxis = normalizeVector3Length(axis, [0, 0, 1]);
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    const safeAngle = Number.isFinite(Number(angle)) ? Number(angle) : 0;
    const cos = Math.cos(safeAngle);
    const sin = Math.sin(safeAngle);
    return addVector3(
        addVector3(
            scaleVector3(source, cos),
            scaleVector3(crossVector3(normalizedAxis, source), sin)
        ),
        scaleVector3(normalizedAxis, dotVector3(normalizedAxis, source) * (1 - cos))
    );
}

function rotateVectorEulerXYZ(vector, rotation) {
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    const euler = normalizeShaderGraphVectorUniformValue(rotation, 3, [0, 0, 0]);
    const [x, y, z] = euler;
    const cosX = Math.cos(x);
    const sinX = Math.sin(x);
    const cosY = Math.cos(y);
    const sinY = Math.sin(y);
    const cosZ = Math.cos(z);
    const sinZ = Math.sin(z);
    const rotX = [
        source[0],
        source[1] * cosX - source[2] * sinX,
        source[1] * sinX + source[2] * cosX
    ];
    const rotY = [
        rotX[0] * cosY + rotX[2] * sinY,
        rotX[1],
        -rotX[0] * sinY + rotX[2] * cosY
    ];
    return [
        rotY[0] * cosZ - rotY[1] * sinZ,
        rotY[0] * sinZ + rotY[1] * cosZ,
        rotY[2]
    ];
}

function evaluateVectorRotateValue(vector, center, axis, angle, rotation, mode, invert = false) {
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    const pivot = normalizeShaderGraphVectorUniformValue(center, 3, [0, 0, 0]);
    const normalizedMode = normalizeVectorRotateMode(mode);
    if (normalizedMode === 'Euler') {
        const euler = normalizeShaderGraphVectorUniformValue(rotation, 3, [0, 0, 0]);
        const effectiveEuler = invert ? euler.map((component) => -component) : euler;
        return addVector3(rotateVectorEulerXYZ(subtractVector3(source, pivot), effectiveEuler), pivot);
    }
    const safeAngle = invert ? -(Number(angle) || 0) : (Number(angle) || 0);
    const effectiveAxis = normalizedMode === 'X Axis'
        ? [1, 0, 0]
        : normalizedMode === 'Y Axis'
            ? [0, 1, 0]
            : normalizedMode === 'Z Axis'
                ? [0, 0, 1]
                : axis;
    return addVector3(rotateVectorAroundAxis(subtractVector3(source, pivot), effectiveAxis, safeAngle), pivot);
}

function getShaderGraphRuntimeObjectMatrixElements(runtimeContext = null) {
    const object = runtimeContext && runtimeContext.object;
    return object && object.matrixWorld ? getMatrixElementsFromValue(object.matrixWorld, 16) : createIdentityMatrix4Elements();
}

function getShaderGraphRuntimeCameraWorldMatrixElements(runtimeContext = null) {
    const camera = runtimeContext && runtimeContext.camera;
    return camera && camera.matrixWorld ? getMatrixElementsFromValue(camera.matrixWorld, 16) : createIdentityMatrix4Elements();
}

function getShaderGraphRuntimeCameraViewMatrixElements(runtimeContext = null) {
    const camera = runtimeContext && runtimeContext.camera;
    if (camera && camera.matrixWorldInverse) return getMatrixElementsFromValue(camera.matrixWorldInverse, 16);
    const cameraWorld = getShaderGraphRuntimeCameraWorldMatrixElements(runtimeContext);
    return invertMatrix4Elements(cameraWorld);
}

function getVectorTransformPointMatrixToWorld(space, runtimeContext = null) {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (normalizedSpace === 'World') return createIdentityMatrix4Elements();
    if (normalizedSpace === 'Camera') return getShaderGraphRuntimeCameraWorldMatrixElements(runtimeContext);
    return getShaderGraphRuntimeObjectMatrixElements(runtimeContext);
}

function getVectorTransformPointMatrixFromWorld(space, runtimeContext = null) {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (normalizedSpace === 'World') return createIdentityMatrix4Elements();
    if (normalizedSpace === 'Camera') return getShaderGraphRuntimeCameraViewMatrixElements(runtimeContext);
    return invertMatrix4Elements(getShaderGraphRuntimeObjectMatrixElements(runtimeContext));
}

function getVectorTransformNormalMatrixToWorld(space, runtimeContext = null) {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (normalizedSpace === 'World') return createIdentityMatrix3Elements();
    if (normalizedSpace === 'Camera') {
        return transposeMatrix3Elements(extractMatrix3FromMatrix4(getShaderGraphRuntimeCameraViewMatrixElements(runtimeContext)));
    }
    return transposeMatrix3Elements(extractMatrix3FromMatrix4(invertMatrix4Elements(getShaderGraphRuntimeObjectMatrixElements(runtimeContext))));
}

function getVectorTransformNormalMatrixFromWorld(space, runtimeContext = null) {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (normalizedSpace === 'World') return createIdentityMatrix3Elements();
    if (normalizedSpace === 'Camera') {
        return transposeMatrix3Elements(extractMatrix3FromMatrix4(getShaderGraphRuntimeCameraWorldMatrixElements(runtimeContext)));
    }
    return transposeMatrix3Elements(extractMatrix3FromMatrix4(getShaderGraphRuntimeObjectMatrixElements(runtimeContext)));
}

function evaluateVectorTransformValue(vector, vectorType, convertFrom, convertTo, runtimeContext = null) {
    const source = normalizeShaderGraphVectorUniformValue(vector, 3, [0, 0, 0]);
    const normalizedType = normalizeVectorTransformType(vectorType);
    const fromSpace = normalizeVectorTransformSpace(convertFrom);
    const toSpace = normalizeVectorTransformSpace(convertTo);
    if (fromSpace === toSpace) return source;
    if (normalizedType === 'Normal') {
        const toWorld = getVectorTransformNormalMatrixToWorld(fromSpace, runtimeContext);
        const fromWorld = getVectorTransformNormalMatrixFromWorld(toSpace, runtimeContext);
        return normalizeVector3Length(
            transformVectorByMatrix3(fromWorld, transformVectorByMatrix3(toWorld, source)),
            [0, 0, 1]
        );
    }
    const toWorld = getVectorTransformPointMatrixToWorld(fromSpace, runtimeContext);
    const fromWorld = getVectorTransformPointMatrixFromWorld(toSpace, runtimeContext);
    const weight = normalizedType === 'Point' ? 1 : 0;
    return transformVectorByMatrix4(fromWorld, transformVectorByMatrix4(toWorld, source, weight), weight);
}

function normalizeShaderGraphVariableScope(value) {
    return String(value || 'Object').trim().toLowerCase() === 'global' ? 'global' : 'object';
}

function resolveShaderGraphRuntimeGameObject(target) {
    if (!target || typeof target !== 'object') return null;
    if (Array.isArray(target.vars)) return target;
    if (target.userData && target.userData.gameObject && Array.isArray(target.userData.gameObject.vars)) {
        return target.userData.gameObject;
    }
    return null;
}

function getShaderGraphRuntimeGlobalVariables(runtimeContext = null) {
    const engine = runtimeContext && runtimeContext.engine;
    if (engine && typeof engine._getCurrentGlobalLogicVariables === 'function') {
        const variables = engine._getCurrentGlobalLogicVariables();
        return Array.isArray(variables) ? variables : [];
    }
    if (engine && engine.globalLogicHost && Array.isArray(engine.globalLogicHost.vars)) {
        return engine.globalLogicHost.vars;
    }
    return [];
}

function getShaderGraphRuntimeObjectVariables(runtimeContext = null) {
    const target = resolveShaderGraphRuntimeGameObject(runtimeContext && runtimeContext.object);
    return target && Array.isArray(target.vars) ? target.vars : [];
}

function findShaderGraphRuntimeVariable(node, runtimeContext = null) {
    const scope = normalizeShaderGraphVariableScope(node && node.scope);
    const varName = String(node && node.varName || '').trim();
    if (!varName) return null;
    const variables = scope === 'global'
        ? getShaderGraphRuntimeGlobalVariables(runtimeContext)
        : getShaderGraphRuntimeObjectVariables(runtimeContext);
    return Array.isArray(variables)
        ? (variables.find((entry) => entry && String(entry.name || '').trim() === varName) || null)
        : null;
}

function resolveShaderGraphGetVarLinkedSocket(context, link, targetKind = '') {
    const linkedSocket = String(link && link.fromSocket || '');
    if (linkedSocket !== 'Value') return linkedSocket;
    const sourceNode = context && context.nodesById ? context.nodesById.get(link.from) : null;
    if (normalizeShaderNodeType(sourceNode && sourceNode.type) !== 'getVar') return linkedSocket;
    if (targetKind === 'color' || targetKind === 'vec3') return 'Color';
    if (targetKind === 'vector' || targetKind === 'vec2') return 'Vector';
    if (targetKind === 'texturePath') return 'texturePath';
    return linkedSocket;
}

function coerceShaderGraphVariableToColor(value, fallback = '#ffffff') {
    const parsed = parseColorValue(value, null);
    if (parsed) return parsed;
    if (Array.isArray(value)) {
        return clampColorValue({
            r: Number(value[0]) || 0,
            g: Number(value[1]) || 0,
            b: Number(value[2]) || 0
        });
    }
    if (value && typeof value === 'object') {
        if ('r' in value || 'g' in value || 'b' in value) {
            return clampColorValue({
                r: Number(value.r) || 0,
                g: Number(value.g) || 0,
                b: Number(value.b) || 0
            });
        }
        if ('x' in value || 'y' in value || 'z' in value) {
            return clampColorValue({
                r: Number(value.x) || 0,
                g: Number(value.y) || 0,
                b: Number(value.z) || 0
            });
        }
    }
    return parseColorValue(fallback, '#ffffff');
}

function coerceShaderGraphVariableToVector(value, fallback = [0, 0, 0]) {
    if (Array.isArray(value)) return [0, 1, 2].map((index) => Number(value[index]) || 0);
    if (value && typeof value === 'object') {
        if ('x' in value || 'y' in value || 'z' in value) {
            return [
                Number(value.x) || 0,
                Number(value.y) || 0,
                Number(value.z) || 0
            ];
        }
        if ('r' in value || 'g' in value || 'b' in value) {
            return [
                Number(value.r) || 0,
                Number(value.g) || 0,
                Number(value.b) || 0
            ];
        }
    }
    return [0, 1, 2].map((index) => Number(fallback[index]) || 0);
}

function coerceShaderGraphVariableToFloat(value, fallback = 0) {
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (typeof value === 'string') {
        const numeric = Number(value);
        if (Number.isFinite(numeric)) return numeric;
        const color = parseColorValue(value, null);
        if (color) return colorToLuminance(color);
        return fallback;
    }
    if (Array.isArray(value)) {
        const vector = coerceShaderGraphVariableToVector(value, [fallback, fallback, fallback]);
        return (vector[0] + vector[1] + vector[2]) / 3;
    }
    if (value && typeof value === 'object') {
        const color = parseColorValue(value, null);
        if (color) return colorToLuminance(color);
        if ('x' in value || 'y' in value || 'z' in value) {
            const vector = coerceShaderGraphVariableToVector(value, [fallback, fallback, fallback]);
            return (vector[0] + vector[1] + vector[2]) / 3;
        }
    }
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
}

function evaluateShaderGraphGetVarNode(node, socket, runtimeContext = null) {
    const variable = findShaderGraphRuntimeVariable(node, runtimeContext);
    const rawValue = variable ? variable.value : undefined;
    if (socket === 'texturePath') return { kind: 'texturePath', value: normalizeTexturePath(rawValue) };
    if (socket === 'Color') {
        return makeColorResult(
            variable ? coerceShaderGraphVariableToColor(rawValue, node.defaultColor || '#ffffff') : (node.defaultColor || '#ffffff'),
            node.defaultColor || '#ffffff'
        );
    }
    if (socket === 'Vector') {
        return makeVectorResult(
            variable ? coerceShaderGraphVariableToVector(rawValue, node.defaultVector || [0, 0, 0]) : (node.defaultVector || [0, 0, 0]),
            node.defaultVector || [0, 0, 0]
        );
    }
    if (socket === 'Alpha') {
        return makeFloatResult(
            variable ? coerceShaderGraphVariableToFloat(rawValue, Number(node.defaultAlpha) || 1) : (Number(node.defaultAlpha) || 1),
            Number(node.defaultAlpha) || 1
        );
    }
    if (socket === 'Value') {
        return makeFloatResult(
            variable ? coerceShaderGraphVariableToFloat(rawValue, Number(node.defaultValue) || 0) : (Number(node.defaultValue) || 0),
            Number(node.defaultValue) || 0
        );
    }
    return null;
}


function getColorComponentSocketIndex(socketName) {
    const normalized = String(socketName || '').toLowerCase();
    if (normalized.includes('green') || normalized.includes('saturation')) return 1;
    if (normalized.includes('blue') || normalized.includes('value')) return 2;
    return 0;
}

function getVectorComponentSocketIndex(socketName) {
    const normalized = String(socketName || '').trim().toLowerCase();
    if (normalized === 'y') return 1;
    if (normalized === 'z') return 2;
    return 0;
}

function evaluateShaderNodeOutput(context, nodeId, socketName) {
    const key = `${nodeId}:${socketName}`;
    if (context.cache && context.cache.has(key)) return context.cache.get(key);
    if (context.stack && context.stack.includes(key)) {
        if (Array.isArray(context.diagnostics)) {
            context.diagnostics.push(createCycleDiagnostic(context.stack, key, nodeId, socketName));
        }
        return null;
    }
    const node = context.nodesById.get(nodeId);
    if (!node) return null;
    if (context.stack) context.stack.push(key);
    if (context.dependencyFrames) {
        context.dependencyFrames.push({ key, nodeIds: new Set([String(nodeId || '')].filter(Boolean)) });
    }
    const type = normalizeShaderNodeType(node.type);
    const socket = String(socketName || '');
    let result = null;

    try {
        if (type === 'rgb' && socket === 'Color') {
            result = makeColorResult(node.color, '#ffffff');
        }

        if (!result && type === 'outline' && socket === 'Outline') {
            result = makeFloatResult(1, 1);
        }

        if (!result && type === 'value' && socket === 'Value') {
            result = makeFloatResult(node.value, 0);
        }

        if (!result && type === 'getVar') {
            result = evaluateShaderGraphGetVarNode(node, socket, context.runtimeContext);
        }

        if (!result && type === 'principledBsdf') {
            const shadingModel = normalizePrincipledShadingModel(node.shadingModel);
            if (socket === 'BSDF') {
                let roughnessResult = null;
                let metalnessResult = null;
                let phongSpecularResult = makeFloatResult(node.specular, 0.5);
                let phongShininessResult = makeFloatResult(node.shininess, 30);
                if (shadingModel === 'pbr') {
                    roughnessResult = evaluateShaderNodeOutputTracked(context, node.id, 'Roughness');
                    metalnessResult = evaluateShaderNodeOutputTracked(context, node.id, 'Metallic');
                } else if (shadingModel === 'phong') {
                    phongSpecularResult = evaluateShaderNodeOutputTracked(context, node.id, 'Specular');
                    phongShininessResult = evaluateShaderNodeOutputTracked(context, node.id, 'Shininess');
                    roughnessResult = makeFloatResult(getPhongRoughnessFromShininess(getFloatResultValue(phongShininessResult, node.shininess)), 1);
                    metalnessResult = makeFloatResult(0, 0);
                } else {
                    roughnessResult = makeFloatResult(1, 1);
                    metalnessResult = makeFloatResult(0, 0);
                }
                result = makeSurfaceResult({
                    mode: getPrincipledSurfaceMode(shadingModel),
                    blendMode: 'normal',
                    baseColor: evaluateShaderNodeOutputTracked(context, node.id, 'Base Color'),
                    normal: evaluateShaderNodeOutputTracked(context, node.id, 'Normal'),
                    ao: evaluateShaderNodeOutputTracked(context, node.id, 'AO'),
                    roughness: roughnessResult,
                    metalness: metalnessResult,
                    emissive: evaluateShaderNodeOutputTracked(context, node.id, 'Emission'),
                    alpha: evaluateShaderNodeOutputTracked(context, node.id, 'Alpha'),
                    transparencyMode: normalizeMaterialShaderTransparencyMode(node.transparencyMode),
                    transparencyOverlap: node.transparencyOverlap !== false,
                    alphaThreshold: clamp01(node.alphaThreshold, 0.5),
                    phongSpecular: phongSpecularResult,
                    phongShininess: phongShininessResult,
                    toonLightThreshold: shadingModel === 'toon'
                        ? clamp01(getFloatResultValue(evaluateShaderNodeOutputTracked(context, node.id, 'Shadow Threshold'), node.shadowThreshold), 0.7)
                        : 0.7
                });
            } else if (socket === 'Base Color') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Base Color', makeColorResult(node.baseColor, '#ffffff')),
                    'color'
                );
            } else if (socket === 'Metallic') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Metallic', makeFloatResult(node.metallic, 0)),
                    'metalness'
                );
            } else if (socket === 'Roughness') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Roughness', makeFloatResult(node.roughness, 1)),
                    'roughness'
                );
            } else if (socket === 'Specular') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Specular', makeFloatResult(node.specular, 0.5)),
                    'roughness'
                );
            } else if (socket === 'Shininess') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Shininess', makeFloatResult(node.shininess, 30)),
                    'roughness'
                );
            } else if (socket === 'Shadow Threshold') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Shadow Threshold', makeFloatResult(node.shadowThreshold, 0.7)),
                    'roughness'
                );
            } else if (socket === 'Normal') {
                result = getLinkedInputValue(context, node, 'Normal', null);
            } else if (socket === 'Emission') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Emission', makeColorResult(node.emission, '#000000')),
                    'color'
                );
            } else if (socket === 'Alpha') {
                result = coerceShaderGraphResultToAlphaMask(
                    getLinkedInputValue(context, node, 'Alpha', makeFloatResult(node.alpha, 1))
                );
            } else if (socket === 'AO') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'AO', makeFloatResult(node.ao, 1)),
                    'ao'
                );
            } else if (socket === 'IOR') {
                result = makeFloatResult(node.ior, 1.5);
            }
        }

        if (!result && type === 'opticsBsdf') {
            if (socket === 'BSDF') {
                const opticsBaseColor = evaluateShaderNodeOutputTracked(context, node.id, 'Base Color');
                const opticsNormal = evaluateShaderNodeOutputTracked(context, node.id, 'Normal');
                const opticsAo = evaluateShaderNodeOutputTracked(context, node.id, 'AO');
                const opticsRoughness = evaluateShaderNodeOutputTracked(context, node.id, 'Roughness');
                const opticsAlpha = evaluateShaderNodeOutputTracked(context, node.id, 'Alpha');
                evaluateShaderNodeOutputTracked(context, node.id, 'Reflection Tint');
                evaluateShaderNodeOutputTracked(context, node.id, 'Refraction Tint');
                evaluateShaderNodeOutputTracked(context, node.id, 'Reflection');
                evaluateShaderNodeOutputTracked(context, node.id, 'Refraction');
                result = makeSurfaceResult({
                    mode: 'lit',
                    blendMode: 'normal',
                    baseColor: opticsBaseColor,
                    normal: opticsNormal,
                    ao: opticsAo,
                    roughness: opticsRoughness,
                    metalness: makeFloatResult(0, 0),
                    emissive: makeColorResult('#000000', '#000000'),
                    alpha: opticsAlpha
                });
            } else if (socket === 'Base Color') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Base Color', makeColorResult(node.baseColor, '#ffffff')),
                    'color'
                );
            } else if (socket === 'Reflection Tint') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Reflection Tint', makeColorResult(node.reflectionTint, '#ffffff')),
                    'color'
                );
            } else if (socket === 'Refraction Tint') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Refraction Tint', makeColorResult(node.refractionTint, '#ffffff')),
                    'color'
                );
            } else if (socket === 'Reflection') {
                result = getLinkedMaskModulatedScalarInputValue(
                    context,
                    node,
                    'Reflection',
                    makeFloatResult(node.reflection, 0.5),
                    'roughness'
                );
            } else if (socket === 'Refraction') {
                result = getLinkedMaskModulatedScalarInputValue(
                    context,
                    node,
                    'Refraction',
                    makeFloatResult(node.refraction, 0),
                    'roughness'
                );
            } else if (socket === 'Roughness') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Roughness', makeFloatResult(node.roughness, 0.1)),
                    'roughness'
                );
            } else if (socket === 'Alpha') {
                result = coerceShaderGraphResultToAlphaMask(
                    getLinkedInputValue(context, node, 'Alpha', makeFloatResult(node.alpha, 1))
                );
            } else if (socket === 'AO') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'AO', makeFloatResult(node.ao, 1)),
                    'ao'
                );
            } else if (socket === 'Normal') {
                result = getLinkedInputValue(context, node, 'Normal', null);
            } else if (socket === 'IOR') {
                result = makeFloatResult(node.ior, 1.45);
            }
        }

        if (!result && type === 'subsurfaceBsdf') {
            if (socket === 'BSDF') {
                result = makeSurfaceResult({
                    mode: 'lit',
                    blendMode: 'normal',
                    baseColor: evaluateShaderNodeOutputTracked(context, node.id, 'Base Color'),
                    normal: evaluateShaderNodeOutputTracked(context, node.id, 'Normal'),
                    ao: evaluateShaderNodeOutputTracked(context, node.id, 'AO'),
                    roughness: evaluateShaderNodeOutputTracked(context, node.id, 'Roughness'),
                    metalness: makeFloatResult(0, 0),
                    emissive: evaluateShaderNodeOutputTracked(context, node.id, 'Emission'),
                    alpha: evaluateShaderNodeOutputTracked(context, node.id, 'Alpha'),
                    subsurfaceColor: evaluateShaderNodeOutputTracked(context, node.id, 'Subsurface Color'),
                    thickness: evaluateShaderNodeOutputTracked(context, node.id, 'Thickness'),
                    strength: evaluateShaderNodeOutputTracked(context, node.id, 'Strength'),
                    viewDependency: evaluateShaderNodeOutputTracked(context, node.id, 'View Dependency'),
                    edgeStrength: evaluateShaderNodeOutputTracked(context, node.id, 'Edge Strength'),
                    edgePower: evaluateShaderNodeOutputTracked(context, node.id, 'Edge Power'),
                    transparencyMode: normalizeMaterialShaderTransparencyMode(node.transparencyMode),
                    transparencyOverlap: node.transparencyOverlap !== false,
                    alphaThreshold: clamp01(node.alphaThreshold, 0.5)
                });
            } else if (socket === 'Base Color') {
                const colorInput = getLinkedInputValue(context, node, 'Base Color', makeColorResult(node.baseColor, '#ffffff'));
                result = normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphResult(colorInput, 'color');
            } else if (socket === 'Subsurface Color') {
                const colorInput = getLinkedInputValue(context, node, 'Subsurface Color', makeColorResult(node.subsurfaceColor, '#ffffff'));
                result = normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphResult(colorInput, 'color');
            } else if (socket === 'Thickness' || socket === 'Strength' || socket === 'View Dependency' || socket === 'Edge Strength' || socket === 'Edge Power') {
                const keyBySocket = {
                    Thickness: 'thickness',
                    Strength: 'strength',
                    'View Dependency': 'viewDependency',
                    'Edge Strength': 'edgeStrength',
                    'Edge Power': 'edgePower'
                };
                const fallbackBySocket = { Thickness: 1, Strength: 1, 'View Dependency': 0.65, 'Edge Strength': 0.85, 'Edge Power': 2 };
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, socket, makeFloatResult(node[keyBySocket[socket]], fallbackBySocket[socket])),
                    'roughness'
                );
            } else if (socket === 'Roughness') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Roughness', makeFloatResult(node.roughness, 1)),
                    'roughness'
                );
            } else if (socket === 'Normal') {
                result = getLinkedInputValue(context, node, 'Normal', null);
            } else if (socket === 'Emission') {
                result = coerceShaderGraphResult(
                    getLinkedInputValue(context, node, 'Emission', makeColorResult(node.emission, '#000000')),
                    'color'
                );
            } else if (socket === 'Alpha') {
                result = coerceShaderGraphResultToAlphaMask(
                    getLinkedInputValue(context, node, 'Alpha', makeFloatResult(node.alpha, 1))
                );
            } else if (socket === 'AO') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'AO', makeFloatResult(node.ao, 1)),
                    'ao'
                );
            }
        }

        if (!result && type === 'unlit') {
            if (socket === 'Shader' || socket === 'BSDF') {
                const colorInput = getLinkedInputValue(context, node, 'Color', makeColorResult(node.color, '#ffffff'));
                const alphaInput = getLinkedInputValue(context, node, 'Alpha', makeFloatResult(node.alpha, 1));
                result = makeSurfaceResult({
                    mode: 'unlit',
                    blendMode: 'normal',
                    baseColor: normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphSurfacePreviewResult(colorInput) || makeColorResult(node.color, '#ffffff'),
                    alpha: coerceShaderGraphResultToAlphaMask(alphaInput),
                    transparencyMode: normalizeMaterialShaderTransparencyMode(node.transparencyMode),
                    transparencyOverlap: node.transparencyOverlap !== false,
                    alphaThreshold: clamp01(node.alphaThreshold, 0.5)
                });
            } else if (socket === 'Color') {
                const colorInput = getLinkedInputValue(context, node, 'Color', makeColorResult(node.color, '#ffffff'));
                result = normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphSurfacePreviewResult(colorInput);
            } else if (socket === 'Alpha') {
                result = coerceShaderGraphResultToAlphaMask(
                    getLinkedInputValue(context, node, 'Alpha', makeFloatResult(node.alpha, 1))
                );
            }
        }

        if (!result && type === 'emission') {
            if (socket === 'Shader' || socket === 'BSDF') {
                const colorInput = evaluateShaderNodeOutputTracked(context, node.id, 'Color');
                const strengthInput = evaluateShaderNodeOutputTracked(context, node.id, 'Strength');
                const color = colorInput?.kind === 'color' ? getColorResultValue(colorInput) : null;
                const radiance = color
                    ? getEmissionRadiance(color, getFloatResultValue(strengthInput, 1))
                    : null;
                const peak = radiance ? Math.max(radiance.r, radiance.g, radiance.b) : 0;
                result = makeSurfaceResult({
                    mode: 'lit',
                    blendMode: 'normal',
                    baseColor: makeColorResult('#000000', '#000000'),
                    emissive: radiance ? makeColorResult(peak > 0
                        ? { r: radiance.r / peak, g: radiance.g / peak, b: radiance.b / peak }
                        : { r: 0, g: 0, b: 0 }) : colorInput,
                    emissiveIntensity: radiance ? makeFloatResult(peak, 0) : strengthInput
                });
            } else if (socket === 'Color') {
                const colorInput = getLinkedInputValue(context, node, 'Color', makeColorResult(node.color, '#ffffff'));
                result = normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphResult(colorInput, 'color');
            } else if (socket === 'Strength') {
                result = coerceShaderGraphResultToScalarChannel(
                    getLinkedInputValue(context, node, 'Strength', makeFloatResult(node.strength, 1)),
                    'roughness'
                );
            }
        }

        if (!result && type === 'additive') {
            if (socket === 'Shader' || socket === 'BSDF') {
                const colorInput = getLinkedInputValue(context, node, 'Color', makeColorResult(node.color, '#ffffff'));
                result = makeSurfaceResult({
                    mode: 'unlit',
                    blendMode: 'additive',
                    baseColor: normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphSurfacePreviewResult(colorInput) || makeColorResult(node.color, '#ffffff')
                });
            } else if (socket === 'Color') {
                const colorInput = getLinkedInputValue(context, node, 'Color', makeColorResult(node.color, '#ffffff'));
                result = normalizeShaderGraphTextureLikeResult(colorInput) || coerceShaderGraphSurfacePreviewResult(colorInput);
            }
        }

        if (!result && type === 'mixShader' && socket === 'Shader') {
            const visible = resolveShaderGraphHoldoutSurface(context, { from: node.id, fromSocket: socket });
            if (visible.link && visible.link.from !== node.id) {
                result = evaluateShaderNodeOutput(context, visible.link.from, visible.link.fromSocket);
            }
        }

        if (!result && type === 'mixShader' && socket === 'Shader') {
            const factor = getLinkedInputValue(context, node, 'Factor', makeFloatResult(node.factor, 0.5));
            const shaderA = coerceShaderGraphResultToSurfaceValue(getLinkedInputValue(context, node, 'Shader A', null));
            const shaderB = coerceShaderGraphResultToSurfaceValue(getLinkedInputValue(context, node, 'Shader B', null));
                result = makeSurfaceResult(
                    mixShaderSurfaceValues(
                        shaderA,
                        shaderB,
                        getFloatResultValue(factor, Number(node.factor) || 0.5),
                    normalizeShaderBlendMode(node.mode)
                )
            );
        }

        if (!result && type === 'time') {
            const runtimeContext = context.runtimeContext || null;
            const runtimeElapsedTime = runtimeContext ? runtimeContext.elapsedTime : undefined;
            const runtimeDeltaTime = runtimeContext ? runtimeContext.deltaTime : undefined;
            const elapsedTime = Number.isFinite(Number(runtimeElapsedTime))
                ? Number(runtimeElapsedTime)
                : 0;
            const deltaTime = Number.isFinite(Number(runtimeDeltaTime))
                ? Number(runtimeDeltaTime)
                : (1 / 60);
            if (socket === 'Time') result = makeFloatResult(elapsedTime, 0);
            else if (socket === 'Sine Time') result = makeFloatResult(Math.sin(elapsedTime), 0);
            else if (socket === 'Cos Time') result = makeFloatResult(Math.cos(elapsedTime), 1);
            else if (socket === 'Delta Time') result = makeFloatResult(deltaTime, 1 / 60);
        }

        if (!result && type === 'cameraData') {
            const runtimeCamera = context.runtimeContext && context.runtimeContext.camera;
            const runtimeNear = runtimeCamera ? runtimeCamera.near : undefined;
            const runtimeFar = runtimeCamera ? runtimeCamera.far : undefined;
            const near = Number.isFinite(Number(runtimeNear)) ? Number(runtimeNear) : 0.1;
            const far = Number.isFinite(Number(runtimeFar)) ? Number(runtimeFar) : 1000;
            if (socket === 'View Vector') {
                result = makeVectorResult([0, 0, -1], [0, 0, -1]);
            } else if (socket === 'View Z Depth') {
                result = makeFloatResult(near / Math.max(far, 0.0001), 0);
            } else if (socket === 'View Distance') {
                result = makeFloatResult(near / Math.max(far, 0.0001), 0);
            }
        }

        if (!result && type === 'meshDepth' && (socket === 'Depth' || socket === 'Distance')) {
            const runtimeContext = context.runtimeContext || null;
            const objectMatrix = getShaderGraphRuntimeObjectMatrixElements(runtimeContext);
            const viewMatrix = getShaderGraphRuntimeCameraViewMatrixElements(runtimeContext);
            const worldOrigin = transformVectorByMatrix4(objectMatrix, [0, 0, 0], 1);
            const viewOrigin = transformVectorByMatrix4(viewMatrix, worldOrigin, 1);
            const distance = -viewOrigin[2];
            if (socket === 'Distance') {
                result = makeFloatResult(Math.max(0, distance), 0);
            } else if (node.normalizeByObject === true) {
                const bounds = getMeshDepthViewBounds(runtimeContext?.object, runtimeContext?.camera);
                const near = bounds ? bounds.near : 0;
                const far = bounds ? bounds.far : 1;
                result = makeFloatResult(1 - Math.max(0, Math.min(1, (distance - near) / Math.max(far - near, 0.0001))), 1);
            } else {
                const start = getFloatResultValue(getLinkedInputValue(context, node, 'Start', makeFloatResult(node.start, 0)), 0);
                const end = getFloatResultValue(getLinkedInputValue(context, node, 'End', makeFloatResult(node.end, 10)), 10);
                result = makeFloatResult(Math.max(0, Math.min(1, (distance - start) / Math.max(end - start, 0.0001))), 0);
            }
        }

        if (!result && type === 'zDepth') {
            getLinkedInputState(context, node, 'Transition', makeFloatResult(node.transition, 0.25));
            getLinkedInputState(context, node, 'Hardness', makeFloatResult(node.hardness, 0.5));
            getLinkedInputState(context, node, 'Radius', makeFloatResult(node.radius, 1));
        }

        if (!result && type === 'objectInfo') {
            const runtimeObject = context.runtimeContext && context.runtimeContext.object;
            const runtimeGameObject = resolveShaderGraphRuntimeGameObject(runtimeObject);
            if (socket === 'Location') {
                const position = runtimeGameObject && runtimeGameObject.position
                    ? runtimeGameObject.position
                    : (runtimeObject && runtimeObject.position ? runtimeObject.position : { x: 0, y: 0, z: 0 });
                result = makeVectorResult([Number(position.x) || 0, Number(position.y) || 0, Number(position.z) || 0], [0, 0, 0]);
            } else if (socket === 'Color') {
                result = makeColorResult(resolveShaderGraphObjectInfoColor(runtimeObject), '#ffffff');
            } else if (socket === 'Object Index' || socket === 'Random') {
                result = makeFloatResult(hashShaderGraphStringToUnitFloat(resolveShaderGraphObjectInfoContextId(runtimeObject) || 'object'), 0);
            } else if (socket === 'Material Index') {
                const group = context.runtimeContext && context.runtimeContext.group;
                const materialIndex = Number(group && group.materialIndex);
                result = makeFloatResult(Number.isFinite(materialIndex) ? materialIndex : 0, 0);
            }
        }

        if (!result && type === 'mixColor' && socket === 'Color') {
            const factorState = getLinkedInputState(context, node, 'Factor', makeFloatResult(node.factor, 0.5));
            const colorAState = getLinkedInputState(context, node, 'Color A', makeColorResult(node.colorA, '#ffffff'));
            const colorBState = getLinkedInputState(context, node, 'Color B', makeColorResult(node.colorB, '#000000'));
            const factor = coerceShaderGraphResult(getResolvedInputStateValue(factorState), 'float');
            const colorA = coerceShaderGraphResult(getResolvedInputStateValue(colorAState), 'color');
            const colorB = coerceShaderGraphResult(getResolvedInputStateValue(colorBState), 'color');
            if (colorA && colorA.kind === 'color' && colorB && colorB.kind === 'color') {
                result = {
                    kind: 'color',
                    value: blendColorValues(
                        normalizeShaderBlendMode(node.mode),
                        colorA.value,
                        colorB.value,
                        factor && factor.value
                    )
                };
            }
        }

        if (!result && type === 'hueSaturation' && socket === 'Color') {
            const colorState = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            const hueState = getLinkedInputState(context, node, 'Hue', makeFloatResult(node.hue, 0.5));
            const saturationState = getLinkedInputState(context, node, 'Saturation', makeFloatResult(node.saturation, 1));
            const valueState = getLinkedInputState(context, node, 'Value', makeFloatResult(node.value, 1));
            const factorState = getLinkedInputState(context, node, 'Factor', makeFloatResult(node.factor, 1));
            const color = coerceShaderGraphResult(getResolvedInputStateValue(colorState), 'color');
            const hue = coerceShaderGraphResult(getResolvedInputStateValue(hueState), 'float');
            const saturation = coerceShaderGraphResult(getResolvedInputStateValue(saturationState), 'float');
            const value = coerceShaderGraphResult(getResolvedInputStateValue(valueState), 'float');
            const factor = coerceShaderGraphResult(getResolvedInputStateValue(factorState), 'float');
            if (color && color.kind === 'color') {
                result = {
                    kind: 'color',
                    value: adjustHueSaturationColor(
                        color.value,
                        getFloatResultValue(hue, 0.5),
                        getFloatResultValue(saturation, 1),
                        getFloatResultValue(value, 1),
                        getFloatResultValue(factor, 1)
                    )
                };
            }
        }

        if (!result && type === 'brightnessContrast' && socket === 'Color') {
            const colorState = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            const brightnessState = getLinkedInputState(context, node, 'Brightness', makeFloatResult(node.brightness, 0));
            const contrastState = getLinkedInputState(context, node, 'Contrast', makeFloatResult(node.contrast, 0));
            const color = coerceShaderGraphResult(getResolvedInputStateValue(colorState), 'color');
            const brightness = coerceShaderGraphResult(getResolvedInputStateValue(brightnessState), 'float');
            const contrast = coerceShaderGraphResult(getResolvedInputStateValue(contrastState), 'float');
            if (color && color.kind === 'color') {
                result = {
                    kind: 'color',
                    value: adjustBrightnessContrastColor(
                        color.value,
                        getFloatResultValue(brightness, 0),
                        getFloatResultValue(contrast, 0)
                    )
                };
            }
        }

        if (!result && type === 'gamma' && socket === 'Color') {
            const colorState = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            const gammaState = getLinkedInputState(context, node, 'Gamma', makeFloatResult(node.gamma, 1));
            const color = coerceShaderGraphResult(getResolvedInputStateValue(colorState), 'color');
            const gamma = coerceShaderGraphResult(getResolvedInputStateValue(gammaState), 'float');
            if (color && color.kind === 'color') {
                result = {
                    kind: 'color',
                    value: adjustGammaColor(color.value, getFloatResultValue(gamma, 1))
                };
            }
        }

        if (!result && type === 'invertColor' && socket === 'Color') {
            const colorState = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            const factorState = getLinkedInputState(context, node, 'Factor', makeFloatResult(node.factor, 1));
            const color = coerceShaderGraphResult(getResolvedInputStateValue(colorState), 'color');
            const factor = coerceShaderGraphResult(getResolvedInputStateValue(factorState), 'float');
            if (color && color.kind === 'color') {
                result = {
                    kind: 'color',
                    value: invertColorValue(color.value, getFloatResultValue(factor, 1))
                };
            }
        }

        if (!result && type === 'colorRamp' && (socket === 'Color' || socket === 'Alpha')) {
            const factorState = getLinkedInputState(context, node, 'Factor', makeFloatResult(node.factor, 0.5));
            const rawFactor = getResolvedInputStateValue(factorState);
            const factor = coerceShaderGraphResult(rawFactor, 'float');
            const resolvedRamp = resolveShaderGraphColorRampStopColors(context, node);
            if (rawFactor && rawFactor.kind === 'texture' && socket === 'Color') {
                result = {
                    kind: 'colorRampTexture',
                    value: rawFactor.value,
                    channel: rawFactor.channel || 'Color',
                    ramp: resolvedRamp
                };
            } else if (factor && factor.kind === 'float') {
                const evaluated = evaluateColorRamp(resolvedRamp, factor.value);
                result = socket === 'Alpha'
                    ? makeFloatResult(evaluated.alpha, 1)
                    : { kind: 'color', value: evaluated.color };
            }
        }

        if (!result && type === 'math' && socket === 'Value') {
            const valueAState = getLinkedInputState(context, node, 'Value A', makeFloatResult(node.valueA, 0));
            const valueBState = getLinkedInputState(context, node, 'Value B', makeFloatResult(node.valueB, 0));
            const valueCState = getLinkedInputState(context, node, 'Value C', makeFloatResult(node.valueC, 0));
            if (!allInputStatesResolved(valueAState, valueBState, valueCState)) {
                result = null;
            } else {
                const valueA = getResolvedInputStateValue(valueAState);
                const valueB = getResolvedInputStateValue(valueBState);
                const valueC = getResolvedInputStateValue(valueCState);
                const a = valueA && valueA.kind === 'float' ? valueA.value : 0;
                const b = valueB && valueB.kind === 'float' ? valueB.value : 0;
                const c = valueC && valueC.kind === 'float' ? valueC.value : 0;
                const operation = String(node.operation || 'Add');
                if (operation === 'Add') result = makeFloatResult(a + b);
                else if (operation === 'Subtract') result = makeFloatResult(a - b);
                else if (operation === 'Multiply') result = makeFloatResult(a * b);
                else if (operation === 'Divide') result = makeFloatResult(b === 0 ? 0 : a / b);
                else if (operation === 'Power') result = makeFloatResult(Math.pow(Math.max(a, 0), b));
                else if (operation === 'Square Root') result = makeFloatResult(Math.sqrt(Math.max(a, 0)));
                else if (operation === 'Absolute') result = makeFloatResult(Math.abs(a));
                else if (operation === 'Minimum') result = makeFloatResult(Math.min(a, b));
                else if (operation === 'Maximum') result = makeFloatResult(Math.max(a, b));
                else if (operation === 'Less Than') result = makeFloatResult(a < b ? 1 : 0);
                else if (operation === 'Greater Than') result = makeFloatResult(a > b ? 1 : 0);
                else if (operation === 'Round') result = makeFloatResult(Math.floor(a + 0.5));
                else if (operation === 'Floor') result = makeFloatResult(Math.floor(a));
                else if (operation === 'Ceil') result = makeFloatResult(Math.ceil(a));
                else if (operation === 'Fraction') result = makeFloatResult(a - Math.floor(a));
                else if (operation === 'Modulo') result = makeFloatResult(b === 0 ? 0 : ((a % b) + b) % b);
                else if (operation === 'Sine') result = makeFloatResult(Math.sin(a));
                else if (operation === 'Cosine') result = makeFloatResult(Math.cos(a));
                else if (operation === 'Ping Pong') {
                    const period = Math.max(Math.abs(b), 0.000001);
                    const wrapped = ((a % (period * 2)) + period * 2) % (period * 2);
                    result = makeFloatResult(period - Math.abs(wrapped - period));
                } else if (operation === 'Wrap') {
                    const range = c - b;
                    result = makeFloatResult(Math.abs(range) < 0.000001 ? b : (((a - b) % range + range) % range) + b);
                } else if (operation === 'Snap') {
                    result = makeFloatResult(Math.abs(b) < 0.000001 ? a : Math.floor(a / b) * b);
                }
            }
        }

        if (!result && type === 'mapRange' && socket === 'Result') {
            const value = getLinkedInputState(context, node, 'Value', makeFloatResult(0, 0));
            const fromMin = getLinkedInputState(context, node, 'From Min', makeFloatResult(node.fromMin, 0));
            const fromMax = getLinkedInputState(context, node, 'From Max', makeFloatResult(node.fromMax, 1));
            const toMin = getLinkedInputState(context, node, 'To Min', makeFloatResult(node.toMin, 0));
            const toMax = getLinkedInputState(context, node, 'To Max', makeFloatResult(node.toMax, 1));
            const scalarValues = [value, fromMin, fromMax, toMin, toMax].map((entry) => {
                const input = getResolvedInputStateValue(entry);
                if (input && input.kind === 'vector') {
                    const vector = getVectorResultValue(input, [0, 0, 0]);
                    return makeFloatResult(Math.hypot(vector[0], vector[1], vector[2]), 0);
                }
                return coerceShaderGraphResult(input, 'float');
            });
            if (scalarValues.every((entry) => entry && entry.kind === 'float')) {
                result = makeFloatResult(remapRangeValue(
                    scalarValues[0].value,
                    scalarValues[1].value,
                    scalarValues[2].value,
                    scalarValues[3].value,
                    scalarValues[4].value,
                    node.clamp !== false,
                    String(node.mode || 'Linear')
                ), 0);
            }
        }

        if (!result && type === 'clamp' && socket === 'Result') {
            const value = getLinkedInputState(context, node, 'Value', makeFloatResult(0, 0));
            const min = getLinkedInputState(context, node, 'Min', makeFloatResult(node.min, 0));
            const max = getLinkedInputState(context, node, 'Max', makeFloatResult(node.max, 1));
            if ([value, min, max].every((entry) => entry.value && entry.value.kind === 'float')) {
                result = makeFloatResult(clampRangeValue(value.value.value, min.value.value, max.value.value), 0);
            }
        }

        if (!result && type === 'floatCurve' && socket === 'Value') {
            const factor = getLinkedInputState(context, node, 'Factor', makeFloatResult(0, 0));
            if (factor.value && factor.value.kind === 'float') {
                result = makeFloatResult(evaluateFloatCurve(node.curve, factor.value.value), 0);
            }
        }

        if (!result && type === 'rgbToBw' && socket === 'Value') {
            const color = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            if (color.value && color.value.kind === 'color') result = makeFloatResult(colorToLuminance(color.value.value), 0);
        }

        if (!result && type === 'shadowMask' && socket === 'Mask') {
            result = makeFloatResult(0, 0);
        }

        if (!result && type === 'shaderToRgb' && socket === 'Color') {
            const shader = getLinkedInputValue(context, node, 'Shader', null);
            result = coerceShaderGraphSurfacePreviewResult(shader);
        }

        if (!result && type === 'shaderToRgb' && socket === 'Value') {
            const shader = getLinkedInputValue(context, node, 'Shader', null);
            result = coerceShaderGraphResultToMaskFloat(shader);
        }

        if (!result && type === 'separateColor') {
            const color = getLinkedInputState(context, node, 'Color', makeColorResult('#ffffff'));
            if (color.value && color.value.kind === 'color') {
                const components = getSeparateColorComponents(color.value.value, String(node.mode || 'RGB'));
                result = makeFloatResult(components[getColorComponentSocketIndex(socket)] || 0, 0);
            }
        }

        if (!result && type === 'combineColor' && socket === 'Color') {
            const red = getLinkedInputState(context, node, 'Red/Hue', makeFloatResult(0, 0));
            const green = getLinkedInputState(context, node, 'Green/Saturation', makeFloatResult(0, 0));
            const blue = getLinkedInputState(context, node, 'Blue/Value', makeFloatResult(0, 0));
            if ([red, green, blue].every((entry) => entry.value && entry.value.kind === 'float')) {
                result = makeColorResult(makeColorFromComponents(
                    red.value.value,
                    green.value.value,
                    blue.value.value,
                    String(node.mode || 'RGB')
                ));
            }
        }

        if (!result && type === 'separateXYZ') {
            const vector = getLinkedInputState(context, node, 'Vector', makeVectorResult([0, 0, 0], [0, 0, 0]));
            const vectorValue = coerceShaderGraphResult(getResolvedInputStateValue(vector), 'vector');
            if (vectorValue && vectorValue.kind === 'vector') {
                const components = getVectorResultValue(vectorValue, [0, 0, 0]);
                result = makeFloatResult(components[getVectorComponentSocketIndex(socket)] || 0, 0);
            }
        }

        if (!result && type === 'combineXYZ' && socket === 'Vector') {
            const x = coerceShaderGraphResult(getLinkedInputValue(context, node, 'X', makeFloatResult(0, 0)), 'float');
            const y = coerceShaderGraphResult(getLinkedInputValue(context, node, 'Y', makeFloatResult(0, 0)), 'float');
            const z = coerceShaderGraphResult(getLinkedInputValue(context, node, 'Z', makeFloatResult(0, 0)), 'float');
            if (x && y && z) {
                result = makeVectorResult([
                    getFloatResultValue(x, 0),
                    getFloatResultValue(y, 0),
                    getFloatResultValue(z, 0)
                ], [0, 0, 0]);
            }
        }

        if (!result && type === 'vectorTransform' && socket === 'Vector') {
            const vector = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Vector', makeVectorResult([0, 0, 0], [0, 0, 0])),
                'vector'
            );
            if (vector && vector.kind === 'vector') {
                result = makeVectorResult(
                    evaluateVectorTransformValue(
                        vector.value,
                        node.vectorType || 'Vector',
                        node.convertFrom || 'Object',
                        node.convertTo || 'World',
                        context.runtimeContext || null
                    ),
                    [0, 0, 0]
                );
            }
        }

        if (!result && type === 'vectorRotate' && socket === 'Vector') {
            const vector = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Vector', makeVectorResult([0, 0, 0], [0, 0, 0])),
                'vector'
            );
            const center = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Center', makeVectorResult(node.center || [0, 0, 0], [0, 0, 0])),
                'vector'
            );
            const axis = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Axis', makeVectorResult(node.axis || [0, 0, 1], [0, 0, 1])),
                'vector'
            );
            const angle = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Angle', makeFloatResult(node.angle, 0)),
                'float'
            );
            const rotation = coerceShaderGraphResult(
                getLinkedInputValue(context, node, 'Rotation', makeVectorResult(node.rotation || [0, 0, 0], [0, 0, 0])),
                'vector'
            );
            if (vector && center && axis && angle && rotation) {
                result = makeVectorResult(
                    evaluateVectorRotateValue(
                        vector.value,
                        center.value,
                        axis.value,
                        angle.value,
                        rotation.value,
                        node.mode || 'Axis Angle',
                        node.invert === true
                    ),
                    [0, 0, 0]
                );
            }
        }

        if (!result && type === 'mapping' && socket === 'Vector') {
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Direction', makeVectorResult(node.direction || [0, 0, 1], [0, 0, 1]));
            getLinkedInputState(context, node, 'Location', makeFloatResult(0, 0));
            getLinkedInputState(context, node, 'Rotation', makeFloatResult(0, 0));
            getLinkedInputState(context, node, 'Scale', makeFloatResult(1, 1));
        }

        if (!result && type === 'gradientTexture' && (socket === 'Factor' || socket === 'Color')) {
            getLinkedInputState(context, node, 'Vector', null);
        }

        if (!result && type === 'checkerTexture' && (socket === 'Factor' || socket === 'Color')) {
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Scale', makeFloatResult(node.scale, 5));
            getLinkedInputState(context, node, 'Color A', makeColorResult(node.colorA, '#ffffff'));
            getLinkedInputState(context, node, 'Color B', makeColorResult(node.colorB, '#111111'));
        }

        if (!result && type === 'noiseTexture' && (socket === 'Factor' || socket === 'Color')) {
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Scale', makeFloatResult(node.scale, 5));
            getLinkedInputState(context, node, 'Detail', makeFloatResult(node.detail, 8));
            getLinkedInputState(context, node, 'Roughness', makeFloatResult(node.roughness, 0.5));
            getLinkedInputState(context, node, 'Distortion', makeFloatResult(node.distortion, 0));
        }

        if (!result && type === 'voronoiTexture' && (socket === 'Distance' || socket === 'Color' || socket === 'Position')) {
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Scale', makeFloatResult(node.scale, 5));
            getLinkedInputState(context, node, 'Randomness', makeFloatResult(node.randomness, 1));
            getLinkedInputState(context, node, 'Smoothness', makeFloatResult(node.smoothness, 0));
        }

        if (!result && type === 'brickTexture' && (socket === 'Factor' || socket === 'Color')) {
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Scale', makeFloatResult(node.scale, 5));
            getLinkedInputState(context, node, 'Mortar Size', makeFloatResult(node.mortarSize, 0.05));
            getLinkedInputState(context, node, 'Color A', makeColorResult(node.colorA, '#8d4b32'));
            getLinkedInputState(context, node, 'Color B', makeColorResult(node.colorB, '#5c3024'));
            getLinkedInputState(context, node, 'Mortar Color', makeColorResult(node.mortarColor, '#2a2a2a'));
        }

        if (!result && isShaderGraphTextureSampleNodeType(type) && (socket === 'Color' || socket === 'Alpha')) {
            const pickerPath = normalizeTexturePath(node.path);
            const image = type === 'imageTexture'
                ? getLinkedInputState(context, node, 'Image', { kind: 'texturePath', value: pickerPath }).value
                : null;
            getLinkedInputState(context, node, 'Vector', null);
            getLinkedInputState(context, node, 'Tiling', makeFloatResult(1, 1));
            getLinkedInputState(context, node, 'Offset', makeFloatResult(0, 0));
            if (type === 'playVideo') {
                getLinkedInputState(context, node, 'Time', makeFloatResult(node.time, 0));
            }
            const path = (image?.kind === 'texturePath' && image.value) || pickerPath;
            if (path) result = { kind: 'texture', value: path, channel: socket, nodeId: node.id, mapProp: node.mapProp || '' };
        }

        if (!result && type === 'flipbook' && (socket === 'Color' || socket === 'Alpha')) {
            getLinkedInputState(context, node, 'UV', null);
            getLinkedInputState(context, node, 'Columns', makeFloatResult(node.columns, 4));
            getLinkedInputState(context, node, 'Rows', makeFloatResult(node.rows, 4));
            if (node.angleBased === true) {
                getLinkedInputState(context, node, 'Angle', makeFloatResult(node.angle, 0));
                getLinkedInputState(context, node, 'Self Angle', null);
            }
            else getLinkedInputState(context, node, 'Speed', makeFloatResult(node.speed, 12));
            getLinkedInputState(context, node, 'Frame', makeFloatResult(node.frame, 0));
            const path = normalizeTexturePath(node.path);
            if (path) result = { kind: 'texture', value: path, channel: socket, nodeId: node.id, mapProp: node.mapProp || '' };
        }

        if (!result && type === 'normalMap' && socket === 'Normal') {
            const color = getLinkedInputValue(context, node, 'Color', null);
            const strength = getLinkedInputValue(context, node, 'Strength', makeFloatResult(node.strength, 1));
            if (color && color.kind === 'texture') {
                result = {
                    kind: 'normalTexture',
                    value: color.value,
                    channel: color.channel || 'Color',
                    strength: Math.max(0, getFloatResultValue(strength, 1)),
                    invertGreen: node.invertGreen === true,
                    space: String(node.space || 'Tangent'),
                    sourceNodeId: color.nodeId || '',
                    sourceMapProp: color.mapProp || ''
                };
            }
        }

        if (!result && type === 'bump' && socket === 'Normal') {
            const height = getLinkedInputValue(context, node, 'Height', null);
            const strength = getLinkedInputValue(context, node, 'Strength', makeFloatResult(node.strength, 1));
            const distance = getLinkedInputValue(context, node, 'Distance', makeFloatResult(node.distance, 1));
            if (height && height.kind === 'texture') {
                result = {
                    kind: 'bumpTexture',
                    value: height.value,
                    channel: height.channel || 'Color',
                    strength: Math.max(0, getFloatResultValue(strength, 1)),
                    distance: Math.max(0, getFloatResultValue(distance, 1)),
                    sourceNodeId: height.nodeId || '',
                    sourceMapProp: height.mapProp || ''
                };
            }
        }

        if (!result && type === 'waterRipple' && (socket === 'Normal' || socket === 'Color')) {
            // Preserve the upstream dependency chain for texture loading and GPU compilation.
            // Runtime ripple outputs are evaluated per fragment and cannot be represented on the CPU.
            if (socket === 'Normal') getLinkedInputValue(context, node, 'Normal', null);
            getLinkedInputValue(context, node, 'Ripple Texture', null);
            getLinkedInputValue(context, node, 'Linear Velocity', makeVectorResult(node.linearVelocity, [0, 0, 0]));
            if (socket === 'Color') result = makeColorResult('#ffffff');
        }

        if (!result && type === 'getObjectData') {
            const values = resolveMaterialShaderGraphRuntimeObjectDataValues(node, context.runtimeContext);
            if (socket === 'Position' || socket === 'Rotation' || socket === 'Velocity' || socket === 'Scale') {
                result = makeVectorResult(values[socket], socket === 'Scale' ? [1, 1, 1] : [0, 0, 0]);
            } else if (socket === 'Speed' || socket === 'Radius' || socket === 'Count' || socket === 'Objects') {
                result = makeFloatResult(values[socket], 0);
            }
        }

        if (context.cache) context.cache.set(key, result);
        const currentFrame = context.dependencyFrames && context.dependencyFrames[context.dependencyFrames.length - 1];
        if (currentFrame && context.dependenciesByKey) {
            context.dependenciesByKey.set(key, new Set(currentFrame.nodeIds));
        }
        return result;
    } finally {
        if (context.dependencyFrames) context.dependencyFrames.pop();
        if (context.stack) context.stack.pop();
    }
}

function evaluateMaterialOutputInput(graph, inputSocket, context = null, outputKey = null) {
    const evaluationContext = context || createGraphEvaluationContext(graph);
    const clonedGraph = evaluationContext.graph;
    const link = clonedGraph.links.find((entry) => (
        entry
        && entry.to === MATERIAL_OUTPUT_NODE_ID
        && entry.toSocket === inputSocket
    ));
    if (!link) return null;
    const result = evaluateShaderNodeOutput(evaluationContext, link.from, link.fromSocket);
    if (outputKey && evaluationContext.outputDependencies) {
        const linkedKey = `${link.from}:${link.fromSocket}`;
        const dependencies = evaluationContext.dependenciesByKey.get(linkedKey) || new Set([link.from]);
        evaluationContext.outputDependencies[outputKey] = [...dependencies].filter(Boolean).sort();
    }
    return result;
}

function getMaterialHoldoutSurface(context) {
    return context.holdoutSurface ??= resolveShaderGraphHoldoutSurface(
        context, findMaterialOutputLink(context.graph, 'Surface')
    );
}

function evaluateMaterialSurfaceInfo(graph, context = null) {
    const evaluationContext = context || createGraphEvaluationContext(graph);
    const { link: surfaceLink, coverage } = getMaterialHoldoutSurface(evaluationContext);
    if (coverage === 1) {
        const link = findMaterialOutputLink(evaluationContext.graph, 'Surface');
        return { mode: 'holdout', link, sourceNodeId: link.from };
    }
    if (!surfaceLink) return null;
    const info = evaluateLinkedMaterialSurfaceInfo(evaluationContext, surfaceLink);
    return coverage ? { ...info, holdoutCoverage: coverage } : info;
}

function evaluateLinkedMaterialSurfaceInfo(evaluationContext, surfaceLink) {
    const sourceNode = evaluationContext.nodesById.get(surfaceLink.from);
    if (sourceNode && (
        normalizeShaderNodeType(sourceNode.type) === 'principledBsdf'
        || normalizeShaderNodeType(sourceNode.type) === 'opticsBsdf'
    )) {
        const sourceType = normalizeShaderNodeType(sourceNode.type);
        const isPrincipled = sourceType === 'principledBsdf';
        const shadingModel = isPrincipled ? normalizePrincipledShadingModel(sourceNode.shadingModel) : 'pbr';
        const surfaceResult = isPrincipled ? evaluateShaderNodeOutput(evaluationContext, sourceNode.id, 'BSDF') : null;
        const surfaceValue = surfaceResult && surfaceResult.kind === 'surface' ? (surfaceResult.value || {}) : {};
        return {
            mode: isPrincipled ? getPrincipledSurfaceMode(shadingModel) : 'lit',
            transparencyMode: isPrincipled ? normalizeMaterialShaderTransparencyMode(sourceNode.transparencyMode) : 'blended',
            transparencyOverlap: isPrincipled ? sourceNode.transparencyOverlap !== false : true,
            alphaThreshold: isPrincipled ? clamp01(sourceNode.alphaThreshold, 0.5) : 0.5,
            phongSpecular: shadingModel === 'phong' ? getFloatResultValue(surfaceValue.phongSpecular, sourceNode.specular) : 0.5,
            phongShininess: shadingModel === 'phong' ? getFloatResultValue(surfaceValue.phongShininess, sourceNode.shininess) : 30,
            toonLightThreshold: shadingModel === 'toon'
                ? clamp01(
                    surfaceValue.toonLightThreshold !== undefined ? surfaceValue.toonLightThreshold : sourceNode.shadowThreshold,
                    0.7
                )
                : 0.7,
            link: surfaceLink,
            sourceNodeId: sourceNode.id,
            result: surfaceResult
        };
    }
    const surfaceResult = evaluateShaderNodeOutput(evaluationContext, surfaceLink.from, surfaceLink.fromSocket);
    if (!surfaceResult) {
        return {
            mode: 'unlit',
            link: surfaceLink,
            sourceNodeId: surfaceLink.from,
            result: null,
            baseColor: null
        };
    }
    if (surfaceResult.kind === 'surface') {
        return {
            mode: ['unlit', 'phong', 'lambert', 'toon'].includes(String(surfaceResult.value && surfaceResult.value.mode || ''))
                ? String(surfaceResult.value.mode)
                : 'lit',
            blendMode: surfaceResult.value && surfaceResult.value.blendMode === 'additive' ? 'additive' : 'normal',
            transparencyMode: normalizeMaterialShaderTransparencyMode(surfaceResult.value && surfaceResult.value.transparencyMode),
            transparencyOverlap: !surfaceResult.value || surfaceResult.value.transparencyOverlap !== false,
            alphaThreshold: clamp01(surfaceResult.value && surfaceResult.value.alphaThreshold, 0.5),
            phongSpecular: getFloatResultValue(surfaceResult.value && surfaceResult.value.phongSpecular, 0.5),
            phongShininess: getFloatResultValue(surfaceResult.value && surfaceResult.value.phongShininess, 30),
            toonLightThreshold: clamp01(surfaceResult.value && surfaceResult.value.toonLightThreshold, 0.7),
            emissiveIntensity: surfaceResult.value?.emissiveIntensity !== undefined
                ? Math.max(0, getFloatResultValue(surfaceResult.value.emissiveIntensity, 1))
                : undefined,
            link: surfaceLink,
            sourceNodeId: surfaceLink.from,
            result: surfaceResult
        };
    }
    const baseColor = coerceShaderGraphSurfacePreviewResult(surfaceResult);
    return {
        mode: 'unlit',
        link: surfaceLink,
        sourceNodeId: surfaceLink.from,
        result: surfaceResult,
        baseColor
    };
}

function findMaterialOutputLink(graph, socketName) {
    return (graph && Array.isArray(graph.links) ? graph.links : []).find((entry) => (
        entry
        && entry.to === MATERIAL_OUTPUT_NODE_ID
        && entry.toSocket === socketName
    )) || null;
}

function collectMaterialShaderGraphLinkDependencies(graph, rootLink) {
    const nodesById = new Map((graph && Array.isArray(graph.nodes) ? graph.nodes : [])
        .filter(Boolean)
        .map((node) => [String(node.id || ''), node]));
    const links = graph && Array.isArray(graph.links) ? graph.links : [];
    const dependencies = new Set();
    const visiting = new Set();
    const visitNode = (nodeId) => {
        const id = String(nodeId || '');
        if (!id || visiting.has(id) || dependencies.has(id)) return;
        visiting.add(id);
        dependencies.add(id);
        if (nodesById.has(id)) {
            links.forEach((link) => {
                if (link && String(link.to || '') === id) visitNode(link.from);
            });
        }
        visiting.delete(id);
    };
    if (rootLink) visitNode(rootLink.from);
    return [...dependencies].sort();
}

function assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, link, dependencySocketName = null) {
    if (!outputKey || !evaluationContext || !evaluationContext.outputDependencies || !link) return;
    const linkedKey = `${link.from}:${dependencySocketName || link.fromSocket}`;
    const dependencies = evaluationContext.dependenciesByKey.get(linkedKey) || new Set([link.from]);
    evaluationContext.outputDependencies[outputKey] = [...dependencies].filter(Boolean).sort();
}

function evaluateMaterialOutputValue(graph, outputKey, context = null) {
    const socketName = MATERIAL_OUTPUT_VALUE_SOCKETS[outputKey];
    if (!socketName) return null;

    const evaluationContext = context || createGraphEvaluationContext(graph);
    const { link: surfaceLink, coverage } = getMaterialHoldoutSurface(evaluationContext);
    const sourceNode = surfaceLink && evaluationContext.nodesById.get(surfaceLink.from);
    if (coverage === 1) return createDefaultSurfaceOutputResult(outputKey);
    const directLink = findMaterialOutputLink(evaluationContext.graph, socketName);
    if (directLink) {
        let result = evaluateShaderNodeOutput(evaluationContext, directLink.from, directLink.fromSocket);
        if (outputKey === 'alpha') result = coerceShaderGraphResultToAlphaMask(result);
        else if (outputKey === 'roughness' || outputKey === 'metalness' || outputKey === 'ao') {
            result = coerceShaderGraphResultToScalarChannel(result, outputKey);
        }
        assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, directLink);
        return result;
    }

    if (!surfaceLink) return null;

    const principledSpec = getPrincipledOutputSpec(outputKey);
    if (sourceNode && normalizeShaderNodeType(sourceNode.type) === 'principledBsdf' && principledSpec) {
        const shadingModel = normalizePrincipledShadingModel(sourceNode.shadingModel);
        if (outputKey === 'roughness' && shadingModel === 'phong') {
            const shininessResult = evaluateShaderNodeOutput(evaluationContext, sourceNode.id, 'Shininess');
            assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, surfaceLink, 'Shininess');
            return makeFloatResult(getPhongRoughnessFromShininess(getFloatResultValue(shininessResult, sourceNode.shininess)), 1);
        }
        if (outputKey === 'roughness' && (shadingModel === 'lambert' || shadingModel === 'toon')) {
            assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, surfaceLink);
            return makeFloatResult(1, 1);
        }
        if (outputKey === 'metalness' && shadingModel !== 'pbr') {
            assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, surfaceLink);
            return makeFloatResult(0, 0);
        }
        const result = evaluateShaderNodeOutput(evaluationContext, sourceNode.id, principledSpec.socket);
        assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, surfaceLink, principledSpec.socket);
        return result;
    }

    const surfaceResult = evaluateShaderNodeOutput(evaluationContext, surfaceLink.from, surfaceLink.fromSocket);
    assignMaterialOutputDependenciesForLink(evaluationContext, outputKey, surfaceLink);
    if (surfaceResult && surfaceResult.kind === 'surface' && surfaceResult.value) {
        return surfaceResult.value[outputKey] || null;
    }
    if (outputKey === 'baseColor') {
        return coerceShaderGraphSurfacePreviewResult(surfaceResult);
    }
    return null;
}

function isMeshBasicMaterialLike(material) {
    if (!material) return false;
    return !!(
        material.isMeshBasicMaterial
        || String(material.type || '') === 'MeshBasicMaterial'
    );
}

function applyNativeUnlitMaterialSurface(material, baseColorValue, THREERef) {
    if (!material || !baseColorValue) return false;
    const isBasicMaterial = isMeshBasicMaterialLike(material);
    if (baseColorValue.kind === 'color') {
        if (isBasicMaterial || material.emissive === undefined) {
            return setMaterialColorProperty(material, 'color', baseColorValue.value, THREERef);
        }
        setMaterialColorProperty(material, 'color', '#000000', THREERef);
        return setMaterialColorProperty(material, 'emissive', baseColorValue.value, THREERef);
    }
    if (baseColorValue.kind === 'texture' || baseColorValue.kind === 'colorRampTexture') {
        if (isBasicMaterial || material.emissive === undefined) {
            return setMaterialColorWhite(material, THREERef);
        }
        if (material.map && material.emissiveMap !== material.map) material.emissiveMap = material.map;
        material.map = null;
        setMaterialColorProperty(material, 'color', '#000000', THREERef);
        return setMaterialColorProperty(material, 'emissive', '#ffffff', THREERef);
    }
    return false;
}

function setMaterialColorProperty(material, property, colorValue, THREERef) {
    const color = parseColorValue(colorValue);
    if (!color) return false;
    const target = material[property];
    if (target && typeof target.setRGB === 'function') {
        target.setRGB(color.r, color.g, color.b);
        return true;
    }
    if (target && typeof target.set === 'function') {
        target.set(colorToHex(color));
        return true;
    }
    if (THREERef && typeof THREERef.Color === 'function') {
        material[property] = new THREERef.Color(color.r, color.g, color.b);
        return true;
    }
    material[property] = colorToHex(color);
    return true;
}

function setMaterialColorWhite(material, THREERef) {
    return setMaterialColorProperty(material, 'color', '#ffffff', THREERef);
}

function setMaterialVector2Property(material, property, x, y, THREERef) {
    if (!material || !property) return false;
    const safeX = Number.isFinite(Number(x)) ? Number(x) : 1;
    const safeY = Number.isFinite(Number(y)) ? Number(y) : safeX;
    const target = material[property];
    if (target && typeof target.set === 'function') {
        target.set(safeX, safeY);
        return true;
    }
    if (THREERef && typeof THREERef.Vector2 === 'function') {
        material[property] = new THREERef.Vector2(safeX, safeY);
        return true;
    }
    material[property] = { x: safeX, y: safeY };
    return true;
}

function setMaterialGraphDefaults(material, THREERef) {
    setMaterialColorProperty(material, 'color', MATERIAL_OUTPUT_DEFAULTS.baseColor.value, THREERef);
    if (material.emissive !== undefined) {
        setMaterialColorProperty(material, 'emissive', MATERIAL_OUTPUT_DEFAULTS.emissive.value, THREERef);
    }
    if ('roughness' in material) material.roughness = MATERIAL_OUTPUT_DEFAULTS.roughness.value;
    if ('metalness' in material) material.metalness = MATERIAL_OUTPUT_DEFAULTS.metalness.value;
    if ('opacity' in material) material.opacity = MATERIAL_OUTPUT_DEFAULTS.alpha.value;
    if ('transparent' in material) material.transparent = false;
    if ('depthWrite' in material) material.depthWrite = true;
    if ('alphaTest' in material) material.alphaTest = 0;
    if ('alphaHash' in material) material.alphaHash = false;
    if ('alphaToCoverage' in material) material.alphaToCoverage = false;
    if (THREERef) {
        if ('blending' in material && THREERef.NormalBlending !== undefined) material.blending = THREERef.NormalBlending;
        if ('blendSrc' in material && THREERef.SrcAlphaFactor !== undefined) material.blendSrc = THREERef.SrcAlphaFactor;
        if ('blendDst' in material && THREERef.OneMinusSrcAlphaFactor !== undefined) material.blendDst = THREERef.OneMinusSrcAlphaFactor;
        if ('blendEquation' in material && THREERef.AddEquation !== undefined) material.blendEquation = THREERef.AddEquation;
        if ('blendSrcAlpha' in material && THREERef.OneFactor !== undefined) material.blendSrcAlpha = THREERef.OneFactor;
        if ('blendDstAlpha' in material && THREERef.OneMinusSrcAlphaFactor !== undefined) material.blendDstAlpha = THREERef.OneMinusSrcAlphaFactor;
        if ('blendEquationAlpha' in material && THREERef.AddEquation !== undefined) material.blendEquationAlpha = THREERef.AddEquation;
    }
}

export function getMaterialShaderGraphOutputValues(source) {
    return analyzeMaterialShaderGraph(source).outputValues;
}

function normalizeSignatureNode(node) {
    if (!node || typeof node !== 'object') return null;
    const type = normalizeShaderNodeType(node.type);
    const signature = {
        id: String(node.id || ''),
        type,
        mapProp: typeof node.mapProp === 'string' ? node.mapProp : '',
        inputs: Array.isArray(node.inputs) ? [...node.inputs] : [],
        outputs: Array.isArray(node.outputs) ? [...node.outputs] : []
    };
    if (type === 'math') signature.operation = String(node.operation || 'Add');
    if (type === 'uvMap') signature.uvChannel = String(node.uvChannel || 'UV0').trim().toUpperCase();
    if (type === 'mixColor') signature.mode = String(node.mode || 'Mix');
    if (type === 'meshDepth') signature.normalizeByObject = node.normalizeByObject === true;
    if (type === 'mixShader') signature.mode = String(node.mode || 'Mix');
    if (type === 'waterRipple') {
        signature.totalLimit = getMaterialShaderGraphWaterRippleTotalLimit(node);
        signature.surfaceAxis = String(node && node.surfaceAxis || 'World Y');
        signature.followUvFlow = node && node.followUvFlow === true;
    }
    if (type === 'mapRange') {
        signature.mode = String(node.mode || 'Linear');
        signature.clamp = node.clamp !== false;
    }
    if (type === 'floatCurve') {
        signature.curve = normalizeFloatCurvePoints(node.curve)
            .map((point) => [Number(point.x.toFixed(6)), Number(point.y.toFixed(6))]);
    }
    if (type === 'separateColor' || type === 'combineColor') signature.mode = String(node.mode || 'RGB');
    if (type === 'mapping') {
        signature.mappingType = normalizeShaderGraphMappingType(node.mappingType);
        if (signature.mappingType === 'Object Transform') {
            signature.projectionPlane = getShaderGraphObjectTransformPlane(node);
        }
    }
    if (isShaderGraphTextureSampleNodeType(type)) {
        signature.triplanarAxis = ['x', 'y', 'z', 'top', 'side', 'bottom'].includes(String(node.triplanarAxis || '').toLowerCase())
            ? String(node.triplanarAxis).toLowerCase()
            : '';
    }
    if (type === 'attribute' || type === 'vertexColor') {
        signature.attributeName = normalizeShaderGraphAttributeName(node.attributeName);
    }
    if (type === 'opticsBsdf') {
        signature.source = normalizeOpticsSourceMode(node.source);
        signature.reflectionMode = normalizeOpticsReflectionMode(node.reflectionMode);
        signature.sceneResolution = normalizeOpticsSceneResolution(node.sceneResolution);
        signature.sceneUpdateMode = normalizeOpticsSceneUpdateMode(node.sceneUpdateMode);
    }
    if (type === 'vectorRotate') {
        signature.mode = String(node.mode || 'Axis Angle');
        signature.invert = node.invert === true;
    }
    if (type === 'vectorTransform') {
        signature.vectorType = String(node.vectorType || 'Vector');
        signature.convertFrom = String(node.convertFrom || 'Object');
        signature.convertTo = String(node.convertTo || 'World');
    }
    if (type === 'gradientTexture') signature.gradientType = String(node.gradientType || 'Linear');
    if (type === 'noiseTexture' || type === 'voronoiTexture') {
        signature.dimensions = String(node.dimensions || '2D').toUpperCase() === '3D' ? '3D' : '2D';
    }
    if (type === 'bump') {
        signature.heightChannel = ['Luminance', 'Red', 'Green', 'Blue'].includes(String(node.heightChannel || 'Red'))
            ? String(node.heightChannel || 'Red')
            : 'Red';
        signature.invert = node.invert === true;
    }
    if (type === 'colorRamp') {
        const ramp = normalizeColorRampData(node.colorRamp);
        signature.colorRamp = {
            colorMode: ramp.colorMode,
            interpolation: ramp.interpolation,
            hueInterpolation: ramp.hueInterpolation,
            maxGpuStops: MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS
        };
    }
    return signature;
}

function normalizeSignatureLink(link) {
    if (!link || typeof link !== 'object') return null;
    return {
        from: String(link.from || ''),
        fromSocket: String(link.fromSocket || ''),
        to: String(link.to || ''),
        toSocket: String(link.toSocket || '')
    };
}

function createGraphEvaluationContext(graph, runtimeContext = null) {
    const clonedGraph = cloneMaterialShaderGraph(graph);
    return {
        graph: clonedGraph,
        nodesById: new Map(clonedGraph.nodes.map((node) => [node && node.id, node])),
        links: clonedGraph.links,
        stack: [],
        cache: new Map(),
        dependenciesByKey: new Map(),
        dependencyFrames: [],
        outputDependencies: {},
        diagnostics: validateMaterialShaderGraphStructure(clonedGraph),
        runtimeContext: runtimeContext && typeof runtimeContext === 'object'
            ? { ...runtimeContext }
            : null
    };
}

function createGraphValidationDiagnostic(type, severity, message, details = {}) {
    return {
        type,
        severity,
        message,
        ...details
    };
}

function getMaterialShaderGraphNodeInputs(node) {
    if (!node) return [];
    if (node.id === MATERIAL_OUTPUT_NODE_ID || normalizeShaderNodeType(node.type) === 'output') {
        return [...MATERIAL_OUTPUT_INPUTS, ...MATERIAL_OUTPUT_LEGACY_INPUTS];
    }
    return Array.isArray(node.inputs) ? node.inputs.map((entry) => String(entry || '')) : [];
}

function getMaterialShaderGraphNodeOutputs(node) {
    return Array.isArray(node && node.outputs) ? node.outputs.map((entry) => String(entry || '')) : [];
}

export function validateMaterialShaderGraphStructure(source) {
    const graph = cloneMaterialShaderGraph(source);
    const diagnostics = [];
    const nodeIds = new Set();
    const duplicateNodeIds = new Set();

    graph.nodes.forEach((node) => {
        const nodeId = String(node && node.id || '');
        if (!nodeId) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-node-id',
                'error',
                'Shader graph contains a node without an id.'
            ));
            return;
        }
        if (nodeIds.has(nodeId)) duplicateNodeIds.add(nodeId);
        nodeIds.add(nodeId);
    });

    duplicateNodeIds.forEach((nodeId) => {
        diagnostics.push(createGraphValidationDiagnostic(
            'duplicate-node-id',
            'error',
            `Shader graph contains duplicate node id "${nodeId}".`,
            { nodeId }
        ));
    });

    const nodesById = new Map(graph.nodes.map((node) => [String(node && node.id || ''), node]));
    graph.links.forEach((link, index) => {
        const fromNodeId = String(link && link.from || '');
        const toNodeId = String(link && link.to || '');
        const fromSocket = String(link && link.fromSocket || '');
        const toSocket = String(link && link.toSocket || '');
        const sourceNode = nodesById.get(fromNodeId);
        const targetNode = nodesById.get(toNodeId);
        const detail = { linkIndex: index, nodeId: toNodeId || fromNodeId, from: fromNodeId, fromSocket, to: toNodeId, toSocket };

        if (!fromNodeId || !toNodeId || !fromSocket || !toSocket) {
            diagnostics.push(createGraphValidationDiagnostic(
                'incomplete-link',
                'error',
                'Shader graph contains an incomplete link.',
                detail
            ));
            return;
        }

        if (fromNodeId === toNodeId) {
            diagnostics.push(createGraphValidationDiagnostic(
                'self-link',
                'error',
                `Node "${fromNodeId}" is linked to itself.`,
                detail
            ));
        }

        if (!sourceNode) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-source-node',
                'error',
                `Link source node "${fromNodeId}" no longer exists.`,
                detail
            ));
        }
        if (!targetNode) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-target-node',
                'error',
                `Link target node "${toNodeId}" no longer exists.`,
                detail
            ));
        }
        if (!sourceNode || !targetNode) return;

        const sourceOutputs = getMaterialShaderGraphNodeOutputs(sourceNode);
        if (sourceOutputs.length > 0 && !sourceOutputs.includes(fromSocket)) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-source-socket',
                'error',
                `Node "${fromNodeId}" has no output socket "${fromSocket}".`,
                detail
            ));
        }

        const targetInputs = getMaterialShaderGraphNodeInputs(targetNode);
        if (targetInputs.length > 0 && !targetInputs.includes(toSocket)) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-target-socket',
                'error',
                `Node "${toNodeId}" has no input socket "${toSocket}".`,
                detail
            ));
        }

        if (isShaderGraphTextureSampleNodeType(sourceNode.type) && !normalizeTexturePath(sourceNode.path)
            && !isShaderGraphNodeInputLinked(graph, fromNodeId, 'Image')) {
            diagnostics.push(createGraphValidationDiagnostic(
                'missing-texture-path',
                'warning',
                `Texture sample node "${fromNodeId}" is connected but has no media path.`,
                { ...detail, nodeId: fromNodeId }
            ));
        }
    });

    return diagnostics;
}

function createCycleDiagnostic(stack, key, nodeId, socketName) {
    const startIndex = stack.indexOf(key);
    const cyclePath = startIndex >= 0 ? stack.slice(startIndex) : [...stack];
    cyclePath.push(key);
    return {
        type: 'cycle',
        severity: 'error',
        nodeId: String(nodeId || ''),
        socket: String(socketName || ''),
        message: 'Cycle detected in material shader graph.',
        path: cyclePath
    };
}

function cloneGraphDiagnostics(diagnostics) {
    return JSON.parse(JSON.stringify(Array.isArray(diagnostics) ? diagnostics : []));
}

function cloneOutputDependencies(outputDependencies) {
    const cloned = {};
    Object.entries(outputDependencies || {}).forEach(([key, nodeIds]) => {
        cloned[key] = Array.isArray(nodeIds) ? [...nodeIds].sort() : [];
    });
    return cloned;
}

function cloneUniformLayout(uniformLayout) {
    if (!uniformLayout || typeof uniformLayout !== 'object') {
        return { uniforms: [], byNode: {}, byOutput: {}, signature: '[]' };
    }
    return JSON.parse(JSON.stringify({
        uniforms: Array.isArray(uniformLayout.uniforms) ? uniformLayout.uniforms : [],
        byNode: uniformLayout.byNode || {},
        byOutput: uniformLayout.byOutput || {},
        signature: uniformLayout.signature || '[]'
    }));
}

function loadShaderGraphVariableTexture(uniform, path, loadTexture) {
    if (!path || typeof loadTexture !== 'function') return null;
    return loadTexture(path, uniform.mapProp || 'map', {
        repeatWrapping: uniform.repeatWrapping === true,
        mediaType: 'image'
    }) || null;
}

function createShaderGraphGpuUniformValue(uniform, THREERef = null, options = {}) {
    if (!uniform) return null;
    if (uniform.type === 'vec4Array8') {
        const source = Array.isArray(uniform.value) ? uniform.value : [];
        return Array.from({ length: MATERIAL_SHADER_GRAPH_VEC4_ARRAY8_LENGTH }, (_entry, index) => {
            const value = normalizeShaderGraphVectorUniformValue(source[index], 4, [0, 0, 0, 0]);
            if (THREERef && typeof THREERef.Vector4 === 'function') {
                return new THREERef.Vector4(value[0], value[1], value[2], value[3]);
            }
            return { x: value[0], y: value[1], z: value[2], w: value[3] };
        });
    }
    if (uniform.type === 'color3') {
        const color = parseColorValue(uniform.value, '#ffffff') || parseColorValue('#ffffff');
        if (THREERef && typeof THREERef.Color === 'function') return new THREERef.Color(color.r, color.g, color.b);
        return { r: color.r, g: color.g, b: color.b };
    }
    if (uniform.type === 'vec3') {
        const value = Array.isArray(uniform.value) ? uniform.value : [0, 0, 0];
        if (THREERef && typeof THREERef.Vector3 === 'function') return new THREERef.Vector3(Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0);
        return { x: Number(value[0]) || 0, y: Number(value[1]) || 0, z: Number(value[2]) || 0 };
    }
    if (uniform.type === 'vec2') {
        const value = Array.isArray(uniform.value) ? uniform.value : [0, 0];
        if (THREERef && typeof THREERef.Vector2 === 'function') return new THREERef.Vector2(Number(value[0]) || 0, Number(value[1]) || 0);
        return { x: Number(value[0]) || 0, y: Number(value[1]) || 0 };
    }
    if (uniform.type === 'mat4') {
        const value = getMatrixElementsFromValue(uniform.value, 16);
        if (THREERef && typeof THREERef.Matrix4 === 'function') {
            const matrix = new THREERef.Matrix4();
            matrix.fromArray(value);
            return matrix;
        }
        return [...value];
    }
    if (uniform.type === 'float') return Number.isFinite(Number(uniform.value)) ? Number(uniform.value) : 0;
    if (uniform.type === 'samplerCube') return uniform.value || null;
    if (uniform.type === 'sampler2D') {
        const path = normalizeTexturePath(uniform.value);
        const loadTexture = typeof options.loadTexture === 'function' ? options.loadTexture : null;
        if (uniform.shaderGraphSocket === 'texturePath') return loadShaderGraphVariableTexture(uniform, path, loadTexture);
        const onAsyncTextureLoaded = typeof options.onAsyncTextureLoaded === 'function' ? options.onAsyncTextureLoaded : null;
        if (!path || !loadTexture) return uniform.value || null;
        const material = options.material || null;
        const applyRevision = Number(options.applyRevision) || 0;
        return loadTexture(path, uniform.mapProp || 'map', {
            repeatWrapping: uniform.repeatWrapping === true,
            mediaType: uniform.mediaType || 'image',
            autoplay: uniform.autoplay === true,
            loop: uniform.loop !== false,
            shaderGraphNodeId: uniform.nodeId || '',
            mediaScope: material && material.uuid && uniform.nodeId
                ? `${material.uuid}:${uniform.nodeId}`
                : (uniform.nodeId || ''),
            onLoad: (texture) => {
                if (material && !isMaterialShaderGraphApplyRevisionCurrent(material, applyRevision)) return;
                const shader = material && material.userData && material.userData._compiledShaderGraphGpuShader;
                if (shader && shader.uniforms && shader.uniforms[uniform.name]) {
                    shader.uniforms[uniform.name].value = texture;
                    material.uniformsNeedUpdate = true;
                }
                if (material) {
                    material.uniformsNeedUpdate = true;
                }
                if (onAsyncTextureLoaded) {
                    onAsyncTextureLoaded({
                        material,
                        texture,
                        uniformName: uniform.name,
                        kind: 'gpu-uniform'
                    });
                }
            }
        });
    }
    return uniform.value;
}

function getShaderGraphUniformByNodeKey(uniformLayout, nodeId, key) {
    return (uniformLayout && Array.isArray(uniformLayout.uniforms) ? uniformLayout.uniforms : [])
        .find((uniform) => uniform && uniform.nodeId === nodeId && uniform.key === key) || null;
}

function getShaderGraphUniformCodeByNodeKey(context, node, key) {
    const uniform = getShaderGraphUniformByNodeKey(context && context.uniformLayout, node && node.id, key);
    return uniform ? uniform.name : null;
}

function createShaderGraphGpuExpressionContext(compiledGraph, options = {}) {
    const graph = compiledGraph && compiledGraph.graph ? compiledGraph.graph : createDefaultMaterialShaderGraph();
    return {
        graph,
        nodesById: new Map(graph.nodes.map((node) => [node && node.id, node])),
        links: Array.isArray(graph.links) ? graph.links : [],
        uniformLayout: compiledGraph && compiledGraph.uniformLayout ? compiledGraph.uniformLayout : {},
        cache: new Map(),
        stack: [],
        surfaceCache: new Map(),
        surfaceStack: [],
        stage: options.stage === 'vertex' ? 'vertex' : 'fragment',
        postLightingShaderToRgbNodeIds: new Set(
            Array.isArray(options.postLightingShaderToRgbNodeIds)
                ? options.postLightingShaderToRgbNodeIds.map((nodeId) => String(nodeId || ''))
                : []
        )
    };
}

function getShaderGraphInputLink(context, node, inputSocket) {
    return context.links.find((entry) => (
        entry
        && entry.to === node.id
        && entry.toSocket === inputSocket
    )) || null;
}

function createShaderGraphUniformExpression(context, node, key, glslType) {
    const uniform = getShaderGraphUniformByNodeKey(context.uniformLayout, node.id, key);
    if (!uniform) return null;
    return {
        glslType,
        code: uniform.name,
        uniforms: [uniform]
    };
}

function createShaderGraphImageSamplerExpression(context, node) {
    const sampler = createShaderGraphUniformExpression(context, node, 'path', 'sampler2D');
    if (!sampler || normalizeShaderNodeType(node.type) !== 'imageTexture') return sampler;
    const link = getShaderGraphInputLink(context, node, 'Image');
    const source = link && context.nodesById.get(link.from);
    if (normalizeShaderNodeType(source?.type) !== 'getVar' || link.fromSocket !== 'Value') return sampler;
    return {
        ...sampler,
        uniforms: [{
            ...sampler.uniforms[0],
            shaderGraphSource: 'logicVar',
            shaderGraphScope: normalizeShaderGraphVariableScope(source.scope),
            shaderGraphVarName: String(source.varName || '').trim(),
            shaderGraphSocket: 'texturePath'
        }]
    };
}

function getMaterialSurfaceOutputGlslType(outputKey) {
    if (outputKey === 'baseColor' || outputKey === 'normal' || outputKey === 'emissive') return 'vec3';
    if (outputKey === 'roughness' || outputKey === 'metalness' || outputKey === 'alpha' || outputKey === 'ao') return 'float';
    return null;
}

function createShaderGraphDefaultOutputExpression(outputKey) {
    const glslType = getMaterialSurfaceOutputGlslType(outputKey);
    const fallback = createDefaultSurfaceOutputResult(outputKey);
    if (!glslType || !fallback) return null;
    if (glslType === 'vec3' && fallback.kind === 'color') {
        return {
            glslType: 'vec3',
            code: formatGlslVec3(fallback.value),
            uniforms: []
        };
    }
    if (glslType === 'float' && fallback.kind === 'float') {
        return {
            glslType: 'float',
            code: formatGlslFloat(fallback.value, 0),
            uniforms: []
        };
    }
    return null;
}

function createShaderGraphGpuSurfaceInputExpression(context, node, inputSocket, outputKey) {
    const input = getShaderGraphInputLink(context, node, inputSocket);
    const { link } = resolveShaderGraphHoldoutSurface(context, input);
    if (!link) return createShaderGraphDefaultOutputExpression(outputKey);
    const sourceNode = context.nodesById.get(link.from);
    const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
    if (isShaderGraphSurfaceNodeType(sourceType)) {
        if (outputKey === 'alpha') return createShaderGraphGpuSurfaceAlphaMaskExpression(context, link.from);
        if (outputKey === 'baseColor') {
            return createShaderGraphGpuSurfacePreviewExpression(context, link.from)
                || createShaderGraphDefaultOutputExpression(outputKey);
        }
        return createShaderGraphGpuSurfaceComponentExpression(context, link.from, outputKey);
    }
    if (outputKey === 'baseColor') {
        return createShaderGraphGpuLinkedExpression(context, link, 'vec3')
            || createShaderGraphDefaultOutputExpression(outputKey);
    }
    if (outputKey === 'alpha') {
        return createShaderGraphGpuLinkedExpression(context, link, 'float')
            || createShaderGraphDefaultOutputExpression(outputKey);
    }
    return createShaderGraphDefaultOutputExpression(outputKey);
}

function createShaderGraphGpuSurfaceComponentExpression(context, nodeId, outputKey) {
    const cacheKey = `${nodeId}:${outputKey}`;
    if (context.surfaceCache && context.surfaceCache.has(cacheKey)) return context.surfaceCache.get(cacheKey);
    if (context.surfaceStack && context.surfaceStack.includes(cacheKey)) return null;
    if (context.surfaceStack) context.surfaceStack.push(cacheKey);
    let expression = null;
    try {
        const node = context.nodesById.get(nodeId);
        if (!node) return null;
        const type = normalizeShaderNodeType(node.type);
        if (type === 'principledBsdf') {
            if (outputKey === 'normal') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Normal', null, 'vec3');
            } else {
                const shadingModel = normalizePrincipledShadingModel(node.shadingModel);
                if (outputKey === 'roughness' && shadingModel === 'phong') {
                    expression = {
                        glslType: 'float',
                        code: formatGlslFloat(getPhongRoughnessFromShininess(node.shininess), 0.75),
                        uniforms: []
                    };
                } else if (outputKey === 'roughness' && (shadingModel === 'lambert' || shadingModel === 'toon')) {
                    expression = {
                        glslType: 'float',
                        code: formatGlslFloat(1, 1),
                        uniforms: []
                    };
                } else if (outputKey === 'metalness' && shadingModel !== 'pbr') {
                    expression = {
                        glslType: 'float',
                        code: formatGlslFloat(0, 0),
                        uniforms: []
                    };
                } else {
                    const spec = getPrincipledOutputSpec(outputKey);
                    if (!spec || !spec.uniformKey || !spec.glslType) return null;
                    expression = getShaderGraphGpuInputExpression(
                        context,
                        node,
                        spec.socket,
                        spec.uniformKey,
                        spec.glslType
                    );
                }
            }
        } else if (type === 'subsurfaceBsdf') {
            if (outputKey === 'normal') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Normal', null, 'vec3');
            } else {
                const spec = getSubsurfaceBsdfOutputSpec(outputKey);
                if (!spec) return null;
                if (!spec.uniformKey || !spec.glslType) {
                    expression = createShaderGraphDefaultOutputExpression(outputKey);
                } else {
                    expression = getShaderGraphGpuInputExpression(
                        context,
                        node,
                        spec.socket,
                        spec.uniformKey,
                        spec.glslType
                    );
                }
            }
        } else if (type === 'opticsBsdf') {
            if (outputKey === 'baseColor') {
                expression = createShaderGraphOpticsBaseColorExpression(context, node);
            } else if (outputKey === 'roughness' || outputKey === 'ao' || outputKey === 'alpha') {
                const spec = getOpticsBsdfOutputSpec(outputKey);
                if (spec && spec.uniformKey && spec.glslType) {
                    expression = getShaderGraphGpuInputExpression(
                        context,
                        node,
                        spec.socket,
                        spec.uniformKey,
                        spec.glslType
                    );
                }
            } else if (outputKey === 'normal') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Normal', null, 'vec3');
            } else {
                expression = createShaderGraphDefaultOutputExpression(outputKey);
            }
        } else if (type === 'mixShader') {
            const glslType = getMaterialSurfaceOutputGlslType(outputKey);
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.factor, 0.5), uniforms: [] };
            let shaderA = createShaderGraphGpuSurfaceInputExpression(context, node, 'Shader A', outputKey);
            let shaderB = createShaderGraphGpuSurfaceInputExpression(context, node, 'Shader B', outputKey);
            if (!shaderA && !shaderB) return null;
            if (!shaderA) shaderA = createShaderGraphDefaultOutputExpression(outputKey);
            if (!shaderB) shaderB = createShaderGraphDefaultOutputExpression(outputKey);
            if (glslType && shaderA && shaderB) {
                expression = {
                    glslType,
                    code: createShaderGraphMixShaderBlendExpressionCode(
                        node.mode,
                        shaderA.code,
                        shaderB.code,
                        factor.code,
                        glslType
                    ),
                    uniforms: mergeShaderGraphGpuUniforms(shaderA, shaderB, factor),
                    helpers: mergeShaderGraphGpuHelpers(shaderA, shaderB, factor),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(shaderA, shaderB, factor),
                    usesUv: mergeShaderGraphGpuUsesUv(shaderA, shaderB, factor)
                };
            }
        } else if (type === 'unlit') {
            if (outputKey === 'baseColor') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            } else if (outputKey === 'alpha') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Alpha', 'alpha', 'float');
            } else {
                expression = createShaderGraphDefaultOutputExpression(outputKey);
            }
        } else if (type === 'emission') {
            if (outputKey === 'baseColor') {
                expression = { glslType: 'vec3', code: 'vec3( 0.0 )', uniforms: [] };
            } else if (outputKey === 'emissive') {
                const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
                const strength = getShaderGraphGpuInputExpression(context, node, 'Strength', 'strength', 'float');
                if (color && strength) {
                    expression = {
                        glslType: 'vec3',
                        code: `shaderGraphEmissionRadiance( ${color.code}, ${strength.code} )`,
                        uniforms: mergeShaderGraphGpuUniforms(color, strength),
                        helpers: mergeShaderGraphGpuHelpers(color, strength),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color, strength, {
                            helperDeclarations: [`vec3 shaderGraphEmissionRadiance( vec3 color, float strength ) {
    vec3 radiance = max( color, vec3( 0.0 ) ) * max( strength, 0.0 );
    float peak = max( radiance.r, max( radiance.g, radiance.b ) );
    return radiance + vec3( max( peak - 1.0, 0.0 ) * 0.15 );
}`]
                        }),
                        usesUv: mergeShaderGraphGpuUsesUv(color, strength)
                    };
                }
            } else {
                expression = createShaderGraphDefaultOutputExpression(outputKey);
            }
        } else if (type === 'additive') {
            if (outputKey === 'baseColor') {
                expression = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            } else {
                expression = createShaderGraphDefaultOutputExpression(outputKey);
            }
        }
        if (context.surfaceCache) context.surfaceCache.set(cacheKey, expression);
        return expression;
    } finally {
        if (context.surfaceStack) context.surfaceStack.pop();
    }
}

function createShaderGraphUvExpression() {
    return {
        glslType: 'vec2',
        code: 'vUv',
        uniforms: [],
        usesUv: true
    };
}

function normalizeShaderGraphAttributeType(value, fallback = 'vec4') {
    const type = String(value || '').trim();
    if (type === 'float' || type === 'vec2' || type === 'vec3' || type === 'vec4') return type;
    return fallback;
}

function createShaderGraphGeometryDataExpression(glslType, code) {
    return {
        glslType,
        code,
        uniforms: [],
        helpers: ['geometryData']
    };
}

function createShaderGraphSyntheticUniformName(nodeId, key) {
    return `u_${sanitizeUniformToken(nodeId)}_${sanitizeUniformToken(key)}`;
}

function createShaderGraphSyntheticUniform(node, key, type, value, options = {}) {
    return {
        name: createShaderGraphSyntheticUniformName(node && node.id || 'node', key),
        nodeId: String(node && node.id || ''),
        key,
        type,
        value: JSON.parse(JSON.stringify(value)),
        shaderGraphSource: options.shaderGraphSource || 'synthetic',
        shaderGraphScope: options.shaderGraphScope,
        shaderGraphVarName: options.shaderGraphVarName,
        shaderGraphSocket: options.shaderGraphSocket,
        shaderGraphTargetNodeId: options.shaderGraphTargetNodeId,
        shaderGraphReferenceNodeId: options.shaderGraphReferenceNodeId
    };
}

function createShaderGraphSyntheticUniformExpression(node, key, uniformType, glslType, value, options = {}) {
    const uniform = createShaderGraphSyntheticUniform(node, key, uniformType, value, options);
    return {
        glslType,
        code: uniform.name,
        uniforms: [uniform],
        helpers: Array.isArray(options.helpers) ? [...options.helpers] : [],
        helperDeclarations: Array.isArray(options.helperDeclarations) ? [...options.helperDeclarations] : [],
        usesUv: options.usesUv === true
    };
}

function createShaderGraphTimeExpression(node, key = 'time', fallback = 0) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        key,
        'float',
        'float',
        fallback,
        { shaderGraphSource: 'time' }
    );
}

function createShaderGraphNormalMapHelperDeclaration() {
    return `
mat3 shaderGraphTangentFrame( vec3 eyePosition, vec3 surfaceNormal, vec2 uv ) {
    vec3 q0 = dFdx( eyePosition.xyz );
    vec3 q1 = dFdy( eyePosition.xyz );
    vec2 st0 = dFdx( uv.st );
    vec2 st1 = dFdy( uv.st );
    vec3 q1perp = cross( q1, surfaceNormal );
    vec3 q0perp = cross( surfaceNormal, q0 );
    vec3 tangent = q1perp * st0.x + q0perp * st1.x;
    vec3 bitangent = q1perp * st0.y + q0perp * st1.y;
    float determinant = max( dot( tangent, tangent ), dot( bitangent, bitangent ) );
    float scale = determinant == 0.0 ? 0.0 : inversesqrt( determinant );
    return mat3( tangent * scale, bitangent * scale, surfaceNormal );
}

vec3 shaderGraphTangentSpaceNormal( vec3 mapColor, float strength, float invertGreen, vec3 eyePosition, vec3 surfaceNormal, vec2 uv ) {
    vec3 mapNormal = mapColor * 2.0 - 1.0;
    mapNormal.xy *= vec2( max( strength, 0.0 ), max( strength, 0.0 ) * ( 1.0 - 2.0 * invertGreen ) );
    return normalize( shaderGraphTangentFrame( eyePosition, surfaceNormal, uv ) * mapNormal );
}`.trim();
}

function createShaderGraphBumpHelperDeclaration() {
    return `
vec3 shaderGraphBumpNormal(
    float height,
    float strength,
    float distance,
    float invertAmount,
    vec3 eyePosition,
    vec3 surfaceNormal
) {
    float heightScale = max( strength, 0.0 ) * max( distance, 0.0 );
    float heightDirection = mix( 1.0, -1.0, step( 0.5, invertAmount ) );
    float scaledHeight = height * heightScale * heightDirection;
    vec2 heightGradient = vec2( dFdx( scaledHeight ), dFdy( scaledHeight ) );

    vec3 positionDx = dFdx( eyePosition );
    vec3 positionDy = dFdy( eyePosition );
    vec3 crossYNormal = cross( positionDy, surfaceNormal );
    vec3 crossNormalX = cross( surfaceNormal, positionDx );
    float determinant = dot( positionDx, crossYNormal );
    if ( abs( determinant ) <= 0.0000001 || heightScale <= 0.0000001 ) return normalize( surfaceNormal );
    vec3 surfaceGradient = sign( determinant )
        * ( heightGradient.x * crossYNormal + heightGradient.y * crossNormalX );
    float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
    return normalize( abs( determinant ) * surfaceNormal - faceDirection * surfaceGradient );
}`.trim();
}

function createShaderGraphWindHelperDeclaration() {
    return `
vec3 shaderGraphWindOffset(
    vec3 basePosition,
    vec3 baseNormal,
    vec3 direction,
    float strength,
    float speed,
    float spatialScale,
    float gust,
    float flutter,
    float mask,
    float time,
    float phaseOffset
) {
    float safeMask = clamp( mask, 0.0, 1.0 );
    float safeStrength = max( strength, 0.0 );
    if ( safeMask <= 0.000001 || safeStrength <= 0.000001 ) return vec3( 0.0 );

    vec3 windDirection = direction;
    if ( length( windDirection ) <= 0.000001 ) windDirection = vec3( 1.0, 0.0, 0.0 );
    windDirection = normalize( windDirection );

    vec2 horizontalDirection = windDirection.xz;
    if ( length( horizontalDirection ) <= 0.000001 ) horizontalDirection = vec2( 1.0, 0.0 );
    horizontalDirection = normalize( horizontalDirection );

    float safeSpeed = max( speed, 0.0 );
    float phase = time * safeSpeed
        + dot( basePosition.xz, horizontalDirection ) * max( spatialScale, 0.0 ) * 6.28318530718
        + phaseOffset;
    float broadWave = sin( phase );
    float detailWave = sin( phase * 1.913 + basePosition.y * 0.73 + phaseOffset * 0.37 );
    float gustEnvelope = 1.0 + max( gust, 0.0 )
        * ( 0.5 + 0.5 * sin( time * safeSpeed * 0.271 + phaseOffset * 0.619 ) );
    float sway = ( broadWave * 0.72 + detailWave * 0.28 ) * safeStrength * gustEnvelope;
    float leafFlutter = sin( phase * 3.17 + basePosition.y * 2.31 + phaseOffset )
        * max( flutter, 0.0 ) * safeStrength;
    vec3 flutterDirection = normalize( baseNormal + windDirection * 0.2 );
    return ( windDirection * sway + flutterDirection * leafFlutter ) * safeMask;
}`.trim();
}

function getMaterialShaderGraphWaterRippleTotalLimit(node) {
    const requested = Math.round(Number(node && node.totalLimit) || 100);
    return Math.max(1, Math.min(MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, requested));
}

function createShaderGraphWaterRippleDataExpression(node) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        'rippleData',
        'sampler2D',
        'sampler2D',
        null,
        { shaderGraphSource: 'waterRipple' }
    );
}

function createShaderGraphWaterRippleCountExpression(node) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        'rippleCount',
        'float',
        'float',
        0,
        { shaderGraphSource: 'waterRipple' }
    );
}

function createShaderGraphWaterRippleTextureSamplerExpression(context, textureNode) {
    const sampler = createShaderGraphImageSamplerExpression(context, textureNode);
    if (!sampler) return null;
    return {
        ...sampler,
        uniforms: sampler.uniforms.map((uniform) => ({
            ...uniform,
            mapProp: 'normalMap',
            repeatWrapping: false
        }))
    };
}

function createShaderGraphWaterRippleFlowSetup(node) {
    const axis = String(node && node.surfaceAxis || 'World Y').trim().toLowerCase();
    const followsUv = node && node.followUvFlow === true;
    let globalTangent = 'vec3( 1.0, 0.0, 0.0 )';
    let globalBitangent = 'vec3( 0.0, 0.0, 1.0 )';
    if (axis === 'world x') {
        globalTangent = 'vec3( 0.0, 1.0, 0.0 )';
        globalBitangent = 'vec3( 0.0, 0.0, 1.0 )';
    } else if (axis === 'world z') {
        globalTangent = 'vec3( 1.0, 0.0, 0.0 )';
        globalBitangent = 'vec3( 0.0, 1.0, 0.0 )';
    }

    const basisCode = followsUv
        ? `
    vec3 positionDx = dFdx( surfacePositionWorld );
    vec3 positionDy = dFdy( surfacePositionWorld );
    vec2 uvDx = dFdx( surfaceUv );
    vec2 uvDy = dFdy( surfaceUv );
    float uvDeterminant = uvDx.x * uvDy.y - uvDx.y * uvDy.x;
    vec3 flowTangent = positionDx * uvDy.y - positionDy * uvDx.y;
    vec3 flowBitangent = positionDy * uvDx.x - positionDx * uvDy.x;
    float uvOrientation = uvDeterminant < 0.0 ? -1.0 : 1.0;
    flowTangent *= uvOrientation;
    flowBitangent *= uvOrientation;
    flowTangent -= safeSurfaceNormal * dot( flowTangent, safeSurfaceNormal );
    flowBitangent -= safeSurfaceNormal * dot( flowBitangent, safeSurfaceNormal );
    if (
        abs( uvDeterminant ) <= 0.00000001
        || dot( flowTangent, flowTangent ) <= 0.00000001
        || dot( flowBitangent, flowBitangent ) <= 0.00000001
    ) {
        flowTangent = fallbackFlowTangent;
        flowBitangent = fallbackFlowBitangent;
    } else {
        flowTangent = normalize( flowTangent );
        flowBitangent = normalize( flowBitangent );
    }`
        : axis.startsWith('local ')
            ? `
    vec3 flowTangent = fallbackFlowTangent;
    vec3 flowBitangent = fallbackFlowBitangent;`
            : `
    vec3 flowTangent = ${globalTangent};
    vec3 flowBitangent = ${globalBitangent};
    flowTangent -= safeSurfaceNormal * dot( flowTangent, safeSurfaceNormal );
    flowBitangent -= safeSurfaceNormal * dot( flowBitangent, safeSurfaceNormal );
    flowTangent = dot( flowTangent, flowTangent ) > 0.00000001 ? normalize( flowTangent ) : fallbackFlowTangent;
    flowBitangent = dot( flowBitangent, flowBitangent ) > 0.00000001 ? normalize( flowBitangent ) : fallbackFlowBitangent;`;

    return {
        followsUv,
        parameterDeclaration: followsUv ? '    vec2 surfaceUv,\n' : '',
        argumentCode: followsUv ? ', vUv' : '',
        code: `
    vec3 fallbackFlowTangent = surfaceTangentWorld - safeSurfaceNormal * dot( surfaceTangentWorld, safeSurfaceNormal );
    if ( dot( fallbackFlowTangent, fallbackFlowTangent ) <= 0.00000001 ) {
        fallbackFlowTangent = abs( safeSurfaceNormal.y ) < 0.999
            ? cross( vec3( 0.0, 1.0, 0.0 ), safeSurfaceNormal )
            : cross( vec3( 1.0, 0.0, 0.0 ), safeSurfaceNormal );
    }
    fallbackFlowTangent = normalize( fallbackFlowTangent );
    vec3 fallbackFlowBitangent = normalize( cross( safeSurfaceNormal, fallbackFlowTangent ) );
${basisCode}
    float rippleFlowSpeed = length( linearVelocity );
    vec3 rippleFlowDirection = flowTangent * linearVelocity.x + flowBitangent * linearVelocity.y;
    vec3 rippleFlowVelocityWorld = rippleFlowSpeed > 0.000001 && dot( rippleFlowDirection, rippleFlowDirection ) > 0.00000001
        ? normalize( rippleFlowDirection ) * rippleFlowSpeed
        : vec3( 0.0 );`
    };
}

function createShaderGraphWaterRippleHelperDeclaration(node, rippleData, rippleCount, textureSampler = null, loopLimitOverride = null) {
    const functionName = `shaderGraphWaterRippleNormal_${sanitizeUniformToken(node && node.id || 'water_ripple')}`;
    const usesRippleTexture = !!(textureSampler && textureSampler.code);
    const loopLimit = Number.isFinite(Number(loopLimitOverride))
        ? Math.max(1, Math.min(MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, Math.round(Number(loopLimitOverride))))
        : getMaterialShaderGraphWaterRippleTotalLimit(node);
    const dataWidth = loopLimit * 3;
    const flowSetup = createShaderGraphWaterRippleFlowSetup(node);
    const tangentBasis = usesRippleTexture
        ? `
    vec3 rippleTangent = abs( safeSurfaceNormal.y ) < 0.999
        ? normalize( cross( vec3( 0.0, 1.0, 0.0 ), safeSurfaceNormal ) )
        : normalize( cross( vec3( 1.0, 0.0, 0.0 ), safeSurfaceNormal ) );
    vec3 rippleBitangent = normalize( cross( safeSurfaceNormal, rippleTangent ) );`
        : '';
    const rippleLoop = usesRippleTexture
        ? `
        float dataIndex = float( i * 3 );
        vec4 impact = texture2D( ${rippleData.code}, vec2( ( dataIndex + 0.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 wave = texture2D( ${rippleData.code}, vec2( ( dataIndex + 1.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 state = texture2D( ${rippleData.code}, vec2( ( dataIndex + 2.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );

        float age = time - impact.w;
        if ( age < 0.0 ) continue;

        float radius = max( wave.x, 0.0001 );
        float strength = max( wave.y, 0.0 );
        float speed = max( wave.w, 0.0001 );
        float fadeInDuration = max( state.z, 0.0001 );
        float fadeOutDuration = max( state.w, 0.0001 );
        float fadeOutStart = radius / speed;
        if ( age > fadeOutStart + fadeOutDuration ) continue;
        float lifetimeFade = smoothstep( 0.0, fadeInDuration, age )
            * ( 1.0 - smoothstep( fadeOutStart, fadeOutStart + fadeOutDuration, age ) );

        float travel = age * speed;
        float stampRadius = min( travel, radius );
        if ( stampRadius <= 0.0001 ) continue;

        vec3 fromImpact = surfacePositionWorld - ( impact.xyz + rippleFlowVelocityWorld * age );
        vec3 planarOffset = fromImpact - safeSurfaceNormal * dot( fromImpact, safeSurfaceNormal );
        vec2 rippleUv = vec2(
            dot( planarOffset, rippleTangent ),
            dot( planarOffset, rippleBitangent )
        ) / ( stampRadius * 2.0 ) + 0.5;
        if ( any( lessThan( rippleUv, vec2( 0.0 ) ) ) || any( greaterThan( rippleUv, vec2( 1.0 ) ) ) ) continue;

        vec3 textureNormal = texture2D( ${textureSampler.code}, rippleUv ).xyz * 2.0 - 1.0;
        float edgeFade = smoothstep( 0.0, 0.04, min( min( rippleUv.x, rippleUv.y ), min( 1.0 - rippleUv.x, 1.0 - rippleUv.y ) ) );
        rippleSlopeWorld += ( rippleTangent * textureNormal.x + rippleBitangent * textureNormal.y )
            * strength * lifetimeFade * edgeFade;`
        : `
        float dataIndex = float( i * 3 );
        vec4 impact = texture2D( ${rippleData.code}, vec2( ( dataIndex + 0.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 wave = texture2D( ${rippleData.code}, vec2( ( dataIndex + 1.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 state = texture2D( ${rippleData.code}, vec2( ( dataIndex + 2.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );

        float age = time - impact.w;
        if ( age < 0.0 ) continue;

        float radius = max( wave.x, 0.0001 );
        float strength = max( wave.y, 0.0 );
        float frequency = max( wave.z, 0.0001 );
        float speed = max( wave.w, 0.0001 );
        float falloff = max( state.x, 0.0001 );
        float fadeInDuration = max( state.z, 0.0001 );
        float fadeOutDuration = max( state.w, 0.0001 );
        float travel = age * speed;
        float fadeOutStart = radius / speed;
        if ( age > fadeOutStart + fadeOutDuration ) continue;

        vec3 fromImpact = surfacePositionWorld - ( impact.xyz + rippleFlowVelocityWorld * age );
        vec3 planarOffset = fromImpact - safeSurfaceNormal * dot( fromImpact, safeSurfaceNormal );
        float distanceToImpact = length( planarOffset );
        if ( distanceToImpact > radius || distanceToImpact <= 0.00001 ) continue;

        float lifetimeFade = smoothstep( 0.0, fadeInDuration, age )
            * ( 1.0 - smoothstep( fadeOutStart, fadeOutStart + fadeOutDuration, age ) );
        float wavelength = 1.0 / frequency;
        float reached = 1.0 - smoothstep( 0.0, wavelength * 0.35, distanceToImpact - travel );
        float centerFade = smoothstep( 0.0, wavelength * 0.15, distanceToImpact );
        float radialFade = pow( clamp( 1.0 - distanceToImpact / radius, 0.0, 1.0 ), falloff );
        float phase = ( distanceToImpact - travel ) * frequency * 6.28318530718;
        float ripple = sin( phase ) * strength * reached * centerFade * radialFade * lifetimeFade;
        rippleSlopeWorld += ( planarOffset / distanceToImpact ) * ripple;`;
    return {
        functionName,
        declaration: `
vec3 ${functionName}(
    vec3 baseNormalView,
    vec3 surfaceNormalWorld,
    vec3 surfacePositionWorld,
    vec3 surfaceTangentWorld,
${flowSetup.parameterDeclaration}    vec2 linearVelocity,
    float time
) {
    vec3 safeSurfaceNormal = normalize( surfaceNormalWorld );
    vec3 rippleSlopeWorld = vec3( 0.0 );
${flowSetup.code}
${tangentBasis}

    for ( int i = 0; i < ${loopLimit}; i++ ) {
        if ( float( i ) >= ${rippleCount.code} ) break;
${rippleLoop}
    }

    vec3 rippleSlopeView = mat3( viewMatrix ) * rippleSlopeWorld;
    return normalize( baseNormalView - rippleSlopeView );
}`.trim()
    };
}

function createShaderGraphWaterRippleColorHelperDeclaration(node, rippleData, rippleCount, textureSampler, loopLimitOverride = null) {
    const functionName = `shaderGraphWaterRippleColor_${sanitizeUniformToken(node && node.id || 'water_ripple')}`;
    const loopLimit = Number.isFinite(Number(loopLimitOverride))
        ? Math.max(1, Math.min(MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, Math.round(Number(loopLimitOverride))))
        : getMaterialShaderGraphWaterRippleTotalLimit(node);
    const dataWidth = loopLimit * 3;
    const flowSetup = createShaderGraphWaterRippleFlowSetup(node);
    return {
        functionName,
        declaration: `
vec3 ${functionName}(
    vec3 surfaceNormalWorld,
    vec3 surfacePositionWorld,
    vec3 surfaceTangentWorld,
${flowSetup.parameterDeclaration}    vec2 linearVelocity,
    float time
) {
    vec3 safeSurfaceNormal = normalize( surfaceNormalWorld );
    vec3 rippleTangent = abs( safeSurfaceNormal.y ) < 0.999
        ? normalize( cross( vec3( 0.0, 1.0, 0.0 ), safeSurfaceNormal ) )
        : normalize( cross( vec3( 1.0, 0.0, 0.0 ), safeSurfaceNormal ) );
    vec3 rippleBitangent = normalize( cross( safeSurfaceNormal, rippleTangent ) );
    vec3 rippleColor = vec3( 1.0 );
${flowSetup.code}

    for ( int i = 0; i < ${loopLimit}; i++ ) {
        if ( float( i ) >= ${rippleCount.code} ) break;

        float dataIndex = float( i * 3 );
        vec4 impact = texture2D( ${rippleData.code}, vec2( ( dataIndex + 0.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 wave = texture2D( ${rippleData.code}, vec2( ( dataIndex + 1.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );
        vec4 state = texture2D( ${rippleData.code}, vec2( ( dataIndex + 2.5 ) / ${formatGlslFloat(dataWidth)}, 0.5 ) );

        float age = time - impact.w;
        if ( age < 0.0 ) continue;

        float radius = max( wave.x, 0.0001 );
        float speed = max( wave.w, 0.0001 );
        float fadeInDuration = max( state.z, 0.0001 );
        float fadeOutDuration = max( state.w, 0.0001 );
        float fadeOutStart = radius / speed;
        if ( age > fadeOutStart + fadeOutDuration ) continue;

        float stampRadius = min( age * speed, radius );
        if ( stampRadius <= 0.0001 ) continue;

        vec3 fromImpact = surfacePositionWorld - ( impact.xyz + rippleFlowVelocityWorld * age );
        vec3 planarOffset = fromImpact - safeSurfaceNormal * dot( fromImpact, safeSurfaceNormal );
        vec2 rippleUv = vec2(
            dot( planarOffset, rippleTangent ),
            dot( planarOffset, rippleBitangent )
        ) / ( stampRadius * 2.0 ) + 0.5;
        if ( any( lessThan( rippleUv, vec2( 0.0 ) ) ) || any( greaterThan( rippleUv, vec2( 1.0 ) ) ) ) continue;

        vec4 textureSample = texture2D( ${textureSampler.code}, rippleUv );
        vec3 textureColor = mix(
            textureSample.rgb / 12.92,
            pow( ( textureSample.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ),
            step( vec3( 0.04045 ), textureSample.rgb )
        );
        float lifetimeFade = smoothstep( 0.0, fadeInDuration, age )
            * ( 1.0 - smoothstep( fadeOutStart, fadeOutStart + fadeOutDuration, age ) );
        float edgeFade = smoothstep( 0.0, 0.04, min( min( rippleUv.x, rippleUv.y ), min( 1.0 - rippleUv.x, 1.0 - rippleUv.y ) ) );
        float coverage = clamp( textureSample.a * lifetimeFade * edgeFade, 0.0, 1.0 );
        rippleColor = mix( rippleColor, textureColor, coverage );
    }

    return rippleColor;
}`.trim()
    };
}

function createShaderGraphVariableExpression(node, key, uniformType, glslType, value, options = {}) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        key,
        uniformType,
        glslType,
        value,
        {
            ...options,
            shaderGraphSource: 'logicVar'
        }
    );
}

function normalizeShaderGraphAttributeName(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return 'color';
    if (raw.toLowerCase() === 'color') return 'color';
    const normalized = raw
        .replace(/[^A-Za-z0-9_]/g, '_')
        .replace(/^[^A-Za-z_]+/, '');
    return normalized || 'color';
}

function createShaderGraphAttributeBinding(node, attributeName, options = {}) {
    const normalizedAttributeName = normalizeShaderGraphAttributeName(attributeName);
    return {
        nodeId: String(node && node.id || ''),
        attributeName: normalizedAttributeName,
        isVertexColor: options.isVertexColor === true,
        attributeType: normalizeShaderGraphAttributeType(options.attributeType, 'vec4'),
        varyingType: normalizeShaderGraphAttributeType(options.varyingType, options.attributeType || 'vec4'),
        sourceExpression: typeof options.sourceExpression === 'string' && options.sourceExpression.trim()
            ? options.sourceExpression.trim()
            : normalizedAttributeName,
        varyingName: `vShaderGraphAttr_${sanitizeUniformToken(node && node.id || normalizedAttributeName)}_${sanitizeUniformToken(normalizedAttributeName)}`
    };
}

function createShaderGraphUvChannelExpression(node, uvChannel, context = null) {
    const normalizedChannel = String(uvChannel || 'UV0').trim().toUpperCase();
    if (normalizedChannel === 'UV0') return createShaderGraphUvExpression();
    const attributeName = normalizedChannel === 'UV1'
        ? 'uv1'
        : normalizedChannel === 'UV2'
            ? 'uv2'
            : 'uv3';
    const binding = createShaderGraphAttributeBinding(node, attributeName, {
        attributeType: 'vec2',
        varyingType: 'vec2'
    });
    return {
        glslType: 'vec2',
        code: context && context.stage === 'vertex' ? binding.attributeName : binding.varyingName,
        uniforms: [],
        attributes: [binding],
        usesUv: true
    };
}

function mergeShaderGraphGpuUniforms(...expressions) {
    const uniforms = new Map();
    expressions.forEach((expression) => {
        (expression && Array.isArray(expression.uniforms) ? expression.uniforms : [])
            .forEach((uniform) => uniforms.set(uniform.name, uniform));
    });
    return [...uniforms.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function mergeShaderGraphGpuHelpers(...expressions) {
    const helpers = new Set();
    expressions.forEach((expression) => {
        (expression && Array.isArray(expression.helpers) ? expression.helpers : [])
            .forEach((helper) => helpers.add(String(helper || '').trim()));
    });
    return [...helpers].filter(Boolean).sort();
}

function mergeShaderGraphGpuHelperDeclarations(...expressions) {
    const declarations = new Map();
    expressions.forEach((expression) => {
        (expression && Array.isArray(expression.helperDeclarations) ? expression.helperDeclarations : [])
            .forEach((declaration) => {
                const text = String(declaration || '').trim();
                if (text) declarations.set(text, text);
            });
    });
    return [...declarations.values()].sort();
}

function mergeShaderGraphGpuAttributes(...expressions) {
    const bindings = new Map();
    expressions.forEach((expression) => {
        (expression && Array.isArray(expression.attributes) ? expression.attributes : [])
            .forEach((binding) => {
                if (!binding || !binding.attributeName || !binding.varyingName) return;
                bindings.set(`${binding.attributeName}:${binding.varyingName}`, binding);
            });
    });
    return [...bindings.values()].sort((a, b) => {
        const keyA = `${a.attributeName}:${a.varyingName}`;
        const keyB = `${b.attributeName}:${b.varyingName}`;
        return keyA.localeCompare(keyB);
    });
}

function inheritReferencedShaderGraphGpuAttributes(context, expression) {
    if (!expression || !context || !context.cache) return expression;
    const source = [
        String(expression.code || ''),
        ...(Array.isArray(expression.helperDeclarations) ? expression.helperDeclarations : [])
    ].join('\n');
    if (!source) return expression;
    const dependencies = [expression];
    context.cache.forEach((cachedExpression) => {
        if (!cachedExpression || cachedExpression === expression) return;
        const referenced = (Array.isArray(cachedExpression.attributes) ? cachedExpression.attributes : [])
            .some((binding) => binding && binding.varyingName && source.includes(binding.varyingName));
        if (referenced) dependencies.push(cachedExpression);
    });
    const attributes = mergeShaderGraphGpuAttributes(...dependencies);
    return attributes.length > 0 ? { ...expression, attributes } : expression;
}

function shaderGraphGpuProgramUsesHelper(program, helperName) {
    return !!(Array.isArray(program && program.helpers) && program.helpers.includes(String(helperName || '').trim()));
}

function createShaderGraphGpuGeometryVaryingDeclarations(program) {
    if (!shaderGraphGpuProgramUsesHelper(program, 'geometryData')) return '';
    return [
        'varying vec3 vShaderGraphLocalPosition;',
        'varying vec3 vShaderGraphWorldPosition;',
        'varying vec3 vShaderGraphViewPosition;',
        'varying vec4 vShaderGraphClipPosition;',
        'varying vec3 vShaderGraphLocalNormal;',
        'varying vec3 vShaderGraphWorldNormal;',
        'varying vec3 vShaderGraphViewNormal;',
        'varying vec3 vShaderGraphWorldTangent;'
    ].join('\n');
}

function createShaderGraphGpuAttributeDeclarations(program) {
    const attributeBindings = Array.isArray(program && program.attributeBindings) ? program.attributeBindings : [];
    if (attributeBindings.length === 0) return { vertex: '', fragment: '', assignments: '' };
    return {
        vertex: attributeBindings.map((binding) => `attribute ${normalizeShaderGraphAttributeType(binding.attributeType, 'vec4')} ${binding.attributeName};\nvarying ${normalizeShaderGraphAttributeType(binding.varyingType, binding.attributeType || 'vec4')} ${binding.varyingName};`).join('\n'),
        fragment: attributeBindings.map((binding) => `varying ${normalizeShaderGraphAttributeType(binding.varyingType, binding.attributeType || 'vec4')} ${binding.varyingName};`).join('\n'),
        assignments: attributeBindings.map((binding) => `${binding.varyingName} = ${binding.sourceExpression || binding.attributeName};`).join('\n')
    };
}

function shaderGraphGpuExpressionUsesUv(expression) {
    return !!(expression && (
        expression.usesUv
        || (Array.isArray(expression.uniforms) && expression.uniforms.some((uniform) => uniform.type === 'sampler2D'))
    ));
}

function mergeShaderGraphGpuUsesUv(...expressions) {
    return expressions.some(shaderGraphGpuExpressionUsesUv);
}

function coerceShaderGraphGpuExpression(expression, glslType) {
    if (!expression) return null;
    if (expression.glslType === glslType) return expression;
    if (expression.glslType === 'vec2' && glslType === 'vec3') {
        return {
            ...expression,
            glslType: 'vec3',
            code: `vec3( ${expression.code}, 0.0 )`
        };
    }
    if (expression.glslType === 'float' && glslType === 'vec2') {
        return {
            ...expression,
            glslType: 'vec2',
            code: `vec2( ${expression.code} )`
        };
    }
    if (expression.glslType === 'vec3' && glslType === 'vec2') {
        return {
            ...expression,
            glslType: 'vec2',
            code: `( ${expression.code} ).xy`
        };
    }
    if (expression.glslType === 'float' && glslType === 'vec3') {
        return {
            ...expression,
            glslType: 'vec3',
            code: `vec3( ${expression.code} )`
        };
    }
    if (expression.glslType === 'vec3' && glslType === 'float') {
        return {
            ...expression,
            glslType: 'float',
            code: `dot( ${expression.code}, vec3( 0.2126, 0.7152, 0.0722 ) )`
        };
    }
    return null;
}

function createShaderGraphGpuLinkedExpression(context, link, glslType) {
    if (!link) return null;
    const linkedSocket = resolveShaderGraphGetVarLinkedSocket(context, link, glslType);
    return coerceShaderGraphGpuExpression(
        createShaderGraphGpuNodeExpression(context, link.from, linkedSocket),
        glslType
    );
}

function createShaderGraphGpuSurfacePreviewExpression(context, nodeId) {
    return (
        createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'baseColor')
        || createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'emissive')
        || coerceShaderGraphGpuExpression(createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'alpha'), 'vec3')
        || coerceShaderGraphGpuExpression(createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'ao'), 'vec3')
        || coerceShaderGraphGpuExpression(createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'roughness'), 'vec3')
        || coerceShaderGraphGpuExpression(createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'metalness'), 'vec3')
        || coerceShaderGraphGpuExpression(createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'normal'), 'vec3')
    );
}

function createShaderGraphGpuSurfaceAlphaMaskExpression(context, nodeId) {
    const node = context && context.nodesById ? context.nodesById.get(nodeId) : null;
    const type = normalizeShaderNodeType(node && node.type);
    if (node && (type === 'principledBsdf' || type === 'subsurfaceBsdf' || type === 'opticsBsdf' || type === 'unlit' || type === 'emission')) {
        const alphaLink = getShaderGraphInputLink(context, node, 'Alpha');
        const nodeAlpha = Number(node.alpha);
        if (alphaLink || (Number.isFinite(nodeAlpha) && Math.abs(nodeAlpha - 1) > 0.000001)) {
            const explicitAlpha = createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'alpha');
            if (explicitAlpha) return explicitAlpha;
        }
        return {
            glslType: 'float',
            code: '1.0',
            uniforms: []
        };
    }
    return (
        coerceShaderGraphGpuExpression(createShaderGraphGpuSurfacePreviewExpression(context, nodeId), 'float')
        || createShaderGraphGpuSurfaceComponentExpression(context, nodeId, 'alpha')
    );
}

function getShaderGraphGpuInputExpression(context, node, inputSocket, fallbackKey, glslType) {
    const link = getShaderGraphInputLink(context, node, inputSocket);
    if (link) {
        const coerced = createShaderGraphGpuLinkedExpression(context, link, glslType);
        if (coerced) return coerced;
        return null;
    }
    return createShaderGraphUniformExpression(context, node, fallbackKey, glslType);
}

function getShaderGraphGpuMaskedScalarInputExpression(context, node, inputSocket, fallbackKey, fallbackValue = 0) {
    const fallbackExpression = createShaderGraphUniformExpression(context, node, fallbackKey, 'float')
        || {
            glslType: 'float',
            code: formatGlslFloat(node && node[fallbackKey], fallbackValue),
            uniforms: []
        };
    const link = getShaderGraphInputLink(context, node, inputSocket);
    if (!link) return fallbackExpression;
    const linkedExpression = createShaderGraphGpuNodeExpression(context, link.from, link.fromSocket);
    const maskExpression = coerceShaderGraphGpuExpression(linkedExpression, 'float');
    if (!maskExpression) return fallbackExpression;
    return {
        glslType: 'float',
        code: `clamp( ( ${maskExpression.code} ) * ( ${fallbackExpression.code} ), 0.0, 1.0 )`,
        uniforms: mergeShaderGraphGpuUniforms(maskExpression, fallbackExpression),
        helpers: mergeShaderGraphGpuHelpers(maskExpression, fallbackExpression),
        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(maskExpression, fallbackExpression),
        usesUv: mergeShaderGraphGpuUsesUv(maskExpression, fallbackExpression)
    };
}

function getShaderGraphGpuVectorInputExpression(context, node, inputSocket) {
    const link = getShaderGraphInputLink(context, node, inputSocket);
    if (link) {
        const coerced = createShaderGraphGpuLinkedExpression(context, link, 'vec2');
        if (coerced) return coerced;
        return null;
    }
    return createShaderGraphUvExpression();
}

function getShaderGraphGpuBumpHeightExpression(context, node) {
    const link = getShaderGraphInputLink(context, node, 'Height');
    if (!link) return null;
    const linkedExpression = createShaderGraphGpuNodeExpression(context, link.from, link.fromSocket);
    if (!linkedExpression) return null;
    if (linkedExpression.glslType === 'float') return linkedExpression;
    if (linkedExpression.glslType !== 'vec3') return null;

    const channel = String(node && node.heightChannel || 'Red');
    if (channel === 'Luminance') return coerceShaderGraphGpuExpression(linkedExpression, 'float');
    const component = channel === 'Green' ? 'g' : channel === 'Blue' ? 'b' : 'r';
    return {
        ...linkedExpression,
        glslType: 'float',
        code: `( ${linkedExpression.code} ).${component}`
    };
}

function getShaderGraphGpuProceduralVectorInputExpression(context, node, inputSocket, use3D = false) {
    if (!use3D) return getShaderGraphGpuVectorInputExpression(context, node, inputSocket);
    return getShaderGraphGpuVector3InputExpression(
        context,
        node,
        inputSocket,
        createShaderGraphGeometryDataExpression('vec3', 'vShaderGraphLocalPosition')
    );
}

function getShaderGraphGpuVector3InputExpression(context, node, inputSocket, fallbackExpression = null) {
    const link = getShaderGraphInputLink(context, node, inputSocket);
    if (link) {
        const coerced = createShaderGraphGpuLinkedExpression(context, link, 'vec3');
        if (coerced) return coerced;
        return null;
    }
    if (fallbackExpression) {
        const coercedFallback = coerceShaderGraphGpuExpression(fallbackExpression, 'vec3');
        if (coercedFallback) return coercedFallback;
    }
    return createShaderGraphUniformExpression(context, node, inputSocket, 'vec3');
}

function getLinkedMaskModulatedScalarInputValue(context, node, inputSocket, fallbackResult, surfaceKey = 'roughness') {
    const state = getLinkedInputState(context, node, inputSocket, fallbackResult);
    if (!state.linked) return state.value || fallbackResult;
    const mask = coerceShaderGraphResultToScalarChannel(state.value, surfaceKey);
    if (!mask) return fallbackResult;
    if (mask.kind !== 'float') return mask;
    const maskValue = clamp01(getFloatResultValue(mask, 0), 0);
    const baseValue = clamp01(getFloatResultValue(fallbackResult, 0), 0);
    return makeFloatResult(maskValue * baseValue, baseValue);
}

function createShaderGraphMathExpressionCode(operation, valueA, valueB, valueC) {
    const a = valueA.code;
    const b = valueB.code;
    const c = valueC && valueC.code ? valueC.code : '0.0';
    if (operation === 'Add') return `( ${a} + ${b} )`;
    if (operation === 'Subtract') return `( ${a} - ${b} )`;
    if (operation === 'Multiply') return `( ${a} * ${b} )`;
    if (operation === 'Divide') return `( abs( ${b} ) < 0.000001 ? 0.0 : ( ${a} / ${b} ) )`;
    if (operation === 'Minimum') return `min( ${a}, ${b} )`;
    if (operation === 'Maximum') return `max( ${a}, ${b} )`;
    if (operation === 'Power') return `pow( max( ${a}, 0.0 ), ${b} )`;
    if (operation === 'Square Root') return `sqrt( max( ${a}, 0.0 ) )`;
    if (operation === 'Absolute') return `abs( ${a} )`;
    if (operation === 'Less Than') return `( ${a} < ${b} ? 1.0 : 0.0 )`;
    if (operation === 'Greater Than') return `( ${a} > ${b} ? 1.0 : 0.0 )`;
    if (operation === 'Round') return `floor( ${a} + 0.5 )`;
    if (operation === 'Floor') return `floor( ${a} )`;
    if (operation === 'Ceil') return `ceil( ${a} )`;
    if (operation === 'Fraction') return `fract( ${a} )`;
    if (operation === 'Modulo') return `( abs( ${b} ) < 0.000001 ? 0.0 : mod( ${a}, ${b} ) )`;
    if (operation === 'Sine') return `sin( ${a} )`;
    if (operation === 'Cosine') return `cos( ${a} )`;
    if (operation === 'Ping Pong') return `( max( abs( ${b} ), 0.000001 ) - abs( mod( ${a}, max( abs( ${b} ), 0.000001 ) * 2.0 ) - max( abs( ${b} ), 0.000001 ) ) )`;
    if (operation === 'Wrap') return `( ${b} == ${c} ? ${b} : mod( ${a} - ${b}, ${c} - ${b} ) + ${b} )`;
    if (operation === 'Snap') return `( abs( ${b} ) < 0.000001 ? ${a} : floor( ${a} / ${b} ) * ${b} )`;
    return null;
}

function createShaderGraphMapRangeExpressionCode(value, fromMin, fromMax, toMin, toMax, shouldClamp = true, mode = 'Linear') {
    const range = `( ${fromMax.code} - ${fromMin.code} )`;
    let t = `( abs( ${range} ) < 0.000001 ? 0.0 : ( ${value.code} - ${fromMin.code} ) / ${range} )`;
    if (shouldClamp || mode === 'Smooth Step' || mode === 'Smoother Step') t = `clamp( ${t}, 0.0, 1.0 )`;
    if (mode === 'Smooth Step') t = `( ${t} * ${t} * ( 3.0 - 2.0 * ${t} ) )`;
    if (mode === 'Smoother Step') t = `( ${t} * ${t} * ${t} * ( ${t} * ( ${t} * 6.0 - 15.0 ) + 10.0 ) )`;
    return `( ${toMin.code} + ( ${toMax.code} - ${toMin.code} ) * ${t} )`;
}

function createShaderGraphClampExpressionCode(value, min, max) {
    return `clamp( ${value.code}, min( ${min.code}, ${max.code} ), max( ${min.code}, ${max.code} ) )`;
}

function createShaderGraphFloatCurveExpressionCode(points, factorCode) {
    const curvePoints = normalizeFloatCurvePoints(points);
    if (curvePoints.length === 0) return '0.0';
    let code = formatGlslFloat(curvePoints[curvePoints.length - 1].y, 0);
    for (let index = curvePoints.length - 2; index >= 0; index -= 1) {
        const start = curvePoints[index];
        const end = curvePoints[index + 1];
        const range = Math.max(0.000001, end.x - start.x);
        const tCode = `clamp( ( ${factorCode} - ${formatGlslFloat(start.x, 0)} ) / ${formatGlslFloat(range, 1)}, 0.0, 1.0 )`;
        const segmentCode = `mix( ${formatGlslFloat(start.y, 0)}, ${formatGlslFloat(end.y, 0)}, ${tCode} )`;
        code = `( ${factorCode} <= ${formatGlslFloat(end.x, 0)} ? ${segmentCode} : ${code} )`;
    }
    return `( ${factorCode} <= ${formatGlslFloat(curvePoints[0].x, 0)} ? ${formatGlslFloat(curvePoints[0].y, 0)} : ${code} )`;
}

function createShaderGraphSeparateColorExpressionCode(color, mode = 'RGB', socketName = '') {
    const index = getColorComponentSocketIndex(socketName);
    if (mode === 'HSV') return `shaderGraphRgbToHsv( clamp( ${color.code}, 0.0, 1.0 ) ).${['x', 'y', 'z'][index]}`;
    if (mode === 'HSL') return `shaderGraphRgbToHsl( clamp( ${color.code}, 0.0, 1.0 ) ).${['x', 'y', 'z'][index]}`;
    return `( clamp( ${color.code}, 0.0, 1.0 ) ).${['r', 'g', 'b'][index]}`;
}

function createShaderGraphCombineColorExpressionCode(a, b, c, mode = 'RGB') {
    const components = `vec3( ${a.code}, ${b.code}, ${c.code} )`;
    if (mode === 'HSV') return `shaderGraphHsvToRgb( ${components} )`;
    if (mode === 'HSL') return `shaderGraphHslToRgb( ${components} )`;
    return `clamp( ${components}, 0.0, 1.0 )`;
}

function createShaderGraphSeparateVectorExpressionCode(vector, socketName = '') {
    const component = ['x', 'y', 'z'][getVectorComponentSocketIndex(socketName)] || 'x';
    return `( ${vector.code} ).${component}`;
}

function createShaderGraphCombineVectorExpressionCode(x, y, z) {
    return `vec3( ${x.code}, ${y.code}, ${z.code} )`;
}

function createShaderGraphVectorRotateExpressionCode(vector, center, axis, angle, rotation, mode = 'Axis Angle', invert = false) {
    const normalizedMode = normalizeVectorRotateMode(mode);
    if (normalizedMode === 'Euler') {
        const rotationCode = invert === true ? `-( ${rotation.code} )` : rotation.code;
        return `shaderGraphVectorRotateEuler( ${vector.code}, ${center.code}, ${rotationCode} )`;
    }
    const axisCode = normalizedMode === 'X Axis'
        ? 'vec3( 1.0, 0.0, 0.0 )'
        : normalizedMode === 'Y Axis'
            ? 'vec3( 0.0, 1.0, 0.0 )'
            : normalizedMode === 'Z Axis'
                ? 'vec3( 0.0, 0.0, 1.0 )'
                : axis.code;
    const angleCode = invert === true ? `-( ${angle.code} )` : angle.code;
    return `shaderGraphVectorRotateAxisAngle( ${vector.code}, ${center.code}, ${axisCode}, ${angleCode} )`;
}

function createShaderGraphVectorTransformPointMatrixCode(space, objectInverseCode, viewInverseCode, direction = 'toWorld') {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (direction === 'toWorld') {
        if (normalizedSpace === 'World') return 'mat4( 1.0 )';
        if (normalizedSpace === 'Camera') return viewInverseCode;
        return 'modelMatrix';
    }
    if (normalizedSpace === 'World') return 'mat4( 1.0 )';
    if (normalizedSpace === 'Camera') return 'viewMatrix';
    return objectInverseCode;
}

function createShaderGraphVectorTransformNormalMatrixCode(space, objectInverseCode, viewInverseCode, direction = 'toWorld') {
    const normalizedSpace = normalizeVectorTransformSpace(space);
    if (direction === 'toWorld') {
        if (normalizedSpace === 'World') return 'mat3( 1.0 )';
        if (normalizedSpace === 'Camera') return `transpose( mat3( viewMatrix ) )`;
        return `transpose( mat3( ${objectInverseCode} ) )`;
    }
    if (normalizedSpace === 'World') return 'mat3( 1.0 )';
    if (normalizedSpace === 'Camera') return `transpose( mat3( ${viewInverseCode} ) )`;
    return `transpose( mat3( modelMatrix ) )`;
}

function createShaderGraphVectorTransformExpressionCode(vector, vectorType, convertFrom, convertTo, objectInverseCode, viewInverseCode) {
    const normalizedType = normalizeVectorTransformType(vectorType);
    const fromSpace = normalizeVectorTransformSpace(convertFrom);
    const toSpace = normalizeVectorTransformSpace(convertTo);
    if (fromSpace === toSpace) return vector.code;
    if (normalizedType === 'Normal') {
        const toWorldNormal = createShaderGraphVectorTransformNormalMatrixCode(fromSpace, objectInverseCode, viewInverseCode, 'toWorld');
        const fromWorldNormal = createShaderGraphVectorTransformNormalMatrixCode(toSpace, objectInverseCode, viewInverseCode, 'fromWorld');
        return `normalize( ${fromWorldNormal} * normalize( ${toWorldNormal} * ${vector.code} ) )`;
    }
    const toWorldPoint = createShaderGraphVectorTransformPointMatrixCode(fromSpace, objectInverseCode, viewInverseCode, 'toWorld');
    const fromWorldPoint = createShaderGraphVectorTransformPointMatrixCode(toSpace, objectInverseCode, viewInverseCode, 'fromWorld');
    const weight = normalizedType === 'Point' ? '1.0' : '0.0';
    return `( ${fromWorldPoint} * vec4( ( ${toWorldPoint} * vec4( ${vector.code}, ${weight} ) ).xyz, ${weight} ) ).xyz`;
}

function createShaderGraphGradientFactorCode(vector, gradientType = 'Linear') {
    const uv = vector.code;
    if (gradientType === 'Radial') return `clamp( length( ${uv} - vec2( 0.5 ) ) * 2.0, 0.0, 1.0 )`;
    if (gradientType === 'Spherical') return `clamp( 1.0 - length( ${uv} - vec2( 0.5 ) ) * 2.0, 0.0, 1.0 )`;
    if (gradientType === 'Diagonal') return `clamp( ( ${uv}.x + ${uv}.y ) * 0.5, 0.0, 1.0 )`;
    if (gradientType === 'Quadratic') return `pow( clamp( ${uv}.x, 0.0, 1.0 ), 2.0 )`;
    return `clamp( ${uv}.x, 0.0, 1.0 )`;
}

function createShaderGraphCheckerFactorCode(vector, scale) {
    const safeScale = `max( ${scale.code}, 0.000001 )`;
    return `mod( floor( ${vector.code}.x * ${safeScale} ) + floor( ${vector.code}.y * ${safeScale} ), 2.0 )`;
}

function createShaderGraphNoiseFactorCode(vector, scale, detail, roughness, distortion, use3D = false) {
    if (use3D) {
        return `shaderGraphFbmNoise3D( ${vector.code} * max( ${scale.code}, 0.000001 ) + vec3( ${distortion.code} * 0.137, ${distortion.code} * 0.271, ${distortion.code} * 0.193 ), ${detail.code}, ${roughness.code} )`;
    }
    return `shaderGraphFbmNoise( ${vector.code} * max( ${scale.code}, 0.000001 ) + vec2( ${distortion.code} * 0.137, ${distortion.code} * 0.271 ), ${detail.code}, ${roughness.code} )`;
}

function createShaderGraphVoronoiDistanceCode(vector, scale, randomness, smoothness, use3D = false) {
    if (use3D) {
        return `shaderGraphVoronoiDistance3D( ${vector.code} * max( ${scale.code}, 0.000001 ), clamp( ${randomness.code}, 0.0, 1.0 ), max( ${smoothness.code}, 0.0 ) )`;
    }
    return `shaderGraphVoronoiDistance( ${vector.code} * max( ${scale.code}, 0.000001 ), clamp( ${randomness.code}, 0.0, 1.0 ), max( ${smoothness.code}, 0.0 ) )`;
}

function createShaderGraphBrickFactorCode(vector, scale, mortarSize) {
    return `shaderGraphBrickFactor( ${vector.code} * max( ${scale.code}, 0.000001 ), clamp( ${mortarSize.code}, 0.0, 0.49 ) )`;
}

function createShaderGraphMappingExpressionCode(vector, location, rotation, scale) {
    return `shaderGraphMapping( ${vector.code}, ${location.code}, ${rotation.code}, ${scale.code} )`;
}

function createShaderGraphMatcapExpressionCode() {
    return `vec3( shaderGraphMatcapUv( vShaderGraphViewPosition, vShaderGraphViewNormal ), 0.0 )`;
}

function createShaderGraphDirectionalMatcapExpressionCode(direction) {
    return `vec3( shaderGraphDirectionalMatcapUv( ${direction.code}, vShaderGraphWorldNormal ), 0.0 )`;
}

function createShaderGraphScreenSpaceExpressionCode() {
    return `vec3( shaderGraphScreenSpaceUv( vShaderGraphClipPosition ), 0.0 )`;
}

function createShaderGraphViewProjectionExpressionCode() {
    return `vec3( shaderGraphViewProjectionUv( vShaderGraphViewPosition ), 0.0 )`;
}

function createShaderGraphCylindricalExpressionCode(vectorCode) {
    return `vec3( shaderGraphCylindricalUv( ${vectorCode} ), 0.0 )`;
}

function createShaderGraphSphericalExpressionCode(vectorCode) {
    return `vec3( shaderGraphSphericalUv( ${vectorCode} ), 0.0 )`;
}

function createShaderGraphMappingHelperDeclaration() {
    return `
vec3 shaderGraphRotateEulerXYZ( vec3 value, vec3 rotation ) {
    vec3 c = cos( rotation );
    vec3 s = sin( rotation );
    mat3 rotX = mat3(
        1.0, 0.0, 0.0,
        0.0, c.x, -s.x,
        0.0, s.x, c.x
    );
    mat3 rotY = mat3(
        c.y, 0.0, s.y,
        0.0, 1.0, 0.0,
        -s.y, 0.0, c.y
    );
    mat3 rotZ = mat3(
        c.z, -s.z, 0.0,
        s.z, c.z, 0.0,
        0.0, 0.0, 1.0
    );
    return rotZ * rotY * rotX * value;
}

vec3 shaderGraphMapping( vec3 vector, vec3 location, vec3 rotation, vec3 scale ) {
    return shaderGraphRotateEulerXYZ( vector * scale, rotation ) + location;
}

vec2 shaderGraphScreenSpaceUv( vec4 clipPosition ) {
    float safeW = abs( clipPosition.w ) > 0.000001 ? clipPosition.w : 1.0;
    return ( clipPosition.xy / safeW ) * 0.5 + 0.5;
}

vec2 shaderGraphViewProjectionUv( vec3 viewPosition ) {
    float safeZ = max( abs( viewPosition.z ), 0.000001 );
    return vec2( viewPosition.x / safeZ, viewPosition.y / safeZ ) * 0.5 + 0.5;
}

vec2 shaderGraphMatcapUv( vec3 viewPosition, vec3 viewNormal ) {
    vec3 safeViewDir = normalize( length( viewPosition ) > 0.000001 ? -viewPosition : vec3( 0.0, 0.0, 1.0 ) );
    vec3 xAxis = vec3( safeViewDir.z, 0.0, -safeViewDir.x );
    vec3 x = normalize( length( xAxis ) > 0.000001 ? xAxis : vec3( 1.0, 0.0, 0.0 ) );
    vec3 y = cross( safeViewDir, x );
    vec3 safeNormal = normalize( length( viewNormal ) > 0.000001 ? viewNormal : vec3( 0.0, 0.0, 1.0 ) );
    return vec2( dot( x, safeNormal ), dot( y, safeNormal ) ) * 0.495 + 0.5;
}

vec2 shaderGraphDirectionalMatcapUv( vec3 worldDirection, vec3 worldNormal ) {
    vec3 direction = normalize( length( worldDirection ) > 0.000001 ? worldDirection : vec3( 0.0, 0.0, 1.0 ) );
    vec3 referenceUp = abs( direction.y ) < 0.999 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
    vec3 x = normalize( cross( referenceUp, direction ) );
    vec3 y = cross( direction, x );
    vec3 normal = normalize( length( worldNormal ) > 0.000001 ? worldNormal : direction );
    return vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
}

vec2 shaderGraphCylindricalUv( vec3 vector ) {
    const float SHADER_GRAPH_TWO_PI = 6.28318530718;
    float u = atan( vector.x, vector.z ) / SHADER_GRAPH_TWO_PI + 0.5;
    return vec2( u, vector.y );
}

vec2 shaderGraphSphericalUv( vec3 vector ) {
    const float SHADER_GRAPH_PI = 3.14159265359;
    const float SHADER_GRAPH_TWO_PI = 6.28318530718;
    vec3 safeVector = length( vector ) > 0.000001 ? normalize( vector ) : vec3( 0.0, 0.0, 1.0 );
    float u = atan( safeVector.x, safeVector.z ) / SHADER_GRAPH_TWO_PI + 0.5;
    float v = acos( clamp( safeVector.y, -1.0, 1.0 ) ) / SHADER_GRAPH_PI;
    return vec2( u, v );
}

vec2 shaderGraphBoxUvX( vec3 vector, vec3 normal ) {
    return vec2( normal.x < 0.0 ? -vector.z : vector.z, vector.y );
}

vec2 shaderGraphBoxUvY( vec3 vector, vec3 normal ) {
    return vec2( vector.x, normal.y < 0.0 ? -vector.z : vector.z );
}

vec2 shaderGraphBoxUvZ( vec3 vector, vec3 normal ) {
    return vec2( normal.z < 0.0 ? -vector.x : vector.x, vector.y );
}

vec3 shaderGraphTriplanarWeights( vec3 normal, float blendSharpness ) {
    vec3 weights = pow( abs( normal ), vec3( clamp( blendSharpness, 0.25, 16.0 ) ) );
    float total = max( weights.x + weights.y + weights.z, 0.000001 );
    return weights / total;
}`.trim();
}

function createShaderGraphVectorRotateHelperDeclaration() {
    return `
vec3 shaderGraphVectorRotateAxisAngle( vec3 vector, vec3 center, vec3 axis, float angle ) {
    vec3 pivoted = vector - center;
    vec3 safeAxis = normalize( length( axis ) > 0.000001 ? axis : vec3( 0.0, 0.0, 1.0 ) );
    float c = cos( angle );
    float s = sin( angle );
    vec3 rotated = pivoted * c + cross( safeAxis, pivoted ) * s + safeAxis * dot( safeAxis, pivoted ) * ( 1.0 - c );
    return rotated + center;
}

vec3 shaderGraphVectorRotateEuler( vec3 vector, vec3 center, vec3 rotation ) {
    return shaderGraphRotateEulerXYZ( vector - center, rotation ) + center;
}`.trim();
}

function getShaderGraphGpuLinkedVector3InputExpression(context, node, inputSocket) {
    const link = getShaderGraphInputLink(context, node, inputSocket);
    if (!link) return null;
    const linkedExpression = createShaderGraphGpuNodeExpression(context, link.from, link.fromSocket);
    return coerceShaderGraphGpuExpression(linkedExpression, 'vec3');
}

function getShaderGraphGpuMappingBaseExpression(context, node, mappingType) {
    const linkedVector = getShaderGraphGpuLinkedVector3InputExpression(context, node, 'Vector');
    if (mappingType === 'World-space') return createShaderGraphGeometryDataExpression('vec3', 'vShaderGraphWorldPosition');
    if (mappingType === 'Object-space') return createShaderGraphGeometryDataExpression('vec3', 'vShaderGraphLocalPosition');
    if (linkedVector) return linkedVector;
    return createShaderGraphGeometryDataExpression('vec3', 'vShaderGraphLocalPosition');
}

function getShaderGraphObjectTransformPlane(node) {
    const plane = String(node.projectionPlane || 'XY').trim().toLowerCase();
    return plane === 'xz' || plane === 'yz' ? plane : 'xy';
}

function getShaderGraphGpuObjectTransformBaseExpression(context, node) {
    const link = getShaderGraphInputLink(context, node, 'Vector');
    if (link) return createShaderGraphGpuLinkedExpression(context, link, 'vec3');
    const inverse = createShaderGraphSyntheticUniformExpression(
        node, 'controllerInverseMatrix', 'mat4', 'mat4', EMPTY_SHADER_OBJECT_TRANSFORM,
        { shaderGraphSource: 'objectTransformMapping' }
    );
    const isVertex = context.stage === 'vertex';
    const localPosition = isVertex ? 'transformed' : 'vShaderGraphLocalPosition';
    const worldPosition = isVertex
        ? 'shaderGraphMappingWorldPosition'
        : 'vec4( vShaderGraphWorldPosition, 1.0 )';
    const plane = getShaderGraphObjectTransformPlane(node);
    return {
        ...inverse,
        glslType: 'vec3',
        code: `vec3( mix( ${localPosition}, ( ${inverse.code} * ${worldPosition} ).xyz, step( 0.5, ${inverse.code}[3][3] ) ).${plane}, 0.0 )`,
        helpers: [isVertex ? 'objectTransformMappingVertex' : 'geometryData']
    };
}

function createShaderGraphImageTextureProjectionSampleCode(mappingType, samplerCode, vectorCode, normalCode, tilingCode, offsetCode, triplanarAxis = '', triplanarBlendCode = '1.0') {
    const uvX = `( shaderGraphBoxUvX( ${vectorCode}, ${normalCode} ) * ${tilingCode} + ${offsetCode} )`;
    const uvY = `( shaderGraphBoxUvY( ${vectorCode}, ${normalCode} ) * ${tilingCode} + ${offsetCode} )`;
    const uvZ = `( shaderGraphBoxUvZ( ${vectorCode}, ${normalCode} ) * ${tilingCode} + ${offsetCode} )`;
    const axis = String(triplanarAxis || '').toLowerCase();
    if (axis === 'x') return `texture2D( ${samplerCode}, ${uvX} )`;
    if (axis === 'y') return `texture2D( ${samplerCode}, ${uvY} )`;
    if (axis === 'z') return `texture2D( ${samplerCode}, ${uvZ} )`;
    if (axis === 'top' || axis === 'bottom') return `texture2D( ${samplerCode}, ${uvY} )`;
    if (axis === 'side') {
        const sideTotal = `max( abs( ${normalCode} ).x + abs( ${normalCode} ).z, 0.000001 )`;
        return `( texture2D( ${samplerCode}, ${uvX} ) * ( abs( ${normalCode} ).x / ${sideTotal} )
            + texture2D( ${samplerCode}, ${uvZ} ) * ( abs( ${normalCode} ).z / ${sideTotal} ) )`;
    }
    if (mappingType === 'Box / Cubic') {
        return `( abs( ${normalCode} ).x >= abs( ${normalCode} ).y && abs( ${normalCode} ).x >= abs( ${normalCode} ).z
            ? texture2D( ${samplerCode}, ${uvX} )
            : ( abs( ${normalCode} ).y >= abs( ${normalCode} ).z
                ? texture2D( ${samplerCode}, ${uvY} )
                : texture2D( ${samplerCode}, ${uvZ} ) ) )`;
    }
    const weights = `shaderGraphTriplanarWeights( ${normalCode}, ${triplanarBlendCode} )`;
    return `( texture2D( ${samplerCode}, ${uvX} ) * ${weights}.x
        + texture2D( ${samplerCode}, ${uvY} ) * ${weights}.y
        + texture2D( ${samplerCode}, ${uvZ} ) * ${weights}.z )`;
}

function createShaderGraphOpticsHelperDeclaration() {
    return `
float shaderGraphOpticsFresnel( float ior, float hardness, vec3 worldNormal, vec3 viewDir ) {
    vec3 safeWorldNormal = normalize( length( worldNormal ) > 0.000001 ? worldNormal : vec3( 0.0, 1.0, 0.0 ) );
    vec3 safeViewDir = normalize( length( viewDir ) > 0.000001 ? viewDir : vec3( 0.0, 0.0, 1.0 ) );
    float cosTheta = clamp( abs( dot( safeWorldNormal, safeViewDir ) ), 0.0, 1.0 );
    float safeIor = max( ior, 1.0 );
    float r0 = pow( ( 1.0 - safeIor ) / ( 1.0 + safeIor ), 2.0 );
    float factor = r0 + ( 1.0 - r0 ) * pow( 1.0 - cosTheta, 5.0 );
    float hardnessPower = mix( 0.75, 4.0, clamp( hardness, 0.0, 1.0 ) );
    return pow( clamp( factor, 0.0, 1.0 ), hardnessPower );
}

vec2 shaderGraphOpticsDirectionToEquirectUv( vec3 dir ) {
    vec3 safeDir = normalize( length( dir ) > 0.000001 ? dir : vec3( 0.0, 0.0, 1.0 ) );
    vec2 uv = vec2( atan( safeDir.z, safeDir.x ), asin( clamp( safeDir.y, -1.0, 1.0 ) ) );
    uv *= vec2( 0.15915494309, 0.31830988618 );
    uv += 0.5;
    uv.y = 1.0 - uv.y;
    return uv;
}

vec3 shaderGraphOpticsEnvironmentColor( sampler2D envMap, float envAvailable, vec3 envFallback, vec3 dir ) {
    if ( envAvailable < 0.5 ) return envFallback;
    return texture2D( envMap, shaderGraphOpticsDirectionToEquirectUv( dir ) ).rgb;
}

vec3 shaderGraphOpticsSceneCaptureColor( sampler2D envMap, float envAvailable, vec3 envFallback, samplerCube sceneCaptureMap, float sceneCaptureAvailable, vec3 dir ) {
    vec3 sampledDir = normalize( length( dir ) > 0.000001 ? dir : vec3( 0.0, 0.0, 1.0 ) );
    vec3 sampledColor = shaderGraphOpticsEnvironmentColor( envMap, envAvailable, envFallback, sampledDir );
    if ( sceneCaptureAvailable > 0.5 ) {
        sampledColor = textureCube( sceneCaptureMap, sampledDir ).rgb;
    }
    return sampledColor;
}

vec3 shaderGraphOpticsPlanarColor( sampler2D planarMap, float planarAvailable, mat4 planarMatrix, vec3 worldPos, vec2 uvOffset, out float planarMask ) {
    if ( planarAvailable < 0.5 ) {
        planarMask = 0.0;
        return vec3( 0.0 );
    }
    vec4 projected = planarMatrix * vec4( worldPos, 1.0 );
    if ( projected.w <= 0.0001 ) {
        planarMask = 0.0;
        return vec3( 0.0 );
    }
    vec2 uv = projected.xy / projected.w + uvOffset;
    planarMask = step( 0.0, uv.x ) * step( 0.0, uv.y ) * step( uv.x, 1.0 ) * step( uv.y, 1.0 );
    if ( planarMask <= 0.0 ) return vec3( 0.0 );
    return texture2D( planarMap, uv ).rgb;
}

vec3 shaderGraphOpticsSceneColor( sampler2D sceneColorMap, float sceneColorAvailable, vec2 sceneColorSize, vec2 uv, out float sceneMask ) {
    sceneMask = 0.0;
    if ( sceneColorAvailable < 0.5 ) return vec3( 0.0 );
    vec2 safeUv = clamp( uv, vec2( 0.001 ), vec2( 0.999 ) );
    sceneMask = step( 0.0, safeUv.x ) * step( 0.0, safeUv.y ) * step( safeUv.x, 1.0 ) * step( safeUv.y, 1.0 );
    return texture2D( sceneColorMap, safeUv ).rgb;
}`.trim();
}

function createShaderGraphOpticsUniformExpression(node, key, type, glslType, value = null) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        key,
        type,
        glslType,
        value,
        { shaderGraphSource: 'optics' }
    );
}

function createShaderGraphZDepthUniformExpression(node, key, type, glslType, value = null) {
    return createShaderGraphSyntheticUniformExpression(
        node,
        key,
        type,
        glslType,
        value,
        { shaderGraphSource: 'zDepth' }
    );
}

function createShaderGraphZDepthHelperDeclaration() {
    return `
float shaderGraphZDepthToViewDistance( float depthSample, float cameraNear, float cameraFar, float perspective ) {
    float clampedDepth = clamp( depthSample, 0.0, 1.0 );
    if ( perspective >= 0.5 ) {
        float zNdc = clampedDepth * 2.0 - 1.0;
        return ( 2.0 * cameraNear * cameraFar ) /
            max(
                cameraFar + cameraNear - zNdc * ( cameraFar - cameraNear ),
                0.00001
            );
    }
    return mix( cameraNear, cameraFar, clampedDepth );
}

vec2 shaderGraphZDepthSample(
    sampler2D sceneDepthMap,
    float sceneDepthAvailable,
    vec2 sceneDepthSize,
    float cameraNear,
    float cameraFar,
    float perspective,
    float transition,
    float hardness,
    float radius
) {
    if ( sceneDepthAvailable < 0.5 ) return vec2( 0.0, 1.0 );

    vec2 safeDepthSize = max( sceneDepthSize, vec2( 1.0 ) );
    vec2 screenUv = gl_FragCoord.xy / safeDepthSize;
    float fragmentDistance = shaderGraphZDepthToViewDistance( gl_FragCoord.z, cameraNear, cameraFar, perspective );
    float safeTransition = max( transition, 0.0001 );
    vec2 texelSize = 1.0 / safeDepthSize;
    float bestContactDistance = 1e20;
    int radiusInt = int( clamp( floor( radius + 0.5 ), 0.0, 3.0 ) );

    for ( int offsetY = -3; offsetY <= 3; offsetY++ ) {
        for ( int offsetX = -3; offsetX <= 3; offsetX++ ) {
            if ( abs( offsetX ) > radiusInt || abs( offsetY ) > radiusInt ) continue;

            vec2 pixelOffset = vec2( float( offsetX ), float( offsetY ) );
            vec2 sampleUv = clamp( screenUv + pixelOffset * texelSize, vec2( 0.0 ), vec2( 1.0 ) );
            float sceneDepthSample = texture2D( sceneDepthMap, sampleUv ).x;
            if ( sceneDepthSample >= 0.999999 ) continue;

            float sceneDistance = shaderGraphZDepthToViewDistance( sceneDepthSample, cameraNear, cameraFar, perspective );
            float depthGap = abs( sceneDistance - fragmentDistance );
            float pixelDistance = length( pixelOffset );
            float spatialPenalty = pixelDistance * safeTransition * 0.35;
            float contactDistance = depthGap + spatialPenalty;
            bestContactDistance = min( bestContactDistance, contactDistance );
        }
    }

    if ( bestContactDistance > 1e10 ) return vec2( 0.0, 1.0 );

    float factor = 1.0 - smoothstep( 0.0, safeTransition, bestContactDistance );
    float hardnessPower = mix( 1.0, 4.0, clamp( hardness, 0.0, 1.0 ) );
    factor = pow( clamp( factor, 0.0, 1.0 ), hardnessPower );
    float normalizedDistance = clamp( bestContactDistance / safeTransition, 0.0, 1.0 );
    return vec2( factor, normalizedDistance );
}`.trim();
}

function createShaderGraphOpticsBaseColorExpression(context, node) {
    const baseColor = getShaderGraphGpuInputExpression(context, node, 'Base Color', 'baseColor', 'vec3');
    const reflectionTint = getShaderGraphGpuInputExpression(context, node, 'Reflection Tint', 'reflectionTint', 'vec3');
    const refractionTint = getShaderGraphGpuInputExpression(context, node, 'Refraction Tint', 'refractionTint', 'vec3');
    const reflection = getShaderGraphGpuMaskedScalarInputExpression(context, node, 'Reflection', 'reflection', 0.5);
    const refraction = getShaderGraphGpuMaskedScalarInputExpression(context, node, 'Refraction', 'refraction', 0);
    const roughness = getShaderGraphGpuInputExpression(context, node, 'Roughness', 'roughness', 'float');
    const linkedNormal = getShaderGraphGpuInputExpression(context, node, 'Normal', null, 'vec3');
    const ior = createShaderGraphUniformExpression(context, node, 'ior', 'float');
    const fresnelHardness = createShaderGraphUniformExpression(context, node, 'fresnelHardness', 'float');
    const environmentMap = createShaderGraphOpticsUniformExpression(node, 'environmentMap', 'sampler2D', 'sampler2D', null);
    const environmentAvailable = createShaderGraphOpticsUniformExpression(node, 'environmentAvailable', 'float', 'float', 0);
    const environmentFallback = createShaderGraphOpticsUniformExpression(node, 'environmentFallback', 'color3', 'vec3', { r: 0.2, g: 0.2, b: 0.2 });
    const sceneCaptureMap = createShaderGraphOpticsUniformExpression(node, 'sceneCaptureMap', 'samplerCube', 'samplerCube', null);
    const sceneCaptureAvailable = createShaderGraphOpticsUniformExpression(node, 'sceneCaptureAvailable', 'float', 'float', 0);
    const planarReflectionMap = createShaderGraphOpticsUniformExpression(node, 'planarReflectionMap', 'sampler2D', 'sampler2D', null);
    const planarReflectionAvailable = createShaderGraphOpticsUniformExpression(node, 'planarReflectionAvailable', 'float', 'float', 0);
    const planarReflectionMatrix = createShaderGraphOpticsUniformExpression(node, 'planarReflectionMatrix', 'mat4', 'mat4', createIdentityMatrix4Elements());
    const sceneColor = createShaderGraphOpticsUniformExpression(node, 'sceneColor', 'sampler2D', 'sampler2D', null);
    const sceneColorAvailable = createShaderGraphOpticsUniformExpression(node, 'sceneColorAvailable', 'float', 'float', 0);
    const sceneColorSize = createShaderGraphOpticsUniformExpression(node, 'sceneColorSize', 'vec2', 'vec2', [1, 1]);
    const captureResolutionCode = formatGlslFloat(normalizeOpticsSceneResolution(node.sceneResolution), 128);
    if (!baseColor || !reflectionTint || !refractionTint || !reflection || !refraction || !roughness || !ior || !fresnelHardness) return null;

    const source = normalizeOpticsSourceMode(node.source);
    const reflectionMode = normalizeOpticsReflectionMode(node.reflectionMode);
    const worldNormalCode = linkedNormal
        ? (linkedNormal.normalSpace === 'view'
            ? `normalize( inverseTransformDirection( ${linkedNormal.code}, viewMatrix ) )`
            : `normalize( ${linkedNormal.code} )`)
        : 'normalize( inverseTransformDirection( normal, viewMatrix ) )';
    const code = `
        shaderGraphOpticsBaseColor_${sanitizeUniformToken(node.id)}(
            ${baseColor.code},
            ${reflectionTint.code},
            ${refractionTint.code},
            ${reflection.code},
            ${refraction.code},
            ${roughness.code},
            ${ior.code},
            ${fresnelHardness.code},
            ${worldNormalCode},
            ${environmentMap.code},
            ${environmentAvailable.code},
            ${environmentFallback.code},
            ${sceneCaptureMap.code},
            ${sceneCaptureAvailable.code},
            ${planarReflectionMap.code},
            ${planarReflectionAvailable.code},
            ${planarReflectionMatrix.code},
            ${sceneColor.code},
            ${sceneColorAvailable.code},
            ${sceneColorSize.code},
            ${captureResolutionCode}
        )
    `.replace(/\s+/g, ' ').trim();
    const helperDeclaration = `
vec3 shaderGraphOpticsBaseColor_${sanitizeUniformToken(node.id)}(
    vec3 baseColor,
    vec3 reflectionTint,
    vec3 refractionTint,
    float reflectionStrengthInput,
    float refractionStrengthInput,
    float roughness,
    float ior,
    float fresnelHardness,
    vec3 worldNormalInput,
    sampler2D environmentMap,
    float environmentAvailable,
    vec3 environmentFallback,
    samplerCube sceneCaptureMap,
    float sceneCaptureAvailable,
    sampler2D planarReflectionMap,
    float planarReflectionAvailable,
    mat4 planarReflectionMatrix,
    sampler2D sceneColorMap,
    float sceneColorAvailable,
    vec2 sceneColorSize,
    float captureResolution
) {
    vec3 layerResult = baseColor;
    float reflectionStrengthInputClamped = clamp( reflectionStrengthInput, 0.0, 1.0 );
    float refractionStrengthInputClamped = clamp( refractionStrengthInput, 0.0, 1.0 );
    vec3 opticsWorldNormal = normalize( length( worldNormalInput ) > 0.000001 ? worldNormalInput : vShaderGraphWorldNormal );
    vec3 opticsViewDir = normalize( cameraPosition - vShaderGraphWorldPosition );
    float opticsFresnel = shaderGraphOpticsFresnel( ior, fresnelHardness, opticsWorldNormal, opticsViewDir );

    if ( reflectionStrengthInputClamped > 0.0001 ) {
        if ( ${source === 'Scene Capture' && reflectionMode === 'Planar' ? 'true' : 'false'} ) {
            float planarMask = 0.0;
            float planarDistortion = mix( 0.0, 0.08, reflectionStrengthInputClamped );
            vec2 planarOffset = opticsWorldNormal.xy * planarDistortion;
            vec3 planarColor = shaderGraphOpticsPlanarColor( planarReflectionMap, planarReflectionAvailable, planarReflectionMatrix, vShaderGraphWorldPosition, planarOffset, planarMask );
            if ( planarMask > 0.0 ) {
                float reflectionCenterBias = mix( 0.45, 0.85, reflectionStrengthInputClamped );
                float reflectionStrength = clamp( reflectionStrengthInputClamped * mix( reflectionCenterBias, 1.0, opticsFresnel ) * planarMask, 0.0, 1.0 );
                layerResult = mix( layerResult, planarColor * reflectionTint, reflectionStrength );
            }
        } else {
            vec3 reflectionDir = reflect( -opticsViewDir, opticsWorldNormal );
            vec3 reflectionColor = ${source === 'Scene Capture'
                ? 'shaderGraphOpticsSceneCaptureColor( environmentMap, environmentAvailable, environmentFallback, sceneCaptureMap, sceneCaptureAvailable, reflectionDir )'
                : 'shaderGraphOpticsEnvironmentColor( environmentMap, environmentAvailable, environmentFallback, reflectionDir )'} * reflectionTint;
            float reflectionCenterBias = mix( 0.28, 0.58, reflectionStrengthInputClamped );
            float reflectionStrength = clamp( reflectionStrengthInputClamped * mix( reflectionCenterBias, 1.0, opticsFresnel ), 0.0, 1.0 );
            layerResult = mix( layerResult, reflectionColor, reflectionStrength );
        }
    }

    if ( refractionStrengthInputClamped > 0.0001 ) {
        float safeIor = max( ior, 1.0001 );
        vec3 refractionDir = refract( -opticsViewDir, opticsWorldNormal, 1.0 / safeIor );
        if ( length( refractionDir ) < 0.0001 ) refractionDir = -opticsViewDir;
        float sceneMask = 0.0;
        float refractionOffsetAmount = mix( 0.01, 0.08, clamp( ( safeIor - 1.0 ) / 3.0, 0.0, 1.0 ) ) * refractionStrengthInputClamped;
        float captureScale = min( 1.0, captureResolution / max( max( sceneColorSize.x, sceneColorSize.y ), 1.0 ) );
        vec2 refractionSampleSize = max( floor( sceneColorSize * captureScale + 0.5 ), vec2( 1.0 ) );
        vec2 sceneUv = gl_FragCoord.xy / max( sceneColorSize, vec2( 1.0 ) );
        sceneUv = ( floor( ( sceneUv + opticsWorldNormal.xy * refractionOffsetAmount ) * refractionSampleSize ) + 0.5 ) / refractionSampleSize;
        vec3 sceneColor = shaderGraphOpticsSceneColor( sceneColorMap, sceneColorAvailable, sceneColorSize, sceneUv, sceneMask );
        vec3 refractionColor = mix(
            ${source === 'Scene Capture'
                ? 'shaderGraphOpticsSceneCaptureColor( environmentMap, environmentAvailable, environmentFallback, sceneCaptureMap, sceneCaptureAvailable, refractionDir )'
                : 'shaderGraphOpticsEnvironmentColor( environmentMap, environmentAvailable, environmentFallback, refractionDir )'},
            sceneColor,
            sceneMask
        ) * refractionTint;
        layerResult = mix( layerResult, refractionColor, refractionStrengthInputClamped );
    }

    return layerResult;
}`.trim();

    return {
        glslType: 'vec3',
        code,
        uniforms: mergeShaderGraphGpuUniforms(
            baseColor,
            reflectionTint,
            refractionTint,
            reflection,
            refraction,
            roughness,
            linkedNormal,
            ior,
            fresnelHardness,
            environmentMap,
            environmentAvailable,
            environmentFallback,
            sceneCaptureMap,
            sceneCaptureAvailable,
            planarReflectionMap,
            planarReflectionAvailable,
            planarReflectionMatrix,
            sceneColor,
            sceneColorAvailable,
            sceneColorSize
        ),
        helpers: mergeShaderGraphGpuHelpers(
            baseColor,
            reflectionTint,
            refractionTint,
            reflection,
            refraction,
            roughness,
            linkedNormal,
            ior,
            fresnelHardness,
            { helpers: ['geometryData'] }
        ),
        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
            baseColor,
            reflectionTint,
            refractionTint,
            reflection,
            refraction,
            roughness,
            linkedNormal,
            ior,
            fresnelHardness,
            { helperDeclarations: [createShaderGraphOpticsHelperDeclaration(), helperDeclaration] }
        ),
        usesUv: mergeShaderGraphGpuUsesUv(baseColor, reflectionTint, refractionTint, reflection, refraction, roughness, linkedNormal, sceneColor, sceneColorSize)
    };
}

function createShaderGraphOpticsLightingBlendExpression(context, node) {
    const reflection = getShaderGraphGpuMaskedScalarInputExpression(context, node, 'Reflection', 'reflection', 0.5);
    const refraction = getShaderGraphGpuMaskedScalarInputExpression(context, node, 'Refraction', 'refraction', 0);
    if (!reflection && !refraction) return null;
    const reflectionCode = reflection ? reflection.code : '0.0';
    const refractionCode = refraction ? refraction.code : '0.0';
    return {
        glslType: 'float',
        code: `clamp( max( ${reflectionCode}, ${refractionCode} ), 0.0, 1.0 )`,
        uniforms: mergeShaderGraphGpuUniforms(reflection, refraction),
        helpers: mergeShaderGraphGpuHelpers(reflection, refraction),
        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(reflection, refraction),
        usesUv: mergeShaderGraphGpuUsesUv(reflection, refraction)
    };
}

function formatGlslFloat(value, fallback = 0) {
    const numberValue = Number(value);
    const safeValue = Number.isFinite(numberValue) ? numberValue : fallback;
    if (Object.is(safeValue, -0)) return '0.0';
    const text = Number(safeValue.toFixed(6)).toString();
    return text.includes('.') ? text : `${text}.0`;
}

function formatGlslVec3(color) {
    const parsed = parseColorValue(color, '#ffffff') || parseColorValue('#ffffff');
    return `vec3( ${formatGlslFloat(parsed.r, 1)}, ${formatGlslFloat(parsed.g, 1)}, ${formatGlslFloat(parsed.b, 1)} )`;
}

function createColorRampGpuInterpolationCode(tCode, interpolation) {
    if (interpolation === 'Constant') return '0.0';
    if (interpolation === 'Ease') return `( ${tCode} * ${tCode} * ( 3.0 - 2.0 * ${tCode} ) )`;
    if (interpolation === 'B-Spline') return `( ${tCode} * ${tCode} * ${tCode} * ( ${tCode} * ( ${tCode} * 6.0 - 15.0 ) + 10.0 ) )`;
    if (interpolation === 'Cardinal') return `( ${tCode} < 0.5 ? 2.0 * ${tCode} * ${tCode} : 1.0 - pow( -2.0 * ${tCode} + 2.0, 2.0 ) * 0.5 )`;
    return tCode;
}

function createColorRampGpuValueCode(rampValue, factorCode, outputSocket = 'Color') {
    const ramp = normalizeColorRampData(rampValue);
    if (ramp.colorMode !== 'RGB') return null;
    const min = Number(ramp.min);
    const max = Number(ramp.max);
    const range = Math.abs(max - min) < 0.000001 ? 1 : max - min;
    const positionCode = `clamp( ( ${factorCode} - ${formatGlslFloat(min)} ) / ${formatGlslFloat(range, 1)}, 0.0, 1.0 )`;
    const stops = ramp.stops;
    const valueForStop = (stop) => outputSocket === 'Alpha'
        ? formatGlslFloat(stop.alpha, 1)
        : formatGlslVec3(stop.color);
    const mixValue = (left, right, tCode) => {
        if (ramp.interpolation === 'Constant') return valueForStop(left);
        const interpolated = createColorRampGpuInterpolationCode(tCode, ramp.interpolation);
        return `mix( ${valueForStop(left)}, ${valueForStop(right)}, ${interpolated} )`;
    };

    let code = valueForStop(stops[stops.length - 1]);
    for (let index = stops.length - 2; index >= 0; index -= 1) {
        const left = stops[index];
        const right = stops[index + 1];
        const segmentRange = Math.max(0.000001, right.position - left.position);
        const tCode = `clamp( ( ${positionCode} - ${formatGlslFloat(left.position)} ) / ${formatGlslFloat(segmentRange, 1)}, 0.0, 1.0 )`;
        const segmentCode = mixValue(left, right, tCode);
        code = `( ${positionCode} <= ${formatGlslFloat(right.position)} ? ${segmentCode} : ${code} )`;
    }
    return `( ${positionCode} <= ${formatGlslFloat(stops[0].position)} ? ${valueForStop(stops[0])} : ${code} )`;
}

function createColorRampGpuStopColorExpressions(context, node) {
    const { stops, activeStopCount } = getGpuColorRampStops(node && node.colorRamp);
    const activeExpressions = stops.slice(0, activeStopCount).map((stop, index) => {
        const link = getShaderGraphInputLink(context, node, getMaterialShaderColorRampStopSocket(stop));
        if (link) {
            const linkedExpression = createShaderGraphGpuLinkedExpression(context, link, 'vec3');
            if (linkedExpression) return linkedExpression;
        }
        return createShaderGraphUniformExpression(context, node, `stop${index}Color`, 'vec3');
    });
    const lastActiveExpression = activeExpressions[activeExpressions.length - 1] || null;
    return stops.map((_stop, index) => (
        index < activeStopCount
            ? activeExpressions[index]
            : lastActiveExpression
    ));
}

function createColorRampGpuUniformValueCode(context, node, factorCode, outputSocket = 'Color', stopColorExpressions = []) {
    const functionName = createColorRampGpuUniformFunctionName(node, outputSocket);
    if (!functionName) return null;
    const colorArguments = outputSocket === 'Color'
        ? stopColorExpressions.map((expression) => expression && expression.code).filter(Boolean)
        : [];
    return `${functionName}( ${[factorCode, ...colorArguments].join(', ')} )`;
}

function createColorRampGpuUniformFunctionName(node, outputSocket = 'Color') {
    const socketToken = outputSocket === 'Alpha' ? 'alpha' : 'color';
    return `shaderGraphRamp_${sanitizeUniformToken(node && node.id || 'color_ramp')}_${socketToken}`;
}

function createColorRampGpuUniformFunctionDeclaration(context, node, outputSocket = 'Color') {
    const ramp = normalizeColorRampData(node && node.colorRamp);
    if (ramp.colorMode !== 'RGB') return null;
    const minCode = getShaderGraphUniformCodeByNodeKey(context, node, 'rampMin');
    const rangeCode = getShaderGraphUniformCodeByNodeKey(context, node, 'rampRange');
    if (!minCode || !rangeCode) return null;
    const functionName = createColorRampGpuUniformFunctionName(node, outputSocket);
    const returnType = outputSocket === 'Alpha' ? 'float' : 'vec3';
    const colorParameters = outputSocket === 'Color'
        ? Array.from({ length: MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS }, (_entry, index) => `vec3 stopColor${index}`)
        : [];
    const positionCode = 'position';
    const stopCode = (index, field) => getShaderGraphUniformCodeByNodeKey(context, node, `stop${index}${field}`);
    const valueForStop = (index) => outputSocket === 'Alpha'
        ? stopCode(index, 'Alpha')
        : `stopColor${index}`;
    const mixValue = (leftIndex, rightIndex, tCode) => {
        const leftValue = valueForStop(leftIndex);
        if (ramp.interpolation === 'Constant') return leftValue;
        const rightValue = valueForStop(rightIndex);
        const interpolated = createColorRampGpuInterpolationCode(tCode, ramp.interpolation);
        return `mix( ${leftValue}, ${rightValue}, ${interpolated} )`;
    };

    for (let index = 0; index < MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS; index += 1) {
        if (!stopCode(index, 'Position') || !stopCode(index, 'Color') || !stopCode(index, 'Alpha')) return null;
    }

    let code = valueForStop(MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS - 1);
    for (let index = MAX_SHADER_GRAPH_GPU_COLOR_RAMP_STOPS - 2; index >= 0; index -= 1) {
        const leftPosition = stopCode(index, 'Position');
        const rightPosition = stopCode(index + 1, 'Position');
        const segmentRange = `max( 0.000001, ${rightPosition} - ${leftPosition} )`;
        const tCode = `clamp( ( ${positionCode} - ${leftPosition} ) / ${segmentRange}, 0.0, 1.0 )`;
        const segmentCode = mixValue(index, index + 1, tCode);
        code = `( ${positionCode} <= ${rightPosition} ? ${segmentCode} : ${code} )`;
    }
    const returnCode = `( ${positionCode} <= ${stopCode(0, 'Position')} ? ${valueForStop(0)} : ${code} )`;
    return `
${returnType} ${functionName}( ${['float factor', ...colorParameters].join(', ')} ) {
    float position = clamp( ( factor - ${minCode} ) / ${rangeCode}, 0.0, 1.0 );
    return ${returnCode};
}`;
}

function createShaderGraphMixColorExpressionCode(mode, colorA, colorB, factor) {
    return createShaderGraphBlendExpressionCode(mode, colorA.code, colorB.code, factor.code, 'vec3');
}

function createShaderGraphMixShaderBlendExpressionCode(mode, valueA, valueB, factorCode, glslType = 'vec3') {
    if (normalizeShaderBlendMode(mode) !== 'Add') {
        return createShaderGraphBlendExpressionCode(mode, valueA, valueB, factorCode, glslType);
    }
    const maskedFactor = `clamp( ${factorCode}, 0.0, 1.0 )`;
    return `( ${valueA} * ( 1.0 - ${maskedFactor} ) + ${valueB} * ${maskedFactor} )`;
}

function createShaderGraphBlendExpressionCode(mode, valueA, valueB, factorCode, glslType = 'vec3') {
    const blendMode = normalizeShaderBlendMode(mode);
    const one = glslType === 'float' ? '1.0' : `${glslType}( 1.0 )`;
    const two = glslType === 'float' ? '2.0' : `${glslType}( 2.0 )`;
    const epsilon = glslType === 'float' ? '0.000001' : `${glslType}( 0.000001 )`;
    const half = glslType === 'float' ? '0.5' : `${glslType}( 0.5 )`;
    const minValue = glslType === 'float' ? `min( ${valueA}, ${valueB} )` : `min( ${valueA}, ${valueB} )`;
    const maxValue = glslType === 'float' ? `max( ${valueA}, ${valueB} )` : `max( ${valueA}, ${valueB} )`;
    const overlay = glslType === 'float'
        ? `mix( ${two} * ${valueA} * ${valueB}, ${one} - ${two} * ( ${one} - ${valueA} ) * ( ${one} - ${valueB} ), step( 0.5, ${valueA} ) )`
        : `mix( ${two} * ${valueA} * ${valueB}, ${one} - ${two} * ( ${one} - ${valueA} ) * ( ${one} - ${valueB} ), step( ${half}, ${valueA} ) )`;

    let blended = valueB;
    if (blendMode === 'Add') blended = `( ${valueA} + ${valueB} )`;
    else if (blendMode === 'Multiply') blended = `( ${valueA} * ${valueB} )`;
    else if (blendMode === 'Screen') blended = `( ${one} - ( ${one} - ${valueA} ) * ( ${one} - ${valueB} ) )`;
    else if (blendMode === 'Overlay') blended = overlay;
    else if (blendMode === 'Subtract') blended = `( ${valueA} - ${valueB} )`;
    else if (blendMode === 'Divide') blended = `( ${valueA} / max( abs( ${valueB} ), ${epsilon} ) )`;
    else if (blendMode === 'Difference') blended = `abs( ${valueA} - ${valueB} )`;
    else if (blendMode === 'Darken') blended = minValue;
    else if (blendMode === 'Lighten') blended = maxValue;
    return `( ${valueA} + ( ${blended} - ${valueA} ) * ${factorCode} )`;
}

function createShaderGraphFlipbookHelperDeclaration() {
    return `
vec2 shaderGraphFlipbookUv( vec2 uv, vec2 spriteGrid, vec2 spriteFlip, float frame ) {
    vec2 safeGrid = max( spriteGrid, vec2( 1.0 ) );
    float columns = safeGrid.x;
    float rows = safeGrid.y;
    float safeFrame = floor( max( frame, 0.0 ) + 0.000001 );
    float column = mod( safeFrame, columns );
    float row = min( floor( safeFrame / columns ), rows - 1.0 );
    vec2 localUv = fract( uv );
    bool shouldFlipX = ( spriteFlip.x > 0.5 );
    if ( spriteFlip.y > 0.5 ) {
        localUv.y = fract( 1.0 - localUv.y );
    }
    if ( shouldFlipX ) {
        localUv.x = fract( 1.0 - localUv.x );
    }
    return ( localUv + vec2( column, row ) ) / safeGrid;
}`.trim();
}

function createShaderGraphFlipbookFrameCode(columnsCode, rowsCode, speedCode, frameCode, loopCode, timeCode, frameLinked = false) {
    const totalFrames = `max( floor( max( ${columnsCode}, 1.0 ) ) * floor( max( ${rowsCode}, 1.0 ) ), 1.0 )`;
    const manualFrame = `floor( ${frameCode} + 0.000001 )`;
    const animatedFrame = `floor( ( ${frameCode} + ${speedCode} * ${timeCode} ) + 0.000001 )`;
    const selectedFrame = frameLinked
        ? manualFrame
        : `( ${loopCode} >= 0.5 ? ${animatedFrame} : ${manualFrame} )`;
    const wrappedFrame = `mod( mod( ${selectedFrame}, ${totalFrames} ) + ${totalFrames}, ${totalFrames} )`;
    const clampedFrame = `clamp( ${selectedFrame}, 0.0, ${totalFrames} - 1.0 )`;
    return `( ${loopCode} >= 0.5 ? ${wrappedFrame} : ${clampedFrame} )`;
}

function createShaderGraphFlipbookFramePositionCode(columnsCode, rowsCode, speedCode, frameCode, loopCode, timeCode, frameLinked, angleCode = null) {
    const totalFrames = `max( floor( max( ${columnsCode}, 1.0 ) ) * floor( max( ${rowsCode}, 1.0 ) ), 1.0 )`;
    if (angleCode) {
        return {
            position: `( ${frameCode} + mod( mod( ${angleCode}, 6.28318530718 ) + 6.28318530718, 6.28318530718 ) * ${totalFrames} / 6.28318530718 )`,
            totalFrames
        };
    }
    return {
        position: frameLinked ? frameCode : `( ${loopCode} >= 0.5 ? ( ${frameCode} + ${speedCode} * ${timeCode} ) : ${frameCode} )`,
        totalFrames
    };
}

function getShaderGraphFlipbookRotationUniforms(expression) {
    return (expression?.uniforms || []).filter((uniform) => (
        uniform.shaderGraphSource === 'objectData' && uniform.shaderGraphSocket === 'Rotation'
    ));
}

function getShaderGraphFlipbookReferenceAxis(expression, uniform, fallbackAxis) {
    if (!expression || !uniform) return null;
    if (expression.glslType === 'vec3') return fallbackAxis;
    const match = expression.code.match(new RegExp(`\\b${uniform.name}\\b\\s*\\)\\s*\\.([xyz])`));
    return match ? match[1] : null;
}

function createShaderGraphFlipbookRelativeSourceExpression(node, linkedAngle, referenceNodeId = null) {
    if (!linkedAngle) return { expression: linkedAngle, hasObjectRotation: false };
    const rotationUniforms = getShaderGraphFlipbookRotationUniforms(linkedAngle);
    if (rotationUniforms.length === 0) return { expression: linkedAngle, hasObjectRotation: false };

    let code = linkedAngle.code;
    const relativeUniforms = rotationUniforms.map((uniform) => {
        const relative = createShaderGraphSyntheticUniform(
            node,
            `relativeRotation_${uniform.nodeId}`,
            'vec3',
            [0, 0, 0],
            {
                shaderGraphSource: 'flipbookRelativeRotation',
                shaderGraphTargetNodeId: uniform.nodeId,
                shaderGraphReferenceNodeId: referenceNodeId
            }
        );
        code = code.replace(new RegExp(`\\b${uniform.name}\\b`, 'g'), relative.name);
        return relative;
    });
    return {
        expression: {
            ...linkedAngle,
            code,
            uniforms: [
                ...(linkedAngle.uniforms || []).filter((uniform) => !rotationUniforms.includes(uniform)),
                ...relativeUniforms
            ]
        },
        hasObjectRotation: true
    };
}

function createShaderGraphFlipbookSampleHelperDeclaration() {
    return `
vec4 shaderGraphFlipbookSample( sampler2D atlas, vec2 uv, vec2 grid, float position, float totalFrames, float loop, float fadeThreshold ) {
    float first = floor( position + 0.000001 );
    float next = first + 1.0;
    if ( loop >= 0.5 ) {
        first = mod( mod( first, totalFrames ) + totalFrames, totalFrames );
        next = mod( mod( next, totalFrames ) + totalFrames, totalFrames );
    } else {
        first = clamp( first, 0.0, totalFrames - 1.0 );
        next = clamp( next, 0.0, totalFrames - 1.0 );
    }
    vec4 currentColor = texture2D( atlas, shaderGraphFlipbookUv( uv, grid, vec2( 0.0 ), first ) );
    if ( fadeThreshold <= 0.0 || first == next ) return currentColor;
    vec4 nextColor = texture2D( atlas, shaderGraphFlipbookUv( uv, grid, vec2( 0.0 ), next ) );
    float blend = smoothstep( 1.0 - fadeThreshold, 1.0, fract( position ) );
    return mix( currentColor, nextColor, blend );
}`.trim();
}

function createShaderGraphHueSaturationExpressionCode(color, hue, saturation, value, factor) {
    return `shaderGraphHueSaturation( ${color.code}, ${hue.code}, ${saturation.code}, ${value.code}, ${factor.code} )`;
}

function createShaderGraphBrightnessContrastExpressionCode(color, brightness, contrast) {
    return `shaderGraphBrightnessContrast( ${color.code}, ${brightness.code}, ${contrast.code} )`;
}

function createShaderGraphGammaExpressionCode(color, gamma) {
    return `pow( max( ${color.code}, vec3( 0.0 ) ), vec3( 1.0 / max( ${gamma.code}, 0.000001 ) ) )`;
}

function createShaderGraphInvertColorExpressionCode(color, factor) {
    return `mix( ${color.code}, vec3( 1.0 ) - ${color.code}, clamp( ${factor.code}, 0.0, 1.0 ) )`;
}

function createShaderGraphGpuNodeExpression(context, nodeId, socketName) {
    const key = `${nodeId}:${socketName}`;
    if (context.cache.has(key)) return context.cache.get(key);
    if (context.stack.includes(key)) return null;
    const node = context.nodesById.get(nodeId);
    if (!node) return null;
    context.stack.push(key);
    const type = normalizeShaderNodeType(node.type);
    const socket = String(socketName || '');
    let expression = null;

    try {
        if (type === 'rgb' && socket === 'Color') {
            expression = createShaderGraphUniformExpression(context, node, 'color', 'vec3');
        } else if (type === 'outline' && socket === 'Color') {
            expression = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
        } else if (type === 'outline' && socket === 'Offset') {
            const thickness = getShaderGraphGpuInputExpression(context, node, 'Thickness', 'thickness', 'float');
            const mask = getShaderGraphGpuInputExpression(context, node, 'Mask', 'mask', 'float');
            const baseOffsetLink = getShaderGraphInputLink(context, node, 'Base Offset');
            const baseOffset = baseOffsetLink ? createShaderGraphGpuLinkedExpression(context, baseOffsetLink, 'vec3') : null;
            if (thickness && mask) {
                expression = {
                    glslType: 'vec3',
                    code: `( ${baseOffset ? `${baseOffset.code} + ` : ''}normalize( normal ) * max( 0.0, ${thickness.code} ) * clamp( ${mask.code}, 0.0, 1.0 ) )`,
                    uniforms: mergeShaderGraphGpuUniforms(thickness, mask, baseOffset),
                    attributes: mergeShaderGraphGpuAttributes(thickness, mask, baseOffset),
                    helpers: mergeShaderGraphGpuHelpers(thickness, mask, baseOffset),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(thickness, mask, baseOffset),
                    usesUv: mergeShaderGraphGpuUsesUv(thickness, mask, baseOffset)
                };
            }
        } else if (type === 'value' && socket === 'Value') {
            expression = createShaderGraphUniformExpression(context, node, 'value', 'float');
        } else if (type === 'getVar') {
            const scope = normalizeShaderGraphVariableScope(node.scope);
            const varName = String(node.varName || '').trim();
            if (socket === 'Value') {
                expression = createShaderGraphVariableExpression(
                    node,
                    'defaultValue',
                    'float',
                    'float',
                    Number.isFinite(Number(node.defaultValue)) ? Number(node.defaultValue) : 0,
                    { shaderGraphScope: scope, shaderGraphVarName: varName, shaderGraphSocket: 'Value' }
                );
            } else if (socket === 'Color') {
                expression = createShaderGraphVariableExpression(
                    node,
                    'defaultColor',
                    'color3',
                    'vec3',
                    parseColorValue(node.defaultColor, '#ffffff') || parseColorValue('#ffffff'),
                    { shaderGraphScope: scope, shaderGraphVarName: varName, shaderGraphSocket: 'Color' }
                );
            } else if (socket === 'Vector') {
                expression = createShaderGraphVariableExpression(
                    node,
                    'defaultVector',
                    'vec3',
                    'vec3',
                    normalizeShaderGraphVectorUniformValue(node.defaultVector, 3, [0, 0, 0]),
                    { shaderGraphScope: scope, shaderGraphVarName: varName, shaderGraphSocket: 'Vector' }
                );
            } else if (socket === 'Alpha') {
                expression = createShaderGraphVariableExpression(
                    node,
                    'defaultAlpha',
                    'float',
                    'float',
                    Number.isFinite(Number(node.defaultAlpha)) ? Number(node.defaultAlpha) : 1,
                    { shaderGraphScope: scope, shaderGraphVarName: varName, shaderGraphSocket: 'Alpha' }
                );
            }
        } else if (type === 'attribute' || type === 'vertexColor') {
            const binding = createShaderGraphAttributeBinding(
                node,
                node.attributeName,
                { isVertexColor: type === 'vertexColor' }
            );
            const sourceCode = context.stage === 'vertex' ? binding.attributeName : binding.varyingName;
            if (socket === 'Color') {
                expression = {
                    glslType: 'vec3',
                    code: `${sourceCode}.rgb`,
                    uniforms: [],
                    attributes: [binding]
                };
            } else if (socket === 'Vector') {
                expression = {
                    glslType: 'vec3',
                    code: `${sourceCode}.xyz`,
                    uniforms: [],
                    attributes: [binding]
                };
            } else if (socket === 'Factor' || socket === 'R') {
                expression = {
                    glslType: 'float',
                    code: `${sourceCode}.x`,
                    uniforms: [],
                    attributes: [binding]
                };
            } else if (socket === 'Alpha') {
                expression = {
                    glslType: 'float',
                    code: `${sourceCode}.w`,
                    uniforms: [],
                    attributes: [binding]
                };
            } else if (socket === 'G') {
                expression = {
                    glslType: 'float',
                    code: `${sourceCode}.y`,
                    uniforms: [],
                    attributes: [binding]
                };
            } else if (socket === 'B') {
                expression = {
                    glslType: 'float',
                    code: `${sourceCode}.z`,
                    uniforms: [],
                    attributes: [binding]
                };
            }
        } else if (type === 'wind' && socket === 'Offset') {
            const mask = getShaderGraphGpuInputExpression(context, node, 'Mask', 'mask', 'float');
            const direction = getShaderGraphGpuInputExpression(context, node, 'Direction', 'direction', 'vec3');
            const strength = getShaderGraphGpuInputExpression(context, node, 'Strength', 'strength', 'float');
            const speed = getShaderGraphGpuInputExpression(context, node, 'Speed', 'speed', 'float');
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'float');
            const gust = getShaderGraphGpuInputExpression(context, node, 'Gust', 'gust', 'float');
            const flutter = getShaderGraphGpuInputExpression(context, node, 'Flutter', 'flutter', 'float');
            const time = getShaderGraphGpuInputExpression(context, node, 'Time', null, 'float')
                || createShaderGraphTimeExpression(node, 'time', 0);
            if (mask && direction && strength && speed && scale && gust && flutter && time) {
                expression = {
                    glslType: 'vec3',
                    code: `shaderGraphWindOffset( position, normal, ${direction.code}, ${strength.code}, ${speed.code}, ${scale.code}, ${gust.code}, ${flutter.code}, ${mask.code}, ${time.code}, shaderGraphWindObjectPhase )`,
                    uniforms: mergeShaderGraphGpuUniforms(mask, direction, strength, speed, scale, gust, flutter, time),
                    attributes: mergeShaderGraphGpuAttributes(mask, direction, strength, speed, scale, gust, flutter, time),
                    helpers: mergeShaderGraphGpuHelpers(mask, direction, strength, speed, scale, gust, flutter, time, { helpers: ['wind'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        mask,
                        direction,
                        strength,
                        speed,
                        scale,
                        gust,
                        flutter,
                        time,
                        { helperDeclarations: [createShaderGraphWindHelperDeclaration()] }
                    ),
                    usesUv: mergeShaderGraphGpuUsesUv(mask, direction, strength, speed, scale, gust, flutter, time)
                };
            }
        } else if (type === 'getObjectData') {
            if (socket === 'Position' || socket === 'Rotation' || socket === 'Velocity' || socket === 'Scale') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    socket.toLowerCase(),
                    'vec3',
                    'vec3',
                    socket === 'Scale' ? [1, 1, 1] : [0, 0, 0],
                    { shaderGraphSource: 'objectData', shaderGraphSocket: socket }
                );
            } else if (socket === 'Speed' || socket === 'Radius' || socket === 'Count' || socket === 'Objects') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    socket === 'Radius' ? 'radius' : (socket === 'Speed' ? 'speed' : 'count'),
                    'float',
                    'float',
                    0,
                    { shaderGraphSource: 'objectData', shaderGraphSocket: socket }
                );
            }
        } else if (type === 'waterRipple' && (socket === 'Normal' || socket === 'Color')) {
            const rippleData = createShaderGraphWaterRippleDataExpression(node);
            const rippleCount = createShaderGraphWaterRippleCountExpression(node);
            const time = createShaderGraphTimeExpression(node, 'time', 0);
            const linearVelocity = getShaderGraphGpuInputExpression(
                context,
                node,
                'Linear Velocity',
                'linearVelocity',
                'vec2'
            );
            const flowSetup = createShaderGraphWaterRippleFlowSetup(node);
            const rippleTextureLink = getShaderGraphInputLink(context, node, 'Ripple Texture');
            const rippleTextureNode = rippleTextureLink ? context.nodesById.get(rippleTextureLink.from) : null;
            const rippleTextureSampler = rippleTextureNode && isShaderGraphTextureSampleNodeType(rippleTextureNode.type)
                ? createShaderGraphWaterRippleTextureSamplerExpression(context, rippleTextureNode)
                : null;
            const rippleLoopLimit = getShaderGraphInputLink(context, node, 'Total Limit')
                ? MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES
                : getMaterialShaderGraphWaterRippleTotalLimit(node);
            if (socket === 'Color' && !rippleTextureSampler) {
                expression = { glslType: 'vec3', code: 'vec3( 1.0 )', uniforms: [] };
            } else if (socket === 'Color' && rippleData && rippleCount && linearVelocity && time) {
                const helper = createShaderGraphWaterRippleColorHelperDeclaration(
                    node,
                    rippleData,
                    rippleCount,
                    rippleTextureSampler,
                    rippleLoopLimit
                );
                expression = {
                    glslType: 'vec3',
                    code: `${helper.functionName}( vShaderGraphWorldNormal, vShaderGraphWorldPosition, vShaderGraphWorldTangent${flowSetup.argumentCode}, ${linearVelocity.code}, ${time.code} )`,
                    uniforms: mergeShaderGraphGpuUniforms(rippleData, rippleCount, linearVelocity, time, rippleTextureSampler),
                    helpers: ['geometryData', 'waterRipple'],
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        linearVelocity,
                        { helperDeclarations: [helper.declaration] }
                    ),
                    usesUv: flowSetup.followsUv || mergeShaderGraphGpuUsesUv(linearVelocity)
                };
            } else {
                const baseNormal = getShaderGraphGpuVector3InputExpression(
                    context,
                    node,
                    'Normal',
                    { glslType: 'vec3', code: 'normal', uniforms: [] }
                );
                if (baseNormal && rippleData && rippleCount && linearVelocity && time) {
                    const helper = createShaderGraphWaterRippleHelperDeclaration(
                        node,
                        rippleData,
                        rippleCount,
                        rippleTextureSampler,
                        rippleLoopLimit
                    );
                    expression = {
                        glslType: 'vec3',
                        code: `${helper.functionName}( ${baseNormal.code}, vShaderGraphWorldNormal, vShaderGraphWorldPosition, vShaderGraphWorldTangent${flowSetup.argumentCode}, ${linearVelocity.code}, ${time.code} )`,
                        uniforms: mergeShaderGraphGpuUniforms(baseNormal, rippleData, rippleCount, linearVelocity, time, rippleTextureSampler),
                        attributes: mergeShaderGraphGpuAttributes(baseNormal),
                        helpers: mergeShaderGraphGpuHelpers(baseNormal, { helpers: ['geometryData', 'waterRipple'] }),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                            baseNormal,
                            linearVelocity,
                            { helperDeclarations: [helper.declaration] }
                        ),
                        usesUv: flowSetup.followsUv || mergeShaderGraphGpuUsesUv(baseNormal, linearVelocity)
                    };
                }
            }
        } else if (type === 'meshDepth' && (socket === 'Depth' || socket === 'Distance')) {
            const distanceCode = 'max( 0.0, -vShaderGraphViewPosition.z )';
            if (socket === 'Distance') {
                expression = createShaderGraphGeometryDataExpression('float', distanceCode);
            } else if (node.normalizeByObject === true) {
                const near = createShaderGraphSyntheticUniformExpression(node, 'objectNear', 'float', 'float', 0, { shaderGraphSource: 'meshDepth' });
                const far = createShaderGraphSyntheticUniformExpression(node, 'objectFar', 'float', 'float', 1, { shaderGraphSource: 'meshDepth' });
                expression = {
                    glslType: 'float',
                    code: `1.0 - clamp( ( -vShaderGraphViewPosition.z - ${near.code} ) / max( ${far.code} - ${near.code}, 0.0001 ), 0.0, 1.0 )`,
                    uniforms: mergeShaderGraphGpuUniforms(near, far),
                    helpers: ['geometryData']
                };
            } else {
                const start = getShaderGraphGpuInputExpression(context, node, 'Start', 'start', 'float');
                const end = getShaderGraphGpuInputExpression(context, node, 'End', 'end', 'float');
                if (start && end) {
                    expression = {
                        glslType: 'float',
                        code: `clamp( ( ${distanceCode} - ${start.code} ) / max( ${end.code} - ${start.code}, 0.0001 ), 0.0, 1.0 )`,
                        uniforms: mergeShaderGraphGpuUniforms(start, end),
                        helpers: mergeShaderGraphGpuHelpers(start, end, { helpers: ['geometryData'] }),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(start, end),
                        usesUv: mergeShaderGraphGpuUsesUv(start, end)
                    };
                }
            }
        } else if (type === 'cameraData') {
            if (socket === 'View Vector') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'normalize( -vShaderGraphViewPosition )'
                );
            } else if (socket === 'View Z Depth') {
                const near = createShaderGraphSyntheticUniformExpression(
                    node,
                    'near',
                    'float',
                    'float',
                    0.1,
                    { shaderGraphSource: 'cameraData' }
                );
                const far = createShaderGraphSyntheticUniformExpression(
                    node,
                    'far',
                    'float',
                    'float',
                    1000,
                    { shaderGraphSource: 'cameraData' }
                );
                expression = {
                    glslType: 'float',
                    code: `clamp( ( max( 0.0, -vShaderGraphViewPosition.z ) - ${near.code} ) / max( ${far.code} - ${near.code}, 0.0001 ), 0.0, 1.0 )`,
                    uniforms: mergeShaderGraphGpuUniforms(near, far),
                    helpers: ['geometryData']
                };
            } else if (socket === 'View Distance') {
                const near = createShaderGraphSyntheticUniformExpression(
                    node,
                    'near',
                    'float',
                    'float',
                    0.1,
                    { shaderGraphSource: 'cameraData' }
                );
                const far = createShaderGraphSyntheticUniformExpression(
                    node,
                    'far',
                    'float',
                    'float',
                    1000,
                    { shaderGraphSource: 'cameraData' }
                );
                expression = {
                    glslType: 'float',
                    code: `clamp( ( length( vShaderGraphViewPosition ) - ${near.code} ) / max( ${far.code} - ${near.code}, 0.0001 ), 0.0, 1.0 )`,
                    uniforms: mergeShaderGraphGpuUniforms(near, far),
                    helpers: ['geometryData']
                };
            }
        } else if (type === 'textureCoordinate') {
            if (socket === 'UV') {
                expression = createShaderGraphUvExpression();
            } else if (socket === 'Generated') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'fract( abs( vShaderGraphLocalPosition ) )'
                );
            } else if (socket === 'Normal') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'normalize( vShaderGraphWorldNormal )'
                );
            } else if (socket === 'Object') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'vShaderGraphLocalPosition'
                );
            } else if (socket === 'World') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'vShaderGraphWorldPosition'
                );
            } else if (socket === 'Camera') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'vShaderGraphViewPosition'
                );
            } else if (socket === 'Window') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'vec3( ( vShaderGraphClipPosition.xy / max( abs( vShaderGraphClipPosition.w ), 0.0001 ) ) * 0.5 + 0.5, 0.0 )'
                );
            } else if (socket === 'Reflection') {
                expression = createShaderGraphGeometryDataExpression(
                    'vec3',
                    'reflect( normalize( vShaderGraphWorldPosition - cameraPosition ), normalize( vShaderGraphWorldNormal ) )'
                );
            }
        } else if (type === 'uvMap' && socket === 'UV') {
            expression = createShaderGraphUvChannelExpression(node, node.uvChannel, context);
        } else if (type === 'time') {
            const time = createShaderGraphTimeExpression(node, 'time', 0);
            const deltaTime = createShaderGraphTimeExpression(node, 'deltaTime', 1 / 60);
            if (socket === 'Time') {
                expression = time;
            } else if (socket === 'Sine Time') {
                expression = {
                    glslType: 'float',
                    code: `sin( ${time.code} )`,
                    uniforms: mergeShaderGraphGpuUniforms(time)
                };
            } else if (socket === 'Cos Time') {
                expression = {
                    glslType: 'float',
                    code: `cos( ${time.code} )`,
                    uniforms: mergeShaderGraphGpuUniforms(time)
                };
            } else if (socket === 'Delta Time') {
                expression = deltaTime;
            }
        } else if (type === 'zDepth') {
            const sceneDepth = createShaderGraphZDepthUniformExpression(node, 'sceneDepth', 'sampler2D', 'sampler2D', null);
            const sceneDepthAvailable = createShaderGraphZDepthUniformExpression(node, 'sceneDepthAvailable', 'float', 'float', 0);
            const sceneDepthSize = createShaderGraphZDepthUniformExpression(node, 'sceneDepthSize', 'vec2', 'vec2', [1, 1]);
            const cameraNear = createShaderGraphZDepthUniformExpression(node, 'cameraNear', 'float', 'float', 0.1);
            const cameraFar = createShaderGraphZDepthUniformExpression(node, 'cameraFar', 'float', 'float', 1000);
            const perspective = createShaderGraphZDepthUniformExpression(node, 'perspective', 'float', 'float', 1);
            const transition = getShaderGraphGpuInputExpression(context, node, 'Transition', 'transition', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.transition, 0.25), uniforms: [] };
            const hardness = getShaderGraphGpuInputExpression(context, node, 'Hardness', 'hardness', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.hardness, 0.5), uniforms: [] };
            const radius = getShaderGraphGpuInputExpression(context, node, 'Radius', 'radius', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.radius, 1), uniforms: [] };
            const sampleCode = `shaderGraphZDepthSample( ${sceneDepth.code}, ${sceneDepthAvailable.code}, ${sceneDepthSize.code}, ${cameraNear.code}, ${cameraFar.code}, ${perspective.code}, ${transition.code}, ${hardness.code}, ${radius.code} )`;
            if (socket === 'Factor') {
                expression = {
                    glslType: 'float',
                    code: `${sampleCode}.x`,
                    uniforms: mergeShaderGraphGpuUniforms(sceneDepth, sceneDepthAvailable, sceneDepthSize, cameraNear, cameraFar, perspective, transition, hardness, radius),
                    helpers: mergeShaderGraphGpuHelpers(transition, hardness, radius),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        transition,
                        hardness,
                        radius,
                        { helperDeclarations: [createShaderGraphZDepthHelperDeclaration()] }
                    )
                };
            } else if (socket === 'Distance') {
                expression = {
                    glslType: 'float',
                    code: `${sampleCode}.y`,
                    uniforms: mergeShaderGraphGpuUniforms(sceneDepth, sceneDepthAvailable, sceneDepthSize, cameraNear, cameraFar, perspective, transition, hardness, radius),
                    helpers: mergeShaderGraphGpuHelpers(transition, hardness, radius),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        transition,
                        hardness,
                        radius,
                        { helperDeclarations: [createShaderGraphZDepthHelperDeclaration()] }
                    )
                };
            } else if (socket === 'Color') {
                expression = {
                    glslType: 'vec3',
                    code: `vec3( ${sampleCode}.x )`,
                    uniforms: mergeShaderGraphGpuUniforms(sceneDepth, sceneDepthAvailable, sceneDepthSize, cameraNear, cameraFar, perspective, transition, hardness, radius),
                    helpers: mergeShaderGraphGpuHelpers(transition, hardness, radius),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        transition,
                        hardness,
                        radius,
                        { helperDeclarations: [createShaderGraphZDepthHelperDeclaration()] }
                    )
                };
            }
        } else if (type === 'fresnel') {
            const power = getShaderGraphGpuInputExpression(context, node, 'Power', 'power', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.power, 5), uniforms: [] };
            const bias = getShaderGraphGpuInputExpression(context, node, 'Bias', 'bias', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.bias, 0), uniforms: [] };
            const strength = getShaderGraphGpuInputExpression(context, node, 'Strength', 'strength', 'float')
                || { glslType: 'float', code: formatGlslFloat(node.strength, 1), uniforms: [] };
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3')
                || { glslType: 'vec3', code: formatGlslVec3(parseColorValue(node.color, '#ffffff')), uniforms: [] };
            const factorCode = `clamp( ${bias.code} + ${strength.code} * pow( clamp( 1.0 - abs( dot( normalize( vShaderGraphWorldNormal ), normalize( cameraPosition - vShaderGraphWorldPosition ) ) ), 0.0, 1.0 ), max( ${power.code}, 0.0001 ) ), 0.0, 1.0 )`;
            if (socket === 'Factor') {
                expression = {
                    glslType: 'float',
                    code: factorCode,
                    uniforms: mergeShaderGraphGpuUniforms(power, bias, strength),
                    helpers: mergeShaderGraphGpuHelpers(power, bias, strength),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(power, bias, strength)
                };
            } else if (socket === 'Color') {
                expression = {
                    glslType: 'vec3',
                    code: `( ${color.code} * ${factorCode} )`,
                    uniforms: mergeShaderGraphGpuUniforms(power, bias, strength, color),
                    helpers: mergeShaderGraphGpuHelpers(power, bias, strength, color),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(power, bias, strength, color)
                };
            }
        } else if (type === 'panner' && socket === 'UV') {
            const uv = getShaderGraphGpuVectorInputExpression(context, node, 'UV');
            const speedX = getShaderGraphGpuInputExpression(context, node, 'Speed X', 'speedX', 'float');
            const speedY = getShaderGraphGpuInputExpression(context, node, 'Speed Y', 'speedY', 'float');
            const time = getShaderGraphGpuInputExpression(context, node, 'Time', null, 'float') || createShaderGraphTimeExpression(node, 'time', 0);
            if (uv && speedX && speedY && time) {
                expression = {
                    glslType: 'vec2',
                    code: `( ${uv.code} + vec2( ${speedX.code}, ${speedY.code} ) * ${time.code} )`,
                    uniforms: mergeShaderGraphGpuUniforms(uv, speedX, speedY, time),
                    helpers: mergeShaderGraphGpuHelpers(uv, speedX, speedY, time),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(uv, speedX, speedY, time),
                    usesUv: true
                };
            }
        } else if (type === 'mapping' && TRIPLANAR_MASK_OUTPUTS.includes(socket)) {
            if (isTriplanarMapping(node.mappingType)) {
                const sharpness = createShaderGraphUniformExpression(context, node, 'maskSharpness', 'float');
                const component = socket === TRIPLANAR_MASK_OUTPUTS[0] ? 'x' : 'y';
                const vertex = context.stage === 'vertex';
                const worldNormal = vertex ? 'shaderGraphTriplanarWorldNormal' : 'vShaderGraphWorldNormal';
                expression = {
                    glslType: 'vec3',
                    code: `vec3( shaderGraphTriplanarRegionMasks( ${worldNormal}, ${sharpness.code} ).${component} )`,
                    uniforms: sharpness.uniforms,
                    helpers: [vertex ? 'triplanarMaskVertex' : 'geometryData'],
                    helperDeclarations: [TRIPLANAR_MASK_DECLARATION]
                };
            } else {
                expression = { glslType: 'vec3', code: 'vec3( 0.0 )', uniforms: [] };
            }
        } else if (type === 'mapping' && socket === 'Vector') {
            const mappingType = normalizeShaderGraphMappingType(node.mappingType);
            const location = getShaderGraphGpuInputExpression(context, node, 'Location', 'location', 'vec3');
            const rotation = getShaderGraphGpuInputExpression(context, node, 'Rotation', 'rotation', 'vec3');
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'vec3');
            let vector = null;
            let code = '';
            let extraHelpers = [];
            if (mappingType === 'Linear / UV') {
                vector = getShaderGraphGpuVector3InputExpression(context, node, 'Vector', createShaderGraphUvExpression());
                if (vector) code = createShaderGraphMappingExpressionCode(vector, location, rotation, scale);
            } else if (mappingType === 'Object Transform') {
                vector = getShaderGraphGpuObjectTransformBaseExpression(context, node);
                if (vector && location && rotation && scale) {
                    // Match Toon Render's Euler rotation on all three axes.
                    const euler = { code: `( ${rotation.code} * vec3( -1.0, -1.0, 1.0 ) )` };
                    const mapped = createShaderGraphMappingExpressionCode(vector, location, euler, scale);
                    code = `( ${mapped} + vec3( 0.5, 0.5, 0.0 ) )`;
                }
            } else if (mappingType === 'Matcap') {
                code = createShaderGraphMappingExpressionCode(
                    { glslType: 'vec3', code: createShaderGraphMatcapExpressionCode(), uniforms: [], helpers: ['geometryData'] },
                    location,
                    rotation,
                    scale
                );
                extraHelpers = ['geometryData'];
            } else if (mappingType === 'Directional Matcap') {
                vector = getShaderGraphGpuInputExpression(context, node, 'Direction', 'direction', 'vec3');
                if (vector) {
                    code = createShaderGraphMappingExpressionCode(
                        {
                            glslType: 'vec3',
                            code: createShaderGraphDirectionalMatcapExpressionCode(vector),
                            uniforms: vector.uniforms,
                            helpers: mergeShaderGraphGpuHelpers(vector, { helpers: ['geometryData'] }),
                            helperDeclarations: vector.helperDeclarations || []
                        },
                        location,
                        rotation,
                        scale
                    );
                }
                extraHelpers = ['geometryData'];
            } else if (mappingType === 'Screen-space') {
                code = createShaderGraphMappingExpressionCode(
                    { glslType: 'vec3', code: createShaderGraphScreenSpaceExpressionCode(), uniforms: [], helpers: ['geometryData'] },
                    location,
                    rotation,
                    scale
                );
                extraHelpers = ['geometryData'];
            } else if (mappingType === 'View projection') {
                code = createShaderGraphMappingExpressionCode(
                    { glslType: 'vec3', code: createShaderGraphViewProjectionExpressionCode(), uniforms: [], helpers: ['geometryData'] },
                    location,
                    rotation,
                    scale
                );
                extraHelpers = ['geometryData'];
            } else {
                vector = getShaderGraphGpuMappingBaseExpression(context, node, mappingType);
                if (vector) {
                    const mappedCode = createShaderGraphMappingExpressionCode(vector, location, rotation, scale);
                    if (mappingType === 'Cylindrical') code = createShaderGraphCylindricalExpressionCode(mappedCode);
                    else if (mappingType === 'Spherical') code = createShaderGraphSphericalExpressionCode(mappedCode);
                    else code = mappedCode;
                    if (mappingType === 'Object-space' || mappingType === 'World-space' || mappingType === 'Triplanar' || mappingType === 'Box / Cubic' || mappingType === 'Cylindrical' || mappingType === 'Spherical') {
                        extraHelpers = ['geometryData'];
                    }
                }
            }
            if (code && location && rotation && scale) {
                expression = {
                    glslType: 'vec3',
                    code,
                    uniforms: mergeShaderGraphGpuUniforms(vector, location, rotation, scale),
                    helpers: mergeShaderGraphGpuHelpers(vector, location, rotation, scale, { helpers: extraHelpers }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        vector,
                        location,
                        rotation,
                        scale,
                            { helperDeclarations: [createShaderGraphMappingHelperDeclaration()] }
                    ),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, location, rotation, scale)
                };
            }
        } else if (type === 'geometry') {
            if (context.stage === 'vertex') {
                if (socket === 'Position') {
                    expression = { glslType: 'vec3', code: 'position', uniforms: [] };
                } else if (socket === 'Normal' || socket === 'True Normal') {
                    expression = { glslType: 'vec3', code: 'normalize( normal )', uniforms: [] };
                }
            } else if (socket === 'Position') {
                expression = createShaderGraphGeometryDataExpression('vec3', 'vShaderGraphWorldPosition');
            } else if (socket === 'Normal' || socket === 'True Normal') {
                expression = createShaderGraphGeometryDataExpression('vec3', 'normalize( vShaderGraphWorldNormal )');
            } else if (socket === 'Tangent') {
                expression = createShaderGraphGeometryDataExpression('vec3', 'normalize( vShaderGraphWorldTangent )');
            } else if (socket === 'Incoming') {
                expression = createShaderGraphGeometryDataExpression('vec3', 'normalize( cameraPosition - vShaderGraphWorldPosition )');
            } else if (socket === 'Backfacing') {
                expression = {
                    glslType: 'float',
                    code: '( gl_FrontFacing ? 0.0 : 1.0 )',
                    uniforms: []
                };
            }
        } else if (type === 'objectInfo') {
            if (socket === 'Location') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    'location',
                    'vec3',
                    'vec3',
                    [0, 0, 0],
                    { shaderGraphSource: 'objectInfo' }
                );
            } else if (socket === 'Color') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    'color',
                    'color3',
                    'vec3',
                    { r: 1, g: 1, b: 1 },
                    { shaderGraphSource: 'objectInfo' }
                );
            } else if (socket === 'Object Index') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    'objectIndex',
                    'float',
                    'float',
                    0,
                    { shaderGraphSource: 'objectInfo' }
                );
            } else if (socket === 'Material Index') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    'materialIndex',
                    'float',
                    'float',
                    0,
                    { shaderGraphSource: 'objectInfo' }
                );
            } else if (socket === 'Random') {
                expression = createShaderGraphSyntheticUniformExpression(
                    node,
                    'random',
                    'float',
                    'float',
                    0,
                    { shaderGraphSource: 'objectInfo' }
                );
            }
        } else if (isShaderGraphTextureSampleNodeType(type) && (socket === 'Color' || socket === 'Alpha' || socket === 'R' || socket === 'G' || socket === 'B')) {
            const sampler = createShaderGraphImageSamplerExpression(context, node);
            const vectorLink = getShaderGraphInputLink(context, node, 'Vector');
            const vectorSourceNode = vectorLink ? context.nodesById.get(vectorLink.from) : null;
            const vectorSourceType = normalizeShaderNodeType(vectorSourceNode && vectorSourceNode.type);
            const vectorSourceMappingType = vectorSourceType === 'mapping' && vectorLink.fromSocket === 'Vector'
                ? normalizeShaderGraphMappingType(vectorSourceNode.mappingType)
                : 'Linear / UV';
            const projectionMapping = vectorSourceMappingType === 'Box / Cubic' || vectorSourceMappingType === 'Triplanar';
            const vector = projectionMapping
                ? getShaderGraphGpuVector3InputExpression(context, node, 'Vector')
                : getShaderGraphGpuVectorInputExpression(context, node, 'Vector');
            const tiling = getShaderGraphGpuInputExpression(context, node, 'Tiling', 'tiling', 'vec2');
            const offset = getShaderGraphGpuInputExpression(context, node, 'Offset', 'offset', 'vec2');
            const usesTriplanarBlend = vectorSourceMappingType === 'Triplanar'
                && !String(node.triplanarAxis || '').trim();
            const triplanarBlend = usesTriplanarBlend
                ? createShaderGraphUniformExpression(context, node, 'triplanarBlend', 'float')
                : null;
            if (sampler && vector && tiling && offset) {
                const normalCode = context.stage === 'vertex' ? 'normalize( normal )' : 'normalize( vShaderGraphLocalNormal )';
                const sampleCode = projectionMapping
                    ? createShaderGraphImageTextureProjectionSampleCode(
                        vectorSourceMappingType,
                        sampler.code,
                        vector.code,
                        normalCode,
                        tiling.code,
                        offset.code,
                        node.triplanarAxis,
                        triplanarBlend?.code || '1.0'
                    )
                    : `texture2D( ${sampler.code}, ( ( ${vector.code} ) * ${tiling.code} ) + ${offset.code} )`;
                const channelBySocket = { Alpha: 'a', R: 'r', G: 'g', B: 'b' };
                const scalarChannel = channelBySocket[socket] || '';
                expression = {
                    glslType: scalarChannel ? 'float' : 'vec3',
                    code: scalarChannel ? `${sampleCode}.${scalarChannel}` : `${sampleCode}.rgb`,
                    normalUvCode: !projectionMapping && !scalarChannel
                        ? `( ( ${vector.code} ) * ${tiling.code} ) + ${offset.code}`
                        : null,
                    uniforms: mergeShaderGraphGpuUniforms(sampler, vector, tiling, offset, triplanarBlend),
                    helpers: mergeShaderGraphGpuHelpers(vector, tiling, offset, projectionMapping ? { helpers: ['geometryData'] } : null),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        vector,
                        tiling,
                        offset,
                        projectionMapping ? { helperDeclarations: [createShaderGraphMappingHelperDeclaration()] } : null
                    ),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, tiling, offset)
                };
            }
        } else if (type === 'normalMap' && socket === 'Normal' && String(node.space || 'Tangent') === 'Tangent') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', null, 'vec3');
            const strength = getShaderGraphGpuInputExpression(context, node, 'Strength', 'strength', 'float');
            const invertGreen = createShaderGraphUniformExpression(context, node, 'invertGreen', 'float');
            if (color && strength && invertGreen) {
                const normalColor = {
                    ...color,
                    uniforms: (color.uniforms || []).map((uniform) => uniform.type === 'sampler2D'
                        ? { ...uniform, mapProp: 'normalMap' }
                        : uniform)
                };
                expression = {
                    glslType: 'vec3',
                    code: `shaderGraphTangentSpaceNormal( ${normalColor.code}, ${strength.code}, ${invertGreen.code}, -vViewPosition, normal, ${normalColor.normalUvCode || 'vUv'} )`,
                    uniforms: mergeShaderGraphGpuUniforms(normalColor, strength, invertGreen),
                    helpers: mergeShaderGraphGpuHelpers(normalColor, strength, invertGreen, { helpers: ['normalMap'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        normalColor,
                        strength,
                        invertGreen,
                        { helperDeclarations: [createShaderGraphNormalMapHelperDeclaration()] }
                    ),
                    usesUv: true,
                    normalSpace: 'view'
                };
            }
        } else if (type === 'bump' && socket === 'Normal') {
            const height = getShaderGraphGpuBumpHeightExpression(context, node);
            const strength = getShaderGraphGpuInputExpression(context, node, 'Strength', 'strength', 'float');
            const distance = getShaderGraphGpuInputExpression(context, node, 'Distance', 'distance', 'float');
            const invert = createShaderGraphUniformExpression(context, node, 'invert', 'float');
            const baseNormal = getShaderGraphGpuVector3InputExpression(context, node, 'Normal', {
                glslType: 'vec3',
                code: 'normal',
                uniforms: [],
                normalSpace: 'view'
            });
            if (height && strength && distance && invert && baseNormal) {
                expression = {
                    glslType: 'vec3',
                    code: `shaderGraphBumpNormal( ${height.code}, ${strength.code}, ${distance.code}, ${invert.code}, -vViewPosition, normalize( ${baseNormal.code} ) )`,
                    uniforms: mergeShaderGraphGpuUniforms(height, strength, distance, invert, baseNormal),
                    helpers: mergeShaderGraphGpuHelpers(height, strength, distance, invert, baseNormal, { helpers: ['bump'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        height,
                        strength,
                        distance,
                        invert,
                        baseNormal,
                        { helperDeclarations: [createShaderGraphBumpHelperDeclaration()] }
                    ),
                    usesUv: mergeShaderGraphGpuUsesUv(height, strength, distance, invert, baseNormal),
                    normalSpace: 'view'
                };
            }
        } else if (type === 'flipbook' && (socket === 'Color' || socket === 'Alpha' || socket === 'UV')) {
            const sampler = createShaderGraphUniformExpression(context, node, 'path', 'sampler2D');
            const uv = getShaderGraphGpuVectorInputExpression(context, node, 'UV');
            const columns = getShaderGraphGpuInputExpression(context, node, 'Columns', 'columns', 'float');
            const rows = getShaderGraphGpuInputExpression(context, node, 'Rows', 'rows', 'float');
            const angleBased = node.angleBased === true;
            const fade = node.fade === true;
            const speed = angleBased ? null : getShaderGraphGpuInputExpression(context, node, 'Speed', 'speed', 'float');
            const frameInputLink = getShaderGraphInputLink(context, node, 'Frame');
            const baseFrame = getShaderGraphGpuInputExpression(context, node, 'Frame', 'frame', 'float');
            const loop = angleBased
                ? { glslType: 'float', code: '1.0', uniforms: [] }
                : (getShaderGraphGpuInputExpression(context, node, 'loop', 'loop', 'float')
                    || { glslType: 'float', code: (node.loop === false ? '0.0' : '1.0'), uniforms: [] });
            const time = angleBased ? null : createShaderGraphTimeExpression(node, 'time', 0);
            const angleLink = angleBased ? getShaderGraphInputLink(context, node, 'Angle') : null;
            const angleSourceNode = angleLink ? context.nodesById.get(angleLink.from) : null;
            const angleSourceSocket = angleLink && angleLink.fromSocket === 'Objects'
                && normalizeShaderNodeType(angleSourceNode && angleSourceNode.type) === 'getObjectData'
                ? 'Rotation'
                : angleLink && angleLink.fromSocket;
            const linkedAngle = angleLink ? createShaderGraphGpuNodeExpression(context, angleLink.from, angleSourceSocket) : null;
            const selfAngleLink = angleBased ? getShaderGraphInputLink(context, node, 'Self Angle') : null;
            const selfAngleSourceNode = selfAngleLink ? context.nodesById.get(selfAngleLink.from) : null;
            const selfAngleSourceSocket = selfAngleLink && selfAngleLink.fromSocket === 'Objects'
                && normalizeShaderNodeType(selfAngleSourceNode && selfAngleSourceNode.type) === 'getObjectData'
                ? 'Rotation'
                : selfAngleLink && selfAngleLink.fromSocket;
            const linkedSelfAngle = selfAngleLink
                ? createShaderGraphGpuNodeExpression(context, selfAngleLink.from, selfAngleSourceSocket)
                : null;
            const angleAxis = ['X', 'Y', 'Z'].includes(node.angleAxis) ? node.angleAxis.toLowerCase() : 'y';
            const selfRotationUniforms = getShaderGraphFlipbookRotationUniforms(linkedSelfAngle);
            const selfRotationUniform = selfRotationUniforms.length === 1 ? selfRotationUniforms[0] : null;
            const selfReferenceAxis = getShaderGraphFlipbookReferenceAxis(linkedSelfAngle, selfRotationUniform, angleAxis);
            const relativeSource = selfAngleLink && selfRotationUniform && selfReferenceAxis
                ? createShaderGraphFlipbookRelativeSourceExpression(node, linkedAngle, selfRotationUniform.nodeId)
                : (!selfAngleLink && node.relative !== false
                    ? createShaderGraphFlipbookRelativeSourceExpression(node, linkedAngle)
                    : { expression: linkedAngle, hasObjectRotation: false });
            const angleSource = relativeSource.expression;
            const inputAngle = angleBased
                ? (angleSource && angleSource.glslType === 'vec3'
                    ? { ...angleSource, glslType: 'float', code: `( ${angleSource.code} ).${angleAxis}` }
                    : (coerceShaderGraphGpuExpression(angleSource, 'float') || (angleLink ? null : createShaderGraphUniformExpression(context, node, 'angle', 'float'))))
                : null;
            const selfAngle = linkedSelfAngle && linkedSelfAngle.glslType === 'vec3'
                ? { ...linkedSelfAngle, glslType: 'float', code: `( ${linkedSelfAngle.code} ).${angleAxis}` }
                : coerceShaderGraphGpuExpression(linkedSelfAngle, 'float');
            const hasObjectReference = !!(selfAngle && selfRotationUniform && selfReferenceAxis && relativeSource.hasObjectRotation);
            const selfReferenceOffset = hasObjectReference
                ? `( ${selfAngle.code} - ( ${selfRotationUniform.name} ).${selfReferenceAxis} )`
                : null;
            const ownerRotation = angleBased && !selfAngleLink && node.relative !== false && !relativeSource.hasObjectRotation
                ? createShaderGraphSyntheticUniformExpression(node, 'ownerRotation', 'vec3', 'vec3', [0, 0, 0], { shaderGraphSource: 'flipbookOwnerRotation' })
                : null;
            const angle = inputAngle && selfAngleLink && selfAngle
                ? {
                    glslType: 'float',
                    code: `( ${inputAngle.code} - ${selfReferenceOffset || selfAngle.code} )`,
                    uniforms: mergeShaderGraphGpuUniforms(inputAngle, selfAngle),
                    helpers: mergeShaderGraphGpuHelpers(inputAngle, selfAngle),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(inputAngle, selfAngle),
                    usesUv: mergeShaderGraphGpuUsesUv(inputAngle, selfAngle)
                }
                : inputAngle && ownerRotation
                ? {
                    glslType: 'float',
                    code: `( ${inputAngle.code} - ${ownerRotation.code}.${angleAxis} )`,
                    uniforms: mergeShaderGraphGpuUniforms(inputAngle, ownerRotation),
                    helpers: mergeShaderGraphGpuHelpers(inputAngle, ownerRotation),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(inputAngle, ownerRotation),
                    usesUv: mergeShaderGraphGpuUsesUv(inputAngle, ownerRotation)
                }
                : (selfAngleLink ? null : inputAngle);
            if (uv && columns && rows && baseFrame && (angleBased ? angle : speed)) {
                const framePosition = createShaderGraphFlipbookFramePositionCode(
                    columns.code,
                    rows.code,
                    speed && speed.code,
                    baseFrame.code,
                    loop.code,
                    time && time.code,
                    !!frameInputLink,
                    angle && angle.code
                );
                const resolvedFrameCode = angleBased
                    ? `mod( mod( floor( ${framePosition.position} + 0.000001 ), ${framePosition.totalFrames} ) + ${framePosition.totalFrames}, ${framePosition.totalFrames} )`
                    : createShaderGraphFlipbookFrameCode(columns.code, rows.code, speed.code, baseFrame.code, loop.code, time.code, !!frameInputLink);
                const frameDependencies = angleBased ? [baseFrame, angle] : (frameInputLink ? [baseFrame] : [speed, baseFrame, time]);
                const uvExpression = {
                    glslType: 'vec2',
                    code: `shaderGraphFlipbookUv( ${uv.code}, vec2( max( ${columns.code}, 1.0 ), max( ${rows.code}, 1.0 ) ), vec2( 0.0 ), ${resolvedFrameCode} )`,
                    uniforms: mergeShaderGraphGpuUniforms(uv, columns, rows, loop, ...frameDependencies),
                    helpers: mergeShaderGraphGpuHelpers(uv, columns, rows, loop, ...frameDependencies),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(uv, columns, rows, loop, ...frameDependencies, {
                        helperDeclarations: [createShaderGraphFlipbookHelperDeclaration()]
                    }),
                    usesUv: true
                };
                if (socket === 'UV') {
                    expression = uvExpression;
                } else if (sampler) {
                    const fadeThreshold = fade ? createShaderGraphUniformExpression(context, node, 'fadeThreshold', 'float') : null;
                    const sampleCode = fade && fadeThreshold
                        ? `shaderGraphFlipbookSample( ${sampler.code}, ${uv.code}, vec2( max( ${columns.code}, 1.0 ), max( ${rows.code}, 1.0 ) ), ${framePosition.position}, ${framePosition.totalFrames}, ${angleBased ? '1.0' : loop.code}, ${fadeThreshold.code} )`
                        : `texture2D( ${sampler.code}, ${uvExpression.code} )`;
                    expression = {
                        glslType: socket === 'Alpha' ? 'float' : 'vec3',
                        code: socket === 'Alpha' ? `${sampleCode}.a` : `${sampleCode}.rgb`,
                        uniforms: mergeShaderGraphGpuUniforms(sampler, uvExpression, fadeThreshold),
                        helpers: mergeShaderGraphGpuHelpers(sampler, uvExpression, fadeThreshold),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(sampler, uvExpression, fadeThreshold, fade ? { helperDeclarations: [createShaderGraphFlipbookSampleHelperDeclaration()] } : null),
                        usesUv: true
                    };
                }
            }
        } else if (type === 'environmentTexture' && (socket === 'Color' || socket === 'Alpha')) {
            const sampler = createShaderGraphUniformExpression(context, node, 'path', 'sampler2D');
            if (sampler) {
                const sampleCode = `texture2D( ${sampler.code}, vUv )`;
                expression = {
                    glslType: socket === 'Alpha' ? 'float' : 'vec3',
                    code: socket === 'Alpha' ? `${sampleCode}.a` : `${sampleCode}.rgb`,
                    uniforms: mergeShaderGraphGpuUniforms(sampler),
                    usesUv: true
                };
            }
        } else if (type === 'gradientTexture' && (socket === 'Factor' || socket === 'Color')) {
            const vector = getShaderGraphGpuVectorInputExpression(context, node, 'Vector');
            const factorCode = createShaderGraphGradientFactorCode(vector, String(node.gradientType || 'Linear'));
            expression = {
                glslType: socket === 'Factor' ? 'float' : 'vec3',
                code: socket === 'Factor' ? factorCode : `vec3( ${factorCode} )`,
                uniforms: mergeShaderGraphGpuUniforms(vector),
                helpers: mergeShaderGraphGpuHelpers(vector),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector),
                usesUv: mergeShaderGraphGpuUsesUv(vector)
            };
        } else if (type === 'checkerTexture' && (socket === 'Factor' || socket === 'Color')) {
            const vector = getShaderGraphGpuVectorInputExpression(context, node, 'Vector');
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'float');
            if (scale && socket === 'Factor') {
                const factorCode = createShaderGraphCheckerFactorCode(vector, scale);
                expression = {
                    glslType: 'float',
                    code: factorCode,
                    uniforms: mergeShaderGraphGpuUniforms(vector, scale),
                    helpers: mergeShaderGraphGpuHelpers(vector, scale),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, scale),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, scale)
                };
            } else {
                const colorA = getShaderGraphGpuInputExpression(context, node, 'Color A', 'colorA', 'vec3');
                const colorB = getShaderGraphGpuInputExpression(context, node, 'Color B', 'colorB', 'vec3');
                if (colorA && colorB && scale) {
                    const factorCode = createShaderGraphCheckerFactorCode(vector, scale);
                    expression = {
                        glslType: 'vec3',
                        code: `mix( ${colorA.code}, ${colorB.code}, ${factorCode} )`,
                        uniforms: mergeShaderGraphGpuUniforms(vector, colorA, colorB, scale),
                        helpers: mergeShaderGraphGpuHelpers(vector, colorA, colorB, scale),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, colorA, colorB, scale),
                        usesUv: mergeShaderGraphGpuUsesUv(vector, colorA, colorB, scale)
                    };
                }
            }
        } else if (type === 'noiseTexture' && (socket === 'Factor' || socket === 'Color')) {
            const use3D = String(node.dimensions || '2D').toUpperCase() === '3D';
            const vector = getShaderGraphGpuProceduralVectorInputExpression(context, node, 'Vector', use3D);
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'float');
            const detail = getShaderGraphGpuInputExpression(context, node, 'Detail', 'detail', 'float');
            const roughness = getShaderGraphGpuInputExpression(context, node, 'Roughness', 'roughness', 'float');
            const distortion = getShaderGraphGpuInputExpression(context, node, 'Distortion', 'distortion', 'float');
            if (scale && detail && roughness && distortion) {
                const factorCode = createShaderGraphNoiseFactorCode(vector, scale, detail, roughness, distortion, use3D);
                expression = {
                    glslType: socket === 'Factor' ? 'float' : 'vec3',
                    code: socket === 'Factor' ? factorCode : `vec3( ${factorCode} )`,
                    uniforms: mergeShaderGraphGpuUniforms(vector, scale, detail, roughness, distortion),
                    helpers: mergeShaderGraphGpuHelpers(vector, scale, detail, roughness, distortion, {
                        helpers: [use3D ? 'proceduralNoise3D' : 'proceduralNoise']
                    }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, scale, detail, roughness, distortion),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, scale, detail, roughness, distortion)
                };
            }
        } else if (type === 'voronoiTexture' && (socket === 'Distance' || socket === 'Color')) {
            const use3D = String(node.dimensions || '2D').toUpperCase() === '3D';
            const vector = getShaderGraphGpuProceduralVectorInputExpression(context, node, 'Vector', use3D);
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'float');
            const randomness = getShaderGraphGpuInputExpression(context, node, 'Randomness', 'randomness', 'float');
            const smoothness = getShaderGraphGpuInputExpression(context, node, 'Smoothness', 'smoothness', 'float');
            if (scale && randomness && smoothness) {
                const distanceCode = createShaderGraphVoronoiDistanceCode(vector, scale, randomness, smoothness, use3D);
                expression = {
                    glslType: socket === 'Distance' ? 'float' : 'vec3',
                    code: socket === 'Distance' ? distanceCode : `vec3( clamp( 1.0 - ${distanceCode}, 0.0, 1.0 ) )`,
                    uniforms: mergeShaderGraphGpuUniforms(vector, scale, randomness, smoothness),
                    helpers: mergeShaderGraphGpuHelpers(vector, scale, randomness, smoothness, {
                        helpers: use3D
                            ? ['proceduralNoise3D', 'proceduralVoronoi3D']
                            : ['proceduralNoise', 'proceduralVoronoi']
                    }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, scale, randomness, smoothness),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, scale, randomness, smoothness)
                };
            }
        } else if (type === 'brickTexture' && (socket === 'Factor' || socket === 'Color')) {
            const vector = getShaderGraphGpuVectorInputExpression(context, node, 'Vector');
            const scale = getShaderGraphGpuInputExpression(context, node, 'Scale', 'scale', 'float');
            const mortarSize = getShaderGraphGpuInputExpression(context, node, 'Mortar Size', 'mortarSize', 'float');
            if (scale && mortarSize && socket === 'Factor') {
                const factorCode = createShaderGraphBrickFactorCode(vector, scale, mortarSize);
                expression = {
                    glslType: 'float',
                    code: factorCode,
                    uniforms: mergeShaderGraphGpuUniforms(vector, scale, mortarSize),
                    helpers: mergeShaderGraphGpuHelpers(vector, scale, mortarSize, { helpers: ['proceduralBrick'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, scale, mortarSize),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, scale, mortarSize)
                };
            } else {
                const colorA = getShaderGraphGpuInputExpression(context, node, 'Color A', 'colorA', 'vec3');
                const colorB = getShaderGraphGpuInputExpression(context, node, 'Color B', 'colorB', 'vec3');
                const mortarColor = getShaderGraphGpuInputExpression(context, node, 'Mortar Color', 'mortarColor', 'vec3');
                if (colorA && colorB && mortarColor && scale && mortarSize) {
                    const factorCode = createShaderGraphBrickFactorCode(vector, scale, mortarSize);
                    const rowCode = `mod( floor( ${vector.code}.y * max( ${scale.code}, 0.000001 ) ), 2.0 )`;
                    const brickColorCode = `mix( ${colorA.code}, ${colorB.code}, ${rowCode} )`;
                    expression = {
                        glslType: 'vec3',
                        code: `mix( ${mortarColor.code}, ${brickColorCode}, ${factorCode} )`,
                        uniforms: mergeShaderGraphGpuUniforms(vector, colorA, colorB, mortarColor, scale, mortarSize),
                        helpers: mergeShaderGraphGpuHelpers(vector, colorA, colorB, mortarColor, scale, mortarSize, { helpers: ['proceduralBrick'] }),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector, colorA, colorB, mortarColor, scale, mortarSize),
                        usesUv: mergeShaderGraphGpuUsesUv(vector, colorA, colorB, mortarColor, scale, mortarSize)
                    };
                }
            }
        } else if (type === 'colorRamp' && (socket === 'Color' || socket === 'Alpha')) {
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float');
            if (factor) {
                const stopColorExpressions = socket === 'Color'
                    ? createColorRampGpuStopColorExpressions(context, node)
                    : [];
                const rampUniforms = createGpuColorRampUniformSpecs(node)
                    .map((spec) => getShaderGraphUniformByNodeKey(context.uniformLayout, node.id, spec.key))
                    .filter(Boolean);
                const code = createColorRampGpuUniformValueCode(context, node, factor.code, socket, stopColorExpressions);
                const helperDeclaration = createColorRampGpuUniformFunctionDeclaration(context, node, socket);
                if (code && helperDeclaration) {
                    expression = {
                        glslType: socket === 'Alpha' ? 'float' : 'vec3',
                        code,
                        uniforms: mergeShaderGraphGpuUniforms(factor, ...stopColorExpressions, { uniforms: rampUniforms }),
                        helpers: mergeShaderGraphGpuHelpers(factor, ...stopColorExpressions),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(factor, ...stopColorExpressions, { helperDeclarations: [helperDeclaration] }),
                        usesUv: mergeShaderGraphGpuUsesUv(factor, ...stopColorExpressions)
                    };
                }
            }
        } else if (type === 'math' && socket === 'Value') {
            const valueA = getShaderGraphGpuInputExpression(context, node, 'Value A', 'valueA', 'float');
            const valueB = getShaderGraphGpuInputExpression(context, node, 'Value B', 'valueB', 'float');
            const valueC = getShaderGraphGpuInputExpression(context, node, 'Value C', 'valueC', 'float');
            if (valueA && valueB) {
                const code = createShaderGraphMathExpressionCode(String(node.operation || 'Add'), valueA, valueB, valueC);
                if (code) {
                    expression = {
                        glslType: 'float',
                        code,
                        uniforms: mergeShaderGraphGpuUniforms(valueA, valueB, valueC),
                        helpers: mergeShaderGraphGpuHelpers(valueA, valueB, valueC),
                        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(valueA, valueB, valueC),
                        usesUv: mergeShaderGraphGpuUsesUv(valueA, valueB, valueC)
                    };
                }
            }
        } else if (type === 'mapRange' && socket === 'Result') {
            const value = getShaderGraphGpuInputExpression(context, node, 'Value', 'value', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const fromMin = getShaderGraphGpuInputExpression(context, node, 'From Min', 'fromMin', 'float');
            const fromMax = getShaderGraphGpuInputExpression(context, node, 'From Max', 'fromMax', 'float');
            const toMin = getShaderGraphGpuInputExpression(context, node, 'To Min', 'toMin', 'float');
            const toMax = getShaderGraphGpuInputExpression(context, node, 'To Max', 'toMax', 'float');
            if (fromMin && fromMax && toMin && toMax) {
                expression = {
                    glslType: 'float',
                    code: createShaderGraphMapRangeExpressionCode(value, fromMin, fromMax, toMin, toMax, node.clamp !== false, String(node.mode || 'Linear')),
                    uniforms: mergeShaderGraphGpuUniforms(value, fromMin, fromMax, toMin, toMax),
                    helpers: mergeShaderGraphGpuHelpers(value, fromMin, fromMax, toMin, toMax),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(value, fromMin, fromMax, toMin, toMax),
                    usesUv: mergeShaderGraphGpuUsesUv(value, fromMin, fromMax, toMin, toMax)
                };
            }
        } else if (type === 'clamp' && socket === 'Result') {
            const value = getShaderGraphGpuInputExpression(context, node, 'Value', 'value', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const min = getShaderGraphGpuInputExpression(context, node, 'Min', 'min', 'float');
            const max = getShaderGraphGpuInputExpression(context, node, 'Max', 'max', 'float');
            if (min && max) {
                expression = {
                    glslType: 'float',
                    code: createShaderGraphClampExpressionCode(value, min, max),
                    uniforms: mergeShaderGraphGpuUniforms(value, min, max),
                    helpers: mergeShaderGraphGpuHelpers(value, min, max),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(value, min, max),
                    usesUv: mergeShaderGraphGpuUsesUv(value, min, max)
                };
            }
        } else if (type === 'floatCurve' && socket === 'Value') {
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            expression = {
                glslType: 'float',
                code: createShaderGraphFloatCurveExpressionCode(node.curve, factor.code),
                uniforms: mergeShaderGraphGpuUniforms(factor),
                helpers: mergeShaderGraphGpuHelpers(factor),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(factor),
                usesUv: mergeShaderGraphGpuUsesUv(factor)
            };
        } else if (type === 'shadowMask' && socket === 'Mask') {
            expression = {
                glslType: 'float',
                code: context.stage === 'vertex' ? '0.0' : '( 1.0 - getShadowMask() )',
                uniforms: []
            };
        } else if (type === 'rgbToBw' && socket === 'Value') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3') || { glslType: 'vec3', code: 'vec3( 1.0 )', uniforms: [] };
            expression = {
                glslType: 'float',
                code: `dot( clamp( ${color.code}, 0.0, 1.0 ), vec3( 0.2126, 0.7152, 0.0722 ) )`,
                uniforms: mergeShaderGraphGpuUniforms(color),
                helpers: mergeShaderGraphGpuHelpers(color),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color),
                usesUv: mergeShaderGraphGpuUsesUv(color)
            };
        } else if (type === 'shaderToRgb' && (socket === 'Color' || socket === 'Value')) {
            if (socket === 'Color' && context.postLightingShaderToRgbNodeIds.has(String(node.id || ''))) {
                expression = {
                    glslType: 'vec3',
                    code: 'shaderGraphShadedColor',
                    uniforms: []
                };
            }
            const link = getShaderGraphInputLink(context, node, 'Shader');
            if (!expression && link) {
                const sourceNode = context.nodesById.get(link.from);
                const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
                if (sourceNode && isShaderGraphSurfaceNodeType(sourceType)) {
                    expression = socket === 'Value'
                        ? createShaderGraphGpuSurfaceAlphaMaskExpression(context, sourceNode.id)
                        : createShaderGraphGpuSurfacePreviewExpression(context, sourceNode.id);
                } else {
                    expression = coerceShaderGraphGpuExpression(
                        createShaderGraphGpuNodeExpression(context, link.from, link.fromSocket),
                        socket === 'Value' ? 'float' : 'vec3'
                    );
                }
            }
        } else if (type === 'separateColor') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3') || { glslType: 'vec3', code: 'vec3( 1.0 )', uniforms: [] };
            const mode = String(node.mode || 'RGB');
            expression = {
                glslType: 'float',
                code: createShaderGraphSeparateColorExpressionCode(color, mode, socket),
                uniforms: mergeShaderGraphGpuUniforms(color),
                helpers: mergeShaderGraphGpuHelpers(color, { helpers: mode === 'HSV' ? ['hsv'] : (mode === 'HSL' ? ['hsl'] : []) }),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color),
                usesUv: mergeShaderGraphGpuUsesUv(color)
            };
        } else if (type === 'combineColor' && socket === 'Color') {
            const red = getShaderGraphGpuInputExpression(context, node, 'Red/Hue', 'red', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const green = getShaderGraphGpuInputExpression(context, node, 'Green/Saturation', 'green', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const blue = getShaderGraphGpuInputExpression(context, node, 'Blue/Value', 'blue', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const mode = String(node.mode || 'RGB');
            expression = {
                glslType: 'vec3',
                code: createShaderGraphCombineColorExpressionCode(red, green, blue, mode),
                uniforms: mergeShaderGraphGpuUniforms(red, green, blue),
                helpers: mergeShaderGraphGpuHelpers(red, green, blue, { helpers: mode === 'HSV' ? ['hsv'] : (mode === 'HSL' ? ['hsl'] : []) }),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(red, green, blue),
                usesUv: mergeShaderGraphGpuUsesUv(red, green, blue)
            };
        } else if (type === 'separateXYZ' && (socket === 'X' || socket === 'Y' || socket === 'Z')) {
            const vector = getShaderGraphGpuVector3InputExpression(
                context,
                node,
                'Vector',
                { glslType: 'vec3', code: 'vec3( 0.0 )', uniforms: [] }
            );
            if (vector) {
                expression = {
                    glslType: 'float',
                    code: createShaderGraphSeparateVectorExpressionCode(vector, socket),
                    uniforms: mergeShaderGraphGpuUniforms(vector),
                    helpers: mergeShaderGraphGpuHelpers(vector),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector),
                    usesUv: mergeShaderGraphGpuUsesUv(vector)
                };
            }
        } else if (type === 'combineXYZ' && socket === 'Vector') {
            const x = getShaderGraphGpuInputExpression(context, node, 'X', 'x', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const y = getShaderGraphGpuInputExpression(context, node, 'Y', 'y', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            const z = getShaderGraphGpuInputExpression(context, node, 'Z', 'z', 'float') || { glslType: 'float', code: '0.0', uniforms: [] };
            expression = {
                glslType: 'vec3',
                code: createShaderGraphCombineVectorExpressionCode(x, y, z),
                uniforms: mergeShaderGraphGpuUniforms(x, y, z),
                helpers: mergeShaderGraphGpuHelpers(x, y, z),
                helperDeclarations: mergeShaderGraphGpuHelperDeclarations(x, y, z),
                usesUv: mergeShaderGraphGpuUsesUv(x, y, z)
            };
        } else if (type === 'vectorTransform' && socket === 'Vector') {
            const vector = getShaderGraphGpuVector3InputExpression(
                context,
                node,
                'Vector',
                { glslType: 'vec3', code: 'vec3( 0.0 )', uniforms: [] }
            );
            if (vector) {
                const objectInverseUniform = createShaderGraphSyntheticUniform(
                    node,
                    'objectInverseMatrix',
                    'mat4',
                    createIdentityMatrix4Elements(),
                    { shaderGraphSource: 'vectorTransform' }
                );
                const viewInverseUniform = createShaderGraphSyntheticUniform(
                    node,
                    'viewInverseMatrix',
                    'mat4',
                    createIdentityMatrix4Elements(),
                    { shaderGraphSource: 'vectorTransform' }
                );
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphVectorTransformExpressionCode(
                        vector,
                        node.vectorType || 'Vector',
                        node.convertFrom || 'Object',
                        node.convertTo || 'World',
                        objectInverseUniform.name,
                        viewInverseUniform.name
                    ),
                    uniforms: mergeShaderGraphGpuUniforms(vector, { uniforms: [objectInverseUniform, viewInverseUniform] }),
                    helpers: mergeShaderGraphGpuHelpers(vector),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vector),
                    usesUv: mergeShaderGraphGpuUsesUv(vector)
                };
            }
        } else if (type === 'vectorRotate' && socket === 'Vector') {
            const vector = getShaderGraphGpuVector3InputExpression(
                context,
                node,
                'Vector',
                { glslType: 'vec3', code: 'vec3( 0.0 )', uniforms: [] }
            );
            const center = getShaderGraphGpuVector3InputExpression(context, node, 'Center') || createShaderGraphUniformExpression(context, node, 'center', 'vec3');
            const axis = getShaderGraphGpuVector3InputExpression(context, node, 'Axis') || createShaderGraphUniformExpression(context, node, 'axis', 'vec3');
            const angle = getShaderGraphGpuInputExpression(context, node, 'Angle', 'angle', 'float');
            const rotation = getShaderGraphGpuVector3InputExpression(context, node, 'Rotation') || createShaderGraphUniformExpression(context, node, 'rotation', 'vec3');
            if (vector && center && axis && angle && rotation) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphVectorRotateExpressionCode(
                        vector,
                        center,
                        axis,
                        angle,
                        rotation,
                        node.mode || 'Axis Angle',
                        node.invert === true
                    ),
                    uniforms: mergeShaderGraphGpuUniforms(vector, center, axis, angle, rotation),
                    helpers: mergeShaderGraphGpuHelpers(vector, center, axis, angle, rotation),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(
                        vector,
                        center,
                        axis,
                        angle,
                        rotation,
                        { helperDeclarations: [createShaderGraphVectorRotateHelperDeclaration(), createShaderGraphMappingHelperDeclaration()] }
                    ),
                    usesUv: mergeShaderGraphGpuUsesUv(vector, center, axis, angle, rotation)
                };
            }
        } else if (type === 'mixColor' && socket === 'Color') {
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float');
            const colorA = getShaderGraphGpuInputExpression(context, node, 'Color A', 'colorA', 'vec3');
            const colorB = getShaderGraphGpuInputExpression(context, node, 'Color B', 'colorB', 'vec3');
            if (factor && colorA && colorB) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphMixColorExpressionCode(String(node.mode || 'Mix'), colorA, colorB, factor),
                    uniforms: mergeShaderGraphGpuUniforms(factor, colorA, colorB),
                    helpers: mergeShaderGraphGpuHelpers(factor, colorA, colorB),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(factor, colorA, colorB),
                    usesUv: mergeShaderGraphGpuUsesUv(factor, colorA, colorB)
                };
            }
        } else if (type === 'hueSaturation' && socket === 'Color') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            const hue = getShaderGraphGpuInputExpression(context, node, 'Hue', 'hue', 'float');
            const saturation = getShaderGraphGpuInputExpression(context, node, 'Saturation', 'saturation', 'float');
            const value = getShaderGraphGpuInputExpression(context, node, 'Value', 'value', 'float');
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float');
            if (color && hue && saturation && value && factor) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphHueSaturationExpressionCode(color, hue, saturation, value, factor),
                    uniforms: mergeShaderGraphGpuUniforms(color, hue, saturation, value, factor),
                    helpers: mergeShaderGraphGpuHelpers(color, hue, saturation, value, factor, { helpers: ['hueSaturation'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color, hue, saturation, value, factor),
                    usesUv: mergeShaderGraphGpuUsesUv(color, hue, saturation, value, factor)
                };
            }
        } else if (type === 'brightnessContrast' && socket === 'Color') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            const brightness = getShaderGraphGpuInputExpression(context, node, 'Brightness', 'brightness', 'float');
            const contrast = getShaderGraphGpuInputExpression(context, node, 'Contrast', 'contrast', 'float');
            if (color && brightness && contrast) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphBrightnessContrastExpressionCode(color, brightness, contrast),
                    uniforms: mergeShaderGraphGpuUniforms(color, brightness, contrast),
                    helpers: mergeShaderGraphGpuHelpers(color, brightness, contrast, { helpers: ['brightnessContrast'] }),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color, brightness, contrast),
                    usesUv: mergeShaderGraphGpuUsesUv(color, brightness, contrast)
                };
            }
        } else if (type === 'gamma' && socket === 'Color') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            const gamma = getShaderGraphGpuInputExpression(context, node, 'Gamma', 'gamma', 'float');
            if (color && gamma) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphGammaExpressionCode(color, gamma),
                    uniforms: mergeShaderGraphGpuUniforms(color, gamma),
                    helpers: mergeShaderGraphGpuHelpers(color, gamma),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color, gamma),
                    usesUv: mergeShaderGraphGpuUsesUv(color, gamma)
                };
            }
        } else if (type === 'invertColor' && socket === 'Color') {
            const color = getShaderGraphGpuInputExpression(context, node, 'Color', 'color', 'vec3');
            const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float');
            if (color && factor) {
                expression = {
                    glslType: 'vec3',
                    code: createShaderGraphInvertColorExpressionCode(color, factor),
                    uniforms: mergeShaderGraphGpuUniforms(color, factor),
                    helpers: mergeShaderGraphGpuHelpers(color, factor),
                    helperDeclarations: mergeShaderGraphGpuHelperDeclarations(color, factor),
                    usesUv: mergeShaderGraphGpuUsesUv(color, factor)
                };
            }
        }

        expression = inheritReferencedShaderGraphGpuAttributes(context, expression);
        context.cache.set(key, expression);
        return expression;
    } finally {
        context.stack.pop();
    }
}

function findMaterialShaderGraphOutputLink(graph, outputKey) {
    const socketName = MATERIAL_OUTPUT_VALUE_SOCKETS[outputKey];
    if (!socketName) return null;
    return findMaterialOutputLink(graph, socketName);
}

function getShaderGraphNodeById(graph, nodeId) {
    return (graph && Array.isArray(graph.nodes) ? graph.nodes : [])
        .find((entry) => entry && entry.id === nodeId) || null;
}

function getShaderGraphLinkSourceNode(graph, link) {
    if (!graph || !link) return null;
    return getShaderGraphNodeById(graph, link.from);
}

function findShaderGraphInputLinkInGraph(graph, nodeId, inputSocket) {
    return (graph && Array.isArray(graph.links) ? graph.links : []).find((entry) => (
        entry
        && entry.to === nodeId
        && entry.toSocket === inputSocket
    )) || null;
}

function isShaderGraphNodeInputLinked(graph, nodeId, inputSocket) {
    return !!findShaderGraphInputLinkInGraph(graph, nodeId, inputSocket);
}

function isShaderGraphImageTextureNodeNativeCompatible(graph, node) {
    if (!graph || !node || !isShaderGraphTextureSampleNodeType(node.type)) return false;
    return !(
        isShaderGraphNodeInputLinked(graph, node.id, 'Image')
        || isShaderGraphNodeInputLinked(graph, node.id, 'Vector')
        || isShaderGraphNodeInputLinked(graph, node.id, 'Tiling')
        || isShaderGraphNodeInputLinked(graph, node.id, 'Offset')
    );
}

function isShaderGraphStaticImageNodeNativeCompatible(graph, node) {
    if (!graph || !node) return false;
    if (normalizeShaderNodeType(node.type) !== 'imageTexture') return false;
    return isShaderGraphImageTextureNodeNativeCompatible(graph, node);
}

function getImageTextureDrivenColorRampSourceNode(graph, link) {
    if (!graph || !link) return null;
    const rampNode = getShaderGraphLinkSourceNode(graph, link);
    if (!rampNode || normalizeShaderNodeType(rampNode.type) !== 'colorRamp') return null;
    if ((Array.isArray(graph.links) ? graph.links : []).some((entry) => (
        entry
        && entry.to === rampNode.id
        && isMaterialShaderColorRampStopSocket(entry.toSocket)
    ))) return null;
    const factorLink = findShaderGraphInputLinkInGraph(graph, rampNode.id, 'Factor');
    if (!factorLink) return null;
    const factorNode = getShaderGraphLinkSourceNode(graph, factorLink);
    return factorNode && isShaderGraphTextureSampleNodeType(factorNode.type) ? factorNode : null;
}

function findResolvedMaterialShaderGraphOutputSourceLink(graph, outputKey, visibleSurfaceLink) {
    const directLink = findMaterialShaderGraphOutputLink(graph, outputKey);
    if (directLink) return directLink;

    const surfaceLink = visibleSurfaceLink || findMaterialOutputLink(graph, 'Surface');
    if (!surfaceLink) return null;

    const sourceNode = getShaderGraphLinkSourceNode(graph, surfaceLink);
    const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
    const surfaceSpec = sourceType === 'principledBsdf'
        ? getPrincipledOutputSpec(outputKey)
        : (sourceType === 'subsurfaceBsdf' ? getSubsurfaceBsdfOutputSpec(outputKey) : null);
    if (sourceNode && surfaceSpec) {
        return findShaderGraphInputLinkInGraph(graph, sourceNode.id, surfaceSpec.socket) || surfaceLink;
    }

    return outputKey === 'baseColor' ? surfaceLink : null;
}

function canMaterialShaderGraphOutputUseNativeTexturePath(compiledGraph, outputKey) {
    const graph = compiledGraph && compiledGraph.graph;
    const outputValue = compiledGraph && compiledGraph.outputValues && compiledGraph.outputValues[outputKey];
    if (!graph || !outputValue) return false;

    if (outputValue.kind === 'texture') {
        if (outputKey === 'alpha' && String(outputValue.channel || 'Color') !== 'Alpha') return false;
        const sourceLink = findResolvedMaterialShaderGraphOutputSourceLink(graph, outputKey, compiledGraph.surfaceInfo?.link);
        const sourceNode = getShaderGraphLinkSourceNode(graph, sourceLink);
        return !!(sourceNode && isShaderGraphImageTextureNodeNativeCompatible(graph, sourceNode));
    }

    if (outputValue.kind === 'colorRampTexture') {
        const sourceLink = findResolvedMaterialShaderGraphOutputSourceLink(graph, outputKey, compiledGraph.surfaceInfo?.link);
        const sourceNode = getImageTextureDrivenColorRampSourceNode(graph, sourceLink);
        return !!(sourceNode && isShaderGraphStaticImageNodeNativeCompatible(graph, sourceNode));
    }

    return false;
}

function isDirectImageTextureOutputLink(graph, link) {
    if (!graph || !link) return false;
    const node = getShaderGraphLinkSourceNode(graph, link);
    return !!(node && isShaderGraphTextureSampleNodeType(node.type));
}

function isImageTextureDrivenColorRampOutputLink(graph, link) {
    return !!getImageTextureDrivenColorRampSourceNode(graph, link);
}

function isShaderGraphSocketNativelyRepresentable(graph, nodeId, socketName, visited = null) {
    if (!graph || !nodeId || !socketName) return false;
    const socketKey = `${nodeId}:${socketName}`;
    const seen = visited || new Set();
    if (seen.has(socketKey)) return false;
    seen.add(socketKey);

    const node = getShaderGraphNodeById(graph, nodeId);
    if (!node) return false;

    const type = normalizeShaderNodeType(node.type);
    const socket = String(socketName || '');

    if (type === 'rgb' && socket === 'Color') return true;
    if (type === 'value' && socket === 'Value') return true;

    if (isShaderGraphTextureSampleNodeType(type)) {
        if (!isShaderGraphImageTextureNodeNativeCompatible(graph, node)) return false;
        return socket === 'Color' || socket === 'Alpha' || socket === 'R' || socket === 'G' || socket === 'B';
    }

    if (type === 'colorRamp' && (socket === 'Color' || socket === 'Alpha')) {
        if ((Array.isArray(graph.links) ? graph.links : []).some((entry) => (
            entry
            && entry.to === node.id
            && isMaterialShaderColorRampStopSocket(entry.toSocket)
        ))) return false;
        const factorLink = findShaderGraphInputLinkInGraph(graph, node.id, 'Factor');
        const factorNode = getShaderGraphLinkSourceNode(graph, factorLink);
        return !!(
            factorNode
            && isShaderGraphTextureSampleNodeType(factorNode.type)
            && isShaderGraphStaticImageNodeNativeCompatible(graph, factorNode)
        );
    }

    if (type === 'principledBsdf' || type === 'subsurfaceBsdf') {
        if (socket === 'Normal' || socket === 'BSDF') return false;
        const inputLink = findShaderGraphInputLinkInGraph(graph, node.id, socket);
        if (!inputLink) {
            if (type === 'principledBsdf') {
                return (
                    socket === 'Base Color'
                    || socket === 'Metallic'
                    || socket === 'Roughness'
                    || socket === 'Specular'
                    || socket === 'Shininess'
                    || socket === 'Shadow Threshold'
                    || socket === 'Emission'
                    || socket === 'Alpha'
                    || socket === 'AO'
                    || socket === 'IOR'
                );
            }
            return socket === 'Base Color'
                || socket === 'Roughness'
                || socket === 'Emission'
                || socket === 'Alpha'
                || socket === 'AO';
        }
        return isShaderGraphSocketNativelyRepresentable(graph, inputLink.from, inputLink.fromSocket, seen);
    }

    return false;
}

function findShaderGraphUpstreamShaderToRgb(graph, link, visitedNodeIds = null) {
    if (!graph || !link) return null;
    const visited = visitedNodeIds || new Set();
    const nodeId = String(link.from || '');
    if (!nodeId || visited.has(nodeId)) return null;
    visited.add(nodeId);

    const node = getShaderGraphNodeById(graph, nodeId);
    if (!node) return null;
    if (normalizeShaderNodeType(node.type) === 'shaderToRgb') {
        const shaderLink = findShaderGraphInputLinkInGraph(graph, node.id, 'Shader');
        const shaderNode = getShaderGraphLinkSourceNode(graph, shaderLink);
        if (shaderLink && shaderNode && isShaderGraphSurfaceNodeType(shaderNode.type)) {
            return {
                nodeId: node.id,
                sourceNodeId: shaderNode.id,
                sourceSocket: shaderLink.fromSocket
            };
        }
    }

    const inputLinks = (Array.isArray(graph.links) ? graph.links : [])
        .filter((entry) => entry && entry.to === node.id);
    for (const inputLink of inputLinks) {
        const result = findShaderGraphUpstreamShaderToRgb(graph, inputLink, visited);
        if (result) return result;
    }
    return null;
}

function findMaterialShaderToRgbInfo(graph) {
    const outputSockets = ['Surface', MATERIAL_OUTPUT_VALUE_SOCKETS.baseColor];
    for (const outputSocket of outputSockets) {
        const outputLink = findMaterialOutputLink(graph, outputSocket);
        const result = findShaderGraphUpstreamShaderToRgb(graph, outputLink);
        if (result) {
            return {
                ...result,
                outputSocket
            };
        }
    }
    return null;
}

function createShaderToRgbSourceGraph(graph, shaderToRgbInfo) {
    if (!graph || !shaderToRgbInfo) return null;
    const sourceGraph = cloneMaterialShaderGraph(graph);
    sourceGraph.links = sourceGraph.links.filter((link) => link && link.to !== MATERIAL_OUTPUT_NODE_ID);
    sourceGraph.links.push({
        from: shaderToRgbInfo.sourceNodeId,
        fromSocket: shaderToRgbInfo.sourceSocket,
        to: MATERIAL_OUTPUT_NODE_ID,
        toSocket: 'Surface'
    });
    return sourceGraph;
}

function createMaterialShaderGraphPostLightingExpression(compiledGraph) {
    const shaderToRgb = compiledGraph && compiledGraph.shaderToRgb;
    const graph = compiledGraph && compiledGraph.graph;
    if (!shaderToRgb || !graph) return null;
    const outputLink = findMaterialOutputLink(graph, shaderToRgb.outputSocket);
    if (!outputLink) return null;
    const context = createShaderGraphGpuExpressionContext(compiledGraph, {
        postLightingShaderToRgbNodeIds: [shaderToRgb.nodeId]
    });
    return coerceShaderGraphGpuExpression(
        createShaderGraphGpuNodeExpression(context, outputLink.from, outputLink.fromSocket),
        'vec3'
    );
}

function isMaterialShaderGraphNormalOutputNativelyRepresented(compiledGraph) {
    const graph = compiledGraph && compiledGraph.graph;
    if (!graph) return false;
    const sourceLink = findResolvedMaterialShaderGraphOutputSourceLink(graph, 'normal', compiledGraph.surfaceInfo?.link);
    const normalNode = getShaderGraphLinkSourceNode(graph, sourceLink);
    const normalType = normalizeShaderNodeType(normalNode && normalNode.type);
    if (!normalNode) return false;

    if (normalType === 'normalMap') {
        if (String(normalNode.space || 'Tangent') !== 'Tangent') return false;
        if (isShaderGraphNodeInputLinked(graph, normalNode.id, 'Strength')) return false;
        const colorLink = findShaderGraphInputLinkInGraph(graph, normalNode.id, 'Color');
        const imageTextureNode = getShaderGraphLinkSourceNode(graph, colorLink);
        return !!(
            imageTextureNode
            && isShaderGraphImageTextureNodeNativeCompatible(graph, imageTextureNode)
        );
    }

    if (normalType === 'bump') {
        if (normalNode.invert === true) return false;
        if (String(normalNode.heightChannel || 'Red') !== 'Red') return false;
        if (isShaderGraphNodeInputLinked(graph, normalNode.id, 'Strength')) return false;
        if (isShaderGraphNodeInputLinked(graph, normalNode.id, 'Distance')) return false;
        if (isShaderGraphNodeInputLinked(graph, normalNode.id, 'Normal')) return false;
        const heightLink = findShaderGraphInputLinkInGraph(graph, normalNode.id, 'Height');
        const imageTextureNode = getShaderGraphLinkSourceNode(graph, heightLink);
        return !!(
            heightLink
            && heightLink.fromSocket === 'Color'
            && imageTextureNode
            && isShaderGraphImageTextureNodeNativeCompatible(graph, imageTextureNode)
        );
    }

    return false;
}

function isMaterialShaderGraphOutputNativelyRepresented(compiledGraph, outputKey) {
    const graph = compiledGraph && compiledGraph.graph;
    const outputValue = compiledGraph && compiledGraph.outputValues && compiledGraph.outputValues[outputKey];
    if (!graph || !outputValue) return false;

    if (
        (outputValue.kind === 'texture' || outputValue.kind === 'colorRampTexture')
        && canMaterialShaderGraphOutputUseNativeTexturePath(compiledGraph, outputKey)
    ) {
        return true;
    }

    const sourceLink = findResolvedMaterialShaderGraphOutputSourceLink(graph, outputKey, compiledGraph.surfaceInfo?.link);
    if (!sourceLink) return false;

    const sourceNode = getShaderGraphLinkSourceNode(graph, sourceLink);
    const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
    if (sourceNode && (sourceType === 'principledBsdf' || sourceType === 'subsurfaceBsdf')) {
        const spec = sourceType === 'principledBsdf'
            ? getPrincipledOutputSpec(outputKey)
            : getSubsurfaceBsdfOutputSpec(outputKey);
        return !!(spec && isShaderGraphSocketNativelyRepresentable(graph, sourceNode.id, spec.socket));
    }

    return isShaderGraphSocketNativelyRepresentable(graph, sourceLink.from, sourceLink.fromSocket);
}

function createMaterialShaderGraphGpuExpression(compiledGraph, outputKey) {
    const graph = compiledGraph && compiledGraph.graph;
    const surfaceInfo = compiledGraph && compiledGraph.surfaceInfo;
    if (surfaceInfo?.mode === 'holdout') return null;
    if (outputKey === 'normal' && isMaterialShaderGraphNormalOutputNativelyRepresented(compiledGraph)) return null;
    const supportsDirectSurfaceUnlitGpu = !!(
        outputKey === 'baseColor'
        && surfaceInfo
        && surfaceInfo.mode === 'unlit'
        && surfaceInfo.link
        && !isMaterialShaderGraphOutputNativelyRepresented(compiledGraph, outputKey)
    );
    if (!supportsDirectSurfaceUnlitGpu && isMaterialShaderGraphOutputNativelyRepresented(compiledGraph, outputKey)) return null;
    const context = createShaderGraphGpuExpressionContext(compiledGraph);
    let expression = null;

    const directLink = findMaterialShaderGraphOutputLink(graph, outputKey);
    if (directLink) {
        const sourceNode = getShaderGraphLinkSourceNode(graph, directLink);
        const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
        if (isDirectImageTextureOutputLink(graph, directLink)) {
            if (sourceNode && isShaderGraphImageTextureNodeNativeCompatible(graph, sourceNode)) return null;
        }
        if (isImageTextureDrivenColorRampOutputLink(graph, directLink)) {
            const rampSourceNode = getImageTextureDrivenColorRampSourceNode(graph, directLink);
            if (rampSourceNode && isShaderGraphStaticImageNodeNativeCompatible(graph, rampSourceNode)) return null;
        }
        if (sourceNode && isShaderGraphSurfaceNodeType(sourceType)) {
            if (outputKey === 'alpha') expression = createShaderGraphGpuSurfaceAlphaMaskExpression(context, sourceNode.id);
            else if (outputKey === 'baseColor') expression = createShaderGraphGpuSurfacePreviewExpression(context, sourceNode.id);
            else expression = createShaderGraphGpuSurfaceComponentExpression(context, sourceNode.id, outputKey);
        } else {
            if (outputKey === 'alpha') expression = createShaderGraphGpuLinkedExpression(context, directLink, 'float');
            else if (outputKey === 'baseColor') expression = createShaderGraphGpuLinkedExpression(context, directLink, 'vec3');
            else expression = createShaderGraphGpuNodeExpression(context, directLink.from, directLink.fromSocket);
        }
    } else {
        const surfaceLink = surfaceInfo?.link || findMaterialOutputLink(graph, 'Surface');
        if (!surfaceLink) return null;
        const sourceNode = context.nodesById.get(surfaceLink.from);
        const sourceType = normalizeShaderNodeType(sourceNode && sourceNode.type);
        if (sourceNode && isShaderGraphSurfaceNodeType(sourceType)) {
            if (outputKey === 'alpha') expression = createShaderGraphGpuSurfaceAlphaMaskExpression(context, sourceNode.id);
            else if (outputKey === 'baseColor') expression = createShaderGraphGpuSurfacePreviewExpression(context, sourceNode.id);
            else expression = createShaderGraphGpuSurfaceComponentExpression(context, sourceNode.id, outputKey);
        } else if (supportsDirectSurfaceUnlitGpu && outputKey === 'baseColor') {
            expression = createShaderGraphGpuLinkedExpression(context, surfaceLink, 'vec3');
        } else {
            return null;
        }
    }
    if (!expression) return null;
    const expectedType = getMaterialSurfaceOutputGlslType(outputKey);
    if (expectedType) expression = coerceShaderGraphGpuExpression(expression, expectedType) || expression;
    return { ...expression, outputKey };
}

function createMaterialShaderGraphVertexOffsetExpression(compiledGraph) {
    const graph = compiledGraph && compiledGraph.graph;
    if (!graph) return null;
    const link = findMaterialOutputLink(graph, 'Vertex Offset')
        || findMaterialOutputLink(graph, 'Displacement');
    if (!link) return null;
    const context = createShaderGraphGpuExpressionContext(compiledGraph, { stage: 'vertex' });
    const expression = createShaderGraphGpuLinkedExpression(context, link, 'vec3');
    return expression ? { ...expression, outputKey: 'vertexOffset' } : null;
}

function createShaderGraphGpuHoldoutCoverage(context, coverage) {
    if (typeof coverage === 'number') return { code: formatGlslFloat(coverage, 0), uniforms: [] };
    const node = context.nodesById.get(coverage.nodeId);
    const factor = getShaderGraphGpuInputExpression(context, node, 'Factor', 'factor', 'float')
        || { code: formatGlslFloat(node.factor, 0.5), uniforms: [] };
    const a = createShaderGraphGpuHoldoutCoverage(context, coverage.a);
    const b = createShaderGraphGpuHoldoutCoverage(context, coverage.b);
    return {
        code: `mix( ${a.code}, ${b.code}, clamp( ${factor.code}, 0.0, 1.0 ) )`,
        uniforms: mergeShaderGraphGpuUniforms(a, b, factor),
        helpers: mergeShaderGraphGpuHelpers(a, b, factor),
        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(a, b, factor),
        attributes: mergeShaderGraphGpuAttributes(a, b, factor),
        usesUv: mergeShaderGraphGpuUsesUv(a, b, factor)
    };
}

export function compileMaterialShaderGraphGpuProgram(compiledGraph) {
    const sourceCompiledGraph = compiledGraph && compiledGraph.shaderToRgb && compiledGraph.shaderToRgb.sourceCompiledGraph
        ? {
            ...compiledGraph.shaderToRgb.sourceCompiledGraph,
            uniformLayout: compiledGraph.uniformLayout
        }
        : compiledGraph;
    const expressions = {};
    ['baseColor', 'normal', 'roughness', 'metalness', 'emissive', 'alpha', 'ao'].forEach((outputKey) => {
        const expression = createMaterialShaderGraphGpuExpression(sourceCompiledGraph, outputKey);
        if (expression) expressions[outputKey] = expression;
    });
    const vertexOffset = createMaterialShaderGraphVertexOffsetExpression(sourceCompiledGraph);
    const postLightingColor = createMaterialShaderGraphPostLightingExpression(compiledGraph);
    let opticsLighting = null;
    let subsurfaceLighting = null;
    const surfaceInfo = sourceCompiledGraph && sourceCompiledGraph.surfaceInfo;
    const holdoutCoverage = surfaceInfo?.holdoutCoverage
        ? createShaderGraphGpuHoldoutCoverage(createShaderGraphGpuExpressionContext(sourceCompiledGraph), surfaceInfo.holdoutCoverage)
        : null;
    const surfaceNodeId = surfaceInfo && surfaceInfo.sourceNodeId ? surfaceInfo.sourceNodeId : '';
    const surfaceNode = sourceCompiledGraph && sourceCompiledGraph.graph && Array.isArray(sourceCompiledGraph.graph.nodes)
        ? sourceCompiledGraph.graph.nodes.find((node) => node && node.id === surfaceNodeId)
        : null;
    if (surfaceNode && normalizeShaderNodeType(surfaceNode.type) === 'opticsBsdf') {
        const opticsContext = createShaderGraphGpuExpressionContext(sourceCompiledGraph);
        const opticsNode = opticsContext.nodesById.get(surfaceNodeId);
        const color = createShaderGraphOpticsBaseColorExpression(opticsContext, opticsNode);
        const lightingMix = createShaderGraphOpticsLightingBlendExpression(opticsContext, opticsNode);
        if (color && lightingMix) {
            opticsLighting = { color, lightingMix };
        }
    }
    if (surfaceNode && normalizeShaderNodeType(surfaceNode.type) === 'subsurfaceBsdf') {
        const subsurfaceContext = createShaderGraphGpuExpressionContext(sourceCompiledGraph);
        const subsurfaceNode = subsurfaceContext.nodesById.get(surfaceNodeId);
        const color = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'Subsurface Color', 'subsurfaceColor', 'vec3');
        const thickness = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'Thickness', 'thickness', 'float');
        const strength = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'Strength', 'strength', 'float');
        const viewDependency = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'View Dependency', 'viewDependency', 'float');
        const edgeStrength = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'Edge Strength', 'edgeStrength', 'float');
        const edgePower = getShaderGraphGpuInputExpression(subsurfaceContext, subsurfaceNode, 'Edge Power', 'edgePower', 'float');
        if (color && thickness && strength && viewDependency && edgeStrength && edgePower) {
            subsurfaceLighting = { color, thickness, strength, viewDependency, edgeStrength, edgePower };
        }
    }

    const uniformsByName = new Map();
    const helpersByName = new Set();
    const helperDeclarationsBySource = new Map();
    const attributeBindingsByKey = new Map();
    const allExpressions = [
        ...Object.values(expressions),
        holdoutCoverage,
        vertexOffset,
        postLightingColor,
        ...(opticsLighting ? [opticsLighting.color, opticsLighting.lightingMix] : []),
        ...(subsurfaceLighting ? Object.values(subsurfaceLighting) : [])
    ].filter(Boolean);
    allExpressions.forEach((expression) => {
        expression.uniforms.forEach((uniform) => uniformsByName.set(uniform.name, uniform));
        (Array.isArray(expression.helpers) ? expression.helpers : [])
            .forEach((helper) => helpersByName.add(String(helper || '').trim()));
        (Array.isArray(expression.helperDeclarations) ? expression.helperDeclarations : [])
            .forEach((declaration) => {
                const text = String(declaration || '').trim();
                if (text) helperDeclarationsBySource.set(text, text);
            });
        (Array.isArray(expression.attributes) ? expression.attributes : [])
            .forEach((binding) => {
                if (!binding || !binding.attributeName || !binding.varyingName) return;
                attributeBindingsByKey.set(`${binding.attributeName}:${binding.varyingName}`, binding);
            });
    });
    const uniforms = [...uniformsByName.values()].sort((a, b) => a.name.localeCompare(b.name));
    const helpers = [...helpersByName].filter(Boolean).sort();
    const helperDeclarations = [...helperDeclarationsBySource.values()].sort();
    const attributeBindings = [...attributeBindingsByKey.values()].sort((a, b) => {
        const keyA = `${a.attributeName}:${a.varyingName}`;
        const keyB = `${b.attributeName}:${b.varyingName}`;
        return keyA.localeCompare(keyB);
    });
    const usesUv = uniforms.some((uniform) => uniform.type === 'sampler2D')
        || allExpressions.some(shaderGraphGpuExpressionUsesUv);
    const usesShadowMask = allExpressions.some((expression) => expression.code.includes('getShadowMask()'));
    const vertexProgram = vertexOffset ? {
        uniforms: mergeShaderGraphGpuUniforms(vertexOffset),
        attributeBindings: mergeShaderGraphGpuAttributes(vertexOffset),
        helpers: mergeShaderGraphGpuHelpers(vertexOffset),
        helperDeclarations: mergeShaderGraphGpuHelperDeclarations(vertexOffset),
        usesUv: shaderGraphGpuExpressionUsesUv(vertexOffset)
    } : null;
    const materialPatch = compiledGraph && compiledGraph.materialPatch ? compiledGraph.materialPatch : null;
    const renderState = materialPatch && materialPatch.renderState ? materialPatch.renderState : {};
    const surfaceMode = (compiledGraph && compiledGraph.surfaceInfo && compiledGraph.surfaceInfo.mode) || 'lit';
    const surfaceBlendMode = (compiledGraph && compiledGraph.surfaceInfo && compiledGraph.surfaceInfo.blendMode) || 'normal';
    const surfaceShadingModel = ['phong', 'lambert', 'toon'].includes(String(renderState.shadingModel || ''))
        ? String(renderState.shadingModel)
        : 'pbr';
    const phongSpecular = clamp01(renderState.phongSpecular, 0.5);
    const phongShininess = Math.max(1, Math.min(120, Number(renderState.phongShininess) || 30));
    const toonLightThreshold = clamp01(renderState.toonLightThreshold, 0.7);
    const signature = JSON.stringify({
        outputs: Object.entries(expressions).map(([key, expression]) => [key, expression.glslType, expression.code]),
        holdoutCoverage: holdoutCoverage?.code,
        vertexOffset: vertexOffset ? [vertexOffset.glslType, vertexOffset.code] : null,
        postLightingColor: postLightingColor
            ? [postLightingColor.glslType, postLightingColor.code]
            : null,
        opticsLighting: opticsLighting
            ? {
                color: [opticsLighting.color.glslType, opticsLighting.color.code],
                lightingMix: [opticsLighting.lightingMix.glslType, opticsLighting.lightingMix.code]
            }
            : null,
        subsurfaceLighting: subsurfaceLighting
            ? Object.fromEntries(Object.entries(subsurfaceLighting).map(([key, expression]) => [key, expression.code]))
            : null,
        uniforms: uniforms.map((uniform) => [uniform.name, uniform.type]),
        attributeBindings: attributeBindings.map((binding) => [
            binding.attributeName,
            binding.attributeType || 'vec4',
            binding.varyingName,
            binding.varyingType || binding.attributeType || 'vec4',
            binding.isVertexColor === true
        ]),
        helpers,
        helperDeclarations,
        usesUv,
        usesShadowMask,
        surfaceMode,
        surfaceBlendMode,
        surfaceShadingModel,
        phongSpecular,
        phongShininess,
        toonLightThreshold
    });

    const hasGpuExpressions = Object.keys(expressions).length > 0 || !!postLightingColor || !!vertexOffset || !!subsurfaceLighting || !!holdoutCoverage;

    return {
        supported: hasGpuExpressions,
        signature,
        expressions,
        holdoutCoverage,
        vertexOffset,
        vertexProgram,
        postLightingColor,
        uniforms,
        attributeBindings,
        helpers,
        helperDeclarations,
        opticsLighting,
        subsurfaceLighting,
        usesSampler: uniforms.some((uniform) => uniform.type === 'sampler2D'),
        usesUv,
        usesShadowMask,
        surfaceMode,
        surfaceBlendMode,
        surfaceShadingModel,
        phongSpecular,
        phongShininess,
        toonLightThreshold
    };
}

function createShaderGraphGpuUniformDeclarations(program) {
    return (program.uniforms || [])
        .filter((uniform) => uniform.type === 'float' || uniform.type === 'color3' || uniform.type === 'vec2' || uniform.type === 'vec3' || uniform.type === 'vec4Array8' || uniform.type === 'mat4' || uniform.type === 'sampler2D' || uniform.type === 'samplerCube')
        .map((uniform) => {
            if (uniform.type === 'color3') return `uniform vec3 ${uniform.name};`;
            if (uniform.type === 'vec2') return `uniform vec2 ${uniform.name};`;
            if (uniform.type === 'vec3') return `uniform vec3 ${uniform.name};`;
            if (uniform.type === 'vec4Array8') return `uniform vec4 ${uniform.name}[ ${MATERIAL_SHADER_GRAPH_VEC4_ARRAY8_LENGTH} ];`;
            if (uniform.type === 'mat4') return `uniform mat4 ${uniform.name};`;
            if (uniform.type === 'samplerCube') return `uniform samplerCube ${uniform.name};`;
            if (uniform.type === 'sampler2D') return `uniform sampler2D ${uniform.name};`;
            return `uniform float ${uniform.name};`;
        })
        .join('\n');
}

function createShaderGraphGpuHelperDeclarations(program) {
    const helpers = new Set(Array.isArray(program && program.helpers) ? program.helpers : []);
    const chunks = [];
    if (helpers.has('hueSaturation') || helpers.has('hsv')) {
        chunks.push(`
vec3 shaderGraphRgbToHsv( vec3 c ) {
    vec4 K = vec4( 0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0 );
    vec4 p = mix( vec4( c.bg, K.wz ), vec4( c.gb, K.xy ), step( c.b, c.g ) );
    vec4 q = mix( vec4( p.xyw, c.r ), vec4( c.r, p.yzx ), step( p.x, c.r ) );
    float d = q.x - min( q.w, q.y );
    float e = 1.0e-10;
    return vec3( abs( q.z + ( q.w - q.y ) / ( 6.0 * d + e ) ), d / ( q.x + e ), q.x );
}

vec3 shaderGraphHsvToRgb( vec3 c ) {
    vec3 p = abs( fract( c.xxx + vec3( 0.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 );
    return c.z * mix( vec3( 1.0 ), clamp( p - 1.0, 0.0, 1.0 ), c.y );
}
`);
    }
    if (helpers.has('hsl')) {
        chunks.push(`
vec3 shaderGraphRgbToHsl( vec3 c ) {
    float maxChannel = max( c.r, max( c.g, c.b ) );
    float minChannel = min( c.r, min( c.g, c.b ) );
    float delta = maxChannel - minChannel;
    float lightness = ( maxChannel + minChannel ) * 0.5;
    float saturation = delta <= 0.000001 ? 0.0 : delta / max( 0.000001, 1.0 - abs( 2.0 * lightness - 1.0 ) );
    float hue = 0.0;
    if ( delta > 0.000001 ) {
        if ( maxChannel == c.r ) hue = mod( ( c.g - c.b ) / delta, 6.0 );
        else if ( maxChannel == c.g ) hue = ( c.b - c.r ) / delta + 2.0;
        else hue = ( c.r - c.g ) / delta + 4.0;
        hue = fract( hue / 6.0 );
    }
    return vec3( hue, saturation, lightness );
}

vec3 shaderGraphHslToRgb( vec3 c ) {
    float hue = fract( c.x );
    float saturation = clamp( c.y, 0.0, 1.0 );
    float lightness = clamp( c.z, 0.0, 1.0 );
    float chroma = ( 1.0 - abs( 2.0 * lightness - 1.0 ) ) * saturation;
    float huePrime = hue * 6.0;
    float x = chroma * ( 1.0 - abs( mod( huePrime, 2.0 ) - 1.0 ) );
    vec3 rgb = vec3( 0.0 );
    if ( huePrime < 1.0 ) rgb = vec3( chroma, x, 0.0 );
    else if ( huePrime < 2.0 ) rgb = vec3( x, chroma, 0.0 );
    else if ( huePrime < 3.0 ) rgb = vec3( 0.0, chroma, x );
    else if ( huePrime < 4.0 ) rgb = vec3( 0.0, x, chroma );
    else if ( huePrime < 5.0 ) rgb = vec3( x, 0.0, chroma );
    else rgb = vec3( chroma, 0.0, x );
    return rgb + vec3( lightness - chroma * 0.5 );
}
`);
    }
    if (helpers.has('hueSaturation')) {
        chunks.push(`

vec3 shaderGraphHueSaturation( vec3 color, float hue, float saturation, float value, float factor ) {
    vec3 hsv = shaderGraphRgbToHsv( clamp( color, 0.0, 1.0 ) );
    hsv.x = fract( hsv.x + hue - 0.5 );
    hsv.y = max( hsv.y * saturation, 0.0 );
    hsv.z = max( hsv.z * value, 0.0 );
    return mix( color, shaderGraphHsvToRgb( hsv ), clamp( factor, 0.0, 1.0 ) );
}`);
    }
    if (helpers.has('brightnessContrast')) {
        chunks.push(`
vec3 shaderGraphBrightnessContrast( vec3 color, float brightness, float contrast ) {
    float contrastFactor = max( contrast + 1.0, 0.0 );
    return clamp( ( color - 0.5 ) * contrastFactor + 0.5 + brightness, 0.0, 1.0 );
}`);
    }
    if (helpers.has('proceduralNoise')) {
        chunks.push(`
float shaderGraphHash12( vec2 p ) {
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 443.8975, 397.2973, 491.1871 ) );
    p3 += dot( p3, p3.yzx + 19.19 );
    return fract( ( p3.x + p3.y ) * p3.z );
}

vec2 shaderGraphHash22( vec2 p ) {
    return vec2( shaderGraphHash12( p ), shaderGraphHash12( p + vec2( 37.17, 11.31 ) ) );
}

float shaderGraphValueNoise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    float a = shaderGraphHash12( i + vec2( 0.0, 0.0 ) );
    float b = shaderGraphHash12( i + vec2( 1.0, 0.0 ) );
    float c = shaderGraphHash12( i + vec2( 0.0, 1.0 ) );
    float d = shaderGraphHash12( i + vec2( 1.0, 1.0 ) );
    return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

float shaderGraphFbmNoise( vec2 p, float detail, float roughness ) {
    float value = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    float safeRoughness = clamp( roughness, 0.0, 1.0 );
    for ( int i = 0; i < ${MAX_SHADER_GRAPH_GPU_NOISE_OCTAVES}; i++ ) {
        if ( float( i ) >= clamp( detail, 1.0, ${formatGlslFloat(MAX_SHADER_GRAPH_GPU_NOISE_OCTAVES)} ) ) break;
        value += shaderGraphValueNoise( p ) * amplitude;
        total += amplitude;
        p *= 2.0;
        amplitude *= safeRoughness;
        if ( amplitude < 0.001 ) break;
    }
    return total <= 0.000001 ? 0.0 : clamp( value / total, 0.0, 1.0 );
}`);
    }
    if (helpers.has('proceduralNoise3D')) {
        chunks.push(`
float shaderGraphHash13( vec3 p ) {
    p = fract( p * vec3( 443.8975, 397.2973, 491.1871 ) );
    p += dot( p, p.yzx + 19.19 );
    return fract( ( p.x + p.y ) * p.z );
}

vec3 shaderGraphHash33( vec3 p ) {
    return vec3(
        shaderGraphHash13( p ),
        shaderGraphHash13( p + vec3( 37.17, 11.31, 23.53 ) ),
        shaderGraphHash13( p + vec3( 17.83, 47.77, 13.91 ) )
    );
}

vec3 shaderGraphMod289( vec3 x ) {
    return x - floor( x * ( 1.0 / 289.0 ) ) * 289.0;
}

vec4 shaderGraphMod289( vec4 x ) {
    return x - floor( x * ( 1.0 / 289.0 ) ) * 289.0;
}

vec4 shaderGraphPermute( vec4 x ) {
    return shaderGraphMod289( ( ( x * 34.0 ) + 10.0 ) * x );
}

vec4 shaderGraphTaylorInvSqrt( vec4 r ) {
    return 1.79284291400159 - 0.85373472095314 * r;
}

float shaderGraphSimplexNoise3D( vec3 position ) {
    const vec2 skew = vec2( 1.0 / 6.0, 1.0 / 3.0 );
    const vec4 basis = vec4( 0.0, 0.5, 1.0, 2.0 );
    vec3 cell = floor( position + dot( position, skew.yyy ) );
    vec3 corner0 = position - cell + dot( cell, skew.xxx );
    vec3 rank = step( corner0.yzx, corner0.xyz );
    vec3 inverseRank = 1.0 - rank;
    vec3 cornerOffset1 = min( rank.xyz, inverseRank.zxy );
    vec3 cornerOffset2 = max( rank.xyz, inverseRank.zxy );
    vec3 corner1 = corner0 - cornerOffset1 + skew.xxx;
    vec3 corner2 = corner0 - cornerOffset2 + skew.yyy;
    vec3 corner3 = corner0 - basis.yyy;

    cell = shaderGraphMod289( cell );
    vec4 permutation = shaderGraphPermute(
        shaderGraphPermute(
            shaderGraphPermute( cell.z + vec4( 0.0, cornerOffset1.z, cornerOffset2.z, 1.0 ) )
            + cell.y + vec4( 0.0, cornerOffset1.y, cornerOffset2.y, 1.0 )
        ) + cell.x + vec4( 0.0, cornerOffset1.x, cornerOffset2.x, 1.0 )
    );

    float gradientScale = 1.0 / 7.0;
    vec3 gradientBasis = gradientScale * basis.wyz - basis.xzx;
    vec4 gradientIndex = permutation - 49.0 * floor( permutation * gradientBasis.z * gradientBasis.z );
    vec4 gradientXIndex = floor( gradientIndex * gradientBasis.z );
    vec4 gradientYIndex = floor( gradientIndex - 7.0 * gradientXIndex );
    vec4 gradientX = gradientXIndex * gradientBasis.x + gradientBasis.yyyy;
    vec4 gradientY = gradientYIndex * gradientBasis.x + gradientBasis.yyyy;
    vec4 gradientHeight = 1.0 - abs( gradientX ) - abs( gradientY );
    vec4 gradientPair0 = vec4( gradientX.xy, gradientY.xy );
    vec4 gradientPair1 = vec4( gradientX.zw, gradientY.zw );
    vec4 gradientSign0 = floor( gradientPair0 ) * 2.0 + 1.0;
    vec4 gradientSign1 = floor( gradientPair1 ) * 2.0 + 1.0;
    vec4 gradientMask = -step( gradientHeight, vec4( 0.0 ) );
    vec4 gradientAdjusted0 = gradientPair0.xzyw + gradientSign0.xzyw * gradientMask.xxyy;
    vec4 gradientAdjusted1 = gradientPair1.xzyw + gradientSign1.xzyw * gradientMask.zzww;
    vec3 gradient0 = vec3( gradientAdjusted0.xy, gradientHeight.x );
    vec3 gradient1 = vec3( gradientAdjusted0.zw, gradientHeight.y );
    vec3 gradient2 = vec3( gradientAdjusted1.xy, gradientHeight.z );
    vec3 gradient3 = vec3( gradientAdjusted1.zw, gradientHeight.w );
    vec4 normalization = shaderGraphTaylorInvSqrt( vec4(
        dot( gradient0, gradient0 ),
        dot( gradient1, gradient1 ),
        dot( gradient2, gradient2 ),
        dot( gradient3, gradient3 )
    ) );
    gradient0 *= normalization.x;
    gradient1 *= normalization.y;
    gradient2 *= normalization.z;
    gradient3 *= normalization.w;

    vec4 influence = max( 0.6 - vec4(
        dot( corner0, corner0 ),
        dot( corner1, corner1 ),
        dot( corner2, corner2 ),
        dot( corner3, corner3 )
    ), 0.0 );
    influence *= influence;
    return 42.0 * dot( influence * influence, vec4(
        dot( gradient0, corner0 ),
        dot( gradient1, corner1 ),
        dot( gradient2, corner2 ),
        dot( gradient3, corner3 )
    ) );
}

float shaderGraphFbmNoise3D( vec3 p, float detail, float roughness ) {
    float value = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    float safeRoughness = clamp( roughness, 0.0, 1.0 );
    const mat3 octaveRotation = mat3(
         0.00,  0.80,  0.60,
        -0.80,  0.36, -0.48,
        -0.60, -0.48,  0.64
    );
    for ( int i = 0; i < ${MAX_SHADER_GRAPH_GPU_NOISE_OCTAVES}; i++ ) {
        if ( float( i ) >= clamp( detail, 1.0, ${formatGlslFloat(MAX_SHADER_GRAPH_GPU_NOISE_OCTAVES)} ) ) break;
        float octaveNoise = shaderGraphSimplexNoise3D( p ) * 0.5 + 0.5;
        value += clamp( octaveNoise, 0.0, 1.0 ) * amplitude;
        total += amplitude;
        p = octaveRotation * p * 2.03 + vec3( 17.13, 9.71, 13.57 );
        amplitude *= safeRoughness;
        if ( amplitude < 0.001 ) break;
    }
    return total <= 0.000001 ? 0.0 : clamp( value / total, 0.0, 1.0 );
}`);
    }
    if (helpers.has('proceduralVoronoi')) {
        chunks.push(`
float shaderGraphVoronoiDistance( vec2 p, float randomness, float smoothness ) {
    vec2 cell = floor( p );
    vec2 local = fract( p );
    float minDistance = 8.0;
    for ( int y = -1; y <= 1; y++ ) {
        for ( int x = -1; x <= 1; x++ ) {
            vec2 neighbor = vec2( float( x ), float( y ) );
            vec2 point = neighbor + mix( vec2( 0.5 ), shaderGraphHash22( cell + neighbor ), randomness ) - local;
            float distanceToPoint = length( point );
            if ( smoothness > 0.000001 ) {
                float h = clamp( 0.5 + 0.5 * ( minDistance - distanceToPoint ) / smoothness, 0.0, 1.0 );
                minDistance = mix( minDistance, distanceToPoint, h ) - smoothness * h * ( 1.0 - h );
            } else {
                minDistance = min( minDistance, distanceToPoint );
            }
        }
    }
    return clamp( minDistance, 0.0, 1.0 );
}
`);
    }
    if (helpers.has('proceduralVoronoi3D')) {
        chunks.push(`
float shaderGraphVoronoiDistance3D( vec3 p, float randomness, float smoothness ) {
    vec3 cell = floor( p );
    vec3 local = fract( p );
    float minDistance = 8.0;
    for ( int z = -1; z <= 1; z++ ) {
        for ( int y = -1; y <= 1; y++ ) {
            for ( int x = -1; x <= 1; x++ ) {
                vec3 neighbor = vec3( float( x ), float( y ), float( z ) );
                vec3 point = neighbor + mix( vec3( 0.5 ), shaderGraphHash33( cell + neighbor ), randomness ) - local;
                float distanceToPoint = length( point );
                if ( smoothness > 0.000001 ) {
                    float h = clamp( 0.5 + 0.5 * ( minDistance - distanceToPoint ) / smoothness, 0.0, 1.0 );
                    minDistance = mix( minDistance, distanceToPoint, h ) - smoothness * h * ( 1.0 - h );
                } else {
                    minDistance = min( minDistance, distanceToPoint );
                }
            }
        }
    }
    return clamp( minDistance, 0.0, 1.0 );
}`);
    }
    if (helpers.has('proceduralBrick')) {
        chunks.push(`
float shaderGraphBrickFactor( vec2 p, float mortarSize ) {
    vec2 row = vec2( p.x + step( 1.0, mod( floor( p.y ), 2.0 ) ) * 0.5, p.y );
    vec2 brickUv = fract( row );
    float mortar = step( brickUv.x, mortarSize ) + step( 1.0 - mortarSize, brickUv.x) + step( brickUv.y, mortarSize ) + step( 1.0 - mortarSize, brickUv.y );
    return 1.0 - clamp( mortar, 0.0, 1.0 );
}`);
    }
    (Array.isArray(program && program.helperDeclarations) ? program.helperDeclarations : [])
        .forEach((declaration) => {
            const text = String(declaration || '').trim();
            if (text) chunks.push(text);
        });
    return chunks.join('\n');
}

function injectAfterInclude(fragmentShader, includeName, code) {
    const token = `#include <${includeName}>`;
    if (!fragmentShader.includes(token)) return fragmentShader;
    return fragmentShader.replace(token, `${token}\n${code}`);
}

function injectMaterialShaderGraphGpuGeometryProgram(shader, program) {
    if (!shader || !shader.vertexShader || !shaderGraphGpuProgramUsesHelper(program, 'geometryData')) return false;
    const declarations = createShaderGraphGpuGeometryVaryingDeclarations(program);
    if (declarations && !shader.vertexShader.includes('__MATERIAL_SHADER_GRAPH_GPU_GEOMETRY__')) {
        shader.vertexShader = `#define __MATERIAL_SHADER_GRAPH_GPU_GEOMETRY__\n${declarations}\n${shader.vertexShader}`;
    }
    if (declarations && !shader.fragmentShader.includes('__MATERIAL_SHADER_GRAPH_GPU_GEOMETRY__')) {
        shader.fragmentShader = `#define __MATERIAL_SHADER_GRAPH_GPU_GEOMETRY__\n${declarations}\n${shader.fragmentShader}`;
    }
    const hasProjectedPosition = shader.vertexShader.includes('#include <project_vertex>');
    shader.vertexShader = injectAfterInclude(
        shader.vertexShader,
        hasProjectedPosition ? 'project_vertex' : 'begin_vertex',
        hasProjectedPosition
            ? `vShaderGraphLocalPosition = transformed;
vec4 shaderGraphWorldPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
shaderGraphWorldPosition = batchingMatrix * shaderGraphWorldPosition;
#endif
#ifdef USE_INSTANCING
shaderGraphWorldPosition = instanceMatrix * shaderGraphWorldPosition;
#endif
shaderGraphWorldPosition = modelMatrix * shaderGraphWorldPosition;
vShaderGraphWorldPosition = shaderGraphWorldPosition.xyz;
vShaderGraphViewPosition = mvPosition.xyz;
vShaderGraphClipPosition = gl_Position;`
            : `vShaderGraphLocalPosition = transformed;
vec4 shaderGraphWorldPosition = modelMatrix * vec4( transformed, 1.0 );
vShaderGraphWorldPosition = shaderGraphWorldPosition.xyz;
vec4 shaderGraphViewPosition = modelViewMatrix * vec4( transformed, 1.0 );
vShaderGraphViewPosition = shaderGraphViewPosition.xyz;
vShaderGraphClipPosition = projectionMatrix * shaderGraphViewPosition;`
    );
    const hasTransformedNormal = shader.vertexShader.includes('#include <defaultnormal_vertex>');
    shader.vertexShader = injectAfterInclude(
        shader.vertexShader,
        hasTransformedNormal ? 'defaultnormal_vertex' : 'beginnormal_vertex',
        hasTransformedNormal
            ? `vShaderGraphLocalNormal = normalize( objectNormal );
vShaderGraphViewNormal = normalize( transformedNormal );
vShaderGraphWorldNormal = normalize( inverseTransformDirection( vShaderGraphViewNormal, viewMatrix ) );
#ifdef USE_TANGENT
vShaderGraphWorldTangent = normalize( inverseTransformDirection( transformedTangent, viewMatrix ) );
#else
vec3 shaderGraphFallbackTangent = normalize(
    abs( vShaderGraphWorldNormal.y ) < 0.999
        ? cross( vec3( 0.0, 1.0, 0.0 ), vShaderGraphWorldNormal )
        : cross( vec3( 1.0, 0.0, 0.0 ), vShaderGraphWorldNormal )
);
vShaderGraphWorldTangent = shaderGraphFallbackTangent;
#endif`
            : `vShaderGraphLocalNormal = normalize( objectNormal );
vShaderGraphWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
vShaderGraphViewNormal = normalize( normalMatrix * objectNormal );
#ifdef USE_TANGENT
vShaderGraphWorldTangent = normalize( mat3( modelMatrix ) * objectTangent.xyz );
#else
vec3 shaderGraphFallbackTangent = normalize(
    abs( vShaderGraphWorldNormal.y ) < 0.999
        ? cross( vec3( 0.0, 1.0, 0.0 ), vShaderGraphWorldNormal )
        : cross( vec3( 1.0, 0.0, 0.0 ), vShaderGraphWorldNormal )
);
vShaderGraphWorldTangent = shaderGraphFallbackTangent;
#endif`
    );
    return true;
}

function injectMaterialShaderGraphGpuAttributeProgram(shader, program) {
    if (!shader || !shader.vertexShader || !shader.fragmentShader) return false;
    const declarations = createShaderGraphGpuAttributeDeclarations(program);
    if (!declarations.vertex && !declarations.fragment && !declarations.assignments) return false;
    if (declarations.vertex && !shader.vertexShader.includes('__MATERIAL_SHADER_GRAPH_GPU_ATTRIBUTES__')) {
        shader.vertexShader = `#define __MATERIAL_SHADER_GRAPH_GPU_ATTRIBUTES__\n${declarations.vertex}\n${shader.vertexShader}`;
    }
    if (declarations.fragment && !shader.fragmentShader.includes('__MATERIAL_SHADER_GRAPH_GPU_ATTRIBUTES__')) {
        shader.fragmentShader = `#define __MATERIAL_SHADER_GRAPH_GPU_ATTRIBUTES__\n${declarations.fragment}\n${shader.fragmentShader}`;
    }
    if (declarations.assignments) {
        shader.vertexShader = injectAfterInclude(
            shader.vertexShader,
            'begin_vertex',
            declarations.assignments
        );
    }
    return true;
}

function injectMaterialShaderGraphGpuVertexOffsetProgram(shader, program) {
    const vertexOffset = program && program.vertexOffset;
    const vertexProgram = program && program.vertexProgram;
    if (!shader || !shader.vertexShader || !vertexOffset || vertexOffset.glslType !== 'vec3' || !vertexProgram) return false;

    const declarations = [
        createShaderGraphGpuUniformDeclarations(vertexProgram),
        createShaderGraphGpuHelperDeclarations(vertexProgram)
    ].filter(Boolean).join('\n');
    if (declarations && !shader.vertexShader.includes('__MATERIAL_SHADER_GRAPH_GPU_VERTEX__')) {
        shader.vertexShader = `#define __MATERIAL_SHADER_GRAPH_GPU_VERTEX__\n${declarations}\n${shader.vertexShader}`;
    }

    const mappingPositionCode = shaderGraphGpuProgramUsesHelper(vertexProgram, 'objectTransformMappingVertex') ? `
vec4 shaderGraphMappingWorldPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
shaderGraphMappingWorldPosition = batchingMatrix * shaderGraphMappingWorldPosition;
#endif
#ifdef USE_INSTANCING
shaderGraphMappingWorldPosition = instanceMatrix * shaderGraphMappingWorldPosition;
#endif
shaderGraphMappingWorldPosition = modelMatrix * shaderGraphMappingWorldPosition;
` : '';
    const maskNormalCode = shaderGraphGpuProgramUsesHelper(vertexProgram, 'triplanarMaskVertex')
        ? shader.vertexShader.includes('#include <normal_vertex>')
            ? 'vec3 shaderGraphTriplanarWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );'
            : `
mat3 shaderGraphTriplanarModel = mat3( modelMatrix );
#ifdef USE_BATCHING
shaderGraphTriplanarModel *= mat3( batchingMatrix );
#endif
#ifdef USE_INSTANCING
shaderGraphTriplanarModel *= mat3( instanceMatrix );
#endif
vec3 shaderGraphTriplanarWorldNormal = transpose( inverse( shaderGraphTriplanarModel ) ) * normal;
`
        : '';
    const displacementCode = `vec4 shaderGraphWindOrigin = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_BATCHING
shaderGraphWindOrigin = batchingMatrix * shaderGraphWindOrigin;
#endif
#ifdef USE_INSTANCING
shaderGraphWindOrigin = instanceMatrix * shaderGraphWindOrigin;
#endif
shaderGraphWindOrigin = modelMatrix * shaderGraphWindOrigin;
float shaderGraphWindObjectPhase = dot( shaderGraphWindOrigin.xyz, vec3( 0.1031, 0.11369, 0.13787 ) ) * 6.28318530718;
${mappingPositionCode}
${maskNormalCode}
transformed += ${vertexOffset.code};`;
    const patched = injectAfterInclude(shader.vertexShader, 'begin_vertex', displacementCode);
    if (patched === shader.vertexShader) return false;
    shader.vertexShader = patched;
    return true;
}

function injectMaterialShaderGraphGpuProgram(shader, program, THREERef = null, options = {}) {
    if (!shader || !program || !program.supported) return false;
    shader.uniforms = shader.uniforms || {};
    program.uniforms.forEach((uniform) => {
        shader.uniforms[uniform.name] = {
            value: createShaderGraphGpuUniformValue(uniform, THREERef, options)
        };
    });

    const declarations = [
        createShaderGraphGpuUniformDeclarations(program),
        createShaderGraphGpuHelperDeclarations(program)
    ].filter(Boolean).join('\n');
    if (declarations && !shader.fragmentShader.includes('__MATERIAL_SHADER_GRAPH_GPU__')) {
        shader.fragmentShader = `#define __MATERIAL_SHADER_GRAPH_GPU__\n${declarations}\n${shader.fragmentShader}`;
    }
    if (program.usesShadowMask && !shader.fragmentShader.includes('#include <shadowmask_pars_fragment>')) {
        const shadowMapPars = '#include <shadowmap_pars_fragment>';
        shader.fragmentShader = shader.fragmentShader.includes(shadowMapPars)
            ? shader.fragmentShader.replace(shadowMapPars, `${shadowMapPars}\n#include <shadowmask_pars_fragment>`)
            : `float getShadowMask() { return 1.0; }\n${shader.fragmentShader}`;
    }
    injectMaterialShaderGraphGpuGeometryProgram(shader, program);
    injectMaterialShaderGraphGpuAttributeProgram(shader, program);
    injectMaterialShaderGraphGpuVertexOffsetProgram(shader, program);

    if (program.holdoutCoverage) {
        shader.fragmentShader = `uniform bool ${HOLDOUT_DEPTH_UNIFORM};\n${shader.fragmentShader}`;
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader, 'logdepthbuf_fragment', createHoldoutFragmentMask(program.holdoutCoverage.code)
        );
    }

    const baseColor = program.expressions.baseColor;
    if (baseColor && baseColor.glslType === 'vec3') {
        if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
            shader.fragmentShader = injectAfterInclude(
                shader.fragmentShader,
                'normal_fragment_maps',
                `diffuseColor.rgb = ${baseColor.code};`
            );
        } else {
            shader.fragmentShader = shader.fragmentShader.replace(
                'vec4 diffuseColor = vec4( diffuse, opacity );',
                `vec4 diffuseColor = vec4( ${baseColor.code}, opacity );`
            );
        }
    }

    const normal = program.expressions.normal;
    if (normal && normal.glslType === 'vec3') {
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader,
            'normal_fragment_maps',
            `normal = ${normal.code};`
        );
    }

    const roughness = program.expressions.roughness;
    if (roughness && roughness.glslType === 'float') {
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader,
            'roughnessmap_fragment',
            `roughnessFactor = clamp( ${roughness.code}, 0.0, 1.0 );`
        );
    }

    const metalness = program.expressions.metalness;
    if (metalness && metalness.glslType === 'float') {
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader,
            'metalnessmap_fragment',
            `metalnessFactor = clamp( ${metalness.code}, 0.0, 1.0 );`
        );
    }

    const emissive = program.expressions.emissive;
    if (emissive && emissive.glslType === 'vec3') {
        shader.fragmentShader = shader.fragmentShader.replace(
            'vec3 totalEmissiveRadiance = emissive;',
            `vec3 totalEmissiveRadiance = ${emissive.code};`
        );
    }

    const alpha = program.expressions.alpha;
    if (alpha && alpha.glslType === 'float') {
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader,
            'alphamap_fragment',
            `diffuseColor.a = clamp( ${alpha.code}, 0.0, 1.0 );`
        );
    }

    const ao = program.expressions.ao;
    if (ao && ao.glslType === 'float') {
        shader.fragmentShader = injectAfterInclude(
            shader.fragmentShader,
            'aomap_fragment',
            `float shaderGraphAoFactor = clamp( ${ao.code}, 0.0, 1.0 );
reflectedLight.indirectDiffuse *= shaderGraphAoFactor;
reflectedLight.indirectSpecular *= shaderGraphAoFactor;`
        );
    }

    const opticsLighting = program.opticsLighting;
    if (
        opticsLighting
        && opticsLighting.color && opticsLighting.color.glslType === 'vec3'
        && opticsLighting.lightingMix && opticsLighting.lightingMix.glslType === 'float'
    ) {
        const opticsLightingCode = `float shaderGraphOpticsLightingMix = clamp( ${opticsLighting.lightingMix.code}, 0.0, 1.0 );
outgoingLight = mix( outgoingLight, ${opticsLighting.color.code}, shaderGraphOpticsLightingMix );`;
        if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `${opticsLightingCode}
#include <opaque_fragment>`
            );
        } else if (shader.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                `${opticsLightingCode}
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`
            );
        }
    }

    const subsurfaceLighting = program.subsurfaceLighting;
    if (
        subsurfaceLighting
        && subsurfaceLighting.color && subsurfaceLighting.color.glslType === 'vec3'
        && subsurfaceLighting.thickness && subsurfaceLighting.thickness.glslType === 'float'
        && subsurfaceLighting.strength && subsurfaceLighting.strength.glslType === 'float'
        && subsurfaceLighting.viewDependency && subsurfaceLighting.viewDependency.glslType === 'float'
        && subsurfaceLighting.edgeStrength && subsurfaceLighting.edgeStrength.glslType === 'float'
        && subsurfaceLighting.edgePower && subsurfaceLighting.edgePower.glslType === 'float'
        && shader.fragmentShader.includes('#include <lights_fragment_begin>')
    ) {
        const lightsFragmentToken = '#include <lights_fragment_begin>';
        const subsurfaceDirectLightHook = `vec3 shaderGraphSubsurfaceLight = vec3( 0.0 );
float shaderGraphSubsurfaceViewDependency = clamp( ${subsurfaceLighting.viewDependency.code}, 0.0, 1.0 );
float shaderGraphSubsurfaceEdgeStrength = clamp( ${subsurfaceLighting.edgeStrength.code}, 0.0, 1.0 );
float shaderGraphSubsurfaceEdgePower = max( ${subsurfaceLighting.edgePower.code}, 0.0001 );
vec3 shaderGraphSubsurfaceViewDir = ( isOrthographic ) ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
float shaderGraphSubsurfaceEdgeMask = pow( max( 1.0 - abs( dot( normalize( normal ), shaderGraphSubsurfaceViewDir ) ), 0.0 ), shaderGraphSubsurfaceEdgePower );
float shaderGraphSubsurfaceEdgeWeight = mix( 1.0, shaderGraphSubsurfaceEdgeMask, shaderGraphSubsurfaceEdgeStrength );
#undef RE_Direct
#define RE_Direct( directLightArg, geometryPositionArg, geometryNormalArg, geometryViewDirArg, geometryClearcoatNormalArg, materialArg, reflectedLightArg ) RE_Direct_Physical( directLightArg, geometryPositionArg, geometryNormalArg, geometryViewDirArg, geometryClearcoatNormalArg, materialArg, reflectedLightArg ); shaderGraphSubsurfaceLight += directLightArg.color * mix( max( -dot( geometryNormalArg, directLightArg.direction ), 0.0 ), max( dot( geometryViewDirArg, -directLightArg.direction ), 0.0 ), shaderGraphSubsurfaceViewDependency ) * shaderGraphSubsurfaceEdgeWeight
${lightsFragmentToken}
#undef RE_Direct
#define RE_Direct RE_Direct_Physical`;
        shader.fragmentShader = shader.fragmentShader.replace(lightsFragmentToken, subsurfaceDirectLightHook);

        const subsurfaceLightingCode = `float shaderGraphSubsurfaceAmount = max( ${subsurfaceLighting.thickness.code}, 0.0 ) * max( ${subsurfaceLighting.strength.code}, 0.0 );
outgoingLight += diffuseColor.rgb * max( ${subsurfaceLighting.color.code}, vec3( 0.0 ) )
    * shaderGraphSubsurfaceLight * shaderGraphSubsurfaceAmount;`;
        if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `${subsurfaceLightingCode}
#include <opaque_fragment>`
            );
        } else if (shader.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                `${subsurfaceLightingCode}
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`
            );
        }
    }

    const postLightingColor = program.postLightingColor;
    if (postLightingColor && postLightingColor.glslType === 'vec3') {
        const postLightingCode = `vec3 shaderGraphShadedColor = outgoingLight;
outgoingLight = ${postLightingColor.code};`;
        if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `${postLightingCode}
#include <opaque_fragment>`
            );
        } else if (shader.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                `${postLightingCode}
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`
            );
        }
    }

    if (program.surfaceMode === 'unlit' && !postLightingColor && !(options.material && options.material.isMeshBasicMaterial)) {
        if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `gl_FragColor = vec4( diffuseColor.rgb + totalEmissiveRadiance, diffuseColor.a );
#ifdef OPAQUE
gl_FragColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
gl_FragColor.a *= material.transmissionAlpha;
#endif`
            );
        } else if (shader.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                'gl_FragColor = vec4( diffuseColor.rgb + totalEmissiveRadiance, diffuseColor.a );'
            );
        } else if (shader.fragmentShader.includes('gl_FragColor = diffuseColor;')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'gl_FragColor = diffuseColor;',
                'gl_FragColor = vec4( diffuseColor.rgb + totalEmissiveRadiance, diffuseColor.a );'
            );
        }
    }

    return true;
}

function updateCompiledShaderGraphGpuUniforms(material, program, THREERef = null, options = {}) {
    if (!material || !program) return false;
    const shaders = [
        material.userData && material.userData._compiledShaderGraphGpuShader,
        material.customDepthMaterial && material.customDepthMaterial.userData && material.customDepthMaterial.userData._compiledShaderGraphGpuShader,
        material.customDistanceMaterial && material.customDistanceMaterial.userData && material.customDistanceMaterial.userData._compiledShaderGraphGpuShader
    ].filter((shader, index, all) => shader && shader.uniforms && all.indexOf(shader) === index);
    if (shaders.length === 0) return false;
    program.uniforms.forEach((uniform) => {
        const value = createShaderGraphGpuUniformValue(uniform, THREERef, { ...options, material });
        shaders.forEach((shader) => {
            if (!shader.uniforms[uniform.name]) shader.uniforms[uniform.name] = { value };
            else shader.uniforms[uniform.name].value = value;
        });
    });
    const shader = shaders[0];

    const backend = material && material.userData && material.userData._shaderGraphGpuBackend;
    const renderer = backend && backend.renderer;
    if (renderer && typeof renderer.properties === 'object') {
        const materialProps = renderer.properties.get(material);
        if (materialProps && materialProps.uniforms) {
            program.uniforms.forEach((uniform) => {
                if (materialProps.uniforms[uniform.name]) {
                    materialProps.uniforms[uniform.name].value = shader.uniforms[uniform.name].value;
                } else {
                    materialProps.uniforms[uniform.name] = { value: shader.uniforms[uniform.name].value };
                }
            });
        }
    }

    return true;
}

function hashShaderGraphStringToUnitFloat(value) {
    const input = String(value || '');
    let hash = 2166136261;
    for (let index = 0; index < input.length; index += 1) {
        hash ^= input.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return ((hash >>> 0) % 1000000) / 999999;
}

function resolveShaderGraphObjectInfoContextId(object) {
    if (!object) return '';
    const gameObject = object.userData && object.userData.gameObject;
    if (gameObject && gameObject.uuid) return String(gameObject.uuid);
    if (object.userData && object.userData._EDGERuntimeOwner) return String(object.userData._EDGERuntimeOwner);
    if (object.uuid) return String(object.uuid);
    if (object.name) return String(object.name);
    return '';
}

function resolveShaderGraphObjectInfoColor(object) {
    if (!object) return parseColorValue('#ffffff');
    const candidates = [
        object.userData && object.userData.objectColor,
        object.userData && object.userData.color,
        object.userData && object.userData.tintColor,
        object.userData && object.userData.gameObject && object.userData.gameObject.userData && object.userData.gameObject.userData.color
    ];
    for (let index = 0; index < candidates.length; index += 1) {
        const parsed = parseColorValue(candidates[index], null);
        if (parsed) return parsed;
    }
    return parseColorValue('#ffffff');
}

function setShaderGraphProgramUniformValue(material, shader, uniformName, nextValue, renderer = null, programHandle = null, uniformType = '') {
    if (shader && shader.uniforms) {
        if (!shader.uniforms[uniformName]) shader.uniforms[uniformName] = { value: nextValue };
        else shader.uniforms[uniformName].value = nextValue;
    }
    if (renderer && typeof renderer.getContext === 'function' && programHandle && typeof programHandle.getUniforms === 'function') {
        const textures = renderer.textures || renderer._textures || null;
        const isSamplerUniform = uniformType === 'sampler2D' || uniformType === 'samplerCube';
        if (!isSamplerUniform || textures) {
            programHandle.getUniforms().setValue(renderer.getContext(), uniformName, nextValue, textures || undefined);
        }
    } else if (renderer && renderer.properties && typeof renderer.properties.get === 'function') {
        const materialProperties = renderer.properties.get(material);
        if (materialProperties && materialProperties.uniforms) {
            if (!materialProperties.uniforms[uniformName]) materialProperties.uniforms[uniformName] = { value: nextValue };
            else materialProperties.uniforms[uniformName].value = nextValue;
        }
    }
}

export function updateMaterialShaderGraphObjectTransformUniforms(material, engine, renderer, programHandle, THREERef) {
    if (!material?.userData) return;
    const shadowSource = MATERIAL_SHADER_GRAPH_SHADOW_SOURCE_MATERIALS.get(material);
    const sourceMaterial = shadowSource || material;
    const program = sourceMaterial.userData._shaderGraphGpuBackend?.program;
    const uniforms = shadowSource ? program?.vertexProgram?.uniforms : program?.uniforms;
    const nodes = sourceMaterial.userData.shaderGraph?.nodes;
    if (!uniforms || !nodes) return;
    const shader = material.userData._compiledShaderGraphGpuShader;
    for (const uniform of uniforms) {
        if (uniform.shaderGraphSource !== 'objectTransformMapping') continue;
        const node = nodes.find((entry) => entry?.id === uniform.nodeId);
        const value = getShaderObjectTransformMatrix(engine, node);
        const matrix = createShaderGraphGpuUniformValue({ ...uniform, value }, THREERef);
        setShaderGraphProgramUniformValue(material, shader, uniform.name, matrix, renderer, programHandle, uniform.type);
    }
}

export function updateMaterialShaderGraphObjectInfoUniforms(material, object = null, camera = null, group = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const objectInfoUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'objectInfo');
    if (objectInfoUniforms.length === 0) return false;

    const THREERef = options.THREE || null;
    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const objectId = resolveShaderGraphObjectInfoContextId(object);
    const objectRandom = hashShaderGraphStringToUnitFloat(objectId || 'object');
    const materialIndex = Number(group && group.materialIndex);
    const resolvedMaterialIndex = Number.isFinite(materialIndex)
        ? materialIndex
        : Math.max(0, Number(material.userData && material.userData._EDGERuntimeSlotIndex) || 0);
    const objectLocation = (
        object && object.matrixWorld && object.matrixWorld.elements && object.matrixWorld.elements.length >= 16
    )
        ? [Number(object.matrixWorld.elements[12]) || 0, Number(object.matrixWorld.elements[13]) || 0, Number(object.matrixWorld.elements[14]) || 0]
        : [0, 0, 0];
    const objectColor = resolveShaderGraphObjectInfoColor(object);
    const valuesByKey = {
        location: THREERef && typeof THREERef.Vector3 === 'function'
            ? new THREERef.Vector3(objectLocation[0], objectLocation[1], objectLocation[2])
            : { x: objectLocation[0], y: objectLocation[1], z: objectLocation[2] },
        color: THREERef && typeof THREERef.Color === 'function'
            ? new THREERef.Color(objectColor.r, objectColor.g, objectColor.b)
            : { r: objectColor.r, g: objectColor.g, b: objectColor.b },
        objectIndex: objectRandom,
        materialIndex: resolvedMaterialIndex,
        random: objectRandom
    };

    objectInfoUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });

    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphCameraDataUniforms(material, camera = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const cameraDataUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'cameraData');
    if (cameraDataUniforms.length === 0) return false;

    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const cameraNear = camera ? camera.near : undefined;
    const cameraFar = camera ? camera.far : undefined;
    const near = Math.max(0, Number.isFinite(Number(cameraNear)) ? Number(cameraNear) : 0.1);
    const far = Math.max(
        Number.isFinite(Number(cameraFar)) ? Number(cameraFar) : 1000,
        (Number.isFinite(near) ? near : 0) + 0.0001
    );
    const valuesByKey = {
        near: Number.isFinite(near) ? near : 0.1,
        far: Number.isFinite(far) ? far : 1000
    };

    cameraDataUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });

    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphMeshDepthUniforms(material, object = null, camera = null, renderer = null, programHandle = null) {
    const graphProgram = material?.userData?._shaderGraphGpuBackend?.program;
    const uniforms = graphProgram?.uniforms?.filter((uniform) => uniform?.shaderGraphSource === 'meshDepth');
    if (!uniforms?.length) return false;

    const bounds = getMeshDepthViewBounds(object, camera);
    const near = bounds?.near ?? 0;
    const far = bounds?.far ?? 1;
    const shader = material.userData._compiledShaderGraphGpuShader || null;
    for (const uniform of uniforms) {
        const value = uniform.key === 'objectNear' ? near : uniform.key === 'objectFar' ? far : undefined;
        if (value !== undefined) setShaderGraphProgramUniformValue(material, shader, uniform.name, value, renderer, programHandle, uniform.type);
    }
    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphVectorTransformUniforms(material, object = null, camera = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const vectorTransformUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'vectorTransform');
    if (vectorTransformUniforms.length === 0) return false;

    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const runtimeContext = { object, camera };
    const valuesByKey = {
        objectInverseMatrix: invertMatrix4Elements(getShaderGraphRuntimeObjectMatrixElements(runtimeContext)),
        viewInverseMatrix: getShaderGraphRuntimeCameraWorldMatrixElements(runtimeContext)
    };

    vectorTransformUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        setShaderGraphProgramUniformValue(
            material,
            shader,
            uniform.name,
            createShaderGraphGpuUniformValue({ ...uniform, value: nextValue }, options.THREE || null, { ...options, material }),
            renderer,
            programHandle,
            uniform.type
        );
    });

    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphOpticsUniforms(material, object = null, camera = null, group = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const opticsUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'optics');
    if (opticsUniforms.length === 0) return false;

    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const engine = options.engine || null;
    const globalUniforms = engine && engine.globalUniforms ? engine.globalUniforms : null;
    const sceneCaptureRuntime = object && object.userData ? object.userData._layerOpticsSceneCaptureRuntime : null;
    const planarRuntime = object && object.userData ? object.userData._layerOpticsPlanarCaptureRuntime : null;
    const valuesByKey = {
        environmentMap: engine && typeof engine._getLayerEnvironmentTexture === 'function'
            ? engine._getLayerEnvironmentTexture()
            : null,
        environmentAvailable: engine && typeof engine._getLayerEnvironmentTexture === 'function' && engine._getLayerEnvironmentTexture() ? 1 : 0,
        environmentFallback: engine && typeof engine._getLayerEnvironmentFallbackColor === 'function'
            ? engine._getLayerEnvironmentFallbackColor()
            : (options.THREE && typeof options.THREE.Color === 'function' ? new options.THREE.Color(0.2, 0.2, 0.2) : { r: 0.2, g: 0.2, b: 0.2 }),
        sceneCaptureMap: sceneCaptureRuntime ? sceneCaptureRuntime.renderTarget && sceneCaptureRuntime.renderTarget.texture : null,
        sceneCaptureAvailable: sceneCaptureRuntime && sceneCaptureRuntime.hasCapture ? 1 : 0,
        planarReflectionMap: planarRuntime ? planarRuntime.renderTarget && planarRuntime.renderTarget.texture : null,
        planarReflectionAvailable: planarRuntime && planarRuntime.hasCapture ? 1 : 0,
        planarReflectionMatrix: planarRuntime ? planarRuntime.textureMatrix : (options.THREE && typeof options.THREE.Matrix4 === 'function' ? new options.THREE.Matrix4() : createIdentityMatrix4Elements()),
        sceneColor: globalUniforms && globalUniforms.uLayerSceneColor ? globalUniforms.uLayerSceneColor.value : null,
        sceneColorAvailable: globalUniforms && globalUniforms.uLayerSceneColorAvailable ? Number(globalUniforms.uLayerSceneColorAvailable.value) || 0 : 0,
        sceneColorSize: globalUniforms && globalUniforms.uLayerSceneColorSize ? globalUniforms.uLayerSceneColorSize.value : (options.THREE && typeof options.THREE.Vector2 === 'function' ? new options.THREE.Vector2(1, 1) : { x: 1, y: 1 })
    };

    opticsUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });

    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphZDepthUniforms(material, object = null, camera = null, group = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const zDepthUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'zDepth');
    if (zDepthUniforms.length === 0) return false;

    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const engine = options.engine || null;
    const globalUniforms = engine && engine.globalUniforms ? engine.globalUniforms : null;
    const valuesByKey = {
        sceneDepth: globalUniforms && globalUniforms.uLayerSceneDepth ? globalUniforms.uLayerSceneDepth.value : null,
        sceneDepthAvailable: globalUniforms && globalUniforms.uLayerSceneDepthAvailable ? Number(globalUniforms.uLayerSceneDepthAvailable.value) || 0 : 0,
        sceneDepthSize: globalUniforms && globalUniforms.uLayerSceneDepthSize
            ? globalUniforms.uLayerSceneDepthSize.value
            : (options.THREE && typeof options.THREE.Vector2 === 'function' ? new options.THREE.Vector2(1, 1) : { x: 1, y: 1 }),
        cameraNear: globalUniforms && globalUniforms.uLayerSceneCameraNear ? Number(globalUniforms.uLayerSceneCameraNear.value) || 0.1 : 0.1,
        cameraFar: globalUniforms && globalUniforms.uLayerSceneCameraFar ? Number(globalUniforms.uLayerSceneCameraFar.value) || 1000 : 1000,
        perspective: globalUniforms && globalUniforms.uLayerSceneDepthPerspective ? Number(globalUniforms.uLayerSceneDepthPerspective.value) || 0 : (camera && camera.isPerspectiveCamera ? 1 : 0)
    };

    zDepthUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });

    material.uniformsNeedUpdate = true;
    return true;
}

export function updateMaterialShaderGraphTimeUniforms(material, elapsedTime = 0, deltaTime = 1 / 60, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const timeUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'time');
    if (timeUniforms.length === 0) return false;

    const shaders = [
        material.userData._compiledShaderGraphGpuShader || null,
        material.customDepthMaterial && material.customDepthMaterial.userData && material.customDepthMaterial.userData._compiledShaderGraphGpuShader,
        material.customDistanceMaterial && material.customDistanceMaterial.userData && material.customDistanceMaterial.userData._compiledShaderGraphGpuShader
    ].filter((shader, index, all) => shader && all.indexOf(shader) === index);
    const safeElapsedTime = Number.isFinite(Number(elapsedTime))
        ? Number(elapsedTime)
        : ((typeof performance !== 'undefined' && performance && typeof performance.now === 'function') ? performance.now() / 1000 : 0);
    const safeDeltaTime = Number.isFinite(Number(deltaTime)) ? Number(deltaTime) : (1 / 60);
    material.userData._shaderGraphWaterRippleTime = safeElapsedTime;
    const valuesByKey = {
        time: safeElapsedTime,
        deltaTime: safeDeltaTime
    };

    timeUniforms.forEach((uniform) => {
        const nextValue = valuesByKey[uniform.key];
        if (nextValue === undefined) return;
        shaders.forEach((shader, index) => {
            setShaderGraphProgramUniformValue(
                material,
                shader,
                uniform.name,
                nextValue,
                index === 0 ? renderer : null,
                index === 0 ? programHandle : null,
                uniform.type
            );
        });
    });

    material.uniformsNeedUpdate = true;
    return true;
}

function getMaterialShaderGraphRuntimeGraph(material) {
    return material && material.userData && material.userData.shaderGraph;
}

function getMaterialShaderGraphRuntimeNode(material, nodeId) {
    const graph = getMaterialShaderGraphRuntimeGraph(material);
    return (graph && Array.isArray(graph.nodes) ? graph.nodes : []).find((node) => (
        node && String(node.id || '') === String(nodeId || '')
    )) || null;
}

function getMaterialShaderGraphObjectDataLimit(node) {
    const requested = Math.round(Number(node && node.maxObjects) || 4);
    if (requested <= 1) return 1;
    return requested <= 4 ? 4 : 8;
}

function getMaterialShaderGraphObjectDataQueryKey(node) {
    const source = String(node && node.source || 'Tag').trim().toLowerCase();
    const query = source === 'object'
        ? String(node && node.object || '').trim()
        : String(node && node.tag || '').trim();
    return `${source}:${query.toLowerCase()}:${getMaterialShaderGraphObjectDataLimit(node)}`;
}

function resolveMaterialShaderGraphObjectDataTargets(engine, node, elapsedTime = 0) {
    if (!engine || !node || !Array.isArray(engine.gameObjects)) return [];
    const source = String(node.source || 'Tag').trim().toLowerCase();
    const query = source === 'object'
        ? String(node.object || '').trim()
        : String(node.tag || '').trim();
    if (!query) return [];

    const stamp = Number.isFinite(Number(elapsedTime)) ? Number(elapsedTime) : 0;
    let cache = MATERIAL_SHADER_GRAPH_OBJECT_DATA_CACHE_BY_ENGINE.get(engine);
    if (!cache || cache.stamp !== stamp || cache.objectCount !== engine.gameObjects.length) {
        cache = { stamp, objectCount: engine.gameObjects.length, queries: new Map() };
        MATERIAL_SHADER_GRAPH_OBJECT_DATA_CACHE_BY_ENGINE.set(engine, cache);
    }
    const queryKey = getMaterialShaderGraphObjectDataQueryKey(node);
    if (cache.queries.has(queryKey)) return cache.queries.get(queryKey);

    const normalizedQuery = query.toLowerCase();
    const limit = getMaterialShaderGraphObjectDataLimit(node);
    const matches = [];
    for (let index = 0; index < engine.gameObjects.length && matches.length < limit; index += 1) {
        const target = engine.gameObjects[index];
        if (!target || target.enabled === false || !target.mesh) continue;
        let matched = false;
        if (source === 'object') {
            matched = String(target.uuid || '') === query
                || String(target.name || '').trim().toLowerCase() === normalizedQuery;
        } else {
            matched = Array.isArray(target.tags) && target.tags.some((tag) => (
                String(tag || '').trim().toLowerCase() === normalizedQuery
            ));
        }
        if (matched) matches.push(target);
    }
    cache.queries.set(queryKey, matches);
    return matches;
}

function resolveMaterialShaderGraphRuntimeObjectDataValues(node, runtimeContext = null) {
    const context = runtimeContext && typeof runtimeContext === 'object' ? runtimeContext : {};
    const overrides = context.objectDataValuesByNodeId;
    const nodeId = String(node && node.id || '');
    const override = overrides instanceof Map
        ? overrides.get(nodeId)
        : (overrides && typeof overrides === 'object' ? overrides[nodeId] : null);
    if (override) return override;

    const targets = resolveMaterialShaderGraphObjectDataTargets(context.engine, node, context.elapsedTime);
    const target = targets[0] || null;
    const transform = getMaterialShaderGraphObjectDataTransformValues(target, node, context.THREE || null);
    const velocity = target ? (getMaterialShaderGraphPhysicsVelocityArray(target) || [0, 0, 0]) : [0, 0, 0];
    return {
        Position: transform.position,
        Rotation: transform.rotation,
        Velocity: velocity,
        Speed: Math.hypot(velocity[0], velocity[1], velocity[2]),
        Scale: target ? getMaterialShaderGraphWorldScaleArray(target) : [1, 1, 1],
        Radius: target ? getMaterialShaderGraphObjectRadius(target, node, context.THREE || null) : 0,
        Count: targets.length,
        Objects: targets.length
    };
}

function getMaterialShaderGraphObjectRoot(object) {
    return object && object.mesh ? object.mesh : object;
}

function getMaterialShaderGraphObjectDataTransformRoot(object, node) {
    let root = getMaterialShaderGraphObjectRoot(object);
    const boneName = String(node?.source || '').trim().toLowerCase() === 'object'
        ? String(node?.bone || '').trim() : '';
    if (root && boneName) {
        let bone = null;
        const collect = (entry) => {
            if (!bone && entry?.isBone && entry.name === boneName) bone = entry;
            if (!bone && Array.isArray(entry?.skeleton?.bones)) {
                bone = entry.skeleton.bones.find((candidate) => candidate?.isBone && candidate.name === boneName) || null;
            }
        };
        if (typeof root.traverse === 'function') root.traverse(collect);
        else collect(root);
        root = bone;
    }
    return root;
}

function getMaterialShaderGraphObjectDataTransformValues(object, node, THREERef = null) {
    const root = getMaterialShaderGraphObjectDataTransformRoot(object, node);
    if (!root) return { position: [0, 0, 0], rotation: [0, 0, 0] };
    if (node?.local === true) {
        const position = root.position;
        const rotation = root.rotation;
        return {
            position: [Number(position?.x) || 0, Number(position?.y) || 0, Number(position?.z) || 0],
            rotation: [Number(rotation?.x) || 0, Number(rotation?.y) || 0, Number(rotation?.z) || 0]
        };
    }
    root.updateWorldMatrix?.(true, false);
    return {
        position: getMaterialShaderGraphWorldPositionArray(root),
        rotation: getMaterialShaderGraphWorldRotationArray(root, THREERef)
    };
}

function getMaterialShaderGraphWorldPositionArray(object) {
    const root = getMaterialShaderGraphObjectRoot(object);
    const elements = root && root.matrixWorld && root.matrixWorld.elements;
    if (elements && elements.length >= 16) {
        return [Number(elements[12]) || 0, Number(elements[13]) || 0, Number(elements[14]) || 0];
    }
    const position = root && root.position;
    return [Number(position && position.x) || 0, Number(position && position.y) || 0, Number(position && position.z) || 0];
}

function getMaterialShaderGraphWorldRotationArray(object, THREERef = null) {
    const root = getMaterialShaderGraphObjectRoot(object);
    if (!root) return [0, 0, 0];
    const QuaternionType = THREERef?.Quaternion || root.quaternion?.constructor;
    const EulerType = THREERef?.Euler || root.rotation?.constructor;
    if (typeof QuaternionType === 'function' && typeof EulerType === 'function'
        && typeof EulerType.prototype?.setFromQuaternion === 'function'
        && typeof root.getWorldQuaternion === 'function') {
        const quaternion = root.getWorldQuaternion(new QuaternionType());
        const euler = new EulerType().setFromQuaternion(quaternion, 'XYZ');
        return [euler.x, euler.y, euler.z];
    }
    const rotation = root.rotation;
    return [Number(rotation && rotation.x) || 0, Number(rotation && rotation.y) || 0, Number(rotation && rotation.z) || 0];
}

function getMaterialShaderGraphRelativeRotationArray(target, owner, THREERef = null) {
    const targetRoot = getMaterialShaderGraphObjectRoot(target);
    const ownerRoot = getMaterialShaderGraphObjectRoot(owner);
    if (!targetRoot) return [0, 0, 0];
    if (!ownerRoot) return getMaterialShaderGraphWorldRotationArray(targetRoot, THREERef);
    const QuaternionType = THREERef?.Quaternion || targetRoot.quaternion?.constructor;
    const EulerType = THREERef?.Euler || targetRoot.rotation?.constructor;
    if (typeof QuaternionType === 'function' && typeof EulerType === 'function'
        && typeof targetRoot.getWorldQuaternion === 'function'
        && typeof ownerRoot.getWorldQuaternion === 'function') {
        const targetQuaternion = targetRoot.getWorldQuaternion(new QuaternionType());
        const ownerQuaternion = ownerRoot.getWorldQuaternion(new QuaternionType());
        const relativeQuaternion = ownerQuaternion.invert().multiply(targetQuaternion);
        const euler = new EulerType().setFromQuaternion(relativeQuaternion, 'XYZ');
        return [euler.x, euler.y, euler.z];
    }
    const targetRotation = getMaterialShaderGraphWorldRotationArray(targetRoot, THREERef);
    const ownerRotation = getMaterialShaderGraphWorldRotationArray(ownerRoot, THREERef);
    return targetRotation.map((angle, index) => angle - ownerRotation[index]);
}

function getMaterialShaderGraphWorldScaleArray(object) {
    const root = getMaterialShaderGraphObjectRoot(object);
    const elements = root && root.matrixWorld && root.matrixWorld.elements;
    if (elements && elements.length >= 16) {
        return [
            Math.hypot(Number(elements[0]) || 0, Number(elements[1]) || 0, Number(elements[2]) || 0),
            Math.hypot(Number(elements[4]) || 0, Number(elements[5]) || 0, Number(elements[6]) || 0),
            Math.hypot(Number(elements[8]) || 0, Number(elements[9]) || 0, Number(elements[10]) || 0)
        ];
    }
    const scale = root && root.scale;
    return [Number(scale && scale.x) || 1, Number(scale && scale.y) || 1, Number(scale && scale.z) || 1];
}

function getMaterialShaderGraphObjectRadius(object, sourceNode, THREERef = null) {
    const baseRadius = Math.max(0, Number(sourceNode && sourceNode.radius) || 0);
    const radiusMode = String(sourceNode && sourceNode.radiusMode || 'Bounds').trim().toLowerCase();
    if (radiusMode === 'fixed') return baseRadius;

    const worldScale = getMaterialShaderGraphWorldScaleArray(object);
    const maxWorldScale = Math.max(Math.abs(worldScale[0]), Math.abs(worldScale[1]), Math.abs(worldScale[2]), 0.000001);
    if (radiusMode === 'object scale') return baseRadius * maxWorldScale;

    const root = getMaterialShaderGraphObjectRoot(object);
    if (!root || (typeof root !== 'object' && typeof root !== 'function')) return baseRadius * maxWorldScale;
    let cached = MATERIAL_SHADER_GRAPH_OBJECT_RADIUS_CACHE.get(root);
    if (!cached) {
        let localRadius = null;
        if (THREERef && typeof THREERef.Box3 === 'function' && typeof THREERef.Sphere === 'function') {
            try {
                const bounds = new THREERef.Box3().setFromObject(root);
                if (!bounds.isEmpty()) {
                    const sphere = bounds.getBoundingSphere(new THREERef.Sphere());
                    if (Number.isFinite(sphere.radius) && sphere.radius > 0.000001) {
                        localRadius = sphere.radius / maxWorldScale;
                    }
                }
            } catch (_error) {
                localRadius = null;
            }
        }
        if (!Number.isFinite(localRadius)) return baseRadius * maxWorldScale;
        cached = { localRadius: Math.max(0, localRadius) };
        MATERIAL_SHADER_GRAPH_OBJECT_RADIUS_CACHE.set(root, cached);
    }
    return cached.localRadius * maxWorldScale;
}

function getMaterialShaderGraphPhysicsVelocityArray(object) {
    const body = object && object.body;
    if (!body || typeof body.linvel !== 'function') return null;
    try {
        const velocity = body.linvel();
        if (!velocity) return null;
        return [Number(velocity.x) || 0, Number(velocity.y) || 0, Number(velocity.z) || 0];
    } catch (_error) {
        return null;
    }
}

function getMaterialShaderGraphTrackedVelocity(object, position, elapsedTime, trackers) {
    const physicsVelocity = getMaterialShaderGraphPhysicsVelocityArray(object);
    const objectId = String(object && object.uuid || object && object.name || 'object');
    const previous = trackers[objectId] || null;
    let velocity = physicsVelocity || [0, 0, 0];
    if (!physicsVelocity && previous) {
        const delta = Number(elapsedTime) - Number(previous.time);
        if (delta > 0.000001) {
            velocity = [
                (position[0] - previous.position[0]) / delta,
                (position[1] - previous.position[1]) / delta,
                (position[2] - previous.position[2]) / delta
            ];
        }
    }
    trackers[objectId] = { position: [...position], time: elapsedTime };
    return velocity;
}

export function updateMaterialShaderGraphObjectDataUniforms(material, object = null, camera = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const dataUniforms = graphProgram.uniforms.filter((uniform) => uniform && (
        uniform.shaderGraphSource === 'objectData'
        || uniform.shaderGraphSource === 'flipbookOwnerRotation'
        || uniform.shaderGraphSource === 'flipbookRelativeRotation'
    ));
    if (dataUniforms.length === 0) return false;

    const elapsedTime = Number.isFinite(Number(options.elapsedTime))
        ? Number(options.elapsedTime)
        : (Number(material.userData._shaderGraphWaterRippleTime) || 0);
    const state = material.userData._shaderGraphObjectDataState || { nodes: {} };
    material.userData._shaderGraphObjectDataState = state;
    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const valuesByNodeId = new Map();

    dataUniforms.forEach((uniform) => {
        if (uniform.shaderGraphSource === 'flipbookRelativeRotation') {
            const sourceNode = getMaterialShaderGraphRuntimeNode(material, uniform.shaderGraphTargetNodeId);
            const target = sourceNode
                ? resolveMaterialShaderGraphObjectDataTargets(options.engine, sourceNode, elapsedTime)[0]
                : null;
            const referenceNode = uniform.shaderGraphReferenceNodeId
                ? getMaterialShaderGraphRuntimeNode(material, uniform.shaderGraphReferenceNodeId)
                : null;
            const reference = referenceNode
                ? resolveMaterialShaderGraphObjectDataTargets(options.engine, referenceNode, elapsedTime)[0]
                : object;
            const targetRoot = sourceNode ? getMaterialShaderGraphObjectDataTransformRoot(target, sourceNode) : null;
            const referenceRoot = referenceNode
                ? getMaterialShaderGraphObjectDataTransformRoot(reference, referenceNode)
                : reference;
            const rotation = getMaterialShaderGraphRelativeRotationArray(targetRoot, referenceRoot, options.THREE || null);
            const nextValue = createShaderGraphGpuUniformValue(
                { ...uniform, value: rotation },
                options.THREE || null,
                { ...options, material, object }
            );
            setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
            return;
        }
        if (uniform.shaderGraphSource === 'flipbookOwnerRotation') {
            const rotation = getMaterialShaderGraphWorldRotationArray(object, options.THREE || null);
            const nextValue = createShaderGraphGpuUniformValue(
                { ...uniform, value: rotation },
                options.THREE || null,
                { ...options, material, object }
            );
            setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
            return;
        }
        const sourceNode = getMaterialShaderGraphRuntimeNode(material, uniform.nodeId);
        if (!sourceNode || normalizeShaderNodeType(sourceNode.type) !== 'getObjectData') return;
        const nodeId = String(sourceNode.id || 'object-data');
        let valuesBySocket = valuesByNodeId.get(nodeId);
        if (!valuesBySocket) {
            const targets = resolveMaterialShaderGraphObjectDataTargets(options.engine, sourceNode, elapsedTime);
            const target = targets[0] || null;
            const nodeState = state.nodes[nodeId] || { trackers: {} };
            const position = target ? getMaterialShaderGraphWorldPositionArray(target) : [0, 0, 0];
            const transform = getMaterialShaderGraphObjectDataTransformValues(target, sourceNode, options.THREE || null);
            const velocity = target ? getMaterialShaderGraphTrackedVelocity(target, position, elapsedTime, nodeState.trackers) : [0, 0, 0];
            valuesBySocket = {
                Position: transform.position,
                Rotation: transform.rotation,
                Velocity: velocity,
                Speed: Math.hypot(velocity[0], velocity[1], velocity[2]),
                Scale: target ? getMaterialShaderGraphWorldScaleArray(target) : [1, 1, 1],
                Radius: target ? getMaterialShaderGraphObjectRadius(target, sourceNode, options.THREE || null) : 0,
                Count: targets.length,
                Objects: targets.length
            };
            state.nodes[nodeId] = nodeState;
            valuesByNodeId.set(nodeId, valuesBySocket);
        }
        const rawValue = valuesBySocket[uniform.shaderGraphSocket] ?? valuesBySocket[uniform.key];
        if (rawValue === undefined) return;
        const nextValue = createShaderGraphGpuUniformValue(
            { ...uniform, value: rawValue },
            options.THREE || null,
            { ...options, material, object }
        );
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });

    material.uniformsNeedUpdate = true;
    return true;
}

function getMaterialShaderGraphWaterRippleNodes(material) {
    const graph = material && material.userData && material.userData.shaderGraph;
    return (graph && Array.isArray(graph.nodes) ? graph.nodes : []).filter((node) => (
        node && normalizeShaderNodeType(node.type) === 'waterRipple'
    ));
}

function getMaterialShaderGraphWaterRippleState(material, create = false) {
    if (!material) return null;
    material.userData = material.userData || {};
    let state = material.userData._shaderGraphWaterRippleState;
    if (!state && create) {
        state = { nodes: {} };
        material.userData._shaderGraphWaterRippleState = state;
    }
    if (state && (!state.nodes || typeof state.nodes !== 'object')) state.nodes = {};
    return state || null;
}

function createMaterialShaderGraphRuntimeEvaluationContext(graph, runtimeContext = {}) {
    return {
        graph,
        nodesById: new Map((Array.isArray(graph && graph.nodes) ? graph.nodes : []).map((node) => [node && node.id, node])),
        links: Array.isArray(graph && graph.links) ? graph.links : [],
        stack: [],
        cache: new Map(),
        dependenciesByKey: new Map(),
        dependencyFrames: [],
        outputDependencies: {},
        diagnostics: [],
        runtimeContext: { ...runtimeContext }
    };
}

function getMaterialShaderGraphWaterRippleLinkedInputKeys(material, node) {
    const graph = getMaterialShaderGraphRuntimeGraph(material);
    if (!graph || !Array.isArray(graph.links)) return new Set();
    const nodeId = String(node && node.id || '');
    return new Set(graph.links
        .filter((link) => link && String(link.to || '') === nodeId)
        .map((link) => String(link.toSocket || '')));
}

function getMaterialShaderGraphWaterRippleDataCapacity(material, node) {
    const linkedInputs = getMaterialShaderGraphWaterRippleLinkedInputKeys(material, node);
    return linkedInputs.has('Total Limit')
        ? MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES
        : getMaterialShaderGraphWaterRippleTotalLimit(node);
}

function getMaterialShaderGraphWaterRippleRuntimeScalar(result, fallback) {
    if (result && result.kind === 'vector') {
        const vector = getVectorResultValue(result, [0, 0, 0]);
        return Math.hypot(vector[0], vector[1], vector[2]);
    }
    const scalar = coerceShaderGraphResult(result, 'float');
    return getFloatResultValue(scalar, fallback);
}

function evaluateMaterialShaderGraphWaterRippleInputs(material, node, runtimeContext = {}) {
    const values = {};
    const graph = getMaterialShaderGraphRuntimeGraph(material);
    const linkedInputs = getMaterialShaderGraphWaterRippleLinkedInputKeys(material, node);
    let context = null;
    MATERIAL_SHADER_GRAPH_WATER_RIPPLE_SCALAR_INPUTS.forEach((spec) => {
        const configured = Number(node && node[spec.key]);
        const fallback = Number.isFinite(configured) ? configured : spec.fallback;
        let value = fallback;
        if (linkedInputs.has(spec.socket) && graph) {
            context = context || createMaterialShaderGraphRuntimeEvaluationContext(graph, runtimeContext);
            const runtimeNode = context.nodesById.get(node && node.id) || node;
            const linkedResult = getLinkedInputValue(context, runtimeNode, spec.socket, makeFloatResult(fallback, fallback));
            value = getMaterialShaderGraphWaterRippleRuntimeScalar(linkedResult, fallback);
        }
        value = Math.max(spec.min, value);
        if (Number.isFinite(spec.max)) value = Math.min(spec.max, value);
        if (spec.integer) value = Math.round(value);
        values[spec.key] = value;
    });
    return values;
}

function normalizeMaterialShaderGraphWaterRipplePosition(position) {
    if (Array.isArray(position)) {
        return [Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0];
    }
    if (position && typeof position === 'object') {
        return [Number(position.x) || 0, Number(position.y) || 0, Number(position.z) || 0];
    }
    return [0, 0, 0];
}

function getMaterialShaderGraphWaterRippleEndTime(ripple) {
    if (!ripple) return -Infinity;
    const speed = Math.max(Number(ripple.speed) || 0, 0.0001);
    return Number(ripple.startTime)
        + Math.max(Number(ripple.radius) || 0, 0.0001) / speed
        + Math.max(Number(ripple.fadeOutDuration) || 0, 0.0001);
}

function getMaterialShaderGraphWaterRippleCameraPosition(camera) {
    const elements = camera && camera.matrixWorld && camera.matrixWorld.elements;
    if (elements && elements.length >= 16) {
        return [Number(elements[12]) || 0, Number(elements[13]) || 0, Number(elements[14]) || 0];
    }
    const position = camera && camera.position;
    return [Number(position && position.x) || 0, Number(position && position.y) || 0, Number(position && position.z) || 0];
}

function trimMaterialShaderGraphWaterRippleHistory(nodeState, node, currentTime, camera = null) {
    if (!nodeState) return false;
    const source = Array.isArray(nodeState.ripples) ? nodeState.ripples : [];
    const safeTime = Number(currentTime);
    let ripples = Number.isFinite(safeTime)
        ? source.filter((ripple) => getMaterialShaderGraphWaterRippleEndTime(ripple) > safeTime)
        : [...source];
    const configuredLimit = Number(nodeState.effectiveTotalLimit);
    const totalLimit = Number.isFinite(configuredLimit)
        ? Math.max(1, Math.min(MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, Math.round(configuredLimit)))
        : getMaterialShaderGraphWaterRippleTotalLimit(node);
    if (ripples.length > totalLimit) {
        const cameraPosition = getMaterialShaderGraphWaterRippleCameraPosition(camera);
        const keep = new Set(ripples
            .map((ripple) => ({
                ripple,
                distanceSquared: getMaterialShaderGraphDistanceSquared(
                    normalizeMaterialShaderGraphWaterRipplePosition(ripple.position),
                    cameraPosition
                )
            }))
            .sort((a, b) => a.distanceSquared - b.distanceSquared)
            .slice(0, totalLimit)
            .map((entry) => entry.ripple));
        ripples = ripples.filter((ripple) => keep.has(ripple));
    }
    const changed = ripples.length !== source.length || ripples.some((ripple, index) => ripple !== source[index]);
    if (changed) {
        nodeState.ripples = ripples;
        nodeState.uniformsDirty = true;
    }
    return changed;
}

function appendMaterialShaderGraphWaterRipple(state, node, position, options = {}, fallbackStartTime = 0) {
    const nodeId = String(node && node.id || 'water-ripple');
    const nodeState = state.nodes[nodeId] || { ripples: [] };
    const ripples = Array.isArray(nodeState.ripples) ? nodeState.ripples : [];
    const finiteOption = (key, fallback, minimum) => {
        const requested = Number(options && options[key]);
        const configured = Number(node && node[key]);
        const value = Number.isFinite(requested) ? requested : (Number.isFinite(configured) ? configured : fallback);
        return Math.max(minimum, value);
    };
    const requestedStartTime = Number(options && options.startTime);
    const ripple = {
        position: normalizeMaterialShaderGraphWaterRipplePosition(position),
        startTime: Number.isFinite(requestedStartTime) ? requestedStartTime : fallbackStartTime,
        radius: finiteOption('radius', 3, 0.0001),
        strength: finiteOption('strength', 0.25, 0),
        frequency: finiteOption('frequency', 2, 0.0001),
        speed: finiteOption('speed', 2, 0.0001),
        falloff: finiteOption('falloff', 2, 0.0001),
        fadeInDuration: finiteOption('fadeInDuration', 0.08, 0.0001),
        fadeOutDuration: finiteOption('fadeOutDuration', 1, 0.0001)
    };
    ripples.push(ripple);
    nodeState.ripples = ripples;
    trimMaterialShaderGraphWaterRippleHistory(nodeState, node, ripple.startTime, options.camera || null);
    nodeState.uniformsDirty = true;
    state.nodes[nodeId] = nodeState;
    return nodeState;
}

function getMaterialShaderGraphWaterRippleObjectDataNode(material, rippleNode) {
    const graph = getMaterialShaderGraphRuntimeGraph(material);
    if (!graph || !Array.isArray(graph.links)) return null;
    const link = graph.links.find((entry) => (
        entry
        && String(entry.to || '') === String(rippleNode && rippleNode.id || '')
        && String(entry.toSocket || '') === 'Objects'
    ));
    if (!link) return null;
    const sourceNode = getMaterialShaderGraphRuntimeNode(material, link.from);
    return sourceNode && normalizeShaderNodeType(sourceNode.type) === 'getObjectData' ? sourceNode : null;
}

function getMaterialShaderGraphRenderOwner(object) {
    let current = object;
    while (current) {
        if (current.userData && current.userData.gameObject) return current.userData.gameObject;
        current = current.parent || null;
    }
    return null;
}

function normalizeMaterialShaderGraphDirection(direction, fallback = [0, 1, 0]) {
    const length = Math.hypot(direction[0], direction[1], direction[2]);
    if (length <= 0.000001) return [...fallback];
    return [direction[0] / length, direction[1] / length, direction[2] / length];
}

function getMaterialShaderGraphWaterSurfaceNormal(object, axisName) {
    const axis = String(axisName || 'World Y').trim().toLowerCase();
    if (axis === 'world x') return [1, 0, 0];
    if (axis === 'world z') return [0, 0, 1];
    if (axis === 'world y') return [0, 1, 0];

    const elements = object && object.matrixWorld && object.matrixWorld.elements;
    if (!elements || elements.length < 16) {
        if (axis === 'local x') return [1, 0, 0];
        if (axis === 'local z') return [0, 0, 1];
        return [0, 1, 0];
    }
    const offset = axis === 'local x' ? 0 : (axis === 'local z' ? 8 : 4);
    return normalizeMaterialShaderGraphDirection([
        Number(elements[offset]) || 0,
        Number(elements[offset + 1]) || 0,
        Number(elements[offset + 2]) || 0
    ]);
}

function dotMaterialShaderGraphVector3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function projectMaterialShaderGraphPointToPlane(position, planeOrigin, planeNormal) {
    const offset = [
        position[0] - planeOrigin[0],
        position[1] - planeOrigin[1],
        position[2] - planeOrigin[2]
    ];
    const distance = dotMaterialShaderGraphVector3(offset, planeNormal);
    return {
        distance,
        position: [
            position[0] - planeNormal[0] * distance,
            position[1] - planeNormal[1] * distance,
            position[2] - planeNormal[2] * distance
        ]
    };
}

function getMaterialShaderGraphDistanceSquared(a, b) {
    const x = a[0] - b[0];
    const y = a[1] - b[1];
    const z = a[2] - b[2];
    return x * x + y * y + z * z;
}

function updateMaterialShaderGraphAutomaticWaterRipples(material, renderObject, options, state) {
    const engine = options.engine || null;
    if (!engine || !renderObject) return false;
    const elapsedTime = Number.isFinite(Number(options.elapsedTime))
        ? Number(options.elapsedTime)
        : (Number(material.userData._shaderGraphWaterRippleTime) || 0);
    const surfacePosition = getMaterialShaderGraphWorldPositionArray(renderObject);
    const surfaceOwner = getMaterialShaderGraphRenderOwner(renderObject);
    const surfaceKey = String(renderObject.uuid || surfaceOwner && surfaceOwner.uuid || 'water-surface');
    let emitted = false;

    getMaterialShaderGraphWaterRippleNodes(material).forEach((rippleNode) => {
        const sourceNode = getMaterialShaderGraphWaterRippleObjectDataNode(material, rippleNode);
        if (!sourceNode) return;
        const nodeId = String(rippleNode.id || 'water-ripple');
        const nodeState = state.nodes[nodeId] || { ripples: [] };
        nodeState.autoSurfaces = nodeState.autoSurfaces || {};
        state.nodes[nodeId] = nodeState;
        const surfaceState = nodeState.autoSurfaces[surfaceKey] || { objects: {}, lastEvaluationTime: null };
        if (surfaceState.lastEvaluationTime === elapsedTime) return;
        surfaceState.lastEvaluationTime = elapsedTime;

        const surfaceNormal = getMaterialShaderGraphWaterSurfaceNormal(renderObject, rippleNode.surfaceAxis);
        const targets = resolveMaterialShaderGraphObjectDataTargets(engine, sourceNode, elapsedTime);
        const activeTargetIds = new Set();

        targets.forEach((target, targetIndex) => {
            if (!target || target === surfaceOwner || (surfaceOwner && target.uuid && target.uuid === surfaceOwner.uuid)) return;
            const targetId = String(target.uuid || target.name || targetIndex);
            activeTargetIds.add(targetId);
            const targetPosition = getMaterialShaderGraphWorldPositionArray(target);
            const objectRadius = getMaterialShaderGraphObjectRadius(target, sourceNode, options.THREE || null);
            const projected = projectMaterialShaderGraphPointToPlane(targetPosition, surfacePosition, surfaceNormal);
            const previous = surfaceState.objects[targetId] || null;
            let targetVelocity = getMaterialShaderGraphPhysicsVelocityArray(target);
            if (!targetVelocity && previous) {
                const delta = elapsedTime - Number(previous.time);
                targetVelocity = delta > 0.000001
                    ? [
                        (targetPosition[0] - previous.position[0]) / delta,
                        (targetPosition[1] - previous.position[1]) / delta,
                        (targetPosition[2] - previous.position[2]) / delta
                    ]
                    : [0, 0, 0];
            }
            targetVelocity = targetVelocity || [0, 0, 0];
            const targetSpeed = Math.hypot(targetVelocity[0], targetVelocity[1], targetVelocity[2]);
            const targetTransform = getMaterialShaderGraphObjectDataTransformValues(target, sourceNode, options.THREE || null);
            const objectDataValuesByNodeId = new Map([[
                String(sourceNode.id || ''),
                {
                    Objects: targets.length,
                    Count: targets.length,
                    Position: targetTransform.position,
                    Rotation: targetTransform.rotation,
                    Velocity: targetVelocity,
                    Speed: targetSpeed,
                    Scale: getMaterialShaderGraphWorldScaleArray(target),
                    Radius: objectRadius
                }
            ]]);
            const runtimeInputs = evaluateMaterialShaderGraphWaterRippleInputs(material, rippleNode, {
                ...options,
                engine,
                material,
                object: target,
                camera: options.camera || null,
                elapsedTime,
                objectDataValuesByNodeId
            });
            nodeState.effectiveTotalLimit = runtimeInputs.totalLimit;
            nodeState.effectiveInputsTime = elapsedTime;
            const contactDistance = runtimeInputs.contactDistance;
            const movementThreshold = runtimeInputs.movementThreshold;
            const emissionEnabled = runtimeInputs.emitFrequency > 0.000001;
            const emitInterval = emissionEnabled ? (1 / runtimeInputs.emitFrequency) : Infinity;
            const sizeInfluence = runtimeInputs.sizeInfluence;
            const nearSurface = Math.abs(projected.distance) <= objectRadius + contactDistance;
            const crossedSurface = !!(
                previous
                && previous.distance !== 0
                && projected.distance !== 0
                && Math.sign(previous.distance) !== Math.sign(projected.distance)
            );
            const enteredSurface = nearSurface && !(previous && previous.nearSurface);
            const movedEnough = !!(
                nearSurface
                && previous
                && previous.lastImpactPosition
                && getMaterialShaderGraphDistanceSquared(projected.position, previous.lastImpactPosition) >= movementThreshold * movementThreshold
            );
            const intervalReady = !previous || elapsedTime - Number(previous.lastImpactTime || 0) >= emitInterval;
            let impactPosition = projected.position;

            if (crossedSurface && previous) {
                const denominator = previous.distance - projected.distance;
                const amount = Math.abs(denominator) > 0.000001
                    ? Math.max(0, Math.min(1, previous.distance / denominator))
                    : 1;
                impactPosition = [
                    previous.position[0] + (targetPosition[0] - previous.position[0]) * amount,
                    previous.position[1] + (targetPosition[1] - previous.position[1]) * amount,
                    previous.position[2] + (targetPosition[2] - previous.position[2]) * amount
                ];
                impactPosition = projectMaterialShaderGraphPointToPlane(impactPosition, surfacePosition, surfaceNormal).position;
            }

            const shouldEmit = emissionEnabled && (crossedSurface || enteredSurface || (movedEnough && intervalReady));
            const tracker = {
                position: targetPosition,
                time: elapsedTime,
                distance: projected.distance,
                nearSurface,
                lastImpactTime: previous ? previous.lastImpactTime : -Infinity,
                lastImpactPosition: previous ? previous.lastImpactPosition : null
            };
            if (shouldEmit) {
                appendMaterialShaderGraphWaterRipple(state, rippleNode, impactPosition, {
                    startTime: elapsedTime,
                    radius: runtimeInputs.radius + objectRadius * sizeInfluence,
                    strength: runtimeInputs.strength,
                    frequency: runtimeInputs.frequency,
                    speed: runtimeInputs.speed,
                    falloff: runtimeInputs.falloff,
                    fadeInDuration: runtimeInputs.fadeInDuration,
                    fadeOutDuration: runtimeInputs.fadeOutDuration,
                    camera: options.camera || null
                }, elapsedTime);
                tracker.lastImpactTime = elapsedTime;
                tracker.lastImpactPosition = [...impactPosition];
                emitted = true;
            }
            surfaceState.objects[targetId] = tracker;
        });

        Object.keys(surfaceState.objects).forEach((targetId) => {
            if (!activeTargetIds.has(targetId)) delete surfaceState.objects[targetId];
        });
        nodeState.autoSurfaces[surfaceKey] = surfaceState;
        state.nodes[nodeId] = nodeState;
    });
    return emitted;
}

/**
 * Adds a world-space ripple to every Water Ripple node on a material.
 * A node's configurable total cap keeps the impacts nearest to the camera.
 */
export function addMaterialShaderGraphWaterRipple(material, position, options = {}) {
    if (!material) return 0;
    const nodes = getMaterialShaderGraphWaterRippleNodes(material);
    if (nodes.length === 0) return 0;
    const requestedNodeId = String(options && options.nodeId || '').trim();
    const targets = requestedNodeId
        ? nodes.filter((node) => String(node.id || '') === requestedNodeId)
        : nodes;
    if (targets.length === 0) return 0;

    const state = getMaterialShaderGraphWaterRippleState(material, true);
    const fallbackStartTime = Number(material.userData._shaderGraphWaterRippleTime);
    const startTime = Number.isFinite(fallbackStartTime) ? fallbackStartTime : 0;
    targets.forEach((node) => {
        const runtimeInputs = evaluateMaterialShaderGraphWaterRippleInputs(material, node, {
            ...options,
            material,
            elapsedTime: Number.isFinite(Number(options.elapsedTime)) ? Number(options.elapsedTime) : startTime
        });
        const nodeId = String(node && node.id || 'water-ripple');
        const nodeState = state.nodes[nodeId] || { ripples: [], uniformsDirty: true };
        nodeState.effectiveTotalLimit = runtimeInputs.totalLimit;
        nodeState.effectiveInputsTime = Number.isFinite(Number(options.elapsedTime)) ? Number(options.elapsedTime) : startTime;
        state.nodes[nodeId] = nodeState;
        appendMaterialShaderGraphWaterRipple(state, node, position, { ...runtimeInputs, ...options }, startTime);
    });

    updateMaterialShaderGraphWaterRippleUniforms(material, null, null, options);
    material.uniformsNeedUpdate = true;
    return targets.length;
}

export function clearMaterialShaderGraphWaterRipples(material, nodeId = '') {
    const state = getMaterialShaderGraphWaterRippleState(material, false);
    if (!state) return false;
    const requestedNodeId = String(nodeId || '').trim();
    if (requestedNodeId) {
        if (!Object.prototype.hasOwnProperty.call(state.nodes, requestedNodeId)) return false;
        if (state.nodes[requestedNodeId].dataTexture && typeof state.nodes[requestedNodeId].dataTexture.dispose === 'function') {
            state.nodes[requestedNodeId].dataTexture.dispose();
        }
        delete state.nodes[requestedNodeId];
    } else {
        Object.values(state.nodes).forEach((nodeState) => {
            if (nodeState && nodeState.dataTexture && typeof nodeState.dataTexture.dispose === 'function') nodeState.dataTexture.dispose();
        });
        state.nodes = {};
    }
    updateMaterialShaderGraphWaterRippleUniforms(material);
    if (material) material.uniformsNeedUpdate = true;
    return true;
}

function updateMaterialShaderGraphWaterRippleDataTexture(nodeState, node, THREERef = null, capacityOverride = null) {
    if (!nodeState) return null;
    const capacity = Number.isFinite(Number(capacityOverride))
        ? Math.max(1, Math.min(MAX_MATERIAL_SHADER_GRAPH_WATER_RIPPLES, Math.round(Number(capacityOverride))))
        : getMaterialShaderGraphWaterRippleTotalLimit(node);
    const width = capacity * 3;
    if (
        !nodeState.dataTexture
        || nodeState.dataTextureWidth !== width
        || !nodeState.dataTextureData
        || nodeState.dataTextureData.length !== width * 4
    ) {
        if (nodeState.dataTexture && typeof nodeState.dataTexture.dispose === 'function') nodeState.dataTexture.dispose();
        nodeState.dataTextureData = new Float32Array(width * 4);
        nodeState.dataTextureWidth = width;
        if (THREERef && typeof THREERef.DataTexture === 'function') {
            nodeState.dataTexture = new THREERef.DataTexture(
                nodeState.dataTextureData,
                width,
                1,
                THREERef.RGBAFormat,
                THREERef.FloatType
            );
            nodeState.dataTexture.minFilter = THREERef.NearestFilter;
            nodeState.dataTexture.magFilter = THREERef.NearestFilter;
            nodeState.dataTexture.wrapS = THREERef.ClampToEdgeWrapping;
            nodeState.dataTexture.wrapT = THREERef.ClampToEdgeWrapping;
            nodeState.dataTexture.generateMipmaps = false;
            nodeState.dataTexture.name = `EDGE Water Ripple Data ${String(node && node.id || '')}`;
        } else {
            nodeState.dataTexture = null;
        }
        nodeState.uniformsDirty = true;
    }

    if (nodeState.uniformsDirty !== false) {
        const data = nodeState.dataTextureData;
        data.fill(0);
        const ripples = Array.isArray(nodeState.ripples) ? nodeState.ripples.slice(0, capacity) : [];
        ripples.forEach((ripple, index) => {
            const position = normalizeMaterialShaderGraphWaterRipplePosition(ripple.position);
            const offset = index * 12;
            data[offset] = position[0];
            data[offset + 1] = position[1];
            data[offset + 2] = position[2];
            data[offset + 3] = Number(ripple.startTime) || 0;
            data[offset + 4] = Number(ripple.radius) || 0;
            data[offset + 5] = Number(ripple.strength) || 0;
            data[offset + 6] = Number(ripple.frequency) || 0;
            data[offset + 7] = Number(ripple.speed) || 0;
            data[offset + 8] = Number(ripple.falloff) || 0;
            data[offset + 9] = 1;
            data[offset + 10] = Math.max(Number(ripple.fadeInDuration) || 0, 0.0001);
            data[offset + 11] = Math.max(Number(ripple.fadeOutDuration) || 0, 0.0001);
        });
        if (nodeState.dataTexture) nodeState.dataTexture.needsUpdate = true;
        nodeState.uniformValues = {
            rippleData: nodeState.dataTexture,
            rippleCount: ripples.length
        };
        nodeState.uniformsDirty = false;
    }
    return nodeState.uniformValues || { rippleData: nodeState.dataTexture, rippleCount: 0 };
}

export function updateMaterialShaderGraphWaterRippleUniforms(material, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    const graphProgram = backend && backend.program;
    if (!graphProgram || !Array.isArray(graphProgram.uniforms)) return false;
    const rippleUniforms = graphProgram.uniforms.filter((uniform) => uniform && uniform.shaderGraphSource === 'waterRipple');
    if (rippleUniforms.length === 0) return false;

    const state = getMaterialShaderGraphWaterRippleState(material, true);
    updateMaterialShaderGraphAutomaticWaterRipples(material, options.object || null, options, state);
    const requestedElapsedTime = Number(options.elapsedTime);
    const currentTime = Number.isFinite(requestedElapsedTime)
        ? requestedElapsedTime
        : (Number(material.userData._shaderGraphWaterRippleTime) || 0);
    getMaterialShaderGraphWaterRippleNodes(material).forEach((node) => {
        const nodeId = String(node && node.id || 'water-ripple');
        const nodeState = state.nodes[nodeId] || { ripples: [], uniformsDirty: true };
        if (nodeState.effectiveInputsTime !== currentTime) {
            const runtimeInputs = evaluateMaterialShaderGraphWaterRippleInputs(material, node, {
                ...options,
                material,
                object: options.object || null,
                camera: options.camera || null,
                elapsedTime: currentTime
            });
            nodeState.effectiveTotalLimit = runtimeInputs.totalLimit;
            nodeState.effectiveInputsTime = currentTime;
        }
        trimMaterialShaderGraphWaterRippleHistory(nodeState, node, currentTime, options.camera || null);
        state.nodes[nodeId] = nodeState;
    });
    const shader = material.userData._compiledShaderGraphGpuShader || null;
    rippleUniforms.forEach((uniform) => {
        const nodeId = String(uniform.nodeId || 'water-ripple');
        const nodeState = state.nodes[nodeId] || { ripples: [], uniformsDirty: true };
        const node = getMaterialShaderGraphRuntimeNode(material, nodeId);
        const capacity = getMaterialShaderGraphWaterRippleDataCapacity(material, node);
        const uniformValues = updateMaterialShaderGraphWaterRippleDataTexture(nodeState, node, options.THREE || null, capacity);
        state.nodes[nodeId] = nodeState;
        const nextValue = uniformValues[uniform.key];
        setShaderGraphProgramUniformValue(material, shader, uniform.name, nextValue, renderer, programHandle, uniform.type);
    });
    material.uniformsNeedUpdate = true;
    return true;
}

function collectMaterialShaderGraphVideoTextures(material) {
    const textures = new Map();
    if (!material) return textures;
    const registerTexture = (texture) => {
        if (!texture || texture.isTexture !== true) return;
        const userData = texture.userData || {};
        if (userData.isManagedVideoTexture !== true) return;
        const nodeId = String(userData.shaderGraphNodeId || '').trim();
        if (!nodeId) return;
        const key = `${nodeId}:${userData.managedTextureCacheKey || texture.uuid || Math.random()}`;
        if (!textures.has(key)) textures.set(key, { texture, nodeId });
    };

    Object.values(MATERIAL_MAP_NODE_SPECS).forEach((spec) => {
        if (!spec) return;
        const mapProp = findMaterialMapPropForOutputLink({ to: MATERIAL_OUTPUT_NODE_ID, toSocket: spec.inputSocket, fromSocket: spec.outputSocket }, null) || '';
        if (mapProp && material[mapProp]) registerTexture(material[mapProp]);
    });

    ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'bumpMap'].forEach((mapProp) => {
        registerTexture(material[mapProp]);
    });

    const shader = material.userData && material.userData._compiledShaderGraphGpuShader;
    const uniforms = shader && shader.uniforms ? Object.values(shader.uniforms) : [];
    uniforms.forEach((uniform) => registerTexture(uniform && uniform.value));
    return textures;
}

function updateManagedVideoTexturePlayback(texture, node, context, material) {
    if (!texture || !node || !context) return false;
    const userData = texture.userData || {};
    const video = userData.sourceVideo || texture.image;
    if (!video) return false;
    const redrawVideoFrame = typeof userData.redrawVideoFrame === 'function'
        ? userData.redrawVideoFrame
        : null;
    const markVideoTextureDirty = () => {
        if (redrawVideoFrame) {
            try {
                redrawVideoFrame();
            } catch (_error) {}
        }
        if (typeof texture.update === 'function') {
            try {
                texture.update();
            } catch (_error) {}
        }
        texture.needsUpdate = true;
        if (material) material.uniformsNeedUpdate = true;
    };

    const fallbackTime = Number.isFinite(Number(node.time)) ? Number(node.time) : 0;
    const timeState = getLinkedInputState(context, node, 'Time', makeFloatResult(fallbackTime, fallbackTime));
    const timeResult = coerceShaderGraphResult(getResolvedInputStateValue(timeState) || makeFloatResult(fallbackTime, fallbackTime), 'float');
    const targetTime = Math.max(0, getFloatResultValue(timeResult, fallbackTime));
    const autoplay = node.autoplay !== false;
    const loop = node.loop !== false;
    const manualTime = timeState.linked || !autoplay;

    if ('loop' in video) video.loop = loop;
    if ('muted' in video) video.muted = true;
    if ('defaultMuted' in video) video.defaultMuted = true;
    if ('volume' in video) video.volume = 0;
    if ('playsInline' in video) video.playsInline = true;
    if (typeof video.setAttribute === 'function') {
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
    }

    if (manualTime) {
        if (typeof video.pause === 'function' && !video.paused) {
            video.pause();
        }
        const currentTime = Number(video.currentTime);
        if (Number.isFinite(targetTime) && (!Number.isFinite(currentTime) || Math.abs(currentTime - targetTime) > 0.016)) {
            try {
                video.currentTime = targetTime;
            } catch (_error) {
                return false;
            }
            userData.forceVideoRedraw = true;
            markVideoTextureDirty();
            return true;
        }
        if (userData.forceVideoRedraw === true && redrawVideoFrame) {
            markVideoTextureDirty();
            userData.forceVideoRedraw = false;
            return true;
        }
        return false;
    }

    if (autoplay && typeof video.play === 'function') {
        if (video.paused) {
            try {
                const playPromise = video.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                    playPromise.catch(() => {});
                }
            } catch (_error) {}
            markVideoTextureDirty();
            return true;
        }
    }

    if (redrawVideoFrame && (userData.forceVideoRedraw === true || video.paused === false)) {
        const currentTime = Number(video.currentTime);
        const lastDrawnTime = Number(userData.lastDrawnVideoTime);
        const hasFrameAdvance = Number.isFinite(currentTime)
            && (!Number.isFinite(lastDrawnTime) || Math.abs(currentTime - lastDrawnTime) > 0.0005);
        if (userData.forceVideoRedraw === true || hasFrameAdvance) {
            markVideoTextureDirty();
            userData.forceVideoRedraw = false;
            return true;
        }
    }

    return false;
}

export function updateMaterialShaderGraphVideoTextures(material, object = null, camera = null, group = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData || !material.userData.shaderGraph) return false;
    const graph = material.userData.shaderGraph;
    const textureEntries = collectMaterialShaderGraphVideoTextures(material);
    if (textureEntries.size === 0) return false;

    const runtimeContext = {
        ...options,
        material,
        object,
        camera,
        group,
        renderer,
        programHandle,
        elapsedTime: Number(options.elapsedTime) || 0,
        deltaTime: Number(options.deltaTime) || (1 / 60)
    };
    const context = createGraphEvaluationContext(graph, runtimeContext);
    let changed = false;

    textureEntries.forEach(({ texture, nodeId }) => {
        const node = context.nodesById.get(nodeId);
        if (!node || normalizeShaderNodeType(node.type) !== 'playVideo') return;
        if (updateManagedVideoTexturePlayback(texture, node, context, material)) {
            changed = true;
        }
    });

    if (changed) material.uniformsNeedUpdate = true;
    return changed;
}

function readShaderGraphRuntimeVariableValue(uniform, runtimeContext = {}) {
    if (!uniform) return undefined;
    const node = {
        scope: uniform.shaderGraphScope === 'global' ? 'Global' : 'Object',
        varName: uniform.shaderGraphVarName,
        defaultValue: uniform.type === 'float' ? uniform.value : 0,
        defaultColor: uniform.type === 'color3' ? uniform.value : '#ffffff',
        defaultVector: uniform.type === 'vec3' ? uniform.value : [0, 0, 0],
        defaultAlpha: uniform.type === 'float' ? uniform.value : 1
    };
    const result = evaluateShaderGraphGetVarNode(node, uniform.shaderGraphSocket, runtimeContext);
    if (!result) return undefined;
    if (uniform.shaderGraphSocket === 'texturePath') return result.value || uniform.value;
    if (uniform.shaderGraphSocket === 'Color') return coerceShaderGraphVariableToColor(result.value, '#ffffff');
    if (uniform.shaderGraphSocket === 'Vector') return coerceShaderGraphVariableToVector(result.value, [0, 0, 0]);
    return getFloatResultValue(result, Number(uniform.value) || 0);
}

export function updateMaterialShaderGraphVariableUniforms(material, object = null, camera = null, group = null, renderer = null, programHandle = null, options = {}) {
    if (!material || !material.userData) return false;
    const shadowSource = MATERIAL_SHADER_GRAPH_SHADOW_SOURCE_MATERIALS.get(material);
    const backend = (shadowSource || material).userData._shaderGraphGpuBackend;
    const uniforms = shadowSource ? backend?.program?.vertexProgram?.uniforms : backend?.program?.uniforms;
    if (!uniforms) return false;
    const variableUniforms = uniforms.filter((uniform) => uniform.shaderGraphSource === 'logicVar'
        && (!shadowSource || uniform.type === 'sampler2D'));
    if (variableUniforms.length === 0) return false;

    const shader = material.userData._compiledShaderGraphGpuShader || null;
    const runtimeContext = {
        ...options,
        material,
        object,
        camera,
        group
    };

    for (const uniform of variableUniforms) {
        const nextValue = readShaderGraphRuntimeVariableValue(uniform, runtimeContext);
        if (nextValue === undefined) continue;
        if (uniform.type === 'sampler2D') {
            const texture = loadShaderGraphVariableTexture(uniform, nextValue, options.loadTexture || backend.loadTexture);
            const programUniforms = programHandle?.getUniforms?.();
            if (programUniforms?.rebindTexture2D && renderer?.textures) {
                // Keep the sampler in the slot assigned by the material uniform upload.
                programUniforms.rebindTexture2D(renderer.getContext(), uniform.name, texture, renderer.textures);
                setShaderGraphProgramUniformValue(material, shader, uniform.name, texture);
            } else {
                setShaderGraphProgramUniformValue(material, shader, uniform.name, texture, renderer, programHandle, uniform.type);
            }
        } else {
            const value = createShaderGraphGpuUniformValue({ ...uniform, value: nextValue }, options.THREE || null);
            setShaderGraphProgramUniformValue(material, shader, uniform.name, value, renderer, programHandle, uniform.type);
        }
    }

    material.uniformsNeedUpdate = true;
    return true;
}

function updateMaterialShaderGraphGpuDefines(material, graphProgram) {
    material.defines = material.defines || {};
    const previousAddedUseUv = !!(material.userData && material.userData._shaderGraphGpuAddedUseUv);
    if (graphProgram && (graphProgram.usesSampler || graphProgram.usesUv)) {
        if (!Object.prototype.hasOwnProperty.call(material.defines, 'USE_UV')) {
            material.defines.USE_UV = '';
            material.userData._shaderGraphGpuAddedUseUv = true;
        }
    } else if (previousAddedUseUv && Object.prototype.hasOwnProperty.call(material.defines, 'USE_UV')) {
        delete material.defines.USE_UV;
        delete material.userData._shaderGraphGpuAddedUseUv;
    }
}

function preventStandardMapDoubleSampleForShaderGraph(material, graphProgram) {
    const baseColor = graphProgram && graphProgram.expressions && graphProgram.expressions.baseColor;
    const baseColorUsesSampler = !!(baseColor && baseColor.uniforms && baseColor.uniforms.some((uniform) => uniform.type === 'sampler2D'));
    if (!material) return;
    if (baseColorUsesSampler && material.map) {
        material.userData._shaderGraphGpuSuppressedMap = material.map;
        material.map = null;
    } else if (!baseColorUsesSampler && material.userData._shaderGraphGpuSuppressedMap && !material.map) {
        material.map = material.userData._shaderGraphGpuSuppressedMap;
        delete material.userData._shaderGraphGpuSuppressedMap;
    }
}

function preventStandardVertexColorConflictForShaderGraph(material, graphProgram) {
    if (!material) return;
    const usesVertexColor = !!(
        Array.isArray(graphProgram && graphProgram.attributeBindings)
        && graphProgram.attributeBindings.some((binding) => (
            binding
            && (binding.isVertexColor === true || binding.attributeName === 'color')
        ))
    );
    if (usesVertexColor && material.vertexColors) {
        material.userData._shaderGraphGpuSuppressedVertexColors = true;
        material.vertexColors = false;
    } else if (!usesVertexColor && material.userData._shaderGraphGpuSuppressedVertexColors) {
        material.vertexColors = true;
        delete material.userData._shaderGraphGpuSuppressedVertexColors;
    }
}

export function clearMaterialShaderGraphGpuBackend(material) {
    if (!material || !material.userData || !material.userData._shaderGraphGpuBackend) return false;
    const backend = material.userData._shaderGraphGpuBackend;
    material.onBeforeCompile = backend.baseOnBeforeCompile || null;
    if (backend.baseCustomProgramCacheKey) material.customProgramCacheKey = backend.baseCustomProgramCacheKey;
    else if (material.customProgramCacheKey) delete material.customProgramCacheKey;
    if (backend.generatedDepthMaterial) {
        if (material.customDepthMaterial === backend.generatedDepthMaterial) {
            if (backend.baseCustomDepthMaterial) material.customDepthMaterial = backend.baseCustomDepthMaterial;
            else delete material.customDepthMaterial;
        }
        if (typeof backend.generatedDepthMaterial.dispose === 'function') backend.generatedDepthMaterial.dispose();
    }
    if (backend.generatedDistanceMaterial) {
        if (material.customDistanceMaterial === backend.generatedDistanceMaterial) {
            if (backend.baseCustomDistanceMaterial) material.customDistanceMaterial = backend.baseCustomDistanceMaterial;
            else delete material.customDistanceMaterial;
        }
        if (typeof backend.generatedDistanceMaterial.dispose === 'function') backend.generatedDistanceMaterial.dispose();
    }
    delete material.userData._shaderGraphGpuBackend;
    delete material.userData._compiledShaderGraphGpuShader;
    if (material.userData._shaderGraphGpuSuppressedMap && !material.map) {
        material.map = material.userData._shaderGraphGpuSuppressedMap;
    }
    delete material.userData._shaderGraphGpuSuppressedMap;
    if (material.userData._shaderGraphGpuSuppressedVertexColors) {
        material.vertexColors = true;
    }
    delete material.userData._shaderGraphGpuSuppressedVertexColors;
    if (material.userData._shaderGraphGpuAddedUseUv && material.defines && Object.prototype.hasOwnProperty.call(material.defines, 'USE_UV')) {
        delete material.defines.USE_UV;
    }
    delete material.userData._shaderGraphGpuAddedUseUv;
    material.userData._hasDepthFactorLayerSource = false;
    material.needsUpdate = true;
    return true;
}

function materialSupportsShaderGraphGpuBackend(material) {
    if (!material) return false;
    const materialType = String(material.type || '');
    return !!(
        material.isMeshStandardMaterial
        || material.isMeshPhysicalMaterial
        || material.isMeshBasicMaterial
        || material.isMeshPhongMaterial
        || material.isMeshLambertMaterial
        || material.isMeshToonMaterial
        || [
            'MeshStandardMaterial',
            'MeshPhysicalMaterial',
            'MeshBasicMaterial',
            'MeshPhongMaterial',
            'MeshLambertMaterial',
            'MeshToonMaterial'
        ].includes(materialType)
    );
}

function configureMaterialShaderGraphVertexShadowMaterials(material, backend, THREERef, options = {}) {
    if (!material || !backend || !backend.program || !backend.program.vertexOffset || !THREERef) return;
    const program = backend.program;
    const configure = (shadowMaterial, kind) => {
        if (!shadowMaterial) return null;
        MATERIAL_SHADER_GRAPH_SHADOW_SOURCE_MATERIALS.set(shadowMaterial, material);
        shadowMaterial.userData = shadowMaterial.userData || {};
        shadowMaterial.defines = { ...(material.defines || {}) };
        shadowMaterial.side = material.side;
        shadowMaterial.alphaTest = Number(material.alphaTest) || 0;
        shadowMaterial.onBeforeCompile = (shader, renderer) => {
            shader.uniforms = shader.uniforms || {};
            program.uniforms.forEach((uniform) => {
                shader.uniforms[uniform.name] = {
                    value: createShaderGraphGpuUniformValue(uniform, THREERef, { ...options, material })
                };
            });
            injectMaterialShaderGraphGpuAttributeProgram(shader, program);
            injectMaterialShaderGraphGpuVertexOffsetProgram(shader, program);
            shadowMaterial.userData._compiledShaderGraphGpuShader = shader;
            shadowMaterial.userData._shaderGraphShadowRenderer = renderer;
        };
        shadowMaterial.customProgramCacheKey = () => `shader_graph_${kind}_${program.signature}`;
        shadowMaterial.needsUpdate = true;
        return shadowMaterial;
    };

    if (typeof THREERef.MeshDepthMaterial === 'function') {
        const depth = new THREERef.MeshDepthMaterial({
            depthPacking: THREERef.RGBADepthPacking,
            alphaTest: Number(material.alphaTest) || 0
        });
        backend.generatedDepthMaterial = configure(depth, 'depth');
        material.customDepthMaterial = backend.generatedDepthMaterial;
    }
    if (typeof THREERef.MeshDistanceMaterial === 'function') {
        const distance = new THREERef.MeshDistanceMaterial({ alphaTest: Number(material.alphaTest) || 0 });
        backend.generatedDistanceMaterial = configure(distance, 'distance');
        material.customDistanceMaterial = backend.generatedDistanceMaterial;
    }
}

export function applyMaterialShaderGraphGpuBackend(material, compiledGraph, options = {}) {
    if (!material || options.enableGpuBackend === false) return false;
    if (!materialSupportsShaderGraphGpuBackend(material)) return false;

    material.userData = material.userData || {};
    const THREERef = options.THREE || null;
    const graphProgram = compileMaterialShaderGraphGpuProgram(compiledGraph || compileMaterialShaderGraph(material.userData.shaderGraph));
    if (!graphProgram.supported) {
        clearMaterialShaderGraphGpuBackend(material);
        return false;
    }
    updateMaterialShaderGraphGpuDefines(material, graphProgram);
    preventStandardMapDoubleSampleForShaderGraph(material, graphProgram);
    preventStandardVertexColorConflictForShaderGraph(material, graphProgram);

    const existing = material.userData._shaderGraphGpuBackend || null;
    const baseOnBeforeCompile = existing
        ? existing.baseOnBeforeCompile
        : (typeof material.onBeforeCompile === 'function' ? material.onBeforeCompile.bind(material) : null);
    const baseCustomProgramCacheKey = existing
        ? existing.baseCustomProgramCacheKey
        : (typeof material.customProgramCacheKey === 'function' ? material.customProgramCacheKey.bind(material) : null);
    const previousSignature = existing && existing.signature;
    const baseCustomDepthMaterial = existing ? existing.baseCustomDepthMaterial : (material.customDepthMaterial || null);
    const baseCustomDistanceMaterial = existing ? existing.baseCustomDistanceMaterial : (material.customDistanceMaterial || null);
    if (existing && existing.generatedDepthMaterial) {
        if (material.customDepthMaterial === existing.generatedDepthMaterial) {
            if (baseCustomDepthMaterial) material.customDepthMaterial = baseCustomDepthMaterial;
            else delete material.customDepthMaterial;
        }
        if (typeof existing.generatedDepthMaterial.dispose === 'function') existing.generatedDepthMaterial.dispose();
    }
    if (existing && existing.generatedDistanceMaterial) {
        if (material.customDistanceMaterial === existing.generatedDistanceMaterial) {
            if (baseCustomDistanceMaterial) material.customDistanceMaterial = baseCustomDistanceMaterial;
            else delete material.customDistanceMaterial;
        }
        if (typeof existing.generatedDistanceMaterial.dispose === 'function') existing.generatedDistanceMaterial.dispose();
    }

    material.userData._shaderGraphGpuBackend = {
        runtimeVersion: MATERIAL_SHADER_GRAPH_GPU_BACKEND_RUNTIME_VERSION,
        signature: graphProgram.signature,
        program: graphProgram,
        loadTexture: options.loadTexture,
        baseOnBeforeCompile,
        baseCustomProgramCacheKey,
        baseCustomDepthMaterial,
        baseCustomDistanceMaterial,
        generatedDepthMaterial: null,
        generatedDistanceMaterial: null
    };
    material.userData._shaderGraphGpuProgram = graphProgram;

    material.onBeforeCompile = (shader, renderer) => {
        const backend = material.userData && material.userData._shaderGraphGpuBackend;
        if (backend && typeof backend.baseOnBeforeCompile === 'function') {
            backend.baseOnBeforeCompile(shader, renderer);
        }
        if (backend) backend.renderer = renderer;
        injectMaterialShaderGraphGpuProgram(shader, backend ? backend.program : graphProgram, THREERef, { ...options, material });
        material.userData._compiledShaderGraphGpuShader = shader;
    };
    material.customProgramCacheKey = () => {
        const backend = material.userData && material.userData._shaderGraphGpuBackend;
        const baseKey = baseCustomProgramCacheKey ? String(baseCustomProgramCacheKey()) : '';
        return `${baseKey}_shader_graph_gpu_${backend ? backend.signature : graphProgram.signature}`;
    };

    if (options.skipVertexShadowMaterials !== true) {
        configureMaterialShaderGraphVertexShadowMaterials(
            material,
            material.userData._shaderGraphGpuBackend,
            THREERef,
            options
        );
    }

    updateCompiledShaderGraphGpuUniforms(material, graphProgram, THREERef, options);
    if (previousSignature !== graphProgram.signature) material.needsUpdate = true;
    material.uniformsNeedUpdate = true;
    return true;
}

export function shouldRefreshMaterialShaderGraphGpuBackend(material, compiledGraph = null, options = {}) {
    if (!material || options.enableGpuBackend === false) return false;
    if (!material.userData || !material.userData.shaderGraph) return false;
    if (!materialSupportsShaderGraphGpuBackend(material)) return false;
    const graphProgram = compileMaterialShaderGraphGpuProgram(compiledGraph || compileMaterialShaderGraph(material.userData.shaderGraph));
    if (!graphProgram.supported) return false;
    const backend = material.userData._shaderGraphGpuBackend || null;
    if (!backend) return true;
    if (backend.runtimeVersion !== MATERIAL_SHADER_GRAPH_GPU_BACKEND_RUNTIME_VERSION) return true;
    if (backend.signature !== graphProgram.signature) return true;
    if (!backend.program || backend.program.signature !== graphProgram.signature) return true;
    if (typeof material.onBeforeCompile !== 'function') return true;
    if (typeof material.customProgramCacheKey !== 'function') return true;
    try {
        const cacheKey = String(material.customProgramCacheKey());
        if (!cacheKey.includes(`_shader_graph_gpu_${graphProgram.signature}`)) return true;
    } catch (_error) {
        return true;
    }
    return false;
}

function getMaterialShaderGraphGpuProgramForMaterial(material, compiledGraph, options = {}) {
    if (!material || options.enableGpuBackend === false) return null;
    if (!materialSupportsShaderGraphGpuBackend(material)) return null;
    const graphProgram = compileMaterialShaderGraphGpuProgram(compiledGraph || compileMaterialShaderGraph(material.userData && material.userData.shaderGraph));
    return graphProgram.supported ? graphProgram : null;
}

function getMaterialShaderGraphGpuHandledOutputKeys(graphProgram) {
    return new Set(Object.keys((graphProgram && graphProgram.expressions) || {}));
}

function getMaterialShaderGraphGpuHandledMapProps(graphProgram) {
    const outputs = getMaterialShaderGraphGpuHandledOutputKeys(graphProgram);
    const mapProps = new Set();
    if (outputs.has('baseColor')) mapProps.add('map');
    if (outputs.has('normal')) mapProps.add('normalMap');
    if (outputs.has('normal')) mapProps.add('bumpMap');
    if (outputs.has('roughness')) mapProps.add('roughnessMap');
    if (outputs.has('metalness')) mapProps.add('metalnessMap');
    if (outputs.has('emissive')) mapProps.add('emissiveMap');
    if (outputs.has('alpha')) mapProps.add('alphaMap');
    return mapProps;
}

function getDirectImageTextureNodeForMapProp(compiledGraph, mapProp) {
    const graph = compiledGraph && compiledGraph.graph;
    if (!graph || !MATERIAL_MAP_NODE_SPECS[mapProp]) return null;
    const spec = MATERIAL_MAP_NODE_SPECS[mapProp];
    const link = (Array.isArray(graph.links) ? graph.links : []).find((entry) => (
        entry
        && entry.to === MATERIAL_OUTPUT_NODE_ID
        && entry.toSocket === spec.inputSocket
    ));
    if (!link) return null;
    const node = graph.nodes.find((entry) => entry && entry.id === link.from);
    return node && isShaderGraphTextureSampleNodeType(node.type) ? node : null;
}

function getColorRampSourceImageTextureNodeForMapProp(compiledGraph, mapProp) {
    const graph = compiledGraph && compiledGraph.graph;
    if (!graph || !MATERIAL_MAP_NODE_SPECS[mapProp]) return null;
    const nodesById = new Map((Array.isArray(graph.nodes) ? graph.nodes : []).map((node) => [node && node.id, node]));
    const spec = MATERIAL_MAP_NODE_SPECS[mapProp];
    const outputLink = (Array.isArray(graph.links) ? graph.links : []).find((entry) => (
        entry
        && entry.to === MATERIAL_OUTPUT_NODE_ID
        && entry.toSocket === spec.inputSocket
    ));
    if (!outputLink) return null;
    const rampNode = nodesById.get(outputLink.from);
    if (!rampNode || normalizeShaderNodeType(rampNode.type) !== 'colorRamp') return null;
    const factorLink = graph.links.find((entry) => (
        entry
        && entry.to === rampNode.id
        && entry.toSocket === 'Factor'
    ));
    if (!factorLink) return null;
    const sourceNode = nodesById.get(factorLink.from);
    return sourceNode && isShaderGraphTextureSampleNodeType(sourceNode.type) ? sourceNode : null;
}

function getSourceImageTextureNodeForMapProp(compiledGraph, mapProp, outputValue = null) {
    const directNode = getDirectImageTextureNodeForMapProp(compiledGraph, mapProp);
    if (directNode) return directNode;
    const graph = compiledGraph && compiledGraph.graph;
    const sourceNodeId = outputValue && (
        outputValue.sourceNodeId
        || outputValue.nodeId
    );
    if (!graph || !sourceNodeId) return null;
    const sourceNode = graph.nodes.find((entry) => entry && entry.id === sourceNodeId);
    return sourceNode && isShaderGraphTextureSampleNodeType(sourceNode.type) ? sourceNode : null;
}

function applyImageTextureNodeTransform(texture, node) {
    if (!texture || !node) return;
    const tiling = Array.isArray(node.tiling) ? node.tiling : [1, 1];
    const offset = Array.isArray(node.offset) ? node.offset : [0, 0];
    const repeatX = Number.isFinite(Number(tiling[0])) ? Number(tiling[0]) : 1;
    const repeatY = Number.isFinite(Number(tiling[1])) ? Number(tiling[1]) : 1;
    const offsetX = Number.isFinite(Number(offset[0])) ? Number(offset[0]) : 0;
    const offsetY = Number.isFinite(Number(offset[1])) ? Number(offset[1]) : 0;
    if (texture.repeat && typeof texture.repeat.set === 'function') texture.repeat.set(repeatX, repeatY);
    else if (texture.repeat) {
        texture.repeat.x = repeatX;
        texture.repeat.y = repeatY;
    }
    if (texture.offset && typeof texture.offset.set === 'function') texture.offset.set(offsetX, offsetY);
    else if (texture.offset) {
        texture.offset.x = offsetX;
        texture.offset.y = offsetY;
    }
    texture.needsUpdate = true;
}

function createShaderGraphTextureLoadOptions(node, material = null, extra = {}) {
    const type = normalizeShaderNodeType(node && node.type);
    const isVideo = type === 'playVideo';
    const mediaScope = material && material.uuid && node && node.id
        ? `${material.uuid}:${node.id}`
        : String((node && node.id) || '');
    return {
        mediaType: isVideo ? 'video' : 'image',
        autoplay: isVideo ? node.autoplay !== false : false,
        loop: isVideo ? node.loop !== false : false,
        shaderGraphNodeId: String((node && node.id) || ''),
        mediaScope,
        ...extra
    };
}

function createGraphSignatureObject(graph) {
    const clonedGraph = cloneMaterialShaderGraph(graph);
    const nodes = clonedGraph.nodes
        .map(normalizeSignatureNode)
        .filter(Boolean)
        .sort((a, b) => a.id.localeCompare(b.id));
    const links = clonedGraph.links
        .map(normalizeSignatureLink)
        .filter(Boolean)
        .sort((a, b) => `${a.to}:${a.toSocket}:${a.from}:${a.fromSocket}`.localeCompare(`${b.to}:${b.toSocket}:${b.from}:${b.fromSocket}`));
    return { nodes, links };
}

export function createMaterialShaderGraphTopologySignature(source) {
    const graph = source && source.userData && source.userData.shaderGraph
        ? source.userData.shaderGraph
        : source;
    return JSON.stringify(createGraphSignatureObject(graph));
}

export function createMaterialShaderGraphTextureSignature(source) {
    return analyzeMaterialShaderGraph(source).textureSignature;
}

export function createMaterialShaderGraphValueSignature(source) {
    return analyzeMaterialShaderGraph(source).valueSignature;
}

function createMaterialShaderGraphTextureSignatureFromPaths(texturePaths, uniformLayout = null) {
    const paths = texturePaths || {};
    const samplers = (uniformLayout && Array.isArray(uniformLayout.uniforms) ? uniformLayout.uniforms : [])
        .filter((uniform) => uniform && (uniform.type === 'sampler2D' || uniform.type === 'samplerCube'))
        .map((uniform) => [uniform.name, normalizeTexturePath(uniform.value)])
        .sort((a, b) => a[0].localeCompare(b[0]));
    return JSON.stringify({
        paths: Object.keys(paths).sort().map((key) => [key, paths[key]]),
        samplers
    });
}

function getMaterialShaderGraphOutputValueForMapProp(outputValues, mapProp) {
    const values = outputValues || {};
    if (mapProp === 'map') return values.baseColor || null;
    if (mapProp === 'aoMap') return values.ao || null;
    if (mapProp === 'roughnessMap') return values.roughness || null;
    if (mapProp === 'metalnessMap') return values.metalness || null;
    if (mapProp === 'emissiveMap') return values.emissive || null;
    if (mapProp === 'alphaMap') return values.alpha || null;
    if (mapProp === 'normalMap') {
        const normal = values.normal || null;
        if (!normal) return null;
        if (normal.kind === 'normalTexture') return normal;
        if (normal.kind === 'texture' && normal.mapProp !== 'bumpMap') return normal;
        return null;
    }
    if (mapProp === 'bumpMap') {
        const normal = values.normal || null;
        if (!normal) return null;
        if (normal.kind === 'bumpTexture') return normal;
        if (normal.kind === 'texture' && normal.mapProp === 'bumpMap') return normal;
        return null;
    }
    return null;
}

function isTextureOutputValue(outputValue) {
    return !!(
        outputValue
        && (
            outputValue.kind === 'texture'
            || outputValue.kind === 'colorRampTexture'
            || outputValue.kind === 'normalTexture'
            || outputValue.kind === 'bumpTexture'
        )
    );
}

function resolveMaterialShaderGraphTexturePaths(clonedGraph, outputValues, surfaceInfo) {
    if (surfaceInfo?.mode === 'holdout') return {};
    const nodesById = new Map(clonedGraph.nodes.map((node) => [node && node.id, node]));
    const texturePaths = {};

    Object.entries(MATERIAL_MAP_NODE_SPECS).forEach(([mapProp, spec]) => {
        const outputValue = getMaterialShaderGraphOutputValueForMapProp(outputValues, mapProp);
        if (!outputValue) return;
        if (isTextureOutputValue(outputValue)) {
            const path = normalizeTexturePath(outputValue.value);
            if (path) texturePaths[mapProp] = path;
        }
    });

    clonedGraph.links.forEach((link) => {
        if (!link || link.to !== MATERIAL_OUTPUT_NODE_ID) return;
        const sourceNode = nodesById.get(link.from);
        if (!sourceNode || !isShaderGraphTextureSampleNodeType(sourceNode.type)) return;
        const mapProp = findMaterialMapPropForOutputLink(link, sourceNode);
        if (!mapProp) return;
        const path = normalizeTexturePath(sourceNode.path);
        if (!path) return;
        texturePaths[mapProp] = path;
    });
    return texturePaths;
}

function buildMaterialPatch(outputValues, texturePaths, surfaceInfo = null) {
    const values = outputValues || {};
    const patch = {
        colors: {},
        scalars: {},
        vectors: {},
        texturePaths: { ...(texturePaths || {}) },
        generatedTextures: {},
        renderState: {
            ...(surfaceInfo?.mode === 'holdout' ? { holdout: true } : {}),
            surfaceMode: surfaceInfo && surfaceInfo.mode === 'unlit' ? 'unlit' : 'lit',
            shadingModel: ['phong', 'lambert', 'toon'].includes(String(surfaceInfo && surfaceInfo.mode || ''))
                ? String(surfaceInfo.mode)
                : 'pbr',
            blendMode: surfaceInfo && surfaceInfo.blendMode === 'additive' ? 'additive' : 'normal',
            transparencyMode: normalizeMaterialShaderTransparencyMode(surfaceInfo && surfaceInfo.transparencyMode),
            transparencyOverlap: !surfaceInfo || surfaceInfo.transparencyOverlap !== false,
            alphaThreshold: clamp01(surfaceInfo && surfaceInfo.alphaThreshold, 0.5),
            phongSpecular: clamp01(surfaceInfo && surfaceInfo.phongSpecular, 0.5),
            phongShininess: Math.max(1, Math.min(120, Number(surfaceInfo && surfaceInfo.phongShininess) || 30)),
            toonLightThreshold: clamp01(surfaceInfo && surfaceInfo.toonLightThreshold, 0.7)
        }
    };
    if (values.baseColor && values.baseColor.kind === 'color') patch.colors.color = values.baseColor.value;
    if (values.baseColor && values.baseColor.kind === 'texture') patch.colors.color = MATERIAL_OUTPUT_DEFAULTS.baseColor.value;
    if (values.baseColor && values.baseColor.kind === 'colorRampTexture') {
        patch.colors.color = MATERIAL_OUTPUT_DEFAULTS.baseColor.value;
        patch.generatedTextures.map = values.baseColor;
    }
    if (values.emissive && values.emissive.kind === 'color') patch.colors.emissive = values.emissive.value;
    if (surfaceInfo && Number.isFinite(Number(surfaceInfo.emissiveIntensity))) {
        patch.scalars.emissiveIntensity = Math.max(0, Number(surfaceInfo.emissiveIntensity));
    }
    if (values.roughness && values.roughness.kind === 'float') patch.scalars.roughness = values.roughness.value;
    if (values.metalness && values.metalness.kind === 'float') patch.scalars.metalness = values.metalness.value;
    if (values.alpha && values.alpha.kind === 'float') patch.scalars.opacity = values.alpha.value;
    if (values.alpha && values.alpha.kind === 'texture') patch.scalars.opacity = 1;
    if (patch.renderState.shadingModel === 'lambert' || patch.renderState.shadingModel === 'toon') {
        patch.scalars.roughness = 1;
        patch.scalars.metalness = 0;
    } else if (patch.renderState.shadingModel === 'phong') {
        patch.scalars.roughness = getPhongRoughnessFromShininess(patch.renderState.phongShininess);
        patch.scalars.metalness = 0;
    }
    if (values.normal && values.normal.kind === 'normalTexture') {
        const strength = Math.max(0, Number.isFinite(Number(values.normal.strength)) ? Number(values.normal.strength) : 1);
        patch.vectors.normalScale = [strength, values.normal.invertGreen ? -strength : strength];
    }
    if (values.normal && values.normal.kind === 'bumpTexture') {
        const strength = Math.max(0, Number.isFinite(Number(values.normal.strength)) ? Number(values.normal.strength) : 1);
        const distance = Math.max(0, Number.isFinite(Number(values.normal.distance)) ? Number(values.normal.distance) : 1);
        patch.scalars.bumpScale = strength * distance;
    }
    return patch;
}

function sanitizeUniformToken(value) {
    const token = String(value || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^a-zA-Z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toLowerCase();
    if (!token) return 'value';
    return /^[0-9]/.test(token) ? `n_${token}` : token;
}

function createUniformName(nodeId, key, usedNames) {
    const base = `u_${sanitizeUniformToken(nodeId)}_${sanitizeUniformToken(key)}`;
    let name = base;
    let suffix = 2;
    while (usedNames.has(name)) {
        name = `${base}_${suffix}`;
        suffix += 1;
    }
    usedNames.add(name);
    return name;
}

function normalizeShaderGraphVectorUniformValue(value, size, fallback = []) {
    const targetSize = Math.max(1, Number(size) || 0);
    const fallbackValues = Array.isArray(fallback) ? fallback : [];
    const scalarValue = Number(value);
    if (Number.isFinite(scalarValue)) {
        return Array.from({ length: targetSize }, () => scalarValue);
    }
    if (Array.isArray(value)) {
        const next = [];
        for (let index = 0; index < targetSize; index += 1) {
            const component = Number(value[index]);
            const fallbackComponent = Number(fallbackValues[index]);
            next.push(Number.isFinite(component) ? component : (Number.isFinite(fallbackComponent) ? fallbackComponent : 0));
        }
        return next;
    }
    if (value && typeof value === 'object') {
        const keys = ['x', 'y', 'z', 'w'];
        const next = [];
        for (let index = 0; index < targetSize; index += 1) {
            const component = Number(value[keys[index]]);
            const fallbackComponent = Number(fallbackValues[index]);
            next.push(Number.isFinite(component) ? component : (Number.isFinite(fallbackComponent) ? fallbackComponent : 0));
        }
        return next;
    }
    return Array.from({ length: targetSize }, (_entry, index) => {
        const fallbackComponent = Number(fallbackValues[index]);
        return Number.isFinite(fallbackComponent) ? fallbackComponent : 0;
    });
}

function createUniformEntry(node, key, type, value, usedNames, spec = {}) {
    return {
        name: createUniformName(node.id, key, usedNames),
        nodeId: String(node.id || ''),
        key,
        type,
        value: JSON.parse(JSON.stringify(value)),
        repeatWrapping: spec.repeatWrapping === true,
        mediaType: spec.mediaType || '',
        mapProp: typeof spec.mapProp === 'string' ? spec.mapProp : '',
        autoplay: spec.autoplay === true,
        loop: spec.loop !== false
    };
}

function getNodeUniformSpecs(node) {
    const type = normalizeShaderNodeType(node && node.type);
    if (type === 'principledBsdf') {
        return [
            { key: 'baseColor', type: 'color3', value: parseColorValue(node.baseColor, '#ffffff') },
            { key: 'metallic', type: 'float', value: Number.isFinite(Number(node.metallic)) ? Number(node.metallic) : 0 },
            { key: 'roughness', type: 'float', value: Number.isFinite(Number(node.roughness)) ? Number(node.roughness) : 1 },
            { key: 'specular', type: 'float', value: Number.isFinite(Number(node.specular)) ? Number(node.specular) : 0.5 },
            { key: 'shininess', type: 'float', value: Number.isFinite(Number(node.shininess)) ? Number(node.shininess) : 30 },
            { key: 'shadowThreshold', type: 'float', value: Number.isFinite(Number(node.shadowThreshold)) ? Number(node.shadowThreshold) : 0.7 },
            { key: 'ior', type: 'float', value: Number.isFinite(Number(node.ior)) ? Number(node.ior) : 1.5 },
            { key: 'emission', type: 'color3', value: parseColorValue(node.emission, '#000000') },
            { key: 'alpha', type: 'float', value: Number.isFinite(Number(node.alpha)) ? Number(node.alpha) : 1 },
            { key: 'ao', type: 'float', value: Number.isFinite(Number(node.ao)) ? Number(node.ao) : 1 }
        ];
    }
    if (type === 'subsurfaceBsdf') {
        return [
            { key: 'baseColor', type: 'color3', value: parseColorValue(node.baseColor, '#ffffff') },
            { key: 'subsurfaceColor', type: 'color3', value: parseColorValue(node.subsurfaceColor, '#ffffff') },
            { key: 'thickness', type: 'float', value: Math.max(0, Number.isFinite(Number(node.thickness)) ? Number(node.thickness) : 1) },
            { key: 'strength', type: 'float', value: Math.max(0, Number.isFinite(Number(node.strength)) ? Number(node.strength) : 1) },
            { key: 'viewDependency', type: 'float', value: Math.min(1, Math.max(0, Number.isFinite(Number(node.viewDependency)) ? Number(node.viewDependency) : 0.65)) },
            { key: 'edgeStrength', type: 'float', value: Math.min(1, Math.max(0, Number.isFinite(Number(node.edgeStrength)) ? Number(node.edgeStrength) : 0.85)) },
            { key: 'edgePower', type: 'float', value: Math.max(0.1, Number.isFinite(Number(node.edgePower)) ? Number(node.edgePower) : 2) },
            { key: 'roughness', type: 'float', value: Number.isFinite(Number(node.roughness)) ? Number(node.roughness) : 1 },
            { key: 'emission', type: 'color3', value: parseColorValue(node.emission, '#000000') },
            { key: 'alpha', type: 'float', value: Number.isFinite(Number(node.alpha)) ? Number(node.alpha) : 1 },
            { key: 'ao', type: 'float', value: Number.isFinite(Number(node.ao)) ? Number(node.ao) : 1 }
        ];
    }
    if (type === 'opticsBsdf') {
        return [
            { key: 'baseColor', type: 'color3', value: parseColorValue(node.baseColor, '#ffffff') },
            { key: 'reflectionTint', type: 'color3', value: parseColorValue(node.reflectionTint, '#ffffff') },
            { key: 'refractionTint', type: 'color3', value: parseColorValue(node.refractionTint, '#ffffff') },
            { key: 'reflection', type: 'float', value: Number.isFinite(Number(node.reflection)) ? Number(node.reflection) : 0.5 },
            { key: 'refraction', type: 'float', value: Number.isFinite(Number(node.refraction)) ? Number(node.refraction) : 0 },
            { key: 'roughness', type: 'float', value: Number.isFinite(Number(node.roughness)) ? Number(node.roughness) : 0.1 },
            { key: 'ior', type: 'float', value: Number.isFinite(Number(node.ior)) ? Number(node.ior) : 1.45 },
            { key: 'fresnelHardness', type: 'float', value: Number.isFinite(Number(node.fresnelHardness)) ? Number(node.fresnelHardness) : 0.2 },
            { key: 'alpha', type: 'float', value: Number.isFinite(Number(node.alpha)) ? Number(node.alpha) : 1 },
            { key: 'ao', type: 'float', value: Number.isFinite(Number(node.ao)) ? Number(node.ao) : 1 }
        ];
    }
    if (type === 'unlit') {
        return [
            { key: 'color', type: 'color3', value: parseColorValue(node.color, '#ffffff') },
            { key: 'alpha', type: 'float', value: Number.isFinite(Number(node.alpha)) ? Number(node.alpha) : 1 }
        ];
    }
    if (type === 'emission') {
        return [
            { key: 'color', type: 'color3', value: parseColorValue(node.color, '#ffffff') },
            { key: 'strength', type: 'float', value: Math.max(0, Number.isFinite(Number(node.strength)) ? Number(node.strength) : 1) }
        ];
    }
    if (type === 'additive') {
        return [
            { key: 'color', type: 'color3', value: parseColorValue(node.color, '#ffffff') }
        ];
    }
    if (type === 'rgb') return [{ key: 'color', type: 'color3', value: parseColorValue(node.color, '#ffffff') }];
    if (type === 'outline') return [
        { key: 'thickness', type: 'float', value: Math.max(0, Number.isFinite(Number(node.thickness)) ? Number(node.thickness) : 0.02) },
        { key: 'color', type: 'color3', value: parseColorValue(node.color, '#000000') },
        { key: 'mask', type: 'float', value: Math.min(1, Math.max(0, Number.isFinite(Number(node.mask)) ? Number(node.mask) : 1)) }
    ];
    if (type === 'value') return [{ key: 'value', type: 'float', value: Number.isFinite(Number(node.value)) ? Number(node.value) : 0 }];
    if (type === 'wind') {
        return [
            { key: 'mask', type: 'float', value: Math.min(1, Math.max(0, Number.isFinite(Number(node.mask)) ? Number(node.mask) : 1)) },
            { key: 'direction', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.direction, 3, [1, 0, 0]) },
            { key: 'strength', type: 'float', value: Math.max(0, Number.isFinite(Number(node.strength)) ? Number(node.strength) : 0.2) },
            { key: 'speed', type: 'float', value: Math.max(0, Number.isFinite(Number(node.speed)) ? Number(node.speed) : 1) },
            { key: 'scale', type: 'float', value: Math.max(0, Number.isFinite(Number(node.scale)) ? Number(node.scale) : 0.35) },
            { key: 'gust', type: 'float', value: Math.max(0, Number.isFinite(Number(node.gust)) ? Number(node.gust) : 0.35) },
            { key: 'flutter', type: 'float', value: Math.max(0, Number.isFinite(Number(node.flutter)) ? Number(node.flutter) : 0.15) }
        ];
    }
    if (type === 'waterRipple') return [{
        key: 'linearVelocity',
        type: 'vec2',
        value: normalizeShaderGraphVectorUniformValue(node.linearVelocity, 2, [0, 0])
    }];
    if (type === 'normalMap') return [
        {
            key: 'strength',
            type: 'float',
            value: Math.max(0, Number.isFinite(Number(node.strength)) ? Number(node.strength) : 1)
        },
        { key: 'invertGreen', type: 'float', value: node.invertGreen === true ? 1 : 0 }
    ];
    if (type === 'bump') {
        return [
            { key: 'strength', type: 'float', value: Math.max(0, Number.isFinite(Number(node.strength)) ? Number(node.strength) : 1) },
            { key: 'distance', type: 'float', value: Math.max(0, Number.isFinite(Number(node.distance)) ? Number(node.distance) : 1) },
            { key: 'invert', type: 'float', value: node.invert === true ? 1 : 0 }
        ];
    }
    if (isShaderGraphTextureSampleNodeType(type)) {
        const isVideo = type === 'playVideo';
        return [
            {
                key: 'path',
                type: 'sampler2D',
                value: normalizeTexturePath(node.path),
                repeatWrapping: true,
                mediaType: isVideo ? 'video' : 'image',
                mapProp: typeof node.mapProp === 'string' ? node.mapProp : '',
                autoplay: isVideo ? node.autoplay !== false : false,
                loop: isVideo ? node.loop !== false : false
            },
            { key: 'tiling', type: 'vec2', value: normalizeShaderGraphVectorUniformValue(node.tiling, 2, [1, 1]) },
            { key: 'offset', type: 'vec2', value: normalizeShaderGraphVectorUniformValue(node.offset, 2, [0, 0]) },
            { key: 'triplanarBlend', type: 'float', value: Math.min(16, Math.max(0.25, Number(node.triplanarBlend) || 1)) }
        ];
    }
    if (type === 'mapping') {
        return [
            { key: 'direction', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.direction, 3, [0, 0, 1]) },
            { key: 'location', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.location, 3, [0, 0, 0]) },
            { key: 'rotation', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.rotation, 3, [0, 0, 0]) },
            { key: 'scale', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.scale, 3, [1, 1, 1]) },
            { key: 'maskSharpness', type: 'float', value: Math.min(16, Math.max(0.25, Number(node.maskSharpness) || 1)) }
        ];
    }
    if (type === 'vectorRotate') {
        return [
            { key: 'center', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.center, 3, [0, 0, 0]) },
            { key: 'axis', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.axis, 3, [0, 0, 1]) },
            { key: 'angle', type: 'float', value: Number.isFinite(Number(node.angle)) ? Number(node.angle) : 0 },
            { key: 'rotation', type: 'vec3', value: normalizeShaderGraphVectorUniformValue(node.rotation, 3, [0, 0, 0]) }
        ];
    }
    if (type === 'panner') {
        return [
            { key: 'speedX', type: 'float', value: Number.isFinite(Number(node.speedX)) ? Number(node.speedX) : 0.1 },
            { key: 'speedY', type: 'float', value: Number.isFinite(Number(node.speedY)) ? Number(node.speedY) : 0 }
        ];
    }
    if (type === 'flipbook') {
        return [
            { key: 'path', type: 'sampler2D', value: normalizeTexturePath(node.path) },
            { key: 'columns', type: 'float', value: Math.max(1, Math.floor(Number(node.columns) || 4)) },
            { key: 'rows', type: 'float', value: Math.max(1, Math.floor(Number(node.rows) || 4)) },
            { key: 'speed', type: 'float', value: Number.isFinite(Number(node.speed)) ? Number(node.speed) : 12 },
            { key: 'frame', type: 'float', value: Number.isFinite(Number(node.frame)) ? Number(node.frame) : 0 },
            { key: 'loop', type: 'float', value: node.loop === false ? 0 : 1 },
            { key: 'angle', type: 'float', value: Number.isFinite(Number(node.angle)) ? Number(node.angle) : 0 },
            { key: 'fadeThreshold', type: 'float', value: Math.min(1, Math.max(0, Number.isFinite(Number(node.fadeThreshold)) ? Number(node.fadeThreshold) : 0.25)) }
        ];
    }
    if (type === 'fresnel') {
        return [
            { key: 'power', type: 'float', value: Number.isFinite(Number(node.power)) ? Number(node.power) : 5 },
            { key: 'bias', type: 'float', value: Number.isFinite(Number(node.bias)) ? Number(node.bias) : 0 },
            { key: 'strength', type: 'float', value: Number.isFinite(Number(node.strength)) ? Number(node.strength) : 1 },
            { key: 'color', type: 'color3', value: parseColorValue(node.color, '#ffffff') }
        ];
    }
    if (type === 'zDepth') {
        return [
            { key: 'transition', type: 'float', value: Math.max(0.0001, Number(node.transition) || 0.25) },
            { key: 'hardness', type: 'float', value: Math.min(Math.max(Number(node.hardness) || 0.5, 0), 1) },
            { key: 'radius', type: 'float', value: Math.min(Math.max(Number(node.radius) || 1, 0), 3) }
        ];
    }
    if (type === 'environmentTexture') return [{ key: 'path', type: 'sampler2D', value: normalizeTexturePath(node.path) }];
    if (type === 'checkerTexture') {
        return [
            { key: 'colorA', type: 'color3', value: parseColorValue(node.colorA, '#ffffff') },
            { key: 'colorB', type: 'color3', value: parseColorValue(node.colorB, '#111111') },
            { key: 'scale', type: 'float', value: Number.isFinite(Number(node.scale)) ? Number(node.scale) : 5 }
        ];
    }
    if (type === 'noiseTexture') {
        return [
            { key: 'scale', type: 'float', value: Number.isFinite(Number(node.scale)) ? Number(node.scale) : 5 },
            { key: 'detail', type: 'float', value: Number.isFinite(Number(node.detail)) ? Number(node.detail) : 8 },
            { key: 'roughness', type: 'float', value: Number.isFinite(Number(node.roughness)) ? Number(node.roughness) : 0.5 },
            { key: 'distortion', type: 'float', value: Number.isFinite(Number(node.distortion)) ? Number(node.distortion) : 0 }
        ];
    }
    if (type === 'voronoiTexture') {
        return [
            { key: 'scale', type: 'float', value: Number.isFinite(Number(node.scale)) ? Number(node.scale) : 5 },
            { key: 'randomness', type: 'float', value: Number.isFinite(Number(node.randomness)) ? Number(node.randomness) : 1 },
            { key: 'smoothness', type: 'float', value: Number.isFinite(Number(node.smoothness)) ? Number(node.smoothness) : 0 }
        ];
    }
    if (type === 'brickTexture') {
        return [
            { key: 'colorA', type: 'color3', value: parseColorValue(node.colorA, '#8d4b32') },
            { key: 'colorB', type: 'color3', value: parseColorValue(node.colorB, '#5c3024') },
            { key: 'mortarColor', type: 'color3', value: parseColorValue(node.mortarColor, '#2a2a2a') },
            { key: 'scale', type: 'float', value: Number.isFinite(Number(node.scale)) ? Number(node.scale) : 5 },
            { key: 'mortarSize', type: 'float', value: Number.isFinite(Number(node.mortarSize)) ? Number(node.mortarSize) : 0.02 }
        ];
    }
    if (type === 'mixShader') {
        return [
            { key: 'factor', type: 'float', value: Number.isFinite(Number(node.factor)) ? Number(node.factor) : 0.5 }
        ];
    }
    if (type === 'mixColor') {
        return [
            { key: 'factor', type: 'float', value: Number.isFinite(Number(node.factor)) ? Number(node.factor) : 0.5 },
            { key: 'colorA', type: 'color3', value: parseColorValue(node.colorA, '#ffffff') },
            { key: 'colorB', type: 'color3', value: parseColorValue(node.colorB, '#000000') }
        ];
    }
    if (type === 'meshDepth') {
        return [
            { key: 'start', type: 'float', value: Number.isFinite(Number(node.start)) ? Number(node.start) : 0 },
            { key: 'end', type: 'float', value: Number.isFinite(Number(node.end)) ? Number(node.end) : 10 }
        ];
    }
    if (type === 'colorRamp') return createGpuColorRampUniformSpecs(node);
    if (type === 'math') {
        return [
            { key: 'valueA', type: 'float', value: Number.isFinite(Number(node.valueA)) ? Number(node.valueA) : 0 },
            { key: 'valueB', type: 'float', value: Number.isFinite(Number(node.valueB)) ? Number(node.valueB) : 0 },
            { key: 'valueC', type: 'float', value: Number.isFinite(Number(node.valueC)) ? Number(node.valueC) : 0 }
        ];
    }
    if (type === 'mapRange') {
        return [
            { key: 'fromMin', type: 'float', value: Number.isFinite(Number(node.fromMin)) ? Number(node.fromMin) : 0 },
            { key: 'fromMax', type: 'float', value: Number.isFinite(Number(node.fromMax)) ? Number(node.fromMax) : 1 },
            { key: 'toMin', type: 'float', value: Number.isFinite(Number(node.toMin)) ? Number(node.toMin) : 0 },
            { key: 'toMax', type: 'float', value: Number.isFinite(Number(node.toMax)) ? Number(node.toMax) : 1 }
        ];
    }
    if (type === 'clamp') {
        return [
            { key: 'min', type: 'float', value: Number.isFinite(Number(node.min)) ? Number(node.min) : 0 },
            { key: 'max', type: 'float', value: Number.isFinite(Number(node.max)) ? Number(node.max) : 1 }
        ];
    }
    if (type === 'hueSaturation') {
        return [
            { key: 'hue', type: 'float', value: Number.isFinite(Number(node.hue)) ? Number(node.hue) : 0.5 },
            { key: 'saturation', type: 'float', value: Number.isFinite(Number(node.saturation)) ? Number(node.saturation) : 1 },
            { key: 'value', type: 'float', value: Number.isFinite(Number(node.value)) ? Number(node.value) : 1 },
            { key: 'factor', type: 'float', value: Number.isFinite(Number(node.factor)) ? Number(node.factor) : 1 }
        ];
    }
    if (type === 'brightnessContrast') {
        return [
            { key: 'brightness', type: 'float', value: Number.isFinite(Number(node.brightness)) ? Number(node.brightness) : 0 },
            { key: 'contrast', type: 'float', value: Number.isFinite(Number(node.contrast)) ? Number(node.contrast) : 0 }
        ];
    }
    if (type === 'gamma') return [{ key: 'gamma', type: 'float', value: Number.isFinite(Number(node.gamma)) ? Number(node.gamma) : 1 }];
    if (type === 'invertColor') return [{ key: 'factor', type: 'float', value: Number.isFinite(Number(node.factor)) ? Number(node.factor) : 1 }];
    return [];
}

export function buildMaterialShaderGraphUniformLayout(graph, outputDependencies = null) {
    const clonedGraph = cloneMaterialShaderGraph(graph);
    const dependencies = outputDependencies || analyzeMaterialShaderGraph(clonedGraph).outputDependencies;
    const usedNodeIds = new Set();
    Object.values(dependencies || {}).forEach((nodeIds) => {
        if (!Array.isArray(nodeIds)) return;
        nodeIds.forEach((nodeId) => {
            if (nodeId) usedNodeIds.add(String(nodeId));
        });
    });

    const usedNames = new Set();
    const uniforms = [];
    clonedGraph.nodes
        .filter((node) => node && usedNodeIds.has(String(node.id || '')))
        .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
        .forEach((node) => {
            getNodeUniformSpecs(node)
                .filter((spec) => spec && spec.key)
                .forEach((spec) => {
                    uniforms.push(createUniformEntry(node, spec.key, spec.type, spec.value, usedNames, spec));
                });
        });

    const byNode = {};
    const byOutput = {};
    uniforms.forEach((uniform) => {
        if (!byNode[uniform.nodeId]) byNode[uniform.nodeId] = [];
        byNode[uniform.nodeId].push(uniform.name);
    });
    Object.entries(dependencies || {}).forEach(([outputKey, nodeIds]) => {
        const names = new Set();
        (Array.isArray(nodeIds) ? nodeIds : []).forEach((nodeId) => {
            (byNode[nodeId] || []).forEach((name) => names.add(name));
        });
        byOutput[outputKey] = [...names].sort();
    });

    return {
        uniforms,
        byNode,
        byOutput,
        signature: JSON.stringify(uniforms.map((uniform) => [uniform.name, uniform.type, uniform.value]))
    };
}

function analyzeMaterialShaderGraphInternal(source, resolveShaderToRgb = true) {
    const graph = source && source.userData && source.userData.shaderGraph
        ? source.userData.shaderGraph
        : source;
    const context = createGraphEvaluationContext(graph);
    const clonedGraph = context.graph;
    const outputValues = {};
    Object.keys(MATERIAL_OUTPUT_VALUE_SOCKETS).forEach((outputKey) => {
        outputValues[outputKey] = evaluateMaterialOutputValue(clonedGraph, outputKey, context);
    });
    let surfaceInfo = evaluateMaterialSurfaceInfo(clonedGraph, context);
    let resolvedOutputValues = outputValues;
    let texturePaths = resolveMaterialShaderGraphTexturePaths(clonedGraph, outputValues, surfaceInfo);
    let shaderToRgb = null;
    if (resolveShaderToRgb && surfaceInfo?.mode !== 'holdout' && !surfaceInfo?.holdoutCoverage) {
        const shaderToRgbInfo = findMaterialShaderToRgbInfo(clonedGraph);
        const sourceGraph = createShaderToRgbSourceGraph(clonedGraph, shaderToRgbInfo);
        if (shaderToRgbInfo && sourceGraph) {
            const sourceCompiledGraph = analyzeMaterialShaderGraphInternal(sourceGraph, false);
            shaderToRgb = {
                ...shaderToRgbInfo,
                sourceCompiledGraph
            };
            surfaceInfo = sourceCompiledGraph.surfaceInfo;
            resolvedOutputValues = sourceCompiledGraph.outputValues;
            texturePaths = sourceCompiledGraph.texturePaths;
        }
    }
    const outputDependencies = cloneOutputDependencies(context.outputDependencies);
    if (surfaceInfo?.holdoutCoverage) {
        outputDependencies.holdoutCoverage = collectMaterialShaderGraphLinkDependencies(
            clonedGraph, findMaterialOutputLink(clonedGraph, 'Surface')
        );
    }
    const vertexOffsetLink = findMaterialOutputLink(clonedGraph, 'Vertex Offset')
        || findMaterialOutputLink(clonedGraph, 'Displacement');
    if (vertexOffsetLink) {
        outputDependencies.vertexOffset = collectMaterialShaderGraphLinkDependencies(clonedGraph, vertexOffsetLink);
    }
    const topologySignature = JSON.stringify(createGraphSignatureObject(clonedGraph));
    const valueSignature = JSON.stringify({
        outputs: resolvedOutputValues,
        postLightingOutputs: shaderToRgb ? outputValues : null
    });
    const uniformLayout = buildMaterialShaderGraphUniformLayout(clonedGraph, outputDependencies);
    const textureSignature = createMaterialShaderGraphTextureSignatureFromPaths(texturePaths, uniformLayout);
    const materialPatch = buildMaterialPatch(resolvedOutputValues, texturePaths, surfaceInfo);
    if (surfaceInfo?.mode === 'unlit' && Object.values(outputDependencies).some((nodeIds) => (
        Array.isArray(nodeIds) && nodeIds.some((nodeId) => (
            normalizeShaderNodeType(clonedGraph.nodes.find((node) => node?.id === nodeId)?.type) === 'shadowMask'
        ))
    ))) {
        // A lit Three.js material supplies the shadow uniforms and coordinates.
        // The GPU patch still presents the graph's final color as unlit.
        materialPatch.renderState.surfaceMode = 'lit';
    }
    return {
        graph: clonedGraph,
        graphJson: JSON.stringify(clonedGraph),
        topologySignature,
        textureSignature,
        valueSignature,
        uniformLayoutSignature: uniformLayout.signature,
        texturePaths,
        outputValues: resolvedOutputValues,
        surfaceInfo: surfaceInfo ? JSON.parse(JSON.stringify(surfaceInfo)) : null,
        materialPatch,
        uniformLayout,
        outputDependencies,
        shaderToRgb,
        diagnostics: cloneGraphDiagnostics(context.diagnostics)
    };
}

export function analyzeMaterialShaderGraph(source) {
    return analyzeMaterialShaderGraphInternal(source, true);
}

export function compileMaterialShaderGraph(source) {
    return analyzeMaterialShaderGraph(source);
}

function isMaterialShaderGraphStructuralNodeKey(key) {
    return [
        'id',
        'type',
        'inputs',
        'outputs',
        'mapProp',
        'title',
        'attributeName',
        'uvChannel',
        'mappingType',
        'projectionPlane',
        'triplanarAxis',
        'dimensions',
        'heightChannel',
        'invert',
        'normalizeByObject',
        'shadingModel',
        'specular',
        'shininess',
        'shadowThreshold',
        'transparencyMode',
        'transparencyOverlap',
        'alphaThreshold'
    ].includes(String(key || ''));
}

export function patchCompiledMaterialShaderGraphNodeValue(compiledGraph, nodeId, key, value) {
    if (!compiledGraph || !nodeId || !key) {
        const graph = compiledGraph && compiledGraph.graph ? compiledGraph.graph : null;
        return compileMaterialShaderGraph(graph);
    }

    const graph = cloneMaterialShaderGraph(compiledGraph.graph);
    const node = graph.nodes.find((entry) => entry && entry.id === nodeId);
    if (!node) return compiledGraph;
    node[key] = value;

    if (compiledGraph.shaderToRgb || compiledGraph.surfaceInfo?.holdoutCoverage || isMaterialShaderGraphStructuralNodeKey(key)) {
        return compileMaterialShaderGraph(graph);
    }

    const affectedOutputKeys = Object.entries(compiledGraph.outputDependencies || {})
        .filter(([_outputKey, nodeIds]) => Array.isArray(nodeIds) && nodeIds.includes(nodeId))
        .map(([outputKey]) => outputKey);
    const graphJson = JSON.stringify(graph);

    if (affectedOutputKeys.length === 0) {
        return {
            ...compiledGraph,
            graph,
            graphJson
        };
    }

    const context = createGraphEvaluationContext(graph);
    const outputValues = { ...(compiledGraph.outputValues || {}) };
    affectedOutputKeys.forEach((outputKey) => {
        outputValues[outputKey] = evaluateMaterialOutputValue(context.graph, outputKey, context);
    });

    const outputDependencies = {
        ...cloneOutputDependencies(compiledGraph.outputDependencies),
        ...cloneOutputDependencies(context.outputDependencies)
    };
    const surfaceInfo = evaluateMaterialSurfaceInfo(context.graph, context);
    const texturePaths = resolveMaterialShaderGraphTexturePaths(context.graph, outputValues, surfaceInfo);
    const uniformLayout = buildMaterialShaderGraphUniformLayout(context.graph, outputDependencies);
    const topologySignature = JSON.stringify(createGraphSignatureObject(context.graph));
    const textureSignature = createMaterialShaderGraphTextureSignatureFromPaths(texturePaths, uniformLayout);
    const valueSignature = JSON.stringify(outputValues);

    return {
        graph: context.graph,
        graphJson,
        topologySignature,
        textureSignature,
        valueSignature,
        uniformLayoutSignature: uniformLayout.signature,
        texturePaths,
        outputValues,
        surfaceInfo: surfaceInfo ? JSON.parse(JSON.stringify(surfaceInfo)) : null,
        materialPatch: buildMaterialPatch(outputValues, texturePaths, surfaceInfo),
        uniformLayout,
        outputDependencies,
        diagnostics: cloneGraphDiagnostics(context.diagnostics)
    };
}

function outputValuesUseGeneratedTexture(outputValues) {
    return Object.values(outputValues || {}).some((entry) => entry && entry.kind === 'colorRampTexture');
}

function outputValuesRequireFullMaterialApply(outputValues) {
    return Object.values(outputValues || {}).some((entry) => (
        entry
        && (
            entry.kind === 'texture'
            || entry.kind === 'colorRampTexture'
            || entry.kind === 'normalTexture'
            || entry.kind === 'bumpTexture'
        )
    ));
}

function isShaderGraphAlphaTextureLikeValue(alphaValue) {
    return !!(
        alphaValue
        && (
            alphaValue.kind === 'texture'
            || alphaValue.kind === 'colorRampTexture'
        )
    );
}

function shaderGraphGpuProgramHandlesAlpha(graphProgram) {
    return !!(
        graphProgram
        && graphProgram.expressions
        && graphProgram.expressions.alpha
        && graphProgram.expressions.alpha.glslType === 'float'
    );
}

function shaderGraphAlphaValueNeedsTransparency(alphaValue) {
    if (!alphaValue) return false;
    if (alphaValue.kind === 'float') return clamp01(alphaValue.value, 1) < 0.999;
    return isShaderGraphAlphaTextureLikeValue(alphaValue);
}

function applyMaterialShaderGraphBlendState(material, renderState, THREERef = null) {
    if (!material) return;
    const blendMode = renderState && renderState.blendMode === 'additive' ? 'additive' : 'normal';
    if ('depthWrite' in material) material.depthWrite = blendMode === 'additive' ? false : true;
    if (!THREERef) {
        if ('blending' in material) material.blending = blendMode;
        return;
    }
    if (blendMode === 'additive') {
        if ('blending' in material && THREERef.CustomBlending !== undefined) material.blending = THREERef.CustomBlending;
        if ('blendEquation' in material && THREERef.AddEquation !== undefined) material.blendEquation = THREERef.AddEquation;
        if ('blendSrc' in material && THREERef.OneFactor !== undefined) material.blendSrc = THREERef.OneFactor;
        if ('blendDst' in material && THREERef.OneFactor !== undefined) material.blendDst = THREERef.OneFactor;
        if ('blendEquationAlpha' in material && THREERef.AddEquation !== undefined) material.blendEquationAlpha = THREERef.AddEquation;
        if ('blendSrcAlpha' in material && THREERef.OneFactor !== undefined) material.blendSrcAlpha = THREERef.OneFactor;
        if ('blendDstAlpha' in material && THREERef.OneFactor !== undefined) material.blendDstAlpha = THREERef.OneFactor;
        return;
    }
    if ('blending' in material && THREERef.NormalBlending !== undefined) material.blending = THREERef.NormalBlending;
    if ('blendSrc' in material && THREERef.SrcAlphaFactor !== undefined) material.blendSrc = THREERef.SrcAlphaFactor;
    if ('blendDst' in material && THREERef.OneMinusSrcAlphaFactor !== undefined) material.blendDst = THREERef.OneMinusSrcAlphaFactor;
    if ('blendEquation' in material && THREERef.AddEquation !== undefined) material.blendEquation = THREERef.AddEquation;
    if ('blendSrcAlpha' in material && THREERef.OneFactor !== undefined) material.blendSrcAlpha = THREERef.OneFactor;
    if ('blendDstAlpha' in material && THREERef.OneMinusSrcAlphaFactor !== undefined) material.blendDstAlpha = THREERef.OneMinusSrcAlphaFactor;
    if ('blendEquationAlpha' in material && THREERef.AddEquation !== undefined) material.blendEquationAlpha = THREERef.AddEquation;
}

const MATERIAL_SHADER_GRAPH_NATIVE_MODEL_TYPES = Object.freeze({
    pbr: 'MeshStandardMaterial',
    phong: 'MeshPhongMaterial',
    lambert: 'MeshLambertMaterial',
    toon: 'MeshToonMaterial'
});

const MATERIAL_SHADER_GRAPH_NATIVE_MODEL_FLAGS = Object.freeze([
    'isMeshStandardMaterial',
    'isMeshPhysicalMaterial',
    'isMeshPhongMaterial',
    'isMeshLambertMaterial',
    'isMeshToonMaterial',
    'isMeshBasicMaterial'
]);

const MATERIAL_SHADER_GRAPH_NATIVE_RESET_KEYS = new Set([
    'type',
    'defines',
    'onBeforeCompile',
    'customProgramCacheKey',
    ...MATERIAL_SHADER_GRAPH_NATIVE_MODEL_FLAGS
]);

function getMaterialShaderGraphNativeModelType(material, renderState) {
    if (renderState && renderState.surfaceMode === 'unlit') return '';
    const shadingModel = normalizePrincipledShadingModel(renderState && renderState.shadingModel);
    if (shadingModel === 'pbr' && material && material.isMeshPhysicalMaterial) return 'MeshPhysicalMaterial';
    return MATERIAL_SHADER_GRAPH_NATIVE_MODEL_TYPES[shadingModel] || MATERIAL_SHADER_GRAPH_NATIVE_MODEL_TYPES.pbr;
}

function materialUsesShaderGraphNativeModel(material, targetType) {
    if (!material || !targetType) return true;
    if (String(material.type || '') !== targetType) return false;
    if (targetType === 'MeshStandardMaterial') return !!material.isMeshStandardMaterial && !material.isMeshPhysicalMaterial;
    if (targetType === 'MeshPhysicalMaterial') return !!material.isMeshPhysicalMaterial;
    if (targetType === 'MeshPhongMaterial') return !!material.isMeshPhongMaterial;
    if (targetType === 'MeshLambertMaterial') return !!material.isMeshLambertMaterial;
    if (targetType === 'MeshToonMaterial') return !!material.isMeshToonMaterial;
    return true;
}

function collectShaderGraphNativeMaterialKeys(THREERef) {
    const keys = new Set();
    Object.values(MATERIAL_SHADER_GRAPH_NATIVE_MODEL_TYPES).forEach((type) => {
        const MaterialClass = THREERef && THREERef[type];
        if (typeof MaterialClass !== 'function') return;
        const template = new MaterialClass();
        Object.keys(template).forEach((key) => keys.add(key));
    });
    if (THREERef && typeof THREERef.MeshPhysicalMaterial === 'function') {
        const template = new THREERef.MeshPhysicalMaterial();
        Object.keys(template).forEach((key) => keys.add(key));
    }
    if (THREERef && typeof THREERef.MeshBasicMaterial === 'function') {
        const template = new THREERef.MeshBasicMaterial();
        Object.keys(template).forEach((key) => keys.add(key));
    }
    return keys;
}

function applyMaterialShaderGraphNativeModel(material, renderState, THREERef = null) {
    if (!material || !THREERef) return false;
    const targetType = getMaterialShaderGraphNativeModelType(material, renderState);
    if (!targetType || materialUsesShaderGraphNativeModel(material, targetType)) return false;

    const MaterialClass = THREERef[targetType];
    if (typeof MaterialClass !== 'function') return false;

    clearMaterialShaderGraphGpuBackend(material);
    if (typeof material.dispose === 'function') material.dispose();

    const template = new MaterialClass();
    const templateKeys = new Set(Object.keys(template));
    const nativeMaterialKeys = collectShaderGraphNativeMaterialKeys(THREERef);
    const preservedValues = new Map();

    templateKeys.forEach((key) => {
        if (MATERIAL_SHADER_GRAPH_NATIVE_RESET_KEYS.has(key)) return;
        if (Object.prototype.hasOwnProperty.call(material, key)) preservedValues.set(key, material[key]);
    });

    nativeMaterialKeys.forEach((key) => {
        if (templateKeys.has(key)) return;
        const descriptor = Object.getOwnPropertyDescriptor(material, key);
        if (descriptor && descriptor.configurable !== false) delete material[key];
    });

    Object.setPrototypeOf(material, Object.getPrototypeOf(template));
    templateKeys.forEach((key) => {
        material[key] = preservedValues.has(key) ? preservedValues.get(key) : template[key];
    });

    material.needsUpdate = true;
    material.uniformsNeedUpdate = true;
    return true;
}

function applyMaterialShaderGraphSurfaceState(material, renderState) {
    if (!material) return;
    material.userData = material.userData || {};
    if (renderState?.holdout) material.userData.shaderGraphHoldout = true;
    else delete material.userData.shaderGraphHoldout;
    const shadingModel = ['phong', 'lambert', 'toon'].includes(String(renderState && renderState.shadingModel || ''))
        ? String(renderState.shadingModel)
        : 'pbr';
    material.userData.shaderGraphShadingModel = shadingModel;
    if (shadingModel === 'phong') {
        const specular = clamp01(renderState && renderState.phongSpecular, 0.5);
        if (material.specular && typeof material.specular.setRGB === 'function') {
            material.specular.setRGB(specular, specular, specular);
        }
        if ('shininess' in material) {
            material.shininess = Math.max(1, Math.min(120, Number(renderState && renderState.phongShininess) || 30));
        }
    }
    if (shadingModel === 'toon') {
        material.toonLightThreshold = clamp01(renderState && renderState.toonLightThreshold, 0.7);
    } else if (Object.prototype.hasOwnProperty.call(material, 'toonLightThreshold')) {
        delete material.toonLightThreshold;
    }
}

function applyMaterialShaderGraphAlphaState(material, materialPatch, outputValues, graphProgram = null) {
    if (!material || !('opacity' in material)) return;
    const renderState = materialPatch && materialPatch.renderState ? materialPatch.renderState : {};
    const forceTransparent = !!(renderState && renderState.blendMode === 'additive');
    const alphaValue = outputValues && outputValues.alpha ? outputValues.alpha : null;
    // The Shader Graph Alpha socket supplies image opacity, while ordinary alpha maps use green.
    if (material.alphaMap && alphaValue?.kind === 'texture' && alphaValue.channel === 'Alpha') {
        material.userData._edgeAlphaMapUsesAlpha = true;
    } else {
        delete material.userData._edgeAlphaMapUsesAlpha;
    }
    const transparencyMode = normalizeMaterialShaderTransparencyMode(renderState.transparencyMode);
    const alphaThreshold = clamp01(renderState.alphaThreshold, 0.5);
    material.transparencyOverlap = !(transparencyMode === 'blended' && renderState.transparencyOverlap === false);
    const hasAlpha = (
        forceTransparent
        || shaderGraphAlphaValueNeedsTransparency(alphaValue)
        || shaderGraphGpuProgramHandlesAlpha(graphProgram)
        || material.alphaMap
    );

    if ('alphaHash' in material) material.alphaHash = false;
    if ('alphaToCoverage' in material) material.alphaToCoverage = false;
    if ('alphaTest' in material) material.alphaTest = 0;

    if ('opacity' in materialPatch.scalars && alphaValue && alphaValue.kind === 'float') {
        material.opacity = clamp01(materialPatch.scalars.opacity, material.opacity);
    } else if (hasAlpha) {
        material.opacity = 1;
    }

    if (!hasAlpha) {
        material.transparent = forceTransparent || material.opacity < 1;
        return;
    }

    if (forceTransparent || transparencyMode === 'blended') {
        material.transparent = true;
        if ('depthWrite' in material) material.depthWrite = false;
        if (material.transparencyOverlap === false && 'alphaTest' in material) material.alphaTest = 0.000001;
        return;
    }

    material.transparent = false;
    if ('depthWrite' in material) material.depthWrite = true;

    if (transparencyMode === 'dithered') {
        if ('alphaHash' in material) material.alphaHash = true;
        if ('alphaTest' in material) material.alphaTest = 0.02;
        return;
    }

    if (transparencyMode === 'cutout') {
        if ('alphaTest' in material) material.alphaTest = Math.max(alphaThreshold, 0.000001);
    }
}

const materialGraphRuntimeCache = typeof WeakMap === 'function' ? new WeakMap() : null;

export function applyMaterialShaderGraphUniformPatch(material, options = {}) {
    if (!material) return false;
    const THREERef = options.THREE || null;
    const markNeedsUpdate = options.markNeedsUpdate !== false;
    const outputValues = options.outputValues || getMaterialShaderGraphOutputValues(material);
    const materialPatch = options.materialPatch || buildMaterialPatch(outputValues, options.texturePaths, options.surfaceInfo);
    const canPatchSampledTextures = options.allowSampledTextureUniformPatch === true
        && !outputValuesUseGeneratedTexture(outputValues);
    if (outputValuesRequireFullMaterialApply(outputValues) && !canPatchSampledTextures) return false;
    if (applyMaterialShaderGraphNativeModel(material, materialPatch.renderState, THREERef)) return false;
    const graphProgram = options.gpuProgram !== undefined
        ? options.gpuProgram
        : getMaterialShaderGraphGpuProgramForMaterial(material, options.compiledGraph || null, options);
    let requiresUniformRefresh = false;

    setMaterialGraphDefaults(material, THREERef);

    if (materialPatch.colors.color) {
        setMaterialColorProperty(material, 'color', materialPatch.colors.color, THREERef);
    }

    if (materialPatch.colors.emissive && material.emissive !== undefined) {
        setMaterialColorProperty(material, 'emissive', materialPatch.colors.emissive, THREERef);
    }
    if ('emissiveIntensity' in materialPatch.scalars && 'emissiveIntensity' in material) {
        material.emissiveIntensity = materialPatch.scalars.emissiveIntensity;
    }
    if ('roughness' in materialPatch.scalars && 'roughness' in material) {
        material.roughness = clamp01(materialPatch.scalars.roughness, material.roughness);
    }
    if ('metalness' in materialPatch.scalars && 'metalness' in material) {
        material.metalness = clamp01(materialPatch.scalars.metalness, material.metalness);
    }
    if (materialPatch.vectors && materialPatch.vectors.normalScale && 'normalScale' in material) {
        requiresUniformRefresh = true;
        setMaterialVector2Property(material, 'normalScale', materialPatch.vectors.normalScale[0], materialPatch.vectors.normalScale[1], THREERef);
    }
    if ('bumpScale' in materialPatch.scalars && 'bumpScale' in material) {
        requiresUniformRefresh = true;
        material.bumpScale = Math.max(0, Number(materialPatch.scalars.bumpScale) || 0);
    }
    applyMaterialShaderGraphBlendState(material, materialPatch.renderState, THREERef);
    applyMaterialShaderGraphSurfaceState(material, materialPatch.renderState);
    applyMaterialShaderGraphAlphaState(material, materialPatch, outputValues, graphProgram);

    if (materialPatch.renderState && materialPatch.renderState.surfaceMode === 'unlit') {
        applyNativeUnlitMaterialSurface(material, outputValues.baseColor || null, THREERef);
    }

    if (markNeedsUpdate || requiresUniformRefresh) material.needsUpdate = true;
    material.uniformsNeedUpdate = true;
    return true;
}

function cloneDirtyFlags(flags) {
    return {
        topologyDirty: !!(flags && flags.topologyDirty),
        textureDirty: !!(flags && flags.textureDirty),
        uniformDirty: !!(flags && flags.uniformDirty),
        renderStateDirty: !!(flags && flags.renderStateDirty)
    };
}

export class MaterialGraphRuntime {
    constructor(material, options = {}) {
        this.material = material || null;
        this.options = { ...options };
        this.compiledGraph = compileMaterialShaderGraph(material && material.userData ? material.userData.shaderGraph : null);
        this.graph = cloneMaterialShaderGraph(this.compiledGraph.graph);
        this.graphJson = this.compiledGraph.graphJson;
        this.topologySignature = this.compiledGraph.topologySignature;
        this.textureSignature = this.compiledGraph.textureSignature;
        this.valueSignature = this.compiledGraph.valueSignature;
        this.uniformLayoutSignature = this.compiledGraph.uniformLayoutSignature;
        this.dirtyFlags = {
            topologyDirty: true,
            textureDirty: true,
            uniformDirty: true,
            renderStateDirty: true
        };
        if (this.material) {
            this.material.userData = this.material.userData || {};
            this.material.userData.shaderGraph = cloneMaterialShaderGraph(this.graph);
        }
    }

    setOptions(options = {}) {
        this.options = { ...this.options, ...options };
        return this;
    }

    setCompiledGraph(nextCompiledGraph) {
        const nextGraph = nextCompiledGraph.graph;
        const nextGraphJson = nextCompiledGraph.graphJson;
        const nextTopologySignature = nextCompiledGraph.topologySignature;
        const nextTextureSignature = nextCompiledGraph.textureSignature;
        const nextValueSignature = nextCompiledGraph.valueSignature;
        const nextUniformLayoutSignature = nextCompiledGraph.uniformLayoutSignature;
        const previousRenderStateSignature = JSON.stringify(
            this.compiledGraph && this.compiledGraph.materialPatch
                ? (this.compiledGraph.materialPatch.renderState || {})
                : {}
        );
        const nextRenderStateSignature = JSON.stringify(
            nextCompiledGraph && nextCompiledGraph.materialPatch
                ? (nextCompiledGraph.materialPatch.renderState || {})
                : {}
        );

        this.graph = nextGraph;
        this.compiledGraph = nextCompiledGraph;
        if (this.material) {
            this.material.userData = this.material.userData || {};
            this.material.userData.shaderGraph = cloneMaterialShaderGraph(nextGraph);
        }

        if (nextTopologySignature !== this.topologySignature) {
            this.dirtyFlags.topologyDirty = true;
            this.dirtyFlags.renderStateDirty = true;
        }
        if (nextTextureSignature !== this.textureSignature) {
            this.dirtyFlags.textureDirty = true;
        }
        if (nextValueSignature !== this.valueSignature || nextUniformLayoutSignature !== this.uniformLayoutSignature) {
            this.dirtyFlags.uniformDirty = true;
        }
        if (nextRenderStateSignature !== previousRenderStateSignature) {
            this.dirtyFlags.renderStateDirty = true;
        }

        this.graphJson = nextGraphJson;
        this.topologySignature = nextTopologySignature;
        this.textureSignature = nextTextureSignature;
        this.valueSignature = nextValueSignature;
        this.uniformLayoutSignature = nextUniformLayoutSignature;
        return cloneDirtyFlags(this.dirtyFlags);
    }

    setGraph(graph) {
        return this.setCompiledGraph(compileMaterialShaderGraph(graph));
    }

    patchNodeValue(nodeId, key, value) {
        if (!nodeId || !key) return cloneDirtyFlags(this.dirtyFlags);
        const graph = cloneMaterialShaderGraph(this.graph);
        const node = graph.nodes.find((entry) => entry && entry.id === nodeId);
        if (!node) return cloneDirtyFlags(this.dirtyFlags);
        const previous = JSON.stringify(node[key]);
        const next = JSON.stringify(value);
        if (previous === next) return cloneDirtyFlags(this.dirtyFlags);
        if (isMaterialShaderGraphStructuralNodeKey(key)) {
            node[key] = value;
            return this.setGraph(graph);
        }
        return this.setCompiledGraph(patchCompiledMaterialShaderGraphNodeValue(this.compiledGraph, nodeId, key, value));
    }

    patchLinks(links) {
        const graph = cloneMaterialShaderGraph(this.graph);
        const nextLinks = Array.isArray(links)
            ? links.map((link) => ({
                from: String(link && link.from || ''),
                fromSocket: String(link && link.fromSocket || ''),
                to: String(link && link.to || ''),
                toSocket: String(link && link.toSocket || '')
            })).filter((link) => link.from && link.fromSocket && link.to && link.toSocket)
            : [];
        const previous = JSON.stringify(graph.links || []);
        const next = JSON.stringify(nextLinks);
        if (previous === next) return cloneDirtyFlags(this.dirtyFlags);
        graph.links = nextLinks;
        const flags = this.setGraph(graph);
        this.dirtyFlags.topologyDirty = true;
        this.dirtyFlags.renderStateDirty = true;
        return {
            ...flags,
            topologyDirty: true,
            renderStateDirty: true
        };
    }

    apply(options = {}) {
        if (!this.material) return false;
        const applyOptions = { ...this.options, ...options };
        this.material.userData = this.material.userData || {};
        applyOptions.applyRevision = beginMaterialShaderGraphApplyRevision(this.material, applyOptions.applyRevision);
        this.material.userData.shaderGraph = cloneMaterialShaderGraph(this.graph);
        this.compiledGraph = this.compiledGraph || compileMaterialShaderGraph(this.graph);
        if (this.compiledGraph.diagnostics && this.compiledGraph.diagnostics.length > 0) {
            this.material.userData.shaderGraphDiagnostics = cloneGraphDiagnostics(this.compiledGraph.diagnostics);
        } else {
            delete this.material.userData.shaderGraphDiagnostics;
        }

        const forceApply = !!applyOptions.forceApply;
        const hasDirtyWork = (
            forceApply
            || this.dirtyFlags.topologyDirty
            || this.dirtyFlags.textureDirty
            || this.dirtyFlags.uniformDirty
            || this.dirtyFlags.renderStateDirty
        );
        if (!hasDirtyWork) return false;

        const canUseUniformPatch = (
            !forceApply
            && this.dirtyFlags.uniformDirty
            && !this.dirtyFlags.topologyDirty
            && !this.dirtyFlags.textureDirty
            && !this.dirtyFlags.renderStateDirty
        );

        let applied = false;
        let appliedUniformPatch = false;
        if (canUseUniformPatch) {
            applied = applyMaterialShaderGraphUniformPatch(this.material, {
                ...applyOptions,
                markNeedsUpdate: false,
                allowSampledTextureUniformPatch: true,
                outputValues: this.compiledGraph.outputValues,
                texturePaths: this.compiledGraph.texturePaths,
                materialPatch: this.compiledGraph.materialPatch,
                compiledGraph: this.compiledGraph
            });
            appliedUniformPatch = applied;
        }
        if (!applied) {
            applyMaterialShaderGraphToMaterial(this.material, {
                ...applyOptions,
                compiledGraph: this.compiledGraph
            });
            applied = true;
        }
        if (appliedUniformPatch) {
            const graphProgram = getMaterialShaderGraphGpuProgramForMaterial(this.material, this.compiledGraph, applyOptions);
            if (graphProgram) applyMaterialShaderGraphGpuBackend(this.material, this.compiledGraph, applyOptions);
            else clearMaterialShaderGraphGpuBackend(this.material);
        }

        this.dirtyFlags.topologyDirty = false;
        this.dirtyFlags.textureDirty = false;
        this.dirtyFlags.uniformDirty = false;
        this.dirtyFlags.renderStateDirty = false;
        this.graph = cloneMaterialShaderGraph(this.compiledGraph.graph);
        this.graphJson = this.compiledGraph.graphJson;
        this.topologySignature = this.compiledGraph.topologySignature;
        this.textureSignature = this.compiledGraph.textureSignature;
        this.valueSignature = this.compiledGraph.valueSignature;
        this.uniformLayoutSignature = this.compiledGraph.uniformLayoutSignature;
        if (typeof this.material._edgeReapplyLightingOverride === 'function') {
            this.material._edgeReapplyLightingOverride();
        }
        return applied;
    }

    applyToMaterial(material = this.material, options = {}) {
        if (material && material !== this.material) {
            this.material = material;
            this.material.userData = this.material.userData || {};
            this.material.userData.shaderGraph = cloneMaterialShaderGraph(this.graph);
            this.dirtyFlags.topologyDirty = true;
            this.dirtyFlags.textureDirty = true;
            this.dirtyFlags.uniformDirty = true;
            this.dirtyFlags.renderStateDirty = true;
        }
        return this.apply(options);
    }

    getDirtyFlags() {
        return cloneDirtyFlags(this.dirtyFlags);
    }

    getCompiledGraph() {
        return {
            graph: cloneMaterialShaderGraph(this.compiledGraph && this.compiledGraph.graph),
            graphJson: this.compiledGraph ? this.compiledGraph.graphJson : '',
            topologySignature: this.compiledGraph ? this.compiledGraph.topologySignature : '',
            textureSignature: this.compiledGraph ? this.compiledGraph.textureSignature : '',
            valueSignature: this.compiledGraph ? this.compiledGraph.valueSignature : '',
            uniformLayoutSignature: this.compiledGraph ? this.compiledGraph.uniformLayoutSignature : '',
            texturePaths: { ...((this.compiledGraph && this.compiledGraph.texturePaths) || {}) },
            outputValues: JSON.parse(JSON.stringify((this.compiledGraph && this.compiledGraph.outputValues) || {})),
            surfaceInfo: JSON.parse(JSON.stringify((this.compiledGraph && this.compiledGraph.surfaceInfo) || null)),
            materialPatch: JSON.parse(JSON.stringify((this.compiledGraph && this.compiledGraph.materialPatch) || {})),
            uniformLayout: cloneUniformLayout(this.compiledGraph && this.compiledGraph.uniformLayout),
            outputDependencies: cloneOutputDependencies(this.compiledGraph && this.compiledGraph.outputDependencies),
            shaderToRgb: this.compiledGraph && this.compiledGraph.shaderToRgb
                ? JSON.parse(JSON.stringify(this.compiledGraph.shaderToRgb))
                : null,
            diagnostics: cloneGraphDiagnostics(this.compiledGraph && this.compiledGraph.diagnostics)
        };
    }
}

export function getMaterialGraphRuntime(material, options = {}) {
    if (!material) return null;
    if (!materialGraphRuntimeCache) return new MaterialGraphRuntime(material, options);
    let runtime = materialGraphRuntimeCache.get(material);
    if (!runtime || runtime.material !== material) {
        runtime = new MaterialGraphRuntime(material, options);
        materialGraphRuntimeCache.set(material, runtime);
    } else {
        runtime.setOptions(options);
    }
    return runtime;
}

export function applyShaderGraphMaterialState(material, options = {}) {
    if (!material) return false;
    material.userData = material.userData || {};
    const graph = options.graph || material.userData.shaderGraph;
    if (graph) material.userData.shaderGraph = cloneMaterialShaderGraph(graph);
    else ensureMaterialShaderGraph(material);
    const runtime = getMaterialGraphRuntime(material, options);
    if (!runtime) return false;
    if (options.compiledGraph) runtime.setCompiledGraph(options.compiledGraph);
    else runtime.setGraph(material.userData.shaderGraph);
    return runtime.apply(options);
}

export function applyMaterialShaderGraphToMaterial(material, options = {}) {
    if (!material) return {};
    material.userData = material.userData || {};
    const applyRevision = beginMaterialShaderGraphApplyRevision(material, options.applyRevision);
    const compiledGraph = options.compiledGraph || analyzeMaterialShaderGraph(material);
    material.userData.shaderGraph = cloneMaterialShaderGraph(compiledGraph.graph);
    if (compiledGraph.diagnostics && compiledGraph.diagnostics.length > 0) {
        material.userData.shaderGraphDiagnostics = cloneGraphDiagnostics(compiledGraph.diagnostics);
    } else {
        delete material.userData.shaderGraphDiagnostics;
    }
    const texturePaths = compiledGraph.texturePaths || {};
    assignMaterialTexturePaths(material, texturePaths);
    const loadTexture = typeof options.loadTexture === 'function' ? options.loadTexture : null;
    const onAsyncTextureLoaded = typeof options.onAsyncTextureLoaded === 'function' ? options.onAsyncTextureLoaded : null;
    const THREERef = options.THREE || null;
    const disposeTextures = options.disposeTextures !== false;
    const colorTextureProps = new Set(['map', 'emissiveMap']);
    const nextTextures = new Set();
    const reusableGeneratedTextures = {};
    const outputValues = compiledGraph.outputValues || {};
    const materialPatch = compiledGraph.materialPatch || buildMaterialPatch(outputValues, texturePaths, compiledGraph.surfaceInfo);
    const surfaceMode = materialPatch.renderState && materialPatch.renderState.surfaceMode === 'unlit' ? 'unlit' : 'lit';
    const opticsCaptureSettings = getMaterialShaderGraphOpticsCaptureSettings(compiledGraph.graph);
    let requiresMaterialProgramUpdate = applyMaterialShaderGraphNativeModel(material, materialPatch.renderState, THREERef);
    const gpuProgram = getMaterialShaderGraphGpuProgramForMaterial(material, compiledGraph, options);
    const gpuHandledOutputs = getMaterialShaderGraphGpuHandledOutputKeys(gpuProgram);
    const gpuHandledMapProps = getMaterialShaderGraphGpuHandledMapProps(gpuProgram);
    const markMaterialUpdated = () => {
        requiresMaterialProgramUpdate = true;
        material.needsUpdate = true;
        material.uniformsNeedUpdate = true;
    };

    Object.keys(MATERIAL_MAP_NODE_SPECS).forEach((mapProp) => {
        const outputValue = getMaterialShaderGraphOutputValueForMapProp(outputValues, mapProp);
        const isGeneratedTextureOutput = outputValue && outputValue.kind === 'colorRampTexture';
        const isGpuHandledMapProp = gpuHandledMapProps.has(mapProp);
        const path = (isGeneratedTextureOutput || isGpuHandledMapProp) ? '' : (texturePaths[mapProp] || '');
        const previousTexture = material[mapProp];
        if (isGeneratedTextureOutput && shouldDisposeShaderGraphPreviewTexture(previousTexture)) {
            reusableGeneratedTextures[mapProp] = previousTexture;
        }
        if (path && loadTexture) {
            const sourceImageTextureNode = getSourceImageTextureNodeForMapProp(compiledGraph, mapProp, outputValue);
            const texture = loadTexture(path, mapProp, createShaderGraphTextureLoadOptions(sourceImageTextureNode, material, {
                repeatWrapping: !!sourceImageTextureNode,
                onLoad: (loadedTexture = null) => {
                    if (!isMaterialShaderGraphApplyRevisionCurrent(material, applyRevision)) return;
                    const readyTexture = loadedTexture || material[mapProp] || null;
                    if (!readyTexture) return;
                    applyImageTextureNodeTransform(readyTexture, sourceImageTextureNode);
                    material.uniformsNeedUpdate = true;
                    if (onAsyncTextureLoaded) {
                        onAsyncTextureLoaded({
                            material,
                            texture: readyTexture,
                            mapProp,
                            kind: 'map'
                        });
                    }
                }
            }));
            if (texture) {
                applyImageTextureNodeTransform(texture, sourceImageTextureNode);
                texture.name = texture.name || path.split('/').pop();
                if (THREERef) {
                    if (colorTextureProps.has(mapProp)) {
                        if ('colorSpace' in texture && THREERef.SRGBColorSpace !== undefined) texture.colorSpace = THREERef.SRGBColorSpace;
                        if ('encoding' in texture && THREERef.sRGBEncoding !== undefined) texture.encoding = THREERef.sRGBEncoding;
                    } else {
                        if ('colorSpace' in texture && THREERef.NoColorSpace !== undefined) texture.colorSpace = THREERef.NoColorSpace;
                        if ('encoding' in texture && THREERef.LinearEncoding !== undefined) texture.encoding = THREERef.LinearEncoding;
                    }
                }
                material[mapProp] = texture;
                nextTextures.add(texture);
            } else {
                material[mapProp] = null;
            }
        } else {
            material[mapProp] = null;
        }
        if ((previousTexture != null || material[mapProp] != null) && previousTexture !== material[mapProp]) {
            requiresMaterialProgramUpdate = true;
        }
        if (
            (disposeTextures || shouldDisposeShaderGraphPreviewTexture(previousTexture))
            && previousTexture
            && previousTexture !== material[mapProp]
            && previousTexture !== reusableGeneratedTextures[mapProp]
            && !nextTextures.has(previousTexture)
            && previousTexture.isTexture
            && typeof previousTexture.dispose === 'function'
        ) {
            previousTexture.dispose();
        }
    });

    setMaterialGraphDefaults(material, THREERef);

    if (materialPatch.colors.color) {
        setMaterialColorProperty(material, 'color', materialPatch.colors.color, THREERef);
    }
    if (!gpuHandledOutputs.has('baseColor') && outputValues.baseColor && outputValues.baseColor.kind === 'colorRampTexture' && loadTexture) {
        setMaterialColorWhite(material, THREERef);
        const colorRampSourceNode = getColorRampSourceImageTextureNodeForMapProp(compiledGraph, 'map');
        let sourceTexture = null;
        const handleSourceTextureLoaded = (loadedTexture = null) => {
            if (!isMaterialShaderGraphApplyRevisionCurrent(material, applyRevision)) return;
            const readyTexture = loadedTexture || sourceTexture;
            if (!readyTexture) return;
            applyImageTextureNodeTransform(readyTexture, colorRampSourceNode);
            const previousMap = material.map;
            const applied = applyColorRampTextureToMaterial(
                material,
                readyTexture,
                outputValues.baseColor,
                THREERef,
                () => { material.uniformsNeedUpdate = true; },
                nextTextures,
                reusableGeneratedTextures.map
            );
            if (applied && previousMap && previousMap !== readyTexture && previousMap !== material.map && previousMap.isTexture && typeof previousMap.dispose === 'function') {
                previousMap.dispose();
            }
            material.uniformsNeedUpdate = true;
            if (onAsyncTextureLoaded) {
                onAsyncTextureLoaded({
                    material,
                    texture: readyTexture,
                    mapProp: 'map',
                    kind: 'color-ramp-map'
                });
            }
        };
        sourceTexture = loadTexture(outputValues.baseColor.value, 'map', createShaderGraphTextureLoadOptions(colorRampSourceNode, material, {
            repeatWrapping: true,
            onLoad: handleSourceTextureLoaded
        }));
        applyImageTextureNodeTransform(sourceTexture, colorRampSourceNode);
        applyColorRampTextureToMaterial(
            material,
            sourceTexture,
            outputValues.baseColor,
            THREERef,
            markMaterialUpdated,
            nextTextures,
            reusableGeneratedTextures.map
        );
    }
    if (materialPatch.colors.emissive && material.emissive !== undefined) {
        setMaterialColorProperty(material, 'emissive', materialPatch.colors.emissive, THREERef);
    }
    if ('emissiveIntensity' in materialPatch.scalars && 'emissiveIntensity' in material) {
        material.emissiveIntensity = materialPatch.scalars.emissiveIntensity;
    }
    if ('roughness' in materialPatch.scalars && 'roughness' in material) {
        material.roughness = clamp01(materialPatch.scalars.roughness, material.roughness);
    }
    if ('metalness' in materialPatch.scalars && 'metalness' in material) {
        material.metalness = clamp01(materialPatch.scalars.metalness, material.metalness);
    }
    if (materialPatch.vectors && materialPatch.vectors.normalScale && 'normalScale' in material) {
        setMaterialVector2Property(material, 'normalScale', materialPatch.vectors.normalScale[0], materialPatch.vectors.normalScale[1], THREERef);
        requiresMaterialProgramUpdate = true;
    }
    if ('bumpScale' in materialPatch.scalars && 'bumpScale' in material) {
        material.bumpScale = Math.max(0, Number(materialPatch.scalars.bumpScale) || 0);
        requiresMaterialProgramUpdate = true;
    }
    const previousTransparent = material.transparent;
    const previousBlending = material.blending;
    const previousDepthWrite = material.depthWrite;
    const previousAlphaHash = material.alphaHash;
    const previousAlphaTest = material.alphaTest;
    const previousAlphaToCoverage = material.alphaToCoverage;
    applyMaterialShaderGraphBlendState(material, materialPatch.renderState, THREERef);
    applyMaterialShaderGraphSurfaceState(material, materialPatch.renderState);
    applyMaterialShaderGraphAlphaState(material, materialPatch, outputValues, gpuProgram);
    if (surfaceMode === 'unlit' && !gpuHandledOutputs.has('baseColor')) {
        const unlitApplied = applyNativeUnlitMaterialSurface(material, outputValues.baseColor || compiledGraph.surfaceInfo && compiledGraph.surfaceInfo.baseColor || null, THREERef);
        if (unlitApplied && material.emissiveMap && material.emissiveMap !== material.map) {
            requiresMaterialProgramUpdate = true;
        }
    }
    if (previousTransparent !== material.transparent) requiresMaterialProgramUpdate = true;
    if (previousBlending !== material.blending) requiresMaterialProgramUpdate = true;
    if (previousDepthWrite !== material.depthWrite) requiresMaterialProgramUpdate = true;
    if (previousAlphaHash !== material.alphaHash) requiresMaterialProgramUpdate = true;
    if (previousAlphaTest !== material.alphaTest) requiresMaterialProgramUpdate = true;
    if (previousAlphaToCoverage !== material.alphaToCoverage) requiresMaterialProgramUpdate = true;

    material.uniformsNeedUpdate = true;
    if (requiresMaterialProgramUpdate) material.needsUpdate = true;
    material.userData._hasOpticsSceneCapture = !!opticsCaptureSettings.usesSceneCapture;
    material.userData._hasOpticsRefraction = !!opticsCaptureSettings.usesRefraction;
    material.userData._hasDepthFactorLayerSource = !!(
        gpuProgram
        && Array.isArray(gpuProgram.uniforms)
        && gpuProgram.uniforms.some((uniform) => uniform && uniform.shaderGraphSource === 'zDepth')
    );
    if (gpuProgram) applyMaterialShaderGraphGpuBackend(material, compiledGraph, { ...options, applyRevision });
    else clearMaterialShaderGraphGpuBackend(material);
    return texturePaths;
}
