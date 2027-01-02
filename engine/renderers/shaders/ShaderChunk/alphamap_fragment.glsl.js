export default /* glsl */`
#ifdef USE_ALPHAMAP

	vec4 alphaMapSample = texture2D( alphaMap, vAlphaMapUv );
	diffuseColor.a *= edgeAlphaMapUsesAlpha ? alphaMapSample.a : alphaMapSample.g;

#endif
`;
