const TIME_EPSILON = 1e-7;

export function collectActionPlaybackRecordingChannels(availableChannels, visibleChannelNames = null) {
    return (availableChannels || []).filter((channel) => (
        channel?.isTransformChannel === true
        && (visibleChannelNames === null || visibleChannelNames.has(channel.name))
    ));
}

export function appendActionPlaybackSample(samples, time, entries) {
    if (!Array.isArray(samples) || !Number.isFinite(time)) return false;
    const sample = {
        time,
        entries: (entries || []).filter((entry) => entry?.name && Array.isArray(entry.values))
            .map((entry) => ({
                name: entry.name,
                type: entry.type,
                values: entry.values.slice()
            }))
    };
    const last = samples[samples.length - 1];
    if (last && Math.abs(last.time - time) <= TIME_EPSILON) samples[samples.length - 1] = sample;
    else samples.push(sample);
    return sample.entries.length > 0;
}

export function buildActionPlaybackRecordingTracks(samples) {
    const tracks = new Map();
    for (const sample of samples || []) {
        for (const entry of sample.entries || []) {
            if (!entry?.name || !Array.isArray(entry.values)) continue;
            let track = tracks.get(entry.name);
            if (!track) {
                track = { name: entry.name, type: entry.type, interpolation: 2301, times: [], values: [] };
                tracks.set(entry.name, track);
            }
            track.times.push(sample.time);
            track.values.push(...entry.values);
        }
    }
    return [...tracks.values()];
}

export class ActionPlaybackRecorder {
    constructor(channels) {
        this.channels = channels;
        this.samples = [];
        this.completedSamples = null;
    }

    capture(time) {
        return appendActionPlaybackSample(this.samples, time, this.channels.map((channel) => ({
            name: channel.name,
            type: channel.type,
            values: channel.read()
        })));
    }

    completeCycle(endTime, nextStartTime = null) {
        this.capture(endTime);
        this.completedSamples = this.samples;
        this.samples = [];
        if (nextStartTime != null) this.capture(nextStartTime);
    }
}
