export default /* glsl */`

#ifdef USE_GRADIENTMAP

	uniform sampler2D gradientMap;

#endif

uniform float toonLightThreshold;

float remapToonGradientCoord( const in float value, const in float threshold ) {

	if ( value < threshold ) {

		return 0.5 * ( value / threshold );

	}

	return 0.5 + 0.5 * ( ( value - threshold ) / ( 1.0 - threshold ) );

}

vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {

	// dotNL will be from -1.0 to 1.0
	float dotNL = dot( normal, lightDirection );
	float coordX = dotNL * 0.5 + 0.5;
	float lightThreshold = clamp( toonLightThreshold, 0.001, 0.999 );

	#ifdef USE_GRADIENTMAP

		vec2 coord = vec2( remapToonGradientCoord( coordX, lightThreshold ), 0.0 );
		return vec3( texture2D( gradientMap, coord ).r );

	#else

		float fw = fwidth( coordX ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( lightThreshold - fw, lightThreshold + fw, coordX ) );

	#endif

}
`;