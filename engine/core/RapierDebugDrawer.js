import * as THREE from 'three';

/**
 * RapierDebugDrawer - Visualizes Rapier.js physics shapes using Three.js wireframes
 */
export class RapierDebugDrawer {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.enabled = false;
        this.debugMeshes = [];
    }

    enable() {
        this.enabled = true;
    }

    disable() {
        this.enabled = false;
        this.clearDebugMeshes();
    }

    toggle() {
        if (this.enabled) {
            this.disable();
        } else {
            this.enable();
        }
    }

    clearDebugMeshes() {
        this.debugMeshes.forEach(mesh => {
            this.scene.remove(mesh);
            if (mesh.geometry) mesh.geometry.dispose();
        });
        this.debugMeshes = [];
    }

    update() {
        if (!this.enabled || !this.world) return;
        this.clearDebugMeshes();
        this.visualizeAllBodies();
    }

    visualizeAllBodies() {
        if (!window.engineRef || !window.engineRef.gameObjects) return;

        window.engineRef.gameObjects.forEach(go => {
            if (!go.body) return;

            const color = this.getColorForPhysicsType(go.physicsType);
            const debugMesh = this.createDebugMeshForGameObject(go, color);

            if (debugMesh) {
                this.scene.add(debugMesh);
                this.debugMeshes.push(debugMesh);
            }
        });
    }

    getColorForPhysicsType(type) {
        switch (type) {
            case 'STATIC':
                return 0xaaaaaa;
            case 'DYNAMIC':
                return 0x00ff00;
            case 'TRIGGER':
                return 0xff00ff;
            default:
                return 0xffffff;
        }
    }

    createDebugMeshForGameObject(go, color = 0x00ff00) {
        if (!go.mesh || !go.body) return null;

        let geometry;
        const size = go.physicsSize || new THREE.Vector3(1, 1, 1);

        switch (go.colliderType) {
            case 'SPHERE':
                geometry = new THREE.SphereGeometry(size.x, 16, 16);
                break;
            case 'CAPSULE':
                // Rapier capsule height in GameObject.js was sy (total cylinder height)
                geometry = new THREE.CapsuleGeometry(size.x, size.y, 4, 16);
                break;
            case 'CYLINDER':
                geometry = new THREE.CylinderGeometry(size.x, size.x, size.y, 16);
                break;
            case 'CONVEX':
            case 'MESH':
                // Box representation for complex shapes in debug
                geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
                break;
            case 'BOX':
            default:
                geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
                break;
        }

        const material = new THREE.LineBasicMaterial({ color });
        const wireframe = new THREE.LineSegments(
            new THREE.EdgesGeometry(geometry),
            material
        );

        const p = go.body.translation();
        const q = go.body.rotation();

        wireframe.position.set(p.x, p.y, p.z);
        wireframe.quaternion.set(q.x, q.y, q.z, q.w);

        return wireframe;
    }
}
