export class GuiWidgetService {
    normalizeWidgetId(value) {
        return value == null ? '' : String(value).trim();
    }

    _isPlaceholderWidgetToken(value) {
        const token = String(value == null ? '' : value).trim().toLowerCase();
        if (!token) return true;
        return (
            token === 'widget'
            || token === '[widget]'
            || token === '(widget)'
            || token === 'select widget'
            || token === 'widget id'
            || token === 'none'
            || token === 'null'
            || token === 'undefined'
            || token === '0'
        );
    }

    _isMissingWidgetRef(widgetRef) {
        if (!widgetRef || widgetRef === 0) return true;
        if (typeof widgetRef === 'string' || typeof widgetRef === 'number') {
            return this._isPlaceholderWidgetToken(widgetRef);
        }
        if (typeof widgetRef !== 'object') return false;
        const id = this.normalizeWidgetId(widgetRef.id);
        const logicName = this.normalizeWidgetId(widgetRef.logicName);
        const name = this.normalizeWidgetId(widgetRef.name);
        return this._isPlaceholderWidgetToken(id) && this._isPlaceholderWidgetToken(logicName) && this._isPlaceholderWidgetToken(name);
    }

    _extractWidgetRefFromObject(candidate) {
        if (!candidate) return '';
        if (typeof candidate === 'string' || typeof candidate === 'number') {
            return this.normalizeWidgetId(candidate);
        }
        if (typeof candidate !== 'object') return '';

        const id = this.normalizeWidgetId(candidate.id);
        if (id) return id;
        const logicName = this.normalizeWidgetId(candidate.logicName);
        if (logicName) return logicName;
        return this.normalizeWidgetId(candidate.name);
    }

    _resolveContextWidgetRef(context) {
        if (!context || typeof context !== 'object') return '';
        const directWidgetRef = this._extractWidgetRefFromObject(context.widgetRef);
        if (directWidgetRef) return directWidgetRef;

        const directWidget = this._extractWidgetRefFromObject(context.widget);
        if (directWidget) return directWidget;

        const guiEventWidget = this._extractWidgetRefFromObject(context.guiEvent && context.guiEvent.widget);
        if (guiEventWidget) return guiEventWidget;

        return '';
    }

    _resolveWidgetRecord(widgetRef, options = {}) {
        const resolver = typeof options.resolveWidgetRecord === 'function'
            ? options.resolveWidgetRecord
            : null;
        if (!resolver || this._isMissingWidgetRef(widgetRef)) return null;
        try {
            return resolver(widgetRef) || null;
        } catch (_error) {
            return null;
        }
    }

    resolveWidgetRef(widgetRef, widgetIdRaw, options = {}) {
        const widgetId = this.normalizeWidgetId(widgetIdRaw);
        const hasExplicitWidgetId = widgetId && !this._isPlaceholderWidgetToken(widgetId);
        if (this._isMissingWidgetRef(widgetRef) && hasExplicitWidgetId) return widgetId;
        if (this._isMissingWidgetRef(widgetRef)) {
            const contextWidgetRef = this._resolveContextWidgetRef(options.context);
            if (contextWidgetRef) return contextWidgetRef;
        }

        if (!this._isMissingWidgetRef(widgetRef)) {
            const widgetRecord = this._resolveWidgetRecord(widgetRef, options);
            if (widgetRecord) return widgetRef;

            if (hasExplicitWidgetId) {
                const explicitRecord = this._resolveWidgetRecord(widgetId, options);
                if (explicitRecord) return widgetId;
            }

            const contextWidgetRef = this._resolveContextWidgetRef(options.context);
            if (contextWidgetRef) {
                const contextRecord = this._resolveWidgetRecord(contextWidgetRef, options);
                if (contextRecord || !options.resolveWidgetRecord) return contextWidgetRef;
            }
        }
        return widgetRef;
    }

    resolveWidgetRefWithLegacy(options = {}) {
        const resolveData = typeof options.resolveData === 'function' ? options.resolveData : null;
        const node = options.node || null;
        const logicData = options.logicData || null;
        const index = options.index || null;
        let widgetRef = options.widgetRef;

        let widgetId = this.normalizeWidgetId(options.widgetIdRaw);
        if (!widgetId && options.legacyIdRaw != null) {
            widgetId = String(options.legacyIdRaw).trim();
        }

        if (this._isPlaceholderWidgetToken(widgetId)) widgetId = '';

        if (this._isMissingWidgetRef(widgetRef) && !widgetId) {
            widgetId = this._resolveContextWidgetRef(options.context);
        }

        if (this._isMissingWidgetRef(widgetRef) && !widgetId && index && index.linksByTarget && resolveData && node) {
            const widgetInputMap = index.linksByTarget.get(node.id);
            const widgetLink = widgetInputMap ? widgetInputMap.get('widget') : null;
            const sourceNode = widgetLink ? index.nodes.get(widgetLink.sNode) : null;
            if (sourceNode && sourceNode.type === 'EDGE-get-gui-widget') {
                const sourceIdRaw = resolveData(sourceNode, 'logicName', logicData, null, index);
                if (sourceIdRaw != null) widgetId = String(sourceIdRaw).trim();
            }
        }

        if (this._isMissingWidgetRef(widgetRef) && widgetId) {
            widgetRef = widgetId;
        }

        if (!this._isMissingWidgetRef(widgetRef)) {
            const widgetRecord = this._resolveWidgetRecord(widgetRef, options);
            if (!widgetRecord) {
                const contextWidgetRef = this._resolveContextWidgetRef(options.context);
                if (contextWidgetRef) {
                    const contextRecord = this._resolveWidgetRecord(contextWidgetRef, options);
                    if (contextRecord || !options.resolveWidgetRecord) {
                        widgetRef = contextWidgetRef;
                    }
                }
            }
        }

        return widgetRef;
    }
}
