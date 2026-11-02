const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadModule(relative) {
    const root = path.resolve(__dirname, '..'), coreUrl = pathToFileURL(path.join(root, 'engine/Runtime.js')).href;
    const cache = new Map();
    async function load(file) {
        if (cache.has(file)) return cache.get(file);
        let source = (await fs.readFile(file, 'utf8')).replaceAll("from 'three'", `from '${coreUrl}'`);
        for (const match of [...source.matchAll(/from '(\.[^']+)'/g)]) {
            const dependency = path.resolve(path.dirname(file), match[1].split('?')[0]);
            source = source.replace(match[0], `from '${await load(dependency)}'`);
        }
        const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
        cache.set(file, url); return url;
    }
    return { THREE: await import(coreUrl), ...await import(await load(path.join(root, relative))) };
}

test('selection outline masks exclude mesh-edit screen quads and depth helpers', async () => {
    const { THREE, OutlinePass } = await loadModule('engine/core/postprocess/passes/OutlinePass.js');
    const { addSelectionLines, addSelectionDepthSurface } = await loadModule('engine/editor/mesh/MeshEditSelectionOverlay.js');
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const selected = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    scene.add(selected, other);
    const overlay = new THREE.Group(); overlay.userData.isHelper = true; selected.add(overlay);
    addSelectionLines(overlay, [[-0.5,0.5,0.5],[0.5,0.5,0.5]], 0xffb947);
    addSelectionDepthSurface(overlay, selected.geometry);
    const unmarkedChild = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    overlay.add(unmarkedChild);
    const hiddenHelper = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    hiddenHelper.userData.isHelper = true; hiddenHelper.visible = false; scene.add(hiddenHelper);
    const unrelatedHelper = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    unrelatedHelper.userData.isHelper = true; scene.add(unrelatedHelper);
    const pass = new OutlinePass(new THREE.Vector2(128,128), scene, camera, [selected]);
    const rendered = [];
    const renderer = { autoClear: true, getClearColor: target => target.set(0), getClearAlpha: () => 1,
        setClearColor() {}, setRenderTarget() {}, clear() {}, state: { buffers: { stencil: { setTest() {} } } },
        render(target) {
            if (target !== scene) return;
            const meshes = []; scene.traverseVisible(object => { if (object.isMesh) meshes.push(object); });
            rendered.push(meshes);
        }
    };
    for (let i=0;i<2;i++) {
        pass.render(renderer, null, { texture: new THREE.Texture() }, 0, false);
        assert.deepEqual(rendered[i*2], [other], 'Helpers must not occlude the selection depth pass');
        assert.deepEqual(rendered[i*2+1], [selected], 'The outline must contain only actual object geometry');
        assert.equal(overlay.visible, true); assert.equal(unmarkedChild.visible, true);
        assert.equal(hiddenHelper.visible, false); assert.equal(unrelatedHelper.visible, true);
        assert.ok(overlay.children.every(child => child.visible));
    }
    pass.dispose();
});
