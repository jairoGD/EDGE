import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    DEFAULT_PROJECT_ASSET_CATEGORY,
    REQUIRED_PROJECT_ROOT_FOLDERS,
    getProjectAssetCategoryPath,
    isInsideProjectAssetCategory
} from './AssetProtectedFolders.js?v=4';

export function createAssetSidebarController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;

    function sanitizePath(value) {
        let normalized = String(value || '').replace(/\\/g, '/');
        normalized = normalized.replace(/\/+/g, '/');
        if (/^[A-Za-z]:\/$/.test(normalized)) return normalized;
        return normalized.replace(/\/+$/g, '');
    }

    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return sanitizePath(options.normalizePath(...args));
        if (typeof windowRef.normalizePath === 'function') return sanitizePath(windowRef.normalizePath(...args));
        return sanitizePath(args[0]);
    };

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function'
        ? options.getProjectRoot()
        : windowRef.projectRoot);

    const getExpandedFolders = () => (typeof options.getExpandedFolders === 'function'
        ? options.getExpandedFolders()
        : new Set(['.']));

    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function'
        ? options.getSelectedFilePaths()
        : []);

    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return null;
    };

    function getCategorySortIndex(name) {
        const normalized = String(name || '').trim().toLowerCase();
        const index = REQUIRED_PROJECT_ROOT_FOLDERS.indexOf(normalized);
        return index >= 0 ? index : Number.MAX_SAFE_INTEGER;
    }

    function getCategoryIconPath(name) {
        const normalized = String(name || '').trim().toLowerCase();
        const iconMap = {
            logics: 'engine/editor/ui/icons/node.svg',
            actions: 'engine/editor/ui/icons/action.svg',
            materials: 'engine/editor/ui/icons/render.svg',
            models: 'engine/editor/ui/icons/model.svg',
            others: 'engine/editor/ui/icons/others.svg',
            prefabs: 'engine/editor/ui/icons/prefab.svg',
            scenes: 'engine/editor/ui/icons/scene.svg',
            scripts: 'engine/editor/ui/icons/code.svg',
            sounds: 'engine/editor/ui/icons/sound.svg',
            textures: 'engine/editor/ui/icons/texture.svg'
        };
        return iconMap[normalized] || '';
    }

    function renderFolderIcon(name, depth) {
        if (depth === 0) {
            const categoryIconPath = getCategoryIconPath(name);
            if (categoryIconPath) {
                return `<span aria-hidden="true" style="
                    width:var(--asset-category-icon-size);
                    height:var(--asset-category-icon-size);
                    display:inline-block;
                    flex:none;
                    vertical-align:middle;
                    background-color:currentColor;
                    -webkit-mask-image:url('${categoryIconPath}');
                    mask-image:url('${categoryIconPath}');
                    -webkit-mask-repeat:no-repeat;
                    mask-repeat:no-repeat;
                    -webkit-mask-position:center;
                    mask-position:center;
                    -webkit-mask-size:contain;
                    mask-size:contain;
                "></span>`;
            }
        }
        return uiIcon('folder');
    }

    function resolveSidebarItemPath(rawPath, itemName, depth, isDir) {
        const normalizedRawPath = normalizePath(rawPath);
        if (!isDir || depth !== 0) return normalizedRawPath;

        const projectRoot = getProjectRoot();
        const categoryName = String(itemName || '').trim().toLowerCase();
        const categoryPath = getProjectAssetCategoryPath(projectRoot, categoryName);
        return categoryPath || normalizedRawPath;
    }

    function openAssetBrowserCategory(categoryName) {
        const projectRoot = getProjectRoot();
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        const categoryPath = getProjectAssetCategoryPath(projectRoot, normalizedCategory);
        if (!categoryPath) return undefined;
        return loadDirectory(categoryPath, { category: normalizedCategory });
    }

    function isAssetBrowserHidden(name, path, isDir) {
        const rawName = String(name || '').trim();
        const fromPath = String(path || '').replace(/\\/g, '/').split('/').pop().trim();
        const normalizedName = (rawName || fromPath).toLowerCase();

        if (normalizedName) {
            if (normalizedName.startsWith('.')) return true;
            if (normalizedName === '.project.gui') return true;
            if (normalizedName === 'projectdata.vv') return true;
            if (normalizedName === 'gamecontroller.json') return true;
            if (isDir && ['node_modules', '.git', 'engine', '.gemini'].includes(normalizedName)) return true;
        }

        if (typeof options.isAssetBrowserHidden === 'function') {
            const result = options.isAssetBrowserHidden(name, path, isDir);
            if (typeof result === 'boolean') return result;
        }
        if (typeof windowRef.isAssetBrowserHidden === 'function') {
            return windowRef.isAssetBrowserHidden(name, path, isDir);
        }
        return false;
    }

    function uiIcon(name) {
        if (typeof options.uiIcon === 'function') return options.uiIcon(name);
        if (typeof windowRef.uiIcon === 'function') return windowRef.uiIcon(name);
        return '';
    }

    function refreshAssetSidebar() {
        const sidebar = documentRef.getElementById('browser-sidebar');
        if (!sidebar) return Promise.resolve();

        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            sidebar.innerHTML = '<div style="padding:10px; color:#666; font-style:italic;">No project open</div>';
            return Promise.resolve();
        }

        const renderTree = async (path, depth = 0, name = 'Project', renderOptions = {}) => {
            try {
                const skipCurrentNode = renderOptions && renderOptions.skipCurrentNode === true;
                const normalizedPath = normalizePath(path);
                const selectedFilePaths = getSelectedFilePaths();
                const currentActivePath = normalizePath(documentRef.getElementById('browser-content')?.dataset.currentPath || '');
                const isCurrentlyViewed = normalizedPath === currentActivePath;
                const isSelected = selectedFilePaths.includes(normalizedPath);
                const childDepth = skipCurrentNode ? depth : (depth + 1);

                let html = '';
                if (!skipCurrentNode) {
                    const topLevelCategory = depth === 0 ? String(name || '').trim().toLowerCase() : '';
                    const isTopLevelCategory = REQUIRED_PROJECT_ROOT_FOLDERS.includes(topLevelCategory);
                    const clickAction = isTopLevelCategory
                        ? `window.loadAssetBrowserCategory && window.loadAssetBrowserCategory('${topLevelCategory}')`
                        : `window.loadDirectory('${normalizedPath}')`;
                    html = `
                        <div class="tree-item ${isSelected || isCurrentlyViewed ? 'selected' : ''}" 
                             style="padding-left: ${depth * 12 + 10}px"
                             onclick="${clickAction}"
                             oncontextmenu="window.showFileContextMenu(event, '${normalizedPath}', '${name}', true)"
                             data-path="${normalizedPath}"
                             ondragover="this.classList.add('drag-over'); event.preventDefault(); event.dataTransfer.dropEffect = 'move';"
                             ondragleave="this.classList.remove('drag-over');"
                             ondrop="this.classList.remove('drag-over'); event.preventDefault(); event.stopPropagation(); const src = event.dataTransfer.getData('text/plain'); if(src && src !== '${normalizedPath}') window.uiMoveFile(src, '${normalizedPath}');"
                        >
                            ${renderFolderIcon(name, depth)} ${name}
                        </div>
                    `;
                }

                if (skipCurrentNode) {
                    const response = await fetch('/fs/list?path=' + encodeURIComponent(path));
                    const data = await response.json();

                    const sortedItems = data.items
                        .filter((item) => {
                            const itemNormalized = resolveSidebarItemPath(item.path, item.name, depth, item.isDir);
                            if (isAssetBrowserHidden(item.name, itemNormalized, item.isDir)) return false;
                            if (depth === 0 && item.isDir) {
                                return REQUIRED_PROJECT_ROOT_FOLDERS.includes(String(item.name || '').trim().toLowerCase());
                            }
                            return isInsideProjectAssetCategory(itemNormalized, projectRoot);
                        })
                        .sort((a, b) => {
                            const dirWeight = (b.isDir - a.isDir);
                            if (dirWeight !== 0) return dirWeight;
                            if (depth === 0) {
                                const categoryWeight = getCategorySortIndex(a.name) - getCategorySortIndex(b.name);
                                if (categoryWeight !== 0) return categoryWeight;
                            }
                            return a.name.localeCompare(b.name);
                        });
                    for (const item of sortedItems) {
                        const itemNormalized = resolveSidebarItemPath(item.path, item.name, depth, item.isDir);

                        if (item.isDir) {
                            html += await renderTree(itemNormalized, childDepth, item.name);
                        } else {
                            const isItemSelected = selectedFilePaths.includes(itemNormalized);
                            const ext = item.name.split('.').pop().toLowerCase();
                            let icon = uiIcon('file');
                            if (ext === 'mat') icon = uiIcon('material');
                            else if (ext === 'scene') icon = uiIcon('scene');
                            else if (ext === 'prefab') icon = uiIcon('prefab');

                            html += `
                                <div class="tree-item-file ${isItemSelected ? 'selected' : ''}" 
                                     style="padding-left: ${childDepth * 12 + 24}px"
                                     onclick="event.stopPropagation(); window.selectFile('${itemNormalized}', event.ctrlKey || event.metaKey, event.shiftKey)"
                                     oncontextmenu="window.showFileContextMenu(event, '${itemNormalized}', '${item.name}', false)"
                                     ondblclick="const ext='${ext}'; if(ext==='scene') window.uiLoadScene('${itemNormalized}'); else if(ext==='mat') window.uiOpenMaterialShaderEditor && window.uiOpenMaterialShaderEditor('${itemNormalized}'); else if(ext==='prefab') window.uiEditPrefab('${itemNormalized}');"
                                     draggable="true"
                                     ondragstart="event.dataTransfer.setData('text/plain', '${itemNormalized}'); event.dataTransfer.effectAllowed='move';"
                                     data-path="${itemNormalized}">
                                    <span class="icon-glyph">${icon}</span> ${item.name}
                                </div>
                            `;
                        }
                    }
                }
                return html;
            } catch (error) {
                console.error('Error rendering tree for ' + path, error);
                return '';
            }
        };

        return renderTree(projectRoot, 0, 'Assets', { skipCurrentNode: true }).then((html) => {
            sidebar.innerHTML = html;
        });
    }

    function toggleFolderNode(path) {
        const normalizedPath = normalizePath(path);
        const expandedFolders = getExpandedFolders();
        if (expandedFolders.has(normalizedPath)) expandedFolders.delete(normalizedPath);
        else expandedFolders.add(normalizedPath);
        return refreshAssetSidebar();
    }

    async function filterAssetBrowserFiles(searchTerm) {
        const contentDiv = documentRef.getElementById('browser-content');
        if (!contentDiv || typeof contentDiv.renderFileItem !== 'function') return;

        const term = String(searchTerm || '').trim();
        if (term === '') {
            const currentPath = contentDiv.dataset.currentPath || '.';
            loadDirectory(currentPath);
            return;
        }

        const header = documentRef.getElementById('browser-header');
        if (header) {
            const pathLabel = header.querySelector('#browser-path-label');
            if (pathLabel) {
                pathLabel.textContent = `Search: ${term}`;
                pathLabel.removeAttribute('onclick');
                pathLabel.classList.remove('is-clickable');
            }
        }

        try {
            const projectRoot = getProjectRoot() || '.';
            const currentPath = normalizePath(contentDiv.dataset.currentPath || '');
            const searchCurrentCategoryOnly = typeof windowRef.getAssetBrowserSearchCurrentCategoryOnly === 'function'
                ? windowRef.getAssetBrowserSearchCurrentCategoryOnly()
                : (windowRef.__assetBrowserSearchCurrentCategoryOnly !== false);
            const currentCategory = isInsideProjectAssetCategory(currentPath, projectRoot)
                ? String(currentPath).replace(/\\/g, '/').slice(normalizePath(projectRoot).length).replace(/^\/+/, '').split('/')[0]
                : DEFAULT_PROJECT_ASSET_CATEGORY;
            const categoryRoot = getProjectAssetCategoryPath(projectRoot, currentCategory)
                || getProjectAssetCategoryPath(projectRoot, DEFAULT_PROJECT_ASSET_CATEGORY)
                || projectRoot;
            const root = searchCurrentCategoryOnly ? categoryRoot : projectRoot;
            const response = await fetch(`/fs/search?query=${encodeURIComponent(term)}&root=${encodeURIComponent(root)}`);
            const data = await response.json();

            contentDiv.innerHTML = '';
            if (!data.items || data.items.length === 0) {
                contentDiv.innerHTML = '<div class="editor-panel-empty">No files found.</div>';
            } else {
                data.items.forEach((file) => contentDiv.renderFileItem(file));
            }

            if (header) {
                const pathLabel = header.querySelector('#browser-path-label');
                if (pathLabel) {
                    pathLabel.textContent = searchCurrentCategoryOnly
                        ? `Search in category: ${term}`
                        : `Search in project: ${term}`;
                    pathLabel.removeAttribute('onclick');
                    pathLabel.classList.remove('is-clickable');
                }
            }
        } catch (error) {
            console.error('Search error:', error);
            contentDiv.innerHTML = '<div class="editor-panel-empty is-error">Search failed.</div>';
        }
    }

    const controller = {
        refreshAssetSidebar,
        toggleFolderNode,
        filterAssetBrowserFiles,
        installGlobals() {
            windowRef.refreshAssetSidebar = refreshAssetSidebar;
            windowRef.toggleFolderNode = toggleFolderNode;
            windowRef.filterAssetBrowserFiles = filterAssetBrowserFiles;
            windowRef.loadAssetBrowserCategory = openAssetBrowserCategory;
            windowRef.getDefaultAssetBrowserCategoryPath = () => getProjectAssetCategoryPath(getProjectRoot(), DEFAULT_PROJECT_ASSET_CATEGORY);
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetSidebarController = controller;
    setEditorContextValue('assetSidebarController', controller);
    return controller;
}
