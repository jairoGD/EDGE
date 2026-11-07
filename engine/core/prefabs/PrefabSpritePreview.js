import { SpriteObj } from '../SpriteObj.js?v=1';

export async function createPrefabSpritePreview(data, engine, owner) {
    const sprite = new SpriteObj(data?.name || 'Sprite object');
    sprite.fromJSON(data);
    sprite._engine = engine;
    await sprite.refreshSprite();

    // The prefab visual group already carries this node's saved transform.
    sprite.mesh.position.set(0, 0, 0);
    sprite.mesh.rotation.set(0, 0, 0);
    sprite.mesh.scale.set(1, 1, 1);
    sprite.mesh.userData.gameObject = owner;
    for (const plane of sprite._spriteMeshes) plane.userData.gameObject = owner;
    return sprite;
}

export function disposePrefabSpritePreviews(actor) {
    for (const sprite of actor?._prefabSpritePreviews || []) {
        sprite._spriteGeneration++;
        for (const plane of sprite._spriteMeshes) {
            plane.parent?.remove(plane);
            plane.geometry.dispose();
            plane.material.dispose();
            plane.material.map?.dispose();
        }
        sprite._spriteMeshes = [];
        sprite.mesh.parent?.remove(sprite.mesh);
    }
    if (actor) actor._prefabSpritePreviews = [];
}

export function updatePrefabSpritePreviews(actor, deltaTime) {
    for (const sprite of actor?._prefabSpritePreviews || []) {
        if (sprite.enabled !== false && sprite.editorPreviewPlaying !== false) sprite.updateSprite(deltaTime);
    }
}
