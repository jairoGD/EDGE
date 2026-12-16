import { GLSL3 } from '../../Constants.js';

const uniformName = 'edgeSelectionTint';
const toneMapping = '#include <tonemapping_fragment>';
const selectionTintHook = '// EDGE_SELECTION_TINT';
const outputTintHook = '// EDGE_SELECTION_TINT_OUTPUT';
const disabledTint = [ 0, 0, 0, 0 ];

function createWebGLSelectionTint() {

	let scene = null;
	let targets = null;
	let color = null;
	const selectedByNode = new Map();

	function setSelection( selectionScene, selectionTargets, selectionColor ) {

		scene = selectionScene;
		targets = selectionTargets;
		color = selectionColor;
		selectedByNode.clear();

	}

	function isSelected( object ) {

		if ( ! object ) return false;
		const cached = selectedByNode.get( object );
		if ( cached !== undefined ) return cached;

		const owner = object.userData.gameObject;
		const selected = ! object.userData.isHelper && ! object.userData.editorHelper
			&& ( targets.has( object ) || ( owner?.mesh === object && targets.has( owner ) ) || isSelected( object.parent ) );
		selectedByNode.set( object, selected );
		return selected;

	}

	function contains( renderScene, object ) {

		return targets && scene === renderScene && ! renderScene.overrideMaterial
			&& object.layers.isEnabled( 0 ) && isSelected( object );

	}

	function upload( gl, uniforms, renderScene, object ) {

		const uniform = uniforms.map[ uniformName ];
		if ( uniform === undefined ) return;
		const tint = contains( renderScene, object ) ? color : disabledTint;
		uniform.setValue( gl, tint );

	}

	return { setSelection, contains, upload };

}

function addSelectionTintToShader( parameters ) {

	if ( parameters.isRawShaderMaterial || parameters.glslVersion === GLSL3 ) return;

	const fragmentShader = parameters.fragmentShader;
	const tintInOutputSpace = fragmentShader.includes( outputTintHook );
	const hook = tintInOutputSpace ? outputTintHook
		: fragmentShader.includes( selectionTintHook ) ? selectionTintHook : toneMapping;
	if ( ! fragmentShader.includes( hook ) ) return;
	const tintColor = tintInOutputSpace
		? `linearToOutputTexel( vec4( ${uniformName}.rgb, 1.0 ) ).rgb`
		: `${uniformName}.rgb`;
	const luminanceRange = tintInOutputSpace ? '0.48, 0.69' : '0.20, 0.44';
	const tint = `
		if ( ${uniformName}.a > 0.0 ) {
			vec3 surface = gl_FragColor.rgb;
			float luminance = dot( clamp( surface, 0.0, 1.0 ), vec3( 0.2126, 0.7152, 0.0722 ) );
			float brightness = smoothstep( ${luminanceRange}, luminance );
			vec3 selectionColor = ${tintColor};
			vec3 lightTint = mix( selectionColor, vec3( 1.0 ), 0.55 );
			vec3 darkTint = selectionColor * 0.40;
			float strength = ${uniformName}.a * mix( 0.72, 1.0, brightness );
			gl_FragColor.rgb = mix( surface, mix( lightTint, darkTint, brightness ), strength );
		}
	`;

	parameters.fragmentShader = fragmentShader.replace( /void\s+main\s*\(/,
		`uniform vec4 ${uniformName};\nvoid main(` ).replace( hook, `${hook}\n${tint}` );

}

export { createWebGLSelectionTint, addSelectionTintToShader };
