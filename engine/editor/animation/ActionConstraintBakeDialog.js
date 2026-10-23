export function showActionConstraintBakeDialog(constraintTypes, documentRef = document, signal = null) {
    return new Promise((resolve) => {
        const overlay = documentRef.createElement('div');
        overlay.className = 'action-constraint-bake-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:10020;display:grid;place-items:center;background:rgba(0,0,0,.55)';
        const dialog = documentRef.createElement('div');
        dialog.className = 'action-motion-bake-popup action-constraint-bake-dialog';
        dialog.style.cssText = 'position:relative;left:auto;top:auto;width:min(360px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Save As Action constraint bake');
        const title = documentRef.createElement('div');
        title.className = 'action-motion-bake-popup-title';
        title.textContent = 'Bake Constraints';
        const inputs = new Map();
        constraintTypes.forEach((entry) => {
            const label = documentRef.createElement('label');
            label.className = 'action-layer-merge-check';
            const input = documentRef.createElement('input');
            input.type = 'checkbox';
            input.checked = false;
            inputs.set(entry.type, input);
            label.append(input, documentRef.createTextNode(`${entry.label} (${entry.boneNames.length} bone${entry.boneNames.length === 1 ? '' : 's'})`));
            dialog.appendChild(label);
        });
        const actions = documentRef.createElement('div');
        actions.className = 'action-layer-merge-actions';
        const cancel = documentRef.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancel';
        const continueButton = documentRef.createElement('button');
        continueButton.type = 'button';
        continueButton.textContent = 'Continue';
        actions.append(cancel, continueButton);
        dialog.prepend(title);
        dialog.append(actions);
        overlay.append(dialog);
        documentRef.body.append(overlay);
        const finish = (value) => {
            documentRef.removeEventListener('keydown', onKeyDown, true);
            signal?.removeEventListener('abort', onAbort);
            overlay.remove();
            resolve(value);
        };
        const onAbort = () => finish(null);
        const onKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            finish(null);
        };
        documentRef.addEventListener('keydown', onKeyDown, true);
        signal?.addEventListener('abort', onAbort, { once: true });
        overlay.addEventListener('pointerdown', (event) => {
            if (event.target === overlay) finish(null);
        });
        cancel.addEventListener('click', () => finish(null));
        continueButton.addEventListener('click', () => finish(new Set(
            [...inputs].filter(([, input]) => input.checked).map(([type]) => type)
        )));
        inputs.values().next().value?.focus();
        if (signal?.aborted) finish(null);
    });
}
