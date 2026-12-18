export function resolveShaderGraphHoldoutSurface(context, surfaceLink) {
    const visiting = new Set();
    const visit = (link) => {
        const visible = { link, coverage: 0 };
        const node = link && context.nodesById.get(link.from);
        if (link?.fromSocket !== 'Shader' || !node) return visible;
        if (node.type === 'holdout') return { link: null, coverage: 1 };
        if (node.type !== 'mixShader' || visiting.has(node.id)) return visible;

        visiting.add(node.id);
        const input = name => context.links.find(entry => entry?.to === node.id && entry.toSocket === name);
        const a = visit(input('Shader A'));
        const b = visit(input('Shader B'));
        visiting.delete(node.id);

        if (a.coverage === b.coverage && typeof a.coverage === 'number') {
            return a.coverage === 1 ? { link: null, coverage: 1 } : visible;
        }
        return {
            link: (a.coverage === 1 ? b.link : b.coverage === 1 ? a.link : link) || link,
            coverage: { nodeId: node.id, a: a.coverage, b: b.coverage }
        };
    };
    return visit(surfaceLink);
}

export const HOLDOUT_DEPTH_UNIFORM = 'edgeShaderGraphHoldoutDepth';

export function createHoldoutFragmentMask(code) {
    return `
        // Complementary coverage in the depth and surface passes, including soft mask edges.
        float edgeHoldoutThreshold = fract( dot( floor( gl_FragCoord.xy ), vec2( 0.754877666, 0.569840296 ) ) );
        bool edgeHoldoutPixel = clamp( ${code}, 0.0, 1.0 ) > edgeHoldoutThreshold;
        if ( edgeHoldoutPixel != ${HOLDOUT_DEPTH_UNIFORM} ) discard;
        if ( ${HOLDOUT_DEPTH_UNIFORM} ) {
            gl_FragColor = vec4( 0.0 );
            return;
        }
    `;
}
