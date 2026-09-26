import { MATERIAL_OUTPUT_NODE_ID, cloneMaterialShaderGraph } from './MaterialShaderGraph.js?v=71';

const OUTLINE_SURFACE_NODE_ID = '__edge_outline_surface';

export function createShaderGraphOutlinePassGraph(sourceGraph, options = {}) {
    const graph = cloneMaterialShaderGraph(sourceGraph);
    const outlineLink = graph.links.find((link) => link && link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Outline');
    if (!outlineLink) return null;
    const outlineNode = graph.nodes.find((node) => node && node.id === outlineLink.from && node.type === 'outline' && outlineLink.fromSocket === 'Outline');
    if (!outlineNode) return null;
    const originalOffsetLink = graph.links.find((link) => link && link.to === MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Vertex Offset');

    const surfaceId = graph.nodes.some((node) => node && node.id === OUTLINE_SURFACE_NODE_ID)
        ? `${OUTLINE_SURFACE_NODE_ID}_${outlineNode.id}`
        : OUTLINE_SURFACE_NODE_ID;
    outlineNode.outputs = ['Outline', 'Color', 'Offset'];
    if (originalOffsetLink) outlineNode.inputs = [...(outlineNode.inputs || []), 'Base Offset'];
    graph.nodes.push({
        id: surfaceId,
        type: 'unlit',
        color: '#ffffff',
        alpha: 1,
        inputs: ['Color', 'Alpha'],
        outputs: ['Shader']
    });
    graph.links = graph.links.filter((link) => link && link.to !== MATERIAL_OUTPUT_NODE_ID);
    graph.links.push(
        { from: outlineNode.id, fromSocket: 'Color', to: surfaceId, toSocket: 'Color' },
        { from: surfaceId, fromSocket: 'Shader', to: MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' },
        { from: outlineNode.id, fromSocket: 'Offset', to: MATERIAL_OUTPUT_NODE_ID, toSocket: 'Vertex Offset' }
    );
    if (originalOffsetLink) {
        graph.links.push({ ...originalOffsetLink, to: outlineNode.id, toSocket: 'Base Offset' });
    }
    if (options.missingVertexMaskNodeId === outlineNode.id) {
        graph.links = graph.links.filter((link) => !(link.to === outlineNode.id && link.toSocket === 'Mask'));
        outlineNode.mask = 1;
    }
    return graph;
}
