import { normalizeActionClipData } from './ActionClipModel.js?v=20';
import {
    buildActionSourceBindingClip,
    calculateActionSourceDuration,
    evaluateActionSource
} from './ActionSourceModel.js?v=27';

export function bakeWidgetActionSource(source, options = {}) {
    const fps = Math.max(1, Math.min(240, Math.round(Number(options.fps) || Number(source?.fps) || 60)));
    const duration = Math.max(0, calculateActionSourceDuration(source));
    const frameCount = Math.ceil(duration * fps);
    const times = Array.from({ length: frameCount + 1 }, (_entry, index) => (
        index === frameCount ? duration : index / fps
    ));
    const channels = new Map((options.channels || []).map((channel) => [channel.name, channel]));
    const baseValues = options.baseValues instanceof Map ? options.baseValues : new Map();
    const samples = times.map((time) => evaluateActionSource(source, time, baseValues));
    const tracks = buildActionSourceBindingClip(source).tracks
        .filter((track) => channels.has(track.name))
        .map((track) => {
            const type = String(track.type || channels.get(track.name).type || 'number').toLowerCase();
            const discrete = type === 'bool' || type === 'boolean';
            const values = samples.map((frame) => {
                const sample = frame.get(track.name);
                const value = sample?.[0] ?? baseValues.get(track.name)?.[0] ?? 0;
                return discrete ? Boolean(value) : Number(value) || 0;
            });
            return {
                name: track.name,
                type,
                times: times.slice(),
                values,
                interpolation: discrete ? 2300 : 2301
            };
        });
    return normalizeActionClipData({
        name: String(options.name || source?.name || 'Widget Action'),
        duration,
        tracks
    });
}
