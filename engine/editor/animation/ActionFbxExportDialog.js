const STYLE_ID = 'edge-action-fbx-export-dialog-style';

function ensureStyles(documentRef) {
    if (documentRef.getElementById(STYLE_ID)) return;
    const style = documentRef.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .action-fbx-export-backdrop { position:fixed; inset:0; z-index:10010; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.65); font:12px Arial,sans-serif; }
        .action-fbx-export-dialog { width:min(610px,calc(100vw - 30px)); max-height:calc(100vh - 32px); overflow:auto; padding:16px; box-sizing:border-box; border:1px solid var(--editor-border-strong); border-radius:6px; background:var(--editor-surface-1); color:var(--editor-text); box-shadow:0 16px 50px rgba(0,0,0,.55); }
        .action-fbx-export-dialog h2 { margin:0 0 6px; font-size:16px; }
        .action-fbx-export-dialog p { margin:0 0 12px; color:var(--editor-text-muted); line-height:1.4; }
        .action-fbx-export-list { display:flex; flex-direction:column; gap:5px; min-height:38px; max-height:250px; overflow:auto; }
        .action-fbx-export-row { display:grid; grid-template-columns:minmax(0,1fr) minmax(95px,160px) auto auto auto; gap:5px; align-items:center; padding:6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-surface-2); }
        .action-fbx-export-file { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-fbx-export-dialog input[type=text], .action-fbx-export-dialog select { min-width:0; height:27px; box-sizing:border-box; padding:3px 6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); color:var(--editor-text); }
        .action-fbx-export-dialog input[type=text]:focus-visible, .action-fbx-export-dialog select:focus-visible, .action-fbx-export-dialog button:focus-visible { outline:1px solid var(--editor-accent); outline-offset:1px; }
        .action-fbx-export-dialog input[type=checkbox] { accent-color:var(--editor-accent); }
        .action-fbx-export-dialog button { min-height:27px; padding:3px 8px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-surface-3); color:var(--editor-text); cursor:pointer; }
        .action-fbx-export-dialog button:hover:not(:disabled) { background:var(--editor-surface-hover); }
        .action-fbx-export-dialog button:disabled { opacity:.45; cursor:default; }
        .action-fbx-export-add { display:flex; gap:6px; margin:10px 0 12px; }
        .action-fbx-export-add select { flex:1; }
        .action-fbx-export-geometry { display:flex; align-items:center; gap:7px; margin:7px 0 10px; }
        .action-fbx-export-error { min-height:18px; color:var(--editor-danger); }
        .action-fbx-export-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:8px; }
        .action-fbx-export-actions button:last-child { background:var(--editor-surface-active); border-color:var(--editor-accent); color:var(--editor-text); }
        .action-fbx-export-actions button:last-child:hover:not(:disabled) { background:var(--editor-surface-hover); }
    `;
    documentRef.head.appendChild(style);
}

export function showActionFbxExportDialog({ documentRef = document, windowRef = window,
    paths = [], initialClip, onLoadClip, hasGeometry = false }) {
    ensureStyles(documentRef);
    return new Promise((resolve) => {
        const backdrop = documentRef.createElement('div');
        backdrop.className = 'action-fbx-export-backdrop';
        const dialog = documentRef.createElement('div');
        dialog.className = 'action-fbx-export-dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Save As FBX');
        const title = documentRef.createElement('h2');
        title.textContent = 'Save As FBX';
        const description = documentRef.createElement('p');
        description.textContent = 'Choose the animation clips and their order in the FBX. Each row becomes a separate take.';
        const list = documentRef.createElement('div');
        list.className = 'action-fbx-export-list';
        const addRow = documentRef.createElement('div');
        addRow.className = 'action-fbx-export-add';
        const select = documentRef.createElement('select');
        select.setAttribute('aria-label', 'Action to add');
        const addButton = documentRef.createElement('button');
        addButton.textContent = 'Add clip';
        addRow.append(select, addButton);
        const geometryLabel = documentRef.createElement('label');
        geometryLabel.className = 'action-fbx-export-geometry';
        const geometryInput = documentRef.createElement('input');
        geometryInput.type = 'checkbox';
        geometryInput.disabled = !hasGeometry;
        geometryLabel.append(geometryInput, 'Include geometry and skin weights');
        if (!hasGeometry) geometryLabel.title = 'The bound armature has no mesh geometry.';
        const error = documentRef.createElement('div');
        error.className = 'action-fbx-export-error';
        error.setAttribute('role', 'alert');
        const actions = documentRef.createElement('div');
        actions.className = 'action-fbx-export-actions';
        const cancel = documentRef.createElement('button');
        cancel.textContent = 'Cancel';
        const proceed = documentRef.createElement('button');
        proceed.textContent = 'Export';
        actions.append(cancel, proceed);
        dialog.append(title, description, list, addRow, geometryLabel, error, actions);
        backdrop.appendChild(dialog);
        documentRef.body.appendChild(backdrop);

        const clips = [initialClip];
        const usedPaths = () => new Set(clips.map((clip) => clip.path.toLowerCase()));
        const close = (value) => {
            windowRef.removeEventListener('keydown', onKeydown, true);
            backdrop.remove();
            resolve(value);
        };
        const onKeydown = (event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close(null);
        };
        windowRef.addEventListener('keydown', onKeydown, true);
        backdrop.addEventListener('mousedown', (event) => {
            if (event.target === backdrop) close(null);
        });
        cancel.addEventListener('click', () => close(null));

        const refresh = () => {
            list.replaceChildren();
            clips.forEach((clip, index) => {
                const row = documentRef.createElement('div');
                row.className = 'action-fbx-export-row';
                const filename = documentRef.createElement('span');
                filename.className = 'action-fbx-export-file';
                filename.textContent = clip.path.split('/').pop();
                filename.title = clip.path;
                const name = documentRef.createElement('input');
                name.type = 'text';
                name.value = clip.name;
                name.setAttribute('aria-label', `Take name for ${filename.textContent}`);
                name.addEventListener('input', () => { clip.name = name.value; error.textContent = ''; });
                const move = (direction) => {
                    const other = index + direction;
                    if (other < 0 || other >= clips.length) return;
                    [clips[index], clips[other]] = [clips[other], clips[index]];
                    refresh();
                };
                const up = documentRef.createElement('button');
                up.textContent = '↑';
                up.title = 'Move up';
                up.disabled = index === 0;
                up.addEventListener('click', () => move(-1));
                const down = documentRef.createElement('button');
                down.textContent = '↓';
                down.title = 'Move down';
                down.disabled = index === clips.length - 1;
                down.addEventListener('click', () => move(1));
                const remove = documentRef.createElement('button');
                remove.textContent = '×';
                remove.title = 'Remove clip';
                remove.addEventListener('click', () => { clips.splice(index, 1); refresh(); });
                row.append(filename, name, up, down, remove);
                list.appendChild(row);
            });
            select.replaceChildren();
            const remaining = paths.filter((path) => !usedPaths().has(path.toLowerCase()));
            remaining.forEach((path) => {
                const option = documentRef.createElement('option');
                option.value = path;
                option.textContent = path.split('/').pop();
                option.title = path;
                select.appendChild(option);
            });
            addButton.disabled = !remaining.length;
            select.disabled = !remaining.length;
            proceed.disabled = !clips.length;
        };
        addButton.addEventListener('click', async () => {
            const path = select.value;
            if (!path) return;
            addButton.disabled = true;
            error.textContent = 'Checking skeleton compatibility…';
            try {
                const loaded = await onLoadClip(path);
                if (!usedPaths().has(path.toLowerCase())) clips.push(loaded);
                error.textContent = '';
                refresh();
            } catch (reason) {
                error.textContent = reason?.message || String(reason);
                addButton.disabled = false;
            }
        });
        proceed.addEventListener('click', () => {
            const names = clips.map((clip) => clip.name.trim());
            if (names.some((name) => !name)) { error.textContent = 'Every take needs a name.'; return; }
            if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
                error.textContent = 'Take names must be unique.';
                return;
            }
            close({ clips: clips.map((clip, index) => ({ ...clip, name: names[index] })),
                includeGeometry: geometryInput.checked });
        });
        refresh();
        select.focus();
    });
}
