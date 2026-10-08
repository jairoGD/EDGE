export function createShaderGraphSearchSelect({
    documentRef = document,
    windowRef = window,
    options = [],
    value = '',
    placeholder = '',
    searchPlaceholder = 'Search...',
    disabled = false,
    onOpen = null,
    onClose = null,
    onSelect = null
} = {}) {
    const button = documentRef.createElement('button');
    button.type = 'button';
    button.disabled = disabled;
    button.setAttribute('role', 'combobox');
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    Object.assign(button.style, {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '4px',
        background: '#181818',
        color: '#eee',
        border: '1px solid #333',
        fontSize: '11px',
        borderRadius: '3px',
        height: '24px',
        padding: '0 5px',
        outline: 'none',
        width: '100%',
        minWidth: '0',
        boxSizing: 'border-box',
        cursor: disabled ? 'default' : 'pointer',
        textAlign: 'left'
    });
    const label = documentRef.createElement('span');
    Object.assign(label.style, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    const arrow = documentRef.createElement('span');
    arrow.textContent = '\u25BE';
    button.append(label, arrow);

    let selectedValue = String(value);
    let menu = null;
    const updateLabel = () => {
        label.textContent = options.find((option) => String(option.value) === selectedValue)?.label || placeholder;
        button.title = label.textContent;
    };
    updateLabel();

    const close = () => {
        if (!menu) return;
        menu.remove();
        menu = null;
        button.setAttribute('aria-expanded', 'false');
        documentRef.removeEventListener('pointerdown', onOutsidePointerDown, true);
        documentRef.removeEventListener('keydown', onDocumentKeyDown, true);
        windowRef.removeEventListener('resize', close);
        if (onClose) onClose();
    };
    const onOutsidePointerDown = (event) => {
        if (!button.contains(event.target) && !menu?.contains(event.target)) close();
    };
    const onDocumentKeyDown = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
        button.focus();
    };
    const choose = (nextValue) => {
        selectedValue = String(nextValue);
        updateLabel();
        close();
        if (onSelect) onSelect(selectedValue);
    };
    const open = () => {
        if (disabled || menu) return;
        if (onOpen) onOpen(close);
        menu = documentRef.createElement('div');
        menu.setAttribute('role', 'listbox');
        Object.assign(menu.style, {
            position: 'fixed',
            zIndex: '10004',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '320px',
            padding: '4px',
            background: '#202020',
            border: '1px solid #454545',
            borderRadius: '4px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            boxSizing: 'border-box'
        });
        const search = documentRef.createElement('input');
        search.type = 'search';
        search.placeholder = searchPlaceholder;
        search.setAttribute('aria-label', searchPlaceholder);
        Object.assign(search.style, {
            flex: '0 0 auto',
            width: '100%',
            height: '26px',
            padding: '3px 6px',
            marginBottom: '4px',
            background: '#303030',
            color: '#eee',
            border: '1px solid #555',
            borderRadius: '3px',
            fontSize: '11px',
            outline: 'none',
            boxSizing: 'border-box'
        });
        const list = documentRef.createElement('div');
        Object.assign(list.style, { minHeight: '0', overflowY: 'auto', scrollbarWidth: 'thin' });
        const renderOptions = () => {
            list.replaceChildren();
            const query = search.value.trim().toLocaleLowerCase();
            const matches = options.filter((option) => !query || String(option.label).toLocaleLowerCase().includes(query));
            if (!matches.length) {
                const empty = documentRef.createElement('div');
                empty.textContent = 'No matches';
                Object.assign(empty.style, { color: '#999', fontSize: '11px', padding: '6px' });
                list.appendChild(empty);
            }
            matches.forEach((option) => {
                const item = documentRef.createElement('button');
                item.type = 'button';
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(option.value) === selectedValue ? 'true' : 'false');
                item.textContent = option.label;
                Object.assign(item.style, {
                    display: 'block', width: '100%', padding: '5px 7px', border: '0',
                    borderRadius: '3px', background: String(option.value) === selectedValue ? '#3a4e5d' : 'transparent',
                    color: '#eee', fontSize: '11px', textAlign: 'left', cursor: 'pointer'
                });
                item.onmouseenter = () => { item.style.background = '#454545'; };
                item.onmouseleave = () => { item.style.background = String(option.value) === selectedValue ? '#3a4e5d' : 'transparent'; };
                item.onclick = (event) => {
                    event.stopPropagation();
                    choose(option.value);
                };
                list.appendChild(item);
            });
            return matches;
        };
        search.addEventListener('input', renderOptions);
        search.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            const first = renderOptions()[0];
            if (first) choose(first.value);
            event.preventDefault();
            event.stopPropagation();
        });
        menu.addEventListener('pointerdown', (event) => event.stopPropagation());
        menu.append(search, list);
        documentRef.body.appendChild(menu);
        const rect = button.getBoundingClientRect();
        const width = Math.min(Math.max(rect.width, 190), windowRef.innerWidth - 16);
        const left = Math.max(8, Math.min(rect.left, windowRef.innerWidth - width - 8));
        menu.style.width = `${width}px`;
        menu.style.left = `${left}px`;
        renderOptions();
        const height = Math.min(menu.scrollHeight, 320);
        const below = windowRef.innerHeight - rect.bottom - 8;
        const top = below >= Math.min(height, 160) ? rect.bottom + 2 : rect.top - height - 2;
        menu.style.top = `${Math.max(8, Math.min(top, windowRef.innerHeight - height - 8))}px`;
        button.setAttribute('aria-expanded', 'true');
        documentRef.addEventListener('pointerdown', onOutsidePointerDown, true);
        documentRef.addEventListener('keydown', onDocumentKeyDown, true);
        windowRef.addEventListener('resize', close);
        search.focus();
    };
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (menu) close();
        else open();
    });
    return { element: button, close };
}
