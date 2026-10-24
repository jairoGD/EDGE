const ACTION_ICONS = Object.freeze({
    action: 'engine/editor/ui/icons/action.svg',
    actionsrc: 'engine/editor/ui/icons/actionsrc.svg'
});

export function getActionPickerEntries(paths, query = '') {
    const search = String(query || '').trim().toLocaleLowerCase();
    return (Array.isArray(paths) ? paths : []).map((path) => {
        const normalized = String(path || '').replace(/\\/g, '/');
        const filename = normalized.slice(normalized.lastIndexOf('/') + 1);
        const match = filename.match(/^(.*)\.(actionsrc|action)$/i);
        if (!match) return null;
        return { path: normalized, name: match[1], extension: match[2].toLowerCase() };
    }).filter((entry) => entry && (!search || `${entry.name}.${entry.extension}`.toLocaleLowerCase().includes(search)));
}

export function createActionEditorActionPicker({
    documentRef, windowRef, onSelect, onOpen,
    emptyLabel = 'None', ariaLabel = 'Active action for the selected object or widget'
}) {
    const wrap = documentRef.createElement('div');
    wrap.className = 'action-editor-picker';
    const trigger = documentRef.createElement('button');
    trigger.type = 'button';
    trigger.className = 'action-editor-picker-trigger';
    trigger.setAttribute('aria-label', ariaLabel);
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const selectedIcon = documentRef.createElement('span');
    selectedIcon.className = 'action-editor-picker-icon';
    const selectedName = documentRef.createElement('span');
    selectedName.className = 'action-editor-picker-name';
    selectedName.textContent = emptyLabel;
    const chevron = documentRef.createElement('span');
    chevron.className = 'action-editor-picker-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '▾';
    trigger.append(selectedIcon, selectedName, chevron);

    const menu = documentRef.createElement('div');
    menu.className = 'action-editor-picker-menu';
    menu.hidden = true;
    const search = documentRef.createElement('input');
    search.type = 'search';
    search.className = 'action-editor-picker-search';
    search.placeholder = 'Search actions...';
    search.setAttribute('aria-label', 'Search actions by name');
    search.autocomplete = 'off';
    const list = documentRef.createElement('div');
    list.className = 'action-editor-picker-list';
    list.setAttribute('role', 'listbox');
    menu.append(search, list);
    wrap.append(trigger, menu);

    let paths = [];
    let value = '';

    function setIcon(element, extension) {
        element.hidden = !extension;
        element.style.setProperty('--action-icon', extension ? `url('${ACTION_ICONS[extension]}')` : 'none');
    }

    function updateSelected() {
        const entry = getActionPickerEntries([value])[0];
        selectedName.textContent = entry?.name || emptyLabel;
        setIcon(selectedIcon, entry?.extension);
        trigger.title = entry ? `${entry.name}.${entry.extension}\n${entry.path}` : 'Choose an action';
    }

    function close({ restoreFocus = false } = {}) {
        if (menu.hidden) return;
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) trigger.focus();
    }

    function select(path) {
        close({ restoreFocus: true });
        onSelect?.(path);
    }

    function createOption(path, name, extension) {
        const option = documentRef.createElement('button');
        option.type = 'button';
        option.className = 'action-editor-picker-option';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(path.toLowerCase() === value.toLowerCase()));
        const icon = documentRef.createElement('span');
        icon.className = 'action-editor-picker-icon';
        setIcon(icon, extension);
        const label = documentRef.createElement('span');
        label.className = 'action-editor-picker-option-name';
        label.textContent = name;
        option.append(icon, label);
        option.title = path || 'Clear the active action';
        option.addEventListener('click', () => select(path));
        return option;
    }

    function positionMenu() {
        const rect = trigger.getBoundingClientRect();
        const width = 250;
        menu.style.left = `${Math.max(4, Math.min(rect.left, (windowRef.innerWidth || 1200) - width - 4))}px`;
        const menuHeight = menu.getBoundingClientRect().height;
        const viewportHeight = windowRef.innerHeight || 800;
        const openAbove = viewportHeight - rect.bottom < menuHeight + 8 && rect.top > viewportHeight - rect.bottom;
        menu.style.top = `${openAbove
            ? Math.max(4, rect.top - menuHeight - 4)
            : Math.max(4, Math.min(rect.bottom + 4, viewportHeight - menuHeight - 4))}px`;
    }

    function render() {
        const query = search.value.trim().toLocaleLowerCase();
        const options = [];
        if (!query || 'none'.includes(query)) options.push(createOption('', 'None', ''));
        getActionPickerEntries(paths, query).forEach((entry) => {
            options.push(createOption(entry.path, entry.name, entry.extension));
        });
        if (options.length) list.replaceChildren(...options);
        else {
            const empty = documentRef.createElement('div');
            empty.className = 'action-editor-picker-empty';
            empty.textContent = 'No matching actions';
            list.replaceChildren(empty);
        }
        if (!menu.hidden) positionMenu();
    }

    function open() {
        if (trigger.disabled) return;
        menu.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        search.value = '';
        render();
        search.focus();
        onOpen?.();
    }

    trigger.addEventListener('click', () => (menu.hidden ? open() : close()));
    search.addEventListener('input', render);
    const onKeyDown = (event) => {
        if (menu.hidden || !wrap.contains(documentRef.activeElement)) return;
        if (event.key === 'Escape') {
            close({ restoreFocus: true });
        } else if (event.key === 'Enter') {
            const option = documentRef.activeElement === search
                ? list.querySelector('.action-editor-picker-option')
                : documentRef.activeElement;
            option?.click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const options = Array.from(list.querySelectorAll('.action-editor-picker-option'));
            if (options.length) {
                const index = options.indexOf(documentRef.activeElement);
                const next = index < 0
                    ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
                    : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
                options[next].focus();
            }
        } else {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation?.();
    };
    const onPointerDown = (event) => {
        if (!menu.hidden && !wrap.contains(event.target)) close();
    };
    windowRef.addEventListener('keydown', onKeyDown, true);
    windowRef.addEventListener('pointerdown', onPointerDown, true);
    updateSelected();

    return {
        element: wrap,
        setItems(nextPaths) { paths = Array.isArray(nextPaths) ? nextPaths.slice() : []; if (!menu.hidden) render(); },
        setValue(nextValue) { value = String(nextValue || '').replace(/\\/g, '/'); updateSelected(); if (!menu.hidden) render(); },
        setDisabled(disabled) { trigger.disabled = disabled === true; if (trigger.disabled) close(); },
        close,
        destroy() {
            windowRef.removeEventListener('keydown', onKeyDown, true);
            windowRef.removeEventListener('pointerdown', onPointerDown, true);
        }
    };
}
