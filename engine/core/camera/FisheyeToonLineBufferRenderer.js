import * as THREE from 'three';

function normalizeResolution(value) {
    const parsed = Number(value);
    const clamped = THREE.MathUtils.clamp(Number.isFinite(parsed) ? parsed : 256, 64, 1024);
    return 2 ** Math.round(Math.log2(clamped));
}

const SHADER_GRAPH_UNIFORM_GLSL_TYPES = Object.freeze({
    float: 'float',
    color3: 'vec3',
    vec2: 'vec2',
    vec3: 'vec3',
    mat4: 'mat4',
    sampler2D: 'sampler2D',
    samplerCube: 'samplerCube'
});

function getShaderGraphAlphaCapture(original, transparentDetail) {
    if (
        !transparentDetail
        || !original
        || (original.transparent !== true && !(Number(original.alphaTest) > 0))
    ) return null;

    const backend = original.userData && original.userData._shaderGraphGpuBackend;
    const program = backend && backend.program;
    const expression = program && program.expressions && program.expressions.alpha;
    if (!expression || expression.glslType !== 'float') return null;

    // The compact fisheye geometry shader currently provides UVs but not the
    // Shader Graph's optional custom attributes/geometry varyings. Refuse only
    // those uncommon alpha graphs instead of risking a broken capture shader.
    // Texture, Flipbook, ramps and regular math expressions all use this path.
    if (
        (Array.isArray(expression.attributes) && expression.attributes.length > 0)
        || (Array.isArray(expression.helpers) && expression.helpers.length > 0)
    ) return null;

    const uniforms = (Array.isArray(expression.uniforms) ? expression.uniforms : [])
        .filter((uniform) => uniform && SHADER_GRAPH_UNIFORM_GLSL_TYPES[uniform.type]);
    const declarations = uniforms
        .map((uniform) => `uniform ${SHADER_GRAPH_UNIFORM_GLSL_TYPES[uniform.type]} ${uniform.name};`)
        .join('\n');
    const helperDeclarations = (Array.isArray(expression.helperDeclarations)
        ? expression.helperDeclarations
        : [])
        .map((declaration) => String(declaration || '').trim())
        .filter(Boolean)
        .join('\n');

    return {
        code: expression.code,
        uniforms,
        declarations: [declarations, helperDeclarations].filter(Boolean).join('\n'),
        signature: String(program.signature || expression.code || '')
    };
}

function createShaderGraphUniformFallback(uniform) {
    if (!uniform) return null;
    if (uniform.type === 'float') return Number(uniform.value) || 0;
    if (uniform.type === 'vec2') {
        const value = Array.isArray(uniform.value) ? uniform.value : [0, 0];
        return new THREE.Vector2(Number(value[0]) || 0, Number(value[1]) || 0);
    }
    if (uniform.type === 'vec3') {
        const value = Array.isArray(uniform.value) ? uniform.value : [0, 0, 0];
        return new THREE.Vector3(Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0);
    }
    if (uniform.type === 'color3') return new THREE.Color(uniform.value || '#ffffff');
    if (uniform.type === 'mat4') {
        const matrix = new THREE.Matrix4();
        if (Array.isArray(uniform.value) && uniform.value.length >= 16) matrix.fromArray(uniform.value);
        return matrix;
    }
    // Texture uniforms must come from the already compiled source material.
    // A path string is not a valid WebGL sampler value.
    if (uniform.type === 'sampler2D' || uniform.type === 'samplerCube') return null;
    return uniform.value ?? null;
}

function buildGeometryFragmentShader(shaderGraphAlpha = null) {
    const shaderGraphDeclarations = shaderGraphAlpha
        ? `#define EDGE_USE_SHADER_GRAPH_ALPHA\n${shaderGraphAlpha.declarations}`
        : '';
    const shaderGraphCoverage = shaderGraphAlpha
        ? `coverage *= clamp( ${shaderGraphAlpha.code}, 0.0, 1.0 );`
        : '';

    return GEOMETRY_FRAGMENT_SHADER_TEMPLATE
        .replace('/*__EDGE_SHADER_GRAPH_ALPHA_DECLARATIONS__*/', shaderGraphDeclarations)
        .replace('/*__EDGE_SHADER_GRAPH_ALPHA_COVERAGE__*/', shaderGraphCoverage);
}

