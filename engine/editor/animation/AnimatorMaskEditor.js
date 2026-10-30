import { animatorBoneHierarchy } from '../../shared/AnimatorBoneMask.js?v=1';
import { createAnimatorMask } from './AnimatorDocument.js?v=3';

export function openAnimatorMaskEditor({ documentData, layer, objects, selectedId, onSave }) {
    const masks = structuredClone(documentData.masks);
    let activeId = layer.maskId || masks[0]?.id || '';
    if (!masks.length) { const mask = createAnimatorMask('Upper Body'); masks.push(mask); activeId = mask.id; }
    const make = (tag, className = '', text = '') => {
        const node = document.createElement(tag); node.className = className; node.textContent = text; return node;
    };
    const dialog = make('dialog', 'animator-mask-dialog');
    dialog.setAttribute('aria-label', 'Animator bone masks');
    const heading = make('h3', '', 'Bone Masks');
    const bar = make('div', 'animator-mask-bar');
    const picker = make('select'); picker.setAttribute('aria-label', 'Bone mask');
    const add = make('button', 'gc-btn-small', '+ Mask');
    const remove = make('button', 'gc-btn-small', 'Delete Mask');
    bar.append(picker, add, remove);
    const name = make('input'); name.setAttribute('aria-label', 'Mask name');
    const modelLabel = make('label', 'animator-mask-model', 'Reference model ');
    const model = make('select'); model.setAttribute('aria-label', 'Reference model');
    const rigs = objects.filter((object) => animatorBoneHierarchy(object.mesh).length);
    for (const object of rigs) {
        const option = make('option', '', object.name || object.uuid); option.value = object.uuid; model.append(option);
    }
    if (rigs.some((object) => object.uuid === selectedId)) model.value = selectedId;
    modelLabel.append(model);
    const search = make('input'); search.placeholder = 'Search bones…'; search.setAttribute('aria-label', 'Search bones');
    const descendantsLabel = make('label', 'animator-mask-descendants');
    const descendants = make('input'); descendants.type = 'checkbox'; descendants.checked = true;
    descendantsLabel.append(descendants, document.createTextNode(' Include descendants when checking a bone'));
    const tree = make('div', 'animator-mask-tree');
    const summary = make('p', 'animator-help');
    const footer = make('div', 'animator-mask-footer');
    const cancel = make('button', 'gc-btn-small', 'Cancel');
    const save = make('button', 'gc-btn-small', 'Apply');
    footer.append(cancel, save);
    dialog.append(heading, bar, name, modelLabel, search, descendantsLabel, tree, summary, footer);
    const activeMask = () => masks.find((entry) => entry.id === activeId);
    function renderTree() {
        tree.replaceChildren();
        const mask = activeMask();
        if (!mask) { summary.textContent = 'Create a mask to select bones.'; return; }
        const root = rigs.find((object) => object.uuid === model.value)?.mesh;
        const hierarchy = animatorBoneHierarchy(root);
        const available = new Set(hierarchy.map((row) => row.path));
        const missing = mask.bones.filter((path) => !available.has(path));
        const rows = [...hierarchy, ...missing.map((path) => ({ path, name: `${path} (missing)`, depth: 0 }))];
        const query = search.value.trim().toLowerCase();
        for (const row of rows.filter((entry) => !query || entry.path.toLowerCase().includes(query))) {
            const label = make('label', `animator-mask-bone${available.has(row.path) ? '' : ' is-missing'}`);
            label.style.paddingLeft = `${8 + row.depth * 16}px`;
            const check = make('input'); check.type = 'checkbox'; check.checked = mask.bones.includes(row.path);
            check.addEventListener('change', () => {
                const paths = [row.path, ...(descendants.checked ? hierarchy.filter((entry) => entry.path.startsWith(`${row.path}/`)).map((entry) => entry.path) : [])];
                const selected = new Set(mask.bones);
                for (const path of paths) { if (check.checked) selected.add(path); else selected.delete(path); }
                mask.bones = [...selected]; renderTree();
            });
            label.append(check, document.createTextNode(row.name)); label.title = row.path; tree.append(label);
        }
        if (!rigs.length) tree.append(make('p', 'animator-help', 'Add a rigged model to the scene to display its bone hierarchy.'));
        summary.textContent = `${mask.bones.length} bones selected${missing.length ? ` · ${missing.length} missing in the reference model` : ''}. Unchecked bones keep the animation from previous layers.`;
    }
    function render() {
        picker.replaceChildren();
        for (const mask of masks) { const option = make('option', '', mask.name); option.value = mask.id; picker.append(option); }
        picker.value = activeId;
        name.value = activeMask()?.name || ''; name.disabled = !activeMask(); remove.disabled = !activeMask();
        renderTree();
    }
    picker.addEventListener('change', () => { activeId = picker.value; render(); });
    name.addEventListener('change', () => { if (activeMask()) { activeMask().name = name.value.trim() || 'Mask'; render(); } });
    add.addEventListener('click', () => { const mask = createAnimatorMask(`Mask ${masks.length + 1}`); masks.push(mask); activeId = mask.id; render(); });
    remove.addEventListener('click', () => { const index = masks.findIndex((entry) => entry.id === activeId); masks.splice(index, 1); activeId = masks[0]?.id || ''; render(); });
    model.addEventListener('change', renderTree); search.addEventListener('input', renderTree);
    cancel.addEventListener('click', () => dialog.close());
    save.addEventListener('click', () => { onSave(masks, activeId); dialog.close(); });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog); render(); dialog.showModal();
    return () => { dialog.close(); dialog.remove(); };
}
