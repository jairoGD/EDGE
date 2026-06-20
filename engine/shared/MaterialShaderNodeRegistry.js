const IMAGE_EXTENSIONS = Object.freeze(['.png', '.jpg', '.jpeg', '.tga', '.bmp', '.webp', '.gif', '.svg', '.avif', '.hdr', '.exr']);

const number = (key, label, value = 0, options = {}) => Object.freeze({ key, label, kind: 'number', value, ...options });
const color = (key, label, value = '#ffffff') => Object.freeze({ key, label, kind: 'color', value });
const vector = (key, label, value = [0, 0, 0]) => Object.freeze({ key, label, kind: 'vector3', value });
const vector2 = (key, label, value = [0, 0]) => Object.freeze({ key, label, kind: 'vector2', value });
const select = (key, label, value, options, extra = {}) => Object.freeze({ key, label, kind: 'select', value, options: Object.freeze([...options]), ...extra });
const checkbox = (key, label, value = false) => Object.freeze({ key, label, kind: 'checkbox', value });
const text = (key, label, value = '', options = {}) => Object.freeze({ key, label, kind: 'text', value, ...options });
const ramp = (key = 'colorRamp', label = 'Color Ramp') => Object.freeze({
    key,
    label,
    kind: 'colorRamp',
    height: 156,
    value: Object.freeze({
        colorMode: 'RGB',
        interpolation: 'Linear',
        hueInterpolation: 'Near',
        min: 0,
        max: 1,
        selectedIndex: 0,
        stops: Object.freeze([
            Object.freeze({ position: 0, color: '#000000', alpha: 1 }),
            Object.freeze({ position: 1, color: '#ffffff', alpha: 1 })
        ])
    })
});
const texture = (key = 'path', label = 'Image') => Object.freeze({
    key,
    label,
    kind: 'texture',
    value: '',
    folder: 'textures',
    extensions: IMAGE_EXTENSIONS
});

function node(type, category, title, description, inputs = [], outputs = [], controls = [], options = {}) {
    return Object.freeze({
        type,
        category,
        title,
        description,
        inputs: Object.freeze([...inputs]),
        outputs: Object.freeze([...outputs]),
        controls: Object.freeze([...controls]),
        width: options.width,
        layout: options.layout ? Object.freeze({ ...options.layout }) : null
    });
}

