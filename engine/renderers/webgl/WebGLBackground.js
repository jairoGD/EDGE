import {
	BackSide,
	FrontSide,
	CubeUVReflectionMapping,
	EquirectangularReflectionMapping,
	EquirectangularRefractionMapping,
	SRGBTransfer
} from '../../Constants.js';
import { BoxGeometry } from '../../geometries/BoxGeometry.js';
import { PlaneGeometry } from '../../geometries/PlaneGeometry.js';
import { ShaderMaterial } from '../../materials/ShaderMaterial.js';
import { Color } from '../../math/Color.js';
import { ColorManagement } from '../../math/ColorManagement.js';
import { Euler } from '../../math/Euler.js';
import { Matrix3 } from '../../math/Matrix3.js';
import { Matrix4 } from '../../math/Matrix4.js';
import { Vector4 } from '../../math/Vector4.js';
import { Mesh } from '../../objects/Mesh.js';
import { ShaderLib } from '../shaders/ShaderLib.js?v=2';
import { cloneUniforms, getUnlitUniformColorSpace } from '../shaders/UniformsUtils.js';

const _rgb = { r: 0, b: 0, g: 0 };
const _e1 = /*@__PURE__*/ new Euler();
const _m1 = /*@__PURE__*/ new Matrix4();

function WebGLBackground( renderer, cubemaps, cubeuvmaps, state, objects, alpha, premultipliedAlpha ) {

	const clearColor = new Color( 0x000000 );
	const viewport = new Vector4();
	const frameUvTransform = new Matrix3();
	let clearAlpha = alpha === true ? 0 : 1;

	let planeMesh;
	let boxMesh;
	let equirectMesh;

	let currentBackground = null;
	let currentBackgroundVersion = 0;
	let currentTonemapping = null;

	function isDirectEquirectangularVideo( background ) {

		return background && background.isVideoTexture === true && (
			background.mapping === EquirectangularReflectionMapping ||
			background.mapping === EquirectangularRefractionMapping
		);

	}

	function getBackground( scene ) {

		let background = scene.isScene === true ? scene.background : null;

		if ( background && background.isTexture && isDirectEquirectangularVideo( background ) === false ) {

			const usePMREM = scene.backgroundBlurriness > 0; // use PMREM if the user wants to blur the background
			background = ( usePMREM ? cubeuvmaps : cubemaps ).get( background );

		}

		return background;

	}

	function render( scene ) {

		let forceClear = false;
		const background = getBackground( scene );

		if ( background === null ) {

			setClear( clearColor, clearAlpha );

		} else if ( background && background.isColor ) {

			setClear( background, 1 );
			forceClear = true;

		}

		const environmentBlendMode = renderer.xr.getEnvironmentBlendMode();

		if ( environmentBlendMode === 'additive' ) {

			state.buffers.color.setClear( 0, 0, 0, 1, premultipliedAlpha );

		} else if ( environmentBlendMode === 'alpha-blend' ) {

			state.buffers.color.setClear( 0, 0, 0, 0, premultipliedAlpha );

		}

		if ( renderer.autoClear || forceClear ) {

			// buffers might not be writable which is required to ensure a correct clear

			state.buffers.depth.setTest( true );
			state.buffers.depth.setMask( true );
			state.buffers.color.setMask( true );

			renderer.clear( renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil );

		}

	}

	function addToRenderList( renderList, scene ) {

		const background = getBackground( scene );

		if ( isDirectEquirectangularVideo( background ) ) {

			if ( equirectMesh === undefined ) {

				equirectMesh = new Mesh(
					new BoxGeometry( 1, 1, 1 ),
					new ShaderMaterial( {
						name: 'BackgroundEquirectVideoMaterial',
						uniforms: cloneUniforms( ShaderLib.equirect.uniforms ),
						vertexShader: ShaderLib.equirect.vertexShader,
						fragmentShader: ShaderLib.equirect.fragmentShader,
						side: BackSide,
						depthTest: false,
						depthWrite: false,
						fog: false,
						allowOverride: false
					} )
				);

				equirectMesh.geometry.deleteAttribute( 'normal' );
				equirectMesh.geometry.deleteAttribute( 'uv' );

				equirectMesh.onBeforeRender = function ( renderer, scene, camera ) {

					this.matrixWorld.copyPosition( camera.matrixWorld );

				};

				// Expose the sampler as a map so the renderer enables its optimized
				// VideoTexture upload and sRGB decode path.
				Object.defineProperty( equirectMesh.material, 'map', {

					get: function () {

						return this.uniforms.tEquirect.value;

					}

				} );

				objects.update( equirectMesh );

			}

			_e1.copy( scene.backgroundRotation );

			// Match the orientation used by static panoramic backgrounds.
			_e1.x *= - 1; _e1.y *= - 1; _e1.z *= - 1;

			equirectMesh.material.uniforms.tEquirect.value = background;
			equirectMesh.material.uniforms.backgroundIntensity.value = scene.backgroundIntensity;
			equirectMesh.material.uniforms.backgroundRotation.value.setFromMatrix4( _m1.makeRotationFromEuler( _e1 ) );
			equirectMesh.material.toneMapped = ColorManagement.getTransfer( background.colorSpace ) !== SRGBTransfer;

			// VideoTexture.version changes for every decoded frame. The GPU upload
			// already follows that signal, so recompiling the material per frame would
			// only add CPU/GPU synchronization overhead.
			if ( currentBackground !== background || currentTonemapping !== renderer.toneMapping ) {

				equirectMesh.material.needsUpdate = true;

				currentBackground = background;
				currentBackgroundVersion = background.version;
				currentTonemapping = renderer.toneMapping;

			}

			equirectMesh.layers.enableAll();

			// Sample the equirectangular video directly in one draw call. Converting
			// every frame to six cubemap faces is both slower and prone to stale frames.
			renderList.unshift( equirectMesh, equirectMesh.geometry, equirectMesh.material, 0, 0, null );

		} else if ( background && ( background.isCubeTexture || background.mapping === CubeUVReflectionMapping ) ) {

			if ( boxMesh === undefined ) {

				boxMesh = new Mesh(
					new BoxGeometry( 1, 1, 1 ),
					new ShaderMaterial( {
						name: 'BackgroundCubeMaterial',
						uniforms: cloneUniforms( ShaderLib.backgroundCube.uniforms ),
						vertexShader: ShaderLib.backgroundCube.vertexShader,
						fragmentShader: ShaderLib.backgroundCube.fragmentShader,
						side: BackSide,
						depthTest: false,
						depthWrite: false,
						fog: false,
						allowOverride: false
					} )
				);

				boxMesh.geometry.deleteAttribute( 'normal' );
				boxMesh.geometry.deleteAttribute( 'uv' );

				boxMesh.onBeforeRender = function ( renderer, scene, camera ) {

					this.matrixWorld.copyPosition( camera.matrixWorld );

				};

				// add "envMap" material property so the renderer can evaluate it like for built-in materials
				Object.defineProperty( boxMesh.material, 'envMap', {

					get: function () {

						return this.uniforms.envMap.value;

					}

				} );

				objects.update( boxMesh );

			}

			_e1.copy( scene.backgroundRotation );

			// accommodate left-handed frame
			_e1.x *= - 1; _e1.y *= - 1; _e1.z *= - 1;

			if ( background.isCubeTexture && background.isRenderTargetTexture === false ) {

				// environment maps which are not cube render targets or PMREMs follow a different convention
				_e1.y *= - 1;
				_e1.z *= - 1;

			}

			boxMesh.material.uniforms.envMap.value = background;
			boxMesh.material.uniforms.flipEnvMap.value = ( background.isCubeTexture && background.isRenderTargetTexture === false ) ? - 1 : 1;
			boxMesh.material.uniforms.backgroundBlurriness.value = scene.backgroundBlurriness;
			boxMesh.material.uniforms.backgroundIntensity.value = scene.backgroundIntensity;
			boxMesh.material.uniforms.backgroundRotation.value.setFromMatrix4( _m1.makeRotationFromEuler( _e1 ) );
			boxMesh.material.toneMapped = ColorManagement.getTransfer( background.colorSpace ) !== SRGBTransfer;

			if ( currentBackground !== background ||
				currentBackgroundVersion !== background.version ||
				currentTonemapping !== renderer.toneMapping ) {

				boxMesh.material.needsUpdate = true;

				currentBackground = background;
				currentBackgroundVersion = background.version;
				currentTonemapping = renderer.toneMapping;

			}

			boxMesh.layers.enableAll();

			// push to the pre-sorted opaque render list
			renderList.unshift( boxMesh, boxMesh.geometry, boxMesh.material, 0, 0, null );

		} else if ( background && background.isTexture ) {

			if ( planeMesh === undefined ) {

				planeMesh = new Mesh(
					new PlaneGeometry( 2, 2 ),
					new ShaderMaterial( {
						name: 'BackgroundMaterial',
						uniforms: cloneUniforms( ShaderLib.background.uniforms ),
						vertexShader: ShaderLib.background.vertexShader,
						fragmentShader: ShaderLib.background.fragmentShader,
						side: FrontSide,
						depthTest: false,
						depthWrite: false,
						fog: false,
						allowOverride: false
					} )
				);

				planeMesh.geometry.deleteAttribute( 'normal' );

				// add "map" material property so the renderer can evaluate it like for built-in materials
				Object.defineProperty( planeMesh.material, 'map', {

					get: function () {

						return this.uniforms.t2D.value;

					}

				} );

				planeMesh.onBeforeRender = function ( _renderer, _scene, camera ) {

					const material = this.material;
					const uniforms = material.uniforms;
					const texture = uniforms.t2D.value;
					const layout = texture.userData?.sceneBackgroundTextureLayout;
					const frame = camera.userData?.gameplayCameraFrame ?? camera.userData?.editorCameraFrame;
					const transform = uniforms.uvTransform.value;
					const repeat = layout === 'repeat';
					const clippedFrame = layout && frame;
					uniforms.cameraFrame.value.set( clippedFrame?.scaleX ?? 1, clippedFrame?.scaleY ?? 1,
						clippedFrame?.panX ?? 0, clippedFrame?.panY ?? 0 );
					if ( clippedFrame ) uniforms.cameraFrameBackground.value.set( clippedFrame.backgroundColor ?? 0x363645 );
					if ( repeat ) {
						const image = texture.image;
						const width = image?.videoWidth || image?.naturalWidth || image?.width;
						const height = image?.videoHeight || image?.naturalHeight || image?.height;
						if ( width && height ) {
							renderer.getCurrentViewport( viewport );
							const pixelRatio = renderer.getPixelRatio();
							const reference = renderer.getRenderTarget() === null ? frame?.referenceViewport : null;
							const cameraWidth = reference ? reference.width * pixelRatio : frame ? Math.min( viewport.z, viewport.w * frame.aspect ) : viewport.z;
							const cameraHeight = reference ? reference.height * pixelRatio : frame ? Math.min( viewport.w, viewport.z / frame.aspect ) : viewport.w;
							const tilesX = cameraWidth / ( width * pixelRatio );
							const tilesY = cameraHeight / ( height * pixelRatio );
							// Anchor the pattern to the top left of the camera frame.
							transform.setUvTransform( 0, 1 - tilesY, tilesX, tilesY, 0, 0, 0 );
						}
					}
					if ( frame ) {
						frameUvTransform.setUvTransform(
							( frame.scaleX - 1 - frame.panX ) / ( 2 * frame.scaleX ),
							( frame.scaleY - 1 - frame.panY ) / ( 2 * frame.scaleY ),
							1 / frame.scaleX, 1 / frame.scaleY, 0, 0, 0
						);
						transform.multiply( frameUvTransform );
					}
					material.uniformsNeedUpdate = true;

				};

				objects.update( planeMesh );

			}

			planeMesh.material.uniforms.t2D.value = background;
			planeMesh.material.uniforms.backgroundIntensity.value = scene.backgroundIntensity;
			planeMesh.material.toneMapped = ColorManagement.getTransfer( background.colorSpace ) !== SRGBTransfer;

			if ( background.matrixAutoUpdate === true ) {

				background.updateMatrix();

			}

			planeMesh.material.uniforms.uvTransform.value.copy( background.matrix );

			if ( currentBackground !== background ||
				( background.isVideoTexture !== true && currentBackgroundVersion !== background.version ) ||
				currentTonemapping !== renderer.toneMapping ) {

				planeMesh.material.needsUpdate = true;

				currentBackground = background;
				currentBackgroundVersion = background.version;
				currentTonemapping = renderer.toneMapping;

			}

			planeMesh.layers.enableAll();

			// push to the pre-sorted opaque render list
			renderList.unshift( planeMesh, planeMesh.geometry, planeMesh.material, 0, 0, null );

		}

	}

	function setClear( color, alpha ) {

		color.getRGB( _rgb, getUnlitUniformColorSpace( renderer ) );

		state.buffers.color.setClear( _rgb.r, _rgb.g, _rgb.b, alpha, premultipliedAlpha );

	}

	function dispose() {

		if ( boxMesh !== undefined ) {

			boxMesh.geometry.dispose();
			boxMesh.material.dispose();

			boxMesh = undefined;

		}

		if ( planeMesh !== undefined ) {

			planeMesh.geometry.dispose();
			planeMesh.material.dispose();

			planeMesh = undefined;

		}

		if ( equirectMesh !== undefined ) {

			equirectMesh.geometry.dispose();
			equirectMesh.material.dispose();

			equirectMesh = undefined;

		}

	}

	return {

		getClearColor: function () {

			return clearColor;

		},
		setClearColor: function ( color, alpha = 1 ) {

			clearColor.set( color );
			clearAlpha = alpha;
			setClear( clearColor, clearAlpha );

		},
		getClearAlpha: function () {

			return clearAlpha;

		},
		setClearAlpha: function ( alpha ) {

			clearAlpha = alpha;
			setClear( clearColor, clearAlpha );

		},
		render: render,
		addToRenderList: addToRenderList,
		dispose: dispose

	};

}


export { WebGLBackground };
