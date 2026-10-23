const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function buildAnimatorInspectorContent(object, createInspectorSection) {
    if (object?.type !== 'GameObject' || typeof createInspectorSection !== 'function') return '';
    const path = String(object.animatorPath || '').replace(/\\/g, '/');
    const name = path ? path.split('/').pop() : 'Select Animator...';
    const content = `
        <div style="display:flex; gap:5px; align-items:center;">
            <button type="button" id="inspector-animator-pick" class="gc-btn-small" title="${escapeHtml(path || 'Select .anmtr asset')}" style="flex:1; min-width:0; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:5px 7px;">
                <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(name)}</span>
                <span aria-hidden="true" style="color:var(--editor-text-soft);">▾</span>
            </button>
            <button type="button" id="inspector-animator-clear" class="gc-btn-small" title="Clear Animator" aria-label="Clear Animator" style="width:25px; padding:5px 0;" ${path ? '' : 'disabled'}>×</button>
        </div>`;
    return createInspectorSection('Animator', content, 'animator');
}

export function bindAnimatorInspectorControls(object, options = {}) {
    if (object?.type !== 'GameObject') return;
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const pick = documentRef?.getElementById('inspector-animator-pick');
    const clear = documentRef?.getElementById('inspector-animator-clear');
    if (!pick || !clear) return;

    const assign = (value) => {
        const path = value ? String(value).replace(/\\/g, '/').trim() : null;
        if (path && !path.toLowerCase().endsWith('.anmtr')) return;
        if ((object.animatorPath || null) === path) return;
        const history = options.getHistory?.() || windowRef?.historyRef;
        const Command = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;
        const engine = options.getEngine?.() || windowRef?.engineRef;
        const recorded = !!(history && Command && engine);
        if (recorded) {
            history.execute(new Command(engine, object.uuid, 'animatorPath', object.animatorPath || null, path));
        } else {
            object.animatorPath = path;
        }
        options.markSceneDirty?.();
        if (!recorded) options.refreshInspector?.();
    };

    pick.addEventListener('click', () => {
        const projectRoot = String(options.getProjectRoot?.() || windowRef?.projectRoot || '').replace(/\\/g, '/').replace(/\/+$/, '');
        const actionsRoot = projectRoot ? `${projectRoot}/actions` : '';
        const showPicker = options.showPicker || windowRef?.showPicker;
        showPicker?.('Select Animator (.anmtr)', actionsRoot || projectRoot || 'C:/', (pickedPath) => {
            if (!pickedPath) return;
            const normalized = String(pickedPath).replace(/\\/g, '/');
            const relative = options.relativizePath ? options.relativizePath(normalized) : normalized;
            assign(relative);
        }, ['.anmtr'], { rootPath: projectRoot || null, rootLabel: projectRoot ? 'project' : '' });
    });
    clear.addEventListener('click', () => assign(null));
}
