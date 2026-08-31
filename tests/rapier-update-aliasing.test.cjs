const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');

const enginePath = path.join(__dirname, '..', 'engine', 'core', 'Engine.js');

test('engine uses Rapier World timestep accessor without borrowing integrationParameters', () => {
    const source = fs.readFileSync(enginePath, 'utf8');

    assert.match(source, /if \('timestep' in this\.physicsWorld\)/);
    assert.doesNotMatch(
        source,
        /hasOwnProperty\.call\(this\.physicsWorld, ['"]timestep['"]\)/
    );
});

test('engine update rejects nested frame execution before touching Rapier', () => {
    const source = fs.readFileSync(enginePath, 'utf8');

    assert.match(source, /update\(\) \{\s*\/\/[^]*?if \(this\._updateFrameActive\) return false;/);
    assert.match(source, /try \{\s*this\._updateFrame\(\);\s*return true;\s*\} finally \{\s*this\._updateFrameActive = false;/);
});
