const DEFAULT_LAYER_BLEND_MODE = 0;
const DEFAULT_LAYER_MAPPING_TYPE = 0;
const DEFAULT_LAYER_SOURCE_TYPE = 0;
const MAX_LAYER_SOURCE_TYPE = 5;
const DEFAULT_LAYER_OPACITY = 1.0;
const DEFAULT_LAYER_ALPHA_THRESHOLD = 0.15;
const DEFAULT_VERTEX_COLOR_ATTRIBUTE = 'color';
const DEFAULT_DEPTH_FACTOR_TRANSITION = 0.25;
const DEFAULT_DEPTH_FACTOR_RAMP_POSITION = 0.5;
const DEFAULT_DEPTH_FACTOR_HARDNESS = 0.5;
const DEFAULT_DEPTH_FACTOR_OPACITY = 1.0;
const DEFAULT_DEPTH_FACTOR_COLOR = '#ffffff';
const DEFAULT_DEPTH_FACTOR_FAR_COLOR = '#000000';
export const MIN_LAYER_RAMP_COLOR_COUNT = 2;
export const MAX_LAYER_RAMP_COLOR_COUNT = 8;
const DEFAULT_FRESNEL_IOR = 1.45;
const DEFAULT_LAYER_OPTICS_REFLECTION = 0.0;
const DEFAULT_LAYER_OPTICS_REFRACTION = 0.0;
const DEFAULT_LAYER_OPTICS_ENABLED = false;
const DEFAULT_LAYER_OPTICS_SOURCE = 0;
const MAX_LAYER_OPTICS_SOURCE = 1;
const DEFAULT_LAYER_OPTICS_REFLECTION_MODE = 0;
const MAX_LAYER_OPTICS_REFLECTION_MODE = 1;
const DEFAULT_LAYER_OPTICS_SCENE_RESOLUTION = 128;
const DEFAULT_LAYER_OPTICS_SCENE_UPDATE_MODE = 0;
const MAX_LAYER_OPTICS_SCENE_UPDATE_MODE = 1;
const DEFAULT_LAYER_OPTICS_IOR = 1.45;
const DEFAULT_PROCEDURAL_TEXTURE_TYPE = 0;
const MAX_PROCEDURAL_TEXTURE_TYPE = 7;
const DEFAULT_PROCEDURAL_SCALE = 5.0;
const DEFAULT_PROCEDURAL_DETAIL = 2.0;
const DEFAULT_PROCEDURAL_DISTORTION = 0.0;
const DEFAULT_PROCEDURAL_RANDOMNESS = 0.5;

function clampNumber(value, fallback, min = -Infinity, max = Infinity) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(Math.max(numeric, min), max);
}

function clampInteger(value, fallback, min = -Infinity, max = Infinity) {
    return Math.floor(clampNumber(value, fallback, min, max));
}

function normalizePath(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/\\/g, '/').trim();
}

function normalizeLayerName(value, fallback = '') {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim();
    return trimmed || fallback;
}

function normalizeColorHex(value, fallback = DEFAULT_DEPTH_FACTOR_COLOR) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return fallback;

    const normalized = raw.startsWith('#') ? raw.slice(1) : raw;
    if (/^[0-9a-fA-F]{6}$/.test(normalized)) return `#${normalized.toLowerCase()}`;
    if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
        const expanded = normalized.split('').map((part) => `${part}${part}`).join('');
        return `#${expanded.toLowerCase()}`;
    }
    return fallback;
}

function normalizeRampColors(value, fallbackFirst = DEFAULT_DEPTH_FACTOR_FAR_COLOR, fallbackLast = DEFAULT_DEPTH_FACTOR_COLOR) {
    const normalizedFallbackFirst = normalizeColorHex(fallbackFirst, DEFAULT_DEPTH_FACTOR_FAR_COLOR);
    const normalizedFallbackLast = normalizeColorHex(fallbackLast, DEFAULT_DEPTH_FACTOR_COLOR);
    const rawColors = Array.isArray(value) ? value : [];
    const normalized = rawColors
        .slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
        .map((entry, index) => normalizeColorHex(entry, index === 0 ? normalizedFallbackFirst : normalizedFallbackLast));

    if (normalized.length === 0) return [normalizedFallbackFirst, normalizedFallbackLast];
    if (normalized.length === 1) return [normalized[0], normalizedFallbackLast];
    return normalized;
}

