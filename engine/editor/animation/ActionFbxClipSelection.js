import { ActionClipModel, calculateActionDuration } from './ActionClipModel.js?v=20';
import { ActionSourceModel, buildActionSourceBindingClip, isActionSourceData } from './ActionSourceModel.js?v=32';
import { buildActionTargetChannels, validateActionTargetCompatibility } from './ActionTargetBinding.js?v=23';
import { calculateActionFbxContentEnd } from './ActionFbxExport.js?v=10';

const normalizePath = (value) => String(value || '').replace(/\\/g, '/');
const filename = (path) => normalizePath(path).split('/').pop();

export async function loadActionFbxClip({ path, currentPath = '', currentDocument = null,
    currentSourceFile = false, currentFps = 60, workingSet = null, boundTarget, fetchRef = fetch }) {
    const normalized = normalizePath(path);
    if (!/\.(?:action|actionsrc)$/i.test(normalized)) throw new Error('Choose a .action or .actionsrc file.');
    const isCurrent = normalized.toLowerCase() === normalizePath(currentPath).toLowerCase();
    let documentData;
    let sourceFile;
    if (isCurrent) {
        sourceFile = currentSourceFile;
        documentData = currentDocument;
    } else {
        const working = workingSet?.get?.(normalized);
        if (working?.model?.document) {
            sourceFile = working.sourceFile;
            documentData = sourceFile ? working.model.sourceDocument : working.model.document;
        } else {
            const response = await fetchRef(`/fs/read?path=${encodeURIComponent(normalized)}`, { cache: 'no-store' });
            if (!response.ok) throw new Error(`Could not read ${filename(normalized)}.`);
            const raw = JSON.parse(await response.text());
            sourceFile = /\.actionsrc$/i.test(normalized) || isActionSourceData(raw);
            documentData = sourceFile ? new ActionSourceModel(raw).sourceDocument : new ActionClipModel(raw).document;
        }
    }
    if (!documentData) throw new Error(`${filename(normalized)} is not a valid animation.`);
    const bindingClip = sourceFile ? buildActionSourceBindingClip(documentData) : documentData;
    const compatibility = validateActionTargetCompatibility(bindingClip, boundTarget);
    if ((bindingClip.tracks || []).length > 0) {
        const trackNames = new Set((bindingClip.tracks || []).map((track) => track.name));
        const hasBoundBoneTrack = buildActionTargetChannels(boundTarget, bindingClip).some((channel) =>
            trackNames.has(channel.name)
            && (channel.transformTarget?.isBone === true || channel.transformTarget?.type === 'Bone'));
        if (!hasBoundBoneTrack) {
            throw new Error(`${filename(normalized)} is incompatible with this skeleton: no matching bone tracks (${compatibility.missingTracks.slice(0, 3).join(', ')}).`);
        }
    }
    return {
        path: normalized,
        name: filename(normalized).replace(/\.(?:actionsrc|action)$/i, ''),
        sourceFile,
        documentData,
        bindingClip,
        duration: sourceFile ? calculateActionFbxContentEnd(documentData)
            : Math.max(Number(documentData.duration) || 0, calculateActionDuration(documentData)),
        fps: isCurrent ? Number(currentFps) || Number(documentData.fps) || 60
            : Number(documentData.fps) || 60
    };
}
