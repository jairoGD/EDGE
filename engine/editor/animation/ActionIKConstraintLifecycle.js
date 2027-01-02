import { ActionEditorAssociationStore } from './ActionEditorAssociationStore.js?v=5';
import { getActionEditorWorkingSet } from './ActionEditorWorkingSet.js?v=2';
import { ActionSourceModel } from './ActionSourceModel.js?v=32';

const pendingByPath = new Map();

export async function removeDeletedIKConstraintTracks(owner, boneName, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const fetchRef = options.fetchRef || windowRef?.fetch?.bind(windowRef);
    const projectRoot = options.projectRoot || windowRef?.projectRoot || windowRef?.engineRef?.projectRoot || '';
    const ownerId = String(owner?.uuid || owner?.id || '');
    const name = String(boneName || '').trim();
    if (!ownerId || !name || !projectRoot || typeof fetchRef !== 'function') return false;

    const associations = new ActionEditorAssociationStore({
        fetch: fetchRef,
        getProjectRoot: () => projectRoot
    });
    await associations.ensureLoaded();
    const actionPath = associations.get(ownerId);
    if (!/\.actionsrc$/i.test(actionPath)) return false;
    const pathKey = actionPath.toLowerCase();
    const previous = pendingByPath.get(pathKey) || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
        const workingSet = getActionEditorWorkingSet(windowRef);
        let entry = workingSet.get(actionPath);
        if (!entry) {
            const response = await fetchRef(`/fs/read?path=${encodeURIComponent(actionPath)}`, { cache: 'no-store' });
            if (!response.ok) throw new Error(`Could not read Action Source (${response.status}).`);
            const model = new ActionSourceModel(JSON.parse(await response.text()));
            entry = workingSet.set(actionPath, model, { sourceFile: true });
        }
        if (entry?.sourceFile !== true || typeof entry.model?.removeIKTracks !== 'function') return false;
        if (!entry.model.removeIKTracks(name)) return false;

        if (!entry.bakeContext && owner.mesh) {
            entry.bakeContext = { descriptor: { kind: 'object', key: `object:${ownerId}`, object: owner } };
        }
        await workingSet.save(actionPath, fetchRef);
        windowRef?.engineRef?.preloader?.invalidateAsset?.(actionPath, { clearPending: true });
        windowRef?.dispatchEvent?.(new CustomEvent('edge-ik-action-tracks-removed', {
            detail: { actionPath, ownerId, boneName: name }
        }));
        await windowRef?.__actionEditorSceneAnimationService?.refresh?.({ force: true });
        return true;
    });
    pendingByPath.set(pathKey, task);
    try {
        return await task;
    } finally {
        if (pendingByPath.get(pathKey) === task) pendingByPath.delete(pathKey);
    }
}
