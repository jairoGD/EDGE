const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('playAction exposes interrupt mode as its fourth argument', async () => {
    const [gameObjectSource, actionNodeSource, logicRunnerSource, javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/services/ActionNodeExecutionService.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(gameObjectSource, /async playAction\(name, speed = 1\.0, loop = true, interruptMode = 'Smooth', blendIn = 0\.2/);
    assert.match(actionNodeSource, /target\.playAction\(actionName, speed, loopEnabled, finalInterruptMode, blendIn, blendOut, influence, finalMode\)/);
    assert.match(logicRunnerSource, /target\.playAction\(playActionName,[\s\S]*?__playActionLoop_\$\{nid\}, resolvedInterruptMode, parseFloat/);

    assert.match(javascriptStub, /type EdgeActionInterruptMode = 'Smooth' \| 'Responsive' \| 'Instant';/);
    assert.match(javascriptStub, /playAction\(actionName: string, speed\?: number, loop\?: boolean, interruptMode\?: EdgeActionInterruptMode/);
    assert.match(pythonStub, /EdgeActionInterruptMode = Literal\["Smooth", "Responsive", "Instant"\]/);
    assert.match(pythonStub, /def playAction\(self, actionName: str, speed: float = \.\.\., loop: bool = \.\.\., interruptMode: EdgeActionInterruptMode/);
});
