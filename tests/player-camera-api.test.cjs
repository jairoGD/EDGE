const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('playerCamera is the shared runtime and documented camera API name', async () => {
    const files = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-camera.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-character.md'), 'utf8')
    ]);
    const combined = files.join('\n');

    assert.match(files[0], /playerCamera\(cameraReference, playerReference, options = \{\}\)/);
    assert.match(files[1], /playerCamera\(camera, player, options = \{\}\)/);
    assert.match(files[2], /engine\.logic\.playerCamera\(/);
    assert.match(files[3], /playerCamera\(camera: EdgeTargetRef, player: EdgeTargetRef, options\?: EdgePlayerCameraOptions\)/);
    assert.match(files[4], /def playerCamera\(self, camera: EdgeTargetRef, player: EdgeTargetRef/);
    assert.match(files[0], /const startAngle = opts\.startAngle/);
    assert.match(files[3], /startAngle\?: EdgeVector3/);
    assert.match(files[4], /startAngle: EdgeVector3/);
    assert.doesNotMatch(combined, /thirdPersonCamera|EdgeThirdPersonCameraOptions/);
});
