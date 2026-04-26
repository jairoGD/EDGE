import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createTagController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);

    if (!windowRef || !documentRef) return null;
    if (windowRef.__tagController) return windowRef.__tagController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getProjectTags = () => (typeof options.getProjectTags === 'function' ? options.getProjectTags() : (windowRef.projectTags || []));
    const addProjectTag = (...args) => {
        if (typeof options.addProjectTag === 'function') return options.addProjectTag(...args);
        if (typeof windowRef.addProjectTag === 'function') return windowRef.addProjectTag(...args);
        return false;
    };
    const removeProjectTag = (...args) => {
        if (typeof options.removeProjectTag === 'function') return options.removeProjectTag(...args);
        if (typeof windowRef.removeProjectTag === 'function') return windowRef.removeProjectTag(...args);
        return false;
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };
    const positionAnchoredPanel = (...args) => {
        if (typeof options.positionAnchoredPanel === 'function') {
            options.positionAnchoredPanel(...args);
            return;
        }
        if (typeof windowRef.uiPositionAnchoredPanel === 'function') windowRef.uiPositionAnchoredPanel(...args);
    };
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);

    function getGameObject(uuid) {
        const engine = getEngine();
        return engine && engine.gameObjects ? engine.gameObjects.find((g) => g.uuid === uuid) : null;
    }

    function uiAddTag(uuid, tag) {
        const go = getGameObject(uuid);
        if (go && tag) {
            go.addTag(tag);
            refreshInspector();
        }
    }

    function uiRemoveTag(uuid, tag) {
        const go = getGameObject(uuid);
        if (go && tag) {
            go.removeTag(tag);
            refreshInspector();
        }
    }

    function closePopoverOnOutsideClick(popover, targetElement, onClose) {
        setTimeout(() => {
            const handler = (event) => {
                if (!popover.contains(event.target) && !targetElement.contains(event.target)) {
                    popover.remove();
                    windowRef.removeEventListener('mousedown', handler);
                    if (typeof onClose === 'function') onClose();
                }
            };
            windowRef.addEventListener('mousedown', handler);
        }, 10);
    }

    function uiShowTagPicker(uuid, targetElement) {
        const existing = documentRef.getElementById('ins-tag-picker');
        if (existing) existing.remove();

        const popover = documentRef.createElement('div');
        popover.id = 'ins-tag-picker';
        popover.className = 'ins-tag-popover';
        popover.style.width = '180px';

        const searchDiv = documentRef.createElement('div');
        searchDiv.className = 'ins-tag-popover-search';
        const searchInput = documentRef.createElement('input');
        searchInput.placeholder = 'Search or create tag...';
        searchDiv.appendChild(searchInput);
        popover.appendChild(searchDiv);

        const listDiv = documentRef.createElement('div');
        listDiv.className = 'ins-tag-popover-list';
        popover.appendChild(listDiv);

        const renderList = (filter = '') => {
            listDiv.innerHTML = '';
            const projectTags = getProjectTags();
            const filtered = projectTags.filter((tag) => tag.toLowerCase().includes(filter.toLowerCase()));

            filtered.forEach((tag) => {
                const item = documentRef.createElement('div');
                item.className = 'ins-tag-popover-item';
                item.innerText = tag;
                item.onclick = () => {
                    uiAddTag(uuid, tag);
                    popover.remove();
                };
                listDiv.appendChild(item);
            });

            if (filter) {
                const exists = projectTags.some((tag) => tag.toLowerCase() === filter.toLowerCase());
                if (!exists) {
                    const createItem = documentRef.createElement('div');
                    createItem.className = 'ins-tag-popover-item create-new';
                    createItem.innerText = `+ Create "${filter}"`;
                    createItem.onclick = async () => {
                        const editorModal = getEditorModal();
                        const newTag = editorModal ? await editorModal.prompt('Create New Tag', filter) : filter;
                        if (newTag && !getProjectTags().includes(newTag)) {
                            addProjectTag(newTag);
                            uiAddTag(uuid, newTag);
                        }
                        popover.remove();
                    };
                    listDiv.appendChild(createItem);
                }
            } else {
                const createNewItem = documentRef.createElement('div');
                createNewItem.className = 'ins-tag-popover-item create-new';
                createNewItem.innerText = '+ Create New Tag...';
                createNewItem.onclick = async () => {
                    const editorModal = getEditorModal();
                    const newTag = editorModal ? await editorModal.prompt('Create New Tag') : null;
                    if (newTag && !getProjectTags().includes(newTag)) {
                        addProjectTag(newTag);
                        uiAddTag(uuid, newTag);
                    }
                    popover.remove();
                };
                listDiv.appendChild(createNewItem);
            }
        };

        renderList();
        searchInput.oninput = (event) => renderList(event.target.value);

        documentRef.body.appendChild(popover);
        positionAnchoredPanel(popover, targetElement, { offsetY: 4, maxHeight: 320 });
        closePopoverOnOutsideClick(popover, targetElement);
        searchInput.focus();
    }

    function uiShowTagManager(targetElement) {
        const existing = documentRef.getElementById('ins-tag-manager');
        if (existing) existing.remove();

        const popover = documentRef.createElement('div');
        popover.id = 'ins-tag-manager';
        popover.className = 'ins-tag-popover';
        popover.style.width = '200px';

        const header = documentRef.createElement('div');
        header.style.padding = '8px 10px';
        header.style.background = 'var(--editor-border)';
        header.style.fontSize = '11px';
        header.style.color = 'var(--editor-text-soft)';
        header.style.fontWeight = 'bold';
        header.innerText = 'PROJECT TAGS';
        popover.appendChild(header);

        const listDiv = documentRef.createElement('div');
        listDiv.className = 'ins-tag-popover-list';
        popover.appendChild(listDiv);

        const renderTags = () => {
            listDiv.innerHTML = '';
            const projectTags = getProjectTags();
            if (projectTags.length === 0) {
                listDiv.innerHTML = '<div style="padding:10px; color:#666; font-size:10px;">No tags defined.</div>';
                return;
            }

            projectTags.forEach((tag) => {
                const row = documentRef.createElement('div');
                row.className = 'ins-tag-popover-item';
                row.style.cursor = 'default';

                const label = documentRef.createElement('span');
                label.textContent = tag;

                const remove = documentRef.createElement('span');
                remove.className = 'ins-tag-popover-delete';
                remove.title = 'Delete Project Tag';
                remove.innerHTML = '&times;';
                remove.onclick = () => uiDeleteProjectTag(tag);

                row.appendChild(label);
                row.appendChild(remove);
                listDiv.appendChild(row);
            });
        };

        renderTags();
        windowRef._refreshTagManager = renderTags;

        documentRef.body.appendChild(popover);
        positionAnchoredPanel(popover, targetElement, { alignX: 'right', offsetY: 4, maxHeight: 320 });
        closePopoverOnOutsideClick(popover, targetElement, () => {
            windowRef._refreshTagManager = null;
        });
    }

    async function recursiveCleanupProjectTags(dirPath, tag) {
        const res = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(dirPath));
        if (!res.ok) return;
        const data = await res.json();

        for (const item of data.items) {
            if (item.isDir) {
                await recursiveCleanupProjectTags(item.path, tag);
            } else {
                const ext = item.name.split('.').pop().toLowerCase();
                if (ext === 'scene' || ext === 'prefab') {
                    await cleanupTagInFile(item.path, tag);
                }
            }
        }
    }

    async function cleanupTagInFile(path, tag) {
        try {
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path));
            if (!res.ok) return;
            const content = await res.text();
            const data = JSON.parse(content);

            let modified = false;
            function process(obj) {
                if (obj.tags && obj.tags.includes(tag)) {
                    obj.tags = obj.tags.filter((entry) => entry !== tag);
                    modified = true;
                }
                if (obj.objects) obj.objects.forEach(process);
                if (obj.roots) obj.roots.forEach(process);
                if (obj.children) obj.children.forEach(process);
            }

            process(data);

            if (modified) {
                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path,
                        content: JSON.stringify(data, null, 2)
                    })
                });
                console.log(`[Tags] Cleaned up file: ${path}`);
            }
        } catch (error) {
            console.warn(`[Tags] Failed to cleanup ${path}:`, error);
        }
    }

    async function uiDeleteProjectTag(tag) {
        const editorModal = getEditorModal();
        const confirmed = editorModal
            ? await editorModal.confirm('Delete Tag', `Delete tag "${tag}" from this project?\nThis removes it from all objects and assets in this project.`, true)
            : true;
        if (!confirmed) return;

        removeProjectTag(tag);

        const engine = getEngine();
        if (engine && engine.gameObjects) {
            engine.gameObjects.forEach((go) => {
                if (typeof go.removeTag === 'function') go.removeTag(tag);
            });
        }

        if (windowRef._refreshTagManager) windowRef._refreshTagManager();
        refreshInspector();

        showToast(`Cleaning up tag "${tag}"...`, 'info');
        try {
            await recursiveCleanupProjectTags(getProjectRoot() || '', tag);
            showToast(`Tag "${tag}" removed project-wide.`, 'success');
        } catch (error) {
            showToast('Global cleanup partial fail.', 'error');
        }
    }

    const controller = {
        uiAddTag,
        uiRemoveTag,
        uiShowTagPicker,
        uiShowTagManager,
        uiDeleteProjectTag,
        installGlobals() {
            windowRef.uiAddTag = uiAddTag;
            windowRef.uiRemoveTag = uiRemoveTag;
            windowRef.uiShowTagPicker = uiShowTagPicker;
            windowRef.uiShowTagManager = uiShowTagManager;
            windowRef.uiDeleteProjectTag = uiDeleteProjectTag;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__tagController = controller;
    setEditorContextValue('tagController', controller);
    return controller;
}
