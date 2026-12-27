const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const { test } = require('./harness.cjs');

const load = file => import(pathToFileURL(path.join(root, file)).href);

test('Dynamic translate uses current camera projection and viewport for both cursor samples', async () => {
    const [THREE, { createCameraViewFrame }, { createRaycastController }, { createViewportInteractionController }] = await Promise.all([
        load('engine/Core.js'),
        load('engine/editor/camera/CameraViewFrame.js'),
        load('engine/editor/selection/RaycastController.js'),
        load('engine/editor/gizmos/ViewportInteractionController.js')
    ]);

    const listeners = new Map();
    const canvas = { getBoundingClientRect: () => bounds };
    const host = { contains: target => target === canvas, getBoundingClientRect: () => bounds };
    const documentRef = { querySelector: selector => selector === '#gl-canvas' ? canvas : host };
    const frame = createCameraViewFrame(THREE, documentRef);
    const mesh = new THREE.Object3D();
    const windowRef = {
        addEventListener(name, listener) { listeners.set(name, [...(listeners.get(name) || []), listener]); },
        currentMode: 'translate',
        isDynamicTransformMode: true,
        positionGizmo: { target: mesh, position: mesh.position, updatePosition() {} },
        dragPlane: new THREE.Plane(),
        worldDelta: new THREE.Vector3(),
        intersectionPoint: new THREE.Vector3(),
        previousPoint: new THREE.Vector3(),
        axisVector: new THREE.Vector3()
    };
    let bounds;
    const source = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    source.position.set(0, 0, 10);
    const engine = windowRef.engineRef = { camera: source };
    const resize = (left, width, height) => {
        bounds = { left, top: 40, right: left + width, bottom: 40 + height, width, height };
        const preview = frame.update(source, canvas, bounds, false);
        engine.getEditorViewportCamera = () => preview;
    };
    resize(70, 880, 640);

    const raycast = createRaycastController({ windowRef, documentRef, THREE, getCanvas: () => canvas });
    const drag = createViewportInteractionController({
        windowRef, documentRef, THREE, getRaycaster: () => raycast.raycaster, getMouseRay: raycast.getMouseRay,
        getSelectedObjects: () => [{ mesh }]
    });
    const point = (x, y) => ({ clientX: x, clientY: y, target: canvas });
    const move = event => listeners.get('mousemove').forEach(listener => listener(event));
    const start = point(420, 260);
    move(start);
    assert.equal(drag.startModalTransform('translate'), true);

    resize(160, 615, 500);
    move(start);
    assert.equal(mesh.position.lengthSq(), 0, 'A stationary cursor must not move the object after resize');

    resize(90, 740, 540);
    const end = point(458, 280);
    const intersect = event => {
        raycast.getMouseRay(event);
        return raycast.raycaster.ray.intersectPlane(windowRef.dragPlane, new THREE.Vector3());
    };
    const expected = intersect(end).sub(intersect(start));
    move(end);
    assert.ok(expected.lengthSq() > 0);
    assert.ok(mesh.position.distanceTo(expected) < 1e-9, 'The first movement uses the resized view for the entire delta');
});
