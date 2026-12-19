import * as THREE from 'three';
import { ObjectAPI } from './ObjectAPI.js?v=33';
import { AudioAPI } from './AudioAPI.js?v=5';
import { CameraAPI } from './CameraAPI.js?v=11';
import { BackgroundAPI } from './BackgroundAPI.js?v=2';
import { SystemAPI } from './SystemAPI.js?v=10';
import { CharacterAPI } from './CharacterAPI.js?v=21';
import { GuiAPI, GUI_API_METHODS } from './GuiAPI.js?v=18';
import { CarAPI } from './CarAPI.js?v=1';
import { SpriteAPI } from './SpriteAPI.js?v=1';
import { InputNodeExecutionService } from '../services/InputNodeExecutionService.js?v=14';
import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

const GUI_API_METHOD_SET = new Set(GUI_API_METHODS);

function resolveOrderedCallArguments(callArguments, names, defaults) {
    const supplied = Array.from(callArguments);
    const lastArgument = supplied.length > 0 ? supplied[supplied.length - 1] : null;
    const pythonKeywords = (
        lastArgument
        && typeof lastArgument === 'object'
        && Object.prototype.hasOwnProperty.call(lastArgument, '__kwargtrans__')
    ) ? supplied.pop() : null;
    const values = defaults.slice();

    for (let index = 0; index < supplied.length && index < values.length; index++) {
        if (supplied[index] !== undefined) values[index] = supplied[index];
    }
    if (pythonKeywords) {
        names.forEach((name, index) => {
            if (Object.prototype.hasOwnProperty.call(pythonKeywords, name)) values[index] = pythonKeywords[name];
        });
    }
    return values;
}

export class LogicAPI {
    constructor(engine) {
        this.engine = engine;
        this.input = engine.input;
        this._globalVariableIndexSource = null;
        this._globalVariableIndexLength = -1;
        this._globalVariableIndex = new Map();
        this._widgetVariableIndexes = new WeakMap();
        this._pythonRuntime = null;
        this._pythonPreparedValues = new WeakSet();
        this._activeScriptOwner = null;
        this._activeScriptRuntime = null;
        this.globalvar = this._createGlobalVariableProxy();
        this._objects = new ObjectAPI(engine);
        this.Audio = new AudioAPI(engine);
        this.Camera = new CameraAPI(engine);
        this.background = new BackgroundAPI(engine);
        this.Sprite = new SpriteAPI(engine);
        this._car = null;
        this.System = new SystemAPI(engine);
        this._character = new CharacterAPI(engine);
        this._inputNodeExecution = new InputNodeExecutionService(engine);
        this._mouseLookStates = new Map();
        const guiLogic = new Proxy(this, {
            get(target, property, receiver) {
                if (GUI_API_METHOD_SET.has(property)) {
                    const handler = LogicAPI.prototype[property];
                    if (typeof handler === 'function') return handler.bind(receiver);
                }
                return Reflect.get(target, property, receiver);
            }
        });
        this.gui = new GuiAPI(guiLogic);
        GUI_API_METHODS.forEach((methodName) => {
            Object.defineProperty(this, methodName, {
                configurable: false,
                enumerable: false,
                get: () => undefined
            });
        });

        // --- SCRATCH / POOL OBJECTS (Minimize GC pressure) ---
        this._tmpThreeVec = new THREE.Vector3();
        this._tmpThreeQuat = new THREE.Quaternion();
        this._tmpOffsetVec = new THREE.Vector3();
    }

    get Car() {
        if (!this._car) this._car = new CarAPI(this.engine);
        return this._car;
    }

    get TimeOfDay() {
        const value = Number(this.engine?.sceneLighting?.timeOfDay);
        return Number.isFinite(value) ? Math.max(0, Math.min(24, value)) : 12;
    }

