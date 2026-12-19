import * as THREE from 'three';

// Use geometric, double-sided surfaces for occlusion, independent of a user's
// transparent material, depthWrite setting or backface-culling convention.
export function createMeshSurfaceQuery(geometry, matrixWorld, camera, { data = null } = {}) {
    let queryGeometry = geometry;
    const triangleFaces = geometry.userData.triangleFaceIndices;
    const trianglesByFace = new Map();
    triangleFaces?.forEach((face,triangle) => {
        if (!trianglesByFace.has(face)) trianglesByFace.set(face,[]);
        trianglesByFace.get(face).push(triangle);
    });
    if (data && triangleFaces) {
        // Raycasts must use the same coordinates as editable topology. GPU
        // Float32 positions can otherwise place hits outside the face plane.
        const rendered = geometry.getAttribute('position'), positions = new Float64Array(rendered.count * 3);
        const triangleCorners = geometry.userData.triangleCornerIndices;
        for (let triangle = 0; triangle < triangleFaces.length; triangle++) {
            const face = data.faces[triangleFaces[triangle]];
            for (let corner = 0; corner < 3; corner++) {
                const index = triangle * 3 + corner;
                if (triangleCorners) {
                    positions.set(data.vertices[face.vertices[triangleCorners[index]]], index * 3);
                    continue;
                }
                const point = new THREE.Vector3().fromBufferAttribute(rendered,index);
                let closest = face.vertices[0], distance = Infinity;
                for (const id of face.vertices) {
                    const d = point.distanceToSquared(new THREE.Vector3(...data.vertices[id]));
                    if (d < distance) { distance = d; closest = id; }
                }
                positions.set(data.vertices[closest],index*3);
            }
        }
        queryGeometry = new THREE.BufferGeometry();
        // This geometry is CPU-only and is never uploaded to WebGL.
        queryGeometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    }
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const surface = new THREE.Mesh(queryGeometry, material), raycaster = new THREE.Raycaster();
    surface.matrixAutoUpdate = false;
    surface.matrixWorld = matrixWorld;
    if (!queryGeometry.boundingBox) queryGeometry.computeBoundingBox();
    const size = queryGeometry.boundingBox.getSize(new THREE.Vector3());
    const localEpsilon = Math.max(1e-9,size.length()*1e-8);
    const scale = new THREE.Vector3().setFromMatrixScale(matrixWorld).length();
    const epsilon = Math.max(1e-8, size.length() * scale * 1e-7);
    function hitAt(ndc) {
        raycaster.setFromCamera(ndc, camera);
        return raycaster.intersectObject(surface, false)[0] || null;
    }
    function visibleLocal(local, { faceIndex = null, boundaryTolerance = true } = {}) {
        const world = local.clone().applyMatrix4(matrixWorld), ndc = world.clone().project(camera);
        if (ndc.z < -1 || ndc.z > 1) return false;
        const hit = hitAt(new THREE.Vector2(ndc.x, ndc.y));
        const matches = hit => hit && (faceIndex === null || triangleFaces?.[hit.faceIndex] === faceIndex);
        if (matches(hit) && hit.point.distanceTo(world) <= epsilon) return true;
        if (!boundaryTolerance) return false;
        // A ray exactly on a silhouette can numerically fall outside both
        // triangles. Test tiny adjacent rays, bounded in world-space so this
        // tolerance never grows with camera distance or reveals a rear layer.
        const view = world.clone().applyMatrix4(camera.matrixWorldInverse);
        const w = camera.isPerspectiveCamera ? Math.max(camera.near,-view.z) : 1;
        const dx = Math.abs(camera.projectionMatrix.elements[0])*epsilon/w;
        const dy = Math.abs(camera.projectionMatrix.elements[5])*epsilon/w;
        return [0.01,0.1,1].some(scale => [[dx*scale,0],[-dx*scale,0],[0,dy*scale],[0,-dy*scale]].some(([x,y]) => {
            const nearby = hitAt(new THREE.Vector2(ndc.x+x,ndc.y+y));
            return matches(nearby) && nearby.point.distanceTo(world) <= epsilon*3;
        }));
    }
    return { hitAt, visibleLocal, epsilon,
        faceAt: hit => hit ? triangleFaces?.[hit.faceIndex] : undefined,
        sameFaceLocal(local, index) {
            if (!triangleFaces) return false;
            const position = queryGeometry.getAttribute('position');
            for (const triangle of trianglesByFace.get(index) || []) {
                const points = [0,1,2].map(corner => new THREE.Vector3().fromBufferAttribute(position,triangle*3+corner));
                if (new THREE.Triangle(...points).closestPointToPoint(local,new THREE.Vector3()).distanceTo(local) <= localEpsilon) return true;
            }
            return false;
        },
        dispose() { material.dispose(); if(queryGeometry !== geometry) queryGeometry.dispose(); } };
}
