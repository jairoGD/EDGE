function normalizeAssetPath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function splitAssetPath(pathValue) {
    const path = normalizeAssetPath(pathValue);
    const slashIndex = path.lastIndexOf('/');
    return {
        path,
        parentPath: slashIndex >= 0 ? path.slice(0, slashIndex) : '',
        name: slashIndex >= 0 ? path.slice(slashIndex + 1) : path
    };
}

function splitAssetName(nameValue, isDirectory = false) {
    const name = String(nameValue || '');
    if (isDirectory) return { baseName: name, extension: '' };
    const terrainExtension = '.terrain.model';
    if (name.toLowerCase().endsWith(terrainExtension)) {
        return {
            baseName: name.slice(0, -terrainExtension.length),
            extension: name.slice(-terrainExtension.length)
        };
    }
    const dotIndex = name.lastIndexOf('.');
    if (dotIndex <= 0) return { baseName: name, extension: '' };
    return {
        baseName: name.slice(0, dotIndex),
        extension: name.slice(dotIndex)
    };
}

function validateBatchRenameBaseName(value) {
    const name = String(value || '').trim();
    if (!name) throw new Error('Name cannot be empty.');
    if (name === '.' || name === '..') throw new Error(`"${name}" is not a valid name.`);
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) throw new Error(`"${name}" contains invalid filename characters.`);
    if (/[. ]$/.test(name)) throw new Error(`"${name}" cannot end with a dot or space.`);
    return name;
}

function replaceAllLiteral(value, find, replacement) {
    return String(value || '').split(String(find || '')).join(String(replacement || ''));
}

export function createAssetBatchRenamePlans(entries, settings = {}) {
    const sourceEntries = Array.isArray(entries) ? entries : [];
    if (sourceEntries.length === 0) return [];

    const operation = settings.operation === 'setName' ? 'setName' : 'findReplace';
    const find = String(settings.find || '');
    const replacement = String(settings.replace || '');
    const setName = String(settings.name || '').trim();
    if (operation === 'findReplace' && !find) throw new Error('Enter text to find.');
    if (operation === 'setName') validateBatchRenameBaseName(setName);

    const numberWidth = Math.max(2, String(sourceEntries.length).length);
    const plans = sourceEntries.map((entry, index) => {
        const source = splitAssetPath(entry && entry.path);
        if (!source.path || !source.name) throw new Error('One of the selected assets has an invalid path.');
        const isDirectory = entry && entry.isDirectory === true;
        const { baseName, extension } = splitAssetName(source.name, isDirectory);
        const nextBaseName = operation === 'setName'
            ? `${setName} ${String(index + 1).padStart(numberWidth, '0')}`
            : replaceAllLiteral(baseName, find, replacement);
        const cleanBaseName = validateBatchRenameBaseName(nextBaseName);
        const newName = `${cleanBaseName}${extension}`;
        const newPath = normalizeAssetPath(`${source.parentPath}/${newName}`);
        return {
            oldPath: source.path,
            newPath,
            oldName: source.name,
            newName,
            parentPath: source.parentPath,
            extension,
            isDirectory,
            changed: source.name !== newName
        };
    });

    const targetPaths = new Set();
    plans.forEach((plan) => {
        const targetKey = plan.newPath.toLowerCase();
        if (targetPaths.has(targetKey)) throw new Error(`More than one item would be named "${plan.newName}".`);
        targetPaths.add(targetKey);
    });

    const sourcePaths = plans.map((plan) => plan.oldPath.toLowerCase()).sort((a, b) => a.length - b.length);
    for (let index = 0; index < sourcePaths.length; index += 1) {
        for (let nestedIndex = index + 1; nestedIndex < sourcePaths.length; nestedIndex += 1) {
            if (sourcePaths[nestedIndex].startsWith(`${sourcePaths[index]}/`)) {
                throw new Error('A folder and one of its children cannot be batch renamed together.');
            }
        }
    }

    return plans;
}

