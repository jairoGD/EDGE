const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

test('character setVelocity consumes vertical input each frame without cancelling jumps', async () => {
    const root = path.resolve(__dirname, '..');
    const source = await fs.readFile(path.join(root, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const apiSource = source.replace(/^import[\s\S]*?;\s*/gm, '').replace('export class ObjectAPI', 'class ObjectAPI');
    class Vector3 {
        set(x = 0, y = 0, z = 0) {
            this.x = x;
            this.y = y;
            this.z = z;
            return this;
        }
        toArray() { return [this.x, this.y, this.z]; }
    }
    const ObjectAPI = new Function('THREE', `${apiSource}\nreturn ObjectAPI;`)({ Vector3 });
    const { applyCharacterVerticalVelocityInput } = await import(
        pathToFileURL(path.join(root, 'engine/core/character/CharacterVerticalVelocity.js')).href
    );
    const character = {
        physicsType: 'CHARACTER',
        body: { wakeUp() {} },
        _kccVerticalVelocity: 0,
        _kccVerticalVelocityDriven: false,
        _kccGrounded: true,
        fallSpeed: 0
    };
    const api = Object.create(ObjectAPI.prototype);
    api._resolveGameObject = (target) => target;
    api._toVector3 = ({ x, y, z }) => new Vector3().set(x, y, z);

    assert.equal(api.setVelocity(character, 2, 4, 3), true);
    assert.deepEqual(character._kccDesiredVelocity.toArray(), [2, 4, 3]);
    applyCharacterVerticalVelocityInput(character, character._kccDesiredVelocity.y);
    assert.equal(character._kccVerticalVelocity, 4);
    character._kccDesiredVelocity.set(0, 0, 0);
    applyCharacterVerticalVelocityInput(character, character._kccDesiredVelocity.y);
    assert.equal(character._kccVerticalVelocity, 0);
    assert.equal(character._kccVerticalVelocityDriven, false);

    api.setVelocity(character, 0, -3, 0);
    applyCharacterVerticalVelocityInput(character, character._kccDesiredVelocity.y);
    assert.equal(character._kccVerticalVelocity, -3);
    character._kccDesiredVelocity.set(0, 0, 0);
    applyCharacterVerticalVelocityInput(character, character._kccDesiredVelocity.y);
    assert.equal(character._kccVerticalVelocity, 0);

    character._kccVerticalVelocity = 5; // A queued jump is ballistic, not setVelocity input.
    applyCharacterVerticalVelocityInput(character, 0);
    assert.equal(character._kccVerticalVelocity, 5);
});
