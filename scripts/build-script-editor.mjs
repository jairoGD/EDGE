import { build } from 'esbuild';
import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'engine/vendor/monaco');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const sharedBuildOptions = {
    bundle: true,
    format: 'esm',
    minify: true,
    sourcemap: false,
    assetNames: 'assets/[name]-[hash]',
    loader: { '.ttf': 'file' },
    logLevel: 'info'
};
await build({
    ...sharedBuildOptions,
    entryPoints: [resolve(root, 'scripts/monaco-entry.mjs')],
    outfile: resolve(output, 'monaco.js')
});
for (const [name, source] of [
    ['editor.worker', 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js'],
    ['ts.worker', 'node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js']
]) {
    await build({ ...sharedBuildOptions, entryPoints: [resolve(root, source)],
        outfile: resolve(output, `${name}.js`) });
}

await copyFile(resolve(root, 'node_modules/monaco-editor/LICENSE'), resolve(output, 'LICENSE.txt'));
await copyFile(resolve(root, 'node_modules/monaco-editor/ThirdPartyNotices.txt'), resolve(output, 'ThirdPartyNotices.txt'));

const pyrightOutput = resolve(root, 'engine/vendor/pyright');
await mkdir(pyrightOutput, { recursive: true });
await cp(resolve(root, 'node_modules/pyright/dist'), resolve(pyrightOutput, 'dist'), {
    recursive: true,
    filter: (path) => !path.endsWith('.map')
});
await copyFile(resolve(root, 'node_modules/pyright/LICENSE.txt'), resolve(pyrightOutput, 'LICENSE.txt'));
await writeFile(resolve(pyrightOutput, 'langserver.cjs'),
    "global.__rootDirectory = __dirname + '/dist/';\nrequire('./dist/pyright-langserver');\n");
