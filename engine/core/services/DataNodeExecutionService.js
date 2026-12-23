import { extractDatabaseItems } from '../../shared/DatabaseDocument.js?v=1';

export class DataNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
        this.localVariablesByLogic = new WeakMap();
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleLocalVariable(node, runtime) {
        const data = this._ensureNodeData(node);
        const instance = runtime.logicInstance;
        const logicData = runtime.logicData;
        const instances = logicData && this.localVariablesByLogic.get(logicData);
        const variables = instance && instances?.get(instance);
        if (data.mode === 'Get') {
            const name = String(data.localName ?? '').trim();
            data.output = variables?.get(name)?.value ?? null;
            return { handled: true, stop: false };
        }

        if (!runtime.skipFollow) {
            const creating = data.mode === 'New';
            const name = String((creating ? data.varName : data.localName) ?? '').trim();
            const variable = variables?.get(name);
            const shouldWrite = creating ? !variable : data.mode === 'Set' && !!variable;
            if (name && instance && logicData && shouldWrite) {
                const owners = instances || new WeakMap();
                const values = variables || new Map();
                if (!instances) this.localVariablesByLogic.set(logicData, owners);
                if (!variables) owners.set(instance, values);

                const type = variable?.type ?? runtime.normalizeLogicVariableTypeName(data.varType);
                const linked = runtime.getTargetMap(node)?.has('value');
                let value = linked || Object.hasOwn(data, 'value') ? runtime.resolveData(node, 'value') : undefined;
                if (!linked && typeof value === 'string' && (type === 'Array' || type === 'Dictionary')) {
                    try { value = JSON.parse(value); } catch { value = undefined; }
                }
                values.set(name, { type, value: runtime.coerceLogicVariableValue(type, value) });
            }
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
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

    _clamp(value, min, max) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return min;
        return Math.max(min, Math.min(max, numeric));
    }

    _normalizeAnimationCurveHandleOffset(value) {
        if (!value || typeof value !== 'object') return null;
        const time = Number(value.time);
        const handleValue = Number(value.value);
        if (!Number.isFinite(time) || !Number.isFinite(handleValue)) return null;
        return {
            time: this._clamp(time, -1, 1),
            value: this._clamp(handleValue, -1, 1)
        };
    }

    _getAnimationCurveSlope(keys, index) {
        const previous = keys[Math.max(0, index - 1)];
        const current = keys[index];
        const next = keys[Math.min(keys.length - 1, index + 1)];
        const leftDt = Math.max(1e-5, current.time - previous.time);
        const rightDt = Math.max(1e-5, next.time - current.time);
        if (index === 0) return (next.value - current.value) / rightDt;
        if (index === keys.length - 1) return (current.value - previous.value) / leftDt;
        return (next.value - previous.value) / Math.max(1e-5, next.time - previous.time);
    }

    _getAnimationCurveAutoHandleOffset(keys, index, direction) {
        const current = keys[index];
        if (!current) return { time: 0, value: 0 };
        if (direction === 'in') {
            if (index <= 0) return { time: 0, value: 0 };
            const dt = Math.max(1e-5, current.time - keys[index - 1].time);
            const time = -dt / 3;
            return { time, value: this._clamp(this._getAnimationCurveSlope(keys, index) * time, -1, 1) };
        }
        if (index >= keys.length - 1) return { time: 0, value: 0 };
        const dt = Math.max(1e-5, keys[index + 1].time - current.time);
        const time = dt / 3;
        return { time, value: this._clamp(this._getAnimationCurveSlope(keys, index) * time, -1, 1) };
    }

    _getAnimationCurveHandlePoint(keys, index, direction) {
        const key = keys[index];
        if (!key) return { x: 0, y: 0 };
        const fallback = this._getAnimationCurveAutoHandleOffset(keys, index, direction);
        const handle = this._normalizeAnimationCurveHandleOffset(
            direction === 'in' ? key.inHandle : key.outHandle
        ) || fallback;
        const minX = direction === 'in'
            ? (keys[index - 1] ? keys[index - 1].time : key.time)
            : key.time;
        const maxX = direction === 'in'
            ? key.time
            : (keys[index + 1] ? keys[index + 1].time : key.time);
        return {
            x: this._clamp(key.time + handle.time, minX, maxX),
            y: this._clamp(key.value + handle.value, 0, 1)
        };
    }

    _sampleAnimationCurveBezierSegment(start, controlA, controlB, end, x) {
        const cubic = (a, b, c, d, t) => {
            const inv = 1 - t;
            return (inv * inv * inv * a)
                + (3 * inv * inv * t * b)
                + (3 * inv * t * t * c)
                + (t * t * t * d);
        };

        let low = 0;
        let high = 1;
        let localT = 0;
        for (let index = 0; index < 24; index += 1) {
            localT = (low + high) * 0.5;
            const sampleX = cubic(start.time, controlA.x, controlB.x, end.time, localT);
            if (sampleX < x) low = localT;
            else high = localT;
        }

        return this._clamp(cubic(start.value, controlA.y, controlB.y, end.value, localT), 0, 1);
    }

    _sanitizeAnimationCurveData(value) {
        const source = value && typeof value === 'object' ? value : {};
        const rawKeys = Array.isArray(source.keys) && source.keys.length >= 2
            ? source.keys
            : [
                { time: 0, value: 0 },
                { time: 1, value: 1 }
            ];
        const keys = rawKeys
            .map((key, index) => {
                const safeKey = key && typeof key === 'object' ? key : {};
                const fallbackTime = index === 0 ? 0 : (index === rawKeys.length - 1 ? 1 : (index / Math.max(1, rawKeys.length - 1)));
                return {
                    time: this._clamp(safeKey.time !== undefined ? safeKey.time : fallbackTime, 0, 1),
                    value: this._clamp(safeKey.value !== undefined ? safeKey.value : 0, 0, 1),
                    inHandle: this._normalizeAnimationCurveHandleOffset(safeKey.inHandle),
                    outHandle: this._normalizeAnimationCurveHandleOffset(safeKey.outHandle)
                };
            })
            .sort((a, b) => a.time - b.time);

        if (keys.length < 2) keys.push({ time: 1, value: keys[0] ? keys[0].value : 1, inHandle: null, outHandle: null });
        keys[0].time = 0;
        keys[keys.length - 1].time = 1;
        for (let index = 1; index < keys.length - 1; index += 1) {
            const previousTime = keys[index - 1].time;
            const nextTime = keys[index + 1].time;
            keys[index].time = this._clamp(keys[index].time, previousTime, nextTime);
        }
        keys.forEach((key, index) => {
            key.inHandle = key.inHandle || this._getAnimationCurveAutoHandleOffset(keys, index, 'in');
            key.outHandle = key.outHandle || this._getAnimationCurveAutoHandleOffset(keys, index, 'out');
        });
        return {
            keys,
            selectedKeyIndex: Math.max(0, Math.min(keys.length - 1, Math.trunc(Number(source.selectedKeyIndex) || 0)))
        };
    }

    _sampleAnimationCurve(curve, t) {
        const safeCurve = this._sanitizeAnimationCurveData(curve);
        const safeX = this._clamp(t, 0, 1);
        const keys = safeCurve.keys;
        if (!Array.isArray(keys) || keys.length === 0) return 0;
        if (safeX <= keys[0].time) return keys[0].value;
        if (safeX >= keys[keys.length - 1].time) return keys[keys.length - 1].value;

        for (let index = 0; index < keys.length - 1; index += 1) {
            const start = keys[index];
            const end = keys[index + 1];
            if (safeX < start.time || safeX > end.time) continue;
            return this._sampleAnimationCurveBezierSegment(
                start,
                this._getAnimationCurveHandlePoint(keys, index, 'out'),
                this._getAnimationCurveHandlePoint(keys, index + 1, 'in'),
                end,
                safeX
            );
        }

        return keys[keys.length - 1].value;
    }

    _randInt(min, max) {
        const lower = Math.ceil(min);
        const upper = Math.floor(max);
        return Math.floor(Math.random() * (upper - lower + 1)) + lower;
    }

    _randFloat(min, max) {
        return min + (Math.random() * (max - min));
    }

    _toArray(value) {
        if (Array.isArray(value)) return value;
        if (value === null || value === undefined) return [];
        return [value];
    }

    _toArrayIndex(rawIndex, length = 0) {
        const index = Math.trunc(Number(rawIndex) || 0);
        if (length <= 0) return index;
        return Math.max(0, Math.min(length - 1, index));
    }

    _toDictionary(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        return value;
    }

    _toDictionaryKey(rawKey) {
        if (rawKey === null || rawKey === undefined) return '';
        return String(rawKey);
    }

    _cloneArrayShallow(list) {
        return Array.isArray(list) ? list.slice() : [];
    }

    _findArrayDictionaryEntryByKey(array, key, value, runtime) {
        if (!Array.isArray(array) || !key) return { item: undefined, index: -1, found: false };
        for (let index = 0; index < array.length; index += 1) {
            const item = array[index];
            const dict = this._toDictionary(item);
            if (!dict || !Object.prototype.hasOwnProperty.call(dict, key)) continue;
            if (this._isEqualValue(dict[key], value, runtime)) {
                return { item, index, found: true };
            }
        }
        return { item: undefined, index: -1, found: false };
    }

    _isEqualValue(a, b, runtime) {
        const aNum = runtime.toComparableNumber(a);
        const bNum = runtime.toComparableNumber(b);
        if (aNum !== null && bNum !== null) return aNum === bNum;
        return runtime.toComparableString(a) === runtime.toComparableString(b);
    }

    _handleArrayLength(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const data = this._ensureNodeData(node);
        data.output = array.length;
        return { handled: true, stop: false };
    }

    _handleArrayGet(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const index = Math.trunc(Number(runtime.resolveData(node, 'index')) || 0);
        const data = this._ensureNodeData(node);
        data.output = array[index];
        return { handled: true, stop: false };
    }

    _handleArrayGetSafe(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const index = Math.trunc(Number(runtime.resolveData(node, 'index')) || 0);
        const found = index >= 0 && index < array.length;
        const data = this._ensureNodeData(node);
        data.item = found ? array[index] : undefined;
        data.output = data.item;
        data.index = found ? index : -1;
        data.found = found;
        return { handled: true, stop: false };
    }

    _handleArrayContains(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const value = runtime.resolveData(node, 'value');
        const data = this._ensureNodeData(node);
        data.output = array.some((item) => this._isEqualValue(item, value, runtime));
        return { handled: true, stop: false };
    }

    _handleArrayIndexOf(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const value = runtime.resolveData(node, 'value');
        const data = this._ensureNodeData(node);
        let foundIndex = -1;
        for (let i = 0; i < array.length; i++) {
            if (this._isEqualValue(array[i], value, runtime)) {
                foundIndex = i;
                break;
            }
        }
        data.output = foundIndex;
        return { handled: true, stop: false };
    }

    _handleArrayFindByKey(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const value = runtime.resolveData(node, 'value');
        const result = this._findArrayDictionaryEntryByKey(array, key, value, runtime);
        const data = this._ensureNodeData(node);
        data.item = result.item;
        data.output = result.item;
        data.index = result.index;
        data.found = result.found;
        return { handled: true, stop: false };
    }

    _handleArraySlice(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const startRaw = Math.trunc(Number(runtime.resolveData(node, 'start')) || 0);
        const endRaw = Math.trunc(Number(runtime.resolveData(node, 'end')) || 0);
        const data = this._ensureNodeData(node);
        if (!Number.isFinite(endRaw) || endRaw === 0) {
            data.output = array.slice(startRaw);
        } else {
            data.output = array.slice(startRaw, endRaw);
        }
        return { handled: true, stop: false };
    }

    _handleArrayConcat(node, runtime) {
        const a = this._toArray(runtime.resolveData(node, 'a'));
        const b = this._toArray(runtime.resolveData(node, 'b'));
        const data = this._ensureNodeData(node);
        data.output = a.concat(b);
        return { handled: true, stop: false };
    }

    _handleArrayFilter(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const mode = String(runtime.resolveData(node, 'mode') || '==');
        const value = runtime.resolveData(node, 'value');
        const valueNum = runtime.toComparableNumber(value);
        const valueStr = runtime.toComparableString(value);
        const data = this._ensureNodeData(node);

        data.output = array.filter((item) => {
            const itemNum = runtime.toComparableNumber(item);
            const itemStr = runtime.toComparableString(item);
            switch (mode) {
                case '==':
                    return (itemNum !== null && valueNum !== null) ? (itemNum === valueNum) : (itemStr === valueStr);
                case '!=':
                    return (itemNum !== null && valueNum !== null) ? (itemNum !== valueNum) : (itemStr !== valueStr);
                case '>':
                    return (itemNum !== null && valueNum !== null) ? (itemNum > valueNum) : (itemStr > valueStr);
                case '<':
                    return (itemNum !== null && valueNum !== null) ? (itemNum < valueNum) : (itemStr < valueStr);
                case '>=':
                    return (itemNum !== null && valueNum !== null) ? (itemNum >= valueNum) : (itemStr >= valueStr);
                case '<=':
                    return (itemNum !== null && valueNum !== null) ? (itemNum <= valueNum) : (itemStr <= valueStr);
                case 'Contains':
                    return itemStr.includes(valueStr);
                default:
                    return false;
            }
        });
        return { handled: true, stop: false };
    }

    _handleArrayMap(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const mode = String(runtime.resolveData(node, 'mode') || 'Identity');
        const valueRaw = runtime.resolveData(node, 'value');
        const valueNumber = Number(valueRaw);
        const data = this._ensureNodeData(node);

        data.output = array.map((item) => {
            switch (mode) {
                case 'To String':
                    return item == null ? '' : String(item);
                case 'To Int': {
                    const n = Number(item);
                    return Number.isFinite(n) ? Math.trunc(n) : 0;
                }
                case 'To Float': {
                    const n = Number(item);
                    return Number.isFinite(n) ? n : 0;
                }
                case 'Uppercase':
                    return String(item == null ? '' : item).toUpperCase();
                case 'Lowercase':
                    return String(item == null ? '' : item).toLowerCase();
                case 'Negate Number': {
                    const n = Number(item);
                    return Number.isFinite(n) ? -n : 0;
                }
                case 'Not Boolean':
                    return !item;
                case 'Add': {
                    const n = Number(item);
                    return Number.isFinite(n) && Number.isFinite(valueNumber) ? (n + valueNumber) : n;
                }
                case 'Subtract': {
                    const n = Number(item);
                    return Number.isFinite(n) && Number.isFinite(valueNumber) ? (n - valueNumber) : n;
                }
                case 'Multiply': {
                    const n = Number(item);
                    return Number.isFinite(n) && Number.isFinite(valueNumber) ? (n * valueNumber) : n;
                }
                case 'Divide': {
                    const n = Number(item);
                    if (!Number.isFinite(n) || !Number.isFinite(valueNumber) || valueNumber === 0) return n;
                    return n / valueNumber;
                }
                case 'Identity':
                default:
                    return item;
            }
        });
        return { handled: true, stop: false };
    }

    _handleArraySort(node, runtime) {
        const array = this._cloneArrayShallow(this._toArray(runtime.resolveData(node, 'array')));
        const mode = String(runtime.resolveData(node, 'mode') || 'Asc');
        const valueType = String(runtime.resolveData(node, 'valueType') || 'Auto');
        const dir = mode === 'Desc' ? -1 : 1;
        const data = this._ensureNodeData(node);

        array.sort((a, b) => {
            if (valueType === 'Number') {
                const na = Number(a);
                const nb = Number(b);
                const av = Number.isFinite(na) ? na : 0;
                const bv = Number.isFinite(nb) ? nb : 0;
                if (av === bv) return 0;
                return av > bv ? dir : -dir;
            }
            if (valueType === 'String') {
                const av = String(a == null ? '' : a);
                const bv = String(b == null ? '' : b);
                if (av === bv) return 0;
                return av > bv ? dir : -dir;
            }

            const na = runtime.toComparableNumber(a);
            const nb = runtime.toComparableNumber(b);
            if (na !== null && nb !== null) {
                if (na === nb) return 0;
                return na > nb ? dir : -dir;
            }
            const av = runtime.toComparableString(a);
            const bv = runtime.toComparableString(b);
            if (av === bv) return 0;
            return av > bv ? dir : -dir;
        });

        data.output = array;
        return { handled: true, stop: false };
    }

    _handleArrayShuffle(node, runtime) {
        const array = this._cloneArrayShallow(this._toArray(runtime.resolveData(node, 'array')));
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = array[i];
            array[i] = array[j];
            array[j] = temp;
        }
        const data = this._ensureNodeData(node);
        data.output = array;
        return { handled: true, stop: false };
    }

    _handleArrayReverse(node, runtime) {
        const array = this._cloneArrayShallow(this._toArray(runtime.resolveData(node, 'array')));
        const data = this._ensureNodeData(node);
        data.output = array.reverse();
        return { handled: true, stop: false };
    }

    _handleArrayUnique(node, runtime) {
        const array = this._toArray(runtime.resolveData(node, 'array'));
        const output = [];
        for (let i = 0; i < array.length; i++) {
            const item = array[i];
            if (!output.some((existing) => this._isEqualValue(existing, item, runtime))) {
                output.push(item);
            }
        }
        const data = this._ensureNodeData(node);
        data.output = output;
        return { handled: true, stop: false };
    }

    _handleDictGet(node, runtime) {
        const dict = this._toDictionary(runtime.resolveData(node, 'dict'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const fallback = runtime.resolveData(node, 'defaultValue');
        const data = this._ensureNodeData(node);
        if (!dict || !key) {
            data.output = fallback;
            return { handled: true, stop: false };
        }
        data.output = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : fallback;
        return { handled: true, stop: false };
    }

    _handleDictHasKey(node, runtime) {
        const dict = this._toDictionary(runtime.resolveData(node, 'dict'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const data = this._ensureNodeData(node);
        data.output = !!(dict && key && Object.prototype.hasOwnProperty.call(dict, key));
        return { handled: true, stop: false };
    }

    _handleDictKeys(node, runtime) {
        const dict = this._toDictionary(runtime.resolveData(node, 'dict'));
        const data = this._ensureNodeData(node);
        data.output = dict ? Object.keys(dict) : [];
        return { handled: true, stop: false };
    }

    _handleDictValues(node, runtime) {
        const dict = this._toDictionary(runtime.resolveData(node, 'dict'));
        const data = this._ensureNodeData(node);
        data.output = dict ? Object.values(dict) : [];
        return { handled: true, stop: false };
    }

    _handleDictLength(node, runtime) {
        const dict = this._toDictionary(runtime.resolveData(node, 'dict'));
        const data = this._ensureNodeData(node);
        data.output = dict ? Object.keys(dict).length : 0;
        return { handled: true, stop: false };
    }

    _parseDatabaseContent(raw) {
        try {
            return extractDatabaseItems(raw);
        } catch (_error) {
            return [];
        }
    }

    _handleGetDatabase(node, runtime) {
        const data = this._ensureNodeData(node);
        const rawPath = String(runtime.resolveData(node, 'path') || '').trim();
        const normalizedPath = this.engine && typeof this.engine.normalizeDatabaseAssetPath === 'function'
            ? this.engine.normalizeDatabaseAssetPath(rawPath)
            : rawPath.replace(/\\/g, '/');

        if (!normalizedPath) {
            data.output = [];
            data._dbPath = '';
            data._dbAbsolutePath = '';
            data._dbCache = [];
            data._dbLoadPromise = null;
            return { handled: true, stop: false };
        }

        const absolutePath = this.engine && typeof this.engine.absolutizePath === 'function'
            ? this.engine.absolutizePath(normalizedPath)
            : normalizedPath;
        const shouldReload = data._dbAbsolutePath !== absolutePath;

        const cachedAsset = this.engine && typeof this.engine.getCachedDatabaseAsset === 'function'
            ? this.engine.getCachedDatabaseAsset(normalizedPath)
            : null;
        if (Array.isArray(cachedAsset)) {
            data._dbCache = cachedAsset;
            data._dbAbsolutePath = absolutePath;
            data._dbPath = normalizedPath;
            data._dbLoading = false;
            data._dbLoadPromise = null;
            data.output = cachedAsset;
            return { handled: true, stop: false };
        }

        if (shouldReload) {
            data._dbAbsolutePath = absolutePath;
            data._dbPath = normalizedPath;
            data._dbCache = Array.isArray(data._dbCache) ? data._dbCache : [];
            data._dbLoading = false;
            data._dbLoadPromise = null;
        }

        if (!data._dbLoadPromise && !data._dbLoading) {
            data._dbLoading = true;
            const loadPromise = (this.engine && typeof this.engine.requestDatabaseAsset === 'function')
                ? this.engine.requestDatabaseAsset(normalizedPath)
                : fetch('/fs/read?path=' + encodeURIComponent(absolutePath))
                    .then((response) => {
                        if (!response.ok) throw new Error(`HTTP ${response.status}`);
                        return response.text();
                    })
                    .then((content) => this._parseDatabaseContent(content));

            data._dbLoadPromise = Promise.resolve(loadPromise)
                .then((loaded) => {
                    data._dbCache = Array.isArray(loaded) ? loaded : [];
                })
                .catch((_error) => {
                    data._dbCache = [];
                })
                .finally(() => {
                    data._dbLoading = false;
                    data._dbLoadPromise = null;
                });
        }

        data.output = Array.isArray(data._dbCache) ? data._dbCache : [];
        return { handled: true, stop: false };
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

    _handleConcatText(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        const parts = [];
        let targetMap = null;
        if (typeof runtime.getTargetMap === 'function') {
            targetMap = runtime.getTargetMap(node);
        }

        for (let i = 0; i < n; i += 1) {
            const fieldId = `dyn_${i}`;
            let value = runtime.resolveData(node, fieldId);

            if (value === 0) {
                const hasLink = targetMap && targetMap.has(fieldId);
                const hasInline = node.data && node.data[fieldId] !== undefined;
                if (!hasLink && !hasInline) {
                    value = '';
                }
            }

            parts.push(value == null ? '' : String(value));
        }
        const data = this._ensureNodeData(node);
        data.output = parts.join('');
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

    _handleAnimationCurve(node, runtime) {
        const data = this._ensureNodeData(node);
        const state = typeof runtime.getRuntimeNodeState === 'function'
            ? runtime.getRuntimeNodeState(node)
            : data;
        const activeStateId = typeof runtime.getActiveStateId === 'function'
            ? runtime.getActiveStateId()
            : null;
        const elapsedTime = typeof runtime.getElapsedTime === 'function'
            ? Math.max(0, Number(runtime.getElapsedTime()) || 0)
            : 0;
        const durationRaw = Number(runtime.resolveData(node, 'duration'));
        const duration = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 2;
        const rawMode = runtime.resolveData(node, 'playMode');
        const hasMode = rawMode !== null && rawMode !== undefined && String(rawMode).trim() !== '';
        const hasLegacyLoop = !!(node && node.data && Object.prototype.hasOwnProperty.call(node.data, 'loop'));
        const legacyLoop = hasLegacyLoop ? runtime.resolveData(node, 'loop') !== false : false;
        const mode = String(hasMode ? rawMode : (hasLegacyLoop ? (legacyLoop ? 'Loop' : 'Play Stop') : 'Play Stop')).trim().toLowerCase();
        const curve = this._sanitizeAnimationCurveData(runtime.resolveData(node, 'curveData'));
        const startRaw = Number(runtime.resolveData(node, 'start'));
        const endRaw = Number(runtime.resolveData(node, 'end'));
        const startValue = Number.isFinite(startRaw) ? startRaw : 0;
        const endValue = Number.isFinite(endRaw) ? endRaw : 1;
        const deltaTime = typeof runtime.getDeltaTime === 'function'
            ? Math.max(0, Number(runtime.getDeltaTime()) || 0)
            : 0;
        const frameWindow = Math.max(1 / 120, deltaTime * 1.5);
        const explicitPulse = runtime.triggeredPort === 'execIn';

        const resetState = state._animationCurveStateToken !== activeStateId
            || state._animationCurveMode !== mode;
        if (resetState) {
            state._animationCurveStateToken = activeStateId;
            state._animationCurveMode = mode;
            state._animationCurveStartedAt = null;
            state._animationCurveCycle = 0;
            state._animationCurveRunning = false;
            state._animationCurveProgress = 0;
            state._animationCurveStopAfterCycle = false;
            state._animationCurveUsesExecPulse = false;
            state._animationCurveLastPulseTime = null;
            state._animationCurveLastOutFrame = null;
        }

        if (explicitPulse) {
            state._animationCurveUsesExecPulse = true;
            state._animationCurveLastPulseTime = elapsedTime;
        }

        const usesExecPulse = !!state._animationCurveUsesExecPulse;
        const lastPulseRaw = state._animationCurveLastPulseTime;
        const lastPulseTime = Number(lastPulseRaw);
        const hasLastPulseTime = lastPulseRaw !== null
            && lastPulseRaw !== undefined
            && Number.isFinite(lastPulseTime);
        const pulseIsCurrentFrame = explicitPulse
            || (usesExecPulse && hasLastPulseTime && (elapsedTime - lastPulseTime) <= frameWindow);
        // Reading Value or Finished is data evaluation, not an execution pulse.
        // A curve with an exec input must remain idle until In is actually fired.
        const signalActive = usesExecPulse && pulseIsCurrentFrame;
        const startPulse = explicitPulse;

        const startAnimation = () => {
            state._animationCurveStartedAt = elapsedTime;
            state._animationCurveCycle = 0;
            state._animationCurveRunning = true;
            state._animationCurveProgress = 0;
            state._animationCurveStopAfterCycle = false;
        };

        if (state._animationCurveStartedAt === null
            || state._animationCurveStartedAt === undefined
            || !Number.isFinite(Number(state._animationCurveStartedAt))) {
            state._animationCurveStartedAt = elapsedTime;
        }

        if (mode === 'play') {
            if (signalActive) {
                if (startPulse || !state._animationCurveRunning) startAnimation();
            } else {
                state._animationCurveRunning = false;
            }
        } else if (mode === 'play stop') {
            if (startPulse) startAnimation();
        } else if (mode === 'play end') {
            if (startPulse && !state._animationCurveRunning) startAnimation();
        } else if (mode === 'loop') {
            if (startPulse && !state._animationCurveRunning) startAnimation();
        } else if (mode === 'loop end') {
            if (signalActive) {
                if (startPulse && !state._animationCurveRunning) startAnimation();
                state._animationCurveStopAfterCycle = false;
            } else if (state._animationCurveRunning) {
                state._animationCurveStopAfterCycle = true;
            }
        } else if (startPulse) {
            startAnimation();
        }

        let progress = this._clamp(Number(state._animationCurveProgress) || 0, 0, 1);
        let finished = false;
        const isLoopMode = mode === 'loop' || mode === 'loop end';

        if (state._animationCurveRunning) {
            const rawElapsed = Math.max(0, elapsedTime - (Number(state._animationCurveStartedAt) || 0));
            if (isLoopMode) {
                const previousCycle = Math.max(0, Math.trunc(Number(state._animationCurveCycle) || 0));
                const currentCycle = duration > 0 ? Math.floor(rawElapsed / duration) : 0;
                const wrapped = rawElapsed > 0 && currentCycle > previousCycle;
                state._animationCurveCycle = currentCycle;

                if (mode === 'loop end' && state._animationCurveStopAfterCycle && wrapped) {
                    progress = 1;
                    finished = true;
                    state._animationCurveRunning = false;
                    state._animationCurveStopAfterCycle = false;
                } else {
                    progress = duration > 0 ? ((rawElapsed % duration) / duration) : 0;
                    finished = wrapped;
                }
            } else {
                progress = duration > 0 ? this._clamp(rawElapsed / duration, 0, 1) : 1;
                finished = rawElapsed >= duration;
                if (finished) {
                    state._animationCurveRunning = false;
                    progress = 1;
                }
            }
            state._animationCurveProgress = progress;
        }

        const normalizedValue = this._sampleAnimationCurve(curve, progress);
        data.output = startValue + ((endValue - startValue) * normalizedValue);
        data.progress = progress;
        data.finished = finished;

        const currentFrameRaw = typeof runtime.getCurrentFrame === 'function'
            ? Number(runtime.getCurrentFrame())
            : Number.NaN;
        const currentFrame = Number.isFinite(currentFrameRaw)
            ? Math.trunc(currentFrameRaw)
            : `time:${elapsedTime}`;
        const shouldPulseOut = state._animationCurveRunning || finished;
        if (shouldPulseOut
            && state._animationCurveLastOutFrame !== currentFrame
            && !runtime.skipFollow
            && typeof runtime.followExec === 'function') {
            state._animationCurveLastOutFrame = currentFrame;
            runtime.followExec('execOut');
        }
        return { handled: true, stop: explicitPulse };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        runtime.node = node;

        if (node.type === 'EDGE-local-var') return this._handleLocalVariable(node, runtime);
        if (node.type === 'EDGE-compare') return this._handleCompare(node, runtime);
        if (node.type === 'EDGE-type') return this._handleType(node, runtime);
        if (node.type === 'EDGE-to-float') return this._handleToFloat(node, runtime);
        if (node.type === 'EDGE-to-int') return this._handleToInt(node, runtime);
        if (node.type === 'EDGE-to-string') return this._handleToString(node, runtime);
        if (node.type === 'EDGE-concat-text') return this._handleConcatText(node, runtime);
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
        if (node.type === 'EDGE-animation-curve') return this._handleAnimationCurve(node, runtime);
        if (node.type === 'EDGE-lerp-float') return this._handleLerpFloat(node, runtime);
        if (node.type === 'EDGE-lerp-vector') return this._handleLerpVector(node, runtime);
        if (node.type === 'EDGE-random-int') return this._handleRandomInt(node, runtime);
        if (node.type === 'EDGE-random-float') return this._handleRandomFloat(node, runtime);
        if (node.type === 'EDGE-normalize-vector') return this._handleNormalizeVector(node, runtime);
        if (node.type === 'EDGE-vector-length') return this._handleVectorLength(node, runtime);
        if (node.type === 'EDGE-dot-product') return this._handleDotProduct(node, runtime);
        if (node.type === 'EDGE-array-length') return this._handleArrayLength(node, runtime);
        if (node.type === 'EDGE-array-get') return this._handleArrayGet(node, runtime);
        if (node.type === 'EDGE-array-get-safe') return this._handleArrayGetSafe(node, runtime);
        if (node.type === 'EDGE-array-contains') return this._handleArrayContains(node, runtime);
        if (node.type === 'EDGE-array-index-of') return this._handleArrayIndexOf(node, runtime);
        if (node.type === 'EDGE-array-find-by-key') return this._handleArrayFindByKey(node, runtime);
        if (node.type === 'EDGE-array-slice') return this._handleArraySlice(node, runtime);
        if (node.type === 'EDGE-array-concat') return this._handleArrayConcat(node, runtime);
        if (node.type === 'EDGE-array-filter') return this._handleArrayFilter(node, runtime);
        if (node.type === 'EDGE-array-map') return this._handleArrayMap(node, runtime);
        if (node.type === 'EDGE-array-sort') return this._handleArraySort(node, runtime);
        if (node.type === 'EDGE-array-shuffle') return this._handleArrayShuffle(node, runtime);
        if (node.type === 'EDGE-array-reverse') return this._handleArrayReverse(node, runtime);
        if (node.type === 'EDGE-array-unique') return this._handleArrayUnique(node, runtime);
        if (node.type === 'EDGE-get-database') return this._handleGetDatabase(node, runtime);
        if (node.type === 'EDGE-dict-get') return this._handleDictGet(node, runtime);
        if (node.type === 'EDGE-dict-has-key') return this._handleDictHasKey(node, runtime);
        if (node.type === 'EDGE-dict-keys') return this._handleDictKeys(node, runtime);
        if (node.type === 'EDGE-dict-values') return this._handleDictValues(node, runtime);
        if (node.type === 'EDGE-dict-length') return this._handleDictLength(node, runtime);

        return { handled: false, stop: false };
    }
}