const GEOMETRY_VERTEX_SHADER = `
    #define NORMAL

    varying vec3 vEdgeWorldPosition;
    #ifdef EDGE_USE_UV
        varying vec2 vEdgeUv;
    #endif

    #if defined( FLAT_SHADED )
        varying vec3 vViewPosition;
    #endif

    #include <common>
    #include <batching_pars_vertex>
    #include <normal_pars_vertex>
    #include <morphtarget_pars_vertex>
    #include <skinning_pars_vertex>
    #include <clipping_planes_pars_vertex>

    void main() {
        #include <batching_vertex>
        #include <beginnormal_vertex>
        #include <morphinstance_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <normal_vertex>

        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>

        vec4 edgeWorldPosition = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
            edgeWorldPosition = batchingMatrix * edgeWorldPosition;
        #endif
        #ifdef USE_INSTANCING
            edgeWorldPosition = instanceMatrix * edgeWorldPosition;
        #endif
        vEdgeWorldPosition = (modelMatrix * edgeWorldPosition).xyz;

        #ifdef EDGE_USE_UV
            vEdgeUv = uv;
        #endif
        #if defined( FLAT_SHADED )
            vViewPosition = -mvPosition.xyz;
        #endif
    }
`;

const GEOMETRY_FRAGMENT_SHADER_TEMPLATE = `
    #define NORMAL

    uniform float uNearDistance;
    uniform float uFarDistance;
    uniform float uSelectionCode;
    uniform float uAlphaThreshold;
    uniform float uOpacity;
    varying vec3 vEdgeWorldPosition;

    #ifdef EDGE_USE_UV
        varying vec2 vEdgeUv;
        #define vUv vEdgeUv
    #endif
    #ifdef EDGE_USE_MAP
        uniform sampler2D uMap;
        uniform mat3 uMapTransform;
    #endif
    #ifdef EDGE_USE_ALPHA_MAP
        uniform sampler2D uAlphaMap;
        uniform mat3 uAlphaMapTransform;
        uniform bool uAlphaMapUsesAlpha;
    #endif

    #if defined( FLAT_SHADED )
        varying vec3 vViewPosition;
    #endif

    #include <common>
    #include <normal_pars_fragment>
    #include <clipping_planes_pars_fragment>

    /*__EDGE_SHADER_GRAPH_ALPHA_DECLARATIONS__*/

    vec2 octahedralSignNotZero(vec2 value) {
        return vec2(value.x >= 0.0 ? 1.0 : -1.0, value.y >= 0.0 ? 1.0 : -1.0);
    }

    vec2 encodeOctahedralNormal(vec3 normalValue) {
        normalValue /= max(abs(normalValue.x) + abs(normalValue.y) + abs(normalValue.z), 0.000001);
        vec2 encoded = normalValue.xy;
        if (normalValue.z < 0.0) {
            encoded = (1.0 - abs(encoded.yx)) * octahedralSignNotZero(encoded.xy);
        }
        return encoded * 0.5 + 0.5;
    }

    void main() {
        #include <clipping_planes_fragment>

        float coverage = uOpacity;
        #ifdef EDGE_USE_MAP
            vec2 mapUv = (uMapTransform * vec3(vEdgeUv, 1.0)).xy;
            coverage *= texture2D(uMap, mapUv).a;
        #endif
        #ifdef EDGE_USE_ALPHA_MAP
            vec2 alphaUv = (uAlphaMapTransform * vec3(vEdgeUv, 1.0)).xy;
            vec4 alphaSample = texture2D(uAlphaMap, alphaUv);
            coverage *= uAlphaMapUsesAlpha ? alphaSample.a : alphaSample.g;
        #endif
        /*__EDGE_SHADER_GRAPH_ALPHA_COVERAGE__*/
        if (coverage <= 0.0 || coverage < uAlphaThreshold) discard;

        #include <normal_fragment_begin>
        vec3 worldNormal = inverseTransformDirection(normalize(normal), viewMatrix);

        // GPU backface culling follows triangle winding, not the normal
        // attribute. Imported/modelled geometry can have its normals inverted
        // without its indices being rewound; in that case the regular cubemap
        // capture would incorrectly treat the outer shell as visible and hide
        // geometry inside it. Match Toon Line's normal-facing semantics by
        // rejecting normals that point away from the camera. Double-sided
        // materials deliberately keep both orientations.
        #ifndef DOUBLE_SIDED
            if (dot(worldNormal, cameraPosition - vEdgeWorldPosition) <= 0.0) discard;
        #endif

        vec2 encodedNormal = encodeOctahedralNormal(worldNormal);
        float radialDepth = clamp(
            (length(vEdgeWorldPosition - cameraPosition) - uNearDistance)
                / max(uFarDistance - uNearDistance, 0.000001),
            0.0,
            1.0
        );
        gl_FragColor = vec4(encodedNormal, radialDepth, uSelectionCode);
    }
`;

