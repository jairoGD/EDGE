export const TRIPLANAR_MASK_OUTPUTS = Object.freeze(['Top + Sides', 'Down']);

export function isTriplanarMapping(value) {
    return String(value || '').trim().toLowerCase() === 'triplanar';
}

export const TRIPLANAR_MASK_DECLARATION = `
vec2 shaderGraphTriplanarRegionMasks( vec3 worldNormal, float sharpness ) {
    float normalLength = length( worldNormal );
    vec3 normal = normalLength > 0.0 ? worldNormal / normalLength : vec3( 0.0 );
    // Match Terrain's signed Y weights and strongest horizontal direction.
    vec3 regions = vec3( max( normal.y, 0.0 ), max( abs( normal.x ), abs( normal.z ) ), max( -normal.y, 0.0 ) );
    vec3 weights = pow( regions, vec3( clamp( sharpness, 0.25, 16.0 ) ) );
    float total = weights.x + weights.y + weights.z;
    return vec2( weights.x, weights.z ) / max( total, 0.00000001 );
}`.trim();
