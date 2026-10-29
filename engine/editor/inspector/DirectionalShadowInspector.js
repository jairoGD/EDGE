import { DIRECTIONAL_SHADOW_RESOLUTIONS, MAX_DIRECTIONAL_SHADOW_RESOLUTION, normalizeDirectionalShadowResolution, getDirectionalCascadeResolution } from '../../core/DirectionalShadowResolution.js';

const id = (name) => `inspector-directional-${name}`;
const options = (values) => values.map(([value, label]) => ({ value: String(value), label }));

export function buildDirectionalShadowResolutionInspector(obj, ui) {
    const resolution = normalizeDirectionalShadowResolution(obj.shadowResolution);
    const custom = !DIRECTIONAL_SHADOW_RESOLUTIONS.includes(resolution);
    return `${ui.row('Resolution', ui.select('inspector-light-shadow-res', [
        ...options(DIRECTIONAL_SHADOW_RESOLUTIONS.map((value) => [value, String(value)])),
        { value: 'custom', label: 'Custom' }
    ], custom ? 'custom' : resolution))}
    <div id="inspector-light-shadow-custom-row" style="display:${custom ? 'block' : 'none'}" title="Enter a resolution from 256 to 16384. The rendered map also respects the GPU texture limit.">
        ${ui.row('Custom Resolution', ui.input('inspector-light-shadow-custom-res', resolution, 'number', `min="256" max="${MAX_DIRECTIONAL_SHADOW_RESOLUTION}" step="1"`))}
    </div>`;
}

export function buildDirectionalShadowInspector(obj, ui, maxTextureSize = MAX_DIRECTIONAL_SHADOW_RESOLUTION) {
    const number = (name, label, value, attrs, hint) => `<div title="${hint}">${ui.row(label, ui.input(id(name), value, 'number', attrs))}</div>`;
    const scale = Number(obj.shadowCascadeResolutionScale ?? 0.5);
    const resolutions = Array.from({ length: obj.shadowCascades || 3 }, (_, i) =>
        getDirectionalCascadeResolution(obj.shadowResolution, scale, i, maxTextureSize));
    return `
        ${ui.row('Shadow Mode', ui.select(id('mode'), options([['csm', 'Cascaded'], ['single', 'Single Map']]), obj.useCSM ? 'csm' : 'single'))}
        <div id="${id('settings')}" style="display:${obj.useCSM ? 'block' : 'none'}">
            ${ui.header('Cascaded Shadows')}
            ${ui.row('Cascades', ui.select(id('count'), options([[1, '1'], [2, '2'], [3, '3'], [4, '4']]), obj.shadowCascades || 3))}
            <div title="Resolution multiplier for each successive cascade. Equal sizes retain more distant detail at a higher cost.">
                ${ui.row('Resolution Scale', ui.select(id('scale'), options([[1, '1.0 · Equal'], [0.5, '0.5 · Balanced'], [0.25, '0.25 · Performance']]), scale))}
            </div>
            <div id="${id('resolutions')}" style="font-size:10px;opacity:.75;margin:4px 0 8px">Maps: ${resolutions.join(' / ')}</div>
            ${number('lambda', 'Near Detail', obj.shadowCascadeLambda ?? 0.65, 'min="0" max="1" step="0.05"', '0 distributes distance evenly; 1 concentrates detail near the camera. Orthographic cameras use even splits.')}
            ${number('blend', 'Cascade Blend', obj.shadowCascadeBlend ?? 0.1, 'min="0" max="0.3" step="0.01"', 'Fraction of each cascade blended into the next. 0 disables blending; 0.1 is a good starting point.')}
            ${number('fade', 'Distance Fade', obj.shadowFade ?? 0.1, 'min="0" max="0.5" step="0.01"', 'Fraction of Shadow Distance used to fade shadows out. 0 disables the fade.')}
            ${number('softness', 'Far Softness', obj.shadowFarSoftness ?? 1.5, 'min="1" max="4" step="0.1"', 'Extra smoothing of the farthest cascade. Requires PCF and Smoothness above zero.')}
            ${ui.row('PCF Samples', ui.select(id('samples'), options([[3, '3 · Fast'], [5, '5 · Balanced'], [9, '9 · High']]), obj.shadowFilterSamples || 5))}
            ${ui.row('Stabilize', ui.checkbox(id('stabilize'), obj.shadowStabilize !== false))}
            ${number('margin', 'Caster Margin', obj.shadowCasterMargin ?? 50, 'min="0" max="10000" step="1"', 'Extra coverage toward the light for off-screen objects casting long shadows. Larger values can render more objects.')}
            <div style="font-size:10px;opacity:.75;margin:6px 0">Fewer cascades and smaller maps reduce shadow rendering cost. Static Cache reuses each unchanged map.</div>
        </div>`;
}

