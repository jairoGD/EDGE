export const DEFAULT_LOADING_SCREEN_SETTINGS = Object.freeze({
    backgroundColor: '#000000',
    backgroundImage: '',
    backgroundFit: 'cover',
    backgroundX: 50,
    backgroundY: 50,
    backgroundWidth: 1280,
    backgroundHeight: 720,
    barType: 'bar',
    barWidth: 94,
    barHeight: 4,
    barX: 50,
    barY: 90,
    barTrackColor: '#505050',
    barFillColor: '#ffffff',
    textColor: '#ffffff',
    textSize: 16
});

const clampNumber = (value, fallback, min, max) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
};

const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || ''))
    ? String(value).toLowerCase()
    : fallback;

export function normalizeLoadingScreenSettings(value = {}) {
    const source = value && typeof value === 'object' ? value : {};
    const defaults = DEFAULT_LOADING_SCREEN_SETTINGS;
    const fit = ['cover', 'contain', 'stretch', 'custom'].includes(source.backgroundFit)
        ? source.backgroundFit : defaults.backgroundFit;
    const type = ['bar', 'bar-percent', 'percent', 'none'].includes(source.barType)
        ? source.barType : defaults.barType;
    const image = String(source.backgroundImage || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    return {
        backgroundColor: color(source.backgroundColor, defaults.backgroundColor),
        backgroundImage: image.startsWith('textures/') && !image.includes('..') ? image : '',
        backgroundFit: fit,
        backgroundX: clampNumber(source.backgroundX, defaults.backgroundX, 0, 100),
        backgroundY: clampNumber(source.backgroundY, defaults.backgroundY, 0, 100),
        backgroundWidth: clampNumber(source.backgroundWidth, defaults.backgroundWidth, 1, 8192),
        backgroundHeight: clampNumber(source.backgroundHeight, defaults.backgroundHeight, 1, 8192),
        barType: type,
        barWidth: clampNumber(source.barWidth, defaults.barWidth, 1, 100),
        barHeight: clampNumber(source.barHeight, defaults.barHeight, 1, 80),
        barX: clampNumber(source.barX, defaults.barX, 0, 100),
        barY: clampNumber(source.barY, defaults.barY, 0, 100),
        barTrackColor: color(source.barTrackColor, defaults.barTrackColor),
        barFillColor: color(source.barFillColor, defaults.barFillColor),
        textColor: color(source.textColor, defaults.textColor),
        textSize: clampNumber(source.textSize, defaults.textSize, 8, 96)
    };
}
