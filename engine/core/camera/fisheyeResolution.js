export const DEFAULT_FISHEYE_RESOLUTION = 512;
export const MIN_FISHEYE_RESOLUTION = 128;
export const MAX_FISHEYE_RESOLUTION = 2048;

export function normalizeFisheyeResolution(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return DEFAULT_FISHEYE_RESOLUTION;
    return Math.round(Math.min(MAX_FISHEYE_RESOLUTION, Math.max(MIN_FISHEYE_RESOLUTION, parsed)));
}
