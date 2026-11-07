const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('collision groups use 16 bits and require both objects to accept one another', async () => {
    const { collisionBits, rapierCollisionGroups, canCollide } = await loadEsmModuleFromRepo(
        'engine/core/physics/CollisionGroups.js'
    );
    const first = { collisionGroup: 1 << 15, collisionMask: 1 << 2 };
    const second = { collisionGroup: 1 << 2, collisionMask: 1 << 15 };
    assert.equal(rapierCollisionGroups(first), 0x80000004);
    assert.equal(canCollide(first, second), true);
    assert.equal(canCollide(second, first), true);
    second.collisionMask = 1;
    assert.equal(canCollide(first, second), false);
    assert.equal(canCollide({}, {}), true);
    assert.equal(canCollide({ collisionGroup: 0 }, {}), false);
    assert.equal(collisionBits(0x1ffff, 1), 0xffff);
});

test('collision layer controls expose 16 toggles for both properties and update their bit values', async () => {
    const { buildCollisionLayersControl, bindCollisionLayersControl } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/CollisionLayersControl.js'
    );
    const object = { collisionGroup: 1, collisionMask: 0xffff };
    const html = buildCollisionLayersControl('inspector', object);
    assert.equal((html.match(/data-collision-bit=/g) || []).length, 32);
    assert.match(html, /id="inspector-collisionGroup"/);
    assert.match(html, /id="inspector-collisionMask"/);

    const buttons = Array.from({ length: 16 }, (_, bit) => ({
        dataset: { collisionBit: String(bit) }, style: {},
        addEventListener(_event, handler) { this.click = handler; },
        setAttribute() {}
    }));
    const root = { querySelectorAll: () => buttons };
    const oldDocument = global.document;
    global.document = { getElementById: id => id === 'inspector-collisionGroup' ? root : null };
    try {
        bindCollisionLayersControl('inspector', object, (property, _oldValue, nextValue) => {
            object[property] = nextValue;
        });
        buttons[15].click();
        assert.equal(object.collisionGroup, 0x8001);
        buttons[0].click();
        assert.equal(object.collisionGroup, 0x8000);
    } finally {
        global.document = oldDocument;
    }
});
