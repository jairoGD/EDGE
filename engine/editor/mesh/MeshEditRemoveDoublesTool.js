import { listEditableEdges } from '../../core/mesh/EditableMesh.js?v=7';
import { removeEditableDoubles } from '../../core/mesh/EditableMeshRemoveDoubles.js?v=2';
import { editableSeamKey } from '../../core/mesh/EditableMeshSeams.js?v=1';

const ACTION = 'remove-doubles';
const DEFAULT_DISTANCE = 0.0001;
const clone = data => JSON.parse(JSON.stringify(data));

const renderer = {
    getTitle: () => 'Remove Doubles',
    renderBody(body, { onInput, onApply, onCancel }) {
        const document = body.ownerDocument;
        const row = document.createElement('label');
        row.className = 'editor-context-action-row editor-context-action-label';
        row.textContent = 'Tolerance';
        const number = document.createElement('input');
        number.type = 'number';
        number.className = 'editor-context-action-number';
        number.min = '0';
        number.step = '0.00001';
        number.value = String(DEFAULT_DISTANCE);
        number.title = 'Merge distance in mesh-local units';
        row.append(number);

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'editor-context-action-range';
        slider.setAttribute('aria-label', 'Tolerance');
        slider.min = '0';
        slider.max = '1000';
        slider.step = '1';
        let distance = DEFAULT_DISTANCE, range = 1;
        // Give small weld distances more room on the slider.
        const syncSlider = () => { slider.value = String(Math.round(Math.cbrt(distance / range) * 1000)); };
        syncSlider();
        number.addEventListener('input', () => {
            if (number.value === '' || !Number.isFinite(number.valueAsNumber)) return;
            distance = Math.max(0, number.valueAsNumber);
            range = Math.max(1, distance);
            syncSlider();
            onInput(distance);
        });
        number.addEventListener('blur', () => { number.value = String(distance); });
        slider.addEventListener('input', () => {
            distance = Number((range * (Number(slider.value) / 1000) ** 3).toPrecision(4));
            number.value = String(distance);
            onInput(distance);
        });

        const buttons = document.createElement('div');
        buttons.className = 'editor-context-action-row';
        for (const [label, callback] of [['Apply', onApply], ['Cancel', onCancel]]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'editor-context-action-button';
            button.textContent = label;
            button.addEventListener('click', callback);
            buttons.append(button);
        }
        body.replaceChildren(row, slider, buttons);
    }
};

function remapSelection(snapshot, data, { vertexMap, faceMap }) {
    const { mode, selected, edges } = snapshot;
    if (mode === 'vertex') return selected.map(id => vertexMap.get(id));
    if (mode === 'face') return selected.flatMap(id => faceMap[id] ?? []);
    const keys = new Set(edges.map(({ a, b }) => editableSeamKey(vertexMap.get(a), vertexMap.get(b))));
    return listEditableEdges(data).flatMap(({ a, b }, id) => keys.has(editableSeamKey(a, b)) ? [id] : []);
}

export function createMeshEditRemoveDoublesTool({ windowRef, getState, selectedVertexIds, applyData, refreshTransformGizmo }) {
    let session = null;
    const panel = () => windowRef.__contextActionPanelController;

    function apply(snapshot, data, selection, commit = false) {
        const state = getState();
        if (state.object === snapshot.object) state.selection = new Set(state.mode === snapshot.mode ? selection : []);
        applyData(data, snapshot.object, { updatePhysics: commit, markDirty: commit });
        if (!commit) refreshTransformGizmo();
    }

    function preview(distance) {
        if (!session || session.distance === distance) return;
        const snapshot = session;
        snapshot.distance = distance;
        const data = clone(snapshot.before);
        const result = removeEditableDoubles(data, snapshot.vertices, distance);
        const hadResult = snapshot.after !== null;
        snapshot.after = result ? data : null;
        snapshot.count = result?.count ?? 0;
        snapshot.nextSelection = result ? remapSelection(snapshot, data, result) : snapshot.selected;
        if (result || hadResult) apply(snapshot, data, snapshot.nextSelection);
    }

    function finish(cancel = false) {
        if (!session) return false;
        const snapshot = session;
        session = null;
        panel()?.hide(ACTION);
        if (cancel) {
            if (snapshot.after) apply(snapshot, snapshot.before, snapshot.selected);
            return false;
        }
        if (!snapshot.after) {
            windowRef.showToast?.('No vertices within the merge tolerance.');
            return false;
        }
        const command = {
            name: 'Remove Doubles',
            execute: () => apply(snapshot, snapshot.after, snapshot.nextSelection, true),
            undo: () => apply(snapshot, snapshot.before, snapshot.selected, true)
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        const count = snapshot.count;
        windowRef.showToast?.(count === 1 ? 'Merged 1 duplicate vertex.' : `Merged ${count} duplicate vertices.`);
        return true;
    }

    function begin() {
        finish();
        const { object, mode, selection, drag } = getState();
        if (!object?.editableMesh || !selection.size || drag || windowRef.isViewportModalTransformActive?.()) return false;
        const before = clone(object.editableMesh), selected = [...selection];
        const edges = mode === 'edge' ? listEditableEdges(before).filter((_, index) => selection.has(index)) : [];
        session = { object, mode, before, selected, edges, vertices: selectedVertexIds(), after: null };
        preview(DEFAULT_DISTANCE);
        const settings = panel();
        settings?.registerActionRenderer(ACTION, renderer);
        return settings?.showAction(ACTION, {
            expanded: true,
            onInput: preview,
            onApply: () => finish(),
            onCancel: () => finish(true),
            onDismiss: () => finish()
        }) || finish();
    }

    function handleKey(event) {
        if (!session) return false;
        const inPanel = panel()?.containsTarget(event.target);
        if (event.key === 'Enter' && inPanel && event.target.tagName === 'BUTTON') return true;
        if (event.key === 'Enter' || event.key === 'Escape') {
            finish(event.key === 'Escape');
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return true;
        }
        if (inPanel) return true;
        finish();
        return false;
    }

    return { begin, finish, handleKey };
}
