const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Trail Renderer inspector exposes simulation space and editable shape settings', async () => {
    const { buildTrailRendererInspectorContent, bindTrailRendererInspectorControls } =
        await loadEsmModuleFromRepo('engine/editor/inspector/TrailRendererInspector.js');
    const obj = {
        type: 'TrailRenderer', trailEnabled: true, lifetime: 2, minDistance: 0.1,
        maxPoints: 64, subdivisions: 2, shape: 'ribbon', alignment: 'view', space: 'world',
        startWidth: 0.4, endWidth: 0.1, startColor: 0xffffff, endColor: 0xff0000,
        startOpacity: 1, endOpacity: 0, texturePath: '', textureMode: 'stretch',
        blendMode: 'normal', clearTrail() {}, setBlendMode(value) { this.blendMode = value; },
        setTexturePath(value) { this.texturePath = value; }
    };
    const ui = {
        row: (label, content) => `${label}:${content}`,
        field: (label, content) => `${label}:${content}`,
        input: (id) => id,
        checkbox: (id) => id,
        color: (id) => id,
        select: (id) => id
    };
    const html = buildTrailRendererInspectorContent(obj, (_title, content) => content, ui);
    for (const id of ['inspector-trail-space', 'inspector-trail-shape', 'inspector-trail-divisions',
        'inspector-trail-start-width', 'inspector-trail-texture-pick']) assert.ok(html.includes(id), id);
    const controls = new Map();
    const element = (id) => {
        if (!controls.has(id)) controls.set(id, {
            listeners: {}, addEventListener(name, callback) { this.listeners[name] = callback; }
        });
        return controls.get(id);
    };
    bindTrailRendererInspectorControls(obj, {
        documentRef: { getElementById: element }, engine: null,
        markSceneDirty() {}, refreshInspector() {}, showPicker() {},
        projectRoot: '', relativizePath: (value) => value
    });
    controls.get('inspector-trail-space').listeners.change({ target: { value: 'local' } });
    controls.get('inspector-trail-shape').listeners.change({ target: { value: 'tube' } });
    assert.equal(obj.space, 'local');
    assert.equal(obj.shape, 'tube');
});

test('Trail Renderer samples motion, builds ribbon and tube geometry, and preserves settings', async () => {
    const root = path.resolve(__dirname, '..');
    const THREE = await import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href);
    class Empty {
        constructor(name, uuid) {
            this.name = name;
            this.uuid = uuid || 'trail-test';
            this.mesh = new THREE.Group();
            this.position = this.mesh.position;
            this.enabled = true;
        }
        toJSON() { return { name: this.name, uuid: this.uuid }; }
        fromJSON(data) { this.name = data.name; }
        onRemove() {}
    }
    globalThis.__trailTestThree = THREE;
    globalThis.__trailTestEmpty = Empty;
    try {
        const source = (await fs.readFile(path.join(root, 'engine/core/TrailRenderer.js'), 'utf8'))
            .replace("import * as THREE from 'three';", 'const THREE = globalThis.__trailTestThree;')
            .replace("import { Empty } from './Empty.js?v=117';", 'const Empty = globalThis.__trailTestEmpty;');
        const { TrailRenderer } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
        const parent = new THREE.Group();
        const trail = new TrailRenderer('Motion');
        parent.add(trail.mesh);
        trail.updateTrailRenderer(1 / 60);
        trail.position.x = 1;
        trail.updateTrailRenderer(1 / 60);
        assert.ok(trail._points.length >= 2);
        assert.ok(trail._geometry.index.count > 0);
        assert.equal(trail._points[0].position.x, 0);
        parent.position.x = 5;
        trail.updateTrailRenderer(1 / 60);
        assert.equal(trail._points[0].position.x, 0);
        const firstVertex = new THREE.Vector3().fromBufferAttribute(trail._geometry.getAttribute('position'), 0)
            .applyMatrix4(trail.mesh.matrixWorld);
        assert.ok(Math.abs(firstVertex.x) < 1e-5);

        trail.space = 'local';
        trail.updateTrailRenderer(1 / 60);
        assert.equal(trail._points[0].position.clone().applyMatrix4(trail._parentMatrix()).x, 0);

        trail.clearTrail();
        parent.position.x = 0;
        trail.position.x = 0;
        trail.updateTrailRenderer(1 / 60);
        trail.position.x = 1;
        trail.updateTrailRenderer(1 / 60);
        parent.position.x = 5;
        trail.updateTrailRenderer(1 / 60);
        assert.equal(trail._points[0].position.x, 0);
        assert.equal(trail._points[0].position.clone().applyMatrix4(trail._parentMatrix()).x, 5);
        const localVertex = new THREE.Vector3().fromBufferAttribute(trail._geometry.getAttribute('position'), 0)
            .applyMatrix4(trail.mesh.matrixWorld);
        assert.ok(Math.abs(localVertex.x - 5) < 1e-5);

        trail.shape = 'tube';
        trail.radialSegments = 7;
        trail.updateTrailRenderer(1 / 60);
        assert.ok(trail._geometry.index.count >= 7 * 6);
        trail.startWidth = 0.8;
        const saved = trail.toJSON();
        const restored = new TrailRenderer('Restored');
        restored.fromJSON(saved);
        assert.equal(restored.shape, 'tube');
        assert.equal(restored.space, 'local');
        assert.equal(restored.startWidth, 0.8);
        restored.onRemove();
        trail.onRemove();
    } finally {
        delete globalThis.__trailTestThree;
        delete globalThis.__trailTestEmpty;
    }
});
