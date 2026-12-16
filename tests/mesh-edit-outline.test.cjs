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
        for (const match of [...source.matchAll(/^import\s+(?:\{[^}]*\}|[^;\r\n]+)\s+from '(\.[^']+|three\/addons\/[^']+)';/gm)]) {
            const specifier = match[1].split('?')[0];
            const dependency = specifier.startsWith('three/addons/')
                ? path.join(root, 'engine', specifier.slice('three/'.length))
                : path.resolve(path.dirname(file), specifier);
            source = source.replace(match[0], match[0].replace(`'${match[1]}'`, `'${await load(dependency)}'`));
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

test('editor selection outline uses one half-size mask and samples existing scene depth', async () => {
    const { THREE, EditorSelectionPixelOutline } = await loadModule(
        'engine/editor/selection/EditorSelectionPixelOutline.js'
    );
    const outline = new EditorSelectionPixelOutline();
    const beauty = new THREE.WebGLRenderTarget(97, 65);
    beauty.depthTexture = new THREE.DepthTexture(97, 65, THREE.UnsignedIntType);
    const source = new THREE.MeshStandardMaterial({ alphaTest: 0.5 });
    const targets = [];
    const clears = [];
    const renderer = {
        setRenderTarget: (target) => targets.push(target),
        setClearColor() {}, getClearColor: (color) => color.set(0),
        getClearAlpha: () => 1, clear: (...buffers) => clears.push(buffers),
        setEditorSelectionMask(mask) { this.selectionMask = mask; }
    };
    const color = [1, 0.2, 0.4, 0.3];
    outline.begin(renderer, {}, {}, color);
    let draws = 0;
    const draw = (materialFor) => {
        draws++;
        const maskMaterial = materialFor(source);
        assert.equal(maskMaterial.alphaTest, 0.5);
        const shader = { uniforms: {}, fragmentShader: '#include <logdepthbuf_fragment>' };
        maskMaterial.onBeforeCompile(shader);
        assert.equal(shader.uniforms.edgeSceneDepth.value, beauty.depthTexture);
        assert.match(shader.fragmentShader, /depthAtPixel = selectionDepth \+ dot\( depthSlope, offset \)/);
        assert.match(shader.fragmentShader, /coverage\[ i \] = step\( depthAtPixel, sceneDepth \+ tolerance \)/);
        assert.equal(maskMaterial.blendEquation, THREE.MaxEquation);
    };
    renderer.selectionMask.capture(beauty, draw);
    renderer.selectionMask.capture(beauty, draw);
    assert.equal(draws, 1);
    assert.equal(outline.mask.width, 49);
    assert.equal(outline.mask.height, 33);
    assert.equal(outline.mask.depthBuffer, false);
    assert.equal(outline.mask.texture.minFilter, THREE.NearestFilter);
    assert.equal(outline.mask.texture.format, THREE.RGBAFormat);
    assert.deepEqual(outline.outputPass.uniforms.edgeSceneSize.value.toArray(), [97, 65]);
    assert.deepEqual(targets, [outline.mask, beauty]);
    assert.deepEqual(clears, [[true, false, false]]);
    assert.deepEqual(outline.outputPass.uniforms.edgeOutlineColor.value.toArray(), color.slice(0, 3));
    assert.match(outline.outputPass.material.fragmentShader, /gl_FragColor = vec4\( edgeOutlineColor, 1\.0 \)/);
    outline.end(renderer);
    assert.equal(renderer.selectionMask, null);
    assert.equal(outline.outputPass.uniforms.edgeMaskEnabled.value, false);
    source.dispose();
    beauty.dispose();
    outline.mask.dispose();
    outline.outputPass.dispose();
});
