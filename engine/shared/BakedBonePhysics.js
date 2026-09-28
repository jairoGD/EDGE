function readUserData(data) {
    const raw = data?.userData;
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (_error) { return {}; }
    }
    return raw && typeof raw === 'object' ? raw : {};
}

const RECORDED_RANGES_KEY = 'bakedBonePhysicsRanges';

export function readBakedBonePhysicsBones(data, time = null) {
    const names = new Set();
    const add = (source, sampleTime = time) => {
        const metadata = readUserData(source);
        const ranges = Array.isArray(metadata[RECORDED_RANGES_KEY])
            ? metadata[RECORDED_RANGES_KEY] : [];
        ranges.forEach((entry) => {
            const value = String(entry?.boneName || '').trim();
            const start = Math.max(0, Number(entry?.start) || 0);
            const end = entry?.end == null ? Infinity : Number(entry.end);
            if (sampleTime != null && (sampleTime < start - 1e-7 || sampleTime > end + 1e-7)) return;
            if (value) names.add(value);
        });
    };
    add(data);
    const layers = (Array.isArray(data?.layers) ? data.layers : [])
        .filter((layer) => layer?.muted !== true);
    const activeLayers = layers.some((layer) => layer.solo === true)
        ? layers.filter((layer) => layer.solo === true) : layers;
    activeLayers.forEach((layer) => {
        if (time == null || !Array.isArray(layer.blocks) || !layer.blocks.length) {
            add(layer.clip);
            return;
        }
        layer.blocks.forEach((block) => {
            if (block?.enabled === false || block?.type !== 'keyframes') return;
            const start = Math.max(0, Number(block.start) || 0);
            const scale = Math.max(0.0001, Number(block.timeScale) || 1);
            const sourceStart = Math.max(0, Number(block.sourceStart) || 0);
            const clipDuration = Math.max(0, Number(layer.clip?.duration) || 0);
            const automaticEnd = start + Math.max(0, clipDuration - sourceStart) / scale;
            const end = block.end == null ? automaticEnd : Math.max(start, Number(block.end) || 0);
            if (time < start - 1e-7 || time > end + 1e-7) return;
            add(layer.clip, sourceStart + (time - start) * scale);
        });
    });
    return names;
}

export function markBakedBonePhysicsBones(data, boneNames, startTime = 0, endTime = null) {
    if (!data) return;
    const metadata = { ...readUserData(data) };
    const start = Math.max(0, Number(startTime) || 0);
    const end = endTime == null ? null : Math.max(start, Number(endTime) || 0);
    const existing = Array.isArray(metadata[RECORDED_RANGES_KEY])
        ? metadata[RECORDED_RANGES_KEY] : [];
    metadata[RECORDED_RANGES_KEY] = [
        ...existing,
        ...[...new Set((boneNames || []).map((name) => String(name || '').trim()).filter(Boolean))]
            .map((boneName) => ({ boneName, start, end }))
    ];
    data.userData = JSON.stringify(metadata);
}