export function showAssetBatchRenameDialog(documentRef, entries) {
    if (!documentRef) return Promise.resolve(null);
    const overlay = documentRef.getElementById('asset-batch-rename-overlay');
    const operationInput = documentRef.getElementById('asset-batch-rename-operation');
    const findRow = documentRef.getElementById('asset-batch-rename-find-row');
    const nameRow = documentRef.getElementById('asset-batch-rename-name-row');
    const findInput = documentRef.getElementById('asset-batch-rename-find');
    const replaceInput = documentRef.getElementById('asset-batch-rename-replace');
    const nameInput = documentRef.getElementById('asset-batch-rename-name');
    const countLabel = documentRef.getElementById('asset-batch-rename-count');
    const preview = documentRef.getElementById('asset-batch-rename-preview');
    const errorLabel = documentRef.getElementById('asset-batch-rename-error');
    const cancelButton = documentRef.getElementById('asset-batch-rename-cancel');
    const applyButton = documentRef.getElementById('asset-batch-rename-apply');
    if (!overlay || !operationInput || !findRow || !nameRow || !findInput || !replaceInput || !nameInput
        || !countLabel || !preview || !errorLabel || !cancelButton || !applyButton) {
        return Promise.resolve(null);
    }

    const selectedEntries = Array.isArray(entries) ? entries : [];
    operationInput.value = 'findReplace';
    findInput.value = '';
    replaceInput.value = '';
    nameInput.value = 'Asset';
    countLabel.textContent = `${selectedEntries.length} selected items`;

    return new Promise((resolve) => {
        let currentSettings = null;

        const close = (value) => {
            overlay.style.display = 'none';
            overlay.onmousedown = null;
            overlay.onkeydown = null;
            operationInput.onchange = null;
            findInput.oninput = null;
            replaceInput.oninput = null;
            nameInput.oninput = null;
            cancelButton.onclick = null;
            applyButton.onclick = null;
            resolve(value);
        };

        const refreshPreview = () => {
            const setNameMode = operationInput.value === 'setName';
            findRow.style.display = setNameMode ? 'none' : 'grid';
            nameRow.style.display = setNameMode ? 'grid' : 'none';
            currentSettings = {
                operation: setNameMode ? 'setName' : 'findReplace',
                find: findInput.value,
                replace: replaceInput.value,
                name: nameInput.value
            };
            preview.innerHTML = '';
            errorLabel.textContent = '';

            try {
                const plans = createAssetBatchRenamePlans(selectedEntries, currentSettings);
                plans.forEach((plan) => {
                    const row = documentRef.createElement('div');
                    row.className = 'asset-batch-rename-preview-row';
                    const oldName = documentRef.createElement('span');
                    oldName.textContent = plan.oldName;
                    oldName.title = plan.oldPath;
                    const arrow = documentRef.createElement('span');
                    arrow.className = 'asset-batch-rename-preview-arrow';
                    arrow.textContent = '\u2192';
                    const newName = documentRef.createElement('span');
                    newName.textContent = plan.newName;
                    newName.title = plan.newPath;
                    row.append(oldName, arrow, newName);
                    preview.appendChild(row);
                });
                const changedCount = plans.filter((plan) => plan.changed).length;
                applyButton.disabled = changedCount === 0;
                if (changedCount === 0) errorLabel.textContent = 'No selected names would change.';
            } catch (error) {
                applyButton.disabled = true;
                errorLabel.textContent = error && error.message ? error.message : String(error);
            }
        };

        operationInput.onchange = refreshPreview;
        findInput.oninput = refreshPreview;
        replaceInput.oninput = refreshPreview;
        nameInput.oninput = refreshPreview;
        cancelButton.onclick = () => close(null);
        applyButton.onclick = () => {
            if (!applyButton.disabled && currentSettings) close({ ...currentSettings });
        };
        overlay.onmousedown = (event) => {
            if (event.target === overlay) close(null);
        };
        overlay.onkeydown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                close(null);
            } else if (event.key === 'Enter' && !applyButton.disabled) {
                event.preventDefault();
                close({ ...currentSettings });
            }
        };

        refreshPreview();
        overlay.style.display = 'flex';
        overlay.tabIndex = -1;
        overlay.focus();
        setTimeout(() => findInput.focus(), 0);
    });
}
