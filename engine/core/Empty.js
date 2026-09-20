import { GameObject } from './GameObject.js?v=169';
import * as THREE from 'three';

/**
 * Empty Object
 * 
 * A GameObject without a default mesh. Useful for organizational hierarchy,
 * parent pivots, or as a base for custom visual proxies (like PrefabActor).
 */
export class Empty extends GameObject {
    constructor(name = 'Empty', uuid = null) {
        super(name, uuid);
        this.type = 'Empty';

        // Keep the original UUID from the GameObject constructor's mesh if desirable,
        // but here we just replace the mesh with a Group.
        const oldMesh = this.mesh;

        // Re-initialize this.mesh as a Group
        this.mesh = new THREE.Group();
        this.mesh.name = name;
        this.mesh.userData.gameObject = this;

        // Sync transform references
        this.position = this.mesh.position;
        this.rotation = this.mesh.rotation;
        this.scale = this.mesh.scale;

        // Restore transform from the super call if it changed (unlikely in constructor)
        this.position.copy(oldMesh.position);
        this.rotation.copy(oldMesh.rotation);
        this.scale.copy(oldMesh.scale);

        // Note: We don't call dispose() on oldMesh geometry/material here 
        // to avoid potential issues if something else is using them, 
        // but in a real-world scenario we should.
    }
}
