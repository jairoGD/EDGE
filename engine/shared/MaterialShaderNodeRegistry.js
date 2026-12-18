import {
    ensureMaterialShaderColorRampStopIds,
    getMaterialShaderColorRampStopSocket
} from "./MaterialShaderColorRamp.js?v=1";
import { isTriplanarMapping, TRIPLANAR_MASK_OUTPUTS } from './MaterialShaderTriplanar.js?v=2';

const IMAGE_EXTENSIONS = Object.freeze(['.png', '.jpg', '.jpeg', '.tga', '.bmp', '.webp', '.gif', '.svg', '.avif', '.hdr', '.exr']);
const VIDEO_EXTENSIONS = Object.freeze(['.mp4', '.webm', '.ogv', '.m4v', '.mov']);

const number = (key, label, value = 0, options = {}) => Object.freeze({ key, label, kind: 'number', value, ...options });
const color = (key, label, value = '#ffffff') => Object.freeze({ key, label, kind: 'color', value });
const vector = (key, label, value = [0, 0, 0], options = {}) => Object.freeze({ key, label, kind: 'vector3', value, ...options });
const vector2 = (key, label, value = [0, 0], options = {}) => Object.freeze({ key, label, kind: 'vector2', value, ...options });
const select = (key, label, value, options, extra = {}) => Object.freeze({ key, label, kind: 'select', value, options: Object.freeze([...options]), ...extra });
const checkbox = (key, label, value = false, options = {}) => Object.freeze({ key, label, kind: 'checkbox', value, ...options });
const text = (key, label, value = '', options = {}) => Object.freeze({ key, label, kind: 'text', value, ...options });
const SHADER_BLEND_MODES = Object.freeze(['Mix', 'Add', 'Multiply', 'Screen', 'Overlay', 'Subtract', 'Divide', 'Difference', 'Darken', 'Lighten']);
const OBJECT_TRANSFORM_MAPPING_CONTROLS = {
    visibleWhen: { key: 'mappingType', value: 'Object Transform' },
    disabledWhenLinked: 'Vector'
};
const SHADER_TRANSPARENCY_MODES = Object.freeze([
    Object.freeze({ value: 'blended', label: 'Blended', description: 'Soft alpha blending. Best for glass, smoke, and smooth fades.' }),
    Object.freeze({ value: 'dithered', label: 'Dithered', description: 'Alpha hash transparency. Keeps depth writing stable for foliage and layered cards.' }),
    Object.freeze({ value: 'cutout', label: 'Cutout', description: 'Hard alpha clipping controlled by Threshold.' })
]);
const SHADER_LIGHTING_MODE_OPTIONS = Object.freeze([
    Object.freeze({ value: 'pbr', label: 'Principled', description: 'Physically based shading using Metallic and Roughness.' }),
    Object.freeze({ value: 'phong', label: 'Phong', description: 'Classic glossy lighting using Specular and Shininess.' }),
    Object.freeze({ value: 'lambert', label: 'Lambert', description: 'Simple diffuse lighting without specular highlights.' }),
    Object.freeze({ value: 'toon', label: 'Toon', description: 'Cel-style lighting with a controllable shadow transition.' })
]);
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
    node('principledBsdf', 'Shader', 'Principled BSDF', 'Main lit shader surface. Switch Model to use Principled, Phong, Lambert, or Toon behavior.', ['Base Color', 'Metallic', 'Roughness', 'Specular', 'Shininess', 'Shadow Threshold', 'Normal', 'Emission', 'Alpha', 'AO'], ['BSDF'], [
        select('shadingModel', 'Model', 'pbr', SHADER_LIGHTING_MODE_OPTIONS, { renderOnChange: true, placement: 'afterOutput' }),
        color('baseColor', 'Base Color', '#ffffff'),
        number('metallic', 'Metallic', 0, { min: 0, max: 1, step: 0.01, visibleWhen: { key: 'shadingModel', value: 'pbr' } }),
        number('roughness', 'Roughness', 1, { min: 0, max: 1, step: 0.01, visibleWhen: { key: 'shadingModel', value: 'pbr' } }),
        number('specular', 'Specular', 0.5, { min: 0, max: 1, step: 0.01, visibleWhen: { key: 'shadingModel', value: 'phong' } }),
        number('shininess', 'Shininess', 30, { min: 1, max: 120, step: 1, visibleWhen: { key: 'shadingModel', value: 'phong' } }),
        number('shadowThreshold', 'Shadow Threshold', 0.7, { min: 0, max: 1, step: 0.01, uiWidget: 'slider', visibleWhen: { key: 'shadingModel', value: 'toon' } }),
        number('ior', 'IOR', 1.5, { min: 1, step: 0.01 }),
        color('emission', 'Emission', '#000000'),
        select('transparencyMode', 'Transparency', 'blended', SHADER_TRANSPARENCY_MODES, { renderOnChange: true, beforeInput: 'Alpha' }),
        checkbox('transparencyOverlap', 'Transparency Overlap', true, { renderOnChange: true, beforeInput: 'Alpha', labelWidth: 150, visibleWhen: { key: 'transparencyMode', value: 'blended' } }),
        number('alpha', 'Alpha', 1, { min: 0, max: 1, step: 0.01 }),
        number('alphaThreshold', 'Threshold', 0.5, {
            min: 0,
            max: 1,
            step: 0.01,
            uiWidget: 'slider',
            visibleWhen: { key: 'transparencyMode', value: 'cutout' }
        }),
        number('ao', 'AO', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 290, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('subsurfaceBsdf', 'Shader', 'Subsurface Scattering', 'Lightweight foliage and hair surface with shadow-aware back lighting and controllable edge emphasis.', ['Base Color', 'Subsurface Color', 'Thickness', 'Strength', 'View Dependency', 'Edge Strength', 'Edge Power', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], ['BSDF'], [
        color('baseColor', 'Base Color', '#ffffff'),
        color('subsurfaceColor', 'Subsurface Color', '#ffffff'),
        number('thickness', 'Thickness', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('strength', 'Strength', 1, { min: 0, max: 8, step: 0.01, uiWidget: 'slider' }),
        number('viewDependency', 'View Dependency', 0.65, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('edgeStrength', 'Edge Strength', 0.85, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('edgePower', 'Edge Power', 2, { min: 0.25, max: 8, step: 0.05, uiWidget: 'slider' }),
        number('roughness', 'Roughness', 1, { min: 0, max: 1, step: 0.01 }),
        color('emission', 'Emission', '#000000'),
        select('transparencyMode', 'Transparency', 'cutout', SHADER_TRANSPARENCY_MODES, { renderOnChange: true, beforeInput: 'Alpha' }),
        checkbox('transparencyOverlap', 'Transparency Overlap', true, { renderOnChange: true, beforeInput: 'Alpha', labelWidth: 150, visibleWhen: { key: 'transparencyMode', value: 'blended' } }),
        number('alpha', 'Alpha', 1, { min: 0, max: 1, step: 0.01 }),
        number('alphaThreshold', 'Threshold', 0.5, {
            min: 0,
            max: 1,
            step: 0.01,
            uiWidget: 'slider',
            visibleWhen: { key: 'transparencyMode', value: 'cutout' }
        }),
        number('ao', 'AO', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 320, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('opticsBsdf', 'Shader', 'Optics BSDF', 'Legacy-style reflection and refraction shader with environment, scene capture, and planar reflection support.', ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'], ['BSDF'], [
        color('baseColor', 'Base Color', '#ffffff'),
        color('reflectionTint', 'Reflection Tint', '#ffffff'),
        color('refractionTint', 'Refraction Tint', '#ffffff'),
        number('reflection', 'Reflection', 0.5, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('refraction', 'Refraction', 0, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('roughness', 'Roughness', 0.1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('ior', 'IOR', 1.45, { min: 1, max: 4, step: 0.01 }),
        number('fresnelHardness', 'Fresnel', 0.2, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('alpha', 'Alpha', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('ao', 'AO', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        select('source', 'Source', 'Background', ['Background', 'Scene Capture']),
        select('reflectionMode', 'Reflect As', 'Local', ['Local', 'Planar']),
        select('sceneResolution', 'Quality', '128', ['64', '128', '256', '512']),
        select('sceneUpdateMode', 'Update', 'Realtime', ['Realtime', 'On Move'])
    ], { width: 320, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('unlit', 'Shader', 'Unlit', 'Simple unlit surface with color and alpha, unaffected by scene lighting.', ['Color', 'Alpha'], ['Shader'], [
        color('color', 'Color', '#ffffff'),
        select('transparencyMode', 'Transparency', 'blended', SHADER_TRANSPARENCY_MODES, { renderOnChange: true, beforeInput: 'Alpha' }),
        checkbox('transparencyOverlap', 'Transparency Overlap', true, { renderOnChange: true, beforeInput: 'Alpha', labelWidth: 150, visibleWhen: { key: 'transparencyMode', value: 'blended' } }),
        number('alpha', 'Alpha', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('alphaThreshold', 'Threshold', 0.5, {
            min: 0,
            max: 1,
            step: 0.01,
            uiWidget: 'slider',
            visibleWhen: { key: 'transparencyMode', value: 'cutout' }
        })
    ], { width: 250, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('emission', 'Shader', 'Emission', 'Emissive surface with color and strength. High strength produces white-hot highlights; does not create a realtime light.', ['Color', 'Strength'], ['Shader'], [
        color('color', 'Color', '#ffffff'),
        number('strength', 'Strength', 1, { min: 0, max: 1000, step: 0.1 })
    ], { width: 250, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('additive', 'Shader', 'Additive', 'Unlit additive surface for glows, fire, impacts, and light FX.', ['Color'], ['Shader'], [
        color('color', 'Color', '#ffffff')
    ], { width: 250, layout: { primaryOutputTop: true, inputsBeforeStandaloneControls: true } }),
    node('holdout', 'Shader', 'Holdout', 'Reveal the scene background through this geometry. Use Mix Shader to mask the cutout with a factor.', [], ['Shader']),
    node('mixShader', 'Shader', 'Mix Shader', 'Blend two shader branches with blend modes and a factor control.', ['Factor', 'Shader A', 'Shader B'], ['Shader'], [
        select('mode', 'Mode', 'Mix', SHADER_BLEND_MODES),
        number('factor', 'Factor', 0.5, { min: 0, max: 1, step: 0.01, uiWidget: 'slider', labelWidth: 54 })
    ], { width: 250 }),
    node('shadowMask', 'Shader', 'Shadow Mask', 'Received shadow mask: 0 in light, 1 in shadow.', [], ['Mask']),
    node('imageTexture', 'Texture', 'Image Texture', 'Sample an image texture and output color, alpha, and channels.', ['Vector', 'Tiling', 'Offset'], ['Color', 'Alpha', 'R', 'G', 'B'], [
        texture('path', 'Image'),
        vector2('tiling', 'Tiling', [1, 1]),
        vector2('offset', 'Offset', [0, 0])
    ]),
    node('noiseTexture', 'Texture', 'Noise Texture', 'Generate procedural noise.', ['Vector', 'Scale', 'Detail', 'Roughness', 'Distortion'], ['Factor', 'Color'], [
        select('dimensions', 'Dimensions', '2D', ['2D', '3D'], { renderOnChange: true }),
        number('scale', 'Scale', 5, { min: 0, step: 0.1 }),
        number('detail', 'Detail', 8, { min: 0, max: 16, step: 1 }),
        number('roughness', 'Roughness', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('distortion', 'Distortion', 0, { min: 0, step: 0.1 })
    ]),
    node('voronoiTexture', 'Texture', 'Voronoi Texture', 'Generate cellular procedural patterns.', ['Vector', 'Scale', 'Randomness', 'Smoothness'], ['Distance', 'Color', 'Position'], [
        select('dimensions', 'Dimensions', '2D', ['2D', '3D'], { renderOnChange: true }),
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
    node('meshDepth', 'Input', 'MeshDepth', 'Read each visible mesh fragment\'s camera depth. Normalize by Object maps the nearest part of this mesh to 1 and the farthest to 0.', ['Start', 'End'], ['Depth', 'Distance'], [
        checkbox('normalizeByObject', 'Normalize', false, {
            renderOnChange: true,
            labelWidth: 80,
            description: 'Normalize this mesh in View Space: the nearest part is 1 and the farthest is 0, regardless of camera distance.'
        }),
        number('start', 'Start', 0, { min: 0, step: 0.1, visibleWhen: { key: 'normalizeByObject', value: false } }),
        number('end', 'End', 10, { min: 0, step: 0.1, visibleWhen: { key: 'normalizeByObject', value: false } })
    ]),

    node('mixColor', 'Color', 'Mix Color', 'Blend two colors with common blend modes.', ['Factor', 'Color A', 'Color B'], ['Color'], [
        select('mode', 'Mode', 'Mix', SHADER_BLEND_MODES),
        number('factor', 'Factor', 0.5, { min: 0, max: 1, step: 0.01, uiWidget: 'slider', labelWidth: 54 }),
        color('colorA', 'Color A', '#ffffff'),
        color('colorB', 'Color B', '#000000')
    ], { width: 250 }),
    node('colorRamp', 'Color', 'ColorRamp', 'Remap a grayscale factor into colors or alpha.', ['Factor'], ['Color', 'Alpha'], [
        ramp('colorRamp', 'Color Ramp')
    ], { width: 260 }),
    node('hueSaturation', 'Color', 'Hue/Saturation', 'Adjust hue, saturation, and value of a color.', ['Color', 'Hue', 'Saturation', 'Value', 'Factor'], ['Color'], [
        number('hue', 'Hue', 0.5, { min: 0, max: 1, step: 0.01 }),
        number('saturation', 'Saturation', 1, { min: 0, step: 0.01 }),
        number('value', 'Value', 1, { min: 0, step: 0.01 }),
        number('factor', 'Factor', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 250 }),
    node('brightnessContrast', 'Color', 'Brightness/Contrast', 'Adjust brightness and contrast.', ['Color', 'Brightness', 'Contrast'], ['Color'], [
        number('brightness', 'Brightness', 0, { step: 0.01 }),
        number('contrast', 'Contrast', 0, { step: 0.01 })
    ]),
    node('gamma', 'Color', 'Gamma', 'Apply gamma correction to a color.', ['Color', 'Gamma'], ['Color'], [
        number('gamma', 'Gamma', 1, { min: 0.001, step: 0.01 })
    ]),
    node('invertColor', 'Color', 'Invert Color', 'Invert a color by factor.', ['Color', 'Factor'], ['Color'], [
        number('factor', 'Factor', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 240 }),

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
    node('shaderToRgb', 'Converter', 'Shader to RGB', 'Convert a shader or surface branch into RGB color or a scalar mask value.', ['Shader'], ['Color', 'Value']),
    node('separateColor', 'Converter', 'Separate Color', 'Split a color into channels.', ['Color'], ['Red / Hue', 'Green / Saturation', 'Blue / Value'], [
        select('mode', 'Mode', 'RGB', ['RGB', 'HSV', 'HSL'])
    ]),
    node('combineColor', 'Converter', 'Combine Color', 'Build a color from separate channels.', ['Red/Hue', 'Green/Saturation', 'Blue/Value'], ['Color'], [
        select('mode', 'Mode', 'RGB', ['RGB', 'HSV', 'HSL'])
    ]),
    node('separateXYZ', 'Converter', 'Separate XYZ', 'Split a vector into X, Y, and Z components.', ['Vector'], ['X', 'Y', 'Z']),
    node('combineXYZ', 'Converter', 'Combine XYZ', 'Build a vector from separate X, Y, and Z components.', ['X', 'Y', 'Z'], ['Vector']),
    node('mapping', 'Vector', 'Mapping', 'Move, rotate, and scale texture coordinates.', ['Vector', 'Direction', 'Location', 'Rotation', 'Scale'], ['Vector'], [
        select('mappingType', 'Mapping', 'Linear / UV', ['Linear / UV', 'Matcap', 'Directional Matcap', 'Triplanar', 'Box / Cubic', 'Cylindrical', 'Spherical', 'Screen-space', 'View projection', 'World-space', 'Object-space', 'Object Transform'], { renderOnChange: true }),
        number('maskSharpness', 'Transition', 1, { min: 0.25, max: 16, step: 0.05, uiWidget: 'slider', visibleWhen: { key: 'mappingType', value: 'Triplanar' } }),
        text('object', 'Object', '', {
            ...OBJECT_TRANSFORM_MAPPING_CONTROLS,
            uiWidget: 'gameObjectSelect', emptyLabel: 'Shaded object', resetOnChange: 'bone', renderOnChange: true
        }),
        text('bone', 'Bone', '', { ...OBJECT_TRANSFORM_MAPPING_CONTROLS, uiWidget: 'objectBoneSelect' }),
        select('projectionPlane', 'Plane', 'XY', ['XY', 'XZ', 'YZ'], OBJECT_TRANSFORM_MAPPING_CONTROLS),
        vector('direction', 'Direction', [0, 0, 1], { visibleWhen: { key: 'mappingType', value: 'Directional Matcap' } }),
        vector('location', 'Location', [0, 0, 0]),
        vector('rotation', 'Rotation', [0, 0, 0]),
        vector('scale', 'Scale', [1, 1, 1])
    ], { width: 300 }),
    node('vectorTransform', 'Vector', 'Vector Transform', 'Convert a vector, point, or normal between object, world, and camera spaces.', ['Vector'], ['Vector'], [
        select('vectorType', 'Type', 'Vector', ['Vector', 'Point', 'Normal']),
        select('convertFrom', 'Convert From', 'Object', ['World', 'Object', 'Camera']),
        select('convertTo', 'Convert To', 'World', ['World', 'Object', 'Camera'])
    ], { width: 300 }),
    node('vectorRotate', 'Vector', 'Vector Rotate', 'Rotate a vector around a pivot using Blender-style axis, axis-angle, or Euler modes.', ['Vector', 'Center', 'Axis', 'Angle', 'Rotation'], ['Vector'], [
        select('mode', 'Mode', 'Axis Angle', ['Axis Angle', 'X Axis', 'Y Axis', 'Z Axis', 'Euler']),
        checkbox('invert', 'Invert', false),
        vector('center', 'Center', [0, 0, 0]),
        vector('axis', 'Axis', [0, 0, 1]),
        number('angle', 'Angle', 0, { step: 0.01 }),
        vector('rotation', 'Rotation', [0, 0, 0])
    ], { width: 320 }),
    node('normalMap', 'Vector', 'Normal Map', 'Convert normal map color into tangent-space normals. Invert Green (Y) for maps with the opposite Y convention.', ['Color', 'Strength'], ['Normal'], [
        number('strength', 'Strength', 1, { min: 0, step: 0.01 }),
        checkbox('invertGreen', 'Invert Green (Y)', false, { labelWidth: 112 }),
        select('space', 'Space', 'Tangent', ['Tangent', 'Object', 'World'])
    ]),
    node('bump', 'Vector', 'Bump', 'Convert image or procedural height values into surface relief.', ['Height', 'Strength', 'Distance', 'Normal'], ['Normal'], [
        select('heightChannel', 'Channel', 'Red', ['Luminance', 'Red', 'Green', 'Blue'], { renderOnChange: true }),
        checkbox('invert', 'Invert', false),
        number('strength', 'Strength', 1, { min: 0, step: 0.01 }),
        number('distance', 'Distance', 1, { min: 0, step: 0.01 })
    ]),

    node('time', 'Game Nodes', 'Time', 'Provide time values for animated shaders.', [], ['Time', 'Sine Time', 'Cos Time', 'Delta Time']),
    node('panner', 'Game Nodes', 'Panner', 'Move UV coordinates over time.', ['UV', 'Speed X', 'Speed Y', 'Time'], ['UV'], [
        number('speedX', 'Speed X', 0.1, { step: 0.01 }),
        number('speedY', 'Speed Y', 0, { step: 0.01 })
    ]),
    node('flipbook', 'Game Nodes', 'Flipbook', 'Animate a spritesheet texture by time or rotation.', ['UV', 'Columns', 'Rows', 'Speed', 'Frame', 'Angle', 'Self Angle'], ['Color', 'Alpha', 'UV'], [
        texture('path', 'Texture'),
        number('columns', 'Columns', 4, { min: 1, step: 1 }),
        number('rows', 'Rows', 4, { min: 1, step: 1 }),
        number('speed', 'Speed', 12, { min: 0, step: 0.1, visibleWhen: { key: 'angleBased', notValue: true } }),
        number('frame', 'Frame', 0, { min: 0, step: 1 }),
        checkbox('loop', 'Loop', true, { visibleWhen: { key: 'angleBased', notValue: true } }),
        checkbox('angleBased', 'Angle Based', false, { renderOnChange: true }),
        checkbox('relative', 'Relative', true, { visibleWhen: { key: 'angleBased', value: true }, renderOnChange: true }),
        select('angleAxis', 'Axis', 'Y', ['X', 'Y', 'Z'], { visibleWhen: { key: 'angleBased', value: true }, renderOnChange: true }),
        number('angle', 'Angle', 0, { step: 0.01, visibleWhen: { key: 'angleBased', value: true } }),
        checkbox('fade', 'Fade', false, { renderOnChange: true }),
        number('fadeThreshold', 'Threshold', 0.25, { min: 0, max: 1, step: 0.01, uiWidget: 'slider', visibleWhen: { key: 'fade', value: true } })
    ]),
    node('playVideo', 'Game Nodes', 'Play Video', 'Sample a video file as a texture with autoplay, loop, and time control.', ['Vector', 'Tiling', 'Offset', 'Time'], ['Color', 'Alpha', 'R', 'G', 'B'], [
        Object.freeze({
            ...texture('path', 'Video'),
            folder: 'textures',
            extensions: VIDEO_EXTENSIONS
        }),
        vector2('tiling', 'Tiling', [1, 1]),
        vector2('offset', 'Offset', [0, 0]),
        checkbox('autoplay', 'Autoplay', true),
        checkbox('loop', 'Loop', true),
        number('time', 'Time', 0, { min: 0, step: 0.01 })
    ]),
    node('zDepth', 'Game Nodes', 'Z Depth', 'Create a screen-space contact/depth mask based on nearby scene geometry behind the current surface.', ['Transition', 'Hardness', 'Radius'], ['Factor', 'Distance', 'Color'], [
        number('transition', 'Transition', 0.25, { min: 0.0001, step: 0.01 }),
        number('hardness', 'Hardness', 0.5, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        number('radius', 'Radius', 1, { min: 0, max: 3, step: 1 })
    ], { width: 290 }),
    node('fresnel', 'Game Nodes', 'Fresnel', 'Create a view-angle mask.', ['Power', 'Bias', 'Strength', 'Color'], ['Factor', 'Color'], [
        number('power', 'Power', 5, { min: 0, step: 0.1 }),
        number('bias', 'Bias', 0, { step: 0.01 }),
        number('strength', 'Strength', 1, { step: 0.01 }),
        color('color', 'Color', '#ffffff')
    ]),
    node('getVar', 'Game Nodes', 'Get Var', 'Read an object or global variable and expose it to the shader graph.', [], ['Value', 'Color', 'Vector', 'Alpha'], [
        select('scope', 'Scope', 'Object', ['Object', 'Global']),
        text('varName', 'Var Name', 'myVar'),
        number('defaultValue', 'Default Value', 0, { step: 0.01 }),
        color('defaultColor', 'Default Color', '#ffffff'),
        vector('defaultVector', 'Default Vector', [0, 0, 0]),
        number('defaultAlpha', 'Default Alpha', 1, { min: 0, max: 1, step: 0.01 })
    ], { width: 280 }),
    node('getObjectData', 'Game Nodes', 'Get Object Data', 'Find one object by name/UUID or a small list by tag. Objects can drive Water Ripple automatically; the other outputs expose the first match.', [], ['Objects', 'Position', 'Rotation', 'Velocity', 'Speed', 'Scale', 'Radius', 'Count'], [
        select('source', 'Find By', 'Tag', ['Object', 'Tag'], { renderOnChange: true }),
        text('object', 'Object', '', { uiWidget: 'gameObjectSelect', resetOnChange: 'bone', renderOnChange: true, visibleWhen: { key: 'source', value: 'Object' } }),
        text('bone', 'Bone', '', { uiWidget: 'objectBoneSelect', visibleWhen: { key: 'source', value: 'Object' } }),
        text('tag', 'Tag', '', { uiWidget: 'tagSelect', visibleWhen: { key: 'source', value: 'Tag' } }),
        checkbox('local', 'Local', false, { description: 'Position and Rotation relative to the object or bone parent.' }),
        select('maxObjects', 'Max Objects', '4', ['1', '4', '8']),
        select('radiusMode', 'Radius Mode', 'Bounds', ['Bounds', 'Object Scale', 'Fixed']),
        number('radius', 'Base Radius', 0.5, { min: 0, max: 100, step: 0.05 })
    ], { width: 310 }),
    node('vertexColor', 'Game Nodes', 'Vertex Color', 'Read vertex color data from the mesh.', [], ['Color', 'Alpha', 'R', 'G', 'B'], [
        text('attributeName', 'Color Set', 'color', { labelWidth: 82, uiWidget: 'vertexColorAttributeSelect' })
    ], { width: 330 }),
    node('outline', 'Game Nodes', 'Outline', 'Draw the outer contour and visible internal silhouette or sharp edges. A vertex color in Mask makes the outer contour thinner.', ['Thickness', 'Color', 'Mask'], ['Outline'], [
        number('thickness', 'Thickness', 0.02, { min: 0, step: 0.001 }),
        color('color', 'Color', '#000000'),
        number('mask', 'Mask', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' })
    ], { width: 290 }),
    node('wind', 'Game Nodes', 'Wind', 'Animate vertices with layered wind waves. Connect Offset to Material Output > Vertex Offset and drive Mask with a vertex color, texture, custom attribute, or any scalar node chain.', ['Mask', 'Direction', 'Strength', 'Speed', 'Scale', 'Gust', 'Flutter', 'Time'], ['Offset'], [
        number('mask', 'Mask', 1, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' }),
        vector('direction', 'Direction', [1, 0, 0]),
        number('strength', 'Strength', 0.2, { min: 0, max: 4, step: 0.01, uiWidget: 'slider' }),
        number('speed', 'Speed', 1, { min: 0, max: 10, step: 0.01, uiWidget: 'slider' }),
        number('scale', 'Scale', 0.35, { min: 0, max: 10, step: 0.01, uiWidget: 'slider' }),
        number('gust', 'Gust', 0.35, { min: 0, max: 2, step: 0.01, uiWidget: 'slider' }),
        number('flutter', 'Flutter', 0.15, { min: 0, max: 1, step: 0.01, uiWidget: 'slider' })
    ], { width: 330 }),
    node('waterRipple', 'Game Nodes', 'Water Ripple', 'Add lightweight moving impact ripples to a water normal. Linear Velocity can use a global surface direction or follow the mesh UV orientation with adaptive world-speed correction.', [
        'Normal', 'Objects', 'Ripple Texture', 'Total Limit', 'Radius', 'Strength', 'Wave Frequency', 'Speed', 'Linear Velocity',
        'Falloff', 'Fade In', 'Fade Out', 'Size Influence', 'Contact Distance', 'Move Threshold', 'Emission Frequency'
    ], ['Normal', 'Color'], [
        number('totalLimit', 'Total Limit', 100, { min: 1, max: 256, step: 1 }),
        number('radius', 'Radius', 3, { min: 0.01, max: 100, step: 0.05 }),
        number('strength', 'Strength', 0.2, { min: 0, max: 4, step: 0.01, uiWidget: 'slider' }),
        number('frequency', 'Wave Frequency', 2, { min: 0.01, max: 20, step: 0.05 }),
        number('speed', 'Speed', 2, { min: 0.01, max: 50, step: 0.05 }),
        number('falloff', 'Falloff', 2, { min: 0.01, max: 16, step: 0.05 }),
        number('fadeInDuration', 'Fade In', 0.08, { min: 0.001, max: 10, step: 0.01 }),
        number('fadeOutDuration', 'Fade Out', 1, { min: 0.01, max: 20, step: 0.05 }),
        number('sizeInfluence', 'Size Influence', 1, { min: 0, max: 10, step: 0.05 }),
        select('surfaceAxis', 'Surface Axis', 'World Y', ['World X', 'World Y', 'World Z', 'Local X', 'Local Y', 'Local Z']),
        vector2('linearVelocity', 'Linear Velocity', [0, 0], { step: 0.05 }),
        checkbox('followUvFlow', 'Follow UV Map', false, { renderOnChange: true }),
        number('contactDistance', 'Contact Distance', 0.15, { min: 0, max: 10, step: 0.01 }),
        number('movementThreshold', 'Move Threshold', 0.1, { min: 0, max: 10, step: 0.01 }),
        number('emitFrequency', 'Emission Frequency', 5, { min: 0, max: 60, step: 0.1 })
    ], { width: 310 })
]);

const DEFINITIONS_BY_TYPE = new Map(MATERIAL_SHADER_NODE_DEFINITIONS.map((definition) => [definition.type, definition]));

export function normalizeMaterialShaderNodeType(type) {
    const normalized = String(type || '').trim();
    if (normalized === 'texture') return 'imageTexture';
    if (normalized === 'color') return 'rgb';
    if (normalized === 'phongBsdf' || normalized === 'lambertBsdf' || normalized === 'toonBsdf') return 'principledBsdf';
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
    return normalizeMaterialShaderNode({
        id: options.id || `${normalizedType}-${Date.now().toString(36)}`,
        type: normalizedType,
        title: definition.title,
        x: Number.isFinite(Number(options.x)) ? Number(options.x) : 0,
        y: Number.isFinite(Number(options.y)) ? Number(options.y) : 0,
        inputs: [...definition.inputs],
        outputs: [...definition.outputs],
        ...data
    });
}

export function normalizeMaterialShaderNode(node) {
    if (!node || typeof node !== 'object') return node;
    const originalType = String(node.type || '').trim();
    const definition = getMaterialShaderNodeDefinition(node.type);
    if (!definition) return node;
    node.type = definition.type;
    node.title = node.title || definition.title;
    if (originalType === 'phongBsdf') node.shadingModel = 'phong';
    else if (originalType === 'lambertBsdf') node.shadingModel = 'lambert';
    else if (originalType === 'toonBsdf') node.shadingModel = 'toon';
    if (definition.type === 'colorRamp') {
        const colorRampControl = definition.controls.find((control) => control.kind === 'colorRamp');
        const colorRamp = node.colorRamp && typeof node.colorRamp === 'object'
            ? node.colorRamp
            : cloneDefaultControlValue(colorRampControl ? colorRampControl.value : {});
        const sourceStops = Array.isArray(colorRamp.stops) && colorRamp.stops.length > 0
            ? colorRamp.stops
            : [
                { position: 0, color: '#000000', alpha: 1 },
                { position: 1, color: '#ffffff', alpha: 1 }
            ];
        const stops = ensureMaterialShaderColorRampStopIds(sourceStops);
        node.colorRamp = { ...colorRamp, stops };
        node.inputs = [
            ...definition.inputs,
            ...stops.map((stop) => getMaterialShaderColorRampStopSocket(stop))
        ];
    } else {
        node.inputs = [...definition.inputs];
    }
    node.outputs = definition.type === 'mapping' && isTriplanarMapping(node.mappingType)
        ? [...definition.outputs, ...TRIPLANAR_MASK_OUTPUTS]
        : [...definition.outputs];
    definition.controls.forEach((control) => {
        if (node[control.key] !== undefined) return;
        node[control.key] = cloneDefaultControlValue(control.value);
    });
    return node;
}
