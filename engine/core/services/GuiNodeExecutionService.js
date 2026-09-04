import * as THREE from 'three';

export class GuiNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeApi() {
        return this.engine && this.engine.logic ? this.engine.logic : null;
    }

    _getGuiApi(methodName = '') {
        const edge = this._getEdgeApi();
        if (
            edge
            && edge.gui
            && (!methodName || typeof edge.gui[methodName] === 'function')
        ) {
            return edge.gui;
        }
        return edge;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _hasInputLink(runtime, node, fieldId) {
        return !!(runtime && typeof runtime.hasInputLink === 'function' && runtime.hasInputLink(node, fieldId));
    }

    _isEmptyWidgetRef(value) {
        if (value == null || value === 0) return true;
        if (typeof value === 'string' || typeof value === 'number') {
            const token = String(value).trim().toLowerCase();
            return !token
                || token === 'widget'
                || token === '[widget]'
                || token === '(widget)'
                || token === 'select widget'
                || token === 'widget id'
                || token === 'none'
                || token === 'null'
                || token === 'undefined'
                || token === '0';
        }
        if (typeof value !== 'object') return false;
        return this._isEmptyWidgetRef(value.id)
            && this._isEmptyWidgetRef(value.logicName)
            && this._isEmptyWidgetRef(value.name);
    }

    _resolveWidgetRef(node, runtime) {
        const widgetRef = runtime.resolveData(node, 'widget');
        const widgetIdRaw = runtime.resolveData(node, 'widgetId');
        const widgetInputLinked = this._hasInputLink(runtime, node, 'widget');
        const explicitWidget = widgetInputLinked || !this._isEmptyWidgetRef(widgetRef);
        const explicitWidgetId = this._hasInputLink(runtime, node, 'widgetId') || !this._isEmptyWidgetRef(widgetIdRaw);
        if (widgetInputLinked && this._isEmptyWidgetRef(widgetRef) && this._isEmptyWidgetRef(widgetIdRaw)) {
            return widgetRef || '';
        }
        const resolvedRef = runtime.resolveWidgetRef(widgetRef, widgetIdRaw, node);
        const edge = this._getEdgeApi();
        if (!edge || typeof edge.getWidget !== 'function') return resolvedRef;
        if (edge.getWidget(resolvedRef)) return resolvedRef;
        if (explicitWidget || explicitWidgetId) return resolvedRef;

        const contextWidgetRef = this._resolveContextWidgetRef(runtime, edge);
        return contextWidgetRef || resolvedRef;
    }

    _resolveContextWidgetRef(runtime, edge = null) {
        const api = edge || this._getEdgeApi();
        const context = runtime && runtime.context ? runtime.context : null;
        if (!context) return '';
        const candidates = [
            context.widgetRef,
            context.widget,
            context.guiEvent && context.guiEvent.widget
        ];
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (!candidate) continue;
            if (!api || typeof api.getWidget !== 'function') return candidate;
            if (api.getWidget(candidate)) return candidate;
        }
        return '';
    }

    _resolveWidgetRefWithLegacy(node, runtime) {
        const widgetRefRaw = runtime.resolveData(node, 'widget');
        const widgetIdRaw = runtime.resolveData(node, 'widgetId');
        const legacyIdRaw = runtime.resolveData(node, 'logicName');
        const widgetInputLinked = this._hasInputLink(runtime, node, 'widget');
        const explicitWidget = widgetInputLinked || !this._isEmptyWidgetRef(widgetRefRaw);
        const explicitWidgetId = this._hasInputLink(runtime, node, 'widgetId') || !this._isEmptyWidgetRef(widgetIdRaw);
        const explicitLegacyId = this._hasInputLink(runtime, node, 'logicName') || !this._isEmptyWidgetRef(legacyIdRaw);
        if (widgetInputLinked && this._isEmptyWidgetRef(widgetRefRaw) && this._isEmptyWidgetRef(widgetIdRaw) && this._isEmptyWidgetRef(legacyIdRaw)) {
            return widgetRefRaw || '';
        }
        const resolvedRef = runtime.resolveWidgetRefWithLegacy(
            node,
            widgetRefRaw,
            widgetIdRaw,
            legacyIdRaw
        );
        const edge = this._getEdgeApi();
        if (!edge || typeof edge.getWidget !== 'function') return resolvedRef;
        if (edge.getWidget(resolvedRef)) return resolvedRef;
        if (explicitWidget || explicitWidgetId || explicitLegacyId) return resolvedRef;
        const contextWidgetRef = this._resolveContextWidgetRef(runtime, edge);
        return contextWidgetRef || resolvedRef;
    }

    _resolveExplicitWidgetRef(node, runtime, objectField = 'widget', idField = 'widgetId') {
        const objectRef = runtime.resolveData(node, objectField);
        const idRef = runtime.resolveData(node, idField);
        const id = idRef == null ? '' : String(idRef).trim();
        if (id) return id;
        return objectRef || '';
    }

    _handleGetGuiWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const logicName = runtime.resolveData(node, 'logicName');
        const data = this._ensureNodeData(node);
        data.output = edge ? edge.getWidget(logicName) : null;
        return { handled: true, stop: false };
    }

    _handleGetCurrentWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        const contextWidgetRef = this._resolveContextWidgetRef(runtime, edge);
        const widget = edge && typeof edge.getWidget === 'function' && contextWidgetRef
            ? edge.getWidget(contextWidgetRef)
            : (contextWidgetRef || null);

        data.widget = widget || null;
        data.id = widget && widget.id != null ? String(widget.id) : '';
        data.name = widget && widget.name != null ? String(widget.name) : '';
        data.logicName = widget && widget.logicName != null ? String(widget.logicName) : '';
        data.type = widget && widget.type != null ? String(widget.type) : '';
        return { handled: true, stop: false };
    }

    _cloneRuntimeValue(value) {
        if (value == null || typeof value !== 'object') return value;
        if (typeof globalThis.structuredClone === 'function') {
            try {
                return globalThis.structuredClone(value);
            } catch (_error) {
                // Fall through to JSON clone.
            }
        }
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_error) {
            return Array.isArray(value) ? [...value] : { ...value };
        }
    }

    _normalizeWidgetVariableType(typeName, runtime) {
        if (runtime && typeof runtime.normalizeLogicVariableTypeName === 'function') {
            return runtime.normalizeLogicVariableTypeName(typeName);
        }
        const raw = String(typeName || 'Float').trim();
        const lower = raw.toLowerCase();
        if (lower === 'int' || lower === 'integer') return 'Int';
        if (lower === 'string' || lower === 'text') return 'String';
        if (lower === 'boolean' || lower === 'bool') return 'Boolean';
        if (lower === 'array' || lower === 'list') return 'Array';
        if (lower === 'object') return 'Object';
        if (lower === 'dict' || lower === 'dictionary' || lower === 'map' || lower === 'json') return 'Dictionary';
        if (lower === 'vector2' || lower === 'vec2') return 'Vector2';
        if (lower === 'vector3' || lower === 'vec3') return 'Vector3';
        if (lower === 'prefab') return 'Prefab';
        return 'Float';
    }

    _defaultWidgetVariableValue(typeName) {
        if (typeName === 'Boolean') return false;
        if (typeName === 'String' || typeName === 'Prefab') return '';
        if (typeName === 'Array') return [];
        if (typeName === 'Dictionary') return {};
        if (typeName === 'Object') return {};
        if (typeName === 'Vector2') return { x: 0, y: 0 };
        if (typeName === 'Vector3') return { x: 0, y: 0, z: 0 };
        return 0;
    }

    _coerceWidgetVariableValue(typeName, value, runtime) {
        const type = this._normalizeWidgetVariableType(typeName, runtime);
        if (runtime && typeof runtime.coerceLogicVariableValue === 'function') {
            return runtime.coerceLogicVariableValue(type, value);
        }
        if (type === 'Boolean') return value === true || value === 1 || String(value).trim().toLowerCase() === 'true';
        if (type === 'String') return value == null ? '' : String(value);
        if (type === 'Prefab') return String(value || '').replace(/\\/g, '/');
        if (type === 'Array') return Array.isArray(value) ? this._cloneRuntimeValue(value) : [];
        if (type === 'Dictionary') return value && typeof value === 'object' && !Array.isArray(value) ? this._cloneRuntimeValue(value) : {};
        if (type === 'Object') return value && typeof value === 'object' ? this._cloneRuntimeValue(value) : {};
        if (type === 'Vector2') {
            return {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0
            };
        }
        if (type === 'Vector3') {
            return {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0,
                z: Number(value && value.z) || 0
            };
        }
        const numeric = Number(value);
        return type === 'Int'
            ? Math.trunc(Number.isFinite(numeric) ? numeric : 0)
            : (Number.isFinite(numeric) ? numeric : 0);
    }

    _resolveWidgetVariableTarget(node, runtime) {
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const manager = this.engine && this.engine.guiManager ? this.engine.guiManager : null;
        if (manager && typeof manager.resolveWidgetHierarchyTarget === 'function') {
            const target = manager.resolveWidgetHierarchyTarget(widgetRef);
            if (target?.widget) return { widget: target.widget, ref: widgetRef, mutable: true };
        }

        const edge = this._getEdgeApi();
        const widget = edge && typeof edge.getWidget === 'function' ? edge.getWidget(widgetRef) : null;
        return widget ? { widget, ref: widgetRef, mutable: false } : { widget: null, ref: widgetRef, mutable: false };
    }

    _findWidgetVariable(widget, varName) {
        const safeName = String(varName || '').trim();
        const variables = Array.isArray(widget?.vars) ? widget.vars : [];
        if (!safeName) return { variable: null, index: -1, variables };
        const index = variables.findIndex((entry) => entry && String(entry.name || '').trim() === safeName);
        return {
            variable: index >= 0 ? variables[index] : null,
            index,
            variables
        };
    }

    _handleGetWidgetVar(node, runtime) {
        const data = this._ensureNodeData(node);
        const target = this._resolveWidgetVariableTarget(node, runtime);
        const varName = runtime.resolveData(node, 'varName');
        const fallback = runtime.resolveData(node, 'defaultValue');
        const found = this._findWidgetVariable(target.widget, varName);

        if (!target.widget || !found.variable) {
            data.value = fallback;
            data.found = false;
            data.type = '';
            return { handled: true, stop: false };
        }

        data.value = found.variable.value;
        data.found = true;
        data.type = String(found.variable.type || '');
        return { handled: true, stop: false };
    }

    _handleSetWidgetVar(node, runtime) {
        const data = this._ensureNodeData(node);
        const target = this._resolveWidgetVariableTarget(node, runtime);
        const varName = String(runtime.resolveData(node, 'varName') || '').trim();
        let inputValue = runtime.resolveData(node, 'value');
        const operation = runtime.resolveData(node, 'operation') || 'Assign';
        const createMissingRaw = runtime.resolveData(node, 'createMissing');
        const createMissing = createMissingRaw === true
            || createMissingRaw === 1
            || String(createMissingRaw == null ? '' : createMissingRaw).trim().toLowerCase() === 'true';

        data.success = false;
        data.found = false;
        data.created = false;
        data.result = undefined;
        data.type = '';

        if (!target.widget || !target.mutable || !varName) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (!Array.isArray(target.widget.vars)) target.widget.vars = [];
        const found = this._findWidgetVariable(target.widget, varName);
        let variable = found.variable;
        data.found = !!variable;

        if (!variable && createMissing) {
            const type = this._normalizeWidgetVariableType(runtime.resolveData(node, 'varType') || 'Float', runtime);
            variable = {
                name: varName,
                type,
                value: this._defaultWidgetVariableValue(type),
                saveEnabled: false,
                debugEnabled: false
            };
            target.widget.vars.push(variable);
            data.created = true;
        }

        if (!variable) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const normalizedVariableType = this._normalizeWidgetVariableType(variable.type, runtime);
        const usesLiteralValue = !this._hasInputLink(runtime, node, 'value');
        if (
            usesLiteralValue
            && (normalizedVariableType === 'Float' || normalizedVariableType === 'Int')
            && typeof inputValue === 'string'
            && inputValue.trim()
        ) {
            const numericValue = Number(inputValue);
            if (Number.isFinite(numericValue)) inputValue = numericValue;
        }

        if (typeof runtime.applyLogicVariableOperation === 'function') {
            runtime.applyLogicVariableOperation(variable, inputValue, operation, {
                nodeLabel: 'SET WIDGET VAR',
                scope: 'object',
                varName,
                variable,
                target: target.widget,
                objectName: String(target.widget.logicName || target.widget.name || target.widget.id || '')
            });
        } else {
            variable.value = this._coerceWidgetVariableValue(variable.type, inputValue, runtime);
        }

        data.success = true;
        data.result = variable.value;
        data.type = String(variable.type || '');
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetParent(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.parent = edge && typeof edge.getWidgetParent === 'function'
            ? edge.getWidgetParent(widgetRef)
            : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetChildren(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const mode = String(runtime.resolveData(node, 'mode') || 'By Index').trim().toLowerCase();
        const data = this._ensureNodeData(node);

        if (mode === 'by name' || mode.includes('name')) {
            const childName = runtime.resolveData(node, 'name');
            data.child = edge && typeof edge.getWidgetChildByName === 'function'
                ? edge.getWidgetChildByName(widgetRef, childName)
                : null;
            return { handled: true, stop: false };
        }

        const childIndex = runtime.resolveData(node, 'index');
        data.child = edge && typeof edge.getWidgetChildByIndex === 'function'
            ? edge.getWidgetChildByIndex(widgetRef, childIndex)
            : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetChildList(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        const children = edge && typeof edge.getWidgetChildList === 'function'
            ? edge.getWidgetChildList(widgetRef)
            : [];
        data.children = Array.isArray(children) ? children : [];
        data.count = data.children.length;
        return { handled: true, stop: false };
    }

    _handleCreateWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        data.widget = edge && typeof edge.createWidget === 'function'
            ? edge.createWidget({
                type: runtime.resolveData(node, 'widgetType') || 'panel',
                parentRef,
                name: runtime.resolveData(node, 'name') || '',
                idPrefix: runtime.resolveData(node, 'idPrefix') || 'runtime-widget'
            })
            : null;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleCreateWidgetFromPrefab(node, runtime) {
        const gui = this._getGuiApi('createWidgetFromPrefab');
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        const created = gui && typeof gui.createWidgetFromPrefab === 'function'
            ? gui.createWidgetFromPrefab(
                runtime.resolveData(node, 'prefab'),
                parentRef,
                runtime.resolveData(node, 'idPrefix') || 'runtime-prefab'
            )
            : null;
        data.widget = created || null;
        data.widgets = [];
        if (created) {
            const pending = [created];
            const visited = new Set();
            while (pending.length > 0) {
                const widget = pending.shift();
                const key = String(widget?.id || widget?.logicName || widget?.name || '');
                if (!widget || (key && visited.has(key))) continue;
                if (key) visited.add(key);
                data.widgets.push(widget);
                const children = typeof gui.getWidgetChildList === 'function'
                    ? gui.getWidgetChildList(widget)
                    : [];
                if (Array.isArray(children)) pending.push(...children);
            }
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleCloneWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        const created = edge && typeof edge.cloneWidget === 'function'
            ? edge.cloneWidget(widgetRef, {
                parentRef,
                offsetX: runtime.resolveData(node, 'offsetX'),
                offsetY: runtime.resolveData(node, 'offsetY'),
                idPrefix: runtime.resolveData(node, 'idPrefix') || 'runtime-clone'
            })
            : null;
        data.clone = created?.root || null;
        data.widgets = Array.isArray(created?.widgets) ? created.widgets : [];
        data.success = !!data.clone;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDestroyWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.destroyWidget === 'function'
            ? !!edge.destroyWidget(widgetRef)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleClearWidgetChildren(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.count = edge && typeof edge.clearWidgetChildren === 'function'
            ? edge.clearWidgetChildren(widgetRef, {
                onlyRuntime: runtime.resolveData(node, 'onlyRuntime') !== false,
                includeHidden: runtime.resolveData(node, 'includeHidden') !== false
            })
            : 0;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetParent(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetParent === 'function'
            ? !!edge.setWidgetParent(widgetRef, parentRef || null)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetSiblingIndex(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetSiblingIndex === 'function'
            ? !!edge.setWidgetSiblingIndex(widgetRef, runtime.resolveData(node, 'index'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetGridLayoutSettings(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setGridLayoutSettings === 'function'
            ? !!edge.setGridLayoutSettings(widgetRef, {
                constraint: runtime.resolveData(node, 'constraint'),
                constraintCount: runtime.resolveData(node, 'constraintCount'),
                startAxis: runtime.resolveData(node, 'startAxis'),
                startCorner: runtime.resolveData(node, 'startCorner'),
                childSizing: runtime.resolveData(node, 'childSizing'),
                spacingX: runtime.resolveData(node, 'spacingX'),
                spacingY: runtime.resolveData(node, 'spacingY'),
                paddingLeft: runtime.resolveData(node, 'paddingLeft'),
                paddingTop: runtime.resolveData(node, 'paddingTop'),
                paddingRight: runtime.resolveData(node, 'paddingRight'),
                paddingBottom: runtime.resolveData(node, 'paddingBottom'),
                containWidth: runtime.resolveData(node, 'containWidth'),
                containHeight: runtime.resolveData(node, 'containHeight'),
                scrollbarSide: runtime.resolveData(node, 'scrollbarSide')
            })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleRefreshWidgetLayout(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveExplicitWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.refreshWidgetLayout === 'function'
            ? !!edge.refreshWidgetLayout(widgetRef || null)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetSiblingIndex(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.index = edge && typeof edge.getWidgetSiblingIndex === 'function'
            ? edge.getWidgetSiblingIndex(widgetRef)
            : -1;
        return { handled: true, stop: false };
    }

    _handleSetWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetData === 'function'
            ? !!edge.setWidgetData(widgetRef, runtime.resolveData(node, 'key'), runtime.resolveData(node, 'value'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        const fallback = runtime.resolveData(node, 'defaultValue');
        data.value = edge && typeof edge.getWidgetData === 'function'
            ? edge.getWidgetData(widgetRef, runtime.resolveData(node, 'key'), fallback)
            : fallback;
        return { handled: true, stop: false };
    }

    _handleClearWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.clearWidgetData === 'function'
            ? !!edge.clearWidgetData(widgetRef, runtime.resolveData(node, 'key'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetRect(node, runtime, screen = false) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const rect = edge && typeof edge[screen ? 'getWidgetScreenRect' : 'getWidgetRect'] === 'function'
            ? edge[screen ? 'getWidgetScreenRect' : 'getWidgetRect'](widgetRef)
            : { x: 0, y: 0, width: 0, height: 0 };
        const data = this._ensureNodeData(node);
        data.rect = rect;
        data.position = { x: Number(rect?.x) || 0, y: Number(rect?.y) || 0 };
        data.size = { x: Number(rect?.width) || 0, y: Number(rect?.height) || 0 };
        data.x = Number(rect?.x) || 0;
        data.y = Number(rect?.y) || 0;
        data.width = Number(rect?.width) || 0;
        data.height = Number(rect?.height) || 0;
        return { handled: true, stop: false };
    }

    _handleScrollWidgetToChild(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const childRef = this._resolveExplicitWidgetRef(node, runtime, 'child', 'childId');
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.scrollWidgetToChild === 'function'
            ? !!edge.scrollWidgetToChild(widgetRef, childRef, { align: runtime.resolveData(node, 'align') || 'nearest' })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleScrollWidgetBy(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.scrollWidgetBy === 'function'
            ? !!edge.scrollWidgetBy(widgetRef, runtime.resolveData(node, 'x'), runtime.resolveData(node, 'y'), {
                mode: runtime.resolveData(node, 'mode') || 'pixels'
            })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetScroll(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const scroll = edge && typeof edge.getWidgetScroll === 'function'
            ? edge.getWidgetScroll(widgetRef)
            : { x: 0, y: 0, maxX: 0, maxY: 0, percentX: 0, percentY: 0 };
        const data = this._ensureNodeData(node);
        data.scroll = scroll;
        data.position = { x: Number(scroll?.x) || 0, y: Number(scroll?.y) || 0 };
        data.max = { x: Number(scroll?.maxX) || 0, y: Number(scroll?.maxY) || 0 };
        data.percent = { x: Number(scroll?.percentX) || 0, y: Number(scroll?.percentY) || 0 };
        return { handled: true, stop: false };
    }

    _handleSetWidgetScroll(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetScroll === 'function'
            ? !!edge.setWidgetScroll(widgetRef, {
                x: runtime.resolveData(node, 'x'),
                y: runtime.resolveData(node, 'y'),
                mode: runtime.resolveData(node, 'mode') || 'pixels'
            })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetVisibleChildRange(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const range = edge && typeof edge.getVisibleChildRange === 'function'
            ? edge.getVisibleChildRange(widgetRef)
            : { start: -1, end: -1, count: 0, visible: [] };
        const data = this._ensureNodeData(node);
        const start = Number(range?.start);
        const end = Number(range?.end);
        data.start = Number.isFinite(start) ? start : -1;
        data.end = Number.isFinite(end) ? end : -1;
        data.count = Number(range?.count) || 0;
        data.visible = Array.isArray(range?.visible) ? range.visible : [];
        return { handled: true, stop: false };
    }

    _handleBindWidgetField(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.bindWidgetField === 'function'
            ? !!edge.bindWidgetField(widgetRef, runtime.resolveData(node, 'sourceKey'), runtime.resolveData(node, 'targetField'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleApplyDataToWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.applyDataToWidget === 'function'
            ? !!edge.applyDataToWidget(widgetRef, runtime.resolveData(node, 'data') || {})
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetStyleState(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetStyleState === 'function'
            ? !!edge.setWidgetStyleState(widgetRef, runtime.resolveData(node, 'state'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetColor(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetColor === 'function'
            ? !!edge.setWidgetColor(widgetRef, runtime.resolveData(node, 'field'), runtime.resolveData(node, 'color'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetOpacity(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetOpacity === 'function'
            ? !!edge.setWidgetOpacity(widgetRef, runtime.resolveData(node, 'opacity'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetSpriteWidgetTint(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setSpriteWidgetTint === 'function'
            ? !!edge.setSpriteWidgetTint(widgetRef, runtime.resolveData(node, 'color'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetClass(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetClass === 'function'
            ? !!edge.setWidgetClass(widgetRef, runtime.resolveData(node, 'className'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleAnimateWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.animateWidget === 'function'
            ? !!edge.animateWidget(widgetRef, {
                x: runtime.resolveData(node, 'x'),
                y: runtime.resolveData(node, 'y'),
                opacity: runtime.resolveData(node, 'opacity'),
                scaleX: runtime.resolveData(node, 'scaleX'),
                scaleY: runtime.resolveData(node, 'scaleY'),
                duration: runtime.resolveData(node, 'duration'),
                easing: runtime.resolveData(node, 'easing')
            })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _resolveScopeRef(node, runtime) {
        return this._resolveExplicitWidgetRef(node, runtime, 'scope', 'scopeId');
    }

    _handleSetFocusedWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setFocusedWidget === 'function'
            ? !!edge.setFocusedWidget(widgetRef)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetFocusedWidget(node) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.widget = edge && typeof edge.getFocusedWidget === 'function'
            ? edge.getFocusedWidget()
            : null;
        return { handled: true, stop: false };
    }

    _handleMoveGuiFocus(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.widget = edge && typeof edge.moveGuiFocus === 'function'
            ? edge.moveGuiFocus(runtime.resolveData(node, 'direction'), {
                wrap: runtime.resolveData(node, 'wrap') !== false,
                scopeRef: this._resolveScopeRef(node, runtime)
            })
            : null;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetDefaultFocus(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setDefaultFocus === 'function'
            ? !!edge.setDefaultFocus(widgetRef)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetFocusNavigation(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setFocusNavigation === 'function'
            ? !!edge.setFocusNavigation(widgetRef, {
                leftRef: this._resolveExplicitWidgetRef(node, runtime, 'left', 'leftId'),
                rightRef: this._resolveExplicitWidgetRef(node, runtime, 'right', 'rightId'),
                upRef: this._resolveExplicitWidgetRef(node, runtime, 'up', 'upId'),
                downRef: this._resolveExplicitWidgetRef(node, runtime, 'down', 'downId')
            })
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetFocusScope(node, runtime) {
        const edge = this._getEdgeApi();
        const scopeRef = this._resolveScopeRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setFocusScope === 'function'
            ? !!edge.setFocusScope(scopeRef || null)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetFocusScope(node) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.scope = edge && typeof edge.getFocusScope === 'function' ? edge.getFocusScope() : null;
        return { handled: true, stop: false };
    }

    _handleClearGuiFocus(node, runtime) {
        const edge = this._getEdgeApi();
        if (edge && typeof edge.clearGuiFocus === 'function') edge.clearGuiFocus();
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleIsWidgetFocused(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.focused = edge && typeof edge.isWidgetFocused === 'function'
            ? !!edge.isWidgetFocused(widgetRef)
            : false;
        return { handled: true, stop: false };
    }

    _handleGetFocusNeighbor(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.widget = edge && typeof edge.getFocusNeighbor === 'function'
            ? edge.getFocusNeighbor(runtime.resolveData(node, 'direction'), {
                wrap: runtime.resolveData(node, 'wrap') !== false,
                scopeRef: this._resolveScopeRef(node, runtime)
            })
            : null;
        return { handled: true, stop: false };
    }

    _handleActivateFocusedWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.activateFocusedWidget === 'function'
            ? !!edge.activateFocusedWidget(runtime.resolveData(node, 'state') || 'submit')
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _getInputActionState(actionName = '', state = 'down') {
        const input = this.engine?.input;
        const action = String(actionName || '').trim();
        const mode = String(state || 'down').trim().toLowerCase();
        if (!input || !action) return false;
        if (action.toLowerCase() === 'any') {
            if (mode === 'pressed') return !!input.anyPressed?.();
            if (mode === 'released') return !!input.anyReleased?.();
            return !!input.anyDown?.();
        }
        const configured = Array.isArray(input.config?.actions)
            && input.config.actions.some((entry) => String(entry?.name || '').trim() === action);
        if (configured) {
            if (mode === 'pressed') return !!input.pressed(action);
            if (mode === 'released') return !!input.released(action);
            return !!input.down(action);
        }
        const aliases = {
            submit: ['enter', ' ', 'space'],
            confirm: ['enter', ' ', 'space'],
            cancel: ['escape', 'backspace'],
            left: ['arrowleft', 'a'],
            right: ['arrowright', 'd'],
            up: ['arrowup', 'w'],
            down: ['arrowdown', 's'],
            menu: ['tab', 'escape']
        };
        const keys = aliases[action.toLowerCase()] || [action.toLowerCase()];
        if (mode === 'pressed') return keys.some((key) => input.keysPressed?.has(key));
        if (mode === 'released') return keys.some((key) => input.keysReleased?.has(key));
        return keys.some((key) => input.keys?.get(key) === true);
    }

    _handleInputAxis2D(node, runtime) {
        const input = this.engine?.input;
        const axisName = String(runtime.resolveData(node, 'axis') || '').trim();
        let value = { x: 0, y: 0 };
        if (input && axisName && Array.isArray(input.config?.axis2) && input.config.axis2.some((entry) => entry?.name === axisName)) {
            value = input.axis2(axisName);
        } else {
            value = {
                x: (this._getInputActionState(runtime.resolveData(node, 'right') || 'right', 'down') ? 1 : 0)
                    - (this._getInputActionState(runtime.resolveData(node, 'left') || 'left', 'down') ? 1 : 0),
                y: (this._getInputActionState(runtime.resolveData(node, 'down') || 'down', 'down') ? 1 : 0)
                    - (this._getInputActionState(runtime.resolveData(node, 'up') || 'up', 'down') ? 1 : 0)
            };
        }
        const data = this._ensureNodeData(node);
        data.axisValue = {
            x: Math.max(-1, Math.min(1, Number(value?.x) || 0)),
            y: Math.max(-1, Math.min(1, Number(value?.y) || 0))
        };
        data.x = data.axisValue.x;
        data.y = data.axisValue.y;
        return { handled: true, stop: false };
    }

    _handleRepeatInput(node, runtime) {
        const data = this._ensureNodeData(node);
        const action = runtime.resolveData(node, 'action');
        const active = this._getInputActionState(action, 'down');
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        const delayMs = Math.max(0, Number(runtime.resolveData(node, 'initialDelay')) || 350);
        const intervalMs = Math.max(1, Number(runtime.resolveData(node, 'interval')) || 80);
        let pulse = false;
        if (!active) {
            data._repeatStartedAt = 0;
            data._repeatNextAt = 0;
        } else if (!data._repeatStartedAt) {
            data._repeatStartedAt = now;
            data._repeatNextAt = now + delayMs;
            pulse = true;
        } else if (now >= (Number(data._repeatNextAt) || 0)) {
            data._repeatNextAt = now + intervalMs;
            pulse = true;
        }
        data.active = active;
        data.pulse = pulse;
        if (pulse) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetInputContext(node, runtime) {
        const edge = this._getEdgeApi();
        if (edge && typeof edge.setInputContext === 'function') edge.setInputContext(runtime.resolveData(node, 'context') || 'default');
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetInputContext(node) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.context = edge && typeof edge.getInputContext === 'function' ? edge.getInputContext() : 'default';
        return { handled: true, stop: false };
    }

    _handlePushUiContext(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.pushUiContext === 'function'
            ? !!edge.pushUiContext(runtime.resolveData(node, 'context'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handlePopUiContext(node, runtime) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.poppedContext = edge && typeof edge.popUiContext === 'function'
            ? edge.popUiContext(runtime.resolveData(node, 'context') || '')
            : '';
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetActiveUiContext(node) {
        const edge = this._getEdgeApi();
        const data = this._ensureNodeData(node);
        data.context = edge && typeof edge.getActiveUiContext === 'function' ? edge.getActiveUiContext() : '';
        return { handled: true, stop: false };
    }

    _handleLockWidgetGroup(node, runtime) {
        const edge = this._getEdgeApi();
        const scopeRef = this._resolveScopeRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.lockWidgetGroup === 'function'
            ? !!edge.lockWidgetGroup(scopeRef || null)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetValue(node, runtime) {
        const gui = this._getGuiApi('getWidgetValue');
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const valueType = runtime.resolveData(node, 'valueType');
        const data = this._ensureNodeData(node);
        data.value = gui && typeof gui.getWidgetValue === 'function'
            ? gui.getWidgetValue(widgetRef, valueType)
            : 0;
        return { handled: true, stop: false };
    }

    _handleGetWidgetText(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.text = edge ? edge.getWidgetText(widgetRef) : '';
        return { handled: true, stop: false };
    }

    _resolveWidgetWorldConversionInput(node, runtime) {
        return runtime.resolveWidgetRef(
            runtime.resolveData(node, 'widget'),
            runtime.resolveData(node, 'widgetId'),
            node
        );
    }

    _getWidgetViewportPoint(widgetRef) {
        const manager = this.engine?.guiManager;
        if (!manager) return null;

        const record = typeof manager.resolveWidgetRecord === 'function'
            ? manager.resolveWidgetRecord(widgetRef)
            : null;

        if (record?.element && typeof record.element.getBoundingClientRect === 'function') {
            const rect = record.element.getBoundingClientRect();
            const containerRect = typeof manager.getRuntimeContainerRect === 'function'
                ? manager.getRuntimeContainerRect()
                : null;
            const left = Number(containerRect?.left) || 0;
            const top = Number(containerRect?.top) || 0;
            return {
                x: (Number(rect.left) || 0) - left + (Number(rect.width) || 0) * 0.5,
                y: (Number(rect.top) || 0) - top + (Number(rect.height) || 0) * 0.5
            };
        }

        if (typeof manager.getWidgetValue === 'function') {
            const x = Number(manager.getWidgetValue(widgetRef, 'Position X')) || 0;
            const y = Number(manager.getWidgetValue(widgetRef, 'Position Y')) || 0;
            const width = Number(manager.getWidgetValue(widgetRef, 'Width')) || 0;
            const height = Number(manager.getWidgetValue(widgetRef, 'Height')) || 0;
            return {
                x: x + width * 0.5,
                y: y + height * 0.5
            };
        }

        return null;
    }

    _getGuiContainerSize() {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.getRuntimeContainerRect === 'function') {
            const rect = manager.getRuntimeContainerRect();
            return {
                width: Math.max(1, Number(rect?.width) || 1),
                height: Math.max(1, Number(rect?.height) || 1)
            };
        }

        const canvas = this.engine?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas && typeof canvas.getBoundingClientRect === 'function') {
            const rect = canvas.getBoundingClientRect();
            return {
                width: Math.max(1, Number(rect.width) || Number(canvas.clientWidth) || 1),
                height: Math.max(1, Number(rect.height) || Number(canvas.clientHeight) || 1)
            };
        }

        return {
            width: Math.max(1, Number(globalThis.innerWidth) || 1),
            height: Math.max(1, Number(globalThis.innerHeight) || 1)
        };
    }

    _getGuiPointNdc(guiPoint) {
        const { width, height } = this._getGuiContainerSize();
        return {
            ndcX: ((Number(guiPoint?.x) || 0) / width) * 2 - 1,
            ndcY: -(((Number(guiPoint?.y) || 0) / height) * 2 - 1)
        };
    }

    _projectGuiPointToWorld(guiPoint, options = {}) {
        const camera = this.engine?.camera;
        if (!camera || !guiPoint || typeof camera.updateMatrixWorld !== 'function') {
            return { x: 0, y: 0, z: 0 };
        }

        camera.updateMatrixWorld(true);

        const { ndcX, ndcY } = this._getGuiPointNdc(guiPoint);
        const depthRaw = Number(options.perspectiveDistance);
        const usePerspective = !!options.usePerspective && camera.isPerspectiveCamera === true;
        const defaultDepth = usePerspective ? 10 : 1;
        const depth = Number.isFinite(depthRaw) && depthRaw > 0 ? depthRaw : defaultDepth;

        const raycaster = this._guiWorldPlaneRaycaster || (this._guiWorldPlaneRaycaster = new THREE.Raycaster());
        raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
        const ray = raycaster.ray;

        let world;
        if (usePerspective) {
            // In perspective mode, depth is an explicit distance from camera along the view ray.
            world = ray.origin.clone().add(ray.direction.clone().multiplyScalar(depth));
        } else {
            // In non-perspective mode, keep camera-aligned plane projection behavior.
            const cameraOrigin = new THREE.Vector3();
            camera.getWorldPosition(cameraOrigin);
            const forward = new THREE.Vector3();
            camera.getWorldDirection(forward);
            if (forward.lengthSq() <= 1e-8) forward.set(0, 0, -1);
            forward.normalize();

            const planePoint = cameraOrigin.clone().add(forward.clone().multiplyScalar(depth));
            const denominator = ray.direction.dot(forward);
            const epsilon = 1e-6;
            let t = depth;
            if (Math.abs(denominator) > epsilon) {
                t = planePoint.clone().sub(ray.origin).dot(forward) / denominator;
                if (!Number.isFinite(t) || t <= epsilon) t = depth;
            }
            world = ray.origin.clone().add(ray.direction.clone().multiplyScalar(t));
        }

        return {
            x: Number(world.x) || 0,
            y: Number(world.y) || 0,
            z: Number(world.z) || 0
        };
    }

    _getMouseViewportPoint() {
        const mouse = this.engine?.input?.mouse;
        if (!mouse) return null;
        return {
            x: Number(mouse.x) || 0,
            y: Number(mouse.y) || 0
        };
    }

    _handleGuiWorldPosition(node, runtime) {
        const widgetRef = this._resolveWidgetWorldConversionInput(node, runtime);
        const widgetPoint = this._getWidgetViewportPoint(widgetRef);
        const mousePoint = this._getMouseViewportPoint();
        const usePerspective = !!runtime.resolveData(node, 'usePerspective');
        const perspectiveDistance = Number(runtime.resolveData(node, 'perspectiveDistance'));
        const conversionOptions = {
            usePerspective,
            perspectiveDistance
        };
        const widgetWorld = this._projectGuiPointToWorld(widgetPoint, conversionOptions);
        const mouseWorld = this._projectGuiPointToWorld(mousePoint, conversionOptions);
        const data = this._ensureNodeData(node);
        data.position = {
            x: Number(widgetWorld.x) || 0,
            y: Number(widgetWorld.y) || 0
        };
        data.mouse = {
            x: Number(mouseWorld.x) || 0,
            y: Number(mouseWorld.y) || 0
        };
        return { handled: true, stop: false };
    }

    _handleOnGuiClick(node, runtime, forcedState = null) {
        const filterNameRaw = runtime.resolveData(node, 'logicName');
        const stateFilterRaw = runtime.resolveData(node, 'state');
        const stateFilter = forcedState
            ? String(forcedState).trim().toLowerCase()
            : ((typeof stateFilterRaw === 'string' && stateFilterRaw.trim())
                ? stateFilterRaw.trim().toLowerCase()
                : 'click');
        const filterName = filterNameRaw == null ? '' : String(filterNameRaw).trim();

        const guiEvent = runtime.context && runtime.context.guiEvent ? runtime.context.guiEvent : null;
        if (!guiEvent) return { handled: true, stop: true };

        const guiStateRaw = (typeof guiEvent.state === 'string' && guiEvent.state.trim())
            ? guiEvent.state
            : (typeof guiEvent.type === 'string' ? guiEvent.type : 'click');
        const guiState = String(guiStateRaw).trim().toLowerCase();

        if (stateFilter && guiState !== stateFilter) return { handled: true, stop: true };
        if (filterName) {
            const eventLogicName = guiEvent.logicName == null ? '' : String(guiEvent.logicName).trim();
            if (eventLogicName.toLowerCase() !== filterName.toLowerCase()) return { handled: true, stop: true };
        }

        const data = this._ensureNodeData(node);
        data.widget = guiEvent.widget || null;
        data.previousWidget = guiEvent.previousWidget || null;
        data.action = guiEvent.action || '';
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetText(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
        const textValue = runtime.resolveData(node, 'text');
        if (edge) edge.setWidgetText(widgetRef, textValue);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetValue(node, runtime) {
        const gui = this._getGuiApi('setWidgetValue');
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const valueType = runtime.resolveData(node, 'valueType');
        const value = runtime.resolveData(node, 'value');
        if (gui && typeof gui.setWidgetValue === 'function') {
            gui.setWidgetValue(widgetRef, valueType, value);
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetVisible(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
        const visible = runtime.resolveData(node, 'visible');
        if (edge) edge.setWidgetVisible(widgetRef, !!visible);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetEnabled(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
        const enabled = runtime.resolveData(node, 'enabled');
        if (edge) edge.setWidgetEnabled(widgetRef, !!enabled);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGuiSprite(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'SET ANIMATION').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET CURRENT FRAME') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const animationName = String(runtime.resolveData(node, 'animationName') || '').trim();
        const data = this._ensureNodeData(node);

        if (action === 'GET CURRENT FRAME') {
            data.resultFrame = edge ? edge.getSpriteWidgetCurrentFrame(widgetRef, animationName) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'SET SPRITE') {
            const spritePath = String(runtime.resolveData(node, 'spritePath') || '').trim();
            if (edge) edge.setSpriteWidgetTexture(widgetRef, spritePath);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET ANIMATION') {
            if (edge) edge.setSpriteWidgetAnimation(widgetRef, animationName);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'FRAME RANGE') {
            const startFrame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'startFrame')) || 1));
            const endFrame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'endFrame')) || 1));
            if (edge) edge.setSpriteWidgetFrameRange(widgetRef, animationName, startFrame, endFrame);
            data.resultStartFrame = startFrame;
            data.resultEndFrame = Math.max(startFrame, endFrame);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'ANIMATION FPS') {
            const fps = Math.max(0.1, Number(runtime.resolveData(node, 'fps')) || 0.1);
            if (edge) edge.setSpriteWidgetAnimationFps(widgetRef, animationName, fps);
            data.resultFps = fps;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET LOOP') {
            const loop = !!runtime.resolveData(node, 'loop');
            if (edge) edge.setSpriteWidgetLoop(widgetRef, animationName, loop);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SPRITE FLIP') {
            const flipX = !!runtime.resolveData(node, 'flipX');
            const flipY = !!runtime.resolveData(node, 'flipY');
            if (edge) edge.setSpriteWidgetFlip(widgetRef, flipX, flipY);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET FRAME') {
            const frame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'frame')) || 1));
            if (edge) {
                edge.setSpriteWidgetFrame(widgetRef, frame, {
                    animationRef: animationName,
                    pause: true,
                    resetElapsed: true
                });
            }
            data.resultFrame = edge ? edge.getSpriteWidgetCurrentFrame(widgetRef, animationName) : frame;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'STOP ANIMATION') {
            if (edge) edge.stopSpriteWidgetAnimation(widgetRef, animationName);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'PAUSE / RESUME') {
            const mode = String(runtime.resolveData(node, 'mode') || 'Pause').trim().toLowerCase();
            if (edge) {
                edge.setSpriteWidgetPlayback(widgetRef, mode === 'resume', {
                    animationRef: animationName,
                    resetToStart: false,
                    restart: false
                });
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiProgressBar(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET PERCENT').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET PERCENT' && action !== 'GET FILL END') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET PERCENT') {
            data.resultPercent = edge ? edge.getProgressBarWidgetPercent(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'GET FILL END') {
            const fillEnd = edge ? edge.getProgressBarWidgetFillEnd(widgetRef) : { x: 0, y: 0 };
            data.fillEnd = {
                x: Number(fillEnd && fillEnd.x) || 0,
                y: Number(fillEnd && fillEnd.y) || 0
            };
            return { handled: true, stop: true };
        }

        if (action === 'SET PERCENT') {
            const percent = Number(runtime.resolveData(node, 'percent')) || 0;
            if (edge) edge.setProgressBarWidgetPercent(widgetRef, percent);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET MIN') {
            const minValue = Number(runtime.resolveData(node, 'minValue')) || 0;
            if (edge) edge.setProgressBarWidgetMin(widgetRef, minValue);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET MAX') {
            const maxValue = Number(runtime.resolveData(node, 'maxValue')) || 0;
            if (edge) edge.setProgressBarWidgetMax(widgetRef, maxValue);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiSwitch(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET VALUE').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET VALUE') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET VALUE') {
            data.resultValue = edge ? !!edge.getSwitchWidgetValue(widgetRef) : false;
            return { handled: true, stop: true };
        }

        if (action === 'SET VALUE') {
            const rawValue = runtime.resolveData(node, 'value');
            const checked = typeof rawValue === 'string'
                ? ['true', '1', 'yes', 'on'].includes(rawValue.trim().toLowerCase())
                : !!rawValue;
            if (edge) edge.setSwitchWidgetValue(widgetRef, checked);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiSlider(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET PERCENT').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET PERCENT') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET PERCENT') {
            data.resultPercent = edge ? edge.getSliderWidgetPercent(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'SET PERCENT') {
            const percent = Number(runtime.resolveData(node, 'percent')) || 0;
            if (edge) edge.setSliderWidgetPercent(widgetRef, percent);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiGridLayout(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET CHILD COUNT').trim().toUpperCase();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET CHILD COUNT') {
            data.count = edge ? edge.getGridLayoutWidgetChildCount(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'GET CHILD BY INDEX') {
            const childIndex = runtime.resolveData(node, 'index');
            data.child = edge ? edge.getGridLayoutWidgetChildByIndex(widgetRef, childIndex) : null;
            return { handled: true, stop: true };
        }

        if (action === 'GET CHILD BY NAME') {
            const childName = runtime.resolveData(node, 'name');
            data.child = edge ? edge.getGridLayoutWidgetChildByName(widgetRef, childName) : null;
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleManageInterface(node, runtime) {
        const edge = this._getEdgeApi();
        const actionRaw = runtime.resolveData(node, 'action');
        const interfaceNameRaw = runtime.resolveData(node, 'interfaceName');
        const action = typeof actionRaw === 'string' ? actionRaw.trim().toLowerCase() : 'set';
        const interfaceName = interfaceNameRaw == null ? '' : String(interfaceNameRaw).trim();

        if (edge && interfaceName) {
            if (action === 'add') edge.addInterface(interfaceName);
            else if (action === 'remove') edge.removeInterface(interfaceName);
            else edge.setInterface(interfaceName);
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-get-gui-widget') return this._handleGetGuiWidget(node, runtime);
        if (node.type === 'EDGE-get-current-widget') return this._handleGetCurrentWidget(node, runtime);
        if (node.type === 'EDGE-get-widget-var') return this._handleGetWidgetVar(node, runtime);
        if (node.type === 'EDGE-set-widget-var') return this._handleSetWidgetVar(node, runtime);
        if (node.type === 'EDGE-get-widget-parent') return this._handleGetWidgetParent(node, runtime);
        if (node.type === 'EDGE-get-widget-children') return this._handleGetWidgetChildren(node, runtime);
        if (node.type === 'EDGE-get-widget-child-list') return this._handleGetWidgetChildList(node, runtime);
        if (node.type === 'EDGE-create-widget') return this._handleCreateWidget(node, runtime);
        if (node.type === 'EDGE-create-widget-from-prefab') return this._handleCreateWidgetFromPrefab(node, runtime);
        if (node.type === 'EDGE-clone-widget') return this._handleCloneWidget(node, runtime);
        if (node.type === 'EDGE-destroy-widget') return this._handleDestroyWidget(node, runtime);
        if (node.type === 'EDGE-clear-widget-children') return this._handleClearWidgetChildren(node, runtime);
        if (node.type === 'EDGE-set-widget-parent') return this._handleSetWidgetParent(node, runtime);
        if (node.type === 'EDGE-get-widget-sibling-index') return this._handleGetWidgetSiblingIndex(node, runtime);
        if (node.type === 'EDGE-set-widget-sibling-index') return this._handleSetWidgetSiblingIndex(node, runtime);
        if (node.type === 'EDGE-set-grid-layout-settings') return this._handleSetGridLayoutSettings(node, runtime);
        if (node.type === 'EDGE-refresh-widget-layout') return this._handleRefreshWidgetLayout(node, runtime);
        if (node.type === 'EDGE-set-widget-data') return this._handleSetWidgetData(node, runtime);
        if (node.type === 'EDGE-get-widget-data') return this._handleGetWidgetData(node, runtime);
        if (node.type === 'EDGE-clear-widget-data') return this._handleClearWidgetData(node, runtime);
        if (node.type === 'EDGE-get-widget-rect') return this._handleGetWidgetRect(node, runtime, false);
        if (node.type === 'EDGE-get-widget-screen-rect') return this._handleGetWidgetRect(node, runtime, true);
        if (node.type === 'EDGE-scroll-widget-to-child') return this._handleScrollWidgetToChild(node, runtime);
        if (node.type === 'EDGE-scroll-widget-by') return this._handleScrollWidgetBy(node, runtime);
        if (node.type === 'EDGE-get-widget-scroll') return this._handleGetWidgetScroll(node, runtime);
        if (node.type === 'EDGE-set-widget-scroll') return this._handleSetWidgetScroll(node, runtime);
        if (node.type === 'EDGE-get-visible-child-range') return this._handleGetVisibleChildRange(node, runtime);
        if (node.type === 'EDGE-bind-widget-field') return this._handleBindWidgetField(node, runtime);
        if (node.type === 'EDGE-apply-data-to-widget') return this._handleApplyDataToWidget(node, runtime);
        if (node.type === 'EDGE-set-widget-style-state') return this._handleSetWidgetStyleState(node, runtime);
        if (node.type === 'EDGE-set-widget-color') return this._handleSetWidgetColor(node, runtime);
        if (node.type === 'EDGE-set-widget-opacity') return this._handleSetWidgetOpacity(node, runtime);
        if (node.type === 'EDGE-set-widget-sprite-tint') return this._handleSetSpriteWidgetTint(node, runtime);
        if (node.type === 'EDGE-set-widget-class') return this._handleSetWidgetClass(node, runtime);
        if (node.type === 'EDGE-animate-widget') return this._handleAnimateWidget(node, runtime);
        if (node.type === 'EDGE-set-focused-widget') return this._handleSetFocusedWidget(node, runtime);
        if (node.type === 'EDGE-get-focused-widget') return this._handleGetFocusedWidget(node, runtime);
        if (node.type === 'EDGE-move-gui-focus') return this._handleMoveGuiFocus(node, runtime);
        if (node.type === 'EDGE-set-default-focus') return this._handleSetDefaultFocus(node, runtime);
        if (node.type === 'EDGE-set-focus-navigation') return this._handleSetFocusNavigation(node, runtime);
        if (node.type === 'EDGE-set-focus-scope') return this._handleSetFocusScope(node, runtime);
        if (node.type === 'EDGE-get-focus-scope') return this._handleGetFocusScope(node, runtime);
        if (node.type === 'EDGE-clear-gui-focus') return this._handleClearGuiFocus(node, runtime);
        if (node.type === 'EDGE-is-widget-focused') return this._handleIsWidgetFocused(node, runtime);
        if (node.type === 'EDGE-get-focus-neighbor') return this._handleGetFocusNeighbor(node, runtime);
        if (node.type === 'EDGE-activate-focused-widget') return this._handleActivateFocusedWidget(node, runtime);
        if (node.type === 'EDGE-input-axis-2d') return this._handleInputAxis2D(node, runtime);
        if (node.type === 'EDGE-repeat-input') return this._handleRepeatInput(node, runtime);
        if (node.type === 'EDGE-set-input-context') return this._handleSetInputContext(node, runtime);
        if (node.type === 'EDGE-get-input-context') return this._handleGetInputContext(node, runtime);
        if (node.type === 'EDGE-push-ui-context') return this._handlePushUiContext(node, runtime);
        if (node.type === 'EDGE-pop-ui-context') return this._handlePopUiContext(node, runtime);
        if (node.type === 'EDGE-get-active-ui-context') return this._handleGetActiveUiContext(node, runtime);
        if (node.type === 'EDGE-lock-widget-group') return this._handleLockWidgetGroup(node, runtime);
        if (node.type === 'EDGE-get-widget-value') return this._handleGetWidgetValue(node, runtime);
        if (node.type === 'EDGE-get-widget-text') return this._handleGetWidgetText(node, runtime);
        if (node.type === 'EDGE-on-gui-click') return this._handleOnGuiClick(node, runtime);
        if (node.type === 'EDGE-on-gui-submit') return this._handleOnGuiClick(node, runtime, 'submit');
        if (node.type === 'EDGE-on-gui-cancel') return this._handleOnGuiClick(node, runtime, 'cancel');
        if (node.type === 'EDGE-on-gui-focus-changed') return this._handleOnGuiClick(node, runtime, 'focus-changed');
        if (node.type === 'EDGE-on-gui-navigate') return this._handleOnGuiClick(node, runtime, 'navigate');
        if (node.type === 'EDGE-on-widget-created') return this._handleOnGuiClick(node, runtime, 'widget-created');
        if (node.type === 'EDGE-on-widget-destroyed') return this._handleOnGuiClick(node, runtime, 'widget-destroyed');
        if (node.type === 'EDGE-set-widget-text') return this._handleSetWidgetText(node, runtime);
        if (node.type === 'EDGE-set-widget-value') return this._handleSetWidgetValue(node, runtime);
        if (node.type === 'EDGE-set-widget-visible') return this._handleSetWidgetVisible(node, runtime);
        if (node.type === 'EDGE-set-widget-enabled') return this._handleSetWidgetEnabled(node, runtime);
        if (node.type === 'EDGE-gui-sprite') return this._handleGuiSprite(node, runtime);
        if (node.type === 'EDGE-gui-progress-bar') return this._handleGuiProgressBar(node, runtime);
        if (node.type === 'EDGE-gui-switch') return this._handleGuiSwitch(node, runtime);
        if (node.type === 'EDGE-gui-slider') return this._handleGuiSlider(node, runtime);
        if (node.type === 'EDGE-gui-grid-layout') return this._handleGuiGridLayout(node, runtime);
        if (node.type === 'EDGE-gui-world-position') return this._handleGuiWorldPosition(node, runtime);
        if (node.type === 'EDGE-manage-interface') return this._handleManageInterface(node, runtime);

        return { handled: false, stop: false };
    }
}
