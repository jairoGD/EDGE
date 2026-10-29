export const DIRECTIONAL_SHADOW_RESOLUTIONS = [512, 1024, 2048, 4096, 8192];
export const MAX_DIRECTIONAL_SHADOW_RESOLUTION = 16384;

export function normalizeDirectionalShadowResolution(value) {
    const number = Number(value);
    return Math.min(MAX_DIRECTIONAL_SHADOW_RESOLUTION, Math.max(256, Math.floor(Number.isFinite(number) ? number : 2048)));
}

export function getDirectionalCascadeResolution(base, scale, index, gpuLimit = MAX_DIRECTIONAL_SHADOW_RESOLUTION) {
    const limit = Math.min(MAX_DIRECTIONAL_SHADOW_RESOLUTION, Math.max(1, Math.floor(Number(gpuLimit) || MAX_DIRECTIONAL_SHADOW_RESOLUTION)));
    const baseResolution = Math.min(limit, normalizeDirectionalShadowResolution(base));
    return Math.min(limit, Math.max(256, Math.floor(baseResolution * Math.pow(scale, index))));
}
