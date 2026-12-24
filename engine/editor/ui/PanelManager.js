// Panel title/tab icon size in pixels. Change this value to resize every panel icon.
const PANEL_HEADER_ICON_SIZE = 30;
const PANEL_HEADER_HEIGHT = Math.max(24, PANEL_HEADER_ICON_SIZE + 4);

const SETTINGS_PANEL_DEFAULT_SIZE = Object.freeze({ width: 1200, height: 600 });

const FLOATING_PANEL_DEFAULT_SIZES = Object.freeze({
    viewport: Object.freeze({ width: 960, height: 600 }),
    outliner: Object.freeze({ width: 340, height: 560 }),
    files: Object.freeze({ width: 860, height: 540 }),
    inspector: Object.freeze({ width: 380, height: 620 }),
    gamecontroller: SETTINGS_PANEL_DEFAULT_SIZE,
    debug: Object.freeze({ width: 1200, height: 600 }),
    scripteditor: Object.freeze({ width: 800, height: 600 }),
    logiceditor: Object.freeze({ width: 1000, height: 600 }),
    shadereditor: Object.freeze({ width: 1000, height: 620 }),
    uveditor: Object.freeze({ width: 820, height: 560 }),
    actioneditor: Object.freeze({ width: 1120, height: 680 }),
    animatoreditor: Object.freeze({ width: 1120, height: 680 }),
    databaseeditor: Object.freeze({ width: 920, height: 640 }),
    dialogueeditor: Object.freeze({ width: 940, height: 640 }),
    databasefields: Object.freeze({ width: 520, height: 360 }),
    console: Object.freeze({ width: 820, height: 360 }),
    profiler: Object.freeze({ width: 1120, height: 540 }),
    preferences: SETTINGS_PANEL_DEFAULT_SIZE
});
const FLOATING_PANEL_Z_INDEX_MIN = 6000;
const FLOATING_PANEL_Z_INDEX_MAX = 9400;
export const PANEL_DEFAULT_OPEN_PLACEMENTS = Object.freeze({
    uveditor: Object.freeze({ tabTarget: 'files' }),
    actioneditor: Object.freeze({
        tabTarget: 'files',
        fallbacks: Object.freeze([
            Object.freeze({ mode: 'workspace', direction: 'vertical', zone: 'workspace-bottom' })
        ])
    }),
    animatoreditor: Object.freeze({
        tabTarget: 'files',
        fallbacks: Object.freeze([
            Object.freeze({ mode: 'workspace', direction: 'vertical', zone: 'workspace-bottom' })
        ])
    }),
    debug: Object.freeze({
        tabTarget: 'viewport',
        fallbacks: Object.freeze([
            Object.freeze({ mode: 'dock', targetType: 'outliner', direction: 'horizontal', zone: 'right' }),
            Object.freeze({ mode: 'dock', targetType: 'inspector', direction: 'horizontal', zone: 'left' }),
            Object.freeze({ mode: 'workspace', direction: 'horizontal', zone: 'workspace-right' })
        ])
    })
});
const PANEL_ICON_NAMES = Object.freeze({
    viewport: '3dviewport',
    outliner: 'outliner',
    files: 'assetbrowser',
    inspector: 'inspector',
    gamecontroller: 'gamecontroller',
    debug: 'guieditor',
    scripteditor: 'scripteditor',
    logiceditor: 'logiceditor',
    shadereditor: 'node',
    uveditor: 'texture',
    actioneditor: 'action',
    animatoreditor: 'animator',
    console: 'console',
    profiler: 'profiler',
    databaseeditor: 'databaseeditor',
    dialogueeditor: 'databaseeditor',
    databasefields: 'databasefields',
    preferences: 'preferences'
});
const PANEL_DISPLAY_NAMES = Object.freeze({
    viewport: '3D Viewport',
    outliner: 'Outliner',
    files: 'Asset Browser',
    inspector: 'Inspector',
    gamecontroller: 'Game Controller',
    debug: 'GUI Editor',
    scripteditor: 'Script Editor',
    logiceditor: 'Logic Editor',
    shadereditor: 'Shader Editor',
    uveditor: 'UV Editor',
    actioneditor: 'Action Editor',
    animatoreditor: 'Animator',
    databaseeditor: 'Database Editor',
    dialogueeditor: 'Dialogue Editor',
    databasefields: 'Database Fields',
    console: 'Console',
    profiler: 'Profiler',
    preferences: 'Preferences'
});

function getPanelDisplayName(type) {
    const key = String(type || '').trim().toLowerCase();
    return PANEL_DISPLAY_NAMES[key] || type || '';
}

function getPanelIconPath(type) {
    const key = String(type || '').trim().toLowerCase();
    const iconName = PANEL_ICON_NAMES[key];
    return iconName ? `engine/editor/ui/icons/${iconName}.svg` : '';
}

function createPanelIconElement(type, options = {}) {
    const iconPath = getPanelIconPath(type);
    const icon = document.createElement('span');
    const size = PANEL_HEADER_ICON_SIZE;
    icon.className = options.className || 'panel-title-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.display = 'inline-block';
    icon.style.width = `${size}px`;
    icon.style.height = `${size}px`;
    icon.style.flex = `0 0 ${size}px`;
    icon.style.backgroundColor = options.color || 'var(--editor-text-muted)';
    if (iconPath) {
        icon.style.webkitMask = `url('${iconPath}') center / contain no-repeat`;
        icon.style.mask = `url('${iconPath}') center / contain no-repeat`;
    }
    return icon;
}

function notifyPanelVisibility(panel, isVisible) {
    const contentRoot = panel && panel.content ? panel.content.firstElementChild : null;
    if (!contentRoot || typeof contentRoot._panelSetVisible !== 'function') return;
    try {
        contentRoot._panelSetVisible(isVisible === true);
    } catch (error) {
        console.warn('[Editor] Panel visibility hook failed:', error);
    }
}

export class Panel {
    constructor(manager, type, parent = null, options = {}) {
        this.manager = manager;
        this.type = type; // 'viewport', 'outliner', 'files'
        this.parent = parent;
        this.options = options;
        this.manager.registerPanel(this);

        this.element = document.createElement('div');
        this.element.className = 'panel';
        this.element.style.flex = '1';
        this.element.style.display = 'flex';
        this.element.style.flexDirection = 'column';
        this.element.style.position = 'relative';
        this.element.style.minWidth = '24px';

        this.isFloating = false;
        this._floatingDragHandlers = null;
        this.element.style.minHeight = `${PANEL_HEADER_HEIGHT}px`; // Allow collapse to header only
        this.element.style.background = 'var(--editor-surface-1)';
        this.element.style.overflow = 'hidden';

        // Header
        this.header = document.createElement('div');
        this.header.className = 'panel-header';
        this.header.style.height = `${PANEL_HEADER_HEIGHT}px`;
        this.header.style.flexShrink = '0';
        this.header.style.background = 'var(--editor-surface-3)';
        this.header.style.display = 'flex';
        this.header.style.alignItems = 'center';
        this.header.style.padding = '0 5px';
        this.header.style.borderBottom = '1px solid var(--editor-border)';
        this.header.style.userSelect = 'none';
        this.header.style.webkitUserSelect = 'none';

        this.titleIcon = createPanelIconElement(this.type, {
            className: 'panel-header-icon',
            color: 'var(--editor-text-muted)'
        });
        this.titleIcon.style.marginRight = '8px';
        this.titleIcon.style.pointerEvents = 'none';
        this.header.appendChild(this.titleIcon);

        // TITLE / DRAG AREA
        this.infoDisplay = document.createElement('div');
        this.infoDisplay.style.flex = '1';
        this.infoDisplay.style.cursor = 'grab';
        this.infoDisplay.style.userSelect = 'none';
        this.infoDisplay.style.textAlign = 'center';
        this.infoDisplay.style.fontSize = '11px';
        this.infoDisplay.style.color = 'var(--editor-text)';
        this.infoDisplay.style.fontWeight = 'bold';
        this.infoDisplay.style.lineHeight = `${PANEL_HEADER_HEIGHT}px`;
        this.infoDisplay.style.whiteSpace = 'nowrap';
        this.infoDisplay.style.overflow = 'hidden';
        this.infoDisplay.style.textOverflow = 'ellipsis';
        this.infoDisplay.innerText = (options && options.fixedTitle) ? options.fixedTitle : getPanelDisplayName(this.type);
        this.infoDisplay.title = this.infoDisplay.innerText;
        this.header.appendChild(this.infoDisplay);

        // CLOSE BUTTON (X)
        const closeBtn = document.createElement('div');
        closeBtn.innerText = '\u00D7';
        closeBtn.style.color = 'var(--editor-text-soft)';
        closeBtn.style.cursor = 'pointer';
        closeBtn.style.fontSize = '16px';
        closeBtn.style.padding = '0 5px';
        closeBtn.style.userSelect = 'none';
        closeBtn.title = 'Close Panel';

        closeBtn.onmouseover = () => closeBtn.style.color = 'var(--editor-text)';
        closeBtn.onmouseout = () => closeBtn.style.color = 'var(--editor-text-soft)';
        closeBtn.onclick = () => {
            this.manager.removePanel(this);
        };

        this.closeBtn = closeBtn;
        this.header.appendChild(closeBtn);

        // MAXIMIZE BUTTON
        this.maximizeBtn = document.createElement('div');
        this.maximizeBtn.innerText = '□';
        this.maximizeBtn.style.color = 'var(--editor-text-soft)';
        this.maximizeBtn.style.cursor = 'pointer';
        this.maximizeBtn.style.fontSize = '14px';
        this.maximizeBtn.style.padding = '0 5px';
        this.maximizeBtn.style.userSelect = 'none';
        this.maximizeBtn.title = 'Maximize Panel';

        this.maximizeBtn.onmouseover = () => this.maximizeBtn.style.color = 'var(--editor-text)';
        this.maximizeBtn.onmouseout = () => this.maximizeBtn.style.color = 'var(--editor-text-soft)';
        this.maximizeBtn.onclick = () => {
            this.manager.toggleMaximize(this);
        };

        this.header.insertBefore(this.maximizeBtn, closeBtn);

        this.element.appendChild(this.header);

        // Content Container
        this.content = document.createElement('div');
        this.content.className = 'panel-content';
        this.content.style.flex = '1';
        this.content.style.position = 'relative';
        this.content.style.overflow = 'hidden';
        this.element.appendChild(this.content);

        // Hover tracking
        this.element.addEventListener('mouseenter', () => {
            this.manager.hoveredPanel = this;
        });
        this.element.addEventListener('mouseleave', () => {
            if (this.manager.hoveredPanel === this) {
                this.manager.hoveredPanel = null;
            }
        });
        this.element.addEventListener('mousedown', () => {
            if (this.isFloating && this.manager && typeof this.manager.bringPanelToFront === 'function') {
                this.manager.bringPanelToFront(this);
            }
        });

        // UNIFIED DRAGGING (Immediate tear-off)
        this.header.draggable = false;
        this._initUnifiedDrag();
        this._initFloatingResize();
    }

