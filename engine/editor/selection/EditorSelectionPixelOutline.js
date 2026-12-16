import {
    Color, CustomBlending, DepthTexture, MaxEquation, MeshDepthMaterial, NearestFilter,
    OneFactor, RGBAFormat, SpriteMaterial, UnsignedIntType, Vector2, Vector4, WebGLRenderTarget
} from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const MASK_FRAGMENT = `
    #include <logdepthbuf_fragment>
    #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        float selectionDepth = gl_FragDepth;
    #else
        float selectionDepth = gl_FragCoord.z;
    #endif
    vec2 pixelsPerCell = edgeSceneSize * edgeMaskInvSize;
    vec2 cell = floor( gl_FragCoord.xy );
    vec2 first = ceil( cell * pixelsPerCell - 0.5 );
    vec2 last = ceil( ( cell + 1.0 ) * pixelsPerCell - 0.5 ) - 1.0;
    vec2 depthSlope = vec2( dFdx( selectionDepth ), dFdy( selectionDepth ) );
    float tolerance = 0.0000004 + edgeDepthSampleOffset * dot( abs( depthSlope ), 1.0 / pixelsPerCell );
    // Match the selected plane against each scene pixel at the same position.
    // The four mask channels preserve visibility within a half-resolution cell.
    vec4 coverage;
    for ( int i = 0; i < 4; ++i ) {
        vec2 pixel = vec2( i % 2 == 0 ? first.x : last.x, i < 2 ? first.y : last.y );
        float sceneDepth = texelFetch( edgeSceneDepth, ivec2( pixel ), 0 ).r;
        vec2 offset = ( pixel + 0.5 ) / pixelsPerCell - gl_FragCoord.xy;
        float depthAtPixel = selectionDepth + dot( depthSlope, offset );
        #if defined( USE_REVERSED_DEPTH_BUFFER )
            coverage[ i ] = step( sceneDepth, depthAtPixel + tolerance );
        #else
            coverage[ i ] = step( depthAtPixel, sceneDepth + tolerance );
        #endif
    }
    if ( dot( coverage, vec4( 1.0 ) ) < 0.5 ) discard;
    gl_FragColor = coverage;
    return;
`;

const OUTPUT_OUTLINE = `
    if ( edgeMaskEnabled ) {
        vec4 coverage = texture2D( edgeMask, vUv );
        vec2 cell = floor( vUv / edgeMaskInvSize );
        vec2 first = ceil( cell * edgeSceneSize * edgeMaskInvSize - 0.5 );
        vec2 subpixel = step( vec2( 1.0 ), floor( vUv * edgeSceneSize ) - first );
        float visible = mix( mix( coverage.r, coverage.g, subpixel.x ),
                             mix( coverage.b, coverage.a, subpixel.x ), subpixel.y );
        if ( visible > 0.5 ) {
            vec2 dx = vec2( edgeMaskInvSize.x, 0.0 );
            vec2 dy = vec2( 0.0, edgeMaskInvSize.y );
            float inside = min(
                min( selectionCoverage( vUv - dx ), selectionCoverage( vUv + dx ) ),
                min( selectionCoverage( vUv - dy ), selectionCoverage( vUv + dy ) )
            );
            if ( inside < 0.5 ) gl_FragColor = vec4( edgeOutlineColor, 1.0 );
        }
    }
`;

export class EditorSelectionPixelOutline {
    constructor() {
        this.outputPass = new OutputPass();
        const { material, uniforms } = this.outputPass;
        material.depthTest = false;
        material.depthWrite = false;
        this.maskUniforms = {
            edgeSceneDepth: { value: null },
            edgeSceneSize: { value: new Vector2() },
            edgeDepthSampleOffset: { value: 0 },
            edgeMaskInvSize: { value: new Vector2() }
        };
        Object.assign(uniforms, {
            edgeMaskEnabled: { value: false },
            edgeMask: { value: null },
            edgeOutlineColor: { value: new Color() },
            edgeSceneSize: this.maskUniforms.edgeSceneSize,
            edgeMaskInvSize: this.maskUniforms.edgeMaskInvSize
        });
        material.fragmentShader = material.fragmentShader
            .replace('uniform sampler2D tDiffuse;', `
                uniform sampler2D tDiffuse;
                uniform sampler2D edgeMask;
                uniform vec2 edgeSceneSize;
                uniform vec2 edgeMaskInvSize;
                uniform vec3 edgeOutlineColor;
                uniform bool edgeMaskEnabled;
                float selectionCoverage( vec2 uv ) {
                    return dot( texture2D( edgeMask, uv ), vec4( 1.0 ) );
                }
            `)
            .replace('// color space', `${OUTPUT_OUTLINE}\n// color space`);
        this.materials = new WeakMap();
        this.clearColor = new Color();
        this.viewport = new Vector4();
        this.mask = null;
        this.beauty = null;
    }

