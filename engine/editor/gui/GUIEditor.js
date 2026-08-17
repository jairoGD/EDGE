import {
    PROJECT_GUI_FILENAME,
    createDefaultGUIAsset,
    createInterface,
    createWidget,
    getGridLayoutChildLocalRects,
    getWidgetAnchorOffsets,
    getWidgetLocalRect,
    getWidgetLocalRectFromOffsetXY,
    getWidgetOffsetXY,
    normalizeGUIScaleMode,
    normalizeWidgetAnchor,
    normalizeWidgetPivot,
    sanitizeGUIAsset,
    sanitizeInterface,
    sanitizeWidget
} from '../../shared/GUIAsset.js?v=58';
import { createWidgetAppearancePatch } from './WidgetAppearance.js?v=1';

function normalizeProjectRoot(projectRoot) {
    return typeof projectRoot === 'string'
        ? projectRoot.replace(/\\/g, '/').replace(/\/$/, '')
        : null;
}

function createTemplateId() {
    return `widget-template-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36)}`;
}

function cloneValue(value) {
    if (typeof globalThis.structuredClone === 'function') {
        return globalThis.structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
}

const WIDGET_SHARED_PROPERTY_CATEGORIES = new Set(['variables', 'scripts', 'logics']);

function normalizeWidgetSharedPropertyCategory(value) {
    const category = String(value || '').trim().toLowerCase();
    return WIDGET_SHARED_PROPERTY_CATEGORIES.has(category) ? category : '';
}

function isWidgetAttachmentInCategory(entry, category) {
    const path = String(entry?.path || '').trim().toLowerCase();
    const isLogic = path.endsWith('.logic');
    if (category === 'logics') return isLogic;
    if (category === 'scripts') return !isLogic && (path.endsWith('.js') || path.endsWith('.py'));
    return false;
}

export class ProjectGUIEditor {
    constructor() {
        this.projectRoot = null;
        this.assetPath = null;
        this.asset = createDefaultGUIAsset();
        this.fileExists = false;
        this.dirty = false;
        this.loadState = 'idle';
        this.loadError = null;
        this.selectedInterfaceId = this.asset.interfaces[0]?.id || null;
        this.selectedWidgetId = null;
        this.selectedWidgetIds = [];
        this.selectedWidgetRefs = [];
    }

    getAssetPath(projectRoot = this.projectRoot) {
        const normalizedRoot = normalizeProjectRoot(projectRoot);
        return normalizedRoot ? `${normalizedRoot}/${PROJECT_GUI_FILENAME}` : null;
    }

    async ensureLoaded(projectRoot) {
        const normalizedRoot = normalizeProjectRoot(projectRoot);
        if (!normalizedRoot) {
            this.projectRoot = null;
            this.assetPath = null;
            this.asset = createDefaultGUIAsset();
            this.fileExists = false;
            this.dirty = false;
            this.loadState = 'idle';
            this.loadError = null;
            this.selectedInterfaceId = this.asset.interfaces[0]?.id || null;
            this.selectedWidgetId = null;
            this.selectedWidgetIds = [];
            this.selectedWidgetRefs = [];
            return this.asset;
        }

        const nextAssetPath = this.getAssetPath(normalizedRoot);
        if (
            normalizedRoot === this.projectRoot
            && nextAssetPath === this.assetPath
            && this.loadState !== 'failed'
        ) {
            this.ensureSelection();
            return this.asset;
        }

        // New project/root: force selection reset so editor UI doesn't carry state across projects.
        this.selectedInterfaceId = null;
        this.selectedWidgetId = null;
        this.selectedWidgetIds = [];
        this.selectedWidgetRefs = [];
        this.projectRoot = normalizedRoot;
        this.assetPath = nextAssetPath;
        this.fileExists = false;
        this.loadState = 'loading';
        this.loadError = null;

        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(this.assetPath)}&t=${Date.now()}`);
            if (response.ok) {
                this.asset = sanitizeGUIAsset(await response.json());
                this.fileExists = true;
                this.loadState = 'loaded';
            } else if (response.status === 404) {
                this.asset = createDefaultGUIAsset();
                this.loadState = 'missing';
            } else {
                throw new Error(`Failed to read GUI asset (${response.status}): ${this.assetPath}`);
            }
        } catch (error) {
            console.warn('[ProjectGUIEditor] Failed to load GUI asset. Saving is disabled until reload succeeds.', error);
            this.asset = createDefaultGUIAsset();
            this.fileExists = false;
            this.loadState = 'failed';
            this.loadError = error;
        }

        this.dirty = this.loadState === 'missing';
        this.ensureSelection();
        return this.asset;
    }

    ensureSelection() {
        if (!Array.isArray(this.asset.interfaces) || this.asset.interfaces.length === 0) {
            this.asset.interfaces = [createInterface({ name: 'Main Interface', layer: 0 })];
        }
        if (!this.selectedInterfaceId || !this.getInterfaceById(this.selectedInterfaceId)) {
            this.selectedInterfaceId = this.asset.interfaces[0].id;
        }
        const legacySelectionIds = Array.isArray(this.selectedWidgetIds) ? this.selectedWidgetIds : [];
        const selectionRefs = Array.isArray(this.selectedWidgetRefs) ? this.selectedWidgetRefs.slice() : [];
        if (selectionRefs.length === 0 && this.selectedInterfaceId) {
            legacySelectionIds.forEach((widgetId) => {
                selectionRefs.push({ interfaceId: this.selectedInterfaceId, widgetId });
            });
        }
        if (
            this.selectedInterfaceId
            && this.selectedWidgetId
            && !selectionRefs.some((ref) => (
                ref?.interfaceId === this.selectedInterfaceId
                && ref?.widgetId === this.selectedWidgetId
            ))
        ) {
            selectionRefs.unshift({
                interfaceId: this.selectedInterfaceId,
                widgetId: this.selectedWidgetId
            });
        }

        const seen = new Set();
        this.selectedWidgetRefs = selectionRefs.filter((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return false;
            if (!this.getWidgetById(interfaceId, widgetId)) return false;
            seen.add(key);
            ref.interfaceId = interfaceId;
            ref.widgetId = widgetId;
            return true;
        });

        const primaryRef = this.selectedWidgetRefs.find((ref) => (
            ref.interfaceId === this.selectedInterfaceId
            && ref.widgetId === this.selectedWidgetId
        )) || this.selectedWidgetRefs.find((ref) => ref.interfaceId === this.selectedInterfaceId) || null;
        this.selectedWidgetId = primaryRef?.widgetId || null;
        this.selectedWidgetIds = this.selectedWidgetRefs
            .filter((ref) => ref.interfaceId === this.selectedInterfaceId)
            .map((ref) => ref.widgetId);
    }

    async save() {
        if (!this.assetPath) return false;
        if (this.loadState === 'failed') {
            throw new Error(`Cannot save GUI asset because its previous contents could not be loaded: ${this.assetPath}`);
        }
        const response = await fetch('/api/save', {
            method: 'POST',
            body: JSON.stringify({
                path: this.assetPath,
                content: JSON.stringify(this.asset, null, 2)
            })
        });
        if (!response.ok) {
            throw new Error(`Failed to save GUI asset: ${this.assetPath}`);
        }
        this.fileExists = true;
        this.dirty = false;
        this.loadState = 'loaded';
        this.loadError = null;
        return true;
    }

    markDirty() {
        this.dirty = true;
    }

    syncViewportSize(width, height, markDirty = false) {
        const nextWidth = Math.max(1, Number(width) || 1280);
        const nextHeight = Math.max(1, Number(height) || 720);
        if (
            this.asset.metadata.viewportWidth === nextWidth &&
            this.asset.metadata.viewportHeight === nextHeight
        ) {
            return;
        }
        this.asset.metadata.viewportWidth = nextWidth;
        this.asset.metadata.viewportHeight = nextHeight;
        if (markDirty) this.markDirty();
    }

    getViewportSize() {
        return {
            width: Number(this.asset.metadata.viewportWidth) || 1280,
            height: Number(this.asset.metadata.viewportHeight) || 720
        };
    }

    getViewportScaleMode() {
        return normalizeGUIScaleMode(this.asset?.metadata?.viewportScaleMode, 'scale-with-screen');
    }

    setViewportScaleMode(mode, markDirty = true) {
        const nextMode = normalizeGUIScaleMode(mode, 'scale-with-screen');
        if (!this.asset.metadata || typeof this.asset.metadata !== 'object') {
            this.asset.metadata = {};
        }
        if (this.getViewportScaleMode() === nextMode) return false;
        this.asset.metadata.viewportScaleMode = nextMode;
        if (markDirty) this.markDirty();
        return true;
    }

    getSortedInterfaces() {
        return [...this.asset.interfaces].sort((a, b) => {
            if (a.layer !== b.layer) return a.layer - b.layer;
            return a.name.localeCompare(b.name);
        });
    }

    normalizeInterfaceLayers() {
        this.getSortedInterfaces().forEach((guiInterface, index) => {
            guiInterface.layer = index;
        });
    }

    getInterfaceById(interfaceId) {
        return this.asset.interfaces.find((guiInterface) => guiInterface.id === interfaceId) || null;
    }

    getSelectedInterface() {
        return this.getInterfaceById(this.selectedInterfaceId);
    }

    selectInterface(interfaceId) {
        const guiInterface = this.getInterfaceById(interfaceId);
        if (!guiInterface) return null;
        this.selectedInterfaceId = guiInterface.id;
        this.ensureSelection();
        return guiInterface;
    }

    clearSelection() {
        this.selectedWidgetId = null;
        this.selectedWidgetIds = [];
        this.selectedWidgetRefs = [];
    }

    selectWidget(interfaceId, widgetId) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;
        this.setSelectedWidgetRefs([{ interfaceId, widgetId }], { interfaceId, widgetId });
        return widget;
    }

    setSelectedWidgetIds(interfaceId, widgetIds = [], preferredWidgetId = null) {
        const safeInterfaceId = interfaceId || this.selectedInterfaceId;
        const refs = (Array.isArray(widgetIds) ? widgetIds : [])
            .map((widgetId) => ({ interfaceId: safeInterfaceId, widgetId }));
        const preferredRef = preferredWidgetId
            ? { interfaceId: safeInterfaceId, widgetId: preferredWidgetId }
            : null;
        this.setSelectedWidgetRefs(refs, preferredRef);
        return this.getSelectedWidgetIds();
    }

    setSelectedWidgetRefs(widgetRefs = [], preferredRef = null) {
        const unique = [];
        const seen = new Set();
        (Array.isArray(widgetRefs) ? widgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            if (!this.getWidgetById(interfaceId, widgetId)) return;
            seen.add(key);
            unique.push({ interfaceId, widgetId });
        });

        const primaryRef = unique.find((ref) => (
            ref.interfaceId === preferredRef?.interfaceId
            && ref.widgetId === preferredRef?.widgetId
        )) || unique[0] || null;
        this.selectedWidgetRefs = unique;
        if (primaryRef) {
            this.selectedInterfaceId = primaryRef.interfaceId;
            this.selectedWidgetId = primaryRef.widgetId;
        } else {
            this.selectedWidgetId = null;
        }
        this.selectedWidgetIds = unique
            .filter((ref) => ref.interfaceId === this.selectedInterfaceId)
            .map((ref) => ref.widgetId);
        return this.getSelectedWidgetRefs();
    }

    getSelectedWidgetRefs() {
        if (!Array.isArray(this.selectedWidgetRefs)) return [];
        return this.selectedWidgetRefs.map((ref) => ({ ...ref }));
    }

    getSelectedWidgetIds() {
        if (!Array.isArray(this.selectedWidgetIds)) return [];
        return this.selectedWidgetIds.slice();
    }

    isWidgetSelected(interfaceId, widgetId) {
        return this.getSelectedWidgetRefs().some((ref) => (
            ref.interfaceId === interfaceId && ref.widgetId === widgetId
        ));
    }

    getSelectedWidget() {
        if (!this.selectedInterfaceId || !this.selectedWidgetId) return null;
        return this.getWidgetById(this.selectedInterfaceId, this.selectedWidgetId);
    }

    getWidgetTemplates() {
        const templates = Array.isArray(this.asset?.metadata?.widgetTemplates)
            ? this.asset.metadata.widgetTemplates
            : [];
        return templates
            .filter((template) => template && Array.isArray(template.widgets) && template.widgets.length > 0)
            .slice()
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }

    getWidgetTemplateById(templateId) {
        return this.getWidgetTemplates().find((template) => template.id === templateId) || null;
    }

    saveWidgetTemplate(name, template) {
        const trimmedName = String(name || '').trim();
        if (!trimmedName || !template || !Array.isArray(template.widgets) || template.widgets.length === 0) return null;
        if (!this.asset.metadata || typeof this.asset.metadata !== 'object') {
            this.asset.metadata = {};
        }
        if (!Array.isArray(this.asset.metadata.widgetTemplates)) {
            this.asset.metadata.widgetTemplates = [];
        }

        const savedTemplate = {
            id: createTemplateId(),
            name: trimmedName,
            rootId: template.rootId || template.widgets[0]?.id || '',
            widgets: cloneValue(template.widgets)
        };
        this.asset.metadata.widgetTemplates.push(savedTemplate);
        this.markDirty();
        return savedTemplate;
    }

    deleteWidgetTemplate(templateId) {
        if (!templateId || !Array.isArray(this.asset?.metadata?.widgetTemplates)) return false;
        const beforeCount = this.asset.metadata.widgetTemplates.length;
        this.asset.metadata.widgetTemplates = this.asset.metadata.widgetTemplates.filter((template) => template?.id !== templateId);
        if (this.asset.metadata.widgetTemplates.length === beforeCount) return false;
        this.markDirty();
        return true;
    }

    addInterface() {
        const nextLayer = this.asset.interfaces.length > 0
            ? Math.max(...this.asset.interfaces.map((guiInterface) => guiInterface.layer)) + 1
            : 0;
        const guiInterface = createInterface({
            name: `Interface ${this.asset.interfaces.length + 1}`,
            layer: nextLayer,
            widgets: []
        });
        this.asset.interfaces.push(guiInterface);
        this.selectedInterfaceId = guiInterface.id;
        this.selectedWidgetId = null;
        this.selectedWidgetIds = [];
        this.selectedWidgetRefs = [];
        this.markDirty();
        return guiInterface;
    }

    deleteInterface(interfaceId) {
        if (!this.getInterfaceById(interfaceId)) return false;
        this.asset.interfaces = this.asset.interfaces.filter((guiInterface) => guiInterface.id !== interfaceId);
        if (this.asset.interfaces.length === 0) {
            this.asset.interfaces.push(createInterface({ name: 'Main Interface', layer: 0 }));
        }
        this.normalizeInterfaceLayers();
        this.selectedInterfaceId = this.asset.interfaces[0].id;
        this.selectedWidgetId = null;
        this.selectedWidgetIds = [];
        this.selectedWidgetRefs = [];
        this.markDirty();
        return true;
    }

    reorderInterface(interfaceId, direction) {
        const ordered = this.getSortedInterfaces();
        const index = ordered.findIndex((guiInterface) => guiInterface.id === interfaceId);
        if (index < 0) return false;
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= ordered.length) return false;
        const currentLayer = ordered[index].layer;
        ordered[index].layer = ordered[targetIndex].layer;
        ordered[targetIndex].layer = currentLayer;
        this.normalizeInterfaceLayers();
        this.markDirty();
        return true;
    }

    moveInterfaceToIndex(interfaceId, targetIndex) {
        const ordered = this.getSortedInterfaces();
        const currentIndex = ordered.findIndex((guiInterface) => guiInterface.id === interfaceId);
        if (currentIndex < 0) return false;
        const clampedIndex = Math.max(0, Math.min(targetIndex, ordered.length - 1));
        if (clampedIndex === currentIndex) return false;
        const moved = ordered.splice(currentIndex, 1)[0];
        ordered.splice(clampedIndex, 0, moved);
        ordered.forEach((guiInterface, index) => {
            guiInterface.layer = index;
        });
        this.markDirty();
        return true;
    }

    updateInterface(interfaceId, patch = {}) {
        const guiInterface = this.getInterfaceById(interfaceId);
        if (!guiInterface) return null;
        const sanitized = sanitizeInterface({ ...guiInterface, ...patch }, guiInterface.layer);
        guiInterface.name = sanitized.name;
        guiInterface.layer = sanitized.layer;
        guiInterface.visible = sanitized.visible;
        guiInterface.keep = sanitized.keep;
        guiInterface.interactive = sanitized.interactive;
        this.markDirty();
        return guiInterface;
    }

    getWidgets(interfaceId) {
        return this.getInterfaceById(interfaceId)?.widgets || [];
    }

    getWidgetById(interfaceId, widgetId) {
        return this.getWidgets(interfaceId).find((widget) => widget.id === widgetId) || null;
    }

    getWidgetComputedLocalRect(interfaceId, widgetId, containerRectOverride = null) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;

        const containerRect = containerRectOverride || this.getContainerRect(interfaceId, widget.parentId || null);
        if (!containerRect) return null;

        if (widget.parentId) {
            const parent = this.getWidgetById(interfaceId, widget.parentId);
            if (parent && (parent.type === 'grid-layout' || parent.type === 'virtual-grid-layout')) {
                const siblings = this.getWidgetChildren(interfaceId, parent.id);
                const rectsById = getGridLayoutChildLocalRects(
                    parent,
                    siblings,
                    containerRect.width,
                    containerRect.height
                );
                if (rectsById.has(widget.id)) {
                    return rectsById.get(widget.id);
                }
            }
        }

        return getWidgetLocalRect(widget, containerRect.width, containerRect.height);
    }

    getContainerRect(interfaceId, parentId = null) {
        if (!parentId) {
            const viewport = this.getViewportSize();
            return {
                x: 0,
                y: 0,
                width: Math.max(1, Number(viewport.width) || 1),
                height: Math.max(1, Number(viewport.height) || 1)
            };
        }
        return this.getWidgetAbsoluteRect(interfaceId, parentId);
    }

    getWidgetLocalLayout(interfaceId, widgetId) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;
        const containerRect = this.getContainerRect(interfaceId, widget.parentId || null);
        if (!containerRect) return null;
        const localRect = this.getWidgetComputedLocalRect(interfaceId, widgetId, containerRect)
            || getWidgetLocalRect(widget, containerRect.width, containerRect.height);
        return { widget, containerRect, localRect };
    }

    getWidgetOffset(interfaceId, widgetId) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout) return null;
        return getWidgetOffsetXY(
            layout.widget,
            layout.containerRect.width,
            layout.containerRect.height,
            layout.localRect.x,
            layout.localRect.y,
            layout.localRect.width,
            layout.localRect.height
        );
    }

    applyWidgetLocalRect(interfaceId, widgetId, nextLocalRect, options = {}) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout || !nextLocalRect) return null;
        const { widget, containerRect } = layout;
        const width = Math.max(1, Number(nextLocalRect.width) || 1);
        const height = Math.max(1, Number(nextLocalRect.height) || 1);
        const x = Number(nextLocalRect.x) || 0;
        const y = Number(nextLocalRect.y) || 0;
        const nextMargin = getWidgetAnchorOffsets(
            normalizeWidgetAnchor(widget.anchor),
            x,
            y,
            width,
            height,
            containerRect.width,
            containerRect.height
        );

        const offsets = getWidgetOffsetXY(
            { anchor: widget.anchor, pivot: normalizeWidgetPivot(widget.pivot) },
            containerRect.width,
            containerRect.height,
            x,
            y,
            width,
            height
        );

        widget.margin = nextMargin;
        widget.width = width;
        widget.height = height;
        widget.x = offsets.x;
        widget.y = offsets.y;
        if (options.updatePivot) {
            widget.pivot = normalizeWidgetPivot(options.updatePivot, widget.pivot);
        }
        if (options.updateAnchor) {
            widget.anchor = normalizeWidgetAnchor(options.updateAnchor, widget.anchor);
        }
        this.markDirty();
        return widget;
    }

    setWidgetOffset(interfaceId, widgetId, x, y, width = null, height = null) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout) return null;
        const nextWidth = Math.max(1, Number(width ?? layout.localRect.width) || layout.localRect.width || 1);
        const nextHeight = Math.max(1, Number(height ?? layout.localRect.height) || layout.localRect.height || 1);
        const nextLocalRect = getWidgetLocalRectFromOffsetXY(
            layout.widget,
            layout.containerRect.width,
            layout.containerRect.height,
            Number(x) || 0,
            Number(y) || 0,
            nextWidth,
            nextHeight
        );
        return this.applyWidgetLocalRect(interfaceId, widgetId, nextLocalRect);
    }

    setWidgetSizeKeepingOffset(interfaceId, widgetId, width, height) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout) return null;
        const offset = this.getWidgetOffset(interfaceId, widgetId) || { x: 0, y: 0 };
        return this.setWidgetOffset(interfaceId, widgetId, offset.x, offset.y, width, height);
    }

    setWidgetAnchorPreset(interfaceId, widgetId, anchor, pivot = null, options = {}) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout) return null;
        const { widget, containerRect, localRect } = layout;
        const nextAnchor = normalizeWidgetAnchor(anchor, widget.anchor);
        const nextPivot = normalizeWidgetPivot(
            Array.isArray(pivot) && pivot.length >= 2 ? pivot : widget.pivot,
            widget.pivot
        );
        const fitToContainer = !!options.fitToContainer;
        if (fitToContainer) {
            widget.anchor = nextAnchor;
            widget.pivot = nextPivot;
            widget.margin = [0, 0, 0, 0];
            widget.width = Math.max(1, Number(containerRect.width) || 1);
            widget.height = Math.max(1, Number(containerRect.height) || 1);
            widget.x = 0;
            widget.y = 0;
            this.markDirty();
            return widget;
        }

        const nextMargin = getWidgetAnchorOffsets(
            nextAnchor,
            localRect.x,
            localRect.y,
            localRect.width,
            localRect.height,
            containerRect.width,
            containerRect.height
        );
        const nextOffset = getWidgetOffsetXY(
            { anchor: nextAnchor, pivot: nextPivot },
            containerRect.width,
            containerRect.height,
            localRect.x,
            localRect.y,
            localRect.width,
            localRect.height
        );
        widget.anchor = nextAnchor;
        widget.pivot = nextPivot;
        widget.margin = nextMargin;
        widget.width = localRect.width;
        widget.height = localRect.height;
        widget.x = nextOffset.x;
        widget.y = nextOffset.y;
        this.markDirty();
        return widget;
    }

    setWidgetPivot(interfaceId, widgetId, pivotX, pivotY) {
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (!layout) return null;
        const { widget, containerRect, localRect } = layout;
        const nextPivot = normalizeWidgetPivot([pivotX, pivotY], widget.pivot);
        const nextOffset = getWidgetOffsetXY(
            { anchor: widget.anchor, pivot: nextPivot },
            containerRect.width,
            containerRect.height,
            localRect.x,
            localRect.y,
            localRect.width,
            localRect.height
        );
        widget.pivot = nextPivot;
        widget.x = nextOffset.x;
        widget.y = nextOffset.y;
        this.markDirty();
        return widget;
    }

    setWidgetMargin(interfaceId, widgetId, marginPatch = {}) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;
        const current = Array.isArray(widget.margin) ? widget.margin : [0, 0, 0, 0];
        const nextMargin = [
            Number.isFinite(Number(marginPatch[0])) ? Number(marginPatch[0]) : current[0],
            Number.isFinite(Number(marginPatch[1])) ? Number(marginPatch[1]) : current[1],
            Number.isFinite(Number(marginPatch[2])) ? Number(marginPatch[2]) : current[2],
            Number.isFinite(Number(marginPatch[3])) ? Number(marginPatch[3]) : current[3]
        ];
        widget.margin = nextMargin;
        const layout = this.getWidgetLocalLayout(interfaceId, widgetId);
        if (layout) {
            const offset = this.getWidgetOffset(interfaceId, widgetId) || { x: widget.x || 0, y: widget.y || 0 };
            widget.width = layout.localRect.width;
            widget.height = layout.localRect.height;
            widget.x = offset.x;
            widget.y = offset.y;
        }
        this.markDirty();
        return widget;
    }

    addWidget(interfaceId, type, overrides = {}, parentId = null) {
        const guiInterface = this.getInterfaceById(interfaceId);
        if (!guiInterface) return null;
        const typeCount = guiInterface.widgets.filter((widget) => widget.type === type).length + 1;
        const typeLabel = String(type || '')
            .split('-')
            .filter(Boolean)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ');
        const baseOverrides = overrides && typeof overrides === 'object' ? { ...overrides } : {};
        if (!Array.isArray(baseOverrides.pivot) || baseOverrides.pivot.length < 2) {
            baseOverrides.pivot = [0.5, 0.5];
        }
        const widget = createWidget(type, {
            name: baseOverrides.name || `${typeLabel} ${typeCount}`,
            parentId,
            ...baseOverrides
        });
        guiInterface.widgets.push(widget);
        this.setSelectedWidgetRefs(
            [{ interfaceId, widgetId: widget.id }],
            { interfaceId, widgetId: widget.id }
        );
        this.markDirty();
        return widget;
    }

    updateWidget(interfaceId, widgetId, patch = {}) {
        const widgets = this.getWidgets(interfaceId);
        const index = widgets.findIndex((widget) => widget.id === widgetId);
        if (index < 0) return null;
        const current = widgets[index];
        widgets[index] = sanitizeWidget({ ...current, ...patch, id: current.id, type: current.type });
        this.markDirty();
        return widgets[index];
    }

    copyWidgetAppearance(interfaceId, sourceWidgetId, targetWidgetIds = []) {
        const sourceWidget = this.getWidgetById(interfaceId, sourceWidgetId);
        if (!sourceWidget) return [];

        const appearancePatch = createWidgetAppearancePatch(sourceWidget);
        const uniqueTargetIds = Array.from(new Set(Array.isArray(targetWidgetIds) ? targetWidgetIds : []));
        const updatedWidgets = [];

        uniqueTargetIds.forEach((targetWidgetId) => {
            if (!targetWidgetId || targetWidgetId === sourceWidgetId) return;
            const targetWidget = this.getWidgetById(interfaceId, targetWidgetId);
            if (!targetWidget || targetWidget.type !== sourceWidget.type) return;
            const updatedWidget = this.updateWidget(interfaceId, targetWidgetId, cloneValue(appearancePatch));
            if (updatedWidget) updatedWidgets.push(updatedWidget);
        });

        return updatedWidgets;
    }

    copyWidgetAppearanceAcrossInterfaces(sourceInterfaceId, sourceWidgetId, targetWidgetRefs = []) {
        const sourceWidget = this.getWidgetById(sourceInterfaceId, sourceWidgetId);
        if (!sourceWidget) return [];

        const appearancePatch = createWidgetAppearancePatch(sourceWidget);
        const updatedWidgets = [];
        const seen = new Set();
        (Array.isArray(targetWidgetRefs) ? targetWidgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            seen.add(key);
            if (interfaceId === sourceInterfaceId && widgetId === sourceWidgetId) return;
            const targetWidget = this.getWidgetById(interfaceId, widgetId);
            if (!targetWidget || targetWidget.type !== sourceWidget.type) return;
            const updatedWidget = this.updateWidget(interfaceId, widgetId, cloneValue(appearancePatch));
            if (updatedWidget) updatedWidgets.push(updatedWidget);
        });
        return updatedWidgets;
    }

    getWidgetSharedPropertyValues(widget, category) {
        const normalizedCategory = normalizeWidgetSharedPropertyCategory(category);
        if (!widget || !normalizedCategory) return [];
        if (normalizedCategory === 'variables') {
            return cloneValue(Array.isArray(widget.vars) ? widget.vars : []);
        }
        return cloneValue((Array.isArray(widget.scripts) ? widget.scripts : [])
            .filter((entry) => isWidgetAttachmentInCategory(entry, normalizedCategory)));
    }

    applyWidgetSharedPropertiesAcrossInterfaces(
        sourceInterfaceId,
        sourceWidgetId,
        targetWidgetRefs = [],
        category,
        mode = 'copy'
    ) {
        const normalizedCategory = normalizeWidgetSharedPropertyCategory(category);
        const normalizedMode = String(mode || '').trim().toLowerCase() === 'replace' ? 'replace' : 'copy';
        const sourceWidget = this.getWidgetById(sourceInterfaceId, sourceWidgetId);
        if (!sourceWidget || !normalizedCategory) return [];

        const sourceValues = this.getWidgetSharedPropertyValues(sourceWidget, normalizedCategory);
        if (normalizedMode === 'copy' && sourceValues.length === 0) return [];

        const updatedWidgets = [];
        const seen = new Set();
        (Array.isArray(targetWidgetRefs) ? targetWidgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            seen.add(key);
            if (interfaceId === sourceInterfaceId && widgetId === sourceWidgetId) return;

            const targetWidget = this.getWidgetById(interfaceId, widgetId);
            if (!targetWidget) return;

            let patch;
            if (normalizedCategory === 'variables') {
                const targetValues = Array.isArray(targetWidget.vars) ? targetWidget.vars : [];
                const sourceVariableNames = new Set(sourceValues.map((entry) => (
                    String(entry?.name || '').trim().toLowerCase()
                )).filter(Boolean));
                patch = {
                    vars: normalizedMode === 'replace'
                        ? cloneValue(sourceValues)
                        : cloneValue([
                            ...targetValues.filter((entry) => (
                                !sourceVariableNames.has(String(entry?.name || '').trim().toLowerCase())
                            )),
                            ...sourceValues
                        ])
                };
            } else {
                const targetAttachments = Array.isArray(targetWidget.scripts) ? targetWidget.scripts : [];
                patch = {
                    scripts: normalizedMode === 'replace'
                        ? cloneValue([
                            ...targetAttachments.filter((entry) => (
                                !isWidgetAttachmentInCategory(entry, normalizedCategory)
                            )),
                            ...sourceValues
                        ])
                        : cloneValue([...targetAttachments, ...sourceValues])
                };
            }

            const updatedWidget = this.updateWidget(interfaceId, widgetId, patch);
            if (updatedWidget) updatedWidgets.push(updatedWidget);
        });
        return updatedWidgets;
    }

    clearWidgetSharedPropertiesAcrossInterfaces(targetWidgetRefs = [], category) {
        const normalizedCategory = normalizeWidgetSharedPropertyCategory(category);
        if (!normalizedCategory) return [];

        const updatedWidgets = [];
        const seen = new Set();
        (Array.isArray(targetWidgetRefs) ? targetWidgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            seen.add(key);

            const targetWidget = this.getWidgetById(interfaceId, widgetId);
            if (!targetWidget) return;

            let patch;
            if (normalizedCategory === 'variables') {
                if (!Array.isArray(targetWidget.vars) || targetWidget.vars.length === 0) return;
                patch = { vars: [] };
            } else {
                const targetAttachments = Array.isArray(targetWidget.scripts) ? targetWidget.scripts : [];
                const nextAttachments = targetAttachments.filter((entry) => (
                    !isWidgetAttachmentInCategory(entry, normalizedCategory)
                ));
                if (nextAttachments.length === targetAttachments.length) return;
                patch = { scripts: cloneValue(nextAttachments) };
            }

            const updatedWidget = this.updateWidget(interfaceId, widgetId, patch);
            if (updatedWidget) updatedWidgets.push(updatedWidget);
        });
        return updatedWidgets;
    }

    getWidgetChildren(interfaceId, widgetId) {
        return this.getWidgets(interfaceId).filter((widget) => widget.parentId === widgetId);
    }

    collectWidgetDescendants(interfaceId, widgetId, bucket = new Set()) {
        this.getWidgetChildren(interfaceId, widgetId).forEach((child) => {
            if (bucket.has(child.id)) return;
            bucket.add(child.id);
            this.collectWidgetDescendants(interfaceId, child.id, bucket);
        });
        return bucket;
    }

    isDescendantWidget(interfaceId, widgetId, candidateParentId) {
        if (!candidateParentId) return false;
        const descendants = this.collectWidgetDescendants(interfaceId, widgetId, new Set());
        return descendants.has(candidateParentId);
    }

    deleteWidget(interfaceId, widgetId) {
        const guiInterface = this.getInterfaceById(interfaceId);
        if (!guiInterface) return false;
        const idsToDelete = this.collectWidgetDescendants(interfaceId, widgetId, new Set([widgetId]));
        guiInterface.widgets = guiInterface.widgets.filter((widget) => !idsToDelete.has(widget.id));
        const remainingRefs = this.getSelectedWidgetRefs().filter((ref) => (
            ref.interfaceId !== interfaceId || !idsToDelete.has(ref.widgetId)
        ));
        this.setSelectedWidgetRefs(remainingRefs, remainingRefs[0] || null);
        this.markDirty();
        return true;
    }

    reparentWidget(interfaceId, widgetId, newParentId) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;
        if (newParentId === widgetId) return false;
        if (this.isDescendantWidget(interfaceId, widgetId, newParentId)) return false;

        const absoluteRect = this.getWidgetAbsoluteRect(interfaceId, widgetId);
        if (!absoluteRect) return false;

        widget.parentId = newParentId || null;
        const containerRect = this.getContainerRect(interfaceId, widget.parentId);
        if (!containerRect) return false;
        const updated = this.applyWidgetLocalRect(interfaceId, widgetId, {
            x: absoluteRect.x - containerRect.x,
            y: absoluteRect.y - containerRect.y,
            width: absoluteRect.width,
            height: absoluteRect.height
        });
        return !!updated;
    }

    moveWidgetToInterface(sourceInterfaceId, widgetId, targetInterfaceId, newParentId = null) {
        const sourceInterface = this.getInterfaceById(sourceInterfaceId);
        const targetInterface = this.getInterfaceById(targetInterfaceId);
        if (!sourceInterface || !targetInterface) return false;
        const widget = this.getWidgetById(sourceInterfaceId, widgetId);
        if (!widget) return false;
        if (sourceInterfaceId === targetInterfaceId) {
            return this.reparentWidget(sourceInterfaceId, widgetId, newParentId);
        }

        const absoluteRect = this.getWidgetAbsoluteRect(sourceInterfaceId, widgetId);
        if (!absoluteRect) return false;

        const idsToMove = this.collectWidgetDescendants(sourceInterfaceId, widgetId, new Set([widgetId]));
        const movingWidgets = sourceInterface.widgets.filter((entry) => idsToMove.has(entry.id));
        sourceInterface.widgets = sourceInterface.widgets.filter((entry) => !idsToMove.has(entry.id));

        movingWidgets.forEach((entry) => {
            if (entry.id === widgetId) {
                entry.parentId = newParentId || null;
            }
        });

        targetInterface.widgets.push(...movingWidgets);
        const containerRect = this.getContainerRect(targetInterfaceId, newParentId || null);
        if (!containerRect) return false;
        this.applyWidgetLocalRect(targetInterfaceId, widgetId, {
            x: absoluteRect.x - containerRect.x,
            y: absoluteRect.y - containerRect.y,
            width: absoluteRect.width,
            height: absoluteRect.height
        });
        const selectedRefs = this.getSelectedWidgetRefs().map((ref) => (
            ref.interfaceId === sourceInterfaceId && idsToMove.has(ref.widgetId)
                ? { interfaceId: targetInterfaceId, widgetId: ref.widgetId }
                : ref
        ));
        const preferredRef = this.selectedWidgetId === widgetId
            ? { interfaceId: targetInterfaceId, widgetId }
            : selectedRefs.find((ref) => (
                ref.interfaceId === this.selectedInterfaceId
                && ref.widgetId === this.selectedWidgetId
            )) || null;
        this.setSelectedWidgetRefs(selectedRefs, preferredRef);
        return true;
    }

    reorderWidget(interfaceId, widgetId, mode = 'front') {
        const guiInterface = this.getInterfaceById(interfaceId);
        if (!guiInterface || !Array.isArray(guiInterface.widgets)) return false;
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;

        const parentId = widget.parentId || null;
        const siblingIds = guiInterface.widgets
            .filter((entry) => (entry.parentId || null) === parentId)
            .map((entry) => entry.id);
        const currentSiblingIndex = siblingIds.indexOf(widgetId);
        if (currentSiblingIndex < 0) return false;

        let targetSiblingIndex = currentSiblingIndex;
        if (mode === 'front') targetSiblingIndex = siblingIds.length - 1;
        else if (mode === 'forward') targetSiblingIndex = currentSiblingIndex + 1;
        else if (mode === 'backward') targetSiblingIndex = currentSiblingIndex - 1;
        else if (mode === 'back') targetSiblingIndex = 0;
        else return false;

        targetSiblingIndex = Math.max(0, Math.min(siblingIds.length - 1, targetSiblingIndex));
        if (targetSiblingIndex === currentSiblingIndex) return false;

        const movingIndex = guiInterface.widgets.findIndex((entry) => entry.id === widgetId);
        const targetSiblingId = siblingIds[targetSiblingIndex];
        const targetIndex = guiInterface.widgets.findIndex((entry) => entry.id === targetSiblingId);
        if (movingIndex < 0 || targetIndex < 0) return false;

        const [movingWidget] = guiInterface.widgets.splice(movingIndex, 1);
        const adjustedTargetIndex = targetIndex > movingIndex ? targetIndex - 1 : targetIndex;
        const insertIndex = mode === 'front' || mode === 'forward'
            ? adjustedTargetIndex + 1
            : adjustedTargetIndex;
        guiInterface.widgets.splice(Math.max(0, Math.min(guiInterface.widgets.length, insertIndex)), 0, movingWidget);
        const selectedRefs = this.getSelectedWidgetRefs();
        if (this.isWidgetSelected(interfaceId, widgetId)) {
            this.setSelectedWidgetRefs(selectedRefs, { interfaceId, widgetId });
        } else {
            this.setSelectedWidgetRefs([{ interfaceId, widgetId }], { interfaceId, widgetId });
        }
        this.markDirty();
        return true;
    }

    getInterfaceTree(interfaceId) {
        const widgets = this.getWidgets(interfaceId);
        const map = new Map();
        widgets.forEach((widget) => {
            map.set(widget.id, { widget, children: [] });
        });
        const roots = [];
        map.forEach((node) => {
            if (node.widget.parentId && map.has(node.widget.parentId)) {
                map.get(node.widget.parentId).children.push(node);
            } else {
                roots.push(node);
            }
        });
        return roots;
    }

    getWidgetAbsoluteRect(interfaceId, widgetId) {
        const widget = this.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;
        const chain = [];
        let current = widget;
        while (current) {
            chain.unshift(current);
            if (!current.parentId) break;
            current = this.getWidgetById(interfaceId, current.parentId);
        }

        const viewport = this.getViewportSize();
        let container = {
            x: 0,
            y: 0,
            width: Math.max(1, Number(viewport.width) || 1),
            height: Math.max(1, Number(viewport.height) || 1)
        };
        let absoluteRect = null;
        let parentEntry = null;
        chain.forEach((entry) => {
            let localRect = null;
            if (parentEntry && (parentEntry.type === 'grid-layout' || parentEntry.type === 'virtual-grid-layout')) {
                const siblings = this.getWidgetChildren(interfaceId, parentEntry.id);
                const rectsById = getGridLayoutChildLocalRects(
                    parentEntry,
                    siblings,
                    container.width,
                    container.height
                );
                localRect = rectsById.get(entry.id) || null;
            }
            if (!localRect) {
                localRect = getWidgetLocalRect(entry, container.width, container.height);
            }
            absoluteRect = {
                x: container.x + localRect.x,
                y: container.y + localRect.y,
                width: localRect.width,
                height: localRect.height
            };
            container = absoluteRect;
            parentEntry = entry;
        });
        return absoluteRect;
    }
}

let singleton = null;

export function getProjectGUIEditorSingleton() {
    if (!singleton) singleton = new ProjectGUIEditor();
    return singleton;
}



