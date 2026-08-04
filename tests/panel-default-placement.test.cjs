const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('Panel default placements keep internal editors beside their related workspace', () => {
    const source = read('engine/editor/ui/PanelManager.js');

    assert.match(source, /export const PANEL_DEFAULT_OPEN_PLACEMENTS/);
    assert.match(source, /actioneditor:[\s\S]*?tabTarget: 'files'[\s\S]*?zone: 'workspace-bottom'/);
    assert.match(source, /debug:[\s\S]*?tabTarget: 'viewport'/);
    assert.match(source, /targetType: 'outliner'[\s\S]*?zone: 'right'/);
});

test('LayoutManager applies modular default placement while allowing explicit opt-out', () => {
    const source = read('engine/editor/ui/PanelManager.js');

    assert.match(source, /getDefaultOpenPlacement\(type, options = \{\}\)/);
    assert.match(source, /options\?\.defaultPlacement === false/);
    assert.match(source, /placePanelByDefault\(panel, type, options = \{\}\)/);
    assert.match(source, /tabTarget\.parent instanceof TabGroup \? tabTarget\.parent : tabTarget/);
    assert.match(source, /this\.placePanelByDefault\(newPanel, type, options\)/);
});
