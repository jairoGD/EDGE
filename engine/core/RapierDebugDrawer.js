import * as THREE from 'three';
import { removeDuplicateDebugEdges } from './physics/DebugLineEdges.js?v=1';

function sameFloatArrays(current, previous) {
    if (!current || !previous || current.length !== previous.length) return false;
    for (let index = 0; index < current.length; index++) {
        if (current[index] !== previous[index]) return false;
    }
    return true;
}

/**
 * RapierDebugDrawer - Visualizes Rapier.js physics shapes using Three.js wireframes
 */
export class RapierDebugDrawer {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.enabled = false;
        this._lineGeometry = new THREE.BufferGeometry();
        this._lineMaterial = new THREE.LineBasicMaterial({
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
            toneMapped: false
        });
        this._lineSegments = new THREE.LineSegments(this._lineGeometry, this._lineMaterial);
        this._lineSegments.name = 'RapierDebugColliders';
        this._lineSegments.frustumCulled = false;
        this._lineSegments.visible = false;
        this._lineSegments.renderOrder = 999999;
        this._lastDebugVertices = null;
        this._lastDebugColors = null;
        if (this.scene) this.scene.add(this._lineSegments);
    }

    enable() {
        this.enabled = true;
        if (this._lineSegments) this._lineSegments.visible = true;
    }

    disable() {
        this.enabled = false;
        this.clearDebugMeshes();
        if (this._lineSegments) this._lineSegments.visible = false;
    }

    toggle() {
        if (this.enabled) {
            this.disable();
        } else {
            this.enable();
        }
    }

    clearDebugMeshes() {
        if (!this._lineGeometry) return;
        this._lineGeometry.setDrawRange(0, 0);
        this._lastDebugVertices = null;
        this._lastDebugColors = null;
    }

    update() {
        if (!this.enabled || !this.world) return;
        if (!this._lineSegments) return;
        if (!this._lineSegments.parent && this.scene) {
            this.scene.add(this._lineSegments);
        }

        if (typeof this.world.debugRender !== 'function') {
            this.clearDebugMeshes();
            return;
        }

        let debugBuffers = null;
        try {
            debugBuffers = this.world.debugRender();
        } catch (_error) {
            debugBuffers = null;
        }

        const vertices = debugBuffers && debugBuffers.vertices ? debugBuffers.vertices : null;
        const colors = debugBuffers && debugBuffers.colors ? debugBuffers.colors : null;
        if (!vertices || vertices.length === 0) {
            this.clearDebugMeshes();
            return;
        }

        const vertexCount = Math.floor(vertices.length / 3);
        if (vertexCount <= 0) {
            this.clearDebugMeshes();
            return;
        }

        // Static terrain produces the same large wireframe every frame. Compare
        // the source buffers before doing edge work or uploading geometry again.
        const largeBuffer = vertexCount >= 4096 && vertices instanceof Float32Array;
        if (largeBuffer) {
            const previousVertices = this._lastDebugVertices;
            const previousColors = this._lastDebugColors;
            const sameVertices = sameFloatArrays(vertices, previousVertices);
            const sameColors = colors
                ? sameFloatArrays(colors, previousColors)
                : !previousColors;
            if (sameVertices && sameColors) return;
            this._lastDebugVertices = new Float32Array(vertices);
            this._lastDebugColors = colors ? new Float32Array(colors) : null;
        } else {
            this._lastDebugVertices = null;
            this._lastDebugColors = null;
        }

        // Small collider sets are cheaper to copy directly. Terrain-sized
        // buffers benefit from discarding shared triangle edges before upload.
        const compacted = largeBuffer
            ? removeDuplicateDebugEdges(vertices, colors) : null;
        const positionArray = compacted?.positions || new Float32Array(vertices);
        const colorArray = compacted?.colors || new Float32Array(vertexCount * 3);

        if (!compacted) {
            if (colors && colors.length >= vertexCount * 4) {
                for (let i = 0; i < vertexCount; i++) {
                    const c4 = i * 4;
                    const c3 = i * 3;
                    colorArray[c3] = colors[c4];
                    colorArray[c3 + 1] = colors[c4 + 1];
                    colorArray[c3 + 2] = colors[c4 + 2];
                }
            } else if (colors && colors.length >= vertexCount * 3) {
                colorArray.set(colors.subarray(0, vertexCount * 3));
            } else {
                for (let i = 0; i < vertexCount; i++) {
                    const c3 = i * 3;
                    colorArray[c3] = 1;
                    colorArray[c3 + 1] = 1;
                    colorArray[c3 + 2] = 1;
                }
            }
        }

        this._lineGeometry.setAttribute('position', new THREE.BufferAttribute(positionArray, 3));
        this._lineGeometry.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
        this._lineGeometry.setDrawRange(0, compacted?.vertexCount || vertexCount);
        this._lineGeometry.computeBoundingSphere();
    }
}
