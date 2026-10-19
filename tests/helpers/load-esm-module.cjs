const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function stripQueryAndHash(specifier) {
    return String(specifier || '').split(/[?#]/)[0];
}

async function rewriteLocalImportsToDataUrls(source, absolutePath, moduleUrlPromiseCache) {
    const fromImportRegex = /import\s+[\s\S]*?\s+from\s+(['"])([^'"]+)\1\s*;?/g;
    const sideEffectImportRegex = /(^|\n)(\s*import\s+)(['"])([^'"]+)\3(\s*;?)/g;

    const rewriteSpecifier = async (specifier) => {
        if (!specifier.startsWith('.')) return specifier;
        const cleanRelativePath = stripQueryAndHash(specifier);
        const dependencyAbsolutePath = path.resolve(path.dirname(absolutePath), cleanRelativePath);
        return buildModuleDataUrl(dependencyAbsolutePath, moduleUrlPromiseCache);
    };

    let output = '';
    let cursor = 0;
    for (const match of source.matchAll(fromImportRegex)) {
        const start = match.index;
        const end = start + match[0].length;
        const statement = match[0];
        const specifier = match[2];
        const rewrittenSpecifier = await rewriteSpecifier(specifier);
        const rewrittenStatement = rewrittenSpecifier === specifier
            ? statement
            : statement.replace(specifier, rewrittenSpecifier);
        output += source.slice(cursor, start) + rewrittenStatement;
        cursor = end;
    }
    output += source.slice(cursor);

    source = output;
    output = '';
    cursor = 0;
    for (const match of source.matchAll(sideEffectImportRegex)) {
        const start = match.index;
        const end = start + match[0].length;
        const statement = match[0];
        const specifier = match[4];
        const rewrittenSpecifier = await rewriteSpecifier(specifier);
        const rewrittenStatement = rewrittenSpecifier === specifier
            ? statement
            : statement.replace(specifier, rewrittenSpecifier);
        output += source.slice(cursor, start) + rewrittenStatement;
        cursor = end;
    }
    output += source.slice(cursor);
    return output;
}

function buildModuleDataUrl(absolutePath, moduleUrlPromiseCache) {
    const normalizedAbsolutePath = path.normalize(absolutePath);
    if (moduleUrlPromiseCache.has(normalizedAbsolutePath)) {
        return moduleUrlPromiseCache.get(normalizedAbsolutePath);
    }

    const promise = (async () => {
        const source = await fs.readFile(normalizedAbsolutePath, 'utf8');
        const rewrittenSource = await rewriteLocalImportsToDataUrls(source, normalizedAbsolutePath, moduleUrlPromiseCache);
        const sourceUrl = pathToFileURL(normalizedAbsolutePath).href;
        const moduleSource = `${rewrittenSource}\n//# sourceURL=${sourceUrl}`;
        return `data:text/javascript;base64,${Buffer.from(moduleSource, 'utf8').toString('base64')}`;
    })();

    moduleUrlPromiseCache.set(normalizedAbsolutePath, promise);
    return promise;
}

async function loadEsmModuleFromRepo(relativePath) {
    const absolutePath = path.resolve(REPO_ROOT, relativePath);
    const moduleUrlPromiseCache = new Map();
    const moduleUrl = await buildModuleDataUrl(absolutePath, moduleUrlPromiseCache);
    return import(moduleUrl);
}

async function loadEsmModulesFromRepo(relativePaths) {
    const moduleUrlPromiseCache = new Map();
    return Promise.all(relativePaths.map(async (relativePath) => {
        const absolutePath = path.resolve(REPO_ROOT, relativePath);
        return import(await buildModuleDataUrl(absolutePath, moduleUrlPromiseCache));
    }));
}

module.exports = {
    loadEsmModuleFromRepo,
    loadEsmModulesFromRepo
};
