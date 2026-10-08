import { normalizeLoadingScreenSettings } from '../../shared/LoadingScreenSettings.js?v=1';

const FIELDS = {
    backgroundColor: 'gc-loading-background-color',
    backgroundImage: 'gc-loading-background-image',
    backgroundFit: 'gc-loading-background-fit',
    backgroundX: 'gc-loading-background-x',
    backgroundY: 'gc-loading-background-y',
    backgroundWidth: 'gc-loading-background-width',
    backgroundHeight: 'gc-loading-background-height',
    barType: 'gc-loading-bar-type',
    barWidth: 'gc-loading-bar-width',
    barHeight: 'gc-loading-bar-height',
    barX: 'gc-loading-bar-x',
    barY: 'gc-loading-bar-y',
    barTrackColor: 'gc-loading-track-color',
    barFillColor: 'gc-loading-fill-color',
    textColor: 'gc-loading-text-color',
    textSize: 'gc-loading-text-size'
};

export function readGameControllerLoadingScreen(panel) {
    const values = {};
    Object.entries(FIELDS).forEach(([key, id]) => {
        const field = panel?.querySelector(`#${id}`);
        if (field) values[key] = field.value;
    });
    return normalizeLoadingScreenSettings(values);
}

export function applyGameControllerLoadingScreen(panel, settings) {
    const normalized = normalizeLoadingScreenSettings(settings);
    Object.entries(FIELDS).forEach(([key, id]) => {
        const field = panel?.querySelector(`#${id}`);
        if (field) field.value = String(normalized[key]);
    });
    const customFields = panel?.querySelector('#gc-loading-custom-size');
    if (customFields) customFields.hidden = normalized.backgroundFit !== 'custom';
    const barFields = panel?.querySelector('#gc-loading-bar-fields');
    if (barFields) barFields.hidden = normalized.barType === 'none';
    const trackFields = panel?.querySelector('#gc-loading-track-fields');
    if (trackFields) trackFields.hidden = normalized.barType === 'none' || normalized.barType === 'percent';
    const textFields = panel?.querySelector('#gc-loading-text-fields');
    if (textFields) textFields.hidden = normalized.barType === 'none' || normalized.barType === 'bar';
}

export function installGameControllerLoadingScreenUI(documentRef, options = {}) {
    documentRef.addEventListener('click', (event) => {
        const button = event.target?.closest?.('#gc-loading-browse-background');
        if (!button) return;
        const projectRoot = String(options.getProjectRoot?.() || '').replace(/\\/g, '/').replace(/\/$/, '');
        if (!projectRoot) return;
        const texturesRoot = `${projectRoot}/textures`;
        options.showPicker?.('Select Loading Screen Background', texturesRoot, (pickedPath) => {
            if (!pickedPath) return;
            const normalized = String(options.normalizePath?.(pickedPath) || pickedPath).replace(/\\/g, '/');
            const relative = String(options.relativizePath?.(normalized) || normalized).replace(/\\/g, '/').replace(/^\/+/, '');
            if (!relative.startsWith('textures/')) return;
            const panel = button.closest('#panel-gamecontroller-container') || documentRef;
            const field = panel.querySelector('#gc-loading-background-image');
            if (field) field.value = relative;
        }, ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.avif'], { rootPath: texturesRoot });
    });
    documentRef.addEventListener('change', (event) => {
        if (!event.target?.id?.startsWith('gc-loading-')) return;
        const panel = event.target.closest('#panel-gamecontroller-container') || documentRef;
        applyGameControllerLoadingScreen(panel, readGameControllerLoadingScreen(panel));
    });
}
