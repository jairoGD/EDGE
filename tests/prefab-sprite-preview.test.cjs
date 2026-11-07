const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');

function loadPreviewHelpers() {
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/prefabs/PrefabSpritePreview.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '')
        .replace(/export (async )?function /g, '$1function ');
    class SpriteObj {
        constructor(name) {
            this.name = name;
            this.mesh = {
                userData: {}, parent: null,
                position: { set: (...values) => { this.mesh.position.values = values; } },
                rotation: { set: (...values) => { this.mesh.rotation.values = values; } },
                scale: { set: (...values) => { this.mesh.scale.values = values; } }
            };
            this._spriteMeshes = [];
            this._spriteGeneration = 0;
        }
        fromJSON(data) { this.data = data; }
        async refreshSprite() {
            const plane = {
                userData: {},
                geometry: { dispose: () => { plane.geometry.disposed = true; } },
                material: { dispose: () => { plane.material.disposed = true; },
                    map: { dispose: () => { plane.material.map.disposed = true; } } },
                parent: { remove: () => { plane.removed = true; } }
            };
            this._spriteMeshes.push(plane);
        }
        updateSprite(deltaTime) { this.lastUpdate = deltaTime; }
    }
    const context = { SpriteObj };
    vm.runInNewContext(`${source}\nglobalThis.previewHelpers = { createPrefabSpritePreview, disposePrefabSpritePreviews, updatePrefabSpritePreviews };`, context);
    return context.previewHelpers;
}

test('Packed prefab sprite preview renders its sheet, animates, and cleans up on refresh', async () => {
    const { createPrefabSpritePreview, disposePrefabSpritePreviews, updatePrefabSpritePreviews } = loadPreviewHelpers();
    const owner = { type: 'PrefabActor', _prefabSpritePreviews: [] };
    const engine = { useMipmaps: false };
    const data = { type: 'SpriteObj', name: 'Hero', spriteAnimations: [{ name: 'idle' }] };
    const sprite = await createPrefabSpritePreview(data, engine, owner);
    owner._prefabSpritePreviews.push(sprite);

    assert.equal(sprite._engine, engine);
    assert.equal(sprite.data, data);
    assert.deepEqual(Array.from(sprite.mesh.position.values), [0, 0, 0]);
    assert.deepEqual(Array.from(sprite.mesh.scale.values), [1, 1, 1]);
    assert.equal(sprite.mesh.userData.gameObject, owner);
    assert.equal(sprite._spriteMeshes[0].userData.gameObject, owner);
    updatePrefabSpritePreviews(owner, 0.25);
    assert.equal(sprite.lastUpdate, 0.25);

    const plane = sprite._spriteMeshes[0];
    disposePrefabSpritePreviews(owner);
    assert.equal(owner._prefabSpritePreviews.length, 0);
    assert.equal(plane.geometry.disposed, true);
    assert.equal(plane.material.disposed, true);
    assert.equal(plane.material.map.disposed, true);
});

test('Prefab proxy builder includes Sprite objects without a model path', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/Engine.js'), 'utf8');
    const spriteBranch = source.indexOf("} else if (data.type === 'SpriteObj') {", source.indexOf('async updatePrefabProxyVisuals(actor)'));
    const modelBranch = source.indexOf('} else if (data.meshPath) {', spriteBranch);
    assert.ok(spriteBranch > 0 && modelBranch > spriteBranch);
    assert.match(source.slice(spriteBranch, modelBranch), /createPrefabSpritePreview\(data, this, actor\)/);
});