function createDefaultRampStops(colorCount = MIN_LAYER_RAMP_COLOR_COUNT) {
    const safeCount = Math.min(MAX_LAYER_RAMP_COLOR_COUNT, Math.max(MIN_LAYER_RAMP_COLOR_COUNT, clampInteger(colorCount, MIN_LAYER_RAMP_COLOR_COUNT, MIN_LAYER_RAMP_COLOR_COUNT, MAX_LAYER_RAMP_COLOR_COUNT)));
    if (safeCount <= 1) return [0, 1];
    return Array.from({ length: safeCount }, (_, index) => index / (safeCount - 1));
}

function normalizeRampStops(value, colorCount = MIN_LAYER_RAMP_COLOR_COUNT) {
    const safeCount = Math.min(MAX_LAYER_RAMP_COLOR_COUNT, Math.max(MIN_LAYER_RAMP_COLOR_COUNT, clampInteger(colorCount, MIN_LAYER_RAMP_COLOR_COUNT, MIN_LAYER_RAMP_COLOR_COUNT, MAX_LAYER_RAMP_COLOR_COUNT)));
    const fallbackStops = createDefaultRampStops(safeCount);
    const rawStops = Array.isArray(value) ? value.slice(0, safeCount) : [];
    if (rawStops.length !== safeCount) return fallbackStops;

    const normalizedStops = rawStops.map((entry, index) => clampNumber(entry, fallbackStops[index], 0, 1));
    for (let index = 0; index < normalizedStops.length; index++) {
        const minPosition = index === 0 ? 0 : normalizedStops[index - 1] + 0.001;
        const maxPosition = index === normalizedStops.length - 1
            ? 1.0
            : 1.0 - 0.001 * (normalizedStops.length - 1 - index);
        normalizedStops[index] = Math.min(Math.max(normalizedStops[index], minPosition), maxPosition);
    }

    return normalizedStops;
}

function normalizeVertexColorAttribute(value, fallback = DEFAULT_VERTEX_COLOR_ATTRIBUTE) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return fallback;
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ? raw : fallback;
}

function normalizeAnimationFps(value, fallback = 8) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    const absValue = Math.abs(numeric);
    if (absValue >= 0.1) return numeric;
    if (numeric < 0) return -0.1;
    if (numeric > 0) return 0.1;
    return fallback;
}

function normalizeLayerOpticsSceneResolution(value, fallback = DEFAULT_LAYER_OPTICS_SCENE_RESOLUTION) {
    const numeric = clampInteger(value, fallback, 16);
    if (numeric <= 64) return 64;
    if (numeric <= 128) return 128;
    if (numeric <= 256) return 256;
    return 512;
}

