import { listEditableEdges } from '../../core/mesh/EditableMesh.js?v=6';
import { subdivideEditableSelection } from '../../core/mesh/EditableMeshSubdivide.js?v=1';

const clone = data => JSON.parse(JSON.stringify(data));

export function createMeshEditSubdivideTool({ windowRef, getState, getCanvas, applyData, refreshTransformGizmo }) {
    const documentRef = windowRef.document;
    let session = null;

    function apply(snapshot, data, selection, commit = false) {
        const state = getState();
        if (state.object === snapshot.object) {
            state.selection = new Set(state.mode === snapshot.mode ? selection : []);
        }
        applyData(data, snapshot.object, { updatePhysics: commit, markDirty: commit });
        refreshTransformGizmo();
    }

    function finish(cancel = false) {
        if (!session) return false;
        const snapshot = session; session = null;
        snapshot.panel?.remove();
        if (cancel) apply(snapshot, snapshot.before, snapshot.selection);
        else {
            const command = { name: 'Subdivide',
                execute: () => apply(snapshot, snapshot.after, snapshot.nextSelection, true),
                undo: () => apply(snapshot, snapshot.before, snapshot.selection, true) };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
            else command.execute();
        }
        return true;
    }

    function handleKey(event) {
        if (!session) return false;
        if (event.key === 'Enter' || event.key === 'Escape') {
            finish(event.key === 'Escape'); event.preventDefault?.(); event.stopImmediatePropagation?.(); return true;
        }
        if (session.panel?.contains(event.target)) { event.stopImmediatePropagation?.(); return true; }
        finish(); return false;
    }

    function position() {
        const host = documentRef?.getElementById?.('panel-viewport-container') || getCanvas();
        const rect = host?.getBoundingClientRect?.();
        if (!session?.panel || !rect) return;
        session.panel.style.left = `${rect.left + 12}px`;
        session.panel.style.bottom = `${windowRef.innerHeight - rect.bottom + 12}px`;
    }

    function preview(cuts) {
        if (!session) return;
        const snapshot = session;
        const data = clone(snapshot.before);
        const result = subdivideEditableSelection(data, snapshot.edges, cuts);
        const selected = new Set(snapshot.selection), keys = new Set(result.newEdgeKeys);
        snapshot.nextSelection = snapshot.mode === 'face'
            ? result.faceSources.flatMap((source, index) => selected.has(source) ? [index] : [])
            : listEditableEdges(data).flatMap((e, index) => keys.has(e.a < e.b ? `${e.a}:${e.b}` : `${e.b}:${e.a}`) ? [index] : []);
        snapshot.after = data;
        apply(snapshot, data, snapshot.nextSelection);
    }

    function begin() {
        finish();
        const state = getState();
        if (!state.object?.editableMesh || !['edge','face'].includes(state.mode) || !state.selection.size) return false;
        const before = clone(state.object.editableMesh), selection = [...state.selection];
        const allEdges = listEditableEdges(before);
        const edges = state.mode === 'edge' ? selection.map(id => allEdges[id]).filter(Boolean)
            : allEdges.filter(e => e.faces.some(id => state.selection.has(id)));
        if (!edges.length) return false;
        session = { object: state.object, before, mode: state.mode, selection, edges };
        preview(1);
        if (!documentRef?.body) { finish(); return true; }
        const panel = documentRef.createElement('div');
        panel.className = 'mesh-subdivide-panel';
        panel.style.cssText = 'position:fixed;z-index:10000;width:210px;padding:10px;background:#252525;color:#ddd;border:1px solid #484848;border-radius:5px;box-shadow:0 3px 12px #0006;font:12px sans-serif;';
        const title = documentRef.createElement('div'); title.textContent = 'Subdivide'; title.style.marginBottom = '10px';
        const label = documentRef.createElement('label'); label.textContent = 'Number of Cuts ';
        const input = documentRef.createElement('input');
        input.type = 'number'; input.min = '1'; input.max = '64'; input.step = '1'; input.value = '1';
        input.style.cssText = 'width:55px;background:#191919;color:#eee;border:1px solid #555;padding:4px;';
        const button = documentRef.createElement('button'); button.textContent = 'OK';
        button.addEventListener('click', () => finish());
        input.addEventListener('input', () => {
            if (input.value !== '' && Number.isFinite(Number(input.value))) preview(Number(input.value));
        });
        input.addEventListener('change', () => {
            input.value = String(Math.max(1, Math.min(64, Math.trunc(Number(input.value)) || 1)));
            preview(Number(input.value));
        });
        label.append(input); panel.append(title, label, button); session.panel = panel;
        documentRef.body.append(panel); position(); input.focus(); input.select();
        return true;
    }

    for (const type of ['pointerdown','mousedown','wheel','contextmenu']) windowRef.addEventListener(type, event => {
        if (session && !session.panel?.contains(event.target)) finish();
    }, true);
    windowRef.addEventListener('keydown', handleKey, true);
    windowRef.addEventListener('resize', position);
    windowRef.addEventListener('blur', () => finish());
    return { begin, finish, handleKey };
}