export const MATERIAL_SHADER_NODE_DEFINITIONS = Object.freeze([
    node('principledBsdf', 'Shader', 'Principled BSDF', 'Main physically based shader surface for game materials.', ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], ['BSDF'], [
        color('baseColor', 'Base Color', '#ffffff'),
        number('metallic', 'Metallic', 0, { min: 0, max: 1, step: 0.01 }),
        number('roughness', 'Roughness', 1, { min: 0, max: 1, step: 0.01 }),
        number('ior', 'IOR', 1.5, { min: 1, step: 0.01 }),
        color('emission', 'Emission', '#000000'),
        number('alpha', 'Alpha', 1, { min: 0, max: 1, step: 0.01 }),
        number('ao', 'AO', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 260, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('toonShader', 'Shader', 'Toon Shader', 'Stylized lighting with flat shadow bands.', ['Color', 'Shadow Color', 'Threshold', 'Smoothness', 'Specular', 'Specular Color'], ['BSDF'], [
        color('color', 'Color', '#ffffff'),
        color('shadowColor', 'Shadow Color', '#242424'),
        number('threshold', 'Threshold', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('smoothness', 'Smoothness', 0.05, { min: 0, max: 1, step: 0.01 }),
        number('specular', 'Specular', 0.2, { min: 0, max: 1, step: 0.01 }),
        color('specularColor', 'Specular Color', '#ffffff')
    ]),
    node('mixShader', 'Shader', 'Mix Shader', 'Blend two shader branches with a 0-1 factor.', ['Factor', 'Shader A', 'Shader B'], ['Shader'], [
        number('factor', 'Factor', 0.5, { min: 0, max: 1, step: 0.01 })
    ]),
    node('addShader', 'Shader', 'Add Shader', 'Add two shader branches together.', ['Shader A', 'Shader B'], ['Shader']),

    node('imageTexture', 'Texture', 'Image Texture', 'Sample an image texture and output color, alpha, and channels.', ['Vector', 'Tiling', 'Offset'], ['Color', 'Alpha', 'R', 'G', 'B'], [
        texture('path', 'Image'),
        vector2('tiling', 'Tiling', [1, 1]),
        vector2('offset', 'Offset', [0, 0])
    ]),
    node('noiseTexture', 'Texture', 'Noise Texture', 'Generate procedural noise.', ['Vector', 'Scale', 'Detail', 'Roughness', 'Distortion'], ['Factor', 'Color'], [
        number('scale', 'Scale', 5, { min: 0, step: 0.1 }),
        number('detail', 'Detail', 8, { min: 0, max: 16, step: 1 }),
        number('roughness', 'Roughness', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('distortion', 'Distortion', 0, { min: 0, step: 0.1 })
    ]),
    node('voronoiTexture', 'Texture', 'Voronoi Texture', 'Generate cellular procedural patterns.', ['Vector', 'Scale', 'Randomness', 'Smoothness'], ['Distance', 'Color', 'Position'], [
        number('scale', 'Scale', 5, { min: 0, step: 0.1 }),
        number('randomness', 'Randomness', 1, { min: 0, max: 1, step: 0.01 }),
        number('smoothness', 'Smoothness', 0, { min: 0, max: 1, step: 0.01 })
    ]),
    node('gradientTexture', 'Texture', 'Gradient Texture', 'Generate linear, radial, spherical, diagonal, or quadratic gradients.', ['Vector'], ['Factor', 'Color'], [
        select('gradientType', 'Type', 'Linear', ['Linear', 'Radial', 'Spherical', 'Diagonal', 'Quadratic'])
    ]),
    node('checkerTexture', 'Texture', 'Checker Texture', 'Generate a checkerboard pattern.', ['Vector', 'Color A', 'Color B', 'Scale'], ['Color', 'Factor'], [
        color('colorA', 'Color A', '#ffffff'),
        color('colorB', 'Color B', '#111111'),
        number('scale', 'Scale', 5, { min: 0, step: 0.1 })
    ]),
    node('brickTexture', 'Texture', 'Brick Texture', 'Generate a brick and mortar pattern.', ['Vector', 'Color A', 'Color B', 'Mortar Color', 'Scale', 'Mortar Size'], ['Color', 'Factor'], [
        color('colorA', 'Color A', '#8d4b32'),
        color('colorB', 'Color B', '#5c3024'),
        color('mortarColor', 'Mortar Color', '#2a2a2a'),
        number('scale', 'Scale', 5, { min: 0, step: 0.1 }),
        number('mortarSize', 'Mortar Size', 0.02, { min: 0, max: 1, step: 0.01 })
    ]),
    node('environmentTexture', 'Texture', 'Environment Texture', 'Sample an environment or sky texture.', ['Vector'], ['Color'], [
        texture('path', 'Image')
    ]),

    node('rgb', 'Input', 'RGB', 'Create a manual color with a color picker.', [], ['Color'], [
        color('color', 'Color', '#ffffff')
    ]),
    node('value', 'Input', 'Value', 'Create a numeric scalar value.', [], ['Value'], [
        number('value', 'Value', 0, { step: 0.01 })
    ]),
    node('textureCoordinate', 'Input', 'Texture Coordinate', 'Provide coordinates for texture sampling.', [], ['Generated', 'Normal', 'UV', 'Object', 'World', 'Camera', 'Window', 'Reflection']),
    node('uvMap', 'Input', 'UV Map', 'Choose which UV channel to use.', [], ['UV'], [
        select('uvChannel', 'UV Channel', 'UV0', ['UV0', 'UV1', 'UV2', 'UV3'])
    ]),
    node('geometry', 'Input', 'Geometry', 'Read surface geometry information.', [], ['Position', 'Normal', 'Tangent', 'True Normal', 'Incoming', 'Backfacing']),
    node('objectInfo', 'Input', 'Object Info', 'Read data from the object using this material.', [], ['Location', 'Color', 'Object Index', 'Material Index', 'Random']),
    node('attribute', 'Input', 'Attribute', 'Read mesh attributes such as vertex colors or custom data.', [], ['Color', 'Vector', 'Factor', 'Alpha'], [
        text('attributeName', 'Attribute Name', 'color', { labelWidth: 108, uiWidget: 'geometryAttributeSelect' })
    ], { width: 250 }),
    node('cameraData', 'Input', 'Camera Data', 'Read data related to the active camera.', [], ['View Vector', 'View Z Depth', 'View Distance']),

    node('mixColor', 'Color', 'Mix Color', 'Blend two colors with common blend modes.', ['Factor', 'Color A', 'Color B'], ['Color'], [
        select('mode', 'Mode', 'Mix', ['Mix', 'Add', 'Multiply', 'Screen', 'Overlay', 'Subtract', 'Divide', 'Difference', 'Darken', 'Lighten']),
        number('factor', 'Factor', 0.5, { min: 0, max: 1, step: 0.01 }),
        color('colorA', 'Color A', '#ffffff'),
        color('colorB', 'Color B', '#000000')
    ]),
    node('colorRamp', 'Color', 'ColorRamp', 'Remap a grayscale factor into colors or alpha.', ['Factor'], ['Color', 'Alpha'], [
        ramp('colorRamp', 'Color Ramp')
    ], { width: 260 }),
    node('hueSaturation', 'Color', 'Hue/Saturation', 'Adjust hue, saturation, and value of a color.', ['Color', 'Hue', 'Saturation', 'Value', 'Factor'], ['Color'], [
        number('hue', 'Hue', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('saturation', 'Saturation', 1, { min: 0, step: 0.01 }),
        number('value', 'Value', 1, { min: 0, step: 0.01 }),
        number('factor', 'Factor', 1, { min: 0, max: 1, step: 0.01 })
    ]),
    node('brightnessContrast', 'Color', 'Brightness/Contrast', 'Adjust brightness and contrast.', ['Color', 'Brightness', 'Contrast'], ['Color'], [
        number('brightness', 'Brightness', 0, { step: 0.01 }),
        number('contrast', 'Contrast', 0, { step: 0.01 })
    ]),
    node('gamma', 'Color', 'Gamma', 'Apply gamma correction to a color.', ['Color', 'Gamma'], ['Color'], [
        number('gamma', 'Gamma', 1, { min: 0.001, step: 0.01 })
    ]),
    node('invertColor', 'Color', 'Invert Color', 'Invert a color by factor.', ['Color', 'Factor'], ['Color'], [
        number('factor', 'Factor', 1, { min: 0, max: 1, step: 0.01 })
    ]),

    node('math', 'Converter', 'Math', 'Perform scalar math operations.', ['Value A', 'Value B', 'Value C'], ['Value'], [
        select('operation', 'Operation', 'Add', ['Add', 'Subtract', 'Multiply', 'Divide', 'Power', 'Square Root', 'Absolute', 'Minimum', 'Maximum', 'Less Than', 'Greater Than', 'Round', 'Floor', 'Ceil', 'Fraction', 'Modulo', 'Sine', 'Cosine', 'Ping Pong', 'Wrap', 'Snap']),
        number('valueA', 'Value A', 0, { step: 0.01 }),
        number('valueB', 'Value B', 0, { step: 0.01 }),
        number('valueC', 'Value C', 0, { step: 0.01 })
    ]),
    node('mapRange', 'Converter', 'Map Range', 'Remap a value from one range to another.', ['Value', 'From Min', 'From Max', 'To Min', 'To Max'], ['Result'], [
        number('fromMin', 'From Min', 0, { step: 0.01 }),
        number('fromMax', 'From Max', 1, { step: 0.01 }),
        number('toMin', 'To Min', 0, { step: 0.01 }),
        number('toMax', 'To Max', 1, { step: 0.01 }),
        checkbox('clamp', 'Clamp', true),
        select('mode', 'Mode', 'Linear', ['Linear', 'Smooth Step', 'Smoother Step'])
    ]),
    node('clamp', 'Converter', 'Clamp', 'Clamp a value between minimum and maximum.', ['Value', 'Min', 'Max'], ['Result'], [
        number('min', 'Min', 0, { step: 0.01 }),
        number('max', 'Max', 1, { step: 0.01 })
    ]),
    node('floatCurve', 'Converter', 'Float Curve', 'Remap a factor through a curve.', ['Factor'], ['Value'], [
        text('curve', 'Curve', '0,0;1,1')
    ]),
    node('rgbToBw', 'Converter', 'RGB to BW', 'Convert color to grayscale value.', ['Color'], ['Value']),
    node('separateColor', 'Converter', 'Separate Color', 'Split a color into channels.', ['Color'], ['Red / Hue', 'Green / Saturation', 'Blue / Value'], [
        select('mode', 'Mode', 'RGB', ['RGB', 'HSV', 'HSL'])
    ]),
    node('combineColor', 'Converter', 'Combine Color', 'Build a color from separate channels.', ['Red/Hue', 'Green/Saturation', 'Blue/Value'], ['Color'], [
        select('mode', 'Mode', 'RGB', ['RGB', 'HSV', 'HSL'])
    ]),
    node('separateXyz', 'Converter', 'Separate XYZ', 'Split a vector into X, Y, and Z.', ['Vector'], ['X', 'Y', 'Z']),
    node('combineXyz', 'Converter', 'Combine XYZ', 'Build a vector from X, Y, and Z.', ['X', 'Y', 'Z'], ['Vector']),

    node('mapping', 'Vector', 'Mapping', 'Move, rotate, and scale texture coordinates.', ['Vector', 'Location', 'Rotation', 'Scale'], ['Vector'], [
        vector('location', 'Location', [0, 0, 0]),
        vector('rotation', 'Rotation', [0, 0, 0]),
        vector('scale', 'Scale', [1, 1, 1])
    ], { width: 300 }),
    node('vectorMath', 'Vector', 'Vector Math', 'Perform vector operations.', ['Vector A', 'Vector B', 'Scale'], ['Vector', 'Value'], [
        select('operation', 'Operation', 'Add', ['Add', 'Subtract', 'Multiply', 'Divide', 'Normalize', 'Dot Product', 'Cross Product', 'Distance', 'Length', 'Scale', 'Reflect', 'Refract', 'Project', 'Absolute', 'Minimum', 'Maximum']),
        number('scale', 'Scale', 1, { step: 0.01 })
    ]),
    node('vectorRotate', 'Vector', 'Vector Rotate', 'Rotate a vector or texture coordinate.', ['Vector', 'Center', 'Angle', 'Rotation'], ['Vector'], [
        select('axis', 'Axis', 'Z', ['X', 'Y', 'Z', 'Euler']),
        number('angle', 'Angle', 0, { step: 0.01 }),
        vector('rotation', 'Rotation', [0, 0, 0])
    ]),
    node('normalMap', 'Vector', 'Normal Map', 'Convert normal map color into usable normals.', ['Color', 'Strength'], ['Normal'], [
        number('strength', 'Strength', 1, { min: 0, step: 0.01 }),
        select('space', 'Space', 'Tangent', ['Tangent', 'Object', 'World'])
    ]),
    node('bump', 'Vector', 'Bump', 'Create fake surface relief from a grayscale height.', ['Height', 'Strength', 'Distance', 'Normal'], ['Normal'], [
        number('strength', 'Strength', 0.1, { min: 0, step: 0.01 }),
        number('distance', 'Distance', 0.1, { min: 0, step: 0.01 })
    ]),
    node('displacement', 'Vector', 'Displacement', 'Convert height into displacement data.', ['Height', 'Midlevel', 'Scale'], ['Displacement'], [
        number('midlevel', 'Midlevel', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('scale', 'Scale', 1, { step: 0.01 })
    ]),

    node('time', 'Game Nodes', 'Time', 'Provide time values for animated shaders.', [], ['Time', 'Sine Time', 'Cos Time', 'Delta Time']),
    node('panner', 'Game Nodes', 'Panner', 'Move UV coordinates over time.', ['UV', 'Speed X', 'Speed Y', 'Time'], ['UV'], [
        number('speedX', 'Speed X', 0.1, { step: 0.01 }),
        number('speedY', 'Speed Y', 0, { step: 0.01 })
    ]),
    node('flipbook', 'Game Nodes', 'Flipbook', 'Animate a spritesheet texture.', ['UV', 'Columns', 'Rows', 'Speed', 'Frame'], ['Color', 'Alpha', 'UV'], [
        texture('path', 'Texture'),
        number('columns', 'Columns', 4, { min: 1, step: 1 }),
        number('rows', 'Rows', 4, { min: 1, step: 1 }),
        number('speed', 'Speed', 12, { min: 0, step: 0.1 }),
        number('frame', 'Frame', 0, { min: 0, step: 1 }),
        checkbox('loop', 'Loop', true)
    ]),
    node('fresnel', 'Game Nodes', 'Fresnel', 'Create a view-angle mask.', ['Power', 'Bias', 'Strength', 'Color'], ['Factor', 'Color'], [
        number('power', 'Power', 5, { min: 0, step: 0.1 }),
        number('bias', 'Bias', 0, { step: 0.01 }),
        number('strength', 'Strength', 1, { step: 0.01 }),
        color('color', 'Color', '#ffffff')
    ]),
    node('dissolve', 'Game Nodes', 'Dissolve', 'Create alpha and edge masks for dissolve effects.', ['Mask', 'Amount', 'Edge Width', 'Edge Color', 'Edge Strength'], ['Alpha', 'Edge Color', 'Edge Mask'], [
        number('amount', 'Amount', 0, { min: 0, max: 1, step: 0.01 }),
        number('edgeWidth', 'Edge Width', 0.05, { min: 0, max: 1, step: 0.01 }),
        color('edgeColor', 'Edge Color', '#ff8a00'),
        number('edgeStrength', 'Edge Strength', 1, { min: 0, step: 0.01 })
    ]),
    node('hitFlash', 'Game Nodes', 'Hit Flash', 'Mix base color with a flash color.', ['Base Color', 'Flash Color', 'Amount'], ['Color'], [
        color('flashColor', 'Flash Color', '#ffffff'),
        number('amount', 'Amount', 0, { min: 0, max: 1, step: 0.01 })
    ]),
    node('alphaClip', 'Game Nodes', 'Alpha Clip', 'Hard-cut alpha using a threshold.', ['Alpha', 'Threshold'], ['Alpha', 'Mask'], [
        number('threshold', 'Threshold', 0.5, { min: 0, max: 1, step: 0.01 })
    ]),
    node('objectColor', 'Game Nodes', 'Object Color', 'Read the color assigned to the object.', [], ['Color']),
    node('objectRandom', 'Game Nodes', 'Object Random', 'Generate a stable random value per object.', [], ['Random']),
    node('vertexColor', 'Game Nodes', 'Vertex Color', 'Read vertex color data from the mesh.', [], ['Color', 'Alpha', 'R', 'G', 'B']),
    node('worldPositionMask', 'Game Nodes', 'World Position Mask', 'Create a mask from world position.', ['Min', 'Max', 'Smoothness'], ['Mask'], [
        select('axis', 'Axis', 'Y', ['X', 'Y', 'Z']),
        number('min', 'Min', 0, { step: 0.01 }),
        number('max', 'Max', 1, { step: 0.01 }),
        number('smoothness', 'Smoothness', 0, { min: 0, max: 1, step: 0.01 })
    ]),
    node('slopeMask', 'Game Nodes', 'Slope Mask', 'Create a mask based on surface slope.', ['Sharpness', 'Smoothness'], ['Mask'], [
        select('direction', 'Direction', 'Up', ['Up', 'Down', 'X', 'Y', 'Z']),
        number('sharpness', 'Sharpness', 1, { min: 0, step: 0.01 }),
        number('smoothness', 'Smoothness', 0, { min: 0, max: 1, step: 0.01 })
    ])
]);

const DEFINITIONS_BY_TYPE = new Map(MATERIAL_SHADER_NODE_DEFINITIONS.map((definition) => [definition.type, definition]));

export function normalizeMaterialShaderNodeType(type) {
    const normalized = String(type || '').trim();
    if (normalized === 'texture') return 'imageTexture';
    if (normalized === 'color') return 'rgb';
    return normalized;
}

export function getMaterialShaderNodeDefinition(type) {
    return DEFINITIONS_BY_TYPE.get(normalizeMaterialShaderNodeType(type)) || null;
}

export function getMaterialShaderNodeDefinitions() {
    return MATERIAL_SHADER_NODE_DEFINITIONS;
}

function cloneDefaultControlValue(value) {
    if (value === null || value === undefined) return value;
    if (Array.isArray(value)) return value.map((entry) => cloneDefaultControlValue(entry));
    if (typeof value === 'object') {
        const clone = {};
        Object.keys(value).forEach((key) => {
            clone[key] = cloneDefaultControlValue(value[key]);
        });
        return clone;
    }
    return value;
}

export function createMaterialShaderNodeFromDefinition(type, options = {}) {
    const normalizedType = normalizeMaterialShaderNodeType(type);
    const definition = getMaterialShaderNodeDefinition(normalizedType);
    if (!definition) return null;
    const data = {};
    definition.controls.forEach((control) => {
        data[control.key] = cloneDefaultControlValue(control.value);
    });
    return {
        id: options.id || `${normalizedType}-${Date.now().toString(36)}`,
        type: normalizedType,
        title: definition.title,
        x: Number.isFinite(Number(options.x)) ? Number(options.x) : 0,
        y: Number.isFinite(Number(options.y)) ? Number(options.y) : 0,
        inputs: [...definition.inputs],
        outputs: [...definition.outputs],
        ...data
    };
}

export function normalizeMaterialShaderNode(node) {
    if (!node || typeof node !== 'object') return node;
    const definition = getMaterialShaderNodeDefinition(node.type);
    if (!definition) return node;
    node.type = definition.type;
    node.title = node.title || definition.title;
    node.inputs = [...definition.inputs];
    node.outputs = [...definition.outputs];
    definition.controls.forEach((control) => {
        if (node[control.key] !== undefined) return;
        node[control.key] = cloneDefaultControlValue(control.value);
    });
    return node;
}
