const DEFAULT_MAX_FRAMES = 300;
const DEFAULT_WINDOW_FRAMES = 120;
const PROFILER_EVENT_NAME = 'edge-editor-profiler-updated';

function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now();
    }
    return Date.now();
}

function normalizeText(value, fallback = '') {
    const text = String(value == null ? '' : value).trim();
    return text || fallback;
}

function normalizePath(value) {
    return normalizeText(value).replace(/\\/g, '/');
}

function baseName(value) {
    const path = normalizePath(value);
    if (!path) return '';
    const parts = path.split('/').filter(Boolean);
    return parts[parts.length - 1] || path;
}

function finiteNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function percentile(values, ratio) {
    if (!Array.isArray(values) || values.length === 0) return 0;
    const sorted = values
        .map((value) => finiteNumber(value, 0))
        .sort((a, b) => a - b);
    const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1));
    return sorted[index];
}

function ownerName(owner) {
    return normalizeText(
        owner && (owner._debugName || owner.name),
        normalizeText(owner && owner.type, 'Runtime')
    );
}

function ownerId(owner) {
    return normalizeText(owner && (owner.uuid || owner.id), ownerName(owner));
}

function cleanNodeType(type) {
    return normalizeText(type, 'Unknown Node')
        .replace(/^EDGE-/i, '')
        .split('-')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function nodeDisplayName(node) {
    const explicit = normalizeText(
        node && (node.title || node.label || node.name || node.data?.title || node.data?.label || node.data?.name)
    );
    return explicit || cleanNodeType(node && node.type);
}

function scriptMetadata(gameObject, script, methodName) {
    const path = normalizePath(script && script.path);
    const selectedFunction = normalizeText(script && script.functionName);
    const method = selectedFunction || normalizeText(methodName, 'execute');
    const isLogicGraph = /\.logic$/i.test(path);
    const owner = ownerName(gameObject);
    const ownerKey = ownerId(gameObject);
    const widgetId = normalizeText(gameObject && gameObject._widgetId);
    const interfaceId = normalizeText(gameObject && gameObject._widgetInterfaceId);

    return {
        category: isLogicGraph ? 'Logic Graph' : 'Script',
        name: `${baseName(path) || 'Inline Script'} → ${method}()`,
        owner,
        path,
        detail: widgetId
            ? `Interface ${interfaceId || '—'} • Widget ${widgetId}`
            : normalizeText(gameObject && gameObject.type),
        identity: `${path}|${method}|${ownerKey}|${interfaceId}|${widgetId}`
    };
}

function contextMetadata(runtimeEntry) {
    const widget = runtimeEntry && runtimeEntry.widget;
    const widgetName = normalizeText(widget && (widget.logicName || widget.name || widget.id), normalizeText(runtimeEntry && runtimeEntry.widgetId, 'Widget'));
    const widgetId = normalizeText(runtimeEntry && runtimeEntry.widgetId, normalizeText(widget && widget.id));
    const interfaceId = normalizeText(runtimeEntry && runtimeEntry.interfaceId);
    const scriptPath = normalizePath(runtimeEntry && (runtimeEntry.scriptPath || runtimeEntry.script?.path));
    return {
        category: 'Engine',
        name: 'Build Widget Script Context',
        owner: widgetName,
        path: scriptPath,
        detail: `Interface ${interfaceId || '—'} • Widget ${widgetId || '—'}`,
        identity: `${interfaceId}|${widgetId}|${scriptPath}`
    };
}

function createWidgetRefMetadata(widget) {
    const name = normalizeText(widget && (widget.logicName || widget.name || widget.id), 'Widget');
    const id = normalizeText(widget && widget.id, name);
    return {
        category: 'GUI',
        name: 'Create Widget Reference',
        owner: name,
        detail: `Widget ${id}`,
        identity: id
    };
}

function logicNodeMetadata(runner, node) {
    const path = normalizePath(runner && runner.context?.script?.path);
    const owner = ownerName(runner && runner.gameObject);
    const stateId = normalizeText(runner && runner.context?.activeLogicStateId);
    const eventType = normalizeText(runner && runner.context?.eventType);
    const nodeId = normalizeText(node && node.id, 'unknown');
    const name = nodeDisplayName(node);
    return {
        category: 'Logic Node',
        name: `${name} (${nodeId})`,
        owner,
        path,
        detail: [stateId ? `State ${stateId}` : '', eventType ? `Event ${eventType}` : ''].filter(Boolean).join(' • '),
        identity: `${path}|${ownerId(runner && runner.gameObject)}|${stateId}|${nodeId}`
    };
}

function apiMetadata(api, name, args) {
    const firstArg = args && args.length > 0 ? args[0] : null;
    const activeOwner = api && api._activeScriptOwner ? api._activeScriptOwner : null;
    let detail = '';
    if (typeof firstArg === 'string' || typeof firstArg === 'number' || typeof firstArg === 'boolean') {
        detail = String(firstArg);
    } else if (firstArg && typeof firstArg === 'object') {
        detail = normalizeText(firstArg.name || firstArg.id || firstArg.uuid);
    }
    return {
        category: 'Engine API',
        name: `logic.${name}()`,
        owner: activeOwner ? ownerName(activeOwner) : 'Project Script',
        detail,
        identity: `${name}|${activeOwner ? ownerId(activeOwner) : 'project-script'}`
    };
}

function cloneEntry(entry) {
    return {
        key: entry.key,
        category: entry.category,
        name: entry.name,
        owner: entry.owner,
        path: entry.path,
        detail: entry.detail,
        calls: entry.calls,
        totalMs: entry.totalMs,
        selfMs: entry.selfMs,
        maxCallMs: entry.maxCallMs
    };
}

export class EditorRuntimeProfiler {
    constructor(engine, options = {}) {
        this.engine = engine || null;
        this.windowRef = options.windowRef || (typeof window !== 'undefined' ? window : null);
        this.maxFrames = Math.max(30, Math.floor(finiteNumber(options.maxFrames, DEFAULT_MAX_FRAMES)));
        this.now = typeof options.now === 'function' ? options.now : nowMs;
        this.enabled = false;
        this.installed = false;
        this.frames = [];
        this.currentFrame = null;
        this.spanStack = [];
        this.frameSerial = 0;
        this.lastPlayingState = false;
        this.lastPublishedAt = 0;
        this.dynamicRefreshCounter = 0;
        this.patchRecords = [];
        this.patchedMethods = new WeakMap();
    }

    install() {
        if (this.installed || !this.engine) return this;
        this.installed = true;

        this._wrapFrameMethod('update', 'Engine Update', true);
        this._wrapFrameMethod('render', 'Render Pipeline', false);
        this._wrapMeasuredMethod(this.engine, 'executeScript', (args) => scriptMetadata(args[0], args[1], args[2]));
        this._wrapMeasuredMethod(this.engine, '_buildWidgetLogicExecutionContext', (args) => contextMetadata(args[0]));
        this._patchStableTargets();
        this._refreshDynamicTargets(true);
        return this;
    }

    setEnabled(value) {
        const next = value === true;
        if (this.enabled === next) return this.enabled;
        this.enabled = next;
        this.spanStack.length = 0;
        this.currentFrame = null;
        this.lastPlayingState = !!(this.engine && this.engine.isPlaying);
        if (this.enabled) this._refreshDynamicTargets(true);
        this._publish(true);
        return this.enabled;
    }

    clear() {
        this.frames.length = 0;
        this.currentFrame = null;
        this.spanStack.length = 0;
        this.frameSerial = 0;
        this._publish(true);
    }

    dispose() {
        this.setEnabled(false);
        for (let index = this.patchRecords.length - 1; index >= 0; index -= 1) {
            const record = this.patchRecords[index];
            if (!record || !record.target) continue;
            if (record.hadOwn) record.target[record.methodName] = record.original;
            else delete record.target[record.methodName];
        }
        this.patchRecords.length = 0;
        this.patchedMethods = new WeakMap();
        this.installed = false;
    }

    _isCapturingFrame() {
        return this.enabled && !!this.currentFrame;
    }

    _beginFrame() {
        const playing = !!(this.engine && this.engine.isPlaying);
        if (!this.enabled || !playing) {
            this.lastPlayingState = playing;
            this.currentFrame = null;
            this.spanStack.length = 0;
            return false;
        }

        if (!this.lastPlayingState) this.clear();
        this.lastPlayingState = true;
        this.dynamicRefreshCounter += 1;
        if (this.dynamicRefreshCounter === 1 || this.dynamicRefreshCounter >= 30) {
            this.dynamicRefreshCounter = 0;
            this._refreshDynamicTargets(false);
        }

        this.currentFrame = {
            serial: ++this.frameSerial,
            startedAt: this.now(),
            durationMs: 0,
            entries: new Map(),
            engineStats: null
        };
        this.spanStack.length = 0;
        return true;
    }

    _finishFrame() {
        const frame = this.currentFrame;
        if (!frame) return;
        frame.durationMs = Math.max(0, this.now() - frame.startedAt);
        frame.engineStats = this._readEngineStats();
        frame.entries = Array.from(frame.entries.values()).map(cloneEntry);
        this.frames.push(frame);
        if (this.frames.length > this.maxFrames) {
            this.frames.splice(0, this.frames.length - this.maxFrames);
        }
        this.currentFrame = null;
        this.spanStack.length = 0;
        this._publish(false);
    }

    _readEngineStats() {
        const stats = this.engine && this.engine.stats ? this.engine.stats : {};
        const reportedFps = finiteNumber(this.engine && this.engine.fps);
        const deltaTime = finiteNumber(this.engine && this.engine.time?.deltaTime);
        return {
            physics: finiteNumber(stats.physics),
            logic: finiteNumber(stats.logic),
            scripts: finiteNumber(stats.scripts),
            animations: finiteNumber(stats.animations),
            render: finiteNumber(stats.render),
            fps: reportedFps > 0 ? reportedFps : (deltaTime > 0 ? 1 / deltaTime : 0)
        };
    }

    _beginSpan(metadata) {
        if (!this._isCapturingFrame() || !metadata) return null;
        const token = {
            metadata,
            startedAt: this.now(),
            childMs: 0,
            parent: this.spanStack.length > 0 ? this.spanStack[this.spanStack.length - 1] : null
        };
        this.spanStack.push(token);
        return token;
    }

    _endSpan(token) {
        if (!token || !this.currentFrame) return 0;
        const durationMs = Math.max(0, this.now() - token.startedAt);
        const selfMs = Math.max(0, durationMs - token.childMs);
        const top = this.spanStack[this.spanStack.length - 1];
        if (top === token) this.spanStack.pop();
        else {
            const index = this.spanStack.lastIndexOf(token);
            if (index >= 0) this.spanStack.splice(index, 1);
        }
        if (token.parent) token.parent.childMs += durationMs;

        const metadata = token.metadata;
        const key = [
            normalizeText(metadata.category, 'Other'),
            normalizeText(metadata.identity, metadata.name),
            normalizeText(metadata.owner),
            normalizePath(metadata.path)
        ].join('|');
        let entry = this.currentFrame.entries.get(key);
        if (!entry) {
            entry = {
                key,
                category: normalizeText(metadata.category, 'Other'),
                name: normalizeText(metadata.name, 'Unknown execution'),
                owner: normalizeText(metadata.owner),
                path: normalizePath(metadata.path),
                detail: normalizeText(metadata.detail),
                calls: 0,
                totalMs: 0,
                selfMs: 0,
                maxCallMs: 0
            };
            this.currentFrame.entries.set(key, entry);
        }
        entry.calls += 1;
        entry.totalMs += durationMs;
        entry.selfMs += selfMs;
        entry.maxCallMs = Math.max(entry.maxCallMs, durationMs);
        return durationMs;
    }

    _measure(metadata, callback, thisArg, args) {
        if (!this._isCapturingFrame()) return callback.apply(thisArg, args);
        const token = this._beginSpan(metadata);
        try {
            return callback.apply(thisArg, args);
        } finally {
            this._endSpan(token);
        }
    }

    _isMethodPatched(target, methodName) {
        const methods = this.patchedMethods.get(target);
        return !!(methods && methods.has(methodName));
    }

    _markMethodPatched(target, methodName) {
        let methods = this.patchedMethods.get(target);
        if (!methods) {
            methods = new Set();
            this.patchedMethods.set(target, methods);
        }
        methods.add(methodName);
    }

    _replaceMethod(target, methodName, wrapperFactory) {
        if (!target || this._isMethodPatched(target, methodName)) return false;
        const original = target[methodName];
        if (typeof original !== 'function') return false;
        const hadOwn = Object.prototype.hasOwnProperty.call(target, methodName);
        const wrapper = wrapperFactory(original);
        if (typeof wrapper !== 'function') return false;
        target[methodName] = wrapper;
        this._markMethodPatched(target, methodName);
        this.patchRecords.push({ target, methodName, original, hadOwn });
        return true;
    }

    _wrapMeasuredMethod(target, methodName, metadataFactory) {
        const profiler = this;
        return this._replaceMethod(target, methodName, (original) => function profiledEditorMethod(...args) {
            if (!profiler._isCapturingFrame()) return original.apply(this, args);
            let metadata = null;
            try {
                metadata = metadataFactory(args, this);
            } catch (_error) {
                metadata = { category: 'Other', name: methodName, identity: methodName };
            }
            return profiler._measure(metadata, original, this, args);
        });
    }

    _wrapFrameMethod(methodName, label, beginsFrame) {
        const profiler = this;
        this._replaceMethod(this.engine, methodName, (original) => function profiledFrameMethod(...args) {
            if (beginsFrame) profiler._beginFrame();
            if (!profiler._isCapturingFrame()) return original.apply(this, args);
            const metadata = {
                category: 'Frame Phase',
                name: label,
                owner: 'Engine',
                identity: methodName
            };
            try {
                return profiler._measure(metadata, original, this, args);
            } finally {
                if (!beginsFrame) profiler._finishFrame();
            }
        });
    }

    _patchStableTargets() {
        const engine = this.engine;
        const runner = engine && engine.logicRunner;
        if (runner) {
            this._wrapMeasuredMethod(runner, 'executeNode', (args) => logicNodeMetadata(runner, args[0]));
            this._wrapMeasuredMethod(runner, 'execute', (args) => {
                const gameObject = args[0];
                const context = args[3] || {};
                const script = context.script || runner.context?.script || null;
                const path = normalizePath(script && script.path);
                const eventType = normalizeText(args[2], 'execute');
                return {
                    category: 'Logic Graph',
                    name: `${baseName(path) || 'Logic Graph'} → ${eventType}`,
                    owner: ownerName(gameObject),
                    path,
                    detail: normalizeText(context.activeLogicStateId),
                    identity: `${path}|${ownerId(gameObject)}|${eventType}`
                };
            });
        }

        const logicApi = engine && engine.logic;
        if (logicApi) this._patchPublicApiMethods(logicApi);
    }

    _patchPublicApiMethods(api) {
        const names = new Set();
        let cursor = api;
        while (cursor && cursor !== Object.prototype) {
            Object.getOwnPropertyNames(cursor).forEach((name) => names.add(name));
            cursor = Object.getPrototypeOf(cursor);
        }
        names.forEach((name) => {
            if (name === 'constructor' || name.startsWith('_')) return;
            if (typeof api[name] !== 'function') return;
            this._wrapMeasuredMethod(api, name, (args) => apiMetadata(api, name, args));
        });
    }

    _refreshDynamicTargets(force) {
        const engine = this.engine;
        if (!engine) return;

        const gui = engine.guiManager;
        if (gui) {
            this._wrapMeasuredMethod(gui, 'createWidgetRef', (args) => createWidgetRefMetadata(args[0]));
            this._wrapMeasuredMethod(gui, 'update', () => ({
                category: 'GUI',
                name: 'GUI Runtime Update',
                owner: 'GUI Manager',
                identity: 'gui-update'
            }));
        }

        const physicsWorld = engine.physicsWorld;
        if (physicsWorld) {
            this._wrapMeasuredMethod(physicsWorld, 'step', () => ({
                category: 'Physics',
                name: 'Rapier World Step',
                owner: 'Physics World',
                identity: 'rapier-step'
            }));
        }

        const renderer = engine.renderer;
        if (renderer) {
            this._wrapMeasuredMethod(renderer, 'render', (args) => ({
                category: 'Render',
                name: 'WebGL Render Pass',
                owner: args[0] === engine.gizmoScene ? 'Editor Gizmos' : 'Game Scene',
                identity: args[0] === engine.gizmoScene ? 'gizmo-pass' : 'scene-pass'
            }));
        }

        if (!force && !Array.isArray(engine.gameObjects)) return;
        (engine.gameObjects || []).forEach((gameObject) => {
            if (!gameObject) return;
            const owner = ownerName(gameObject);
            const identity = ownerId(gameObject);
            if (gameObject.mixer) {
                this._wrapMeasuredMethod(gameObject.mixer, 'update', () => ({
                    category: 'Animation',
                    name: 'Animation Mixer Update',
                    owner,
                    identity
                }));
            }
            [
                ['updateParticleEmitter', 'Particles', 'Particle Emitter Update'],
                ['updateAudioPlayback', 'Audio', 'Audio Playback Update'],
                ['updateBonePhysics', 'Animation', 'Bone Physics Update']
            ].forEach(([methodName, category, name]) => {
                this._wrapMeasuredMethod(gameObject, methodName, () => ({
                    category,
                    name,
                    owner,
                    identity: `${identity}|${methodName}`
                }));
            });
        });
    }

    _publish(force) {
        const time = this.now();
        if (!force && time - this.lastPublishedAt < 100) return;
        this.lastPublishedAt = time;
        const windowRef = this.windowRef;
        if (!windowRef || typeof windowRef.dispatchEvent !== 'function') return;
        try {
            const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
            if (typeof EventConstructor === 'function') {
                windowRef.dispatchEvent(new EventConstructor(PROFILER_EVENT_NAME, {
                    detail: { frameCount: this.frames.length, enabled: this.enabled }
                }));
            }
        } catch (_error) {
            // Profiling must never interrupt the editor frame.
        }
    }

    getSnapshot(options = {}) {
        const requestedFrames = Math.max(1, Math.floor(finiteNumber(options.windowFrames, DEFAULT_WINDOW_FRAMES)));
        const selectedFrames = this.frames.slice(-requestedFrames);
        const latestFrame = selectedFrames[selectedFrames.length - 1] || null;
        const frameCount = selectedFrames.length;
        const averageFrameMs = frameCount > 0
            ? selectedFrames.reduce((sum, frame) => sum + finiteNumber(frame.durationMs), 0) / frameCount
            : 0;
        const aggregate = new Map();

        selectedFrames.forEach((frame, frameIndex) => {
            (frame.entries || []).forEach((entry) => {
                let item = aggregate.get(entry.key);
                if (!item) {
                    item = {
                        key: entry.key,
                        category: entry.category,
                        name: entry.name,
                        owner: entry.owner,
                        path: entry.path,
                        detail: entry.detail,
                        calls: 0,
                        totalMs: 0,
                        selfMs: 0,
                        maxCallMs: 0,
                        perFrameMs: new Array(frameCount).fill(0),
                        perFrameCalls: new Array(frameCount).fill(0)
                    };
                    aggregate.set(entry.key, item);
                }
                item.calls += entry.calls;
                item.totalMs += entry.totalMs;
                item.selfMs += entry.selfMs;
                item.maxCallMs = Math.max(item.maxCallMs, entry.maxCallMs);
                item.perFrameMs[frameIndex] += entry.totalMs;
                item.perFrameCalls[frameIndex] += entry.calls;
            });
        });

        const entries = Array.from(aggregate.values()).map((item) => {
            const lastMs = item.perFrameMs[item.perFrameMs.length - 1] || 0;
            const lastCalls = item.perFrameCalls[item.perFrameCalls.length - 1] || 0;
            const averagePerFrameMs = frameCount > 0 ? item.totalMs / frameCount : 0;
            const averageSelfPerFrameMs = frameCount > 0 ? item.selfMs / frameCount : 0;
            const averageCallsPerFrame = frameCount > 0 ? item.calls / frameCount : 0;
            return {
                key: item.key,
                category: item.category,
                name: item.name,
                owner: item.owner,
                path: item.path,
                detail: item.detail,
                calls: item.calls,
                lastCalls,
                averageCallsPerFrame,
                lastMs,
                averagePerFrameMs,
                averageSelfPerFrameMs,
                averageCallMs: item.calls > 0 ? item.totalMs / item.calls : 0,
                maxCallMs: item.maxCallMs,
                p95FrameMs: percentile(item.perFrameMs, 0.95),
                p99FrameMs: percentile(item.perFrameMs, 0.99),
                percentOfFrame: averageFrameMs > 0 ? (averagePerFrameMs / averageFrameMs) * 100 : 0
            };
        });

        entries.sort((a, b) => b.averagePerFrameMs - a.averagePerFrameMs || b.maxCallMs - a.maxCallMs);
        return {
            enabled: this.enabled,
            isPlaying: !!(this.engine && this.engine.isPlaying),
            frameCount,
            maxFrames: this.maxFrames,
            averageFrameMs,
            latestFrameMs: finiteNumber(latestFrame && latestFrame.durationMs),
            fps: finiteNumber(latestFrame && latestFrame.engineStats?.fps),
            engineStats: latestFrame ? latestFrame.engineStats : {
                physics: 0,
                logic: 0,
                scripts: 0,
                animations: 0,
                render: 0,
                fps: 0
            },
            entries
        };
    }

    exportSnapshot(options = {}) {
        return {
            format: 'EDGE Editor Runtime Profile',
            version: 1,
            generatedAt: new Date().toISOString(),
            windowFrames: Math.max(1, Math.floor(finiteNumber(options.windowFrames, DEFAULT_WINDOW_FRAMES))),
            snapshot: this.getSnapshot(options)
        };
    }
}

export function installEditorRuntimeProfiler(engine, options = {}) {
    const windowRef = options.windowRef || (typeof window !== 'undefined' ? window : null);
    if (!engine || engine.isEditorMode !== true) return null;
    if (windowRef && windowRef.editorRuntimeProfiler instanceof EditorRuntimeProfiler) {
        if (windowRef.editorRuntimeProfiler.engine === engine) return windowRef.editorRuntimeProfiler;
        windowRef.editorRuntimeProfiler.dispose();
    }
    const profiler = new EditorRuntimeProfiler(engine, { ...options, windowRef });
    profiler.install();
    if (windowRef) windowRef.editorRuntimeProfiler = profiler;
    return profiler;
}

export { PROFILER_EVENT_NAME };