    getMaskMaterial(source) {
        if (!source.colorWrite || source.opacity <= 0 || source.isShaderMaterial || source.isRawShaderMaterial) return null;
        let mask = this.materials.get(source);
        if (!mask) {
            mask = source.isSpriteMaterial ? new SpriteMaterial() : new MeshDepthMaterial();
            mask.transparent = false;
            mask.depthTest = false;
            mask.depthWrite = false;
            mask.blending = CustomBlending;
            mask.blendEquation = MaxEquation;
            mask.blendSrc = OneFactor;
            mask.blendDst = OneFactor;
            mask.onBeforeCompile = (shader) => {
                Object.assign(shader.uniforms, this.maskUniforms);
                shader.fragmentShader = `uniform sampler2D edgeSceneDepth;
                    uniform vec2 edgeSceneSize;
                    uniform float edgeDepthSampleOffset;
                    uniform vec2 edgeMaskInvSize;\n` + shader.fragmentShader
                    .replace('#include <logdepthbuf_fragment>', MASK_FRAGMENT);
            };
            this.materials.set(source, mask);
            const dispose = () => {
                source.removeEventListener('dispose', dispose);
                mask.dispose();
                this.materials.delete(source);
            };
            source.addEventListener('dispose', dispose);
        }
        const alphaTest = Math.max(source.alphaTest || 0, source.transparent ? 0.01 : 0);
        const alphaHash = source.alphaHash;
        const usesAlpha = alphaTest > 0 || alphaHash;
        const map = usesAlpha ? source.map || null : null;
        const alphaMap = usesAlpha ? source.alphaMap || null : null;
        const displacementMap = source.displacementMap || null;
        if (mask.map !== map || mask.alphaMap !== alphaMap || mask.displacementMap !== displacementMap ||
            mask.side !== source.side || mask.alphaHash !== alphaHash) mask.needsUpdate = true;
        mask.map = map;
        mask.alphaMap = alphaMap;
        mask.displacementMap = displacementMap;
        mask.displacementScale = source.displacementScale;
        mask.displacementBias = source.displacementBias;
        mask.side = source.side;
        mask.opacity = source.opacity;
        mask.alphaTest = alphaTest;
        mask.alphaHash = alphaHash;
        mask.wireframe = source.wireframe === true;
        if (source.isSpriteMaterial) {
            if (mask.sizeAttenuation !== source.sizeAttenuation) mask.needsUpdate = true;
            mask.sizeAttenuation = source.sizeAttenuation;
            mask.rotation = source.rotation;
        }
        mask.clippingPlanes = source.clippingPlanes;
        mask.clipIntersection = source.clipIntersection;
        mask.userData = source.userData;
        return mask;
    }

    begin(renderer, scene, camera, color) {
        this.outputPass.uniforms.edgeMaskEnabled.value = false;
        this.outputPass.uniforms.edgeOutlineColor.value.fromArray(color);
        renderer.setEditorSelectionMask({
            scene,
            camera,
            capture: (beauty, draw) => this.capture(renderer, beauty, draw)
        });
    }

    end(renderer) {
        renderer.setEditorSelectionMask(null);
        this.outputPass.uniforms.edgeMaskEnabled.value = false;
        this.maskUniforms.edgeSceneDepth.value = null;
    }

    capture(renderer, beauty, draw) {
        if (this.outputPass.uniforms.edgeMaskEnabled.value) return;
        if (!this.mask) {
            this.mask = new WebGLRenderTarget(1, 1, {
                format: RGBAFormat,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
                depthBuffer: false
            });
            this.outputPass.uniforms.edgeMask.value = this.mask.texture;
        }
        const width = Math.ceil(beauty.width / 2);
        const height = Math.ceil(beauty.height / 2);
        this.mask.setSize(width, height);
        this.maskUniforms.edgeSceneDepth.value = beauty.depthTexture;
        this.maskUniforms.edgeSceneSize.value.set(beauty.width, beauty.height);
        this.maskUniforms.edgeDepthSampleOffset.value = beauty.samples > 0 ? 0.5 : 0.05;
        this.maskUniforms.edgeMaskInvSize.value.set(1 / width, 1 / height);

        const alpha = renderer.getClearAlpha();
        renderer.getClearColor(this.clearColor);
        const preparedMaterials = new Map();
        try {
            renderer.setRenderTarget(this.mask);
            renderer.setClearColor(0, 0);
            renderer.clear(true, false, false);
            draw((material) => {
                if (!preparedMaterials.has(material)) preparedMaterials.set(material, this.getMaskMaterial(material));
                return preparedMaterials.get(material);
            });
        } finally {
            renderer.setRenderTarget(beauty);
            renderer.setClearColor(this.clearColor, alpha);
        }
        this.outputPass.uniforms.edgeMaskEnabled.value = true;
    }

    renderViewport(renderer, scene, camera, color) {
        if (!this.beauty) {
            this.beauty = new WebGLRenderTarget(1, 1);
            this.beauty.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
            const gl = renderer.getContext();
            this.beauty.samples = gl.getParameter(gl.SAMPLES);
        }
        const { z: width, w: height } = renderer.getCurrentViewport(this.viewport);
        this.beauty.setSize(Math.max(1, width), Math.max(1, height));
        const previousTarget = renderer.getRenderTarget();
        this.begin(renderer, scene, camera, color);
        try {
            renderer.setRenderTarget(this.beauty);
            renderer.clear(true, true, false);
            renderer.render(scene, camera);
            renderer.setRenderTarget(previousTarget);
            this.outputPass.renderToScreen = true;
            this.outputPass.render(renderer, null, this.beauty);
        } finally {
            renderer.setRenderTarget(previousTarget);
            this.end(renderer);
        }
    }
}
