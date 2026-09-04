const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('new cameras and the new-project camera start with Fixed Aspect disabled', async () => {
    const [cameraSource, engineSource, projectTemplateSource, sceneControllerSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Camera.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/templates/mainScene.scene'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectSceneController.js'), 'utf8')
    ]);
    const projectTemplate = JSON.parse(projectTemplateSource);
    const templateCameras = projectTemplate.objects.filter((object) => object?.type === 'Camera');

    assert.match(cameraSource, /this\._fixedAspect = false;/);
    assert.match(engineSource, /createCamera\(name, uuid = null, parent = null\)[\s\S]*?new Camera\(uniqueName, uuid\)/);
    assert.ok(templateCameras.length > 0);
    templateCameras.forEach((camera) => assert.equal(camera.fixedAspect, false));
    assert.match(sceneControllerSource, /const defaultScene = \{ metadata: \{ type: 'EDGEScene', version: 1\.0 \}, objects: \[\] \};/);
});