export function createDefaultTextureLayer(overrides = {}) {
    return {
        path: '',
        blendMode: DEFAULT_LAYER_BLEND_MODE,
        sourceType: DEFAULT_LAYER_SOURCE_TYPE,
        invertMask: false,
        mappingType: DEFAULT_LAYER_MAPPING_TYPE,
        opacity: DEFAULT_LAYER_OPACITY,
        useAlpha: true,
        alphaThreshold: DEFAULT_LAYER_ALPHA_THRESHOLD,
        vertexColorAttribute: DEFAULT_VERTEX_COLOR_ATTRIBUTE,
        depthFactorTransition: DEFAULT_DEPTH_FACTOR_TRANSITION,
        depthFactorRampPosition: DEFAULT_DEPTH_FACTOR_RAMP_POSITION,
        depthFactorHardness: DEFAULT_DEPTH_FACTOR_HARDNESS,
        depthFactorOpacity: DEFAULT_DEPTH_FACTOR_OPACITY,
        depthFactorColor: DEFAULT_DEPTH_FACTOR_COLOR,
        depthFactorNearColor: DEFAULT_DEPTH_FACTOR_COLOR,
        depthFactorFarColor: DEFAULT_DEPTH_FACTOR_FAR_COLOR,
        depthFactorRampColors: [DEFAULT_DEPTH_FACTOR_FAR_COLOR, DEFAULT_DEPTH_FACTOR_COLOR],
        depthFactorRampStops: [0, 1],
        fresnelIor: DEFAULT_FRESNEL_IOR,
        opticsEnabled: DEFAULT_LAYER_OPTICS_ENABLED,
        opticsReflection: DEFAULT_LAYER_OPTICS_REFLECTION,
        opticsRefraction: DEFAULT_LAYER_OPTICS_REFRACTION,
        opticsSource: DEFAULT_LAYER_OPTICS_SOURCE,
        opticsReflectionMode: DEFAULT_LAYER_OPTICS_REFLECTION_MODE,
        opticsSceneResolution: DEFAULT_LAYER_OPTICS_SCENE_RESOLUTION,
        opticsSceneUpdateMode: DEFAULT_LAYER_OPTICS_SCENE_UPDATE_MODE,
        opticsIor: DEFAULT_LAYER_OPTICS_IOR,
        proceduralTextureType: DEFAULT_PROCEDURAL_TEXTURE_TYPE,
        proceduralScale: DEFAULT_PROCEDURAL_SCALE,
        proceduralScaleX: DEFAULT_PROCEDURAL_SCALE,
        proceduralScaleY: DEFAULT_PROCEDURAL_SCALE,
        proceduralScaleZ: DEFAULT_PROCEDURAL_SCALE,
        proceduralDetail: DEFAULT_PROCEDURAL_DETAIL,
        proceduralDistortion: DEFAULT_PROCEDURAL_DISTORTION,
        proceduralRandomness: DEFAULT_PROCEDURAL_RANDOMNESS,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        moveTexture: false,
        moveSpeedX: 0,
        moveSpeedY: 0,
        moveSpeedZ: 0,
        moveRotation: 0,
        animateTexture: false,
        syncAnimation: true,
        spriteSheetColumns: 1,
        spriteSheetRows: 1,
        flipX: false,
        flipY: false,
        activeAnimationIndex: -1,
        spriteAnimations: [],
        ...overrides
    };
}

export function createDefaultTextureFolder(overrides = {}) {
    return {
        ...createDefaultTextureLayer(),
        isFolder: true,
        name: 'Folder',
        collapsed: false,
        children: [],
        ...overrides
    };
}

export function isTextureLayerFolder(node) {
    if (!node || typeof node !== 'object') return false;
    if (node.isFolder === true) return true;
    if (typeof node.type === 'string' && node.type.toLowerCase() === 'folder') return true;
    return Array.isArray(node.children);
}

function normalizeTextureLayerAnimation(animation, index) {
    const safeName = normalizeLayerName(animation && animation.name, `Animation ${index + 1}`);
    const startFrame = clampInteger(animation && animation.startFrame, 1, 1);
    const endFrame = clampInteger(animation && animation.endFrame, startFrame, 1);
    const fpsValue = normalizeAnimationFps(animation && animation.fps, 8);
    return {
        name: safeName,
        startFrame,
        endFrame,
        fps: fpsValue,
        loop: animation && animation.loop !== undefined ? !!animation.loop : true
    };
}