    getDisplayName() {
        return (this.options && this.options.fixedTitle) ? this.options.fixedTitle : getPanelDisplayName(this.type);
    }

    refreshTitle() {
        const title = this.getDisplayName();
        this.infoDisplay.innerText = title;
        this.infoDisplay.title = title;
    }

    setTabbed(tabbed) {
        this.isTabbed = tabbed === true;
        this.header.style.display = this.isTabbed ? 'none' : 'flex';
        if (!this.isTabbed && !this.infoDisplay.innerText) {
            this.refreshTitle();
        }
    }

    _initFloatingResize() {
        const createHandle = (type) => {
            const handle = document.createElement('div');
            handle.className = `resize-handle ${type}`;
            Object.assign(handle.style, {
                position: 'absolute',
                background: 'transparent',
                zIndex: '2000'
            });

            if (type === 'right') {
                Object.assign(handle.style, {
                    top: '0', right: '-4px', width: '8px', height: '100%', cursor: 'col-resize'
                });
            } else if (type === 'bottom') {
                Object.assign(handle.style, {
                    bottom: '-4px', left: '0', width: '100%', height: '8px', cursor: 'row-resize'
                });
            } else if (type === 'corner') {
                Object.assign(handle.style, {
                    bottom: '-4px', right: '-4px', width: '12px', height: '12px', cursor: 'nwse-resize'
                });
            }

            handle.style.display = 'none';
            this.element.appendChild(handle);

            let isResizing = false;
            let startX, startY, startWidth, startHeight;

            handle.addEventListener('mousedown', (e) => {
                if (!this.isFloating) return;
                isResizing = true;
                startX = e.clientX;
                startY = e.clientY;
                const rect = this.element.getBoundingClientRect();
                startWidth = rect.width;
                startHeight = rect.height;

                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                e.preventDefault();
                e.stopPropagation();
            });

            const onMouseMove = (e) => {
                if (!isResizing) return;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;

                if (type === 'right' || type === 'corner') {
                    this.element.style.width = Math.max(100, startWidth + dx) + 'px';
                }
                if (type === 'bottom' || type === 'corner') {
                    this.element.style.height = Math.max(50, startHeight + dy) + 'px';
                }

                this.manager.requestResizeNotification();
            };

            const onMouseUp = () => {
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                if (this.manager && typeof this.manager.schedulePersistLayout === 'function') {
                    this.manager.schedulePersistLayout();
                }
            };

            return handle;
        };

        this.resizeHandles = [
            createHandle('right'),
            createHandle('bottom'),
            createHandle('corner')
        ];
    }

    _initUnifiedDrag() {
        let startX, startY, initialRect;
        let isDragging = false;
        let hasTornOff = false;

        const onMouseDown = (e) => {
            const target = e.target;
            const clickedControl = target === this.maximizeBtn
                || target === this.closeBtn
                || this.maximizeBtn?.contains?.(target)
                || this.closeBtn?.contains?.(target);
            if (clickedControl) return;
            if (!this.header.contains(target)) return;
            if (e.button !== 0) return; // Only left click

            isDragging = true;
            hasTornOff = false;
            startX = e.clientX;
            startY = e.clientY;
            initialRect = this.element.getBoundingClientRect();
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            if (!hasTornOff && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
                hasTornOff = true;
                if (!this.isFloating) {
                    this.manager.floatPanel(this, initialRect.left + dx, initialRect.top + dy, initialRect.width, initialRect.height);
                }
            }

            if (this.isFloating) {
                const nextLeft = initialRect.left + dx;
                const minTop = this.manager.getFloatingMinTop ? this.manager.getFloatingMinTop() : 0;
                const nextTop = Math.max(minTop, initialRect.top + dy);
                this.element.style.left = nextLeft + 'px';
                this.element.style.top = nextTop + 'px';
                this.manager.scheduleDockOverlayUpdate(e.clientX, e.clientY, this);
            }
        };

        const onMouseUp = (e) => {
            if (!isDragging) return;
            isDragging = false;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);

            if (this.isFloating) {
                const dockInfo = this.manager.getDockTarget(e.clientX, e.clientY, this);
                if (dockInfo) {
                    this.manager.dockPanel(this, dockInfo.panel, dockInfo.direction, dockInfo.zone);
                }
                this.manager.hideDockOverlay();
                if (this.manager && typeof this.manager.schedulePersistLayout === 'function') {
                    this.manager.schedulePersistLayout();
                }
            }
        };

        this.header.addEventListener('mousedown', onMouseDown);
    }

    makeFloating(x, y, w = 300, h = 400) {
        if (this.isFloating) return;
        this.isFloating = true;
        this.element.style.flex = 'none';
        this.element.style.width = w + 'px';
        this.element.style.height = h + 'px';
        this.element.style.position = 'fixed';
        const minTop = this.manager.getFloatingMinTop ? this.manager.getFloatingMinTop() : 0;
        this.element.style.left = x + 'px';
        this.element.style.top = Math.max(minTop, y) + 'px';
        this.element.style.boxShadow = 'var(--editor-panel-shadow)';
        this.element.style.border = '1px solid var(--editor-border-strong)';
        document.body.appendChild(this.element);
        if (this.manager && typeof this.manager.bringPanelToFront === 'function') {
            this.manager.bringPanelToFront(this);
        }
        this.header.style.cursor = 'move';
        this.resizeHandles.forEach(h => h.style.display = 'block');
    }

    makeDocked() {
        if (!this.isFloating) return;
        this.isFloating = false;
        this.element.style.position = 'relative';
        this.element.style.left = '';
        this.element.style.top = '';
        this.element.style.width = '';
        this.element.style.height = '';
        this.element.style.zIndex = '';
        this.element.style.boxShadow = '';
        this.element.style.border = '';
        this.element.style.flex = '1';
        this.header.style.cursor = 'grab';
        this.resizeHandles.forEach(h => h.style.display = 'none');
    }

    setInfo(text) {
        const nextText = text || this.getDisplayName();
        this.infoDisplay.innerText = nextText;
        this.infoDisplay.title = nextText;
    }

    setContent(element) {
        const existingChild = this.content.firstElementChild;
        if (existingChild && typeof existingChild._panelCleanup === 'function') {
            try {
                existingChild._panelCleanup();
            } catch (error) {
                console.warn('[Editor] Panel cleanup failed:', error);
            }
        }
        const canvas = this.content.querySelector('#gl-canvas');
        if (canvas) {
            document.body.appendChild(canvas);
            canvas.style.display = 'none';
        }
        this.content.innerHTML = '';
        if (element) {
            this.content.appendChild(element);
            const isVisible = this.manager && typeof this.manager.isPanelEffectivelyVisible === 'function'
                ? this.manager.isPanelEffectivelyVisible(this)
                : true;
            notifyPanelVisibility(this, isVisible);
        }
    }

    onRemove() {
        const existingChild = this.content.firstElementChild;
        if (existingChild && typeof existingChild._panelCleanup === 'function') {
            try {
                existingChild._panelCleanup();
            } catch (error) {
                console.warn('[Editor] Panel cleanup failed:', error);
            }
        }
        const canvas = this.content.querySelector('#gl-canvas');
        if (canvas) {
            document.body.appendChild(canvas);
            canvas.style.display = 'none';
        }

        if (this.isFloating && this.element.parentNode) {
            this.element.parentNode.removeChild(this.element);
        } else if (this.element.parentNode) {
            this.element.parentNode.removeChild(this.element);
        }

        this.manager.panels.delete(this);
    }
}