export function bindDirectionalShadowInspector(obj, { documentRef = globalThis.document, markSceneDirty, executePropertyChange, maxTextureSize = MAX_DIRECTIONAL_SHADOW_RESOLUTION }) {
    if (obj?.type !== 'DirectionalLight') return;
    const set = (key, value) => {
        if (executePropertyChange) executePropertyChange(obj, key, value);
        else { obj[key] = value; markSceneDirty(); }
    };
    const refresh = () => {
        const settings = documentRef.getElementById(id('settings'));
        if (settings) settings.style.display = obj.useCSM ? 'block' : 'none';
        const summary = documentRef.getElementById(id('resolutions'));
        if (summary) summary.textContent = 'Maps: ' + Array.from({ length: obj.shadowCascades || 3 }, (_, i) =>
            getDirectionalCascadeResolution(obj.shadowResolution, obj.shadowCascadeResolutionScale ?? 0.5, i, maxTextureSize)).join(' / ');
        for (const name of ['samples', 'softness']) {
            const input = documentRef.getElementById(id(name));
            if (input) input.disabled = obj.shadowMapType === 'basic';
        }
    };
    const bind = (name, key, parse) => {
        documentRef.getElementById(id(name))?.addEventListener('change', (event) => {
            const value = parse(event.target);
            if (typeof value === 'number' && !Number.isFinite(value)) return;
            set(key, value);
            if (typeof value === 'number') event.target.value = String(obj[key]);
            refresh();
        });
    };
    const numeric = (min, max) => (input) => Math.min(max, Math.max(min, Number(input.value)));
    bind('mode', 'useCSM', (input) => input.value === 'csm');
    bind('count', 'shadowCascades', (input) => Math.round(numeric(1, 4)(input)));
    bind('scale', 'shadowCascadeResolutionScale', numeric(0.25, 1));
    bind('lambda', 'shadowCascadeLambda', numeric(0, 1));
    bind('blend', 'shadowCascadeBlend', numeric(0, 0.3));
    bind('fade', 'shadowFade', numeric(0, 0.5));
    bind('softness', 'shadowFarSoftness', numeric(1, 4));
    bind('samples', 'shadowFilterSamples', (input) => [3, 5, 9].includes(Number(input.value)) ? Number(input.value) : 5);
    bind('stabilize', 'shadowStabilize', (input) => input.checked);
    bind('margin', 'shadowCasterMargin', numeric(0, 10000));
    const resolutionSelect = documentRef.getElementById('inspector-light-shadow-res');
    const customInput = documentRef.getElementById('inspector-light-shadow-custom-res');
    const customRow = documentRef.getElementById('inspector-light-shadow-custom-row');
    resolutionSelect?.addEventListener('change', (event) => {
        const custom = event.target.value === 'custom';
        if (customRow) customRow.style.display = custom ? 'block' : 'none';
        if (!custom) set('shadowResolution', normalizeDirectionalShadowResolution(event.target.value));
        if (customInput) customInput.value = String(obj.shadowResolution);
        if (custom) customInput?.focus?.();
        refresh();
    });
    customInput?.addEventListener('change', (event) => {
        if (!event.target.value.trim() || !Number.isFinite(Number(event.target.value))) {
            event.target.value = String(obj.shadowResolution);
            return;
        }
        set('shadowResolution', normalizeDirectionalShadowResolution(event.target.value));
        event.target.value = String(obj.shadowResolution);
        refresh();
    });
    documentRef.getElementById('inspector-light-shadow-map-type')?.addEventListener('change', refresh);
    refresh();
}