function normalizeTextureLayerCommon(rawLayer = {}, defaults) {
    const legacyDepthFactorColor = normalizeColorHex(rawLayer.depthFactorColor, DEFAULT_DEPTH_FACTOR_COLOR);
    const normalizedDepthFactorNearColor = normalizeColorHex(rawLayer.depthFactorNearColor, legacyDepthFactorColor);
    const normalizedDepthFactorFarColor = normalizeColorHex(rawLayer.depthFactorFarColor, DEFAULT_DEPTH_FACTOR_FAR_COLOR);
    const normalizedRampColors = normalizeRampColors(
        rawLayer.depthFactorRampColors,
        normalizedDepthFactorFarColor,
        normalizedDepthFactorNearColor
    );
    const normalizedRampStops = normalizeRampStops(
        rawLayer.depthFactorRampStops || rawLayer.depthFactorRampPositions,
        normalizedRampColors.length
    );
    const legacyProceduralScale = clampNumber(rawLayer.proceduralScale, DEFAULT_PROCEDURAL_SCALE, 0.01);
    const normalizedProceduralScaleX = clampNumber(rawLayer.proceduralScaleX, legacyProceduralScale, 0.01);
    const normalizedProceduralScaleY = clampNumber(rawLayer.proceduralScaleY, legacyProceduralScale, 0.01);
    const normalizedProceduralScaleZ = clampNumber(rawLayer.proceduralScaleZ, legacyProceduralScale, 0.01);
    const rawSourceType = clampInteger(rawLayer.sourceType, DEFAULT_LAYER_SOURCE_TYPE, 0, MAX_LAYER_SOURCE_TYPE);
    const rawOpticsReflection = clampNumber(rawLayer.opticsReflection, DEFAULT_LAYER_OPTICS_REFLECTION, 0, 1);
    const rawOpticsRefraction = clampNumber(rawLayer.opticsRefraction, DEFAULT_LAYER_OPTICS_REFRACTION, 0, 1);
    const normalizedOpticsEnabled = rawLayer.opticsEnabled !== undefined
        ? !!rawLayer.opticsEnabled
        : Math.max(rawOpticsReflection, rawOpticsRefraction) > 0.0001;
    const layer = {
        ...defaults,
        path: normalizePath(rawLayer.path || rawLayer.texturePath || ''),
        blendMode: clampInteger(rawLayer.blendMode, DEFAULT_LAYER_BLEND_MODE, 0),
        sourceType: rawSourceType === 3 ? DEFAULT_LAYER_SOURCE_TYPE : clampInteger(rawSourceType, DEFAULT_LAYER_SOURCE_TYPE, 0, MAX_LAYER_SOURCE_TYPE),
        invertMask: !!rawLayer.invertMask,
        mappingType: clampInteger(rawLayer.mappingType, DEFAULT_LAYER_MAPPING_TYPE, 0),
        opacity: clampNumber(rawLayer.opacity, DEFAULT_LAYER_OPACITY, 0, 1),
        useAlpha: rawLayer.useAlpha !== undefined ? !!rawLayer.useAlpha : true,
        alphaThreshold: clampNumber(rawLayer.alphaThreshold, DEFAULT_LAYER_ALPHA_THRESHOLD, 0, 1),
        vertexColorAttribute: normalizeVertexColorAttribute(rawLayer.vertexColorAttribute, DEFAULT_VERTEX_COLOR_ATTRIBUTE),
        depthFactorTransition: clampNumber(rawLayer.depthFactorTransition, DEFAULT_DEPTH_FACTOR_TRANSITION, 0.0001),
        depthFactorRampPosition: clampNumber(rawLayer.depthFactorRampPosition, DEFAULT_DEPTH_FACTOR_RAMP_POSITION, 0, 1),
        depthFactorHardness: clampNumber(rawLayer.depthFactorHardness, DEFAULT_DEPTH_FACTOR_HARDNESS, 0, 1),
        depthFactorOpacity: clampNumber(rawLayer.depthFactorOpacity, DEFAULT_DEPTH_FACTOR_OPACITY, 0, 1),
        depthFactorColor: legacyDepthFactorColor,
        depthFactorNearColor: normalizedRampColors[normalizedRampColors.length - 1],
        depthFactorFarColor: normalizedRampColors[0],
        depthFactorRampColors: normalizedRampColors,
        depthFactorRampStops: normalizedRampStops,
        fresnelIor: clampNumber(rawLayer.fresnelIor, DEFAULT_FRESNEL_IOR, 1.0, 4.0),
        opticsEnabled: normalizedOpticsEnabled,
        opticsReflection: rawOpticsReflection,
        opticsRefraction: rawOpticsRefraction,
        opticsSource: clampInteger(rawLayer.opticsSource, DEFAULT_LAYER_OPTICS_SOURCE, 0, MAX_LAYER_OPTICS_SOURCE),
        opticsReflectionMode: clampInteger(rawLayer.opticsReflectionMode, DEFAULT_LAYER_OPTICS_REFLECTION_MODE, 0, MAX_LAYER_OPTICS_REFLECTION_MODE),
        opticsSceneResolution: normalizeLayerOpticsSceneResolution(rawLayer.opticsSceneResolution, DEFAULT_LAYER_OPTICS_SCENE_RESOLUTION),
        opticsSceneUpdateMode: clampInteger(rawLayer.opticsSceneUpdateMode, DEFAULT_LAYER_OPTICS_SCENE_UPDATE_MODE, 0, MAX_LAYER_OPTICS_SCENE_UPDATE_MODE),
        opticsIor: clampNumber(rawLayer.opticsIor, DEFAULT_LAYER_OPTICS_IOR, 1.0, 4.0),
        proceduralTextureType: clampInteger(rawLayer.proceduralTextureType, DEFAULT_PROCEDURAL_TEXTURE_TYPE, 0, MAX_PROCEDURAL_TEXTURE_TYPE),
        proceduralScale: normalizedProceduralScaleX,
        proceduralScaleX: normalizedProceduralScaleX,
        proceduralScaleY: normalizedProceduralScaleY,
        proceduralScaleZ: normalizedProceduralScaleZ,
        proceduralDetail: clampNumber(rawLayer.proceduralDetail, DEFAULT_PROCEDURAL_DETAIL, 0, 8),
        proceduralDistortion: clampNumber(rawLayer.proceduralDistortion, DEFAULT_PROCEDURAL_DISTORTION, 0, 8),
        proceduralRandomness: clampNumber(rawLayer.proceduralRandomness, DEFAULT_PROCEDURAL_RANDOMNESS, 0, 1),
        offsetX: clampNumber(rawLayer.offsetX, 0),
        offsetY: clampNumber(rawLayer.offsetY, 0),
        scaleX: clampNumber(rawLayer.scaleX, 1),
        scaleY: clampNumber(rawLayer.scaleY, 1),
        moveTexture: !!rawLayer.moveTexture,
        moveSpeedX: clampNumber(rawLayer.moveSpeedX, 0),
        moveSpeedY: clampNumber(rawLayer.moveSpeedY, 0),
        moveSpeedZ: clampNumber(rawLayer.moveSpeedZ, 0),
        moveRotation: clampNumber(rawLayer.moveRotation, 0),
        animateTexture: !!rawLayer.animateTexture,
        syncAnimation: rawLayer.syncAnimation !== undefined ? !!rawLayer.syncAnimation : true,
        spriteSheetColumns: clampInteger(rawLayer.spriteSheetColumns, 1, 1),
        spriteSheetRows: clampInteger(rawLayer.spriteSheetRows, 1, 1),
        flipX: !!rawLayer.flipX,
        flipY: !!rawLayer.flipY,
        activeAnimationIndex: clampInteger(rawLayer.activeAnimationIndex, -1, -1),
        spriteAnimations: Array.isArray(rawLayer.spriteAnimations)
            ? rawLayer.spriteAnimations.map((animation, index) => normalizeTextureLayerAnimation(animation, index))
            : []
    };

    if (layer.spriteAnimations.length === 0) {
        layer.activeAnimationIndex = -1;
    } else {
        layer.activeAnimationIndex = Math.min(
            Math.max(layer.activeAnimationIndex, 0),
            layer.spriteAnimations.length - 1
        );
    }

    if (layer.sourceType !== 0 && layer.blendMode === 5) {
        layer.blendMode = 0;
    }

    if (!Array.isArray(layer.depthFactorRampColors) || layer.depthFactorRampColors.length < MIN_LAYER_RAMP_COLOR_COUNT) {
        layer.depthFactorRampColors = [layer.depthFactorFarColor, layer.depthFactorNearColor];
    }
    if (!Array.isArray(layer.depthFactorRampStops) || layer.depthFactorRampStops.length !== layer.depthFactorRampColors.length) {
        layer.depthFactorRampStops = normalizeRampStops(layer.depthFactorRampStops, layer.depthFactorRampColors.length);
    }
    layer.depthFactorFarColor = layer.depthFactorRampColors[0];
    layer.depthFactorNearColor = layer.depthFactorRampColors[layer.depthFactorRampColors.length - 1];
    layer.depthFactorColor = layer.depthFactorNearColor;

    return layer;
}