export class TabGroup {
    constructor(manager, parent = null) {
        this.manager = manager;
        this.parent = parent;
        this.panels = [];
        this.activePanel = null;
        this.isFloating = false;
        this.resizeHandles = [];
        this.tabRecords = new Map();

        this.element = document.createElement('div');
        this.element.className = 'tab-group';
        this.element.style.flex = '1';
        this.element.style.display = 'flex';
        this.element.style.flexDirection = 'column';
        this.element.style.position = 'relative';
        this.element.style.minWidth = '24px';
        this.element.style.minHeight = `${PANEL_HEADER_HEIGHT}px`;
        this.element.style.background = 'var(--editor-surface-1)';
        this.element.style.overflow = 'hidden';

        this.header = document.createElement('div');
        this.header.className = 'panel-header tab-group-header';
        this.header.style.height = `${PANEL_HEADER_HEIGHT}px`;
        this.header.style.flexShrink = '0';
        this.header.style.background = 'var(--editor-surface-3)';
        this.header.style.display = 'flex';
        this.header.style.alignItems = 'center';
        this.header.style.padding = '0 5px';
        this.header.style.borderBottom = '1px solid var(--editor-border)';
        this.header.style.userSelect = 'none';
        this.header.style.webkitUserSelect = 'none';

        this.tabsStrip = document.createElement('div');
        this.tabsStrip.style.flex = '1';
        this.tabsStrip.style.display = 'flex';
        this.tabsStrip.style.alignItems = 'stretch';
        this.tabsStrip.style.overflow = 'hidden';
        this.tabsStrip.style.gap = '1px';
        this.header.appendChild(this.tabsStrip);

        const closeBtn = document.createElement('div');
        closeBtn.innerText = '\u00D7';
        closeBtn.style.color = 'var(--editor-text-soft)';
        closeBtn.style.cursor = 'pointer';
        closeBtn.style.fontSize = '16px';
        closeBtn.style.padding = '0 5px';
        closeBtn.style.userSelect = 'none';
        closeBtn.title = 'Close Active Tab';
        closeBtn.onmouseover = () => closeBtn.style.color = 'var(--editor-text)';
        closeBtn.onmouseout = () => closeBtn.style.color = 'var(--editor-text-soft)';
        closeBtn.onclick = () => {
            if (this.activePanel) {
                this.manager.removePanel(this.activePanel);
            }
        };
        this.closeBtn = closeBtn;

        this.maximizeBtn = document.createElement('div');
        this.maximizeBtn.innerText = '\u25a1';
        this.maximizeBtn.style.color = 'var(--editor-text-soft)';
        this.maximizeBtn.style.cursor = 'pointer';
        this.maximizeBtn.style.fontSize = '14px';
        this.maximizeBtn.style.padding = '0 5px';
        this.maximizeBtn.style.userSelect = 'none';
        this.maximizeBtn.title = 'Maximize Tabs';
        this.maximizeBtn.onmouseover = () => this.maximizeBtn.style.color = 'var(--editor-text)';
        this.maximizeBtn.onmouseout = () => this.maximizeBtn.style.color = 'var(--editor-text-soft)';
        this.maximizeBtn.onclick = () => {
            this.manager.toggleMaximize(this);
        };

        this.header.appendChild(this.maximizeBtn);
        this.header.appendChild(closeBtn);
        this.element.appendChild(this.header);

        this.contentHost = document.createElement('div');
        this.contentHost.className = 'tab-group-content';
        this.contentHost.style.flex = '1';
        this.contentHost.style.position = 'relative';
        this.contentHost.style.overflow = 'hidden';
        this.contentHost.style.display = 'flex';
        this.element.appendChild(this.contentHost);

        this.element.addEventListener('mouseenter', () => {
            this.manager.hoveredPanel = this;
        });
        this.element.addEventListener('mouseleave', () => {
            if (this.manager.hoveredPanel === this) {
                this.manager.hoveredPanel = null;
            }
        });
        this.element.addEventListener('mousedown', () => {
            if (this.isFloating && this.manager && typeof this.manager.bringPanelToFront === 'function') {
                this.manager.bringPanelToFront(this);
            }
        });
        this._initFloatingDrag();
    }

    containsPanel(panel) {
        return this.panels.includes(panel);
    }

    addPanel(panel, options = {}) {
        const activate = options.activate !== false;
        if (this.containsPanel(panel)) {
            if (activate) this.setActivePanel(panel);
            return;
        }

        panel.makeDocked();
        panel.setTabbed(true);
        panel.parent = this;
        panel.element.style.flex = '1';
        panel.element.style.width = '';
        panel.element.style.height = '';
        panel.element.style.display = 'none';
        this.panels.push(panel);
        this.contentHost.appendChild(panel.element);

        if (!this.activePanel || activate) {
            this.setActivePanel(panel);
        } else {
            this.renderTabs();
        }
    }

    removePanel(panel) {
        const index = this.panels.indexOf(panel);
        if (index === -1) return;

        this.panels.splice(index, 1);
        panel.setTabbed(false);
        panel.parent = null;

        if (panel.element.parentNode === this.contentHost) {
            this.contentHost.removeChild(panel.element);
        }

        if (this.activePanel === panel) {
            this.activePanel = this.panels[Math.max(0, index - 1)] || this.panels[0] || null;
        }

        if (this.activePanel) {
            this.setActivePanel(this.activePanel);
        } else {
            this.renderTabs();
        }
    }

    setActivePanel(panel) {
        if (!this.containsPanel(panel)) return;
        const previousPanel = this.activePanel;
        if (previousPanel === panel && this.tabRecords.size === this.panels.length) return;
        this.activePanel = panel;
        this._syncPanelVisibility();

        if (this.tabRecords.size !== this.panels.length) {
            this.renderTabs();
            return;
        }

        if (previousPanel) {
            const previousRecord = this.tabRecords.get(previousPanel);
            if (previousRecord) this._applyTabVisualState(previousRecord, false);
        }
        const nextRecord = this.tabRecords.get(panel);
        if (nextRecord) {
            this._applyTabVisualState(nextRecord, true);
        } else {
            this.renderTabs();
        }
    }

    _syncPanelVisibility() {
        this.panels.forEach((entry) => {
            const isVisible = entry === this.activePanel;
            if (entry._tabGroupVisible === isVisible) return;
            entry._tabGroupVisible = isVisible;
            entry.element.style.display = isVisible ? 'flex' : 'none';
            notifyPanelVisibility(entry, isVisible);
        });
    }

    _applyTabVisualState(record, isActive) {
        if (!record) return;
        record.isActive = isActive === true;
        const { tab, icon, close } = record;
        tab.style.background = record.isActive ? 'var(--editor-surface-2)' : 'transparent';
        tab.style.color = record.isActive ? 'var(--editor-text)' : 'var(--editor-text-muted)';
        tab.style.borderBottom = record.isActive ? '2px solid var(--editor-accent)' : '2px solid transparent';
        icon.style.backgroundColor = record.isActive ? 'var(--editor-text)' : 'var(--editor-text-muted)';
        close.style.color = record.isActive ? 'var(--editor-text-soft)' : 'var(--editor-text-muted)';
    }

    renderTabs() {
        this.tabsStrip.innerHTML = '';
        this.tabRecords.clear();
        this.panels.forEach((panel) => {
            const tab = document.createElement('button');
            const icon = createPanelIconElement(panel.type, {
                className: 'panel-tab-icon',
                color: 'var(--editor-text-muted)'
            });
            const label = document.createElement('span');
            const close = document.createElement('span');
            tab.type = 'button';
            tab.title = panel.getDisplayName();
            tab.style.border = 'none';
            tab.style.background = 'transparent';
            tab.style.color = 'var(--editor-text-muted)';
            tab.style.height = '100%';
            tab.style.maxWidth = '180px';
            tab.style.padding = '0 4px 0 10px';
            tab.style.fontSize = '11px';
            tab.style.fontFamily = 'inherit';
            tab.style.fontWeight = 'bold';
            tab.style.lineHeight = `${PANEL_HEADER_HEIGHT}px`;
            tab.style.cursor = 'pointer';
            tab.style.display = 'flex';
            tab.style.alignItems = 'center';
            tab.style.gap = '6px';
            tab.style.whiteSpace = 'nowrap';
            tab.style.overflow = 'hidden';
            tab.style.textOverflow = 'ellipsis';
            tab.style.borderBottom = '2px solid transparent';

            label.innerText = panel.getDisplayName();
            label.style.flex = '1';
            label.style.font = 'inherit';
            label.style.overflow = 'hidden';
            label.style.textOverflow = 'ellipsis';
            label.style.whiteSpace = 'nowrap';

            close.innerText = '\u00D7';
            close.title = `Close ${panel.getDisplayName()}`;
            close.style.display = 'inline-flex';
            close.style.alignItems = 'center';
            close.style.justifyContent = 'center';
            close.style.width = '16px';
            close.style.height = '16px';
            close.style.flex = '0 0 16px';
            close.style.borderRadius = '3px';
            close.style.color = 'var(--editor-text-muted)';
            close.style.fontSize = '13px';
            close.style.lineHeight = '1';
            close.style.pointerEvents = 'auto';
            const record = { panel, tab, icon, close, isActive: false };
            close.onmouseover = () => {
                close.style.background = 'var(--editor-surface-4)';
                close.style.color = 'var(--editor-text)';
            };
            close.onmouseout = () => {
                close.style.background = 'transparent';
                close.style.color = record.isActive ? 'var(--editor-text-soft)' : 'var(--editor-text-muted)';
            };
            close.onclick = (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.manager.removePanel(panel);
            };

            tab.onmouseover = () => {
                if (!record.isActive) {
                    tab.style.color = 'var(--editor-text)';
                    tab.style.background = 'var(--editor-surface-2)';
                    icon.style.backgroundColor = 'var(--editor-text)';
                    close.style.color = 'var(--editor-text-soft)';
                }
            };
            tab.onmouseout = () => {
                if (!record.isActive) {
                    tab.style.color = 'var(--editor-text-muted)';
                    tab.style.background = 'transparent';
                    icon.style.backgroundColor = 'var(--editor-text-muted)';
                    close.style.color = 'var(--editor-text-muted)';
                }
            };
            tab.onmousedown = (event) => {
                if (event.button !== 0) return;
                if (event.target === close) return;
                this.manager.startTabbedPanelDrag(panel, this, event);
            };
            tab.onclick = () => this.setActivePanel(panel);
            tab.appendChild(icon);
            tab.appendChild(label);
            tab.appendChild(close);
            this.tabsStrip.appendChild(tab);
            this.tabRecords.set(panel, record);
            this._applyTabVisualState(record, panel === this.activePanel);
        });
        this._syncPanelVisibility();
    }

