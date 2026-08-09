const assert = require('node:assert/strict');
const fs = require('node:fs');

const bundlePath = process.argv[2];
if (!bundlePath) throw new Error('Bundle path is required.');

const calls = [];
const logic = {};
const input = { axis: (name) => (name === 'Horizontal' ? 1 : 0.5) };
const Time = { deltaTime: 1 / 60 };
const gameObject = {
    name: 'Player',
    playAction: (...args) => {
        calls.push(['playAction', ...args]);
        return 'action';
    },
    move: (...args) => calls.push(['move', ...args]),
    setVelocity: (...args) => calls.push(['setVelocity', ...args])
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
const moduleInstance = moduleFactory(logic, {}, gameObject, input, Time, {}, () => {}, gameObject, globalThis);

assert.equal(typeof moduleInstance.start, 'function');
assert.equal(typeof moduleInstance.update, 'function');
assert.equal(moduleInstance.playAction('run', true), 'action');
moduleInstance.applyMovement(1, 0, 2, 3);
moduleInstance.setVelocity(4, 5, 6, true);
moduleInstance.update();
assert.deepEqual(calls.map((entry) => entry[0]), ['playAction', 'move', 'setVelocity', 'move']);

console.log('Compiled Python bundle executed successfully.');