export function normalizeTextureLayerNode(rawNode = {}) {
    const source = rawNode && typeof rawNode === 'object' ? rawNode : {};
    if (isTextureLayerFolder(source)) {
        const normalized = normalizeTextureLayerCommon(source, createDefaultTextureFolder());
        normalized.isFolder = true;
        normalized.name = normalizeLayerName(source.name, 'Folder');
        normalized.collapsed = !!source.collapsed;
        normalized.children = Array.isArray(source.children)
            ? source.children.map((child) => normalizeTextureLayerNode(child))
            : [];
        return normalized;
    }

    const normalized = normalizeTextureLayerCommon(source, createDefaultTextureLayer());
    if (source.name !== undefined) normalized.name = normalizeLayerName(source.name, '');
    return normalized;
}

export function normalizeTextureLayerTree(rawLayers) {
    if (!Array.isArray(rawLayers)) return [];
    return rawLayers.map((node) => normalizeTextureLayerNode(node));
}

export function parseTextureLayerPath(pathRef) {
    if (Array.isArray(pathRef)) {
        const parsed = pathRef.map((part) => clampInteger(part, -1, 0)).filter((part) => part >= 0);
        return parsed.length === pathRef.length ? parsed : null;
    }

    if (Number.isFinite(Number(pathRef))) {
        const index = clampInteger(pathRef, -1, 0);
        return index >= 0 ? [index] : null;
    }

    if (typeof pathRef !== 'string') return null;
    const trimmed = pathRef.trim();
    if (!trimmed) return null;

    const parts = trimmed.split('/').map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) return null;

    const indices = [];
    for (let i = 0; i < parts.length; i++) {
        if (!/^\d+$/.test(parts[i])) return null;
        indices.push(parseInt(parts[i], 10));
    }
    return indices;
}

