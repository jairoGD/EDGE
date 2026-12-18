import * as THREE from 'three';
import { applyMaterialShaderGraphToMaterial, updateMaterialShaderGraphObjectTransformUniforms } from '../../shared/MaterialShaderGraph.js?v=82';
import { createShaderGraphOutlinePassGraph } from '../../shared/MaterialShaderOutlineGraph.js?v=8';
import { buildSmoothOutlineNormals } from './OutlineSmoothNormals.js?v=1';

const outlineMaterials = new WeakMap();
const outlineMaterialsWithoutVertexMask = new WeakMap();
const vertexMaskBindings = new WeakMap();
const smoothGeometries = new WeakMap();
const outlineShells = new WeakMap();
const invisibleMaterial = new THREE.MeshBasicMaterial({ visible: false });

function getSmoothOutlineGeometry(geometry) {
    const positionVersion = geometry.getAttribute('position')?.version;
    const indexVersion = geometry.getIndex()?.version;
    const cached = smoothGeometries.get(geometry);
    if (cached && cached.positionVersion === positionVersion && cached.indexVersion === indexVersion) return cached.geometry;
    if (cached) cached.geometry.dispose();
    const normals = buildSmoothOutlineNormals(geometry);
    if (!normals) return geometry;
    const smooth = geometry.clone();
    smooth.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    smoothGeometries.set(geometry, { geometry: smooth, positionVersion, indexVersion });
    if (!cached) geometry.addEventListener('dispose', () => {
        smoothGeometries.get(geometry)?.geometry.dispose();
        smoothGeometries.delete(geometry);
    });
    return smooth;
}

function cacheOutlineMaterial(cache, sourceMaterial, sourceGraph, revision, material) {
    const previous = cache.get(sourceMaterial);
    if (previous?.material) previous.material.dispose();
    let onDispose = previous?.onDispose;
    if (!onDispose && material && typeof sourceMaterial.addEventListener === 'function') {
        onDispose = () => {
            const entry = cache.get(sourceMaterial);
            if (entry?.material) entry.material.dispose();
            cache.delete(sourceMaterial);
            sourceMaterial.removeEventListener('dispose', onDispose);
        };
        sourceMaterial.addEventListener('dispose', onDispose);
    }
    cache.set(sourceMaterial, { sourceGraph, revision, material, onDispose });
}

function getMissingVertexMaskNodeId(sourceGraph, geometry) {
    if (!sourceGraph || typeof sourceGraph !== 'object') return null;
    if (!vertexMaskBindings.has(sourceGraph)) {
        const nodes = Array.isArray(sourceGraph.nodes) ? sourceGraph.nodes : [];
        const links = Array.isArray(sourceGraph.links) ? sourceGraph.links : [];
        const outlineLink = links.find((link) => link?.to === 'material-output' && link.toSocket === 'Outline');
        const outlineNode = outlineLink && nodes.find((node) => node?.id === outlineLink.from && node.type === 'outline');
        const maskLink = outlineNode && links.find((link) => link?.to === outlineNode.id && link.toSocket === 'Mask');
        const maskNode = maskLink && nodes.find((node) => node?.id === maskLink.from && node.type === 'vertexColor');
        vertexMaskBindings.set(sourceGraph, maskNode ? {
            outlineNodeId: outlineNode.id,
            attributeName: String(maskNode.attributeName || 'color').trim() || 'color'
        } : null);
    }
    const binding = vertexMaskBindings.get(sourceGraph);
    return binding && !geometry.getAttribute(binding.attributeName) ? binding.outlineNodeId : null;
}

function getOutlineMaterial(sourceMaterial, engine, geometry) {
    const userData = sourceMaterial?.userData;
    const sourceGraph = userData?.shaderGraph;
    if (!sourceGraph || userData.shaderGraphHoldout) return null;
    const missingMaskNodeId = getMissingVertexMaskNodeId(sourceGraph, geometry);
    const cache = missingMaskNodeId ? outlineMaterialsWithoutVertexMask : outlineMaterials;
    const revision = userData._shaderGraphApplyRevision;
    const cached = cache.get(sourceMaterial);
    if (cached && cached.sourceGraph === sourceGraph && cached.revision === revision) return cached.material;
    const passGraph = createShaderGraphOutlinePassGraph(sourceGraph, { missingVertexMaskNodeId: missingMaskNodeId });
    if (!passGraph) {
        cacheOutlineMaterial(cache, sourceMaterial, sourceGraph, revision, null);
        return null;
    }
    const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthTest: true, depthWrite: false, toneMapped: false });
    material.userData.shaderGraph = passGraph;
    material.userData.textureFlipY = !!userData.textureFlipY;
    applyMaterialShaderGraphToMaterial(material, {
        THREE,
        loadTexture: engine && typeof engine._createMaterialShaderGraphTextureLoader === 'function'
            ? engine._createMaterialShaderGraphTextureLoader(sourceMaterial)
            : null,
        disposeTextures: false,
        skipVertexShadowMaterials: true
    });
    material.side = THREE.BackSide;
    material.depthTest = true;
    material.depthWrite = false;
    material.toneMapped = false;
    material.transparent = false;
    cacheOutlineMaterial(cache, sourceMaterial, sourceGraph, revision, material);
    return material;
}

export function prepareShaderGraphOutline(mesh, engine = null) {
    if (!mesh?.isMesh || !mesh.geometry?.getAttribute?.('normal')) return;
    const sources = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materials = sources.map((source) => getOutlineMaterial(source, engine, mesh.geometry));
    let entry = outlineShells.get(mesh);
    if (!materials.some(Boolean)) {
        if (entry) mesh.remove(entry.shell);
        outlineShells.delete(mesh);
        return;
    }
    const geometry = getSmoothOutlineGeometry(mesh.geometry);
    if (!entry || entry.geometry !== geometry || entry.shell.isSkinnedMesh !== mesh.isSkinnedMesh) {
        if (entry) mesh.remove(entry.shell);
        const shell = mesh.isSkinnedMesh
            ? new THREE.SkinnedMesh(geometry, invisibleMaterial)
            : new THREE.Mesh(geometry, invisibleMaterial);
        if (mesh.isSkinnedMesh) {
            shell.bind(mesh.skeleton, mesh.bindMatrix);
            shell.bindMode = mesh.bindMode;
            shell.bindMatrixInverse.copy(mesh.bindMatrixInverse);
        }
        shell.userData._shaderGraphOutlineOverlay = true;
        shell.raycast = () => {};
        shell.frustumCulled = false;
        shell.castShadow = false;
        shell.receiveShadow = false;
        shell.onBeforeMaterialDraw = (renderer, scene, camera, geometry, material, group, program) => {
            updateMaterialShaderGraphObjectTransformUniforms(material, engine, renderer, program, THREE);
        };
        mesh.add(shell);
        entry = { shell, geometry };
        outlineShells.set(mesh, entry);
    }
    entry.shell.material = Array.isArray(mesh.material)
        ? materials.map((material) => material || invisibleMaterial)
        : materials[0];
    entry.shell.renderOrder = mesh.renderOrder + 1;
    entry.shell.layers.mask = mesh.layers.mask;
    if (mesh.morphTargetInfluences) entry.shell.morphTargetInfluences = mesh.morphTargetInfluences;
}
