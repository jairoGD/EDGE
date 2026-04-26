export class GuiWidgetService {
    normalizeWidgetId(value) {
        return value == null ? '' : String(value).trim();
    }

    _isMissingWidgetRef(widgetRef) {
        return !widgetRef || widgetRef === 0;
    }

    resolveWidgetRef(widgetRef, widgetIdRaw) {
        const widgetId = this.normalizeWidgetId(widgetIdRaw);
        if (this._isMissingWidgetRef(widgetRef) && widgetId) return widgetId;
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

        return widgetRef;
    }
}
