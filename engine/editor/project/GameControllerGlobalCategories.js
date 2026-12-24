const uncategorized = 'Uncategorized';

export function normalizeGlobalVariableCategories(value) {
    const result = [];
    const seen = new Set([uncategorized.toLowerCase()]);
    for (const entry of Array.isArray(value) ? value : []) {
        const name = typeof entry === 'string' ? entry.trim() : '';
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        result.push(name);
    }
    return result;
}

export function findGlobalVariableCategory(categories, value) {
    const key = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return categories.find(name => name.toLowerCase() === key) || '';
}

export function createGlobalVariableCategoriesUI(documentRef, getPanel) {
    let categories = [];
    let nextOrder = 0;
    const groups = new Map();

    function element(tag, className, text) {
        const node = documentRef.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function categoryOf(row) {
        return row.querySelector('.gc-global-var-category').value;
    }

    function setOptions(row, category) {
        const select = row.querySelector('.gc-global-var-category');
        select.replaceChildren(...['', ...categories].map(name => {
            const option = element('option', '', name || uncategorized);
            option.value = name;
            return option;
        }));
        select.value = findGlobalVariableCategory(categories, category);
    }

    function updateGroupCounts() {
        for (const { rows, count, empty } of groups.values()) {
            count.textContent = String(rows.children.length);
            empty.hidden = rows.children.length !== 0;
        }
    }

    function insertRow(row) {
        const { rows } = groups.get(categoryOf(row));
        const next = Array.from(rows.children).find(child => Number(child.dataset.varOrder) > Number(row.dataset.varOrder));
        rows.insertBefore(row, next || null);
    }

    function renderGroups() {
        const list = getPanel()?.querySelector('#gc-vars-list');
        if (!list) return;
        const existingRows = Array.from(list.querySelectorAll('.gc-global-var-row'));
        const previous = new Map([...groups].map(([name, group]) => [name, group.details.open]));
        groups.clear();
        list.replaceChildren();

        for (const name of [...categories, '']) {
            const details = element('details', 'gc-global-var-group');
            details.open = previous.get(name) ?? true;
            const summary = element('summary', 'gc-global-var-group-header');
            const count = element('span', 'gc-global-var-group-count');
            summary.append(element('span', 'gc-global-var-group-name', name || uncategorized), count);
            const rows = element('div', 'gc-global-var-group-rows');
            const empty = element('p', 'gc-global-var-group-empty', 'No variables in this category.');
            details.append(summary, rows, empty);
            groups.set(name, { details, rows, count, empty });
            list.append(details);
        }

        for (const row of existingRows) {
            setOptions(row, categoryOf(row));
            insertRow(row);
        }
        updateGroupCounts();
    }

    function renderCategoryList() {
        const list = getPanel()?.querySelector('#gc-variable-categories-list');
        if (!list) return;
        list.replaceChildren(...categories.map(name => {
            const item = element('li', 'gc-variable-category-entry');
            const remove = element('button', 'gc-btn-small gc-remove-variable-category', 'Remove');
            remove.type = 'button';
            remove.dataset.category = name;
            remove.title = 'Remove ' + name + ' and move its variables to Uncategorized';
            remove.setAttribute('aria-label', 'Remove category ' + name);
            item.append(element('span', '', name), remove);
            return item;
        }));
    }

    function load(value) {
        categories = normalizeGlobalVariableCategories(value);
        nextOrder = 0;
        groups.clear();
        getPanel()?.querySelector('#gc-vars-list')?.replaceChildren();
        const form = getPanel()?.querySelector('#gc-variable-category-form');
        form?.reset();
        form?.querySelector('input')?.setCustomValidity('');
        renderGroups();
        renderCategoryList();
    }

    function addRow(row, category, focus) {
        if (!groups.size) renderGroups();
        if (!groups.size) return;
        row.dataset.varOrder = String(nextOrder++);
        setOptions(row, category);
        insertRow(row);
        updateGroupCounts();
        if (focus) {
            groups.get(categoryOf(row)).details.open = true;
            row.querySelector('.gc-global-var-name')?.focus();
        }
    }

    function replaceRow(row, nextRow) {
        nextRow.dataset.varOrder = row.dataset.varOrder;
        setOptions(nextRow, categoryOf(row));
        row.replaceWith(nextRow);
    }

    function installListeners() {
        documentRef.addEventListener('submit', event => {
            const form = event.target;
            if (form.id !== 'gc-variable-category-form' || !getPanel()?.contains(form)) return;
            event.preventDefault();
            const input = form.querySelector('input');
            const next = normalizeGlobalVariableCategories([...categories, input.value]);
            if (next.length === categories.length) {
                input.setCustomValidity('Enter a unique category name.');
                input.reportValidity();
                return;
            }
            input.value = '';
            categories = next;
            renderGroups();
            renderCategoryList();
            input.focus();
        });
        documentRef.addEventListener('input', event => {
            if (event.target.id === 'gc-variable-category-name') event.target.setCustomValidity('');
        });
        documentRef.addEventListener('click', event => {
            const button = event.target.closest('.gc-remove-variable-category');
            if (!button || !getPanel()?.contains(button)) return;
            categories = categories.filter(name => name !== button.dataset.category);
            renderGroups();
            if (groups.has('')) groups.get('').details.open = true;
            renderCategoryList();
            getPanel()?.querySelector('#gc-variable-category-name')?.focus();
        });
        documentRef.addEventListener('change', event => {
            const select = event.target.closest('.gc-global-var-category');
            if (!select || !getPanel()?.contains(select)) return;
            const row = select.closest('.gc-global-var-row');
            insertRow(row);
            groups.get(categoryOf(row)).details.open = true;
            updateGroupCounts();
            select.focus({ preventScroll: true });
            row.scrollIntoView({ block: 'nearest' });
        });
    }

    return {
        load, addRow, replaceRow, installListeners,
        getCategories: () => [...categories],
        removeRow(row) { row.remove(); updateGroupCounts(); }
    };
}