    makeFloating(x, y, w = 500, h = 400) {
        this.isFloating = true;
        this.element.style.flex = 'none';
        this.element.style.width = Math.max(180, Number(w) || 500) + 'px';
        this.element.style.height = Math.max(120, Number(h) || 400) + 'px';
        this.element.style.position = 'fixed';
        const minTop = this.manager.getFloatingMinTop ? this.manager.getFloatingMinTop() : 0;
        this.element.style.left = Math.round(Number(x) || 0) + 'px';
        this.element.style.top = Math.max(minTop, Math.round(Number(y) || 0)) + 'px';
        this.element.style.boxShadow = 'var(--editor-panel-shadow)';
        this.element.style.border = '1px solid var(--editor-border-strong)';
        document.body.appendChild(this.element);
        if (this.manager && typeof this.manager.bringPanelToFront === 'function') {
            this.manager.bringPanelToFront(this);
        }
    }

    makeDocked() {
        this.isFloating = false;
        this.element.style.position = 'relative';
        this.element.style.left = '';
        this.element.style.top = '';
        this.element.style.width = '';
        this.element.style.height = '';
        this.element.style.zIndex = '';
        this.element.style.boxShadow = '';
        this.element.style.border = '';
        this.element.style.flex = '1';
    }

    _initFloatingDrag() {
        let isDragging = false;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;

        const onMouseMove = (event) => {
            if (!isDragging || !this.isFloating) return;
            const minTop = this.manager.getFloatingMinTop ? this.manager.getFloatingMinTop() : 0;
            this.element.style.left = (startLeft + event.clientX - startX) + 'px';
            this.element.style.top = Math.max(minTop, startTop + event.clientY - startY) + 'px';
            event.preventDefault();
        };

        const onMouseUp = () => {
            if (!isDragging) return;
            isDragging = false;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            if (this.manager && typeof this.manager.schedulePersistLayout === 'function') {
                this.manager.schedulePersistLayout();
            }
        };

        this.header.addEventListener('mousedown', (event) => {
            if (!this.isFloating || event.button !== 0) return;
            if (event.target.closest('button')) return;
            if (event.target !== this.header && event.target !== this.tabsStrip) return;
            const rect = this.element.getBoundingClientRect();
            isDragging = true;
            startX = event.clientX;
            startY = event.clientY;
            startLeft = rect.left;
            startTop = rect.top;
            this.manager.bringPanelToFront(this);
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            event.preventDefault();
        });
    }
}

export class Split {
    constructor(manager, direction, ratio = 0.5, parent = null) {
        this.manager = manager;
        this.direction = direction; // 'horizontal' or 'vertical'
        this.ratio = ratio;
        this.parent = parent;

        this.element = document.createElement('div');
        this.element.className = 'split-container';
        this.element.style.display = 'flex';
        this.element.style.flex = '1';
        this.element.style.width = '100%';
        this.element.style.height = '100%';
        this.element.style.overflow = 'hidden';
        this.element.style.flexDirection = direction === 'horizontal' ? 'row' : 'column';

        this.childA = null;
        this.childB = null;
    }

    setChildren(childA, childB) {
        this.childA = childA;
        this.childB = childB;

        // Update parents
        childA.parent = this;
        childB.parent = this;

        this.element.innerHTML = '';

        this.element.appendChild(childA.element);

        // Resizer Handle
        const handle = document.createElement('div');
        handle.className = 'split-handle';
        handle.style.background = 'var(--editor-bg)';
        handle.style.zIndex = '10';
        this.handle = handle;

        if (this.direction === 'horizontal') {
            handle.style.width = '4px';
            handle.style.cursor = 'col-resize';
        } else {
            handle.style.height = '4px';
            handle.style.cursor = 'row-resize';
        }

        this._initResize(handle);
        this.element.appendChild(handle);

        this.element.appendChild(childB.element);

        this.updateRatio();
    }

    replaceChild(oldChild, newChild) {
        if (this.childA === oldChild) {
            this.childA = newChild;
        } else if (this.childB === oldChild) {
            this.childB = newChild;
        }
        newChild.parent = this;
        // Re-render
        this.setChildren(this.childA, this.childB);
    }

    updateRatio() {
        this.childA.element.style.flex = this.ratio;
        this.childB.element.style.flex = (1 - this.ratio);
    }

    _initResize(handle) {
        handle.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;

            let isDragging = true;
            document.body.style.cursor = handle.style.cursor;

            const onMouseMove = (moveEvent) => {
                if (!isDragging) return;

                const rect = this.element.getBoundingClientRect();
                if (this.direction === 'horizontal') {
                    const x = moveEvent.clientX - rect.left;
                    this.ratio = Math.max(0.02, Math.min(0.98, x / rect.width));
                } else {
                    const y = moveEvent.clientY - rect.top;
                    this.ratio = Math.max(0.02, Math.min(0.98, y / rect.height));
                }
                this.updateRatio();

                this.manager.requestResizeNotification();
            };

            const stopDragging = () => {
                if (!isDragging) return;
                isDragging = false;
                document.body.style.cursor = 'default';
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                if (this.manager && typeof this.manager.schedulePersistLayout === 'function') {
                    this.manager.schedulePersistLayout();
                }
            };

            const onMouseUp = () => {
                stopDragging();
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            e.preventDefault();
            e.stopPropagation();
        });
    }
}

export class LayoutManager {
    constructor(rootElement, panelFactory, options = {}) {
        this.rootElement = rootElement;
        this.panelFactory = panelFactory;
        this.autoPersistLayout = options.autoPersistLayout === true;
        this.root = null;
        this.panels = new Set();
        this.dockOverlay = this._createDockOverlay();
        this.hoveredPanel = null;
        this.maximizedPanel = null;
        this.floatingZIndexCounter = FLOATING_PANEL_Z_INDEX_MIN - 1;
        this._persistLayoutTimeout = null;
        this._resizeNotificationFrame = null;
        this._dockOverlayFrame = null;
        this._pendingDockOverlay = null;
        this._dockOverlaySignature = '';
    }

    requestResizeNotification() {
        if (this._resizeNotificationFrame !== null) return;
        const run = () => {
            this._resizeNotificationFrame = null;
            window.dispatchEvent(new Event('resize'));
        };
        if (typeof requestAnimationFrame === 'function') {
            this._resizeNotificationFrame = requestAnimationFrame(run);
        } else {
            this._resizeNotificationFrame = setTimeout(run, 0);
        }
    }

    scheduleDockOverlayUpdate(mx, my, sourcePanel) {
        this._pendingDockOverlay = { mx, my, sourcePanel };
        if (this._dockOverlayFrame !== null) return;
        const run = () => {
            this._dockOverlayFrame = null;
            const pending = this._pendingDockOverlay;
            this._pendingDockOverlay = null;
            if (pending) this.updateDockOverlay(pending.mx, pending.my, pending.sourcePanel);
        };
        if (typeof requestAnimationFrame === 'function') {
            this._dockOverlayFrame = requestAnimationFrame(run);
        } else {
            this._dockOverlayFrame = setTimeout(run, 0);
        }
    }

    schedulePersistLayout(delayMs = 120) {
        if (!this.autoPersistLayout) return;
        if (this._persistLayoutTimeout) {
            clearTimeout(this._persistLayoutTimeout);
        }
        this._persistLayoutTimeout = setTimeout(() => {
            this._persistLayoutTimeout = null;
            if (typeof window !== 'undefined' && typeof window.saveLayoutToStorage === 'function') {
                window.saveLayoutToStorage({ silent: true });
            }
        }, Math.max(0, Number(delayMs) || 0));
    }

    getDefaultFloatingPanelSize(type, options = {}) {
        const key = String(type || '').trim().toLowerCase();
        const defaults = FLOATING_PANEL_DEFAULT_SIZES[key] || { width: 550, height: 600 };
        return {
            width: Math.max(180, Number(options.width) || defaults.width || 550),
            height: Math.max(120, Number(options.height) || defaults.height || 600)
        };
    }

    getNextFloatingZIndex() {
        const current = Number(this.floatingZIndexCounter) || (FLOATING_PANEL_Z_INDEX_MIN - 1);
        if (current >= FLOATING_PANEL_Z_INDEX_MAX) {
            this.floatingZIndexCounter = FLOATING_PANEL_Z_INDEX_MIN;
        } else {
            this.floatingZIndexCounter = Math.max(FLOATING_PANEL_Z_INDEX_MIN - 1, current) + 1;
        }
        return this.floatingZIndexCounter;
    }

    bringPanelToFront(panel) {
        if (!panel?.isFloating || !panel.element) return;
        panel.element.style.zIndex = String(this.getNextFloatingZIndex());
    }

    _getFloatingTabGroups() {
        const groups = new Set();
        this.panels.forEach((panel) => {
            if (panel && panel.parent instanceof TabGroup && panel.parent.isFloating) {
                groups.add(panel.parent);
            }
        });
        return Array.from(groups);
    }

    _getFloatingTabTarget(mx, my, sourcePanel) {
        const candidates = [];
        this._getFloatingTabGroups().forEach((group) => {
            candidates.push(group);
        });
        this.panels.forEach((panel) => {
            if (panel instanceof Panel && panel.isFloating) {
                candidates.push(panel);
            }
        });

        let best = null;
        let bestZ = -Infinity;
        candidates.forEach((candidate) => {
            if (!candidate || candidate === sourcePanel) return;
            if (candidate instanceof TabGroup && candidate.containsPanel(sourcePanel)) return;
            if (!(candidate instanceof TabGroup) && !(candidate instanceof Panel)) return;
            const headerRect = candidate.header?.getBoundingClientRect?.();
            if (!headerRect) return;
            const insideHeader = mx >= headerRect.left && mx <= headerRect.right && my >= headerRect.top && my <= headerRect.bottom;
            if (!insideHeader) return;
            const zIndex = Number.parseInt(candidate.element?.style?.zIndex || '0', 10) || 0;
            if (!best || zIndex >= bestZ) {
                best = { panel: candidate, direction: 'tab', zone: 'tab', rect: headerRect, scope: 'floating-tab' };
                bestZ = zIndex;
            }
        });
        return best;
    }

