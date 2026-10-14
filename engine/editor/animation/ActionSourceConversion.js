import { cloneActionClipData } from './ActionClipModel.js?v=20';
import { normalizeActionSourceData } from './ActionSourceModel.js?v=27';

export function createActionSourceFromClip(clip, options = {}) {
    if (!clip || !Array.isArray(clip.tracks)) throw new Error('Open a valid .action before converting it.');
    const name = String(options.name || clip.name || 'Action Source');
    const fps = Number(options.fps) || 60;
    const copiedClip = cloneActionClipData(clip);
    const lastKeyTime = copiedClip.tracks.reduce((end, track) => (
        (track.times || []).reduce((trackEnd, time) => Math.max(trackEnd, Number(time) || 0), end)
    ), 0);
    const explicitDuration = Number(copiedClip.duration) || 0;
    return normalizeActionSourceData({
        name,
        fps,
        layers: [{
            name: 'Base Layer',
            blendMode: 'override',
            clip: copiedClip,
            blocks: [{
                name: 'Base Layer Keys',
                type: 'keyframes',
                start: 0,
                end: explicitDuration > lastKeyTime ? explicitDuration : null,
                sourceStart: 0,
                timeScale: 1,
                enabled: true
            }]
        }]
    });
}

export async function findAvailableActionSourcePath(actionPath, fetchRef) {
    const normalizedPath = String(actionPath || '').replace(/\\/g, '/');
    if (!/\.action$/i.test(normalizedPath)) throw new Error('Open a .action before converting it.');
    const stem = normalizedPath.slice(0, -'.action'.length);
    for (let index = 0; index <= 9999; index += 1) {
        const suffix = index ? `.${String(index).padStart(3, '0')}` : '';
        const path = `${stem}${suffix}.actionsrc`;
        const response = await fetchRef(`/fs/read?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
        if (response.status === 404) return path;
        if (!response.ok) throw new Error(`Could not check the Action Source name (${response.status}).`);
    }
    throw new Error('No free Action Source name is available.');
}