export function textureLayerPathToString(pathRef) {
    if (typeof pathRef === 'string') return pathRef.trim();
    const parsed = parseTextureLayerPath(pathRef);
    if (!parsed) return '';
    return parsed.join('/');
}

export function getTextureLayerNodeByPath(tree, pathRef) {
    const indices = parseTextureLayerPath(pathRef);
    if (!Array.isArray(tree) || !indices || indices.length === 0) return null;

    let siblings = tree;
    let parent = null;
    const parentPath = [];
    for (let depth = 0; depth < indices.length; depth++) {
        const index = indices[depth];
        if (index < 0 || index >= siblings.length) return null;
        const node = siblings[index];
        const nodePath = parentPath.concat(index);

        if (depth === indices.length - 1) {
            return {
                node,
                index,
                depth,
                pathArray: nodePath,
                path: textureLayerPathToString(nodePath),
                parent,
                parentPathArray: parentPath,
                parentPath: textureLayerPathToString(parentPath),
                siblings
            };
        }

        if (!isTextureLayerFolder(node)) return null;
        parent = node;
        parentPath.push(index);
        siblings = Array.isArray(node.children) ? node.children : [];
    }

    return null;
}

export function flattenTextureLayerTree(tree, options = {}) {
    const includeFolders = options.includeFolders !== false;
    const includeLayers = options.includeLayers !== false;
    const includeCollapsedChildren = options.includeCollapsedChildren === true;
    const result = [];

    const visit = (nodes, parentPath, depth) => {
        if (!Array.isArray(nodes)) return;
        const siblingCount = nodes.length;
        for (let index = 0; index < nodes.length; index++) {
            const node = nodes[index];
            const pathArray = parentPath.concat(index);
            const path = textureLayerPathToString(pathArray);
            const folder = isTextureLayerFolder(node);

            if ((folder && includeFolders) || (!folder && includeLayers)) {
                result.push({
                    node,
                    path,
                    pathArray,
                    parentPath: textureLayerPathToString(parentPath),
                    parentPathArray: parentPath.slice(),
                    depth,
                    index,
                    siblingCount,
                    isFolder: folder
                });
            }

            const shouldVisitChildren = folder && (includeCollapsedChildren || !node.collapsed);
            if (shouldVisitChildren) {
                visit(Array.isArray(node.children) ? node.children : [], pathArray, depth + 1);
            }
        }
    };

    visit(tree, [], 0);
    return result;
}

export function collectTextureLayerLeafEntries(tree) {
    return flattenTextureLayerTree(tree, { includeFolders: false, includeLayers: true, includeCollapsedChildren: true });
}

