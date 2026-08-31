const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('scene restoration batches Rapier body removals and creation until mesh loading finishes', async () => {
    const engineSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(engineSource, /async fromJSON\(json\) \{\s*this\._physicsMutationSuspendDepth[^]*?await this\._fromJSONWithSuspendedPhysics\(json\)/);
    assert.match(engineSource, /finally \{\s*this\._physicsMutationSuspendDepth[^]*?this\._flushDeferredPhysicsMutations\(\)/);
    assert.match(engineSource, /deferPhysicsBodyInit\(go\)[^]*?_physicsMutationSuspendDepth <= 0/);
    assert.match(engineSource, /deferRigidBodyRemoval\(body\)[^]*?_physicsMutationSuspendDepth <= 0/);
    assert.match(engineSource, /_flushDeferredPhysicsMutations\(\) \{\s*if \(this\._physicsStepActive \|\| this\._physicsMutationSuspendDepth > 0/);
});
