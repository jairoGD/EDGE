import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createFilePickerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);
    const storage = options.storage || (windowRef ? windowRef.localStorage : globalThis.localStorage);

    if (!windowRef || !documentRef) return null;
    if (windowRef.__filePickerController) return windowRef.__filePickerController;

    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(...args);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(...args);
        return String(args[0] || '').replace(/\\/g, '/');
    };
    const uiIcon = (...args) => {
        if (typeof options.uiIcon === 'function') return options.uiIcon(...args);
        if (typeof windowRef.uiIcon === 'function') return windowRef.uiIcon(...args);
        return '';
    };

    let pickerCurrentPath = 'C:/';
    let pickerCallback = null;
    let pickerSelectedPath = null;
    let pickerSelectedPaths = new Set();
    let pickerMultiSelect = false;
    let pickerRangeAnchorPath = null;
    let pickerAllowedExtensions = null;
    let pickerRootPath = null;
    let pickerRootLabel = '';
    let pickerConfirmLabel = '';
    let pickerFileNameConfig = null;
    let quickAccessEntries = [];
    const PICKER_LAST_PATH_KEY = 'EDGE_picker_last_path';
    const STORAGE_ICON_PATH = 'engine/editor/ui/icons/storage.svg';
    const DESKTOP_ICON_PATH = 'engine/editor/ui/icons/desktop.svg';

    function getOverlayEl() { return documentRef.getElementById('modal-overlay'); }
    function getTitleEl() { return documentRef.getElementById('modal-title'); }
    function getPathInputEl() { return documentRef.getElementById('modal-path-input'); }
    function getSearchInputEl() { return documentRef.getElementById('modal-search-input'); }
    function getBodyEl() { return documentRef.getElementById('modal-body'); }
    function getConfirmBtnEl() { return documentRef.getElementById('modal-confirm-btn'); }
    function getQuickAccessListEl() { return documentRef.getElementById('modal-quick-access-list'); }
    function getFooterEl() { return documentRef.getElementById('modal-footer'); }

    function normalizePickerPath(value) {
        let normalized = String(value || '').trim().replace(/\\/g, '/');
        if (!normalized) return normalized;

        if (typeof options.normalizePath === 'function') {
            normalized = String(options.normalizePath(normalized) || normalized).replace(/\\/g, '/');
        } else if (typeof windowRef.normalizePath === 'function') {
            normalized = String(windowRef.normalizePath(normalized) || normalized).replace(/\\/g, '/');
        }

        if (/^[a-zA-Z]:$/.test(normalized)) normalized = `${normalized}/`;

        const driveMatch = normalized.match(/^([a-zA-Z]:)(\/.*)?$/);
        const hasLeadingSlash = !driveMatch && normalized.startsWith('/');
        const drivePrefix = driveMatch ? `${driveMatch[1].charAt(0).toUpperCase()}:` : '';
        const remainder = driveMatch ? (driveMatch[2] || '/') : normalized;
        const hadTrailingSlash = /\/$/.test(remainder);

        const collapsedSegments = [];
        String(remainder || '').split('/').forEach((segment) => {
            const safeSegment = String(segment || '').trim();
            if (!safeSegment || safeSegment === '.') return;
            if (safeSegment === '..') {
                if (collapsedSegments.length > 0) collapsedSegments.pop();
                return;
            }
            collapsedSegments.push(safeSegment);
        });

        if (drivePrefix) {
            let rebuilt = `${drivePrefix}/`;
            if (collapsedSegments.length > 0) rebuilt += collapsedSegments.join('/');
            if (hadTrailingSlash && collapsedSegments.length > 0) rebuilt += '/';
            return rebuilt;
        }

        if (hasLeadingSlash) {
            let rebuilt = '/';
            if (collapsedSegments.length > 0) rebuilt += collapsedSegments.join('/');
            if (hadTrailingSlash && collapsedSegments.length > 0) rebuilt += '/';
            return rebuilt;
        }

        let rebuilt = collapsedSegments.join('/');
        if (hadTrailingSlash && rebuilt) rebuilt += '/';
        return rebuilt;
    }

    function normalizeComparablePath(value) {
        return normalizePickerPath(value).replace(/\/+$/g, '').toLowerCase();
    }

    function isImageFileName(fileName) {
        const normalized = String(fileName || '').trim().toLowerCase();
        return /\.(png|jpe?g|gif|webp|bmp|svg|tga|ico)$/i.test(normalized);
    }

    function normalizeAllowedExtensions(allowedExtensions) {
        if (!Array.isArray(allowedExtensions)) return allowedExtensions;
        const normalized = allowedExtensions
            .map((extension) => String(extension || '').trim().toLowerCase())
            .filter(Boolean)
            .map((extension) => extension.startsWith('.') ? extension : `.${extension}`);
        const uniqueExtensions = Array.from(new Set(normalized));
        return uniqueExtensions.length > 0 ? uniqueExtensions : null;
    }

    function normalizeFileNameExtension(value) {
        const extension = String(value || '').trim();
        if (!extension) return '';
        return extension.startsWith('.') ? extension : `.${extension}`;
    }

    function stripConfiguredFileNameExtension(value, extension) {
        let fileName = String(value || '');
        const suffix = normalizeFileNameExtension(extension);
        if (!suffix) return fileName;
        while (fileName.toLowerCase().endsWith(suffix.toLowerCase())) {
            fileName = fileName.slice(0, -suffix.length);
        }
        return fileName;
    }

    function setPickerFileNameValue(value) {
        if (!pickerFileNameConfig?.enabled) return;
        const fileName = stripConfiguredFileNameExtension(value, pickerFileNameConfig.extension);
        pickerFileNameConfig.value = fileName;
        const input = documentRef.getElementById('modal-file-name-input');
        if (input && input.value !== fileName) input.value = fileName;
        updateConfirmButtonLabel();
    }

    function buildFilePreviewUrl(filePath) {
        const normalized = normalizePickerPath(filePath);
        return '/fs/read?path=' + encodeURIComponent(normalized);
    }

    function toDriveRootPath(value) {
        const normalized = String(value || '').replace(/\\/g, '/');
        const match = normalized.match(/^([a-zA-Z]):(?:\/|\\|$)/);
        if (!match) return null;
        return `${match[1].toUpperCase()}:/`;
    }

    function isSameOrChildPath(targetPath, basePath) {
        const target = normalizeComparablePath(targetPath || '');
        const base = normalizeComparablePath(basePath || '');
        if (!target || !base) return false;
        return target === base || target.startsWith(base + '/');
    }

    function getDefaultConfirmLabel() {
        return pickerAllowedExtensions && pickerAllowedExtensions.length > 0 ? 'Import' : 'Select Folder';
    }

    function canConfirmSelection() {
        if (pickerFileNameConfig && pickerFileNameConfig.enabled) {
            return String(pickerFileNameConfig.value || '').trim().length > 0;
        }
        if (pickerMultiSelect) {
            return pickerSelectedPaths.size > 0;
        }
        if (pickerAllowedExtensions && pickerAllowedExtensions.length > 0) {
            return !!pickerSelectedPath;
        }
        return true;
    }

    function updateConfirmButtonVisualState(btn) {
        if (!btn) return;
        const isReady = canConfirmSelection();
        btn.classList.toggle('modal-btn-primary', isReady);
        btn.classList.toggle('modal-btn-cancel', !isReady);
    }

    function updateConfirmButtonLabel() {
        const btn = getConfirmBtnEl();
        if (!btn) return;
        const baseLabel = pickerConfirmLabel || getDefaultConfirmLabel();
        if (pickerMultiSelect) {
            const selectedCount = pickerSelectedPaths.size;
            btn.innerText = selectedCount > 0 ? `${baseLabel} (${selectedCount})` : baseLabel;
        } else {
            btn.innerText = baseLabel;
        }
        updateConfirmButtonVisualState(btn);
    }

    function ensureFooterControls() {
        const footer = getFooterEl();
        const confirmBtn = getConfirmBtnEl();
        if (!footer || !confirmBtn) return null;

        let controls = documentRef.getElementById('modal-footer-extra');
        if (!controls) {
            controls = documentRef.createElement('div');
            controls.id = 'modal-footer-extra';
            Object.assign(controls.style, {
                marginRight: 'auto',
                display: 'none',
                alignItems: 'center',
                gap: '8px',
                minWidth: '0'
            });
            footer.insertBefore(controls, footer.firstChild);
        }
        return controls;
    }

    function updateFooterControls() {
        const controls = ensureFooterControls();
        if (!controls) return;

        controls.innerHTML = '';
        if (!pickerFileNameConfig || !pickerFileNameConfig.enabled) {
            controls.style.display = 'none';
            updateConfirmButtonLabel();
            return;
        }

        controls.style.display = 'flex';

        const label = documentRef.createElement('label');
        label.textContent = pickerFileNameConfig.label || 'File Name';
        Object.assign(label.style, {
            color: 'var(--editor-text-soft)',
            fontSize: '11px',
            whiteSpace: 'nowrap'
        });
        controls.appendChild(label);

        const input = documentRef.createElement('input');
        input.type = 'text';
        input.id = 'modal-file-name-input';
        input.value = pickerFileNameConfig.value || '';
        input.placeholder = pickerFileNameConfig.placeholder || 'File name';
        Object.assign(input.style, {
            width: '240px',
            maxWidth: '36vw',
            background: 'var(--editor-surface-1)',
            color: 'var(--editor-text)',
            border: '1px solid var(--editor-border-strong)',
            padding: '6px 8px',
            borderRadius: '3px',
            outline: 'none'
        });
        input.oninput = () => {
            setPickerFileNameValue(input.value);
        };
        input.onkeydown = (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                confirmPicker();
            }
        };
        controls.appendChild(input);

        if (pickerFileNameConfig.extension) {
            const extension = documentRef.createElement('span');
            extension.textContent = pickerFileNameConfig.extension;
            extension.title = 'The file extension is added automatically';
            Object.assign(extension.style, {
                color: 'var(--editor-text-soft)',
                fontSize: '12px',
                whiteSpace: 'nowrap',
                marginLeft: '-5px'
            });
            controls.appendChild(extension);
        }

        updateConfirmButtonLabel();
    }

    function createQuickAccessRow({ label, path, iconType = 'drive', disabled = false }) {
        const row = documentRef.createElement('div');
        row.className = 'sidebar-drive-item';
        if (disabled) row.classList.add('disabled');

        if (iconType === 'drive') {
            const iconImg = documentRef.createElement('img');
            iconImg.className = 'sidebar-drive-icon-img';
            iconImg.src = STORAGE_ICON_PATH;
            iconImg.alt = '';
            row.appendChild(iconImg);
        } else if (iconType === 'desktop') {
            const iconImg = documentRef.createElement('img');
            iconImg.className = 'sidebar-drive-icon-img';
            iconImg.src = DESKTOP_ICON_PATH;
            iconImg.alt = '';
            row.appendChild(iconImg);
        } else {
            const iconGlyph = documentRef.createElement('span');
            iconGlyph.className = 'sidebar-drive-icon-glyph icon-glyph';
            iconGlyph.innerHTML = uiIcon('folder');
            row.appendChild(iconGlyph);
        }

        const text = documentRef.createElement('span');
        text.textContent = label;
        row.appendChild(text);

        if (!disabled && path) {
            row.onclick = () => loadPicker(path);
        }

        return row;
    }

    function updateQuickAccessSelection() {
        if (!quickAccessEntries || quickAccessEntries.length === 0) return;
        const currentComparable = normalizeComparablePath(pickerCurrentPath || '');
        let bestEntry = null;
        let bestScore = -1;

        quickAccessEntries.forEach((entry) => {
            if (!entry || !entry.element) return;
            const entryComparable = normalizeComparablePath(entry.path || '');
            if (!entryComparable) return;
            if (!isSameOrChildPath(currentComparable, entryComparable)) return;

            // Keep one active row: prefer exact path, otherwise the deepest parent path.
            const isExact = currentComparable === entryComparable;
            const depthScore = entryComparable.length;
            const score = isExact ? (100000 + depthScore) : depthScore;
            if (score > bestScore) {
                bestScore = score;
                bestEntry = entry;
            }
        });

        quickAccessEntries.forEach((entry) => {
            if (!entry || !entry.element) return;
            entry.element.classList.toggle('active', entry === bestEntry);
        });
    }

    async function fetchSystemDrives() {
        try {
            const response = await windowRef.fetch('/fs/drives');
            if (response.ok) {
                const data = await response.json();
                if (Array.isArray(data.items) && data.items.length > 0) {
                    return data.items
                        .map((entry) => {
                            const root = toDriveRootPath(entry.path || '');
                            if (!root) return null;
                            return {
                                name: entry.name || `Local Disk (${root.replace('/', '')})`,
                                path: root
                            };
                        })
                        .filter(Boolean)
                        .sort((a, b) => a.path.localeCompare(b.path));
                }
            }
        } catch (_error) {
            // fallback below
        }

        const fallbackRoot = toDriveRootPath(pickerCurrentPath) || 'C:/';
        return [{ name: `Local Disk (${fallbackRoot.replace('/', '')})`, path: fallbackRoot }];
    }


    async function fetchSpecialDirectories() {
        try {
            const response = await windowRef.fetch('/fs/special_dirs');
            if (response.ok) {
                const data = await response.json();
                if (Array.isArray(data.items)) {
                    return data.items
                        .map((entry) => ({
                            name: String(entry && entry.name || '').trim(),
                            path: normalizePickerPath(entry && entry.path || '')
                        }))
                        .filter((entry) => entry.name && entry.path)
                        .sort((a, b) => a.name.localeCompare(b.name));
                }
            }
        } catch (_error) {
            // fallback below
        }

        return [];
    }

    async function renderQuickAccess() {
        const listEl = getQuickAccessListEl();
        if (!listEl) return;

        listEl.innerHTML = '';
        quickAccessEntries = [];

        if (pickerRootPath) {
            const lockedRoot = normalizePickerPath(pickerRootPath);
            const rootRow = createQuickAccessRow({
                label: pickerRootLabel || 'Project Root',
                path: lockedRoot,
                iconType: 'folder'
            });
            quickAccessEntries.push({ path: lockedRoot, element: rootRow });
            listEl.appendChild(rootRow);
            updateQuickAccessSelection();
            return;
        }

        const loadingRow = documentRef.createElement('div');
        loadingRow.className = 'sidebar-drive-item disabled';
        loadingRow.textContent = 'Loading locations...';
        listEl.appendChild(loadingRow);

        const drives = await fetchSystemDrives();
        listEl.innerHTML = '';

        drives.forEach((drive) => {
            const row = createQuickAccessRow({
                label: drive.name,
                path: drive.path,
                iconType: 'drive'
            });
            quickAccessEntries.push({ path: drive.path, element: row });
            listEl.appendChild(row);
        });


        const specialDirs = await fetchSpecialDirectories();
        specialDirs.forEach((entry) => {
            const row = createQuickAccessRow({
                label: entry.name,
                path: entry.path,
                iconType: entry.name === 'Desktop' ? 'desktop' : 'folder'
            });
            quickAccessEntries.push({ path: entry.path, element: row });
            listEl.appendChild(row);
        });

        const projectRoot = normalizePath(windowRef.projectRoot || '');
        const hasProjectRoot = !!projectRoot;
        const projectRootRow = createQuickAccessRow({
            label: 'Project Root',
            path: hasProjectRoot ? projectRoot : '',
            iconType: 'folder',
            disabled: !hasProjectRoot
        });
        if (hasProjectRoot) quickAccessEntries.push({ path: projectRoot, element: projectRootRow });
        listEl.appendChild(projectRootRow);

        updateQuickAccessSelection();
    }

    function showPicker(title, startPath, callback, allowedExtensions = null, pickerOptions = null) {
        const overlay = getOverlayEl();
        const titleEl = getTitleEl();
        if (overlay) overlay.style.display = 'flex';
        if (titleEl) titleEl.innerText = title;
        const searchInput = getSearchInputEl();
        if (searchInput) searchInput.value = '';
        pickerCallback = callback;
        pickerAllowedExtensions = normalizeAllowedExtensions(allowedExtensions);
        pickerSelectedPath = null;
        pickerSelectedPaths.clear();
        pickerMultiSelect = !!(pickerOptions && pickerOptions.multiSelect);
        pickerRangeAnchorPath = null;
        pickerRootPath = pickerOptions && pickerOptions.rootPath
            ? normalizePickerPath(pickerOptions.rootPath)
            : null;
        pickerRootLabel = pickerOptions && pickerOptions.rootLabel
            ? String(pickerOptions.rootLabel)
            : '';
        pickerConfirmLabel = pickerOptions && pickerOptions.confirmLabel
            ? String(pickerOptions.confirmLabel)
            : '';
        pickerFileNameConfig = pickerOptions && pickerOptions.fileName
            ? {
                enabled: true,
                label: String(pickerOptions.fileName.label || 'File Name'),
                placeholder: String(pickerOptions.fileName.placeholder || 'File name'),
                extension: normalizeFileNameExtension(pickerOptions.fileName.extension),
                syncWithSelection: pickerOptions.fileName.syncWithSelection === true,
                value: stripConfiguredFileNameExtension(
                    pickerOptions.fileName.value,
                    pickerOptions.fileName.extension
                )
            }
            : null;
        updateFooterControls();

        let finalStartPath = startPath;
        if (!finalStartPath || finalStartPath === 'C:/') {
            const stored = storage ? storage.getItem(PICKER_LAST_PATH_KEY) : null;
            if (stored) finalStartPath = stored;
        }
        if (!finalStartPath) finalStartPath = 'C:/';
        finalStartPath = normalizePickerPath(finalStartPath);
        if (pickerRootPath && !isSameOrChildPath(finalStartPath, pickerRootPath)) {
            finalStartPath = pickerRootPath;
        }

        renderQuickAccess();
        loadPicker(finalStartPath);
    }

    function closePicker() {
        const overlay = getOverlayEl();
        if (overlay) overlay.style.display = 'none';
        pickerCallback = null;
        pickerAllowedExtensions = null;
        pickerRootPath = null;
        pickerRootLabel = '';
        pickerConfirmLabel = '';
        pickerFileNameConfig = null;
        pickerMultiSelect = false;
        pickerSelectedPaths.clear();
        pickerRangeAnchorPath = null;
        updateFooterControls();
    }

    function confirmPicker() {
        const targetPath = pickerSelectedPath || pickerCurrentPath;
        const selectedPaths = pickerMultiSelect ? Array.from(pickerSelectedPaths.values()) : null;
        if (!canConfirmSelection()) {
            if (pickerFileNameConfig && pickerFileNameConfig.enabled) {
                if (typeof windowRef.showToast === 'function') {
                    windowRef.showToast('Enter a file name first.', 'warning');
                }
                const input = documentRef.getElementById('modal-file-name-input');
                if (input && typeof input.focus === 'function') input.focus();
                return;
            }
            if (pickerMultiSelect) {
                if (typeof windowRef.showToast === 'function') {
                    windowRef.showToast('Select at least one file.', 'warning');
                }
                return;
            }
            if (pickerAllowedExtensions && pickerAllowedExtensions.length > 0) {
                if (typeof windowRef.showToast === 'function') {
                    windowRef.showToast('Select a file first.', 'warning');
                }
                return;
            }
        }
        if (pickerMultiSelect) {
            if (!selectedPaths || selectedPaths.length === 0) {
                if (typeof windowRef.showToast === 'function') {
                    windowRef.showToast('Select at least one file.', 'warning');
                }
                return;
            }
            if (pickerRootPath) {
                const invalidPath = selectedPaths.find((path) => !isSameOrChildPath(path, pickerRootPath));
                if (invalidPath) {
                    if (typeof windowRef.showToast === 'function') {
                        windowRef.showToast('Selection must stay inside the allowed folder.', 'warning');
                    }
                    return;
                }
            }
        } else if (pickerRootPath && !isSameOrChildPath(targetPath, pickerRootPath)) {
            if (typeof windowRef.showToast === 'function') {
                windowRef.showToast('Selection must stay inside the allowed folder.', 'warning');
            }
            return;
        }
        if (pickerCallback) {
            if (pickerFileNameConfig && pickerFileNameConfig.enabled) {
                const fileName = String(pickerFileNameConfig.value || '').trim();
                if (!fileName) {
                    if (typeof windowRef.showToast === 'function') {
                        windowRef.showToast('Enter a file name first.', 'warning');
                    }
                    const input = documentRef.getElementById('modal-file-name-input');
                    if (input && typeof input.focus === 'function') input.focus();
                    return;
                }
                pickerCallback({ path: targetPath, fileName });
            } else {
                pickerCallback(pickerMultiSelect ? selectedPaths : targetPath);
            }
            closePicker();
        }
    }

    async function loadPicker(path) {
        path = normalizePickerPath(path);
        if (pickerRootPath && !isSameOrChildPath(path, pickerRootPath)) {
            path = pickerRootPath;
        }
        pickerCurrentPath = path;
        pickerSelectedPath = null;
        pickerSelectedPaths.clear();
        pickerRangeAnchorPath = null;
        const searchInput = getSearchInputEl();
        if (searchInput) searchInput.value = '';
        updateQuickAccessSelection();

        const pathInput = getPathInputEl();
        if (pathInput) pathInput.value = path;
        if (storage) storage.setItem(PICKER_LAST_PATH_KEY, path);

        const body = getBodyEl();
        if (!body) return;
        body.innerHTML = '<div style="color:var(--editor-text-muted); grid-column: 1/-1; text-align:center;">Loading...</div>';

        try {
            const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(path));
            const data = await response.json();

            body.innerHTML = '';
            const isRoot = pickerRootPath ? normalizeComparablePath(path) === normalizeComparablePath(pickerRootPath) : /^[a-zA-Z]:\/?$/.test(path);
            let upDiv = null;
            const filterableEntries = [];
            const applyEntrySelectionStyle = (entry) => {
                if (!entry || (upDiv && entry === upDiv)) return;
                const isDir = entry.dataset.isDir === 'true';
                const itemPath = normalizePickerPath(entry.dataset.itemPath || '');
                const isSelected = !isDir && (
                    pickerMultiSelect
                        ? pickerSelectedPaths.has(itemPath)
                        : pickerSelectedPath === itemPath
                );

                if (isSelected) {
                    entry.style.background = 'var(--editor-accent)';
                    entry.style.color = 'white';
                    entry.onmouseover = null;
                    entry.onmouseout = null;
                } else {
                    entry.style.background = 'transparent';
                    entry.style.color = isDir ? '#dcb67a' : 'var(--editor-text)';
                    entry.onmouseover = () => { entry.style.background = 'var(--editor-border)'; };
                    entry.onmouseout = () => { entry.style.background = 'transparent'; };
                }
            };
            const refreshAllEntrySelectionStyles = () => {
                body.querySelectorAll('.picker-item').forEach((entry) => applyEntrySelectionStyle(entry));
            };
            const getSelectableFileEntries = () => {
                return Array.from(body.querySelectorAll('.picker-item')).filter((entry) => {
                    if (!entry || (upDiv && entry === upDiv)) return false;
                    return entry.dataset.isDir !== 'true';
                });
            };
            const getEntryPath = (entry) => normalizePickerPath(entry?.dataset?.itemPath || '');
            const getEntryByPath = (pathToFind) => {
                const normalizedPath = normalizePickerPath(pathToFind || '');
                if (!normalizedPath) return null;
                const entries = getSelectableFileEntries();
                return entries.find((entry) => getEntryPath(entry) === normalizedPath) || null;
            };
            const selectSinglePath = (pathToSelect) => {
                const normalizedPath = normalizePickerPath(pathToSelect || '');
                pickerSelectedPaths.clear();
                if (normalizedPath) pickerSelectedPaths.add(normalizedPath);
                pickerRangeAnchorPath = normalizedPath || null;
            };
            const togglePathSelection = (pathToToggle) => {
                const normalizedPath = normalizePickerPath(pathToToggle || '');
                if (!normalizedPath) return;
                if (pickerSelectedPaths.has(normalizedPath)) pickerSelectedPaths.delete(normalizedPath);
                else pickerSelectedPaths.add(normalizedPath);
                pickerRangeAnchorPath = normalizedPath;
            };
            const selectRangeToPath = (targetPath, additive = false) => {
                const normalizedTargetPath = normalizePickerPath(targetPath || '');
                if (!normalizedTargetPath) return;
                const entries = getSelectableFileEntries();
                if (!entries.length) {
                    selectSinglePath(normalizedTargetPath);
                    return;
                }
                const anchorPath = normalizePickerPath(pickerRangeAnchorPath || '');
                const anchorEntry = getEntryByPath(anchorPath);
                const targetEntry = getEntryByPath(normalizedTargetPath);
                if (!anchorEntry || !targetEntry) {
                    selectSinglePath(normalizedTargetPath);
                    return;
                }

                const anchorIndex = entries.indexOf(anchorEntry);
                const targetIndex = entries.indexOf(targetEntry);
                if (anchorIndex < 0 || targetIndex < 0) {
                    selectSinglePath(normalizedTargetPath);
                    return;
                }

                const start = Math.min(anchorIndex, targetIndex);
                const end = Math.max(anchorIndex, targetIndex);
                if (!additive) pickerSelectedPaths.clear();
                for (let index = start; index <= end; index += 1) {
                    pickerSelectedPaths.add(getEntryPath(entries[index]));
                }
            };

            if (!isRoot) {
                upDiv = documentRef.createElement('div');
                upDiv.className = 'picker-item';
                upDiv.style.display = 'flex';
                upDiv.style.flexDirection = 'column';
                upDiv.style.alignItems = 'center';
                upDiv.style.justifyContent = 'center';
                upDiv.style.textAlign = 'center';
                upDiv.style.cursor = 'pointer';
                upDiv.style.padding = '10px';
                upDiv.style.borderRadius = '5px';
                upDiv.onmouseover = () => { upDiv.style.background = 'var(--editor-border)'; };
                upDiv.onmouseout = () => { upDiv.style.background = 'transparent'; };
                upDiv.onclick = () => loadPicker(path + '/..');
                upDiv.innerHTML = '<div style="font-size:24px"></div><div style="font-size:10px">Up</div>';
                body.appendChild(upDiv);
            }

            data.items.forEach((item) => {
                if (!item.isDir && pickerAllowedExtensions) {
                    const ext = item.name.split('.').pop().toLowerCase();
                    if (!pickerAllowedExtensions.includes('.' + ext)) return;
                }

                const el = documentRef.createElement('div');
                el.className = 'picker-item';
                el.dataset.isDir = item.isDir;
                el.dataset.itemName = String(item.name || '').toLowerCase();
                el.dataset.itemPath = normalizePickerPath(item.path);
                el.style.display = 'flex';
                el.style.flexDirection = 'column';
                el.style.alignItems = 'center';
                el.style.justifyContent = 'center';
                el.style.textAlign = 'center';
                el.style.cursor = 'pointer';
                el.style.padding = '10px';
                el.style.borderRadius = '5px';
                el.style.border = '1px solid transparent';
                applyEntrySelectionStyle(el);

                const preview = documentRef.createElement(item.isDir ? 'div' : (isImageFileName(item.name) ? 'img' : 'div'));
                if (item.isDir) {
                    preview.className = 'icon-glyph';
                    preview.innerHTML = uiIcon('folder');
                    preview.style.fontSize = '24px';
                } else if (preview.tagName === 'IMG') {
                    preview.src = buildFilePreviewUrl(item.path);
                    preview.alt = item.name || '';
                    preview.loading = 'lazy';
                    Object.assign(preview.style, {
                        width: '44px',
                        height: '44px',
                        objectFit: 'contain',
                        borderRadius: '4px',
                        background: 'rgba(255,255,255,0.04)',
                        padding: '2px',
                        boxSizing: 'border-box'
                    });
                    preview.onerror = () => {
                        const fallback = documentRef.createElement('div');
                        fallback.className = 'icon-glyph';
                        fallback.innerHTML = uiIcon('file');
                        fallback.style.fontSize = '24px';
                        preview.replaceWith(fallback);
                    };
                } else {
                    preview.className = 'icon-glyph';
                    preview.innerHTML = uiIcon('file');
                    preview.style.fontSize = '24px';
                }

                const label = documentRef.createElement('div');
                label.textContent = item.name;
                Object.assign(label.style, {
                    fontSize: '11px',
                    wordBreak: 'break-all',
                    maxHeight: '30px',
                    overflow: 'hidden'
                });

                el.appendChild(preview);
                el.appendChild(label);
                el.onclick = (event) => {
                    if (item.isDir) {
                        loadPicker(item.path);
                    } else {
                        const normalizedItemPath = normalizePickerPath(item.path);
                        if (pickerMultiSelect) {
                            const withCtrl = !!(event && (event.ctrlKey || event.metaKey));
                            const withShift = !!(event && event.shiftKey);
                            if (withShift) {
                                selectRangeToPath(normalizedItemPath, withCtrl);
                            } else if (withCtrl) {
                                togglePathSelection(normalizedItemPath);
                            } else {
                                selectSinglePath(normalizedItemPath);
                            }
                        } else {
                            pickerSelectedPath = normalizedItemPath;
                        }
                        if (pickerFileNameConfig?.syncWithSelection) {
                            setPickerFileNameValue(item.name);
                        }
                        refreshAllEntrySelectionStyles();
                        updateConfirmButtonLabel();
                    }
                };
                el.ondblclick = () => {
                    if (item.isDir) return;
                    if (pickerMultiSelect) return;
                    pickerSelectedPath = normalizePickerPath(item.path);
                    if (pickerFileNameConfig?.syncWithSelection) {
                        setPickerFileNameValue(item.name);
                    }
                    updateConfirmButtonLabel();
                    confirmPicker();
                };
                body.appendChild(el);
                filterableEntries.push(el);
            });

            const noMatchesEl = documentRef.createElement('div');
            noMatchesEl.style.gridColumn = '1 / -1';
            noMatchesEl.style.textAlign = 'center';
            noMatchesEl.style.color = 'var(--editor-text-soft)';
            noMatchesEl.style.fontSize = '12px';
            noMatchesEl.style.padding = '8px';
            noMatchesEl.style.display = 'none';
            noMatchesEl.textContent = 'No matching files or folders.';
            body.appendChild(noMatchesEl);

            const applySearchFilter = () => {
                const term = searchInput ? String(searchInput.value || '').trim().toLowerCase() : '';
                let visibleCount = 0;
                filterableEntries.forEach((entry) => {
                    const entryName = String(entry.dataset.itemName || '').toLowerCase();
                    const visible = !term || entryName.includes(term);
                    entry.style.display = visible ? 'flex' : 'none';
                    if (visible) visibleCount += 1;
                });
                noMatchesEl.style.display = visibleCount > 0 ? 'none' : 'block';
                if (upDiv) upDiv.style.display = 'flex';
            };

            if (searchInput) {
                searchInput.oninput = () => applySearchFilter();
                searchInput.onkeydown = (event) => {
                    if (event.key === 'Escape') {
                        searchInput.value = '';
                        applySearchFilter();
                    }
                };
            }
            applySearchFilter();

            updateConfirmButtonLabel();
        } catch (error) {
            body.innerHTML = '<div style="color:red">Error loading</div>';
        }
    }

    const controller = {
        showPicker,
        closePicker,
        confirmPicker,
        loadPicker,
        installGlobals() {
            windowRef.showPicker = showPicker;
            windowRef.closePicker = closePicker;
            windowRef.confirmPicker = confirmPicker;
            windowRef.loadPicker = loadPicker;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__filePickerController = controller;
    setEditorContextValue('filePickerController', controller);
    return controller;
}


