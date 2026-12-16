import * as THREE from 'three';
import { Empty } from './Empty.js?v=118';

const VERTEX = `
attribute vec4 trailColor;
varying vec4 vColor;
varying vec2 vUv;
void main() {
    vColor = trailColor;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAGMENT = `
uniform sampler2D trailMap;
uniform bool useTrailMap;
varying vec4 vColor;
varying vec2 vUv;
void main() {
    vec4 color = vColor * (useTrailMap ? texture2D(trailMap, vUv) : vec4(1.0));
    if (color.a <= 0.001) discard;
    gl_FragColor = color;
    // EDGE_SELECTION_TINT
}`;

const clamp = (value, fallback, min, max) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

export class TrailRenderer extends Empty {
    constructor(name = 'Trail Renderer', uuid = null) {
        super(name, uuid);
        this.type = 'TrailRenderer';
        this.trailEnabled = true;
        this.lifetime = 1.5;
        this.minDistance = 0.08;
        this.maxPoints = 128;
        this.subdivisions = 1;
        this.shape = 'ribbon';
        this.radialSegments = 6;
        this.alignment = 'view';
        this.space = 'world';
        this.startWidth = 0.35;
        this.endWidth = 0;
        this.startColor = 0xffffff;
        this.endColor = 0xffffff;
        this.startOpacity = 1;
        this.endOpacity = 0;
        this.texturePath = '';
        this.textureMode = 'stretch';
        this.tileLength = 1;
        this.blendMode = 'normal';

        this._points = [];
        this._elapsed = 0;
        this._simulationSpace = this.space;
        this._texture = null;
        this._textureRequest = 0;
        this._geometry = new THREE.BufferGeometry();
        this._geometry.setDrawRange(0, 0);
        this._vertexCapacity = 0;
        this._indexCapacity = 0;
        this._material = new THREE.ShaderMaterial({
            uniforms: { trailMap: { value: null }, useTrailMap: { value: false } },
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false
        });
        this._trailMesh = new THREE.Mesh(this._geometry, this._material);
        this._trailMesh.name = 'TrailRendererMesh';
        this._trailMesh.frustumCulled = false;
        this._trailMesh.userData.gameObject = this;
        this.mesh.add(this._trailMesh);
    }

    _parentMatrix() {
        this.mesh.parent?.updateWorldMatrix?.(true, false);
        return this.mesh.parent?.matrixWorld || new THREE.Matrix4();
    }

    _samplePosition() {
        this.mesh.updateWorldMatrix(true, false);
        const position = this.mesh.getWorldPosition(new THREE.Vector3());
        if (this._simulationSpace === 'local') position.applyMatrix4(this._parentMatrix().clone().invert());
        return position;
    }

    _syncSpace() {
        const next = this.space === 'local' ? 'local' : 'world';
        if (next === this._simulationSpace) return;
        const parentMatrix = this._parentMatrix();
        const transform = next === 'world' ? parentMatrix : parentMatrix.clone().invert();
        for (const point of this._points) point.position.applyMatrix4(transform);
        this._simulationSpace = next;
    }

    setBlendMode(mode) {
        this.blendMode = ['normal', 'add', 'multiply'].includes(mode) ? mode : 'normal';
        this._material.blending = this.blendMode === 'add' ? THREE.AdditiveBlending
            : this.blendMode === 'multiply' ? THREE.MultiplyBlending : THREE.NormalBlending;
        this._material.needsUpdate = true;
    }

    setTexturePath(path, engine = null) {
        const normalized = String(path || '').replace(/\\/g, '/').trim();
        if (normalized === this.texturePath && this._material.uniforms.trailMap.value) return;
        this.texturePath = normalized;
        const request = ++this._textureRequest;
        this._texture?.dispose?.();
        this._texture = null;
        this._material.uniforms.trailMap.value = null;
        this._material.uniforms.useTrailMap.value = false;
        if (!normalized) return;
        const assetEngine = engine || globalThis.window?.engineRef;
        const texture = assetEngine?.loadManagedTextureAsset
            ? assetEngine.loadManagedTextureAsset(normalized, { flipY: false })
            : new THREE.TextureLoader().load(normalized);
        if (request !== this._textureRequest) { texture?.dispose?.(); return; }
        this._texture = texture;
        if (texture) {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            this._material.uniforms.trailMap.value = texture;
            this._material.uniforms.useTrailMap.value = true;
        }
    }

    clearTrail() {
        this._points.length = 0;
        this._elapsed = 0;
        this._geometry.setDrawRange(0, 0);
    }

    _worldPoint(position, parentMatrix) {
        return this._simulationSpace === 'local' ? position.clone().applyMatrix4(parentMatrix) : position.clone();
    }

    _writeGeometry(positions, uvs, colors, indices) {
        const vertexCount = positions.length / 3;
        if (vertexCount > this._vertexCapacity) {
            this._vertexCapacity = Math.max(vertexCount, this._vertexCapacity * 2, 16);
            this._geometry.setAttribute('position', new THREE.BufferAttribute(
                new Float32Array(this._vertexCapacity * 3), 3
            ).setUsage(THREE.DynamicDrawUsage));
            this._geometry.setAttribute('uv', new THREE.BufferAttribute(
                new Float32Array(this._vertexCapacity * 2), 2
            ).setUsage(THREE.DynamicDrawUsage));
            this._geometry.setAttribute('trailColor', new THREE.BufferAttribute(
                new Float32Array(this._vertexCapacity * 4), 4
            ).setUsage(THREE.DynamicDrawUsage));
        }
        if (indices.length > this._indexCapacity) {
            this._indexCapacity = Math.max(indices.length, this._indexCapacity * 2, 48);
            this._geometry.setIndex(new THREE.BufferAttribute(
                new Uint32Array(this._indexCapacity), 1
            ).setUsage(THREE.DynamicDrawUsage));
        }
        for (const [key, values] of [
            ['position', positions], ['uv', uvs], ['trailColor', colors]
        ]) {
            const attribute = this._geometry.getAttribute(key);
            attribute.array.set(values);
            attribute.needsUpdate = true;
        }
        const index = this._geometry.getIndex();
        index.array.set(indices);
        index.needsUpdate = true;
        this._geometry.setDrawRange(0, indices.length);
    }

    _buildTrail(camera, current) {
        const samples = this._points.slice();
        if (current && samples.length && current.distanceToSquared(samples[samples.length - 1].position) > 1e-10) {
            samples.push({ position: current, time: this._elapsed });
        }
        if (samples.length < 2) { this._geometry.setDrawRange(0, 0); return; }

        const divisions = Math.floor(clamp(this.subdivisions, 1, 1, 12));
        const parentMatrix = this._parentMatrix();
        const centers = [];
        const times = [];
        for (let i = 0; i < samples.length - 1; i++) {
            for (let step = 0; step < divisions; step++) {
                const t = step / divisions;
                centers.push(this._worldPoint(samples[i].position.clone().lerp(samples[i + 1].position, t), parentMatrix));
                times.push(THREE.MathUtils.lerp(samples[i].time, samples[i + 1].time, t));
            }
        }
        centers.push(this._worldPoint(samples[samples.length - 1].position, parentMatrix));
        times.push(samples[samples.length - 1].time);

        const distances = [0];
        for (let i = 1; i < centers.length; i++) {
            distances.push(distances[i - 1] + centers[i].distanceTo(centers[i - 1]));
        }
        const length = Math.max(1e-6, distances[distances.length - 1]);
        const invMesh = this.mesh.matrixWorld.clone().invert();
        const isTube = this.shape === 'tube';
        const radialSegments = Math.floor(clamp(this.radialSegments, 6, 3, 16));
        const sides = isTube ? radialSegments + 1 : 2;
        const positions = [];
        const uvs = [];
        const colors = [];
        const indices = [];
        const startColor = new THREE.Color(this.startColor);
        const endColor = new THREE.Color(this.endColor);
        const color = new THREE.Color();
        const widthStart = clamp(this.startWidth, 0.35, 0, 100);
        const widthEnd = clamp(this.endWidth, 0, 0, 100);
        const life = clamp(this.lifetime, 1.5, 0.016, 3600);
        const transformSide = new THREE.Vector3(1, 0, 0).transformDirection(this.mesh.matrixWorld);
        const cameraPosition = camera?.getWorldPosition?.(new THREE.Vector3()) || new THREE.Vector3(0, 0, 10);
        for (let i = 0; i < centers.length; i++) {
            const tangent = centers[Math.min(i + 1, centers.length - 1)].clone()
                .sub(centers[Math.max(0, i - 1)]);
            if (tangent.lengthSq() < 1e-10) tangent.set(0, 1, 0);
            tangent.normalize();
            const side = this.alignment === 'transform'
                ? transformSide.clone()
                : cameraPosition.clone().sub(centers[i]).cross(tangent);
            side.addScaledVector(tangent, -side.dot(tangent));
            if (side.lengthSq() < 1e-10) side.set(0, 1, 0).cross(tangent);
            if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
            side.normalize();
            const normal = new THREE.Vector3().crossVectors(tangent, side).normalize();
            const age = Math.min(1, Math.max(0, (this._elapsed - times[i]) / life));
            const width = THREE.MathUtils.lerp(widthStart, widthEnd, age);
            color.copy(startColor).lerp(endColor, age);
            const alpha = THREE.MathUtils.lerp(
                clamp(this.startOpacity, 1, 0, 1), clamp(this.endOpacity, 0, 0, 1), age
            );
            const u = this.textureMode === 'tile'
                ? distances[i] / clamp(this.tileLength, 1, 0.01, 10000)
                : distances[i] / length;
            for (let j = 0; j < sides; j++) {
                const angle = (j / radialSegments) * Math.PI * 2;
                const offset = isTube
                    ? side.clone().multiplyScalar(Math.cos(angle) * width * 0.5)
                        .addScaledVector(normal, Math.sin(angle) * width * 0.5)
                    : side.clone().multiplyScalar((j === 0 ? -1 : 1) * width * 0.5);
                const local = centers[i].clone().add(offset).applyMatrix4(invMesh);
                positions.push(local.x, local.y, local.z);
                uvs.push(u, isTube ? j / radialSegments : j);
                colors.push(color.r, color.g, color.b, alpha);
            }
            if (i === 0) continue;
            const previous = (i - 1) * sides;
            const next = i * sides;
            const edgeCount = isTube ? radialSegments : 1;
            for (let j = 0; j < edgeCount; j++) {
                const a = previous + j;
                const b = previous + j + 1;
                const c = next + j;
                const d = next + j + 1;
                indices.push(a, b, c, b, d, c);
            }
        }
        this._writeGeometry(positions, uvs, colors, indices);
    }

    updateTrailRenderer(deltaTime, engine = null) {
        if (this.enabled === false) return;
        const dt = clamp(deltaTime, 0, 0, 0.1);
        this._elapsed += dt;
        this._syncSpace();
        const life = clamp(this.lifetime, 1.5, 0.016, 3600);
        while (this._points.length && this._elapsed - this._points[0].time > life) this._points.shift();
        const current = this._samplePosition();
        const maxPoints = Math.floor(clamp(this.maxPoints, 128, 2, 2048));
        if (this.trailEnabled) {
            const last = this._points[this._points.length - 1];
            const distance = clamp(this.minDistance, 0.08, 0.001, 100);
            if (!last) this._points.push({ position: current.clone(), time: this._elapsed });
            else {
                const traveled = last.position.distanceTo(current);
                const additions = Math.min(maxPoints, Math.floor(traveled / distance));
                for (let i = 1; i <= additions; i++) {
                    const t = additions > 1 ? i / additions : 1;
                    this._points.push({
                        position: last.position.clone().lerp(current, t),
                        time: this._elapsed
                    });
                }
            }
        }
        if (this._points.length > maxPoints) this._points.splice(0, this._points.length - maxPoints);
        this._buildTrail(engine?.camera || engine?.editorCamera, this.trailEnabled ? current : null);
    }

    toJSON() {
        const data = super.toJSON();
        data.type = 'TrailRenderer';
        data.trail = Object.fromEntries([
            'trailEnabled', 'lifetime', 'minDistance', 'maxPoints', 'subdivisions', 'shape',
            'radialSegments', 'alignment', 'space', 'startWidth', 'endWidth', 'startColor',
            'endColor', 'startOpacity', 'endOpacity', 'texturePath', 'textureMode',
            'tileLength', 'blendMode'
        ].map((key) => [key, this[key]]));
        return data;
    }

    fromJSON(data) {
        super.fromJSON(data);
        const trail = data?.trail || {};
        this.trailEnabled = trail.trailEnabled !== false;
        for (const [key, min, max] of [
            ['lifetime', 0.016, 3600], ['minDistance', 0.001, 100], ['maxPoints', 2, 2048],
            ['subdivisions', 1, 12], ['radialSegments', 3, 16], ['startWidth', 0, 100],
            ['endWidth', 0, 100], ['startOpacity', 0, 1], ['endOpacity', 0, 1],
            ['tileLength', 0.01, 10000], ['startColor', 0, 0xffffff], ['endColor', 0, 0xffffff]
        ]) this[key] = clamp(trail[key], this[key], min, max);
        this.shape = trail.shape === 'tube' ? 'tube' : 'ribbon';
        this.alignment = trail.alignment === 'transform' ? 'transform' : 'view';
        this.space = trail.space === 'local' ? 'local' : 'world';
        this.textureMode = trail.textureMode === 'tile' ? 'tile' : 'stretch';
        this.setBlendMode(trail.blendMode);
        this.setTexturePath(trail.texturePath || '');
        this.clearTrail();
        this._simulationSpace = this.space;
    }

    onRemove() {
        super.onRemove();
        this._textureRequest++;
        this._texture?.dispose?.();
        this._geometry.dispose();
        this._material.dispose();
    }
}
