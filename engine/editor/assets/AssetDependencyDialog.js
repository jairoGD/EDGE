export function showAssetDependencyDialog(documentRef, options) {
    const { title, root, assets, missing = [], description, buttonLabel, danger = false, onConfirm } = options;
    const overlay = documentRef.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:12000;background:#000a;display:flex;align-items:center;justify-content:center';
    const dialog = documentRef.createElement('div');
    dialog.style.cssText = 'background:var(--editor-panel-bg,#252525);color:var(--editor-text,#eee);border:1px solid #777;border-radius:8px;padding:20px;width:min(680px,90vw);max-height:85vh;display:flex;flex-direction:column;gap:12px';
    const heading = documentRef.createElement('h3');
    heading.textContent = title;
    heading.style.margin = '0';
    const hint = documentRef.createElement('div');
    hint.textContent = description;
    const list = documentRef.createElement('div');
    list.style.cssText = 'overflow:auto;min-height:80px;max-height:55vh;border:1px solid #555;padding:8px';
    const checks = [];
    for (const path of assets) {
        const row = documentRef.createElement('label');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px;cursor:pointer';
        const checkbox = documentRef.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = true;
        checkbox.disabled = path === root;
        checks.push({ checkbox, path });
        const name = documentRef.createElement('span');
        name.textContent = path + (path === root ? ' (selected asset)' : '');
        row.append(checkbox, name);
        list.appendChild(row);
    }
    const warnings = documentRef.createElement('div');
    if (missing.length) {
        warnings.style.color = '#f5bd68';
        warnings.textContent = `Missing references (not included): ${missing.join(', ')}`;
    }
    const footer = documentRef.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px';
    const cancel = documentRef.createElement('button');
    cancel.textContent = 'Cancel';
    const confirm = documentRef.createElement('button');
    confirm.textContent = buttonLabel;
    if (danger) confirm.style.cssText = 'background:#9b3030;color:white';
    footer.append(cancel, confirm);
    dialog.append(heading, hint, list, warnings, footer);
    overlay.appendChild(dialog);
    documentRef.body.appendChild(overlay);
    const close = () => overlay.remove();
    cancel.onclick = close;
    overlay.onclick = (event) => { if (event.target === overlay) close(); };
    confirm.onclick = async () => {
        confirm.disabled = true;
        try {
            await onConfirm(checks.filter(({ checkbox }) => checkbox.checked).map(({ path }) => path));
            close();
        } catch (error) {
            confirm.disabled = false;
            warnings.style.color = '#f88';
            warnings.textContent = error.message;
        }
    };
}
