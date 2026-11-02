import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createContextMenuController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__contextMenuController) return windowRef.__contextMenuController;

    const getMenuElement = () => documentRef.getElementById(options.menuId || 'context-menu');
    const hideOutsideSelector = options.hideOutsideSelector || '#asset-browser';

    function createMenuItem(item) {
        if (item?.separator) {
            const separator = documentRef.createElement('div');
            separator.className = 'menu-separator';
            return separator;
        }

        const element = documentRef.createElement('div');
        const disabled = !!item?.disabled;
        const hasSubmenu = !disabled && Array.isArray(item?.submenu) && item.submenu.length > 0;
        element.className = `menu-item${disabled ? ' disabled' : ''}${hasSubmenu ? ' has-submenu' : ''}`;
        element.textContent = item?.label || '';
        if (typeof item?.checked === 'boolean') {
            element.textContent = '';
            element.setAttribute('role', 'menuitemcheckbox');
            element.setAttribute('aria-checked', String(item.checked));
            const checkbox = documentRef.createElement('input');
            checkbox.type = 'checkbox'; checkbox.checked = item.checked; checkbox.disabled = disabled;
            checkbox.tabIndex = -1;
            checkbox.style.pointerEvents = 'none'; checkbox.style.marginRight = '7px';
            const label = documentRef.createElement('span'); label.textContent = item.label || '';
            element.appendChild(checkbox); element.appendChild(label);
        }
        if (disabled) {
            element.style.opacity = '0.55';
            element.style.cursor = 'default';
        }
        element.onclick = (event) => {
            event.stopPropagation();
            if (disabled || hasSubmenu) return;
            hideContextMenu();
            item?.action?.();
        };
        if (hasSubmenu) {
            const arrow = documentRef.createElement('span');
            arrow.className = 'menu-submenu-arrow';
            arrow.textContent = '▸';
            element.appendChild(arrow);

            const submenu = documentRef.createElement('div');
            submenu.className = 'menu-submenu';
            item.submenu.forEach((child) => submenu.appendChild(createMenuItem(child)));
            element.appendChild(submenu);
            element.onmouseenter = () => {
                submenu.style.left = '100%';
                submenu.style.right = 'auto';
                submenu.style.top = '0';
                const bounds = submenu.getBoundingClientRect();
                if (bounds.right > windowRef.innerWidth) {
                    submenu.style.left = 'auto';
                    submenu.style.right = '100%';
                }
                if (bounds.bottom > windowRef.innerHeight) {
                    submenu.style.top = `${windowRef.innerHeight - bounds.bottom}px`;
                }
            };
        }
        return element;
    }

    function showContextMenu(event, items = []) {
        if (!event) return;
        event.preventDefault();
        event.stopPropagation();

        const menu = getMenuElement();
        if (!menu) return;

        menu.innerHTML = '';

        items.forEach((item) => menu.appendChild(createMenuItem(item)));

        menu.style.display = 'block';
        menu.style.left = event.clientX + 'px';
        menu.style.top = event.clientY + 'px';

        const rect = menu.getBoundingClientRect();
        if (rect.right > windowRef.innerWidth) menu.style.left = (event.clientX - rect.width) + 'px';
        if (rect.bottom > windowRef.innerHeight) menu.style.top = (event.clientY - rect.height) + 'px';
    }

    function hideContextMenu() {
        const menu = getMenuElement();
        if (menu) menu.style.display = 'none';
    }

    windowRef.addEventListener('click', hideContextMenu);
    windowRef.addEventListener('scroll', (event) => {
        event.preventDefault();
    }, { passive: false });

    windowRef.addEventListener('contextmenu', (event) => {
        if (!event.target.closest(hideOutsideSelector)) hideContextMenu();
    });

    const controller = {
        showContextMenu,
        hideContextMenu,
        installGlobals() {
            windowRef.showContextMenu = showContextMenu;
            windowRef.hideContextMenu = hideContextMenu;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__contextMenuController = controller;
    setEditorContextValue('contextMenuController', controller);
    return controller;
}
