const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const addonRoot = path.join(root, 'engine/addons');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('editor, game, and export import maps resolve Three.js addons locally', () => {
    for (const file of ['index.html', 'game.html', 'engine/editor/project/ProjectWorkflowBootstrapController.js']) {
        const source = read(file);
        assert.match(source, /"three\/addons\/": "\.\/engine\/addons\/"/, file);
        assert.doesNotMatch(source, /(?:unpkg\.com|cdn\.jsdelivr\.net)\/three/, file);
    }
});

test('every referenced Three.js addon and its module imports are bundled', () => {
    const entryPoints = [
        'engine/core/Engine.js',
        'engine/core/Text3D.js',
        'engine/core/GUI3DViewerService.js',
        'engine/editor/gizmos/TransformGizmoController.js',
        'engine/editor/objects/GeometryExportController.js',
        'engine/editor/app/EditorOrchestratorController.js'
    ];
    const addonSpecifiers = /['"]three\/addons\/([^'"\s]+)['"]/g;
    const moduleSpecifiers = /\b(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g;
    const visited = new Set();

    function checkAddon(file) {
        assert.ok(file.startsWith(addonRoot + path.sep), `Addon must remain under engine/addons: ${file}`);
        assert.ok(fs.existsSync(file), `Missing local addon: ${path.relative(root, file)}`);
        if (visited.has(file)) return;
        visited.add(file);
        const source = fs.readFileSync(file, 'utf8');
        const importStatements = [...source.matchAll(/^import\b[\s\S]*?;/gm)].map(([statement]) => statement).join('\n');
        for (const [, specifier] of importStatements.matchAll(moduleSpecifiers)) {
            assert.doesNotMatch(specifier, /^https?:\/\//, `Remote import in ${file}`);
            if (specifier.startsWith('.')) checkAddon(path.resolve(path.dirname(file), specifier));
            else assert.equal(specifier, 'three', `Unexpected bare import in ${file}: ${specifier}`);
        }
    }

    for (const entryPoint of entryPoints) {
        for (const [, specifier] of read(entryPoint).matchAll(addonSpecifiers)) {
            checkAddon(path.join(addonRoot, specifier));
        }
    }
    assert.ok(visited.size > 10, 'Expected to audit the editor and runtime addon graph');
});