    getFloatingMinTop() {
        const toolbar = document.getElementById('toolbar');
        if (!toolbar) return 0;
        const rect = toolbar.getBoundingClientRect();
        return Math.max(0, Math.ceil(rect.bottom));
    }

    getMaximizeTarget(panel) {
        if (!panel) return null;
        if (panel instanceof TabGroup) return panel;
        if (panel instanceof Panel && panel.parent instanceof TabGroup) {
            return panel.parent;
        }
        return panel;
    }
    _createDockOverlay() {
        const div = document.createElement('div');
        div.id = 'dock-overlay';
        Object.assign(div.style, {
            position: 'fixed',
            background: 'var(--editor-accent-bg)',
            border: '1px solid var(--editor-accent-strong)',
            boxShadow: '0 0 18px color-mix(in srgb, var(--editor-accent) 35%, transparent)',
            borderRadius: '4px',
            display: 'none',
            zIndex: '5000',
            pointerEvents: 'none',
            transition: 'opacity 0.1s ease-out, background-color 0.1s ease-out, border-color 0.1s ease-out'
        });
        document.body.appendChild(div);
        return div;
    }

    registerPanel(panel) {
        this.panels.add(panel);
    }

    init() {
        // Init tree with correct parents
        // Layout: [Files(bottom)] / [Outliner | Viewport | Inspector]
        //         Left side: Outliner
        //         Center: Viewport  
        //         Right: Inspector

        const filesPanel = new Panel(this, 'files');

        // Create left-center-right split for main area
        const outlinerPanel = new Panel(this, 'outliner');
        const viewportPanel = new Panel(this, 'viewport');
        const inspectorPanel = new Panel(this, 'inspector');

        // Left area: Outliner + Viewport (horizontal split, 25% outliner, 75% viewport)
        const leftArea = new Split(this, 'horizontal', 0.2); // 20% outliner
        leftArea.setChildren(outlinerPanel, viewportPanel);

        // Main area: Left+Center + Inspector (horizontal split, 75% left+center, 25% inspector)
        const mainArea = new Split(this, 'horizontal', 0.8); // 75% left, 25% inspector
        mainArea.setChildren(leftArea, inspectorPanel);

        // Root: MainArea + Files (vertical split, 70% main, 30% files)
        const rootSplit = new Split(this, 'vertical', 0.7);
        rootSplit.setChildren(mainArea, filesPanel);

        this.root = rootSplit;
        this.rootElement.appendChild(this.root.element);

        // No longer using global drop listener (unified mousedown system)

        // Init contents
        this.refreshContent(outlinerPanel);
        this.refreshContent(viewportPanel);
        this.refreshContent(inspectorPanel);
        this.refreshContent(filesPanel);

        // Global Key Listener for Maximization
        if (!this._keyListenerAdded) {
            window.addEventListener('keydown', (e) => {
                if (e.shiftKey && (e.code === 'Space' || e.key === ' ')) {
                    if (this.maximizedPanel) {
                        this.toggleMaximize(this.maximizedPanel);
                        e.preventDefault();
                    } else if (this.hoveredPanel) {
                        const maximizeTarget = this.getMaximizeTarget(this.hoveredPanel);
                        if (maximizeTarget) {
                            this.toggleMaximize(maximizeTarget);
                            e.preventDefault();
                        }
                    }
                }
            });
            this._keyListenerAdded = true;
        }
    }

    toggleMaximize(panel) {
        if (this.maximizedPanel && this.maximizedPanel !== panel) {
            this.toggleMaximize(this.maximizedPanel);
        }

        // ── FLOATING PANEL ────────────────────────────────────────────────
        if (panel.isFloating) {
            if (this.maximizedPanel === panel) {
                if (this._floatSavedStyle) {
                    Object.assign(panel.element.style, this._floatSavedStyle);
                    this._floatSavedStyle = null;
                }
                panel.element.classList.remove('panel-maximized-state');
                panel.maximizeBtn.innerText = '\u25a1';
                panel.maximizeBtn.title = 'Maximize Panel';
                this.maximizedPanel = null;
                panel.resizeHandles.forEach(h => h.style.display = 'block');
            } else {
                const s = panel.element.style;
                this._floatSavedStyle = { left: s.left, top: s.top, width: s.width, height: s.height, zIndex: s.zIndex };
                const minTop = this.getFloatingMinTop();
                Object.assign(panel.element.style, { left: '0px', top: minTop + 'px', width: '100vw', height: 'calc(100vh - ' + minTop + 'px)' });
                this.bringPanelToFront(panel);
                panel.element.classList.add('panel-maximized-state');
                panel.maximizeBtn.innerText = '\u2750';
                panel.maximizeBtn.title = 'Restore Panel';
                panel.resizeHandles.forEach(h => h.style.display = 'none');
                this.maximizedPanel = panel;
            }
            this.requestResizeNotification();
            return;
        }

        // ── DOCKED PANEL ──────────────────────────────────────────────────
        if (this.maximizedPanel === panel) {
            // RESTORE
            if (this._savedState) {
                this._savedState.forEach((state, node) => {
                    if (state.ratio !== undefined) {
                        node.ratio = state.ratio;
                        node.updateRatio();
                    }
                    if (state.sibling && state.siblingDisplay !== undefined) {
                        state.sibling.element.style.display = state.siblingDisplay;
                        this._notifySubtreeVisibility(state.sibling, true);
                    }
                    if (state.handle && state.handleDisplay !== undefined) {
                        state.handle.style.display = state.handleDisplay;
                    }
                });
                this._savedState = null;
            }
            panel.element.classList.remove('panel-maximized-state');
            panel.maximizeBtn.innerText = '\u25a1';
            panel.maximizeBtn.title = 'Maximize Panel';
            this.maximizedPanel = null;
        } else {
            // MAXIMIZE  Ewalk UP from panel through parent split chain
            this._savedState = new Map();
            let child = panel;
            let splitNode = panel.parent;
            while (splitNode instanceof Split) {
                const targetInA = (splitNode.childA === child);
                const sibling = targetInA ? splitNode.childB : splitNode.childA;
                const handle = splitNode.handle || null;
                this._savedState.set(splitNode, {
                    ratio: splitNode.ratio,
                    sibling,
                    siblingDisplay: sibling.element.style.display || '',
                    handle,
                    handleDisplay: handle ? (handle.style.display || '') : ''
                });
                sibling.element.style.display = 'none';
                if (handle) handle.style.display = 'none';
                splitNode.ratio = targetInA ? 1 : 0;
                splitNode.updateRatio();
                this._notifySubtreeVisibility(sibling, false);
                child = splitNode;
                splitNode = splitNode.parent;
            }
            panel.element.classList.add('panel-maximized-state');
            panel.maximizeBtn.innerText = '\u2750';
            panel.maximizeBtn.title = 'Restore Panel';
            this.maximizedPanel = panel;
        }

        this.requestResizeNotification();
    }

    isPanelEffectivelyVisible(panel) {
        if (!panel || !panel.element || panel.element.style.display === 'none') return false;
        let child = panel;
        let parent = panel.parent;
        while (parent) {
            if (parent.element && parent.element.style.display === 'none') return false;
            if (parent instanceof TabGroup && parent.activePanel !== child) return false;
            child = parent;
            parent = parent.parent;
        }
        return true;
    }


    _notifySubtreeVisibility(node, isVisible) {
        if (!node) return;
        if (node instanceof Panel) {
            notifyPanelVisibility(node, isVisible);
        } else if (node instanceof Split) {
            this._notifySubtreeVisibility(node.childA, isVisible);
            this._notifySubtreeVisibility(node.childB, isVisible);
        } else if (node instanceof TabGroup) {
            node.panels.forEach((entry) => {
                notifyPanelVisibility(entry, isVisible && entry === node.activePanel);
            });
        }
    }

    _containsPanel(node, target) {
        if (!target || !node) return false;
        if (node === target) return true;
        if (node instanceof Split) {
            return this._containsPanel(node.childA, target) || this._containsPanel(node.childB, target);
        }
        if (node instanceof TabGroup) {
            return node.panels.some((panel) => panel === target || this._containsPanel(panel, target));
        }
        return false;
    }

    refreshContent(panel) {
        const content = this.panelFactory(panel.type, panel);
        panel.setContent(content);

        if (panel.type === 'outliner' && window.refreshOutliner) {
            window.refreshOutliner();
        }
    }

    _replaceNodeInTree(oldNode, newNode) {
        const parent = oldNode?.parent || null;
        if (parent instanceof Split) {
            parent.replaceChild(oldNode, newNode);
        } else {
            this.rootElement.innerHTML = '';
            this.root = newNode;
            if (newNode) {
                newNode.parent = null;
                newNode.element.style.flex = '1';
                this.rootElement.appendChild(newNode.element);
            }
        }
    }

