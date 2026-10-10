const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Action editor associations store project-relative action paths outside runtime data', async () => {
    const {
        ActionEditorAssociationStore,
        normalizeActionEditorAssociations,
        resolveProjectActionPath,
        toProjectRelativeActionPath
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorAssociationStore.js');

    const root = 'C:/Projects/Demo';
    const actionPath = 'C:/Projects/Demo/actions/Walk.actionsrc';
    assert.equal(toProjectRelativeActionPath(root, actionPath), 'actions/Walk.actionsrc');
    assert.equal(resolveProjectActionPath(root, 'actions/Walk.actionsrc'), actionPath);
    assert.deepEqual(normalizeActionEditorAssociations({
        objectActions: {
            hero: 'actions/Walk.actionsrc',
            invalid: 'scripts/player.js'
        }
    }).objectActions, { hero: 'actions/Walk.actionsrc' });
    assert.deepEqual(normalizeActionEditorAssociations({
        widgetActions: {
            'widget:main:notice': 'actions/Notice.action',
            invalid: 'scripts/notice.js'
        }
    }).widgetActions, { 'widget:main:notice': 'actions/Notice.action' });

    let savedPayload = null;
    const fetchMock = async (url, options = {}) => {
        if (String(url).startsWith('/fs/read?')) {
            return {
                ok: true,
                async text() {
                    return JSON.stringify({ objectActions: { hero: 'actions/Idle.action' } });
                }
            };
        }
        savedPayload = JSON.parse(options.body);
        return { ok: true };
    };
    const store = new ActionEditorAssociationStore({ fetch: fetchMock, getProjectRoot: () => root });
    await store.load();
    assert.equal(store.get('hero'), 'C:/Projects/Demo/actions/Idle.action');
    assert.deepEqual(store.getTargetsForAction('C:/Projects/Demo/actions/IDLE.action'), {
        objectIds: ['hero'], widgetKeys: []
    });
    assert.equal(await store.set('hero', actionPath), true);
    assert.deepEqual(store.getTargetsForAction(actionPath), { objectIds: ['hero'], widgetKeys: [] });
    assert.deepEqual(store.getTargetsForAction('C:/Projects/Demo/actions/Idle.action'), {
        objectIds: [], widgetKeys: []
    });
    assert.equal(savedPayload.path, 'C:/Projects/Demo/.edge-editor/action-bindings.json');
    assert.equal(JSON.parse(savedPayload.content).objectActions.hero, 'actions/Walk.actionsrc');
    assert.equal(await store.setWidget('widget:main:notice', actionPath), true);
    assert.equal(store.getWidget('widget:main:notice'), actionPath);
    assert.deepEqual(store.getTargetsForAction(actionPath), {
        objectIds: ['hero'], widgetKeys: ['widget:main:notice']
    });
    assert.equal(JSON.parse(savedPayload.content).widgetActions['widget:main:notice'], 'actions/Walk.actionsrc');
    assert.equal(await store.setWidget('widget:main:notice', ''), true);
    assert.equal(store.getWidget('widget:main:notice'), '');
    assert.equal(store.getTimelineFps(), 60);
    assert.equal(await store.setTimelineFps(24), true);
    assert.equal(JSON.parse(savedPayload.content).timelineFps, 24);
    assert.equal(await store.setPreviewRange(true, 12, 48), true);
    assert.deepEqual(
        (({ previewRangeEnabled, previewStartFrame, previewEndFrame }) => ({ previewRangeEnabled, previewStartFrame, previewEndFrame }))(
            JSON.parse(savedPayload.content)
        ),
        { previewRangeEnabled: true, previewStartFrame: 12, previewEndFrame: 48 }
    );
    assert.equal(normalizeActionEditorAssociations({ previewRangeEnabled: true, previewStartFrame: 9, previewEndFrame: 4 }).previewEndFrame, 10);
    assert.equal(normalizeActionEditorAssociations({ cameraMarkersByScene: { scene: [{ id: 'old' }] } }).cameraMarkersByScene, undefined);
});

test('Camera markers switch at their frame and ignore removed cameras', async () => {
    const { resolveCameraMarkerObject } = await loadEsmModuleFromRepo('engine/shared/CameraMarkerTrack.js');
    const cameras = [{ uuid: 'a' }, { uuid: 'b' }];
    const markers = [
        { id: 'one', frame: 0, cameraId: 'a' },
        { id: 'two', frame: 15, cameraId: 'missing' },
        { id: 'three', frame: 20, cameraId: 'b' }
    ];
    assert.equal(resolveCameraMarkerObject(markers, -1, cameras), null);
    assert.equal(resolveCameraMarkerObject(markers, 19, cameras), cameras[0]);
    assert.equal(resolveCameraMarkerObject(markers, 20, cameras), cameras[1]);
});
