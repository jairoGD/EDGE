export class DataNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _readVec3(runtime, fieldId) {
        return {
            x: Number(runtime.resolveData(runtime.node, fieldId, 'x')) || 0,
            y: Number(runtime.resolveData(runtime.node, fieldId, 'y')) || 0,
            z: Number(runtime.resolveData(runtime.node, fieldId, 'z')) || 0
        };
    }

    _vectorLength(v) {
        const x = Number(v && v.x) || 0;
        const y = Number(v && v.y) || 0;
        const z = Number(v && v.z) || 0;
        return Math.sqrt((x * x) + (y * y) + (z * z));
    }

    _normalizeVector(v) {
        const len = this._vectorLength(v);
        if (len <= 1e-12) return { x: Number(v && v.x) || 0, y: Number(v && v.y) || 0, z: Number(v && v.z) || 0 };
        return {
            x: (Number(v && v.x) || 0) / len,
            y: (Number(v && v.y) || 0) / len,
            z: (Number(v && v.z) || 0) / len
        };
    }

    _dot(a, b) {
        return ((Number(a && a.x) || 0) * (Number(b && b.x) || 0))
            + ((Number(a && a.y) || 0) * (Number(b && b.y) || 0))
            + ((Number(a && a.z) || 0) * (Number(b && b.z) || 0));
    }

    _lerp(a, b, t) {
        return a + ((b - a) * t);
    }

    _randInt(min, max) {
        const lower = Math.ceil(min);
        const upper = Math.floor(max);
        return Math.floor(Math.random() * (upper - lower + 1)) + lower;
    }

    _randFloat(min, max) {
        return min + (Math.random() * (max - min));
    }

    _handleCompare(node, runtime) {
        const a = runtime.resolveData(node, 'a');
        const op = runtime.resolveData(node, 'op');
        const b = runtime.resolveData(node, 'b');
        const minValue = runtime.resolveData(node, 'minValue');
        const maxValue = runtime.resolveData(node, 'maxValue');

        let res = false;
        const aNum = runtime.toComparableNumber(a);
        const bNum = runtime.toComparableNumber(b);
        const aStr = runtime.toComparableString(a);
        const bStr = runtime.toComparableString(b);
        switch (op) {
            case '==':
                res = (aNum !== null && bNum !== null)
                    ? (aNum === bNum)
                    : (aStr === bStr);
                break;
            case '!=':
                res = (aNum !== null && bNum !== null)
                    ? (aNum !== bNum)
                    : (aStr !== bStr);
                break;
            case '>':
                res = (aNum !== null && bNum !== null)
                    ? (aNum > bNum)
                    : (aStr > bStr);
                break;
            case '<':
                res = (aNum !== null && bNum !== null)
                    ? (aNum < bNum)
                    : (aStr < bStr);
                break;
            case '>=':
                res = (aNum !== null && bNum !== null)
                    ? (aNum >= bNum)
                    : (aStr >= bStr);
                break;
            case '<=':
                res = (aNum !== null && bNum !== null)
                    ? (aNum <= bNum)
                    : (aStr <= bStr);
                break;
            case 'interval': {
                const minNum = runtime.toComparableNumber(minValue);
                const maxNum = runtime.toComparableNumber(maxValue);
                if (aNum !== null && minNum !== null && maxNum !== null) {
                    const lower = Math.min(minNum, maxNum);
                    const upper = Math.max(minNum, maxNum);
                    res = (aNum >= lower && aNum <= upper);
                } else {
                    res = false;
                }
                break;
            }
        }

        const data = this._ensureNodeData(node);
        data.output = res;
        return { handled: true, stop: false };
    }

    _handleType(node, runtime) {
        const data = this._ensureNodeData(node);
        data.output = runtime.getLogicValueType(runtime.resolveData(node, 'value'));
        return { handled: true, stop: false };
    }

    _handleToFloat(node, runtime) {
        const value = Number(runtime.resolveData(node, 'value'));
        const data = this._ensureNodeData(node);
        data.output = Number.isFinite(value) ? value : 0;
        return { handled: true, stop: false };
    }

    _handleToInt(node, runtime) {
        const value = Number(runtime.resolveData(node, 'value'));
        const data = this._ensureNodeData(node);
        data.output = Number.isFinite(value) ? Math.trunc(value) : 0;
        return { handled: true, stop: false };
    }

    _handleToString(node, runtime) {
        const value = runtime.resolveData(node, 'value');
        const data = this._ensureNodeData(node);
        data.output = value == null ? '' : String(value);
        return { handled: true, stop: false };
    }

    _handleConstFloat(node, runtime) {
        return this._handleToFloat(node, runtime);
    }

    _handleConstInt(node, runtime) {
        return this._handleToInt(node, runtime);
    }

    _handleConstString(node, runtime) {
        return this._handleToString(node, runtime);
    }

    _handleConstBoolean(node, runtime) {
        const raw = runtime.resolveData(node, 'value');
        const data = this._ensureNodeData(node);
        if (typeof runtime.coerceLogicVariableValue === 'function') {
            data.output = runtime.coerceLogicVariableValue('Boolean', raw);
        } else {
            data.output = !!raw;
        }
        return { handled: true, stop: false };
    }

    _handleConstVector3(node, runtime) {
        const data = this._ensureNodeData(node);
        data.output = {
            x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'value', 'z')) || 0
        };
        return { handled: true, stop: false };
    }

    _handleConstVector2(node, runtime) {
        const data = this._ensureNodeData(node);
        data.output = {
            x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'value', 'y')) || 0
        };
        return { handled: true, stop: false };
    }

    _handleReroute(node, runtime) {
        const value = runtime.resolveData(node, 'in');
        const data = this._ensureNodeData(node);
        data.out = value;
        const rerouteMode = String(data._rerouteMode || '').trim().toLowerCase();
        const wasTriggeredByFlow = runtime.triggeredPort !== null && runtime.triggeredPort !== undefined;
        if (!runtime.skipFollow && (rerouteMode === 'exec' || wasTriggeredByFlow)) {
            runtime.followExec('out');
        }
        return { handled: true, stop: true };
    }

    _handleAnd(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        const targetMap = runtime.getTargetMap(node);
        let hasAnyInput = false;
        let result = true;
        for (let i = 0; i < n; i++) {
            const portId = `dyn_${i}`;
            const hasLink = !!(targetMap && targetMap.get(portId));
            const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
            if (!hasLink && !hasInlineValue) continue;
            hasAnyInput = true;
            const val = runtime.resolveData(node, portId);
            if (Number(val) === 0) {
                result = false;
                break;
            }
        }
        if (!hasAnyInput) result = false;
        const data = this._ensureNodeData(node);
        data.output = result;
        return { handled: true, stop: false };
    }

    _handleOr(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        const targetMap = runtime.getTargetMap(node);
        let hasAnyInput = false;
        let result = false;
        for (let i = 0; i < n; i++) {
            const portId = `dyn_${i}`;
            const hasLink = !!(targetMap && targetMap.get(portId));
            const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
            if (!hasLink && !hasInlineValue) continue;
            hasAnyInput = true;
            const val = runtime.resolveData(node, portId);
            if (Number(val) !== 0) {
                result = true;
                break;
            }
        }
        if (!hasAnyInput) result = false;
        const data = this._ensureNodeData(node);
        data.output = result;
        return { handled: true, stop: false };
    }

    _handleNot(node, runtime) {
        const val = runtime.resolveData(node, 'input');
        const data = this._ensureNodeData(node);
        data.output = !(Number(val) !== 0);
        return { handled: true, stop: false };
    }

    _handleCaseMatch(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 1) : 1;
        const sourceValue = runtime.resolveData(node, 'value');
        const targetMap = runtime.getTargetMap(node);
        const data = this._ensureNodeData(node);
        let matchedAny = false;

        for (let i = 0; i < n; i++) {
            const casePortId = `caseIn_${i}`;
            const hasLink = !!(targetMap && targetMap.get(casePortId));
            const hasInlineValue = !!(
                node
                && node.data
                && Object.prototype.hasOwnProperty.call(node.data, casePortId)
            );
            if (!hasLink && !hasInlineValue) {
                data[`dyn_${i}`] = false;
                continue;
            }

            const caseValue = runtime.resolveData(node, casePortId);
            const sourceNum = runtime.toComparableNumber(sourceValue);
            const caseNum = runtime.toComparableNumber(caseValue);
            const isMatch = (sourceNum !== null && caseNum !== null)
                ? (sourceNum === caseNum)
                : (runtime.toComparableString(sourceValue) === runtime.toComparableString(caseValue));
            data[`dyn_${i}`] = !!isMatch;
            if (isMatch) matchedAny = true;
        }

        data.default = !matchedAny;
        return { handled: true, stop: false };
    }

    _handleAdd(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        let sum = 0;
        for (let i = 0; i < n; i++) {
            sum += Number(runtime.resolveData(node, `dyn_${i}`));
        }
        const data = this._ensureNodeData(node);
        data.output = sum;
        return { handled: true, stop: false };
    }

    _handleSub(node, runtime) {
        const a = Number(runtime.resolveData(node, 'a'));
        const b = Number(runtime.resolveData(node, 'b'));
        const data = this._ensureNodeData(node);
        data.output = a - b;
        return { handled: true, stop: false };
    }

    _handleMul(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        let prod = 1;
        const targetMap = runtime.getTargetMap(node);
        for (let i = 0; i < n; i++) {
            const portId = `dyn_${i}`;
            const hasLink = !!(targetMap && targetMap.get(portId));
            const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
            if (!hasLink && !hasInlineValue) continue;
            prod *= Number(runtime.resolveData(node, portId));
        }
        const data = this._ensureNodeData(node);
        data.output = prod;
        return { handled: true, stop: false };
    }

    _handleDiv(node, runtime) {
        const a = Number(runtime.resolveData(node, 'a'));
        const b = Number(runtime.resolveData(node, 'b'));
        const data = this._ensureNodeData(node);
        data.output = a / b;
        return { handled: true, stop: false };
    }

    _handleMod(node, runtime) {
        const a = Number(runtime.resolveData(node, 'a'));
        const b = Number(runtime.resolveData(node, 'b'));
        const data = this._ensureNodeData(node);
        data.output = a % b;
        return { handled: true, stop: false };
    }

    _handlePow(node, runtime) {
        const a = Number(runtime.resolveData(node, 'a'));
        const b = Number(runtime.resolveData(node, 'b'));
        const data = this._ensureNodeData(node);
        data.output = Math.pow(a, b);
        return { handled: true, stop: false };
    }

    _handleAbs(node, runtime) {
        const val = Number(runtime.resolveData(node, 'input'));
        const data = this._ensureNodeData(node);
        data.output = Math.abs(val);
        return { handled: true, stop: false };
    }

    _handleClamp(node, runtime) {
        const val = Number(runtime.resolveData(node, 'input'));
        const min = Number(runtime.resolveData(node, 'min'));
        const max = Number(runtime.resolveData(node, 'max'));
        const data = this._ensureNodeData(node);
        data.output = Math.max(min, Math.min(max, val));
        return { handled: true, stop: false };
    }

    _handleSin(node, runtime) {
        const rad = Number(runtime.resolveData(node, 'input'));
        const data = this._ensureNodeData(node);
        data.output = Math.sin(rad);
        return { handled: true, stop: false };
    }

    _handleCos(node, runtime) {
        const rad = Number(runtime.resolveData(node, 'input'));
        const data = this._ensureNodeData(node);
        data.output = Math.cos(rad);
        return { handled: true, stop: false };
    }

    _handleTan(node, runtime) {
        const rad = Number(runtime.resolveData(node, 'input'));
        const data = this._ensureNodeData(node);
        data.output = Math.tan(rad);
        return { handled: true, stop: false };
    }

    _handleSeparateXyz(node, runtime) {
        const x = Number(runtime.resolveData(node, 'vector', 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'vector', 'y')) || 0;
        const z = Number(runtime.resolveData(node, 'vector', 'z')) || 0;
        const data = this._ensureNodeData(node);
        data.x = x;
        data.y = y;
        data.z = z;
        return { handled: true, stop: false };
    }

    _handleCombineXyz(node, runtime) {
        const x = Number(runtime.resolveData(node, 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'y')) || 0;
        const z = Number(runtime.resolveData(node, 'z')) || 0;
        const data = this._ensureNodeData(node);
        data.vector = { x, y, z };
        return { handled: true, stop: false };
    }

    _handleLerpFloat(node, runtime) {
        const a = Number(runtime.resolveData(node, 'a')) || 0;
        const b = Number(runtime.resolveData(node, 'b')) || 0;
        const factor = Number(runtime.resolveData(node, 'factor')) || 0;
        const data = this._ensureNodeData(node);
        data.output = this._lerp(a, b, factor);
        return { handled: true, stop: false };
    }

    _handleLerpVector(node, runtime) {
        const a = {
            x: Number(runtime.resolveData(node, 'a', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'a', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'a', 'z')) || 0
        };
        const b = {
            x: Number(runtime.resolveData(node, 'b', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'b', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'b', 'z')) || 0
        };
        const factor = Number(runtime.resolveData(node, 'factor')) || 0;
        const data = this._ensureNodeData(node);
        data.output = {
            x: this._lerp(a.x, b.x, factor),
            y: this._lerp(a.y, b.y, factor),
            z: this._lerp(a.z, b.z, factor)
        };
        return { handled: true, stop: false };
    }

    _handleRandomInt(node, runtime) {
        const minRaw = Math.floor(Number(runtime.resolveData(node, 'min')) || 0);
        const maxRaw = Math.floor(Number(runtime.resolveData(node, 'max')) || 0);
        const min = Math.min(minRaw, maxRaw);
        const max = Math.max(minRaw, maxRaw);
        const data = this._ensureNodeData(node);
        data.output = this._randInt(min, max);
        return { handled: true, stop: false };
    }

    _handleRandomFloat(node, runtime) {
        const minRaw = Number(runtime.resolveData(node, 'min')) || 0;
        const maxRaw = Number(runtime.resolveData(node, 'max')) || 0;
        const min = Math.min(minRaw, maxRaw);
        const max = Math.max(minRaw, maxRaw);
        const data = this._ensureNodeData(node);
        data.output = this._randFloat(min, max);
        return { handled: true, stop: false };
    }

    _handleNormalizeVector(node, runtime) {
        const vector = {
            x: Number(runtime.resolveData(node, 'vector', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'vector', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'vector', 'z')) || 0
        };
        const data = this._ensureNodeData(node);
        data.output = this._normalizeVector(vector);
        return { handled: true, stop: false };
    }

    _handleVectorLength(node, runtime) {
        const vector = {
            x: Number(runtime.resolveData(node, 'vector', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'vector', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'vector', 'z')) || 0
        };
        const data = this._ensureNodeData(node);
        data.output = this._vectorLength(vector);
        return { handled: true, stop: false };
    }

    _handleDotProduct(node, runtime) {
        const a = {
            x: Number(runtime.resolveData(node, 'a', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'a', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'a', 'z')) || 0
        };
        const b = {
            x: Number(runtime.resolveData(node, 'b', 'x')) || 0,
            y: Number(runtime.resolveData(node, 'b', 'y')) || 0,
            z: Number(runtime.resolveData(node, 'b', 'z')) || 0
        };
        const data = this._ensureNodeData(node);
        data.output = this._dot(a, b);
        return { handled: true, stop: false };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        runtime.node = node;

        if (node.type === 'EDGE-compare') return this._handleCompare(node, runtime);
        if (node.type === 'EDGE-type') return this._handleType(node, runtime);
        if (node.type === 'EDGE-to-float') return this._handleToFloat(node, runtime);
        if (node.type === 'EDGE-to-int') return this._handleToInt(node, runtime);
        if (node.type === 'EDGE-to-string') return this._handleToString(node, runtime);
        if (node.type === 'EDGE-const-float') return this._handleConstFloat(node, runtime);
        if (node.type === 'EDGE-const-int') return this._handleConstInt(node, runtime);
        if (node.type === 'EDGE-const-string') return this._handleConstString(node, runtime);
        if (node.type === 'EDGE-const-boolean') return this._handleConstBoolean(node, runtime);
        if (node.type === 'EDGE-const-vector3') return this._handleConstVector3(node, runtime);
        if (node.type === 'EDGE-const-vector2') return this._handleConstVector2(node, runtime);
        if (node.type === 'EDGE-reroute') return this._handleReroute(node, runtime);
        if (node.type === 'EDGE-and') return this._handleAnd(node, runtime);
        if (node.type === 'EDGE-or') return this._handleOr(node, runtime);
        if (node.type === 'EDGE-not') return this._handleNot(node, runtime);
        if (node.type === 'EDGE-case') return this._handleCaseMatch(node, runtime);
        if (node.type === 'EDGE-add') return this._handleAdd(node, runtime);
        if (node.type === 'EDGE-sub') return this._handleSub(node, runtime);
        if (node.type === 'EDGE-mul') return this._handleMul(node, runtime);
        if (node.type === 'EDGE-div') return this._handleDiv(node, runtime);
        if (node.type === 'EDGE-mod') return this._handleMod(node, runtime);
        if (node.type === 'EDGE-pow') return this._handlePow(node, runtime);
        if (node.type === 'EDGE-abs') return this._handleAbs(node, runtime);
        if (node.type === 'EDGE-clamp') return this._handleClamp(node, runtime);
        if (node.type === 'EDGE-sin') return this._handleSin(node, runtime);
        if (node.type === 'EDGE-cos') return this._handleCos(node, runtime);
        if (node.type === 'EDGE-tan') return this._handleTan(node, runtime);
        if (node.type === 'EDGE-separate-xyz') return this._handleSeparateXyz(node, runtime);
        if (node.type === 'EDGE-combine-xyz') return this._handleCombineXyz(node, runtime);
        if (node.type === 'EDGE-lerp-float') return this._handleLerpFloat(node, runtime);
        if (node.type === 'EDGE-lerp-vector') return this._handleLerpVector(node, runtime);
        if (node.type === 'EDGE-random-int') return this._handleRandomInt(node, runtime);
        if (node.type === 'EDGE-random-float') return this._handleRandomFloat(node, runtime);
        if (node.type === 'EDGE-normalize-vector') return this._handleNormalizeVector(node, runtime);
        if (node.type === 'EDGE-vector-length') return this._handleVectorLength(node, runtime);
        if (node.type === 'EDGE-dot-product') return this._handleDotProduct(node, runtime);

        return { handled: false, stop: false };
    }
}
