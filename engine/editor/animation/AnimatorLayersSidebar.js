export function createAnimatorLayersSidebar({ element, getDocument, getActive, onSelect, onAdd, onMove, onMenu }) {
    const root = element('aside', 'animator-layers');
    root.setAttribute('aria-label', 'Animator layers');
    const header = element('div', 'animator-layers-header');
    const add = element('button', 'animator-layer-add', '+');
    add.type = 'button';
    add.title = 'Add layer';
    add.setAttribute('aria-label', 'Add Animator layer');
    add.addEventListener('click', onAdd);
    header.append(element('span', '', 'Layers'), add);
    const list = element('div', 'animator-layer-list');
    root.append(header, list);
    function render() {
        list.replaceChildren();
        getDocument().layers.forEach((layer, index, layers) => {
            const row = element('div', `animator-layer-row${index === 0 ? ' is-base' : ''}${layer.id === getActive() ? ' is-active' : ''}`);
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', layer.name);
            const select = element('button', 'animator-layer-name', layer.name);
            select.type = 'button';
            select.title = index ? `${layer.name} · ${layer.mode} · ${layer.maskId ? 'Masked' : 'Full body'}` : 'Base · Locomotion and root motion';
            select.setAttribute('aria-pressed', String(layer.id === getActive()));
            select.addEventListener('click', () => onSelect(layer.id));
            row.append(select);
            if (index) {
                const controls = element('div', 'animator-layer-controls');
                for (const [label, direction] of [['▲', -1], ['▼', 1]]) {
                    const button = element('button', '', label);
                    button.type = 'button';
                    button.title = `Move layer ${direction < 0 ? 'up' : 'down'}`;
                    button.disabled = direction < 0 ? index === 1 : index === layers.length - 1;
                    button.addEventListener('click', () => onMove(index, direction));
                    controls.append(button);
                }
                row.append(controls);
            }
            row.addEventListener('contextmenu', (event) => { event.preventDefault(); onMenu(event, layer, index); });
            list.append(row);
        });
    }
    return { element: root, render };
}
