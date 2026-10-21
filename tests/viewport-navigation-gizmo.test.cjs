const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

async function loadGizmo() {
    const source = await fs.readFile(path.join(__dirname, '..', 'engine/editor/camera/ViewportNavigationGizmoController.js'), 'utf8');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
}

class Vec {
    constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
    clone() { return new Vec(this.x, this.y, this.z); }
    sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
    lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
    normalize() { const length = Math.sqrt(this.lengthSq()); this.x /= length; this.y /= length; this.z /= length; return this; }
    dot(other) { return this.x * other.x + this.y * other.y + this.z * other.z; }
}

function element(tag) {
    return {
        tag,
        children: [],
        style: {},
        listeners: {},
        parentElement: null,
        appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, callback) { this.listeners[name] = callback; },
        remove() { if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); }
    };
}

test('navigation gizmo switches axis views and returns to perspective when clicking the active axis', async () => {
    const { createViewportNavigationGizmoController, projectViewportNavigationAxes } = await loadGizmo();
    const axes = projectViewportNavigationAxes({ x: 0, y: 0, z: 0, w: 1 });
    assert.equal(axes.find((axis) => axis.key === '+Y').screenY, -1);
    assert.equal(axes.find((axis) => axis.key === '+X').screenX, 1);
    assert.equal(axes.find((axis) => axis.key === '+Z').depth, 1);
    assert.deepEqual(Object.fromEntries(axes.map((axis) => [axis.key, axis.view])), {
        '+X': 'right', '-X': 'left', '+Y': 'top', '-Y': 'bottom', '+Z': 'front', '-Z': 'back'
    });
    const turnedAxes = projectViewportNavigationAxes({ x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 });
    assert.ok(turnedAxes.find((axis) => axis.key === '+X').depth > 0.999);

    const host = element('div');
    const createdButtons = [];
    const documentRef = {
        head: element('head'),
        getElementById(id) { return id === 'panel-viewport-container' ? host : null; },
        createElement(tag) { const node = element(tag); if (tag === 'button') createdButtons.push(node); return node; },
        createElementNS(_namespace, tag) { return element(tag); }
    };
    const windowRef = { requestAnimationFrame() {} };
    const camera = { quaternion: { x: 0, y: 0, z: 0, w: 1 }, position: new Vec(5, 5, 5), isOrthographicCamera: false };
    const views = [];
    const editorCamera = {
        camera,
        target: new Vec(0, 0, 0),
        setAxisView(view) {
            views.push(view);
            camera.position = view === 'front' ? new Vec(0, 0, 10) : new Vec(0, 0, -10);
            if (!camera.isOrthographicCamera) this.toggleProjection();
            return true;
        },
        toggleProjection() { camera.isOrthographicCamera = !camera.isOrthographicCamera; return true; }
    };
    const engine = { isEditorMode: true, isPlaying: false, camera, editorCamera };
    const controller = createViewportNavigationGizmoController({ windowRef, documentRef, getEngine: () => engine, getViewportHost: () => host });
    controller.render();
    const root = host.children[0];
    assert.equal(root.hidden, false);
    const frontButton = createdButtons.find((button) => button.title.startsWith('+Z'));
    const click = { preventDefault() {}, stopPropagation() {} };
    frontButton.listeners.click(click);
    assert.deepEqual(views, ['front']);
    assert.equal(camera.isOrthographicCamera, true);
    frontButton.listeners.click(click);
    assert.deepEqual(views, ['front']);
    assert.equal(camera.isOrthographicCamera, false);
    frontButton.listeners.click(click);
    assert.deepEqual(views, ['front', 'front']);
    assert.equal(camera.isOrthographicCamera, true);
    const backButton = createdButtons.find((button) => button.title.startsWith('-Z'));
    backButton.listeners.click(click);
    assert.deepEqual(views, ['front', 'front', 'back']);
    assert.equal(camera.isOrthographicCamera, true);

    engine.isPlaying = true;
    controller.render();
    assert.equal(root.hidden, true);
    engine.isPlaying = false;
    engine.isEditorMode = false;
    controller.render();
    assert.equal(root.hidden, true);
    controller.dispose();
});
