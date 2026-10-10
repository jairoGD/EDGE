const STYLE_ID = 'edge-inspector-searchable-select-styles';

export function filterInspectorSelectOptions(options, query) {
    const search = String(query || '').trim().toLocaleLowerCase();
    return (Array.isArray(options) ? options : [])
        .filter((option) => !search || String(option.label || '').toLocaleLowerCase().includes(search));
}

function ensureStyles(documentRef) {
    if (documentRef.getElementById(STYLE_ID)) return;
    const style = documentRef.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .ins-search-select { width:100%; min-width:0; }
        .ins-search-select-trigger { width:100%; height:24px; display:flex; align-items:center; justify-content:space-between; gap:5px; padding:0 6px; box-sizing:border-box; background:var(--editor-surface-1); color:var(--editor-text); border:1px solid var(--editor-border-strong); border-radius:2px; font-size:11px; text-align:left; cursor:pointer; }
        .ins-search-select-trigger:disabled { opacity:.55; cursor:default; }
        .ins-search-select-trigger-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .ins-search-select-trigger-arrow { flex:none; color:var(--editor-text-soft); }
        .ins-search-select-menu { position:fixed; z-index:10005; width:220px; max-width:calc(100vw - 8px); padding:6px; box-sizing:border-box; background:var(--editor-surface-1); border:1px solid var(--editor-border-strong); border-radius:4px; box-shadow:0 8px 24px rgba(0,0,0,.4); }
        .ins-search-select-menu[hidden] { display:none; }
        .ins-search-select-search { width:100%; height:27px; box-sizing:border-box; padding:3px 6px; color:var(--editor-text); background:var(--editor-surface-1); border:1px solid var(--editor-border-strong); border-radius:3px; font-size:11px; }
        .ins-search-select-list { max-height:min(300px, 55vh); overflow-y:auto; margin-top:5px; }
        .ins-search-select-option { width:100%; min-height:24px; display:block; padding:3px 6px; border:0; border-radius:3px; background:transparent; color:var(--editor-text); font-size:11px; text-align:left; cursor:pointer; }
        .ins-search-select-option:hover, .ins-search-select-option:focus-visible, .ins-search-select-option[aria-selected="true"] { background:var(--editor-accent-bg, #2d3b53); outline:none; }
        .ins-search-select-empty { padding:7px 6px; color:var(--editor-text-soft); font-size:11px; }
    `;
    documentRef.head.appendChild(style);
}

export function enhanceInspectorSearchableSelect(select, { windowRef = globalThis.window, placeholder = 'Search bones...' } = {}) {
    const documentRef = select?.ownerDocument;
    if (!documentRef?.createElement || !select?.options || !select.parentNode || !windowRef) return null;
    if (select.dataset.inspectorSearchEnhanced === 'true') return null;
    select.dataset.inspectorSearchEnhanced = 'true';
    ensureStyles(documentRef);

    const wrap = documentRef.createElement('div');
    wrap.className = 'ins-search-select';
    const trigger = documentRef.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ins-search-select-trigger';
    trigger.setAttribute('aria-label', 'Target Bone');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.disabled = select.disabled;
    const name = documentRef.createElement('span');
    name.className = 'ins-search-select-trigger-name';
    const arrow = documentRef.createElement('span');
    arrow.className = 'ins-search-select-trigger-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '▾';
    trigger.append(name, arrow);
    const menu = documentRef.createElement('div');
    menu.className = 'ins-search-select-menu';
    menu.hidden = true;
    const search = documentRef.createElement('input');
    search.type = 'search';
    search.className = 'ins-search-select-search';
    search.placeholder = placeholder;
    search.setAttribute('aria-label', 'Search target bones by name');
    search.autocomplete = 'off';
    const list = documentRef.createElement('div');
    list.className = 'ins-search-select-list';
    list.setAttribute('role', 'listbox');
    menu.append(search, list);
    wrap.append(trigger, menu);
    select.style.display = 'none';
    select.parentNode.insertBefore(wrap, select.nextSibling);

    const options = Array.from(select.options).map((option) => ({ value: option.value, label: option.textContent }));
    const syncValue = () => {
        name.textContent = options.find((option) => option.value === select.value)?.label || 'Object Transform';
    };
    const close = (restoreFocus = false) => {
        if (menu.hidden) return;
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        windowRef.removeEventListener('keydown', onKeyDown, true);
        windowRef.removeEventListener('pointerdown', onPointerDown, true);
        if (restoreFocus) trigger.focus();
    };
    const choose = (value) => {
        const changed = select.value !== value;
        select.value = value;
        syncValue();
        close(true);
        if (changed) select.dispatchEvent(new windowRef.Event('change', { bubbles: true }));
    };
    const render = () => {
        const matches = filterInspectorSelectOptions(options, search.value);
        if (!matches.length) {
            const empty = documentRef.createElement('div');
            empty.className = 'ins-search-select-empty';
            empty.textContent = 'No matching bones';
            list.replaceChildren(empty);
            return;
        }
        list.replaceChildren(...matches.map((option) => {
            const button = documentRef.createElement('button');
            button.type = 'button';
            button.className = 'ins-search-select-option';
            button.setAttribute('role', 'option');
            button.setAttribute('aria-selected', String(option.value === select.value));
            button.textContent = option.label;
            button.addEventListener('click', () => choose(option.value));
            return button;
        }));
    };
    search.addEventListener('input', render);
    const onKeyDown = (event) => {
        if (menu.hidden || !wrap.contains(documentRef.activeElement)) return;
        if (event.key === 'Escape') close(true);
        else if (event.key === 'Enter') {
            const option = documentRef.activeElement === search
                ? list.querySelector('.ins-search-select-option')
                : documentRef.activeElement;
            option?.click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const buttons = Array.from(list.querySelectorAll('.ins-search-select-option'));
            const index = buttons.indexOf(documentRef.activeElement);
            const next = index < 0
                ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1)
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
            buttons[next]?.focus();
        } else return;
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation?.();
    };
    const onPointerDown = (event) => {
        if (!wrap.contains(event.target)) close();
    };
    trigger.addEventListener('click', () => {
        if (!menu.hidden) { close(); return; }
        if (trigger.disabled) return;
        search.value = '';
        render();
        menu.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect();
        const height = menu.getBoundingClientRect().height;
        const viewportHeight = windowRef.innerHeight || 800;
        menu.style.left = `${Math.max(4, Math.min(rect.left, (windowRef.innerWidth || 1200) - 224))}px`;
        menu.style.top = `${viewportHeight - rect.bottom < height + 8 && rect.top > viewportHeight - rect.bottom
            ? Math.max(4, rect.top - height - 4)
            : Math.max(4, Math.min(rect.bottom + 4, viewportHeight - height - 4))}px`;
        windowRef.addEventListener('keydown', onKeyDown, true);
        windowRef.addEventListener('pointerdown', onPointerDown, true);
        search.focus();
    });
    select.addEventListener('change', syncValue);
    syncValue();
    return { element: wrap, close };
}
