import { Empty } from './Empty.js?v=118';
import * as THREE from 'three';
import { disposePrefabSpritePreviews } from './prefabs/PrefabSpritePreview.js?v=1';

/**
 * PrefabActor ("Statue" Model)
 * 
 * Represents a Prefab in the Editor as a single selectable/transformable unit.
 * It is NOT expanded into real GameObjects until Runtime (Play Mode).
 */
export class PrefabActor extends Empty {
    constructor(name = 'PrefabActor', uuid = null) {
        super(name, uuid);
        this.type = 'PrefabActor';
        this.prefabPath = null;

        // Container for visual meshes only (not real GameObjects)
        this.visuals = new THREE.Group();
        this.visuals.name = "PrefabVisuals";
        this.mesh.add(this.visuals);

        // Track editor helpers separately (placed in scene root to avoid double transform)
        this.visualHelpers = [];
        this.visualVersion = 0;
    }

    onRemove() {
        // Increment version to cancel any pending async visual builds
        this.visualVersion++;
        disposePrefabSpritePreviews(this);

        // Clean up visual helpers from scene
        if (this.visualHelpers && this.visualHelpers.length > 0) {
            this.visualHelpers.forEach(h => {
                if (h.parent) h.parent.remove(h);
            });
            this.visualHelpers = [];
        }
    }

    toJSON() {
        const data = super.toJSON();
        data.prefabPath = this.prefabPath;
        return data;
    }

    fromJSON(data) {
        super.fromJSON(data);
        this.prefabPath = data.prefabPath || null;
    }
}
