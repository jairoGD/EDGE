export default /* glsl */`
#ifdef USE_FOG

	float fogFactor = 0.0;

	#ifdef FOG_EXP2

		fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );

	#else

		float fogRange = max( fogFar - fogNear, 0.0001 );
		float fogCoord = clamp( ( vFogDepth - fogNear ) / fogRange, 0.0, 1.0 );
		fogFactor = fogFalloff > 0.5 ? ( fogCoord * fogCoord ) : smoothstep( 0.0, 1.0, fogCoord );

	#endif

	fogFactor = clamp( max( fogFactor, fogMinIntensity ), 0.0, 1.0 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );

#endif
`;
