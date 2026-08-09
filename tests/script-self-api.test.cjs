const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('script runtime exposes self without legacy owner globals', () => {
    const engineSource = read('engine/core/Engine.js');
    const helperBlock = engineSource.match(/_createScriptScopeHelpers\(gameObject, script\) \{[\s\S]*?\n    \}/)?.[0] || '';

    assert.match(helperBlock, /\bself:\s*gameObject\b/);
    assert.doesNotMatch(helperBlock, /\bowner:\s*gameObject\b/);
    assert.doesNotMatch(engineSource, /\bgameObject:\s*gameObject\b/);
    assert.match(engineSource, /new Function\(\s*'logic',\s*'scriptOwner',\s*'call'/);
});

test('Python compiler does not replace Transcrypt object with the script owner', () => {
    const compilerSource = read('engine/editor/python_compiler.py');
    const bundlerBlock = compilerSource.match(
        /def bundle_transcrypt_output\(output_dir, main_module_name\):[\s\S]*?\n\ndef _find_asset_entry/
    )?.[0] || '';

    assert.doesNotMatch(bundlerBlock, /__edgeScriptObject/);
    assert.doesNotMatch(bundlerBlock, /Object\.defineProperty\(__edgeScriptObject/);
    assert.match(compilerSource, /PYTHON_BUNDLE_FORMAT_VERSION\s*=\s*4/);
    assert.match(compilerSource, /entry\.get\('bundleVersion'\)\s*==\s*PYTHON_BUNDLE_FORMAT_VERSION/);
    assert.match(compilerSource, /_is_current_bundle_file\(output_path\)/);
    assert.match(compilerSource, /LEGACY_OWNER_PROXY_MARKERS/);
});

test('stubs and autocomplete advertise self as the script owner', () => {
    const pythonStub = read('Documentation/types/edge.pyi');
    const pythonBuiltinsStub = read('Documentation/types/edge_builtins.pyi');
    const javascriptStub = read('Documentation/types/edge.d.ts');
    const autocomplete = read('engine/editor/script/ScriptEditorAutocomplete.js');

    assert.match(pythonStub, /^self:\s*EdgeGameObject$/m);
    assert.doesNotMatch(pythonStub, /^object:\s*EdgeGameObject$/m);
    assert.match(pythonBuiltinsStub, /^self:\s*EdgeGameObject$/m);
    assert.match(javascriptStub, /\bconst self:\s*EdgeGameObject;/);
    assert.doesNotMatch(javascriptStub, /\bconst (?:gameObject|owner):\s*EdgeGameObject;/);
    assert.match(autocomplete, /value:\s*'self'/);
    assert.doesNotMatch(autocomplete, /value:\s*'(?:gameObject|owner)'/);
});
