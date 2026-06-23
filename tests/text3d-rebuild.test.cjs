const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadText3DWithStubs() {
    const absolutePath = path.resolve(__dirname, '..', 'engine', 'core', 'Text3D.js');
    let source = await fs.readFile(absolutePath, 'utf8');
    source = source.replace(/import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];\s*/m, '');
    source = source.replace(/import\s+\{\s*GameObject\s*\}\s+from\s+['"][^'"]+['"];\s*/m, '');
    source = source.replace(/import\s+\{\s*ExtrudeGeometry\s*\}\s+from\s+['"][^'"]+['"];\s*/m, '');
    source = source.replace(/import\s+\{\s*ShapeGeometry\s*\}\s+from\s+['"][^'"]+['"];\s*/m, '');

    const prelude = `
class StubGroup {
    constructor() { this.children = []; this.userData = {}; this.position = { x: 0, y: 0, z: 0 }; }
    add(node) { this.children.push(node); }
    remove(node) { this.children = this.children.filter((child) => child !== node); }
    traverse(callback) { callback(this); this.children.forEach((child) => callback(child)); }
}
class StubShape {
    moveTo() {}
    lineTo() {}
}
class StubShapePath {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
    bezierCurveTo() {}
    toShapes() { return ['shape']; }
}
class StubGeometry {
    constructor() { this.attributes = {}; }
    clone() { return new StubGeometry(); }
    dispose() {}
    computeBoundingBox() { this.boundingBox = { min: { x: 0 }, max: { x: 1 } }; }
    computeBoundingSphere() {}
    translate() {}
}
class StubMaterial {
    constructor() { this.userData = {}; }
    dispose() {}
}
class StubMesh {
    constructor(geometry, material) { this.geometry = geometry; this.material = material; this.userData = {}; this.position = { x: 0, y: 0, z: 0 }; }
}
const THREE = {
    Group: StubGroup,
    Shape: StubShape,
    ShapePath: StubShapePath,
    Mesh: StubMesh,
    MeshStandardMaterial: StubMaterial,
    Color: class { constructor(value) { this.value = value; } },
    DoubleSide: 2
};
class GameObject {
    constructor(name = 'Object', uuid = null) { this.name = name; this.uuid = uuid; this.mesh = null; }
    toJSON() { return { name: this.name, uuid: this.uuid }; }
    fromJSON(data = {}) { this.name = data.name || this.name; this.uuid = data.uuid || this.uuid; }
}
class ExtrudeGeometry extends StubGeometry {}
class ShapeGeometry extends StubGeometry {}
`;
    const sourceUrl = pathToFileURL(absolutePath).href;
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(`${prelude}\n${source}\n//# sourceURL=${sourceUrl}`)}`;
    return import(moduleUrl);
}

test('Text3D keeps current mesh while async font rebuild is pending', async () => {
    const { Text3D } = await loadText3DWithStubs();
    const textObject = new Text3D('Probe');
    const appliedShapes = [];

    textObject.textRoot = { existing: true };
    textObject._applyShapes = (shapes) => {
        appliedShapes.push(shapes);
        textObject.textRoot = { applied: true };
    };
    textObject._generateFallbackShapes = () => ['fallback'];
    textObject._loadFontData = () => Promise.resolve({ glyphs: {} });
    textObject._generateFontShapes = () => Promise.resolve(['font']);

    textObject.fontPath = 'others/fonts/probe.json';

    assert.deepEqual(appliedShapes, []);
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(appliedShapes, [['font']]);
});

test('Text3D cached font rebuild still uses the official font shape path', async () => {
    const { Text3D } = await loadText3DWithStubs();
    const textObject = new Text3D('CachedProbe');
    const appliedShapes = [];

    textObject.textRoot = { existing: true };
    textObject._applyShapes = (shapes) => {
        appliedShapes.push(shapes);
        textObject.textRoot = { applied: true };
    };
    textObject._generateFallbackShapes = () => ['fallback'];
    textObject._loadFontData = () => Promise.resolve({ glyphs: { r: {}, e: {}, d: {} } });
    textObject._generateTypefaceShapes = () => {
        throw new Error('Cached rebuild should not bypass _generateFontShapes.');
    };
    textObject._generateFontShapes = () => Promise.resolve(['official-font']);

    textObject.fontPath = 'others/fonts/cached.json';

    assert.deepEqual(appliedShapes, []);
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(appliedShapes, [['official-font']]);
});
