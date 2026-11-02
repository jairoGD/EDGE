import * as THREE from 'three';

export function useInverseOverlayColor(material) {
    // White * (1 - destination RGB): adapt to the rendered surface without
    // sampling a texture, reading pixels, or adding another render pass.
    material.color.set(0xffffff);
    material.toneMapped = false;
    material.transparent = true;
    material.opacity = 1;
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.AddEquation;
    material.blendSrc = THREE.OneMinusDstColorFactor;
    material.blendDst = THREE.ZeroFactor;
    // Keep the render target's alpha intact for subsequent editor passes.
    material.blendEquationAlpha = THREE.AddEquation;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
    return material;
}

export function getOverlayMaterial(group, key, create) {
    const cache = group.userData.materialCache;
    if (!cache) return create();
    if (!cache.has(key)) cache.set(key, create());
    return cache.get(key);
}

// Expand line segments in screen space: WebGL's native line width is commonly
// fixed at one pixel, regardless of LineBasicMaterial.linewidth.
export function addSelectionLines(group, points, color, width = 3) {
    if (!points.length) return;
    const starts = new Float32Array(points.length / 2 * 3), ends = new Float32Array(starts.length);
    for (let i = 0; i + 1 < points.length; i += 2) {
        starts.set(points[i], i / 2 * 3); ends.set(points[i + 1], i / 2 * 3);
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0,-1,0, 0,1,0, 1,-1,0, 1,1,0], 3));
    geometry.setAttribute('segmentStart', new THREE.InstancedBufferAttribute(starts, 3));
    geometry.setAttribute('segmentEnd', new THREE.InstancedBufferAttribute(ends, 3));
    geometry.setIndex([0,2,1, 2,3,1]);
    geometry.instanceCount = points.length / 2;
    const showOccluded = group.userData.showOccluded === true;
    const material = getOverlayMaterial(group, `selected-lines:${color}:${width}:${showOccluded}`, () => new THREE.ShaderMaterial({
        uniforms: { tint: { value: new THREE.Color(color) }, resolution: { value: new THREE.Vector2(1, 1) },
            width: { value: width }, nearPlane: { value: 0.1 } },
        transparent: true, depthTest: !showOccluded, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `attribute vec3 segmentStart;
            attribute vec3 segmentEnd;
            uniform vec2 resolution;
            uniform float width;
            uniform float nearPlane;
            void main() {
                vec4 a = modelViewMatrix * vec4(segmentStart, 1.0);
                vec4 b = modelViewMatrix * vec4(segmentEnd, 1.0);
                float limit = -nearPlane;
                if (a.z > limit && b.z > limit) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
                if (a.z > limit) a = mix(a, b, (limit - a.z) / (b.z - a.z));
                if (b.z > limit) b = mix(b, a, (limit - b.z) / (a.z - b.z));
                a = projectionMatrix * a; b = projectionMatrix * b;
                vec2 direction = (b.xy / b.w - a.xy / a.w) * resolution;
                float magnitude = length(direction);
                vec2 perpendicular = magnitude > 0.0001 ? vec2(-direction.y, direction.x) / magnitude : vec2(0.0, 1.0);
                vec4 point = mix(a, b, position.x);
                point.xy += perpendicular * position.y * width / resolution * point.w;
                point.z -= 0.0000001 * point.w;
                gl_Position = point;
            }`,
        toneMapped: false,
        fragmentShader: `uniform vec3 tint;
            void main() {
                gl_FragColor = vec4(tint, 1.0);
                #include <colorspace_fragment>
            }`
    }));
    const line = new THREE.Mesh(geometry, material);
    line.name = '__editorMeshSelectedEdges';
    line.frustumCulled = false;
    line.renderOrder = 10003; line.userData.isHelper = true;
    line.onBeforeRender = (renderer, scene, camera) => {
        renderer.getSize(material.uniforms.resolution.value);
        material.uniforms.nearPlane.value = camera.near;
    };
    group.add(line);
}

export function addSelectionDepthSurface(group, geometry) {
    if (group.userData.showOccluded) return;
    const material = getOverlayMaterial(group, 'surface-depth', () => new THREE.MeshBasicMaterial({
        colorWrite: false, depthWrite: true, depthTest: true, side: THREE.DoubleSide
    }));
    const surface = new THREE.Mesh(geometry, material);
    surface.renderOrder = 9999;
    surface.userData.isHelper = true;
    surface.userData.sharedGeometry = true;
    group.add(surface);
}

export function biasOverlayMaterial(material) {
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\ngl_Position.z -= 0.0000001 * gl_Position.w;');
    };
    material.customProgramCacheKey = () => 'mesh-overlay-bias-1';
    return material;
}

export function addSelectionFaces(group, sourceGeometry, selected) {
    const source = sourceGeometry.getAttribute('position');
    const triangleFaces = sourceGeometry.userData.triangleFaceIndices || [];
    let count = 0;
    for (const face of triangleFaces) if (selected.has(face)) count++;
    if (!count) return;
    const positions = new Float32Array(count * 9);
    let cursor = 0;
    triangleFaces.forEach((face, index) => {
        if (!selected.has(face)) return;
        positions.set(source.array.subarray(index * 9, index * 9 + 9), cursor);
        cursor += 9;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = getOverlayMaterial(group, 'selected-faces', () => new THREE.MeshBasicMaterial({ color: 0xff9400, transparent: true, opacity: 0.46,
        depthTest: true, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    material.forceSinglePass = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 10000; mesh.userData.isHelper = true;
    group.add(mesh);
}
