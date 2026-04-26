import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createContextMenuController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__contextMenuController) return windowRef.__contextMenuController;

    const getMenuElement = () => documentRef.getElementById(options.menuId || 'context-menu');
    const hideOutsideSelector = options.hideOutsideSelector || '#asset-browser';

    function showContextMenu(event, items = []) {
        if (!event) return;
        event.preventDefault();
        event.stopPropagation();

        const menu = getMenuElement();
        if (!menu) return;

        menu.innerHTML = '';

        items.forEach((item) => {
            if (item && item.separator) {
                const sep = documentRef.createElement('div');
                sep.className = 'menu-separator';
                menu.appendChild(sep);
                return;
            }

            const el = documentRef.createElement('div');
            const isDisabled = !!(item && item.disabled);
            el.className = `menu-item${isDisabled ? ' disabled' : ''}`;
            el.innerHTML = item && item.label ? item.label : '';
            if (isDisabled) {
                el.style.opacity = '0.55';
                el.style.cursor = 'default';
            }
            el.onclick = () => {
                if (isDisabled) return;
                hideContextMenu();
                if (item && typeof item.action === 'function') item.action();
            };
            menu.appendChild(el);
        });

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
