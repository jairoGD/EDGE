const assert = require('node:assert/strict');
const fs = require('node:fs');

const bundlePath = process.argv[2];
if (!bundlePath) throw new Error('Bundle path is required.');

const player = {
    name: 'Player',
    runtimeInvisible: false,
    position: { x: 0, y: 0, z: 0 },
    setPosition(x, y, z) {
        this.position = { x, y, z };
        return true;
    },
    setVisibility(visible) {
        this.runtimeInvisible = !visible;
        return true;
    }
};
const camera = { name: 'Main Camera', runtimeInvisible: false };
const logic = {
    getObject: (name) => (name === 'Player' ? player : null),
    getObjects: () => [camera, player]
};
const source = fs.readFileSync(bundlePath, 'utf8');

const moduleFactory = new Function(
    'logic',
    'gui',
    'scriptOwner',
    'input',
    'Time',
    'State',
    'call',
    'self',
    'globalThis',
    source
);
const moduleInstance = moduleFactory(logic, {}, player, {}, {}, {}, () => {}, player, globalThis);
moduleInstance.start();
assert.deepEqual(player.position, { x: 2, y: 0, z: 0 });

console.log('Python global self start() executed successfully.');