export function getTextureLayerInsertionPoint(tree, selectedPathRef) {
    if (!Array.isArray(tree)) return { siblings: null, insertIndex: -1, parentPath: '' };
    const selected = getTextureLayerNodeByPath(tree, selectedPathRef);
    if (!selected) {
        return {
            siblings: tree,
            insertIndex: tree.length,
            parentPath: '',
            parentPathArray: []
        };
    }

    if (isTextureLayerFolder(selected.node)) {
        const children = Array.isArray(selected.node.children) ? selected.node.children : [];
        return {
            siblings: children,
            insertIndex: children.length,
            parentPath: selected.path,
            parentPathArray: selected.pathArray
        };
    }

    return {
        siblings: selected.siblings,
        insertIndex: selected.index + 1,
        parentPath: selected.parentPath,
        parentPathArray: selected.parentPathArray
    };
}

export function insertTextureLayerNode(tree, selectedPathRef, node) {
    const insertion = getTextureLayerInsertionPoint(tree, selectedPathRef);
    if (!insertion || !Array.isArray(insertion.siblings) || insertion.insertIndex < 0) return null;
    insertion.siblings.splice(insertion.insertIndex, 0, node);
    const pathArray = (insertion.parentPathArray || []).concat(insertion.insertIndex);
    return {
        path: textureLayerPathToString(pathArray),
        pathArray
    };
}

export function removeTextureLayerNodeByPath(tree, pathRef) {
    const resolved = getTextureLayerNodeByPath(tree, pathRef);
    if (!resolved || !Array.isArray(resolved.siblings)) return null;
    const removed = resolved.siblings.splice(resolved.index, 1)[0];
    return {
        removed,
        parentPath: resolved.parentPath,
        parentPathArray: resolved.parentPathArray,
        removedIndex: resolved.index,
        siblingCount: resolved.siblings.length
    };
}

export function moveTextureLayerNodeByPath(tree, pathRef, direction) {
    const resolved = getTextureLayerNodeByPath(tree, pathRef);
    if (!resolved || !Array.isArray(resolved.siblings)) return null;

    const step = clampInteger(direction, 0);
    if (step === 0) return { path: resolved.path, pathArray: resolved.pathArray };

    const nextIndex = resolved.index + step;
    if (nextIndex < 0 || nextIndex >= resolved.siblings.length) return null;

    const tmp = resolved.siblings[resolved.index];
    resolved.siblings[resolved.index] = resolved.siblings[nextIndex];
    resolved.siblings[nextIndex] = tmp;

    const nextPathArray = resolved.parentPathArray.concat(nextIndex);
    return {
        path: textureLayerPathToString(nextPathArray),
        pathArray: nextPathArray
    };
}

export function indentTextureLayerNodeByPath(tree, pathRef) {
    const resolved = getTextureLayerNodeByPath(tree, pathRef);
    if (!resolved || !Array.isArray(resolved.siblings)) return null;
    if (resolved.index <= 0) return null;

    const previousSibling = resolved.siblings[resolved.index - 1];
    if (!isTextureLayerFolder(previousSibling)) return null;

    const movedNode = resolved.siblings.splice(resolved.index, 1)[0];
    previousSibling.children = Array.isArray(previousSibling.children) ? previousSibling.children : [];
    previousSibling.children.push(movedNode);

    const nextPathArray = resolved.parentPathArray.concat(resolved.index - 1, previousSibling.children.length - 1);
    return {
        path: textureLayerPathToString(nextPathArray),
        pathArray: nextPathArray
    };
}

export function outdentTextureLayerNodeByPath(tree, pathRef) {
    const resolved = getTextureLayerNodeByPath(tree, pathRef);
    if (!resolved || !Array.isArray(resolved.siblings)) return null;
    if (!Array.isArray(resolved.parentPathArray) || resolved.parentPathArray.length === 0) return null;

    const parentResolved = getTextureLayerNodeByPath(tree, resolved.parentPathArray);
    if (!parentResolved || !Array.isArray(parentResolved.siblings)) return null;

    const movedNode = resolved.siblings.splice(resolved.index, 1)[0];
    const insertIndex = parentResolved.index + 1;
    parentResolved.siblings.splice(insertIndex, 0, movedNode);

    const nextPathArray = parentResolved.parentPathArray.concat(insertIndex);
    return {
        path: textureLayerPathToString(nextPathArray),
        pathArray: nextPathArray
    };
}
