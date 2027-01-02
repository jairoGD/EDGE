import { normalizeActionSourceData } from './ActionSourceModel.js?v=32';
import { bakeActionSourceForTarget } from './ActionSourceConstraintExport.js?v=1';

const normalizePath = (path) => String(path || '').replace(/\\/g, '/').replace(/\/+$/, '');
const pathKey = (path) => normalizePath(path).toLowerCase();
const filename = (path) => normalizePath(path).split('/').pop();

async function readAsset(fetchRef, path) {
    const response = await fetchRef(`/fs/read?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Could not read ${filename(path)} (${response.status}).`);
    return JSON.parse(await response.text());
}

function readUserData(action) {
    try {
        const data = typeof action?.userData === 'string' ? JSON.parse(action.userData) : action?.userData;
        return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
        return {};
    }
}

function getTargetContext(windowRef, sourcePath, outputPath, link, entry, projectRoot) {
    const engine = windowRef.engineRef || windowRef.logic?.engine;
    const sceneBindings = [...(windowRef.__actionEditorSceneAnimationService?.bindings?.values() || [])];
    const owners = engine?.getAllGameObjects?.({ includeRemoved: false });
    const isCurrentTarget = (context) => context?.descriptor && (
        context.descriptor.kind === 'widget' || !owners || owners.includes(context.descriptor.object)
    );
    const bound = entry?.bakeContext;
    const sourceRelative = pathKey(sourcePath).slice(pathKey(projectRoot).length + 1);
    const targetKey = pathKey(link?.source) === sourceRelative ? link?.target : '';
    if (isCurrentTarget(bound) && (!targetKey || bound.descriptor.key === targetKey)) return bound;
    const binding = targetKey
        ? sceneBindings.find((candidate) => candidate.descriptor.key === targetKey)
        : sceneBindings.find((candidate) => pathKey(candidate.path) === pathKey(sourcePath))
            || sceneBindings.find((candidate) => pathKey(candidate.path) === pathKey(outputPath));
    if (isCurrentTarget(binding)) return binding;
    if (!targetKey?.startsWith('object:')) return null;
    const object = owners?.find((candidate) => [candidate.uuid, candidate.id, candidate.mesh?.uuid]
        .some((id) => id != null && String(id) === targetKey.slice(7)));
    if (!object) return null;
    return {
        descriptor: {
            kind: 'object',
            key: targetKey,
            object,
            getEditorIKHandles: () => windowRef.getEditorIKAnimationObjectsForOwner?.(object) || []
        }
    };
}

export async function saveBakedAction(options) {
    const { windowRef, fetchRef, source, sourcePath, outputPath, context, fps } = options;
    const existing = options.existing === undefined ? await readAsset(fetchRef, outputPath) : options.existing;
    if (options.existingOnly && !existing) return null;
    const clip = bakeActionSourceForTarget(source, context, {
        name: filename(outputPath).replace(/\.action$/i, ''),
        fps: fps ?? windowRef.__edgeActionEditorGlobalTimeline?.fps,
        windowRef
    });
    if (context.descriptor.kind === 'widget' && !clip.tracks.length) {
        throw new Error('The Action Source has no widget channels to bake.');
    }
    const projectRoot = normalizePath(options.projectRoot);
    if (existing?.uuid) clip.uuid = existing.uuid;
    clip.userData = JSON.stringify({
        ...readUserData(existing),
        edgeActionSource: {
            source: normalizePath(sourcePath).slice(projectRoot.length + 1),
            target: context.descriptor.key
        }
    });
    windowRef.__projectAssetHotReloadController?.markInternalAssetSave?.(outputPath);
    const response = await fetchRef('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: outputPath, content: `${JSON.stringify(clip, null, 2)}\n` })
    });
    if (!response.ok) throw new Error(await response.text() || `Could not save ${filename(outputPath)} (${response.status}).`);
    const preloader = windowRef.engineRef?.preloader || windowRef.logic?.engine?.preloader;
    preloader?.invalidateAsset?.(outputPath, { clearPending: true });
    if (typeof windowRef.CustomEvent === 'function') {
        windowRef.dispatchEvent?.(new windowRef.CustomEvent('edge-action-asset-changed', { detail: { path: outputPath } }));
    }
    return clip;
}

export async function refreshMatchingSourceActions(windowRef, fetchRef, entries, options = {}) {
    const projectRoot = normalizePath(options.projectRoot || windowRef?.projectRoot || windowRef?.engineRef?.projectRoot);
    const includeProject = options.includeProject === true && !!windowRef?.__actionEditorSceneAnimationService;
    if (!projectRoot || (!entries.length && !includeProject)) return { failed: [], updated: [] };
    const response = await fetchRef(`/fs/search?query=.action&root=${encodeURIComponent(projectRoot)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not look up matching Actions (${response.status}).`);
    const paths = ((await response.json()).items || []).map((item) => normalizePath(item.path));
    const sourcePaths = paths.filter((path) => /\.actionsrc$/i.test(path));
    const relativeKey = (path) => pathKey(path).slice(pathKey(projectRoot).length + 1);
    const knownSources = new Set(sourcePaths.map(relativeKey));
    const outputs = new Map();
    for (const path of paths.filter((path) => /\.action$/i.test(path))) {
        const key = filename(path).toLowerCase();
        if (!outputs.has(key)) outputs.set(key, []);
        outputs.get(key).push(path);
    }
    const sources = new Map(entries.map((entry) => [pathKey(entry.path), entry]));
    if (includeProject) {
        for (const path of sourcePaths) {
            if (!sources.has(pathKey(path))) sources.set(pathKey(path), { path });
        }
    }
    const failed = [];
    const updated = [];
    const excluded = new Set((options.excludedPaths || []).map(pathKey));
    for (const entry of sources.values()) {
        const sourcePath = entry.path;
        if (excluded.has(pathKey(sourcePath))) continue;
        const siblingPath = sourcePath.replace(/\.actionsrc$/i, '.action');
        const candidates = outputs.get(filename(siblingPath).toLowerCase()) || [];
        if (!candidates.length) continue;
        try {
            const linked = [];
            const unlinked = [];
            for (const path of candidates) {
                const existing = await readAsset(fetchRef, path);
                if (!existing) continue;
                const link = readUserData(existing).edgeActionSource;
                const linkedSource = pathKey(link?.source);
                if (linkedSource === relativeKey(sourcePath)) linked.push({ path, existing, link });
                else if (!knownSources.has(linkedSource)) unlinked.push({ path, existing });
            }
            const matching = linked.find(({ path }) => pathKey(path) === pathKey(siblingPath))
                || linked[0]
                || unlinked.find(({ path }) => pathKey(path) === pathKey(siblingPath))
                || (unlinked.length === 1 ? unlinked[0] : null);
            if (!matching) continue;
            const context = getTargetContext(windowRef, sourcePath, matching.path, matching.link, entry, projectRoot);
            if (!context) {
                if (options.requireTarget) throw new Error(`Open the animated rig to update ${filename(matching.path)}.`);
                continue;
            }
            const source = entry.source || await readAsset(fetchRef, sourcePath);
            if (!source) continue;
            await saveBakedAction({
                windowRef, fetchRef, projectRoot, sourcePath, context,
                source: normalizeActionSourceData(source),
                outputPath: matching.path,
                existing: matching.existing,
                existingOnly: true
            });
            updated.push(matching.path);
        } catch (error) {
            failed.push({ entry, error });
        }
    }
    return { failed, updated };
}
