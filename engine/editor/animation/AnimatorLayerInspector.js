export function renderAnimatorLayerInspector({ sidebar, documentData, layer, changed, editMask, ui }) {
    const { element, control, numberInput, selectInput, sectionTitle } = ui;
    const base = documentData.layers[0] === layer;
    sidebar.append(sectionTitle('Animation Layer'));
    const name = element('input');
    name.value = layer.name;
    name.addEventListener('change', () => { layer.name = name.value.trim() || (base ? 'Base' : 'Layer'); changed(); });
    sidebar.append(control('Name', name));
    if (base) {
        sidebar.append(element('p', 'animator-help', 'Base controls full-body animation and root motion. Other layers are applied from top to bottom.'));
        return;
    }
    sidebar.append(control('Blend Mode', selectInput([['override', 'Override'], ['additive', 'Additive']], layer.mode,
        (value) => { layer.mode = value; changed(); })));
    sidebar.append(control('Bone Mask', selectInput([['', 'None (full body)'], ...documentData.masks.map((mask) => [mask.id, mask.name])], layer.maskId,
        (value) => { layer.maskId = value; changed(); })));
    const edit = element('button', 'gc-btn-small', 'Edit Masks…');
    edit.addEventListener('click', editMask);
    sidebar.append(edit);
    sidebar.append(control('Weight Source', selectInput([['fixed', 'Fixed'], ['variable', 'Variable']], layer.weightParameterId ? 'variable' : 'fixed', (value) => {
        if (value === 'variable') {
            const parameter = documentData.parameters.find((entry) => entry.type === 'float');
            if (!parameter) { globalThis.window?.showToast?.('Add a Float variable first.', 'info'); changed(); return; }
            layer.weightParameterId = parameter.id;
        } else layer.weightParameterId = '';
        changed();
    })));
    if (layer.weightParameterId) {
        const floats = documentData.parameters.filter((entry) => entry.type === 'float');
        sidebar.append(control('Variable', selectInput(floats.map((entry) => [entry.id, `${entry.scope}: ${entry.name}`]), layer.weightParameterId,
            (value) => { layer.weightParameterId = value; changed(); })));
    } else {
        const weight = element('div', 'animator-layer-weight');
        const slider = element('input');
        slider.type = 'range'; slider.min = '0'; slider.max = '1'; slider.step = '0.01'; slider.value = String(layer.weight);
        slider.setAttribute('aria-label', 'Layer weight');
        const numeric = numberInput(layer.weight, 0, 1, 0.01, (value) => { layer.weight = value; changed(); });
        slider.addEventListener('input', () => { layer.weight = Number(slider.value); numeric.value = slider.value; changed(false, false); });
        weight.append(slider, numeric);
        sidebar.append(control('Weight', weight));
    }
    sidebar.append(control('Smooth Time (s)', numberInput(layer.smoothTime, 0, null, 0.01, (value) => { layer.smoothTime = value; changed(); })));
    if (layer.mode === 'additive') {
        sidebar.append(control('Reference (s)', numberInput(layer.referenceTime, 0, null, 0.01, (value) => { layer.referenceTime = value; changed(); })));
        sidebar.append(element('p', 'animator-help', 'Additive uses the difference from this time in each Action. Choose a neutral pose.'));
    }
}
