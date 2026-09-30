export function bindLightProbeGridInspector(obj, { getEngine, markSceneDirty, refreshInspector }) {
    if (!obj || obj.type !== 'LightProbeGrid') return;
    const bindCheckbox = (id, property) => {
        document.getElementById(id)?.addEventListener('change', (event) => {
            obj[property] = event.target.checked;
            markSceneDirty();
        });
    };
    const bindNumber = (id, property, { minimum = 0, integer = false, rebake = false } = {}) => {
        document.getElementById(id)?.addEventListener('change', (event) => {
            const parsed = Number(event.target.value);
            if (!Number.isFinite(parsed)) return;
            let value = Math.max(minimum, integer ? Math.round(parsed) : parsed);
            if (property === 'captureNear') value = Math.min(value, obj.captureFar - 0.1);
            if (property === 'captureFar') value = Math.max(value, obj.captureNear + 0.1);
            obj[property] = value;
            if (rebake) obj.clearBake();
            markSceneDirty();
            refreshInspector();
        });
    };

    bindCheckbox('inspector-probe-enabled', 'enabled');
    bindCheckbox('inspector-probe-show', 'showProbes');
    bindNumber('inspector-probe-intensity', 'intensity');
    const bindBleedSlider = (id, valueId, property, suffix = '') => {
        document.getElementById(id)?.addEventListener('input', (event) => {
            obj[property] = Number(event.target.value);
            const label = document.getElementById(valueId);
            if (label) label.textContent = `${obj[property].toFixed(1)}${suffix}`;
            markSceneDirty();
        });
    };
    bindBleedSlider('inspector-probe-bleed-amount', 'inspector-probe-bleed-amount-value', 'bleedAmount', '×');
    bindBleedSlider('inspector-probe-bleed-reach', 'inspector-probe-bleed-reach-value', 'bleedReach');
    bindNumber('inspector-probe-width', 'width', { minimum: 0.1 });
    bindNumber('inspector-probe-height', 'height', { minimum: 0.1 });
    bindNumber('inspector-probe-depth', 'depth', { minimum: 0.1 });
    bindNumber('inspector-probe-resolution-x', 'resolutionX', { minimum: 2, integer: true });
    bindNumber('inspector-probe-resolution-y', 'resolutionY', { minimum: 2, integer: true });
    bindNumber('inspector-probe-resolution-z', 'resolutionZ', { minimum: 2, integer: true });
    bindNumber('inspector-probe-cubemap-size', 'cubemapSize', { minimum: 8, integer: true, rebake: true });
    bindNumber('inspector-probe-near', 'captureNear', { minimum: 0.001, rebake: true });
    bindNumber('inspector-probe-far', 'captureFar', { minimum: 0.1, rebake: true });

    const button = document.getElementById('inspector-probe-bake');
    button?.addEventListener('click', async () => {
        const status = document.getElementById('inspector-probe-status');
        const engine = getEngine();
        if (!engine?.renderer || !engine?.scene || obj.baking) return;
        button.disabled = true;
        if (status) status.textContent = 'Preparing bake...';
        try {
            const completed = await obj.bake(engine.renderer, engine.scene, (done, total) => {
                if (status) status.textContent = `Baking ${done}/${total} probes...`;
            });
            if (completed) {
                markSceneDirty();
                refreshInspector();
            } else if (status) {
                status.textContent = 'Bake cancelled because the grid changed.';
            }
        } catch (error) {
            console.error('[EDGE] Light Probe Grid bake failed:', error);
            if (status) status.textContent = `Bake failed: ${error?.message || error}`;
        } finally {
            button.disabled = false;
        }
    });
}
