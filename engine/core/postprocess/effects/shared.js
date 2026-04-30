export function toFiniteNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

export function clampNumber(value, fallback, min = -Infinity, max = Infinity) {
    const n = toFiniteNumber(value, fallback);
    return Math.min(max, Math.max(min, n));
}

export function normalizeString(value, fallback = '') {
    if (value == null) return fallback;
    const str = String(value);
    return str.trim();
}

export function normalizeBoolean(value, fallback = false) {
    if (value === undefined) return !!fallback;
    return !!value;
}
