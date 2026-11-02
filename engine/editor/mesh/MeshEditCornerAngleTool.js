// Transient normal preview; all previews become a single undoable edit.
export function createMeshEditCornerAngleTool({ windowRef, getState, getCanvas, applyData }) {
    const documentRef = windowRef.document;
    let session = null;
    const clone = data => JSON.parse(JSON.stringify(data));

    function finish(cancel = false) {
        if (!session) return false;
        const { object, before, after, panel } = session;
        session = null;
        panel.remove();
        if (cancel) applyData(before, object, { updatePhysics: false, markDirty: false });
        else if (JSON.stringify(before) !== JSON.stringify(after)) {
            const command = { name: 'Adjust Corner Angle',
                execute: () => applyData(after, object, { updatePhysics: false }),
                undo: () => applyData(before, object, { updatePhysics: false }) };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
            else command.execute();
        }
        return true;
    }

    function handleKey(event) {
        if (!session) return false;
        const inside = session.panel.contains(event.target);
        if (event.key === 'Enter' || event.key === 'Escape') {
            finish(event.key === 'Escape');
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return true;
        }
        if (inside) {
            // Keep editor shortcuts out of the angle input.
            event.stopImmediatePropagation?.();
            return true;
        }
        finish();
        return false;
    }

    function position() {
        const host = documentRef?.getElementById?.('panel-viewport-container') || getCanvas();
        const rect = host?.getBoundingClientRect?.();
        if (!session || !rect) return;
        session.panel.style.left = `${rect.left + 12}px`;
        session.panel.style.bottom = `${windowRef.innerHeight - rect.bottom + 12}px`;
    }

    function begin() {
        finish();
        const state = getState();
        if (state.mode !== 'face' || !state.selection.size || !state.object || !documentRef?.body) return false;
        const before = clone(state.object.editableMesh);
        const faces = [...state.selection].filter(id => before.faces[id]);
        if (!faces.length) return false;
        const panel = documentRef.createElement('div');
        panel.className = 'mesh-corner-angle-panel';
        panel.style.cssText = 'position:fixed;z-index:10000;width:210px;padding:10px;background:#252525;color:#ddd;border:1px solid #484848;border-radius:5px;box-shadow:0 3px 12px #0006;font:12px sans-serif;';
        const title = documentRef.createElement('div');
        title.textContent = 'Shade Smooth / Corner Angle';
        title.style.marginBottom = '10px';
        const label = documentRef.createElement('label');
        label.textContent = 'Angle ';
        const input = documentRef.createElement('input');
        input.type = 'number'; input.min = '0'; input.max = '90'; input.step = '1';
        input.value = String(before.faces[faces[0]].cornerAngle ?? 30);
        input.style.cssText = 'width:65px;background:#191919;color:#eee;border:1px solid #555;padding:4px;';
        const unit = documentRef.createElement('span'); unit.textContent = ' ° ';
        const button = documentRef.createElement('button'); button.textContent = 'OK';
        button.addEventListener('click', () => finish());
        label.append(input, unit); panel.append(title, label, button);
        session = { object: state.object, before, after: clone(before), panel };
        function preview() {
            const value = Number(input.value);
            if (!session || input.value === '' || !Number.isFinite(value)) return;
            const angle = Math.max(0, Math.min(90, value));
            session.after = clone(before);
            faces.forEach(id => { session.after.faces[id].cornerAngle = angle; });
            applyData(session.after, session.object, { updatePhysics: false, markDirty: false });
        }
        input.addEventListener('input', preview);
        input.addEventListener('change', () => { preview(); input.value = String(Math.max(0, Math.min(90, Number(input.value) || 0))); });
        documentRef.body.append(panel); position(); preview(); input.focus(); input.select();
        return true;
    }

    // Registered before mesh selection listeners, so confirmation precedes the next edit.
    for (const type of ['pointerdown', 'mousedown', 'wheel', 'contextmenu']) {
        windowRef.addEventListener(type, event => {
            if (session && !session.panel.contains(event.target)) finish();
        }, true);
    }
    windowRef.addEventListener('keydown', handleKey, true);
    windowRef.addEventListener('resize', position);
    windowRef.addEventListener('blur', () => finish());
    return { begin, finish, handleKey };
}
