const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

test('Set Vector 3 Value applies world and local velocity through the object API', async () => {
    const source = await fs.readFile(path.join(__dirname, '../engine/core/LogicRunner.js'), 'utf8');
    const start = source.indexOf('    _applySetValue(');
    const end = source.indexOf('    _readTargetDimensions(', start);
    assert.ok(start >= 0 && end > start);

    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
        clone() { return new Vector3(this.x, this.y, this.z); }
        lerp(other, influence) {
            this.x += (other.x - this.x) * influence;
            this.y += (other.y - this.y) * influence;
            this.z += (other.z - this.z) * influence;
            return this;
        }
    }
    const THREE = { Vector3, MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) } };
    const Runner = new Function('THREE', `return class { ${source.slice(start, end)} };`)(THREE);
    const calls = [];
    const runner = new Runner();
    runner.engine = { logic: { _objects: {
        setVelocity: (...args) => calls.push(args)
    } } };
    runner._getTargetObject3D = () => ({});
    runner._readValueFromTarget = () => ({ x: 2, y: 4, z: 6 });
    const player = { name: 'Player' };

    runner._applySetValue(player, 'World Velocity', { x: 6, y: 8, z: 10 }, 0.5);
    runner._applySetValue(player, 'Local Velocity', { x: 6, y: 8, z: 10 }, 0.5);

    assert.deepEqual(calls, [
        [player, 4, 6, 8, true],
        [player, 4, 6, 8, false]
    ]);
});