    _collapseTabGroupIfNeeded(group) {
        if (!(group instanceof TabGroup)) return;
        if (group.panels.length > 1) {
            group.renderTabs();
            return;
        }

        if (group.isFloating) {
            const rect = group.element.getBoundingClientRect();
            const lonePanel = group.panels[0] || null;
            if (lonePanel) {
                group.removePanel(lonePanel);
                lonePanel.setTabbed(false);
                lonePanel.parent = null;
                lonePanel.makeFloating(rect.left, rect.top, rect.width, rect.height);
            }
            if (group.element.parentNode) {
                group.element.parentNode.removeChild(group.element);
            }
            return;
        }

        const lonePanel = group.panels[0] || null;
        if (!lonePanel) {
            if (this.root === group) {
                this.root = null;
                this.rootElement.innerHTML = '';
            } else if (group.parent instanceof Split) {
                const sibling = group.parent.childA === group ? group.parent.childB : group.parent.childA;
                if (sibling) {
                    this._replaceNodeInTree(group.parent, sibling);
                }
            }
            return;
        }

        group.removePanel(lonePanel);
        lonePanel.setTabbed(false);
        lonePanel.parent = group.parent;
        this._replaceNodeInTree(group, lonePanel);
    }

    _removeFromTree(node) {
        // Helper: Remove node from tree structure only, don't touch registry
        if (this.root === node) {
            this.root = null;
            this.rootElement.innerHTML = '';
            return null;
        }

        const parent = node.parent;
        if (!parent) return null; // Already out of tree or floating
        if (parent instanceof TabGroup) {
            parent.removePanel(node);
            this._collapseTabGroupIfNeeded(parent);
            return null;
        }
        const sibling = (parent.childA === node) ? parent.childB : parent.childA;
        const grandparent = parent.parent;

        if (grandparent) {
            grandparent.replaceChild(parent, sibling);
        } else {
            // Parent was root. Sibling becomes new root.
            this.rootElement.innerHTML = '';
            this.root = sibling;
            sibling.parent = null;
            sibling.element.style.flex = '1'; // Reset flex to fill screen
            this.rootElement.appendChild(this.root.element);
        }

        return sibling;
    }

