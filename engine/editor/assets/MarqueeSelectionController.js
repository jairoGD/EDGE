import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMarqueeSelectionController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);

    if (!windowRef || !documentRef) return null;
    if (windowRef.__marqueeSelectionController) return windowRef.__marqueeSelectionController;

    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const setSelectedFilePaths = (value) => {
        if (typeof options.setSelectedFilePaths === 'function') return options.setSelectedFilePaths(value);
        return value;
    };
    const setSelectedFilePath = (value) => {
        if (typeof options.setSelectedFilePath === 'function') return options.setSelectedFilePath(value);
        return value;
    };
    const selectFile = (...args) => {
        if (typeof options.selectFile === 'function') return options.selectFile(...args);
        if (typeof windowRef.selectFile === 'function') return windowRef.selectFile(...args);
        return undefined;
    };
    const refreshAssetSelection = () => {
        if (typeof options.refreshAssetSelection === 'function') {
            options.refreshAssetSelection();
            return;
        }
        if (typeof windowRef.refreshAssetSelection === 'function') windowRef.refreshAssetSelection();
    };

    let isMarqueeActive = false;
    let marqueeStart = { x: 0, y: 0 };
    let marqueeBox = null;
    let initialized = false;

    function initMarquee() {
        if (initialized) return;
        initialized = true;

        const contentDiv = documentRef.getElementById('browser-content');
        if (!contentDiv) {
            initialized = false;
            return;
        }

        let containerRect = null;

        contentDiv.addEventListener('mousedown', (event) => {
            if (event.button !== 0 || event.target.closest('.file-item')) return;

            isMarqueeActive = true;
            containerRect = contentDiv.getBoundingClientRect();
            marqueeStart = {
                x: event.clientX - containerRect.left + contentDiv.scrollLeft,
                y: event.clientY - containerRect.top + contentDiv.scrollTop
            };

            if (!marqueeBox) {
                marqueeBox = documentRef.createElement('div');
                marqueeBox.className = 'selection-box';
                contentDiv.appendChild(marqueeBox);
            }

            marqueeBox.style.left = marqueeStart.x + 'px';
            marqueeBox.style.top = marqueeStart.y + 'px';
            marqueeBox.style.width = '0px';
            marqueeBox.style.height = '0px';
            marqueeBox.style.display = 'block';

            if (!event.ctrlKey && !event.metaKey) {
                selectFile(null);
            }

            event.preventDefault();
        });

        windowRef.addEventListener('mousemove', (event) => {
            if (!isMarqueeActive || !marqueeBox || !containerRect) return;

            const currentX = event.clientX - containerRect.left + contentDiv.scrollLeft;
            const currentY = event.clientY - containerRect.top + contentDiv.scrollTop;
            const left = Math.min(marqueeStart.x, currentX);
            const top = Math.min(marqueeStart.y, currentY);
            const width = Math.abs(currentX - marqueeStart.x);
            const height = Math.abs(currentY - marqueeStart.y);

            marqueeBox.style.left = left + 'px';
            marqueeBox.style.top = top + 'px';
            marqueeBox.style.width = width + 'px';
            marqueeBox.style.height = height + 'px';

            const boxRect = marqueeBox.getBoundingClientRect();
            const items = Array.from(contentDiv.querySelectorAll('.file-item'));
            const selectedFilePaths = [...getSelectedFilePaths()];
            let selectedFilePath = null;

            items.forEach((item) => {
                const itemRect = item.getBoundingClientRect();
                const isIntersecting = !(itemRect.right < boxRect.left ||
                    itemRect.left > boxRect.right ||
                    itemRect.bottom < boxRect.top ||
                    itemRect.top > boxRect.bottom);

                const path = item.getAttribute('data-path');
                if (isIntersecting) {
                    if (!selectedFilePaths.includes(path)) {
                        selectedFilePaths.push(path);
                    }
                    selectedFilePath = path;
                } else if (!event.ctrlKey && !event.metaKey) {
                    const idx = selectedFilePaths.indexOf(path);
                    if (idx > -1) selectedFilePaths.splice(idx, 1);
                }
            });

            setSelectedFilePaths(selectedFilePaths);
            if (selectedFilePath !== null) setSelectedFilePath(selectedFilePath);
            refreshAssetSelection();
        });

        windowRef.addEventListener('mouseup', () => {
            if (!isMarqueeActive) return;
            isMarqueeActive = false;
            if (marqueeBox) marqueeBox.style.display = 'none';
        });
    }

    const controller = {
        initMarquee,
        installGlobals() {
            windowRef.initMarquee = initMarquee;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__marqueeSelectionController = controller;
    setEditorContextValue('marqueeSelectionController', controller);
    return controller;
}
