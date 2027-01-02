import { GLOBAL_VARIABLE_TYPES, VARIABLE_TYPE_CATEGORIES } from '../../shared/DatabaseFieldTypes.js?v=2';

const categoryTypes = Object.entries(VARIABLE_TYPE_CATEGORIES);
const installedDocuments = new WeakSet();

export function renderVariableTypePicker(type, className) {
    const value = GLOBAL_VARIABLE_TYPES.includes(type) ? type : 'String';
    return `<button type="button" class="variable-type-picker ${className}" value="${value}"
        aria-label="Variable type: ${value}" aria-haspopup="dialog" aria-expanded="false">${value}</button>`;
}

export function installVariableTypePicker(documentRef) {
    if (installedDocuments.has(documentRef)) return;
    installedDocuments.add(documentRef);
    let popup;
    let anchor;

    function openPicker(button) {
        if (popup?.matches(':popover-open')) {
            popup.hidePopover();
            if (anchor === button) return;
        }
        if (!popup) {
            popup = documentRef.createElement('div');
            popup.className = 'variable-type-menu';
            popup.popover = 'auto';
            popup.setAttribute('role', 'dialog');
            popup.setAttribute('aria-label', 'Variable types');
            popup.addEventListener('beforetoggle', event => {
                if (event.newState === 'closed') anchor?.setAttribute('aria-expanded', 'false');
            });
            popup.addEventListener('click', event => {
                const choice = event.target.closest('[data-variable-type]');
                if (!choice || !anchor?.isConnected) return;
                const button = anchor;
                popup.hidePopover();
                if (button.value === choice.dataset.variableType) return;
                button.value = choice.dataset.variableType;
                button.dispatchEvent(new Event('change', { bubbles: true }));
            });
            documentRef.body.append(popup);
        }
        anchor = button;
        popup.innerHTML = categoryTypes.map(([label, types], index) => `
            <details ${index === 0 || types.includes(button.value) ? 'open' : ''}>
                <summary>${label}</summary>
                ${types.map(type => `<button type="button" data-variable-type="${type}" aria-pressed="${type === button.value}">${type}</button>`).join('')}
            </details>`).join('');

        const { left, top, bottom } = button.getBoundingClientRect();
        const { clientWidth, clientHeight } = documentRef.documentElement;
        const width = Math.min(220, clientWidth - 16);
        const below = clientHeight - bottom;
        const above = top;
        const openAbove = below < 240 && above > below;
        Object.assign(popup.style, {
            left: `${Math.max(8, Math.min(left, clientWidth - width - 8))}px`,
            top: openAbove ? 'auto' : `${bottom + 4}px`,
            bottom: openAbove ? `${clientHeight - top + 4}px` : 'auto',
            width: `${width}px`,
            maxHeight: `${Math.max(0, Math.min(360, (openAbove ? above : below) - 12))}px`
        });
        button.setAttribute('aria-expanded', 'true');
        popup.showPopover({ source: button });
        popup.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }

    documentRef.addEventListener('click', event => {
        const button = event.target.closest('.variable-type-picker');
        if (button) openPicker(button);
    });
}