/**
 * Captures world-space normals, radial depth and material membership into one
 * fisheye-aligned RGBA buffer. Octahedral normal encoding leaves one channel
 * for depth and one for the material mask, keeping the cost to one cubemap.
 */
export class FisheyeToonLineBufferRenderer {
    constructor() {
        this._captureResolution = 0;
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._screenTarget = null;
        this._materialCache = new WeakMap();
        this._materialEntries = new Set();
        this._captureSerial = 0;
        this._worldPosition = new THREE.Vector3();
        this._worldQuaternion = new THREE.Quaternion();
        this._backgroundColor = new THREE.Color(0.5, 0.5, 1.0);

        this._projectionScene = new THREE.Scene();
        this._projectionCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._projectionMaterial = new THREE.ShaderMaterial({
            name: 'FisheyeToonLineGeometryProjection',
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
            uniforms: {
                tCubeGeometry: { value: null },
                uAspect: { value: 1 },
                uFrameScale: { value: new THREE.Vector2(1, 1) },
                uFrameOffset: { value: new THREE.Vector2() },
                uFieldOfView: { value: Math.PI },
                uZoom: { value: 1 },
                uEdgeFeather: { value: 0.015 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4(position.xy, 0.0, 1.0);
                }
            `,
            fragmentShader: `
                uniform samplerCube tCubeGeometry;
                uniform float uAspect;
                uniform vec2 uFrameScale;
                uniform vec2 uFrameOffset;
                uniform float uFieldOfView;
                uniform float uZoom;
                uniform float uEdgeFeather;
                varying vec2 vUv;

                void main() {
                    vec2 lens = (vUv * 2.0 - 1.0 - uFrameOffset) / uFrameScale;
                    lens.x *= uAspect;
                    lens /= max(uZoom, 0.0001);
                    float radius = length(lens);
                    if (radius >= 1.0) {
                        gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0);
                        return;
                    }

                    float theta = radius * uFieldOfView * 0.5;
                    vec2 radial = radius > 0.00001 ? lens / radius : vec2(0.0);
                    float sinTheta = sin(theta);
                    vec3 direction = normalize(vec3(
                        radial.x * sinTheta,
                        radial.y * sinTheta,
                        -cos(theta)
                    ));
                    vec4 geometry = textureCube(tCubeGeometry, direction);
                    float feather = max(uEdgeFeather, 0.00001);
                    float lensWeight = 1.0 - smoothstep(1.0 - feather, 1.0, radius);
                    gl_FragColor = mix(vec4(0.5, 0.5, 1.0, 1.0), geometry, lensWeight);
                }
            `
        });
        this._projectionQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._projectionMaterial);
        this._projectionQuad.frustumCulled = false;
        this._projectionScene.add(this._projectionQuad);
    }

    _ensureTargets(captureResolution, width, height, near, far) {
        const normalizedCaptureResolution = normalizeResolution(captureResolution);
        if (!this._cubeTarget || this._captureResolution !== normalizedCaptureResolution) {
            if (this._cubeTarget) this._cubeTarget.dispose();
            this._cubeTarget = new THREE.WebGLCubeRenderTarget(normalizedCaptureResolution, {
                generateMipmaps: false,
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                type: THREE.HalfFloatType,
                format: THREE.RGBAFormat,
                colorSpace: THREE.NoColorSpace,
                depthBuffer: true
            });
            this._cubeTarget.texture.name = 'FisheyeToonLineGeometryCube';
            this._cubeCamera = new THREE.CubeCamera(near, far, this._cubeTarget);
            this._captureResolution = normalizedCaptureResolution;
        }

        const safeWidth = Math.max(1, Math.floor(Number(width) || 1));
        const safeHeight = Math.max(1, Math.floor(Number(height) || 1));
        if (!this._screenTarget) {
            this._screenTarget = new THREE.WebGLRenderTarget(safeWidth, safeHeight, {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                type: THREE.HalfFloatType,
                format: THREE.RGBAFormat,
                colorSpace: THREE.NoColorSpace,
                depthBuffer: false,
                stencilBuffer: false
            });
            this._screenTarget.texture.name = 'FisheyeToonLineGeometry';
        } else if (this._screenTarget.width !== safeWidth || this._screenTarget.height !== safeHeight) {
            this._screenTarget.setSize(safeWidth, safeHeight);
        }

        for (const faceCamera of this._cubeCamera.children) {
            if (!faceCamera || !faceCamera.isCamera) continue;
            faceCamera.near = near;
            faceCamera.far = far;
            faceCamera.updateProjectionMatrix();
        }
    }

    _updateTextureTransform(texture, targetMatrix) {
        if (!texture || !targetMatrix) return;
        if (texture.matrixAutoUpdate === true && typeof texture.updateMatrix === 'function') texture.updateMatrix();
        if (texture.matrix && typeof targetMatrix.copy === 'function') targetMatrix.copy(texture.matrix);
    }

    _getGeometryMaterial(original, selectionCode, near, far, transparentDetail, visible = true) {
        if (!original || original.visible === false) return null;
        const sourceSide = original.side;
        const side = sourceSide === THREE.BackSide || sourceSide === THREE.DoubleSide
            ? sourceSide
            : THREE.FrontSide;
        const shaderGraphAlpha = getShaderGraphAlphaCapture(original, transparentDetail);
        // Shader Graph assigns diffuseColor.a after Three's native map/alphaMap
        // chunks. When it owns Alpha, mirror that replacement instead of
        // multiplying the native textures a second time.
        const useAlphaMap = !shaderGraphAlpha && transparentDetail && !!original.alphaMap;
        const alphaMapUsesAlpha = useAlphaMap && original.userData?._edgeAlphaMapUsesAlpha === true;
        const useMapAlpha = !shaderGraphAlpha && !alphaMapUsesAlpha && transparentDetail && !!original.map && (
            original.transparent === true || Number(original.alphaTest) > 0
        );
        const alphaThreshold = transparentDetail
            ? THREE.MathUtils.clamp(Number(original.alphaTest) || 0.5, 0, 1)
            : 0;
        const signature = [
            selectionCode,
            visible ? 1 : 0,
            side,
            original.flatShading ? 1 : 0,
            useMapAlpha ? original.map.uuid : '',
            useAlphaMap ? original.alphaMap.uuid : '',
            alphaMapUsesAlpha,
            shaderGraphAlpha ? shaderGraphAlpha.signature : '',
            alphaThreshold
        ].join(':');
        let entries = this._materialCache.get(original);
        if (!entries) {
            entries = new Map();
            this._materialCache.set(original, entries);
        }
        let entry = entries.get(signature);
        if (!entry) {
            const defines = {};
            if (useMapAlpha || useAlphaMap || shaderGraphAlpha) defines.EDGE_USE_UV = 1;
            if (useMapAlpha) defines.EDGE_USE_MAP = 1;
            if (useAlphaMap) defines.EDGE_USE_ALPHA_MAP = 1;
            const uniforms = {
                uNearDistance: { value: near },
                uFarDistance: { value: far },
                uSelectionCode: { value: selectionCode },
                uAlphaThreshold: { value: alphaThreshold },
                uOpacity: { value: Number.isFinite(Number(original.opacity)) ? Number(original.opacity) : 1 },
                uMap: { value: useMapAlpha ? original.map : null },
                uMapTransform: { value: new THREE.Matrix3() },
                uAlphaMap: { value: useAlphaMap ? original.alphaMap : null },
                uAlphaMapUsesAlpha: { value: alphaMapUsesAlpha },
                uAlphaMapTransform: { value: new THREE.Matrix3() }
            };
            if (shaderGraphAlpha) {
                const sourceShader = original.userData && original.userData._compiledShaderGraphGpuShader;
                shaderGraphAlpha.uniforms.forEach((uniform) => {
                    const sourceUniform = sourceShader && sourceShader.uniforms && sourceShader.uniforms[uniform.name];
                    uniforms[uniform.name] = {
                        value: sourceUniform ? sourceUniform.value : createShaderGraphUniformFallback(uniform)
                    };
                });
            }
            const material = new THREE.ShaderMaterial({
                name: `FisheyeToonGeometry:${original.name || original.uuid}`,
                defines,
                uniforms,
                vertexShader: GEOMETRY_VERTEX_SHADER,
                fragmentShader: buildGeometryFragmentShader(shaderGraphAlpha),
                side,
                // Match the Perspective Toon Line normal pass: this is a
                // geometry visibility buffer, so regular depth occlusion must
                // remain enabled even for display-only source materials.
                depthTest: true,
                depthWrite: true,
                transparent: false,
                blending: THREE.NoBlending,
                toneMapped: false,
                clipping: true
            });
            material.flatShading = original.flatShading === true;
            material.visible = visible;
            material.clippingPlanes = original.clippingPlanes || null;
            material.clipIntersection = original.clipIntersection === true;
            material.polygonOffset = original.polygonOffset === true;
            material.polygonOffsetFactor = Number(original.polygonOffsetFactor) || 0;
            material.polygonOffsetUnits = Number(original.polygonOffsetUnits) || 0;
            entry = { original, signature, material, shaderGraphAlpha, lastUsed: this._captureSerial };
            entries.set(signature, entry);
            this._materialEntries.add(entry);
        }

        const uniforms = entry.material.uniforms;
        uniforms.uNearDistance.value = near;
        uniforms.uFarDistance.value = far;
        uniforms.uSelectionCode.value = selectionCode;
        uniforms.uOpacity.value = Number.isFinite(Number(original.opacity)) ? Number(original.opacity) : 1;
        if (entry.shaderGraphAlpha) {
            const sourceShader = original.userData && original.userData._compiledShaderGraphGpuShader;
            entry.shaderGraphAlpha.uniforms.forEach((uniform) => {
                const sourceUniform = sourceShader && sourceShader.uniforms && sourceShader.uniforms[uniform.name];
                if (sourceUniform && uniforms[uniform.name]) {
                    // Logic variables (the mouth pose in this project) replace
                    // their values at runtime, so copy the current value every
                    // capture instead of keeping only the initial reference.
                    uniforms[uniform.name].value = sourceUniform.value;
                }
            });
        }
        this._updateTextureTransform(original.map, uniforms.uMapTransform.value);
        this._updateTextureTransform(original.alphaMap, uniforms.uAlphaMapTransform.value);
        entry.material.visible = visible;
        entry.lastUsed = this._captureSerial;
        return entry.material;
    }

    _pruneUnusedMaterials() {
        for (const entry of this._materialEntries) {
            if (!entry || entry.lastUsed >= this._captureSerial - 16) continue;
            if (entry.material) entry.material.dispose();
            if (entry.original) {
                const entries = this._materialCache.get(entry.original);
                if (entries) {
                    entries.delete(entry.signature);
                    if (entries.size === 0) this._materialCache.delete(entry.original);
                }
            }
            this._materialEntries.delete(entry);
        }
    }

    render(renderer, scene, camera, cameraObject, options = {}) {
        if (!renderer || !scene || !camera || !cameraObject) return null;
        const width = Math.max(1, Math.floor(Number(options.width) || 1));
        const height = Math.max(1, Math.floor(Number(options.height) || 1));
        const near = Math.max(0.001, Number(camera.near) || 0.1);
        const far = Math.max(near + 0.001, Number(camera.far) || 1000);
        this._ensureTargets(options.captureResolution, width, height, near, far);

        const hasMaterialFilter = options.hasMaterialFilter === true;
        const isMaterialSelected = typeof options.isMaterialSelected === 'function'
            ? options.isMaterialSelected
            : () => true;
        const respectOcclusion = options.respectOcclusion !== false;
        const transparentDetail = options.transparentDetail !== false;
        this._captureSerial += 1;
        const materialRecords = [];
        const hiddenNodes = [];

        scene.traverse((node) => {
            if (!node || node.visible !== true) return;
            if (node.userData && (node.userData.isHelper || node.userData._sceneSystemVisual === true)) {
                hiddenNodes.push(node);
                node.visible = false;
                return;
            }
            if (!node.isMesh) {
                if (node.isLine || node.isLineSegments || node.isLineLoop || node.isPoints || node.isSprite) {
                    hiddenNodes.push(node);
                    node.visible = false;
                }
                return;
            }

            const originals = Array.isArray(node.material) ? node.material : [node.material];
            const replacements = originals.map((material) => {
                const selected = !hasMaterialFilter || !!isMaterialSelected(material);
                const selectionCode = selected ? 0 : 0.5;
                return this._getGeometryMaterial(
                    material,
                    selectionCode,
                    near,
                    far,
                    transparentDetail,
                    selected || respectOcclusion
                );
            });
            materialRecords.push({ node, material: node.material });
            node.material = Array.isArray(node.material) ? replacements : replacements[0];
        });

        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousBackground = scene.background;
        const previousClearColor = typeof renderer.getClearColor === 'function'
            ? renderer.getClearColor(new THREE.Color()).clone()
            : null;
        const previousClearAlpha = typeof renderer.getClearAlpha === 'function' ? renderer.getClearAlpha() : 1;
        const previousShadowAutoUpdate = renderer.shadowMap ? renderer.shadowMap.autoUpdate : null;
        const previousShadowNeedsUpdate = renderer.shadowMap ? renderer.shadowMap.needsUpdate : null;

        try {
            scene.background = null;
            renderer.autoClear = true;
            if (typeof renderer.setClearColor === 'function') renderer.setClearColor(this._backgroundColor, 1);
            if (renderer.shadowMap) {
                renderer.shadowMap.autoUpdate = false;
                renderer.shadowMap.needsUpdate = false;
            }
            camera.updateMatrixWorld(true);
            camera.getWorldPosition(this._worldPosition);
            camera.getWorldQuaternion(this._worldQuaternion);
            this._cubeCamera.position.copy(this._worldPosition);
            this._cubeCamera.quaternion.copy(this._worldQuaternion);
            for (const faceCamera of this._cubeCamera.children) {
                if (faceCamera && faceCamera.layers) faceCamera.layers.mask = camera.layers.mask;
            }
            this._cubeCamera.update(renderer, scene);

            this._projectionMaterial.uniforms.tCubeGeometry.value = this._cubeTarget.texture;
            const frame = camera.userData?.gameplayCameraFrame ?? camera.userData?.editorCameraFrame;
            const uniforms = this._projectionMaterial.uniforms;
            uniforms.uAspect.value = frame?.aspect ?? width / height;
            uniforms.uFrameScale.value.set(frame?.scaleX ?? 1, frame?.scaleY ?? 1);
            uniforms.uFrameOffset.value.set(frame?.panX ?? 0, frame?.panY ?? 0);
            this._projectionMaterial.uniforms.uFieldOfView.value = THREE.MathUtils.degToRad(
                THREE.MathUtils.clamp(Number(cameraObject.fisheyeFov) || 180, 30, 360)
            );
            this._projectionMaterial.uniforms.uZoom.value = THREE.MathUtils.clamp(
                Number(cameraObject.fisheyeZoom) || 1,
                0.1,
                4
            );
            this._projectionMaterial.uniforms.uEdgeFeather.value = THREE.MathUtils.clamp(
                Number(cameraObject.fisheyeEdgeFeather) || 0,
                0,
                0.25
            );
            renderer.setRenderTarget(this._screenTarget);
            renderer.clear(true, true, true);
            renderer.render(this._projectionScene, this._projectionCamera);
        } finally {
            renderer.setRenderTarget(previousTarget || null);
            renderer.autoClear = previousAutoClear;
            scene.background = previousBackground;
            if (previousClearColor && typeof renderer.setClearColor === 'function') {
                renderer.setClearColor(previousClearColor, previousClearAlpha);
            }
            if (renderer.shadowMap) {
                if (typeof previousShadowAutoUpdate === 'boolean') renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
                if (typeof previousShadowNeedsUpdate === 'boolean') renderer.shadowMap.needsUpdate = previousShadowNeedsUpdate;
            }
            for (let i = materialRecords.length - 1; i >= 0; i--) {
                materialRecords[i].node.material = materialRecords[i].material;
            }
            for (let i = hiddenNodes.length - 1; i >= 0; i--) hiddenNodes[i].visible = true;
            this._pruneUnusedMaterials();
        }

        return this._screenTarget.texture;
    }

    dispose() {
        if (this._cubeTarget) this._cubeTarget.dispose();
        if (this._screenTarget) this._screenTarget.dispose();
        for (const entry of this._materialEntries) {
            if (entry && entry.material) entry.material.dispose();
        }
        this._materialEntries.clear();
        this._projectionQuad.geometry.dispose();
        this._projectionMaterial.dispose();
        this._cubeTarget = null;
        this._cubeCamera = null;
        this._screenTarget = null;
    }
}