    set TimeOfDay(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || !this.engine) return;
        const timeOfDay = Math.max(0, Math.min(24, numeric));
        if (typeof this.engine.setSceneLightingSettings === 'function') {
            this.engine.setSceneLightingSettings({ timeOfDay });
            return;
        }
        this.engine.sceneLighting = {
            ...(this.engine.sceneLighting || {}),
            timeOfDay
        };
        this.engine.applySceneLightingSettings?.();
    }

    getPosition(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || typeof mesh.getWorldPosition !== 'function') return { x: 0, y: 0, z: 0 };
        mesh.getWorldPosition(this._tmpThreeVec);
        return {
            x: Number(this._tmpThreeVec.x) || 0,
            y: Number(this._tmpThreeVec.y) || 0,
            z: Number(this._tmpThreeVec.z) || 0
        };
    }

    getRotation(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || !mesh.rotation) return { x: 0, y: 0, z: 0 };
        return {
            x: Number(mesh.rotation.x) || 0,
            y: Number(mesh.rotation.y) || 0,
            z: Number(mesh.rotation.z) || 0
        };
    }

    getScale(obj) {
        if (!obj) return { x: 0, y: 0, z: 0 };
        const mesh = obj.mesh || obj;
        if (!mesh || !mesh.scale) return { x: 0, y: 0, z: 0 };
        return {
            x: Number(mesh.scale.x) || 0,
            y: Number(mesh.scale.y) || 0,
            z: Number(mesh.scale.z) || 0
        };
    }

    playSound(
        soundPath,
        mode = 'play',
        origin = null,
        spatial = true,
        volume = 1.0,
        playbackRate = 1.0,
        refDistance = 2.0,
        maxDistance = 30.0,
        rolloffFactor = 1.0,
        distanceModel = 'inverse',
        coneInner = 360.0,
        coneOuter = 360.0,
        coneOuterGain = 0.0,
        offset = null,
        ignoreMissing = false
    ) {
        const defaults = [
            'play', null, true, 1.0, 1.0, 2.0, 30.0, 1.0,
            'inverse', 360.0, 360.0, 0.0, null, false
        ];
        const names = [
            'mode', 'origin', 'spatial', 'volume', 'playbackRate', 'refDistance',
            'maxDistance', 'rolloffFactor', 'distanceModel', 'coneInner', 'coneOuter',
            'coneOuterGain', 'offset', 'ignoreMissing'
        ];
        const supplied = Array.from(arguments).slice(1);
        const lastArgument = supplied.length > 0 ? supplied[supplied.length - 1] : null;
        const pythonKeywords = (
            lastArgument &&
            typeof lastArgument === 'object' &&
            Object.prototype.hasOwnProperty.call(lastArgument, '__kwargtrans__')
        ) ? supplied.pop() : null;
        const values = defaults.slice();
        for (let index = 0; index < supplied.length && index < values.length; index++) {
            if (supplied[index] !== undefined) values[index] = supplied[index];
        }
        if (pythonKeywords) {
            for (let index = 0; index < names.length; index++) {
                const name = names[index];
                if (Object.prototype.hasOwnProperty.call(pythonKeywords, name)) {
                    values[index] = pythonKeywords[name];
                }
            }
        }

        [
            mode, origin, spatial, volume, playbackRate, refDistance, maxDistance,
            rolloffFactor, distanceModel, coneInner, coneOuter, coneOuterGain,
            offset, ignoreMissing
        ] = values;

        const isPlaybackMode = (value) => {
            const token = String(value == null ? '' : value)
                .trim()
                .toLowerCase()
                .replace(/[_-]+/g, ' ')
                .replace(/\s+/g, ' ');
            return token === 'play' || token === 'loop' || token === 'loop end' || token === 'loopend';
        };
        if (!isPlaybackMode(mode) && isPlaybackMode(origin)) {
            const previousOrigin = mode;
            mode = origin;
            origin = previousOrigin;
        } else if (!pythonKeywords && !isPlaybackMode(mode) && typeof origin === 'boolean') {
            // Accept the former positional form: playSound(path, origin, spatial).
            spatial = origin;
            origin = mode;
            mode = 'play';
        }
        return this.Audio._play(
            soundPath,
            mode,
            origin,
            spatial,
            volume,
            playbackRate,
            refDistance,
            maxDistance,
            rolloffFactor,
            distanceModel,
            coneInner,
            coneOuter,
            coneOuterGain,
            offset,
            ignoreMissing
        );
    }

    spawnPrefab(prefabPath, options = {}) {
        return this._objects.spawnPrefab(prefabPath, options);
    }

    getValue(target, valueType = 'World Position') {
        return this._objects.getValue(target, valueType);
    }

    getColor(target, slotIndex = 0) {
        return this._objects.getColor(target, slotIndex);
    }

    getActiveCamera() {
        return this.Camera._getActive();
    }

    setCamera(target) {
        return this.Camera.setActive(target);
    }

    getObject(reference) {
        return this._objects.getObject(reference);
    }

    getObjects() {
        return this._objects.getObjects();
    }

    getObjectByTag(tag) {
        return this._objects.getObjectByTag(tag);
    }

    getObjectsByTag(tag) {
        return this._objects.getObjectsByTag(tag);
    }

    _getGlobalVariables() {
        if (this.engine && typeof this.engine._getCurrentGlobalLogicVariables === 'function') {
            const variables = this.engine._getCurrentGlobalLogicVariables();
            return Array.isArray(variables) ? variables : [];
        }
        if (this.engine?.globalLogicHost && Array.isArray(this.engine.globalLogicHost.vars)) {
            return this.engine.globalLogicHost.vars;
        }
        return [];
    }

    _rebuildGlobalVariableIndex(variables = this._getGlobalVariables()) {
        this._globalVariableIndex.clear();
        variables.forEach((entry) => {
            const name = String(entry && entry.name || '').trim();
            if (name) this._globalVariableIndex.set(name, entry);
        });
        this._globalVariableIndexSource = variables;
        this._globalVariableIndexLength = variables.length;
        return this._globalVariableIndex;
    }

    _getGlobalVariableIndex(forceRebuild = false) {
        const variables = this._getGlobalVariables();
        if (
            forceRebuild
            || variables !== this._globalVariableIndexSource
            || variables.length !== this._globalVariableIndexLength
        ) {
            return this._rebuildGlobalVariableIndex(variables);
        }
        return this._globalVariableIndex;
    }

    _createGlobalVariableProxy() {
        const logic = this;
        const target = Object.create(null);
        return new Proxy(target, {
            get(_target, property) {
                if (property === Symbol.toStringTag) return 'EdgeGlobalVariables';
                if (typeof property !== 'string') return undefined;
                return logic._readGlobalVariableRecord(logic._findGlobalVariable(property), undefined);
            },
            set(_target, property, value) {
                if (typeof property !== 'string' || !property.trim()) return false;
                const variable = logic._findGlobalVariable(property);
                if (variable) {
                    logic._assignGlobalVariableRecord(variable, value);
                    return true;
                }
                logic.createGlobalVariable(property, value, 'Auto');
                return true;
            },
            has(_target, property) {
                return typeof property === 'string' && !!logic._findGlobalVariable(property);
            },
            ownKeys() {
                return logic.getGlobalVariableNames();
            },
            getOwnPropertyDescriptor(_target, property) {
                if (typeof property !== 'string' || !logic._findGlobalVariable(property)) return undefined;
                return { enumerable: true, configurable: true };
            }
        });
    }

    _findGlobalVariable(variableName) {
        const name = String(variableName == null ? '' : variableName).trim();
        if (!name) return null;
        const index = this._getGlobalVariableIndex();
        const cached = index.get(name);
        if (cached && String(cached.name || '').trim() === name) return cached;
        return this._getGlobalVariableIndex(true).get(name) || null;
    }

    _registerPythonRuntime(runtime) {
        if (!runtime || typeof runtime !== 'object' || typeof runtime.dict !== 'function') {
            return runtime;
        }
        if (!this._pythonRuntime) this._pythonRuntime = runtime;
        return this._pythonRuntime;
    }

    _preparePythonVariableValue(value, variableType = '') {
        if (!this._pythonRuntime || !value || typeof value !== 'object') return value;
        const type = String(variableType == null ? '' : variableType).trim().toLowerCase();
        if (!['array', 'dictionary', 'dict', 'map', 'json', 'any'].includes(type)) return value;
        return this._preparePythonContainer(value);
    }

    _preparePythonContainer(value) {
        if (!value || typeof value !== 'object') return value;
        if (this._pythonPreparedValues.has(value)) return value;

        this._pythonPreparedValues.add(value);
        if (Array.isArray(value)) {
            for (let index = 0; index < value.length; index++) {
                value[index] = this._preparePythonNestedValue(value[index]);
            }
            return value;
        }

        const prototype = Object.getPrototypeOf(value);
        if (prototype !== Object.prototype && prototype !== null) return value;

        const dictionaryFactory = this._pythonRuntime && this._pythonRuntime.dict;
        let dictionary = value;
        if (typeof dictionaryFactory === 'function' && value.__class__ !== dictionaryFactory) {
            dictionary = dictionaryFactory(value);
            if (dictionary !== value) this._pythonPreparedValues.add(dictionary);
        }
        Object.keys(dictionary).forEach((key) => {
            dictionary[key] = this._preparePythonNestedValue(dictionary[key]);
        });
        return dictionary;
    }

    _preparePythonNestedValue(value) {
        if (!value || typeof value !== 'object') return value;
        if (Array.isArray(value)) return this._preparePythonContainer(value);
        const prototype = Object.getPrototypeOf(value);
        return prototype === Object.prototype || prototype === null
            ? this._preparePythonContainer(value)
            : value;
    }

    _readGlobalVariableRecord(variable, fallback = null) {
        if (!variable) return fallback;
        const runner = this.engine?.logicRunner;
        if (runner && typeof runner._registerVariableValueOwner === 'function') {
            runner._registerVariableValueOwner(variable.value, {
                scope: 'global',
                varName: String(variable.name || '').trim(),
                variable,
                target: this.engine?.globalLogicHost || null
            });
        }
        variable.value = this._preparePythonVariableValue(variable.value, variable.type);
        return variable.value;
    }

    getGlobalVariable(variableName, fallback = null) {
        return this._readGlobalVariableRecord(this._findGlobalVariable(variableName), fallback);
    }

    createGlobalVariable(variableName, initialValue = null, variableType = 'Auto', saveEnabled = false, debugEnabled = false) {
        [variableName, initialValue, variableType, saveEnabled, debugEnabled] = resolveOrderedCallArguments(
            arguments,
            ['variableName', 'initialValue', 'variableType', 'saveEnabled', 'debugEnabled'],
            [undefined, null, 'Auto', false, false]
        );
        const name = String(variableName == null ? '' : variableName).trim();
        if (!name || this._findGlobalVariable(name)) return false;
        const variables = this._getGlobalVariables();
        if (!Array.isArray(variables)) return false;

        const runner = this.engine?.logicRunner;
        const requestedType = String(variableType == null ? '' : variableType).trim();
        let resolvedType = requestedType;
        if (!resolvedType || resolvedType.toLowerCase() === 'auto') {
            if (runner && typeof runner._getLogicValueType === 'function') {
                resolvedType = runner._getLogicValueType(initialValue);
                if (String(resolvedType).toLowerCase() === 'object') resolvedType = 'Dictionary';
                if (String(resolvedType).toLowerCase() === 'gameobject') resolvedType = 'Object';
            } else if (Array.isArray(initialValue)) {
                resolvedType = 'Array';
            } else if (typeof initialValue === 'boolean') {
                resolvedType = 'Boolean';
            } else if (typeof initialValue === 'string') {
                resolvedType = 'String';
            } else if (typeof initialValue === 'number') {
                resolvedType = Number.isInteger(initialValue) ? 'Int' : 'Float';
            } else if (initialValue && typeof initialValue === 'object') {
                resolvedType = 'Dictionary';
            } else {
                resolvedType = 'Float';
            }
        }

        const normalizeType = (typeName) => {
            if (runner && typeof runner._normalizeLogicVariableTypeName === 'function') {
                return runner._normalizeLogicVariableTypeName(typeName);
            }
            const token = String(typeName || '').trim().toLowerCase();
            if (token === 'int' || token === 'integer') return 'Int';
            if (token === 'string' || token === 'str' || token === 'text') return 'String';
            if (token === 'boolean' || token === 'bool') return 'Boolean';
            if (token === 'array' || token === 'list') return 'Array';
            if (token === 'object' || token === 'gameobject' || token === 'game object') return 'Object';
            if (token === 'dictionary' || token === 'dict' || token === 'map' || token === 'json') return 'Dictionary';
            if (token === 'vector2' || token === 'vec2') return 'Vector2';
            if (token === 'vector3' || token === 'vec3') return 'Vector3';
            if (token === 'prefab') return 'Prefab';
            return 'Float';
        };
        const type = normalizeType(resolvedType);
        const value = runner && typeof runner._coerceLogicVariableValue === 'function'
            ? runner._coerceLogicVariableValue(type, initialValue)
            : initialValue;
        const variable = {
            name,
            type,
            value,
            saveEnabled: saveEnabled === true,
            debugEnabled: debugEnabled === true
        };
        variables.push(variable);
        this._globalVariableIndexSource = variables;
        this._globalVariableIndexLength = variables.length;
        this._globalVariableIndex.set(name, variable);

        if (runner && typeof runner._registerVariableValueOwner === 'function') {
            runner._registerVariableValueOwner(variable.value, {
                scope: 'global',
                varName: name,
                variable,
                target: this.engine?.globalLogicHost || null
            });
        }
        return true;
    }

    _assignGlobalVariableRecord(variable, value) {
        if (!variable) return false;
        const runner = this.engine?.logicRunner;
        if (runner && typeof runner._applyLogicVariableOperation === 'function') {
            return runner._applyLogicVariableOperation(variable, value, 'Assign', {
                scope: 'global',
                isGlobal: true,
                varName: String(variable.name || '').trim(),
                variable,
                target: this.engine?.globalLogicHost || null
            });
        }
        variable.value = runner && typeof runner._coerceLogicVariableValue === 'function'
            ? runner._coerceLogicVariableValue(variable.type, value)
            : value;
        return true;
    }

    hasGlobalVariable(variableName) {
        return !!this._findGlobalVariable(variableName);
    }

    setGlobalVariableSaveEnabled(variableName, saveEnabled = true) {
        const variable = this._findGlobalVariable(variableName);
        if (!variable) return false;
        variable.saveEnabled = saveEnabled !== false;
        return true;
    }

    getGlobalVariableNames() {
        return this._getGlobalVariables()
            .map((entry) => String(entry && entry.name || '').trim())
            .filter(Boolean);
    }

    getObjectVariable(target, variableName, fallback = null) {
        return this._objects.getVariable(target, variableName, fallback);
    }

    setObjectVariable(target, variableName, value) {
        return this._objects.setVariable(target, variableName, value);
    }

    hasObjectVariable(target, variableName) {
        return this._objects.hasVariable(target, variableName);
    }

    getObjectVariableNames(target) {
        return this._objects.getVariableNames(target);
    }

    getMeshes(target) {
        return this._objects.getMeshes(target);
    }

    getMesh(target, meshReference = 0) {
        return this._objects.getMesh(target, meshReference);
    }

    getMeshNames(target) {
        return this._objects.getMeshNames(target);
    }

    hasMesh(target, meshReference = 0) {
        return this._objects.hasMesh(target, meshReference);
    }

    getMeshView(target, meshReference = 0) {
        return this._objects.getMeshView(target, meshReference);
    }

    getMeshVertices(target, meshReference = 0, options = {}) {
        return this._objects.getMeshVertices(target, meshReference, options);
    }

    getMeshVertex(target, meshReference = 0, vertexIndex = 0, options = {}) {
        return this._objects.getMeshVertex(target, meshReference, vertexIndex, options);
    }

    getMeshIndices(target, meshReference = 0) {
        return this._objects.getMeshIndices(target, meshReference);
    }

    getMeshPolygon(target, meshReference = 0, polygonIndex = 0) {
        return this._objects.getMeshPolygon(target, meshReference, polygonIndex);
    }

    sendMessage(messageName, content = undefined, targetReference = undefined) {
        return this.System._sendMessage(messageName, content, targetReference);
    }

    receiveMessage(messageName, content = undefined, senderReference = undefined) {
        return this.System._receiveMessage(messageName, content, senderReference);
    }

    getReceivedMessageContent() {
        return this.System._getReceivedMessageContent();
    }

    runLogic(targetOrScope = 'global', logicName = '', options = {}) {
        if (!this.engine?.logicRunner) return false;

        const safeOptions = options && typeof options === 'object' ? options : {};
        const isGlobalTarget = this._isRunLogicGlobalTarget(targetOrScope);
        const safeLogicName = String(logicName || '').trim();

        if (isGlobalTarget) {
            if (!safeLogicName) {
                return this._runCurrentGlobalLogic(safeOptions);
            }

            return this._runLogicAssetOnTarget(
                this.engine.globalLogicHost || null,
                safeLogicName,
                safeOptions
            );
        }

        const target = this._resolveRunLogicTarget(targetOrScope);
        if (!target) return false;

        if (safeLogicName) {
            return this._runLogicAssetOnTarget(target, safeLogicName, safeOptions);
        }

        return this._runFirstLogicFromObject(target, safeOptions);
    }

    /**
     * Loads and validates an EDGE .dialogue asset from the project others
     * folder. The path is relative to others, including its subfolders.
     * Python receives native dictionaries/lists.
     */
    loadDialogue(dialoguePath) {
        if (typeof this.engine?.loadDialogueAsset !== 'function') {
            return Promise.reject(new Error('Dialogue loading is unavailable.'));
        }
        return Promise.resolve(this.engine.loadDialogueAsset(dialoguePath))
            .then((data) => this._preparePythonVariableValue(data, 'JSON'));
    }

    /**
     * Loads an EDGE .db asset from the project others folder. The path is
     * relative to others and forceReload is a regular positional boolean.
     * Python receives native dictionaries/lists.
     */
    loadDatabase(databasePath, forceReload = false) {
        if (typeof this.engine?.requestDatabaseAsset !== 'function') {
            return Promise.reject(new Error('Database loading is unavailable.'));
        }
        return Promise.resolve(this.engine.requestDatabaseAsset(databasePath, { forceReload: !!forceReload }))
            .then((data) => this._preparePythonVariableValue(Array.isArray(data) ? data : [], 'JSON'));
    }

    /**
     * Preloads a prefab and all runtime dependencies. The path is relative to
     * the project prefabs folder and forceReload is a positional boolean.
     */
    loadPrefab(prefabPath, forceReload = false) {
        if (typeof this.engine?.ensurePrefabRuntimeReady !== 'function') {
            return Promise.reject(new Error('Prefab loading is unavailable.'));
        }
        return Promise.resolve(this.engine.ensurePrefabRuntimeReady(prefabPath, { forceReload: !!forceReload }))
            .then((definition) => !!definition);
    }

    /**
     * Calls a public function from a JavaScript or Python project script.
     * Arguments after target are forwarded positionally to the function.
     */
    callScriptFunction(scriptPath, functionName, target = null, ...args) {
        if (typeof this.engine?.callProjectScriptFunction !== 'function') {
            return Promise.reject(new Error('Script function calls are unavailable.'));
        }
        return this.engine.callProjectScriptFunction(scriptPath, functionName, target, ...args);
    }

    getAxisVector(targetOrAxis, axisName = '+X Axis') {
        return this._objects.getAxisVector(targetOrAxis, axisName);
    }

    raycast(targetOrOptions, options = {}) {
        return this._objects.raycast(targetOrOptions, options);
    }

    isMoving(target, threshold = 0.1, axis = 'All') {
        [target, threshold, axis] = resolveOrderedCallArguments(
            arguments,
            ['target', 'threshold', 'axis'],
            [null, 0.1, 'All']
        );
        return this._objects.isMoving(target, threshold, axis);
    }

    getScreenPosition(targetReference) {
        return this._objects.getScreenPosition(targetReference);
    }

    getNormalizedScreenPosition(targetReference) {
        return this._objects.getNormalizedScreenPosition(targetReference);
    }

    setNormalizedScreenPosition(target, x, y) {
        [target, x, y] = resolveOrderedCallArguments(
            arguments,
            ['target', 'x', 'y'],
            [null, null, null]
        );
        return this._objects.setNormalizedScreenPosition(target, x, y);
    }

    isOnScreen(targetOrOptions, options = {}) {
        return this._objects.isOnScreen(targetOrOptions, options);
    }

    isValid(target) {
        return this._objects.isValid(target);
    }

    checkTag(target, tag) {
        return this._objects.checkTag(target, tag);
    }

    getName(target) {
        return this._objects.getName(target);
    }

    getVisibility(target) {
        return this._objects.getVisibility(target);
    }

    getParent(target) {
        return this._objects.getParent(target);
    }

    getChild(target) {
        return this._objects.getChild(target);
    }

    getChildAt(target, index = 0) {
        return this._objects.getChildAt(target, index);
    }

    getChildCount(target) {
        return this._objects.getChildCount(target);
    }

    getChildList(target) {
        return this._objects.getChildList(target);
    }

    getDistance(a, b, is2D = false) {
        return this._objects.getDistance(a, b, is2D);
    }

    getAngleBy(reference, target, options = {}) {
        return this._objects.getAngleBy(reference, target, options);
    }

    isGround(target, distance = 0.1) {
        return this._character.isGround(target, distance);
    }

    playerCamera(camera, player, options = {}) {
        return this._character.playerCamera(camera, player, options);
    }

    _resetCameraControllerStates() {
        this._mouseLookStates.clear();
        this._character._resetPlayerCameraStates();
    }

    mouseLook(pivot, options = {}) {
        let pivotReference = pivot;
        let resolvedOptions = options;

        if (!this._isMouseLookOptions(options)) {
            const firstTarget = this._resolveMouseLookTarget(pivotReference);
            const secondTarget = this._resolveMouseLookTarget(options);
            if (this._isMouseLookCameraTarget(firstTarget) && secondTarget && !this._isMouseLookCameraTarget(secondTarget)) {
                pivotReference = secondTarget;
            }
            resolvedOptions = this._isMouseLookOptions(arguments[2]) ? arguments[2] : {};
            if (!this._mouseLookCameraArgumentWarned) {
                this._mouseLookCameraArgumentWarned = true;
                console.warn('[EDGE] mouseLook() rotates only its root target. Camera arguments are ignored; use mouseLook(root, options).');
            }
        }

        const pivotObject = this._resolveMouseLookTarget(pivotReference);
        if (!pivotObject) return null;

        const settings = resolvedOptions && typeof resolvedOptions === 'object' ? resolvedOptions : {};
        const controlId = String(settings.controlId || '').trim();
        const stateKey = controlId || this._getMouseLookTargetId(pivotObject);
        let stateData = this._mouseLookStates.get(stateKey);
        if (!stateData) {
            stateData = {};
            this._mouseLookStates.set(stateKey, stateData);
        }

        const pendingAngle = stateData._pendingMouseLookAngle;
        const appliedSettings = Array.isArray(pendingAngle)
            ? { ...settings, _setAngle: pendingAngle }
            : settings;
        const result = this._inputNodeExecution.applyMouseLook(
            pivotObject,
            null,
            appliedSettings,
            stateData,
            THREE
        );
        delete stateData._pendingMouseLookAngle;
        return result;
    }

    setMouseLookAngle(pivot, angle = null, controlId = '') {
        const pivotObject = this._resolveMouseLookTarget(pivot);
        if (!pivotObject) return false;

        const requestedControlId = String(controlId || '').trim();
        const stateKey = requestedControlId || this._getMouseLookTargetId(pivotObject);
        if (angle == null) {
            this._mouseLookStates.delete(stateKey);
            return true;
        }

        const isSequence = Array.isArray(angle);
        const angleValues = angle && typeof angle === 'object'
            ? [
                Number(isSequence ? angle[0] : angle.x),
                Number(isSequence ? angle[1] : angle.y),
                Number(isSequence ? angle[2] : angle.z)
            ]
            : [];
        if (angleValues.length !== 3 || angleValues.some((value) => !Number.isFinite(value))) {
            console.warn('[EDGE] setMouseLookAngle() expects angle as [pitch, yaw, roll] or { x, y, z }, in degrees.');
            return false;
        }

        let stateData = this._mouseLookStates.get(stateKey);
        if (!stateData || typeof stateData !== 'object') {
            stateData = {};
            this._mouseLookStates.set(stateKey, stateData);
        }
        stateData._pendingMouseLookAngle = angleValues;

        const mesh = pivotObject.mesh || pivotObject;
        if (mesh?.rotation) {
            const degreesToRadians = Math.PI / 180;
            mesh.rotation.order = 'YXZ';
            mesh.rotation.x = angleValues[0] * degreesToRadians;
            mesh.rotation.y = angleValues[1] * degreesToRadians;
            mesh.rotation.z = angleValues[2] * degreesToRadians;
            if (typeof mesh.updateMatrixWorld === 'function') mesh.updateMatrixWorld(true);
        }
        return true;
    }

    _resolveMouseLookTarget(reference) {
        if (reference == null) return null;
        const resolved = this._objects.getObject(reference);
        if (resolved) return resolved;
        return typeof reference === 'object' ? reference : null;
    }

    _getMouseLookTargetId(target) {
        if (!target) return 'none';
        return String(target.uuid || target.name || target.mesh?.uuid || target.mesh?.name || 'target');
    }

    _isMouseLookCameraTarget(target) {
        if (!target) return false;
        if (target.isCamera || target.cameraComponent?.isCamera || target.mesh?.isCamera) return true;
        return String(target.type || '').trim().toLowerCase() === 'camera';
    }

    _isMouseLookOptions(value) {
        if (!value || typeof value !== 'object') return false;
        if (value.mesh || value.cameraComponent || value.isObject3D || value.isBone || value.isCamera) return false;
        return true;
    }

    saveGame(fileName = 'savegame', slot = 0, location = 'auto', directory = '') {
        [fileName, slot, location, directory] = resolveOrderedCallArguments(
            arguments,
            ['fileName', 'slot', 'location', 'directory'],
            ['savegame', 0, 'auto', '']
        );
        if (!this.engine || typeof this.engine.saveGame !== 'function') return Promise.resolve(null);
        return this.engine.saveGame(fileName, slot, location, directory);
    }

    loadGame(fileName = 'savegame', slot = 0, location = 'auto', directory = '') {
        [fileName, slot, location, directory] = resolveOrderedCallArguments(
            arguments,
            ['fileName', 'slot', 'location', 'directory'],
            ['savegame', 0, 'auto', '']
        );
        if (!this.engine || typeof this.engine.loadGame !== 'function') return Promise.resolve(null);
        return this.engine.loadGame(fileName, slot, location, directory);
    }

    isGrounded(obj, distance = 0.1) {
        return this._objects.isGrounded(obj, distance);
    }

    getWidget(ref) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidget(ref) : null
        );
    }

    getInterface(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getInterface(ref) : null;
    }

    getInterfaceList(options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.getInterfaceList(options) : [];
    }

    getInterfaceCount(options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.getInterfaceCount(options) : 0;
    }

    isInterfaceVisible(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isInterfaceVisible(ref) : false;
    }

    setInterfaceVisible(ref, visible) {
        return this.engine.guiManager ? this.engine.guiManager.setInterfaceVisible(ref, visible) : false;
    }

    getWidgetList(interfaceRef = null, options = {}) {
        return this._prepareWidgetVariableAccessorList(
            this.engine.guiManager ? this.engine.guiManager.getWidgetList(interfaceRef, options) : []
        );
    }

    getWidgetCount(interfaceRef = null, options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetCount(interfaceRef, options) : 0;
    }

    getWidgetByIndex(interfaceRef, index = 0, options = {}) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidgetByIndex(interfaceRef, index, options) : null
        );
    }

    getWidgetByName(interfaceRef, name = '', options = {}) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidgetByName(interfaceRef, name, options) : null
        );
    }

    getWidgetsByType(type, interfaceRef = null, options = {}) {
        return this._prepareWidgetVariableAccessorList(
            this.engine.guiManager ? this.engine.guiManager.getWidgetsByType(type, interfaceRef, options) : []
        );
    }

    getWidgetType(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetType(ref) : '';
    }

    isWidgetType(ref, type) {
        return this.engine.guiManager ? this.engine.guiManager.isWidgetType(ref, type) : false;
    }

    _findWidgetVariable(ref, variableName = '') {
        const manager = this.engine?.guiManager;
        const directWidget = ref && typeof ref === 'object' && ref._widget
            ? ref._widget
            : null;
        const target = !directWidget && manager && typeof manager.resolveWidgetHierarchyTarget === 'function'
            ? manager.resolveWidgetHierarchyTarget(ref)
            : null;
        const widget = directWidget || target?.widget || null;
        const name = String(variableName == null ? '' : variableName).trim();
        const variables = Array.isArray(widget?.vars) ? widget.vars : [];
        let variable = null;
        if (widget && name) {
            const buildIndex = () => {
                const record = {
                    source: variables,
                    length: variables.length,
                    index: new Map(variables
                        .map((entry) => [String(entry?.name || '').trim(), entry])
                        .filter(([entryName]) => !!entryName))
                };
                this._widgetVariableIndexes.set(widget, record);
                return record;
            };
            let cached = this._widgetVariableIndexes.get(widget);
            if (!cached || cached.source !== variables || cached.length !== variables.length) {
                cached = buildIndex();
            }
            variable = cached.index.get(name) || null;
            if (!variable || String(variable.name || '').trim() !== name) {
                cached = buildIndex();
                variable = cached.index.get(name) || null;
            }
        }
        return { widget, variable, variables };
    }

    _prepareWidgetVariableAccessors(widgetRef) {
        if (!widgetRef || typeof widgetRef !== 'object') return widgetRef || null;
        const widget = widgetRef._widget || this._findWidgetVariable(widgetRef).widget;
        if (widget) {
            // Hierarchy access through a widget property must return the same
            // script-ready references as the explicit gui hierarchy methods.
            // GUIManager keeps these properties configurable so this layer can
            // add Inspector-variable accessors to parents and children too.
            Object.defineProperties(widgetRef, {
                parent: {
                    configurable: true,
                    enumerable: true,
                    get: () => this.gui.getWidgetParent(widget)
                },
                children: {
                    configurable: true,
                    enumerable: true,
                    get: () => this.gui.getWidgetChildList(widget)
                }
            });
        }
        const variables = Array.isArray(widget?.vars) ? widget.vars : [];
        variables.forEach((entry) => {
            const variableName = String(entry?.name || '').trim();
            if (!variableName || variableName in widgetRef) return;
            const getter = () => this.gui.getWidgetVariable(widget, variableName, undefined);
            getter.__edgeWidgetVariableAccessor = true;
            Object.defineProperty(widgetRef, variableName, {
                configurable: true,
                enumerable: false,
                get: getter,
                set: (value) => {
                    this.gui.setWidgetVariable(widget, variableName, value);
                }
            });
        });
        return widgetRef;
    }

    _prepareWidgetVariableAccessorList(widgetRefs) {
        return Array.isArray(widgetRefs)
            ? widgetRefs.map((widgetRef) => this._prepareWidgetVariableAccessors(widgetRef)).filter(Boolean)
            : [];
    }

    getWidgetVariable(ref, variableName, fallback = null) {
        const { widget, variable } = this._findWidgetVariable(ref, variableName);
        if (!widget || !variable) return fallback;
        const runner = this.engine?.logicRunner;
        if (runner && typeof runner._registerVariableValueOwner === 'function') {
            runner._registerVariableValueOwner(variable.value, {
                scope: 'object',
                varName: String(variable.name || variableName || '').trim(),
                variable,
                target: widget
            });
        }
        variable.value = this._preparePythonVariableValue(variable.value, variable.type);
        return variable.value;
    }

    setWidgetVariable(ref, variableName, value) {
        const { widget, variable } = this._findWidgetVariable(ref, variableName);
        if (!widget || !variable) return false;
        const runner = this.engine?.logicRunner;
        if (runner && typeof runner._applyLogicVariableOperation === 'function') {
            return !!runner._applyLogicVariableOperation(variable, value, 'Assign', {
                scope: 'object',
                varName: String(variable.name || variableName || '').trim(),
                variable,
                target: widget,
                objectName: String(widget.logicName || widget.name || widget.id || 'GUI Widget')
            });
        }
        variable.value = runner && typeof runner._coerceLogicVariableValue === 'function'
            ? runner._coerceLogicVariableValue(variable.type, value)
            : value;
        return true;
    }

    hasWidgetVariable(ref, variableName) {
        return !!this._findWidgetVariable(ref, variableName).variable;
    }

    getWidgetVariableNames(ref) {
        return this._findWidgetVariable(ref).variables
            .map((entry) => String(entry && entry.name || '').trim())
            .filter(Boolean);
    }

    getWidgetParent(ref) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidgetParent(ref) : null
        );
    }

    getWidgetChildCount(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetChildCount(ref) : 0;
    }

    getWidgetChildByIndex(ref, index) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidgetChildByIndex(ref, index) : null
        );
    }

    getWidgetChildByName(ref, name) {
        return this._prepareWidgetVariableAccessors(
            this.engine.guiManager ? this.engine.guiManager.getWidgetChildByName(ref, name) : null
        );
    }

    getWidgetChildList(ref) {
        return this._prepareWidgetVariableAccessorList(
            this.engine.guiManager ? this.engine.guiManager.getWidgetChildList(ref) : []
        );
    }

    getWidgetRect(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetRect(ref) : { x: 0, y: 0, width: 0, height: 0 };
    }

    getWidgetScreenRect(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetScreenRect(ref) : { x: 0, y: 0, width: 0, height: 0 };
    }

    getWidgetChildRect(ref, childRefOrIndex = 0, relativeToRef = null, options = {}) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetChildRect(ref, childRefOrIndex, relativeToRef, options || {})
            : null;
    }

    getWidgetChildRects(ref, relativeToRef = null, options = {}) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetChildRects(ref, relativeToRef, options || {})
            : [];
    }

    getPanelChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getPanelChildRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    getGridLayoutChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutChildRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    selectionIndicator(indicatorRef, selectedRef = null, reveal = false, scrollParent = null) {
        return this.engine.guiManager
            ? this.engine.guiManager.selectionIndicator(indicatorRef, selectedRef, reveal, scrollParent)
            : false;
    }

    getTabsPageRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getTabsPageRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    getDropdownOptionRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.engine.guiManager ? this.engine.guiManager.getDropdownOptionRect(ref, childRefOrIndex, relativeToRef) : null;
    }

    guiScreenToLocalPoint(x = 0, y = 0) {
        return this.engine.guiManager ? this.engine.guiManager.guiScreenToLocalPoint(x, y) : { x: Number(x) || 0, y: Number(y) || 0 };
    }

    guiLocalToScreenPoint(x = 0, y = 0) {
        return this.engine.guiManager ? this.engine.guiManager.guiLocalToScreenPoint(x, y) : { x: Number(x) || 0, y: Number(y) || 0 };
    }

    scrollWidgetToChild(ref, childRef, options) {
        return this.engine.guiManager ? this.engine.guiManager.scrollWidgetToChild(ref, childRef, options || {}) : false;
    }

    scrollWidgetBy(ref, dx = 0, dy = 0, options) {
        return this.engine.guiManager ? this.engine.guiManager.scrollWidgetBy(ref, dx, dy, options || {}) : false;
    }

    getWidgetScroll(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetScroll(ref) : { x: 0, y: 0, maxX: 0, maxY: 0, percentX: 0, percentY: 0 };
    }

    setWidgetScroll(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetScroll(ref, options || {}) : false;
    }

    getVisibleChildRange(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getVisibleChildRange(ref) : { start: -1, end: -1, count: 0, visible: [] };
    }

    createWidget(options) {
        return this.engine.guiManager ? this.engine.guiManager.createWidgetRuntime(options || {}) : null;
    }

    createWidgetFromPrefab(prefabRef, parentRef = null, idPrefix = '', interfaceRef = null) {
        const created = this.engine.guiManager
            ? this.engine.guiManager.instantiateWidgetPrefabRuntime(prefabRef, {
                parentRef,
                idPrefix,
                interfaceRef
            })
            : null;
        return this._prepareWidgetVariableAccessors(created?.root || null);
    }

    cloneWidget(ref, options) {
        const created = this.engine.guiManager ? this.engine.guiManager.cloneWidgetRuntime(ref, options || {}) : null;
        return this._prepareWidgetVariableAccessors(created?.root || null);
    }

    destroyWidget(ref) {
        return this.engine.guiManager ? this.engine.guiManager.destroyWidgetRuntime(ref) : false;
    }

    clearWidgetChildren(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.clearWidgetChildrenRuntime(ref, options || {}) : 0;
    }

    setWidgetParent(ref, parentRef) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetParentRuntime(ref, parentRef || null) : false;
    }

    getWidgetSiblingIndex(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetSiblingIndex(ref) : -1;
    }

    setWidgetSiblingIndex(ref, index) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetSiblingIndexRuntime(ref, index) : false;
    }

    setGridLayoutSettings(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setGridLayoutSettingsRuntime(ref, options || {}) : false;
    }

    refreshWidgetLayout(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.refreshWidgetLayoutRuntime(ref) : false;
    }

    setWidgetData(ref, key, value) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetRuntimeData(ref, key, value) : false;
    }

    getWidgetData(ref, key, fallback = null) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetRuntimeData(ref, key, fallback) : fallback;
    }

    clearWidgetData(ref, key = '') {
        return this.engine.guiManager ? this.engine.guiManager.clearWidgetRuntimeData(ref, key) : false;
    }

    bindWidgetField(ref, sourceKey, targetField) {
        return this.engine.guiManager ? this.engine.guiManager.bindWidgetField(ref, sourceKey, targetField) : false;
    }

    applyDataToWidget(ref, data) {
        return this.engine.guiManager ? this.engine.guiManager.applyDataToWidget(ref, data || {}) : false;
    }

    getWidgetAppearance(ref, propertyPath, fallback = null) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetAppearance(ref, propertyPath, fallback)
            : fallback;
    }

    setWidgetAppearance(ref, propertyPath, value) {
        return this.engine.guiManager
            ? this.engine.guiManager.setWidgetAppearance(ref, propertyPath, value)
            : false;
    }

    getWidgetTextureLayers(ref, propertyPath = 'backgroundColor') {
        return this.engine.guiManager
            ? this.engine.guiManager.createWidgetTextureLayerCollectionRef(ref, propertyPath)
            : null;
    }

    setWidgetTextureLayers(ref, propertyPath, layers) {
        return this.engine.guiManager
            ? this.engine.guiManager.setWidgetTextureLayers(ref, propertyPath, layers)
            : false;
    }

    getWidgetTextureLayerProperty(ref, propertyPath, layerIndex, propertyName, fallback = null) {
        return this.engine.guiManager
            ? this.engine.guiManager.getWidgetTextureLayerProperty(ref, propertyPath, layerIndex, propertyName, fallback)
            : fallback;
    }

    setWidgetTextureLayerProperty(ref, propertyPath, layerIndex, propertyName, value) {
        const normalizedProperty = String(propertyName || '').trim().toLowerCase();
        const nextValue = normalizedProperty === 'texturepath' && typeof this.engine?.normalizeTextureAssetPath === 'function'
            ? this.engine.normalizeTextureAssetPath(value)
            : value;
        return this.engine.guiManager
            ? this.engine.guiManager.setWidgetTextureLayerProperty(ref, propertyPath, layerIndex, propertyName, nextValue)
            : false;
    }

    addWidgetTextureLayer(ref, propertyPath, layer = {}) {
        return this.engine.guiManager
            ? this.engine.guiManager.addWidgetTextureLayer(ref, propertyPath, layer)
            : null;
    }

    removeWidgetTextureLayer(ref, propertyPath, layerIndex = 0) {
        return this.engine.guiManager
            ? this.engine.guiManager.removeWidgetTextureLayer(ref, propertyPath, layerIndex)
            : false;
    }

    setWidgetStyleState(ref, state) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetStyleState(ref, state) : false;
    }

    setWidgetColor(ref, field, color) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetColor(ref, field, color) : false;
    }

    setWidgetOpacity(ref, opacity) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetValue(ref, 'Opacity', opacity) : false;
    }

    setSpriteWidgetTint(ref, color) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetTint(ref, color) : false;
    }

    setWidgetClass(ref, className) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetClass(ref, className) : false;
    }

    animateWidget(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.animateWidgetRuntime(ref, options || {}) : false;
    }

    setFocusedWidget(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusedWidget(ref, options || {}) : false;
    }

    getFocusedWidget() {
        return this.engine.guiManager ? this.engine.guiManager.getFocusedWidget() : null;
    }

    clearGuiFocus() {
        return this.engine.guiManager ? this.engine.guiManager.clearGuiFocus() : false;
    }

    setDefaultFocus(ref) {
        return this.engine.guiManager ? this.engine.guiManager.setDefaultFocus(ref) : false;
    }

    setFocusNavigation(ref, options) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusNavigation(ref, options || {}) : false;
    }

    setFocusScope(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.setFocusScope(ref) : false;
    }

    getFocusScope() {
        return this.engine.guiManager ? this.engine.guiManager.getFocusScope() : null;
    }

    isWidgetFocused(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isWidgetFocused(ref) : false;
    }

    widgetEvent(ref, state = 'click') {
        return this.engine.guiManager ? this.engine.guiManager.hasWidgetEvent(ref, state) : false;
    }

    widgetClicked(ref, state = 'click') {
        return this.widgetEvent(ref, state);
    }

    widgetReleased(ref) {
        return this.widgetEvent(ref, 'released');
    }

    widgetHeld(ref) {
        return this.widgetEvent(ref, 'hold');
    }

    isWidgetPressed(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isWidgetPressed(ref) : false;
    }

    isWidgetHovered(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isWidgetHovered(ref) : false;
    }

    getLastWidgetEvent(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.getLastWidgetEvent(ref) : null;
    }

    getFocusNeighbor(direction, options) {
        return this.engine.guiManager ? this.engine.guiManager.getFocusNeighbor(direction, options || {}) : null;
    }

    moveGuiFocus(direction, options) {
        return this.engine.guiManager ? this.engine.guiManager.moveGuiFocus(direction, options || {}) : null;
    }

    activateFocusedWidget(state = 'submit') {
        return this.engine.guiManager ? this.engine.guiManager.activateFocusedWidget(state) : false;
    }

    setInputContext(name = 'default') {
        return this.engine.guiManager ? this.engine.guiManager.setInputContext(name) : false;
    }

    getInputContext() {
        return this.engine.guiManager ? this.engine.guiManager.getInputContext() : 'default';
    }

    pushUiContext(name) {
        return this.engine.guiManager ? this.engine.guiManager.pushUiContext(name) : false;
    }

    popUiContext(expectedName = '') {
        return this.engine.guiManager ? this.engine.guiManager.popUiContext(expectedName) : '';
    }

    getActiveUiContext() {
        return this.engine.guiManager ? this.engine.guiManager.getActiveUiContext() : '';
    }

    lockWidgetGroup(ref = null) {
        return this.engine.guiManager ? this.engine.guiManager.lockWidgetGroup(ref) : false;
    }

    setWidgetText(ref, text) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetText(ref, text) : false;
    }

    getWidgetText(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetText(ref) : '';
    }

    focusTextInput(ref, selectAll = false) {
        return this.engine.guiManager ? this.engine.guiManager.focusTextInput(ref, selectAll) : false;
    }

    blurTextInput(ref) {
        return this.engine.guiManager ? this.engine.guiManager.blurTextInput(ref) : false;
    }

    clearTextInput(ref) {
        return this.engine.guiManager ? this.engine.guiManager.clearTextInput(ref) : false;
    }

    isTextInputFocused(ref) {
        return this.engine.guiManager ? this.engine.guiManager.isTextInputFocused(ref) : false;
    }

    getWidgetValue(ref, valueType) {
        return this.engine.guiManager ? this.engine.guiManager.getWidgetValue(ref, valueType) : 0;
    }

    setWidgetValue(ref, valueType, value) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetValue(ref, valueType, value) : false;
    }

    setWidgetVisible(ref, visible) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetVisible(ref, visible) : false;
    }

    setWidgetEnabled(ref, enabled) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetEnabled(ref, enabled) : false;
    }

    setWidgetInteractive(ref, interactive) {
        return this.engine.guiManager ? this.engine.guiManager.setWidgetInteractive(ref, interactive) : false;
    }

    getSwitchWidgetValue(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getSwitchWidgetValue(ref) : false;
    }

    setSwitchWidgetValue(ref, checked) {
        return this.engine.guiManager ? this.engine.guiManager.setSwitchWidgetValue(ref, checked) : false;
    }

    getSliderWidgetPercent(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getSliderWidgetPercent(ref) : 0;
    }

    setSliderWidgetPercent(ref, percent) {
        return this.engine.guiManager ? this.engine.guiManager.setSliderWidgetPercent(ref, percent) : false;
    }

    getDirectionalPadState(ref) {
        return this.engine.guiManager
            ? this.engine.guiManager.getDirectionalPadState(ref)
            : { x: 0, y: 0, magnitude: 0, pressed: false };
    }

    getDirectionalPadX(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getDirectionalPadX(ref) : 0;
    }

    getDirectionalPadY(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getDirectionalPadY(ref) : 0;
    }

    getGesturePadState(ref) {
        return this.engine.guiManager
            ? this.engine.guiManager.getGesturePadState(ref)
            : {
                active: false,
                touchCount: 0,
                dragX: 0,
                dragY: 0,
                panX: 0,
                panY: 0,
                zoom: 0,
                rotation: 0
            };
    }

    getGesturePadDragX(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadDragX(ref) : 0;
    }

    getGesturePadDragY(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadDragY(ref) : 0;
    }

    getGesturePadPanX(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadPanX(ref) : 0;
    }

    getGesturePadPanY(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadPanY(ref) : 0;
    }

    getGesturePadZoom(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadZoom(ref) : 0;
    }

    getGesturePadRotation(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGesturePadRotation(ref) : 0;
    }

    getGridLayoutWidgetChildCount(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildCount(ref) : 0;
    }

    getGridLayoutWidgetChildByIndex(ref, index) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildByIndex(ref, index) : null;
    }

    getGridLayoutWidgetChildByName(ref, name) {
        return this.engine.guiManager ? this.engine.guiManager.getGridLayoutWidgetChildByName(ref, name) : null;
    }

    set3DViewerWidgetModel(ref, modelPath) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetModel(ref, modelPath) : false;
    }

    set3DViewerWidgetSceneObject(ref, objectReference) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetSceneObject(ref, objectReference) : false;
    }

    set3DViewerWidgetAnimation(ref, actionPath = '', options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetAnimation(ref, actionPath, options) : false;
    }

    set3DViewerWidgetAnimationSpeed(ref, speed = 1) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetAnimationSpeed(ref, speed) : false;
    }

    set3DViewerWidgetLoop(ref, loop = true) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetLoop(ref, loop) : false;
    }

    set3DViewerWidgetPlayback(ref, isPlaying = true) {
        return this.engine.guiManager ? this.engine.guiManager.set3DViewerWidgetPlayback(ref, isPlaying) : false;
    }

    setSpriteWidgetAnimation(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetActiveAnimation(ref, animationName) : false;
    }

    setSpriteWidgetTexture(ref, texturePath) {
        const normalizedPath = typeof this.engine?.normalizeTextureAssetPath === 'function'
            ? this.engine.normalizeTextureAssetPath(texturePath)
            : texturePath;
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetTexture(ref, normalizedPath) : false;
    }

    setSpriteWidgetSimpleTexture(ref, texturePath) {
        const normalizedPath = typeof this.engine?.normalizeTextureAssetPath === 'function'
            ? this.engine.normalizeTextureAssetPath(texturePath)
            : texturePath;
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetSimpleTexture(ref, normalizedPath) : false;
    }

    setSpriteWidgetFrameRange(ref, animationName, startFrame, endFrame) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationFrameRange(ref, animationName, startFrame, endFrame) : false;
    }

    setSpriteWidgetAnimationFps(ref, animationName, fps) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationFps(ref, animationName, fps) : false;
    }

    setSpriteWidgetLoop(ref, animationName, loop) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationLoop(ref, animationName, loop) : false;
    }

    setSpriteWidgetFlip(ref, flipX, flipY) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetFlip(ref, flipX, flipY) : false;
    }

    getSpriteWidgetCurrentFrame(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.getSpriteWidgetCurrentFrame(ref, animationName) : 0;
    }

    setSpriteWidgetFrame(ref, frame, options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetFrame(ref, frame, options) : false;
    }

    stopSpriteWidgetAnimation(ref, animationName) {
        return this.engine.guiManager ? this.engine.guiManager.stopSpriteWidgetAnimation(ref, animationName) : false;
    }

    setSpriteWidgetPlayback(ref, isPlaying, options = {}) {
        return this.engine.guiManager ? this.engine.guiManager.setSpriteWidgetAnimationPlayback(ref, isPlaying, options) : false;
    }

    getProgressBarWidgetPercent(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getProgressBarWidgetPercent(ref) : 0;
    }

    setProgressBarWidgetPercent(ref, percent) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetPercent(ref, percent) : false;
    }

    getProgressBarWidgetFillEnd(ref) {
        return this.engine.guiManager ? this.engine.guiManager.getProgressBarWidgetFillEnd(ref) : { x: 0, y: 0 };
    }

    setProgressBarWidgetMin(ref, minValue) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetMin(ref, minValue) : false;
    }

    setProgressBarWidgetMax(ref, maxValue) {
        return this.engine.guiManager ? this.engine.guiManager.setProgressBarWidgetMax(ref, maxValue) : false;
    }

    setInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setInterface === 'function') {
            return manager.setInterface(ref);
        }
        return false;
    }

    addInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.addInterface === 'function') {
            return manager.addInterface(ref);
        }
        return false;
    }

    removeInterface(ref) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.removeInterface === 'function') {
            return manager.removeInterface(ref);
        }
        return false;
    }

    setCursorVisible(visible) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursorVisible === 'function') {
            return manager.setCursorVisible(!!visible);
        }

        const isVisible = !!visible;
        const cursorStyle = isVisible ? '' : 'none';
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;

        if (canvas?.style) {
            canvas.style.cursor = cursorStyle;
        }

        if (typeof document !== 'undefined' && document.body?.style) {
            document.body.style.cursor = cursorStyle;
        }

        return true;
    }

    setCursor(texturePath) {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursor === 'function') {
            return manager.setCursor(texturePath);
        }
        return false;
    }

    setMousePosition(x, y) {
        const nx = Number(x);
        const ny = Number(y);
        const safeX = Number.isFinite(nx) ? nx : 0;
        const safeY = Number.isFinite(ny) ? ny : 0;

        const manager = this.engine?.guiManager;
        if (manager && typeof manager.setCursorPosition === 'function') {
            return manager.setCursorPosition(safeX, safeY);
        }

        const input = this.engine?.input;
        if (!input || !input.mouse) return false;

        input.mouse.x = safeX;
        input.mouse.y = safeY;
        return true;
    }

    getMousePosition() {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.getCursorPosition === 'function') {
            return manager.getCursorPosition();
        }

        const input = this.engine?.input;
        if (!input || !input.mouse) return { x: 0, y: 0 };

        return {
            x: Number(input.mouse.x) || 0,
            y: Number(input.mouse.y) || 0
        };
    }

    _isRunLogicGlobalTarget(targetOrScope) {
        if (targetOrScope === null || targetOrScope === undefined) return true;
        if (typeof targetOrScope !== 'string') return false;

        const scope = targetOrScope.trim().toLowerCase();
        return scope === '' || scope === 'global';
    }

    _resolveRunLogicTarget(targetOrScope) {
        if (!targetOrScope) return null;
        if (typeof targetOrScope === 'string') return this.getObject(targetOrScope);
        return targetOrScope;
    }

    _runCurrentGlobalLogic(options = {}) {
        const runner = this.engine?.logicRunner;
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const globalHost = this.engine?.globalLogicHost || null;
        const logicData = runtimeScript?.instance?._json || null;

        if (!runner || !runtimeScript || !globalHost || !logicData) return false;

        runner.execute(globalHost, logicData, 'start', {
            ...(options.context && typeof options.context === 'object' ? options.context : {}),
            script: runtimeScript,
            invokedByApi: 'logic.runLogic'
        });
        return true;
    }

    _runLogicAssetOnTarget(target, logicName, options = {}) {
        const runner = this.engine?.logicRunner;
        if (!runner || !target || !logicName || typeof runner._runLogicAssetFromNode !== 'function') return false;

        return !!runner._runLogicAssetFromNode({
            nodeId: options.nodeId || 'api-run-logic',
            logicPath: logicName,
            target,
            context: {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                invokedByApi: 'logic.runLogic'
            }
        });
    }

    _runFirstLogicFromObject(target, options = {}) {
        const scripts = Array.isArray(target?.scripts) ? target.scripts : [];
        const script = scripts.find((entry) => (
            entry
            && entry.enabled !== false
            && String(entry.path || '').trim().toLowerCase().endsWith('.logic')
        ));

        if (!script) return false;

        const logicData = script.instance?._json || null;
        if (logicData) {
            this.engine.logicRunner.execute(target, logicData, 'start', {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                script,
                invokedByApi: 'logic.runLogic'
            });
            return true;
        }

        return this._runLogicAssetOnTarget(target, script.path, options);
    }

    _normalizeLogicPath(value) {
        return String(value == null ? '' : value).trim().replace(/\\/g, '/');
    }

    _buildLogicPathCandidates(value) {
        const candidates = new Set();
        const normalized = this._normalizeLogicPath(value).toLowerCase().replace(/\/+$/, '');
        if (!normalized) return candidates;
        candidates.add(normalized);
        candidates.add(normalized.replace(/^\/+/, ''));
        const parts = normalized.split('/').filter(Boolean);
        if (parts.length > 0) {
            const fileName = parts[parts.length - 1];
            candidates.add(fileName);
            if (fileName.endsWith('.logic')) candidates.add(fileName.slice(0, -6));
        }
        return candidates;
    }

    _logicPathMatches(leftPath, rightPath) {
        const left = this._buildLogicPathCandidates(leftPath);
        const right = this._buildLogicPathCandidates(rightPath);
        if (!left.size || !right.size) return false;
        for (const entry of left) {
            if (right.has(entry)) return true;
        }
        return false;
    }

    _resolveLogicStateByNameOrId(states, targetState) {
        const safeStates = Array.isArray(states) ? states : [];
        const rawState = String(targetState == null ? '' : targetState).trim();
        if (!rawState) return null;
        const lowerState = rawState.toLowerCase();
        return safeStates.find((state) => {
            if (!state) return false;
            const safeName = String(state.name == null ? '' : state.name).trim();
            const safeId = String(state.id == null ? '' : state.id).trim();
            return (safeName && safeName.toLowerCase() === lowerState)
                || (safeId && safeId.toLowerCase() === lowerState);
        }) || null;
    }

    _resolveLogicStateDisplayById(states, activeStateId) {
        const safeStates = Array.isArray(states) ? states : [];
        const safeId = String(activeStateId == null ? '' : activeStateId).trim();
        if (!safeId) return '';
        const state = safeStates.find((entry) => entry && String(entry.id || '').trim() === safeId) || null;
        return state ? (String(state.name || '').trim() || safeId) : safeId;
    }

    _findLogicScript(targetObject, logicHint = '') {
        if (!targetObject || !Array.isArray(targetObject.scripts)) return null;
        const scripts = targetObject.scripts.filter((entry) => {
            const path = String(entry && entry.path ? entry.path : '').trim().toLowerCase();
            return !!path && path.endsWith('.logic');
        });
        if (scripts.length === 0) return null;

        const safeHint = String(logicHint == null ? '' : logicHint).trim();
        if (!safeHint) return scripts[0];

        return scripts.find((entry) => this._logicPathMatches(entry.path, safeHint)) || scripts[0];
    }

    setLogicState(targetReference, stateName, logicPath = '') {
        if (!this.engine?.logicRunner || !stateName) return false;
        if (this._isRunLogicGlobalTarget(targetReference)) {
            return this.setGlobalLogicState(stateName);
        }

        const target = this._resolveRunLogicTarget(targetReference);
        const script = this._findLogicScript(target, logicPath);
        const logicData = script && script.instance ? script.instance._json : null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const state = this._resolveLogicStateByNameOrId(states, stateName);
        if (!target || !script || !logicData || !state) return false;

        if (typeof this.engine.logicRunner._setRuntimeScriptActiveState === 'function') {
            this.engine.logicRunner._setRuntimeScriptActiveState(script, state.id, {
                objectName: target && target.name ? String(target.name) : '',
                object: target
            });
        } else {
            if (!script.state || typeof script.state !== 'object') script.state = {};
            script.state.activeStateId = state.id;
        }

        this.engine.logicRunner.execute(target, logicData, 'start', { script });
        return true;
    }

    getLogicState(targetReference, logicPath = '') {
        const target = this._resolveRunLogicTarget(targetReference);
        const script = this._findLogicScript(target, logicPath);
        const logicData = script && script.instance ? script.instance._json : null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const activeStateId = script && script.state ? script.state.activeStateId : '';
        return this._resolveLogicStateDisplayById(states, activeStateId);
    }

    setGlobalLogicState(stateName) {
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const logicData = runtimeScript?.instance?._json || null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const state = this._resolveLogicStateByNameOrId(states, stateName);
        if (!this.engine?.logicRunner || !runtimeScript || !logicData || !state) return false;

        if (typeof this.engine.logicRunner._setGlobalLogicActiveState === 'function') {
            this.engine.logicRunner._setGlobalLogicActiveState(state.id);
        } else {
            if (!runtimeScript.state || typeof runtimeScript.state !== 'object') runtimeScript.state = {};
            runtimeScript.state.activeStateId = state.id;
        }

        this.engine.logicRunner.execute(this.engine.globalLogicHost, logicData, 'start', { script: runtimeScript });
        return true;
    }

    getGlobalLogicState() {
        const runtimeScript = this.engine?.globalLogicRuntime || null;
        const logicData = runtimeScript?.instance?._json || null;
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        const activeStateId = runtimeScript && runtimeScript.state ? runtimeScript.state.activeStateId : '';
        return this._resolveLogicStateDisplayById(states, activeStateId);
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(LogicAPI.prototype, {
    signatures: {
        setCamera: ['target'],
        sendMessage: ['messageName', 'content', ['target', 'targets', 'targetReference']],
        receiveMessage: ['messageName', 'content', ['sender', 'object', 'senderReference']],
        loadDatabase: ['databasePath', 'forceReload'],
        loadPrefab: ['prefabPath', 'forceReload'],
        mouseLook: [['root', 'pivot'], 'options'],
        setMouseLookAngle: [['root', 'pivot'], 'angle', 'controlId'],
        setLogicState: [['target', 'targetReference'], 'stateName', 'logicPath'],
        getLogicState: [['target', 'targetReference'], 'logicPath'],
        isMoving: ['target', 'threshold', 'axis'],
        setNormalizedScreenPosition: ['target', 'x', 'y']
    }
});








