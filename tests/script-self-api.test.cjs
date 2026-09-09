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
    assert.match(compilerSource, /PYTHON_BUNDLE_FORMAT_VERSION\s*=\s*7/);
    assert.match(compilerSource, /entry\.get\('bundleVersion'\)\s*==\s*PYTHON_BUNDLE_FORMAT_VERSION/);
    assert.match(compilerSource, /_is_current_bundle_file\(output_path\)/);
    assert.match(compilerSource, /LEGACY_OWNER_PROXY_MARKERS/);
});

test('Python compiler repairs Transcrypt dictionary iterators before bundling', () => {
    const compilerSource = read('engine/editor/python_compiler.py');
    const repairBlock = compilerSource.match(
        /def repair_transcrypt_runtime_iterators\(source\):[\s\S]*?\n\ndef bundle_transcrypt_output/
    )?.[0] || '';
    const bundlerBlock = compilerSource.match(
        /def bundle_transcrypt_output\(output_dir, main_module_name\):[\s\S]*?\n\ndef _find_asset_entry/
    )?.[0] || '';

    assert.match(repairBlock, /return new __PyIterator__/);
    assert.match(repairBlock, /return new __JsIterator__/);
    assert.match(repairBlock, /this\.index < this\.iterable\.length/);
    assert.match(repairBlock, /value: this\.iterable \[this\.index\+\+\]/);
    assert.match(bundlerBlock, /source = repair_transcrypt_runtime_iterators\(source\)/);
});

test('Python compiler sanitizes runtime edge imports in local imported modules', () => {
    const compilerSource = read('engine/editor/python_compiler.py');
    const stagingBlock = compilerSource.match(
        /def stage_transcrypt_source_tree\(source, temp_dir, pragmas=''\):[\s\S]*?\n\ndef _python_version/
    )?.[0] || '';

    assert.match(stagingBlock, /scripts_root\.rglob\('\*'\)/);
    assert.match(stagingBlock, /strip_edge_type_imports\(candidate\.read_text/);
    assert.match(stagingBlock, /candidate\.suffix\.lower\(\) not in \{'\.py', '\.js'\}/);
    assert.match(compilerSource, /temp_source, staged_source_root = stage_transcrypt_source_tree/);
    assert.match(compilerSource, /'-xp',[\s\S]*?str\(staged_source_root\)/);
    assert.match(compilerSource, /source_hash = hash_transcrypt_source_tree\(source\)/);
});

test('editor compile routes reload the Python compiler implementation when it changes', () => {
    const serverSource = read('server.py');

    assert.match(serverSource, /from engine\.editor import python_compiler as _python_compiler_module/);
    assert.match(serverSource, /def _get_python_compiler_module\(\):/);
    assert.match(serverSource, /importlib\.reload\(_python_compiler_module\)/);
    assert.match(serverSource, /def compile_python_asset\(\*args, \*\*kwargs\):/);
    assert.match(serverSource, /def compile_project_python_assets\(\*args, \*\*kwargs\):/);
});

test('stubs and autocomplete advertise self as the script owner', () => {
    const pythonStub = read('Documentation/types/edge.pyi');
    const pythonBuiltinsStub = read('Documentation/types/edge_builtins.pyi');
    const javascriptStub = read('Documentation/types/edge.d.ts');
    const autocomplete = read('engine/editor/script/ScriptEditorAutocomplete.js');

    assert.match(pythonStub, /^self:\s*EdgeScriptOwner$/m);
    assert.match(pythonStub, /^EdgeScriptOwner\s*=\s*Union\[EdgeGameObject, EdgeWidgetScriptOwner\]$/m);
    assert.doesNotMatch(pythonStub, /^object:\s*EdgeGameObject$/m);
    assert.match(pythonBuiltinsStub, /^self:\s*EdgeScriptOwner$/m);
    assert.match(javascriptStub, /\bconst self:\s*EdgeScriptOwner;/);
    assert.match(javascriptStub, /type EdgeScriptOwner = EdgeGameObject \| EdgeWidgetScriptOwner;/);
    assert.doesNotMatch(javascriptStub, /\bconst (?:gameObject|owner):\s*EdgeGameObject;/);
    assert.match(autocomplete, /value:\s*'self'/);
    assert.doesNotMatch(autocomplete, /value:\s*'(?:gameObject|owner)'/);
});
