const stateKeys = [
	'csmEnabled', 'csmBaseLightIndex', 'csmCascadeCount', 'csmShadowDistance',
	'csmCascadeBlend', 'csmFade', 'csmFilterSamples', 'csmShadowNormalBias',
	'csmCascadeRanges', 'csmMatrices', 'csmShadowIntensity', 'csmShadowBias',
	'csmShadowRadius', 'csmShadowMapSize'
];

// Scalar values and individual samplers are snapshots, unlike the shared light arrays.
// Refresh them before upload, including when maps change without a shader recompile.
export function refreshCSMUniforms( uniforms, state ) {
	let changed = false;
	for ( const key of stateKeys ) {
		const uniform = uniforms[ key ];
		if ( uniform && uniform.value !== state[ key ] ) {
			uniform.value = state[ key ];
			changed = true;
		}
	}
	for ( let i = 0; i < 4; i ++ ) {
		const uniform = uniforms[ `csmShadowMap${i}` ];
		const texture = state.csmShadowMap[ i ];
		if ( uniform && uniform.value !== texture ) {
			uniform.value = texture;
			changed = true;
		}
	}
	return changed;
}