    removePanel(panel, options = {}) {
        // Full removal: from tree AND registry
        if (!panel.isFloating) {
            if (this.root === panel) {
                // Interactive closes keep one docked panel alive, but layout replacement/reset
                // must be able to dispose it so it cannot remain registered as a ghost panel.
                if (options.allowEmptyWorkspace !== true) return;
                this._removeFromTree(panel);
            } else if (panel.parent instanceof TabGroup) {
                const group = panel.parent;
                group.removePanel(panel);
                this._collapseTabGroupIfNeeded(group);
            } else if (this._removeFromTree(panel) === null) {
                return;
            }
        }

        // Cleanup & unregister
        panel.onRemove();

        // Sync UI
        if (window.updateWindowsMenu) window.updateWindowsMenu();

        // Trigger resize
        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    movePanel(sourcePanel, targetNode, direction, zone) {
        // 1. Remove Source from tree ONLY (keep in registry)
        this._removeFromTree(sourcePanel);

        // 2. Insert into new location (Target)
        // Similar to splitPanel but reusing existing instance
        const parent = targetNode.parent;
        const newSplit = new Split(this, direction, 0.5, parent);

        // Determine A/B based on zone
        // Left/Top: Source is A, Target is B
        // Right/Bottom: Target is A, Source is B
        if (zone === 'left' || zone === 'top') {
            newSplit.setChildren(sourcePanel, targetNode);
        } else {
            newSplit.setChildren(targetNode, sourcePanel);
        }

        if (parent) {
            parent.replaceChild(targetNode, newSplit);
        } else {
            // Target was root
            this.rootElement.innerHTML = '';
            this.root = newSplit;
            this.rootElement.appendChild(this.root.element);
        }

        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    startTabbedPanelDrag(panel, group, startEvent) {
        if (!panel || !(group instanceof TabGroup) || panel.parent !== group) return;

        let isDragging = false;
        let hasDetached = false;
        const initialRect = group.element.getBoundingClientRect();
        const anchorOffsetX = startEvent.clientX - initialRect.left;
        const anchorOffsetY = startEvent.clientY - initialRect.top;

        const onMouseMove = (event) => {
            const dx = event.clientX - startEvent.clientX;
            const dy = event.clientY - startEvent.clientY;
            if (!isDragging && Math.abs(dx) <= 5 && Math.abs(dy) <= 5) {
                return;
            }

            if (!hasDetached) {
                hasDetached = true;
                isDragging = true;

                group.removePanel(panel);
                this._collapseTabGroupIfNeeded(group);

                const floatX = event.clientX - anchorOffsetX;
                const floatY = event.clientY - Math.min(anchorOffsetY, 18);
                panel.makeFloating(floatX, floatY, initialRect.width, initialRect.height);
                this.bringPanelToFront(panel);
            }

            const nextLeft = event.clientX - anchorOffsetX;
            const nextTop = Math.max(this.getFloatingMinTop(), event.clientY - Math.min(anchorOffsetY, 18));
            panel.element.style.left = nextLeft + 'px';
            panel.element.style.top = nextTop + 'px';
            this.scheduleDockOverlayUpdate(event.clientX, event.clientY, panel);
        };

        const onMouseUp = (event) => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);

            if (!hasDetached) return;

            const dockInfo = this.getDockTarget(event.clientX, event.clientY, panel);
            if (dockInfo) {
                this.dockPanel(panel, dockInfo.panel, dockInfo.direction, dockInfo.zone);
            }
            this.hideDockOverlay();
            this.schedulePersistLayout();
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    }

    mergePanelIntoTabs(sourcePanel, targetNode) {
        if (!sourcePanel || !targetNode) return;
        const existingGroup = targetNode instanceof TabGroup ? targetNode : null;

        if (existingGroup && existingGroup.containsPanel(sourcePanel)) {
            existingGroup.setActivePanel(sourcePanel);
            return;
        }

        if ((existingGroup && existingGroup.isFloating) || (targetNode instanceof Panel && targetNode.isFloating)) {
            this.mergePanelIntoFloatingTabs(sourcePanel, targetNode);
            return;
        }

        if (sourcePanel.parent instanceof TabGroup) {
            const oldGroup = sourcePanel.parent;
            oldGroup.removePanel(sourcePanel);
            this._collapseTabGroupIfNeeded(oldGroup);
        } else if (!sourcePanel.isFloating) {
            this._removeFromTree(sourcePanel);
        }

        sourcePanel.makeDocked();

        if (existingGroup) {
            existingGroup.addPanel(sourcePanel, { activate: true });
        } else {
            const tabGroup = new TabGroup(this, targetNode.parent);
            this._replaceNodeInTree(targetNode, tabGroup);
            tabGroup.addPanel(targetNode, { activate: false });
            tabGroup.addPanel(sourcePanel, { activate: true });
        }

        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    mergePanelIntoFloatingTabs(sourcePanel, targetNode) {
        if (!sourcePanel || !targetNode) return;
        const existingGroup = targetNode instanceof TabGroup ? targetNode : null;

        if (existingGroup && existingGroup.containsPanel(sourcePanel)) {
            existingGroup.setActivePanel(sourcePanel);
            return;
        }

        if (sourcePanel.parent instanceof TabGroup) {
            const oldGroup = sourcePanel.parent;
            oldGroup.removePanel(sourcePanel);
            this._collapseTabGroupIfNeeded(oldGroup);
        } else if (!sourcePanel.isFloating) {
            this._removeFromTree(sourcePanel);
        }

        let tabGroup = existingGroup;
        if (!tabGroup) {
            const targetPanel = targetNode instanceof Panel ? targetNode : null;
            if (!targetPanel) return;
            const rect = targetPanel.element.getBoundingClientRect();
            tabGroup = new TabGroup(this, null);
            tabGroup.makeFloating(rect.left, rect.top, rect.width, rect.height);
            tabGroup.addPanel(targetPanel, { activate: false });
        }

        tabGroup.addPanel(sourcePanel, { activate: true });
        this.bringPanelToFront(tabGroup);
        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    splitPanel(targetPanel, direction, ratio, newType) {
        if (!targetPanel || !(targetPanel instanceof Panel)) return;

        const parent = targetPanel.parent;
        const newPanel = new Panel(this, newType);
        const newSplit = new Split(this, direction, ratio, parent);

        // Configure children (Target first, New second)
        // If 'vertical' split (top/bottom): Target Top, New Bottom
        // If 'horizontal' split (left/right): Target Left, New Right
        newSplit.setChildren(targetPanel, newPanel);

        if (parent) {
            parent.replaceChild(targetPanel, newSplit);
        } else {
            // Target was root
            this.rootElement.innerHTML = '';
            this.root = newSplit;
            this.rootElement.appendChild(this.root.element);
        }

        // Initialize Content for new panel
        this.refreshContent(newPanel);

        // Trigger resize
        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    hasPanelType(type) {
        for (const panel of this.panels) {
            if (panel.type === type) return true;
        }
        return false;
    }

    getPanelByType(type) {
        const normalizedType = String(type || '').trim().toLowerCase();
        if (!normalizedType) return null;
        for (const panel of this.panels) {
            if (String(panel?.type || '').trim().toLowerCase() === normalizedType) return panel;
        }
        return null;
    }

    revealPanel(panelOrType) {
        const panel = panelOrType instanceof Panel
            ? panelOrType
            : this.getPanelByType(panelOrType);
        if (!panel) return null;

        if (this.maximizedPanel && !this._containsPanel(this.maximizedPanel, panel)) {
            this.toggleMaximize(this.maximizedPanel);
        }

        const tabGroup = panel.parent instanceof TabGroup ? panel.parent : null;
        if (tabGroup) tabGroup.setActivePanel(panel);

        if (tabGroup?.isFloating) this.bringPanelToFront(tabGroup);
        else if (panel.isFloating) this.bringPanelToFront(panel);

        this.requestResizeNotification();
        return panel;
    }

    getDefaultOpenPlacement(type, options = {}) {
        if (options?.defaultPlacement === false) return null;
        if (options?.defaultPlacement && typeof options.defaultPlacement === 'object') {
            return options.defaultPlacement;
        }
        const normalizedType = String(type || '').trim().toLowerCase();
        return PANEL_DEFAULT_OPEN_PLACEMENTS[normalizedType] || null;
    }

    placePanelByDefault(panel, type, options = {}) {
        if (!panel || !panel.isFloating) return false;
        const placement = this.getDefaultOpenPlacement(type, options);
        if (!placement) return false;

        const tabTarget = placement.tabTarget ? this.getPanelByType(placement.tabTarget) : null;
        if (tabTarget && tabTarget !== panel) {
            const tabTargetNode = tabTarget.parent instanceof TabGroup ? tabTarget.parent : tabTarget;
            this.dockPanel(panel, tabTargetNode, 'horizontal', 'tab');
            return true;
        }

        const fallbacks = Array.isArray(placement.fallbacks) ? placement.fallbacks : [];
        for (const fallback of fallbacks) {
            if (!fallback || typeof fallback !== 'object') continue;
            if (fallback.mode === 'dock') {
                const target = this.getPanelByType(fallback.targetType);
                if (!target || target === panel) continue;
                const targetNode = target.parent instanceof TabGroup ? target.parent : target;
                this.dockPanel(panel, targetNode, fallback.direction || 'horizontal', fallback.zone || 'right');
                return true;
            }
            if (fallback.mode === 'workspace' && this.root) {
                this.dockPanel(
                    panel,
                    this.root,
                    fallback.direction || 'vertical',
                    fallback.zone || 'workspace-bottom'
                );
                return true;
            }
        }
        return false;
    }

    openPanel(type, options = {}) {
        const existingPanel = this.getPanelByType(type);
        if (existingPanel) {
            existingPanel.options = { ...(existingPanel.options || {}), ...(options || {}) };
            existingPanel.refreshTitle();
            return this.revealPanel(existingPanel);
        }

        const newPanel = new Panel(this, type, null, options);

        // Open as floating by default in the center
        const { width: w, height: h } = this.getDefaultFloatingPanelSize(type, options);
        const x = (window.innerWidth - w) / 2;
        const y = (window.innerHeight - h) / 2;

        newPanel.makeFloating(x, y, w, h);
        this.refreshContent(newPanel);
        this.placePanelByDefault(newPanel, type, options);

        this.requestResizeNotification();
        this.schedulePersistLayout();
        return newPanel;
    }

    floatPanel(panel, x, y, w, h) {
        // Minimum one docked panel rule (silent)
        if (this.root === panel) return;

        // Remove from tree
        this._removeFromTree(panel);
        // Make floating
        panel.makeFloating(x, y, w, h);
        // Ensure registry is kept (it is, unless we removed it)
        this.requestResizeNotification();
        this.schedulePersistLayout();
    }

    dockPanel(sourcePanel, targetPanel, direction, zone) {
        if (!sourcePanel.isFloating) return;

        const sourceRect = sourcePanel.element?.getBoundingClientRect?.() || null;
        sourcePanel.makeDocked();

        if (zone === 'tab') {
            this.mergePanelIntoTabs(sourcePanel, targetPanel);
            return;
        }

        if (targetPanel === this.root && (zone === 'workspace-left' || zone === 'workspace-right' || zone === 'workspace-top' || zone === 'workspace-bottom')) {
            const existingRoot = this.root;
            if (!existingRoot) return;

            const rootRect = this.rootElement.getBoundingClientRect();
            const useHorizontal = zone === 'workspace-left' || zone === 'workspace-right';
            const sizeRatio = useHorizontal
                ? ((sourceRect && rootRect.width > 0) ? (sourceRect.width / rootRect.width) : 0.2)
                : ((sourceRect && rootRect.height > 0) ? (sourceRect.height / rootRect.height) : 0.2);
            const desiredShare = Math.max(0.12, Math.min(0.25, Number.isFinite(sizeRatio) ? sizeRatio : 0.2));
            const sourceIsFirst = zone === 'workspace-left' || zone === 'workspace-top';
            const splitRatio = sourceIsFirst ? desiredShare : (1 - desiredShare);
            const splitDirection = useHorizontal ? 'horizontal' : 'vertical';
            const newSplit = new Split(this, splitDirection, splitRatio, null);

            if (sourceIsFirst) {
                newSplit.setChildren(sourcePanel, existingRoot);
            } else {
                newSplit.setChildren(existingRoot, sourcePanel);
            }

            this.rootElement.innerHTML = '';
            this.root = newSplit;
            this.rootElement.appendChild(this.root.element);
            this.requestResizeNotification();
            this.schedulePersistLayout();
            return;
        }

        // Use existing movePanel logic? 
        // movePanel expects sourcePanel to be in tree? No, it expects it to be in registry.
        // It calls _removeFromTree(sourcePanel), which is fine if it's already removed (returns null, but we can handle that or modifying movePanel)

        // Actually movePanel calls _removeFromTree. If it's floating, it's already out of tree.
        // _removeFromTree checks if root. If floating, parent is null.
        // We should just manually insert it or reuse logic.

        // Let's reuse movePanel but ensure it handles "not in tree" gracefully.
        // OR better: direct logic here since it's cleaner.

        const parent = targetPanel.parent;
        const newSplit = new Split(this, direction, 0.5, parent);

        if (zone === 'left' || zone === 'top') {
            newSplit.setChildren(sourcePanel, targetPanel);
        } else {
            newSplit.setChildren(targetPanel, sourcePanel);
        }

        if (parent) {
            parent.replaceChild(targetPanel, newSplit);
        } else {
            this.rootElement.innerHTML = '';
            this.root = newSplit;
            this.rootElement.appendChild(this.root.element);
        }

        this.requestResizeNotification();
        this.schedulePersistLayout();
    }



    getDockTarget(mx, my, sourcePanel) {
        const floatingTabTarget = this._getFloatingTabTarget(mx, my, sourcePanel);
        if (floatingTabTarget) return floatingTabTarget;

        const workspaceTarget = this._getWorkspaceDockTarget(mx, my, sourcePanel);
        if (workspaceTarget) return workspaceTarget;

        const targets = [];
        this._collectDockTargets(this.root, targets);
        for (const panel of targets) {
            if (panel === sourcePanel || panel.isFloating) continue;
            if (panel instanceof TabGroup && panel.containsPanel(sourcePanel)) continue;

            const rect = panel.element.getBoundingClientRect();
            if (mx >= rect.left && mx <= rect.right && my >= rect.top && my <= rect.bottom) {
                const headerRect = panel.header?.getBoundingClientRect?.();
                if (headerRect && my >= headerRect.top && my <= headerRect.bottom && mx >= headerRect.left && mx <= headerRect.right) {
                    return { panel, direction: 'tab', zone: 'tab', rect: headerRect };
                }

                const zoneSize = 0.1; // 20% of the border
                const zoneMargin = (1.0 - zoneSize) / 2; // 0.4
                const threshold = 0.15; // Width/Height of the trigger area from the edge
                const x = (mx - rect.left) / rect.width;
                const y = (my - rect.top) / rect.height;

                let zone = 'center';
                let direction = 'horizontal';

                // Check central 20% of each border
                if (x < threshold && y > zoneMargin && y < (zoneMargin + zoneSize)) { zone = 'left'; direction = 'horizontal'; }
                else if (x > (1.0 - threshold) && y > zoneMargin && y < (zoneMargin + zoneSize)) { zone = 'right'; direction = 'horizontal'; }
                else if (y < threshold && x > zoneMargin && x < (zoneMargin + zoneSize)) { zone = 'top'; direction = 'vertical'; }
                else if (y > (1.0 - threshold) && x > zoneMargin && x < (zoneMargin + zoneSize)) { zone = 'bottom'; direction = 'vertical'; }

                if (zone !== 'center') {
                    return { panel, direction, zone, rect };
                }
            }
        }
        return null;
    }

    _getWorkspaceDockTarget(mx, my, sourcePanel) {
        if (!this.root || !this.rootElement) return null;
        if (this.root === sourcePanel) return null;

        const rect = this.rootElement.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return null;

        const edgeThreshold = 12;
        const withinExpandedBounds =
            mx >= (rect.left - edgeThreshold) &&
            mx <= (rect.right + edgeThreshold) &&
            my >= (rect.top - edgeThreshold) &&
            my <= (rect.bottom + edgeThreshold);
        if (!withinExpandedBounds) return null;

        const distances = [
            { zone: 'workspace-left', value: Math.abs(mx - rect.left), within: my >= rect.top && my <= rect.bottom },
            { zone: 'workspace-right', value: Math.abs(mx - rect.right), within: my >= rect.top && my <= rect.bottom },
            { zone: 'workspace-top', value: Math.abs(my - rect.top), within: mx >= rect.left && mx <= rect.right },
            { zone: 'workspace-bottom', value: Math.abs(my - rect.bottom), within: mx >= rect.left && mx <= rect.right }
        ].filter((entry) => entry.within && entry.value <= edgeThreshold);

        if (distances.length === 0) return null;

        distances.sort((a, b) => a.value - b.value);
        const best = distances[0];
        const direction = (best.zone === 'workspace-left' || best.zone === 'workspace-right') ? 'horizontal' : 'vertical';
        return {
            panel: this.root,
            direction,
            zone: best.zone,
            rect,
            scope: 'workspace'
        };
    }

    updateDockOverlay(mx, my, sourcePanel) {
        let bestTarget = this.getDockTarget(mx, my, sourcePanel);
        let previewTarget = null;
        let isStrong = false;

        if (bestTarget) {
            previewTarget = bestTarget;
            isStrong = true;
        } else {
            // Find closest panel for proximity glow
            const targets = [];
            this._collectDockTargets(this.root, targets);
            for (const panel of targets) {
                if (panel === sourcePanel || panel.isFloating) continue;
                if (panel instanceof TabGroup && panel.containsPanel(sourcePanel)) continue;
                const rect = panel.element.getBoundingClientRect();

                // If inside panel, show predictive hint for the closest edge-center
                if (mx >= rect.left && mx <= rect.right && my >= rect.top && my <= rect.bottom) {
                    const headerRect = panel.header?.getBoundingClientRect?.();
                    if (headerRect && my >= headerRect.top && my <= headerRect.bottom && mx >= headerRect.left && mx <= headerRect.right) {
                        previewTarget = { panel, direction: 'tab', zone: 'tab', rect: headerRect };
                        isStrong = false;
                        break;
                    }

                    const x = (mx - rect.left) / rect.width;
                    const y = (my - rect.top) / rect.height;

                    // Determine closest zone even if not in it
                    const dxL = x;
                    const dxR = 1.0 - x;
                    const dyT = y;
                    const dyB = 1.0 - y;
                    const minDist = Math.min(dxL, dxR, dyT, dyB);

                    let zone = 'center';
                    let direction = 'horizontal';
                    if (minDist === dxL) { zone = 'left'; direction = 'horizontal'; }
                    else if (minDist === dxR) { zone = 'right'; direction = 'horizontal'; }
                    else if (minDist === dyT) { zone = 'top'; direction = 'vertical'; }
                    else if (minDist === dyB) { zone = 'bottom'; direction = 'vertical'; }

                    previewTarget = { panel, direction, zone, rect };
                    isStrong = false;
                    break;
                }
            }
        }

        if (previewTarget) {
            const { rect, zone, scope } = previewTarget;
            let ox = rect.left, oy = rect.top, ow = rect.width, oh = rect.height;

            const zoneSize = 0.1;
            const zoneMargin = (1.0 - zoneSize) / 2;

            if (scope === 'workspace') {
                const workspaceBand = 0.2;
                if (zone === 'workspace-left') {
                    ow = rect.width * workspaceBand;
                    oh = rect.height;
                } else if (zone === 'workspace-right') {
                    ox = rect.right - (rect.width * workspaceBand);
                    ow = rect.width * workspaceBand;
                    oh = rect.height;
                } else if (zone === 'workspace-top') {
                    ow = rect.width;
                    oh = rect.height * workspaceBand;
                } else if (zone === 'workspace-bottom') {
                    oy = rect.bottom - (rect.height * workspaceBand);
                    ow = rect.width;
                    oh = rect.height * workspaceBand;
                }
            }
            else if (zone === 'tab') {
                ox = rect.left;
                oy = rect.top;
                ow = rect.width;
                oh = rect.height;
            }
            else if (zone === 'left') {
                ow *= 0.15; // Match threshold
                oy += (rect.height * zoneMargin);
                oh *= zoneSize;
            }
            else if (zone === 'right') {
                ox += rect.width * (1.0 - 0.15);
                ow *= 0.15;
                oy += (rect.height * zoneMargin);
                oh *= zoneSize;
            }
            else if (zone === 'top') {
                oh *= 0.15;
                ox += (rect.width * zoneMargin);
                ow *= zoneSize;
            }
            else if (zone === 'bottom') {
                oy += rect.height * (1.0 - 0.15);
                oh *= 0.15;
                ox += (rect.width * zoneMargin);
                ow *= zoneSize;
            }

            const overlaySignature = [
                Math.round(ox),
                Math.round(oy),
                Math.round(ow),
                Math.round(oh),
                zone,
                isStrong ? 1 : 0
            ].join(':');
            if (this._dockOverlaySignature === overlaySignature) return;
            this._dockOverlaySignature = overlaySignature;
            Object.assign(this.dockOverlay.style, {
                display: 'block',
                left: ox + 'px',
                top: oy + 'px',
                width: ow + 'px',
                height: oh + 'px',
                background: isStrong ? 'color-mix(in srgb, var(--editor-accent) 34%, transparent)' : 'var(--editor-accent-bg)',
                border: isStrong ? '1px solid var(--editor-accent)' : '1px solid var(--editor-accent-strong)',
                boxShadow: isStrong ? '0 0 20px color-mix(in srgb, var(--editor-accent) 40%, transparent)' : '0 0 12px color-mix(in srgb, var(--editor-accent) 22%, transparent)'
            });
        } else {
            this.hideDockOverlay();
        }
    }

    serializeLayout() {
        const data = {
            docked: this._serializeNode(this.root),
            floating: []
        };
        this.panels.forEach((panel) => {
            if (!(panel instanceof Panel) || !panel.isFloating || !panel.element) return;
            const rect = panel.element.getBoundingClientRect();
            data.floating.push({
                type: panel.type,
                options: panel.options || {},
                x: Math.round(Number.parseFloat(panel.element.style.left) || rect.left || 0),
                y: Math.round(Number.parseFloat(panel.element.style.top) || rect.top || 0),
                w: Math.round(Number.parseFloat(panel.element.style.width) || rect.width || 0),
                h: Math.round(Number.parseFloat(panel.element.style.height) || rect.height || 0)
            });
        });
        return data;
    }

    _serializeNode(node) {
        if (!node) return null;
        if (node instanceof Panel) {
            return {
                type: 'panel',
                panelType: node.type,
                options: node.options,
                maximized: node === this.maximizedPanel
            };
        } else if (node instanceof TabGroup) {
            return {
                type: 'tabs',
                activePanelType: node.activePanel?.type || null,
                maximized: node === this.maximizedPanel,
                panels: node.panels.map((panel) => this._serializeNode(panel))
            };
        } else if (node instanceof Split) {
            return {
                type: 'split',
                direction: node.direction,
                ratio: this._savedState?.get(node)?.ratio ?? node.ratio,
                childA: this._serializeNode(node.childA),
                childB: this._serializeNode(node.childB)
            };
        }
        return null;
    }

    applyLayout(data) {
        if (!data) return;

        // 1. Clear everything
        if (this.maximizedPanel) this.toggleMaximize(this.maximizedPanel);
        const allPanels = Array.from(this.panels);
        for (const p of allPanels) {
            this.removePanel(p, { allowEmptyWorkspace: true });
        }
        this.root = null;
        this.rootElement.innerHTML = '';

        // 2. Reconstruct tree
        if (data.docked) {
            this.root = this._deserializeNode(data.docked, null);
            if (this.root) {
                this.rootElement.appendChild(this.root.element);
            }
        }

        // 3. Reconstruct floating
        if (data.floating) {
            for (const f of data.floating) {
                const panel = new Panel(this, f.type, null, f.options);
                panel.makeFloating(f.x, f.y, f.w, f.h);
                this.refreshContent(panel);
            }
        }

        // 4. Refresh content for all docked panels
        this.panels.forEach(p => {
            if (!p.isFloating) {
                this.refreshContent(p);
            }
        });

        const maximizedNode = this._findSerializedMaximizedNode(this.root, data.docked);
        if (maximizedNode) this.toggleMaximize(maximizedNode);

        this.requestResizeNotification();
    }

    _findSerializedMaximizedNode(node, data) {
        if (!node || !data) return null;
        if (data.maximized === true) return node;
        if (node instanceof Split && data.type === 'split') {
            return this._findSerializedMaximizedNode(node.childA, data.childA)
                || this._findSerializedMaximizedNode(node.childB, data.childB);
        }
        if (node instanceof TabGroup && data.type === 'tabs') {
            for (let i = 0; i < node.panels.length; i++) {
                const found = this._findSerializedMaximizedNode(node.panels[i], data.panels?.[i]);
                if (found) return found;
            }
        }
        return null;
    }

    _deserializeNode(data, parent) {
        if (!data) return null;
        if (data.type === 'panel') {
            return new Panel(this, data.panelType, parent, data.options);
        } else if (data.type === 'tabs') {
            const group = new TabGroup(this, parent);
            (data.panels || []).forEach((panelData) => {
                const panel = this._deserializeNode(panelData, group);
                if (panel instanceof Panel) {
                    group.addPanel(panel, { activate: false });
                }
            });
            const activePanel = group.panels.find((panel) => panel.type === data.activePanelType) || group.panels[0] || null;
            if (activePanel) {
                group.setActivePanel(activePanel);
            }
            return group;
        } else if (data.type === 'split') {
            const split = new Split(this, data.direction, data.ratio, parent);
            const childA = this._deserializeNode(data.childA, split);
            const childB = this._deserializeNode(data.childB, split);
            if (childA && childB) {
                split.setChildren(childA, childB);
            }
            return split;
        }
        return null;
    }

    resetToDefaultLayout() {
        if (this.maximizedPanel) this.toggleMaximize(this.maximizedPanel);
        const allPanels = Array.from(this.panels);
        for (const p of allPanels) {
            this.removePanel(p, { allowEmptyWorkspace: true });
        }
        this.root = null;
        this.rootElement.innerHTML = '';
        this.init();

        // Sync UI
        if (window.updateWindowsMenu) window.updateWindowsMenu();
    }

    hideDockOverlay() {
        this._pendingDockOverlay = null;
        if (this._dockOverlayFrame !== null) {
            if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._dockOverlayFrame);
            else clearTimeout(this._dockOverlayFrame);
            this._dockOverlayFrame = null;
        }
        this._dockOverlaySignature = '';
        if (this.dockOverlay.style.display === 'none') return;
        this.dockOverlay.style.display = 'none';
    }

    _collectDockTargets(node, targets) {
        if (!node) return;
        if (node instanceof Split) {
            this._collectDockTargets(node.childA, targets);
            this._collectDockTargets(node.childB, targets);
            return;
        }
        if (node instanceof Panel || node instanceof TabGroup) {
            targets.push(node);
        }
    }
}



