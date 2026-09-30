import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

export class SystemAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _resolveTarget(reference) {
        if (!reference) return null;
        if (typeof reference !== 'string') return reference;

        const engine = this.engine;
        if (!engine) return null;

        if (typeof engine.getGameObjectByUUID === 'function') {
            const byUuid = engine.getGameObjectByUUID(reference);
            if (byUuid) return byUuid;
        }
        if (typeof engine.getGameObjectByName === 'function') {
            const byName = engine.getGameObjectByName(reference);
            if (byName) return byName;
        }
        return null;
    }

    _normalizeMessageOptions(value) {
        return (value && typeof value === 'object' && !Array.isArray(value)) ? value : {};
    }

    _isBroadcastTarget(targetReference, options = {}) {
        if (options.broadcast === true) return true;
        if (targetReference === undefined || targetReference === null) return true;
        if (Array.isArray(targetReference) && targetReference.length === 0) return true;
        if (typeof targetReference === 'string') {
            const token = targetReference.trim().toLowerCase();
            return token === '' || token === 'all' || token === 'broadcast' || token === '*';
        }
        return false;
    }

    _sendMessage(messageName, content = undefined, targetReference = undefined, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.sendLogicMessage !== 'function') {
            return { success: false, count: 0, payloads: [], broadcast: false };
        }

        const opts = this._normalizeMessageOptions(options);
        const broadcast = this._isBroadcastTarget(targetReference, opts);
        const sender = opts.sender || engine.logic?._activeScriptOwner || null;

        if (broadcast) {
            const payload = engine.sendLogicMessage(null, messageName, content, {
                ...opts,
                sender,
                broadcast: true
            });
            return {
                success: !!payload,
                count: payload ? 1 : 0,
                payloads: payload ? [payload] : [],
                broadcast: true
            };
        }

        const targets = Array.isArray(targetReference) ? targetReference : [targetReference];
        const payloads = targets
            .map((target) => this._resolveTarget(target))
            .filter(Boolean)
            .map((target) => engine.sendLogicMessage(target, messageName, content, {
                ...opts,
                sender,
                broadcast: false
            }))
            .filter(Boolean);

        return {
            success: payloads.length > 0,
            count: payloads.length,
            payloads,
            broadcast: false
        };
    }

    _getActiveScriptRuntime() {
        const direct = this.engine?.logic?._activeScriptRuntime;
        if (direct) return direct;

        const owner = this.engine?.logic?._activeScriptOwner;
        if (!owner || !Array.isArray(owner.scripts)) return null;
        return owner.scripts.find((script) => script?._activeExecutionContext) || null;
    }

    _messageContentMatches(actual, expected) {
        if (Object.is(actual, expected)) return true;
        if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
        try {
            return JSON.stringify(actual) === JSON.stringify(expected);
        } catch (_error) {
            return false;
        }
    }

    _messageSenderMatches(message, senderReference) {
        if (senderReference === undefined || senderReference === null) return true;

        const sender = message?.sender || null;
        const resolved = this._resolveTarget(senderReference) || senderReference;
        if (sender && resolved === sender) return true;

        const expectedValues = [
            typeof senderReference === 'string' ? senderReference : '',
            resolved && typeof resolved === 'object' ? resolved.uuid : '',
            resolved && typeof resolved === 'object' ? resolved.name : ''
        ].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean);
        if (expectedValues.length === 0) return false;

        const senderValues = [message?.senderUuid, message?.senderName, sender?.uuid, sender?.name]
            .map((value) => String(value || '').trim().toLowerCase())
            .filter(Boolean);
        return expectedValues.some((value) => senderValues.includes(value));
    }

    _receiveMessage(messageName, content = undefined, senderReference = undefined) {
        const expectedName = String(messageName == null ? '' : messageName).trim().toLowerCase();
        if (!expectedName) return false;

        const script = this._getActiveScriptRuntime();
        const queue = script?._pendingLogicMessages;
        if (!Array.isArray(queue) || queue.length === 0) return false;

        const matchContent = content !== undefined;
        const index = queue.findIndex((message) => {
            const incomingName = String(message?.name == null ? '' : message.name).trim().toLowerCase();
            if (incomingName !== expectedName) return false;
            if (matchContent && !this._messageContentMatches(message?.content, content)) return false;
            return this._messageSenderMatches(message, senderReference);
        });
        if (index < 0) return false;

        script._lastReceivedLogicMessage = queue.splice(index, 1)[0];
        return true;
    }

    _getReceivedMessageContent() {
        return this._getActiveScriptRuntime()?._lastReceivedLogicMessage?.content;
    }

    _sendWidgetMessage(widgetReference, messageName, content, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.sendWidgetLogicMessage !== 'function') {
            return { success: false, count: 0, payloads: [] };
        }
        return engine.sendWidgetLogicMessage(widgetReference, messageName, content, options);
    }

    getCurrentScenePath() {
        const directPath = String((this.engine && this.engine.currentScenePath) || '').trim().replace(/\\/g, '/');
        if (directPath) return directPath;
        if (typeof window !== 'undefined') {
            return String(window.currentScenePath || '').trim().replace(/\\/g, '/');
        }
        return '';
    }

    async setScene(scenePath, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.loadSceneFromPath !== 'function') {
            throw new Error('System.setScene is unavailable.');
        }

        const path = String(scenePath || '').trim();
        if (!path) throw new Error('Scene path is required.');
        const opts = (options && typeof options === 'object') ? options : {};
        return engine.loadSceneFromPath(path, {
            activateInitialCamera: opts.activateInitialCamera !== false
        });
    }

    async reloadScene(options = {}) {
        const currentPath = this.getCurrentScenePath();
        if (!currentPath) throw new Error('Current scene path is not available.');
        return this.setScene(currentPath, options);
    }

    setPostProcessFilterEnabled(index, enabled) {
        const engine = this.engine;
        if (
            !engine
            || typeof engine.getScenePostProcessStack !== 'function'
            || typeof engine.setScenePostProcessStack !== 'function'
            || !Number.isInteger(index)
            || index < 0
        ) {
            return false;
        }

        const stack = engine.getScenePostProcessStack();
        if (!Array.isArray(stack) || index >= stack.length || !stack[index] || typeof stack[index] !== 'object') {
            return false;
        }

        const nextEnabled = Boolean(enabled);
        const currentEnabled = stack[index].enabled !== false;
        if (currentEnabled === nextEnabled) return true;

        stack[index] = {
            ...stack[index],
            enabled: nextEnabled
        };
        engine.setScenePostProcessStack(stack);
        return true;
    }

    enablePostProcessFilter(index) {
        return this.setPostProcessFilterEnabled(index, true);
    }

    disablePostProcessFilter(index) {
        return this.setPostProcessFilterEnabled(index, false);
    }

    setTimeScale(scale) {
        const engine = this.engine;
        const rawScale = Number(scale);
        if (!engine || !engine.time || !Number.isFinite(rawScale) || rawScale < 0) return false;
        engine.time.scale = rawScale;
        return true;
    }

    getTimeScale() {
        const scale = this.engine && this.engine.time ? Number(this.engine.time.scale) : 1;
        return Number.isFinite(scale) ? scale : 1;
    }

    getDeltaTime() {
        const delta = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        return Number.isFinite(delta) ? delta : 0;
    }

    async exitGame() {
        const engine = this.engine;
        const windowRef = typeof window !== 'undefined' ? window : null;

        if (engine && engine.isEditorMode) {
            if (!windowRef || typeof windowRef.stopGameInEditor !== 'function') {
                return {
                    success: false,
                    environment: 'editor',
                    reason: 'editor-stop-unavailable'
                };
            }

            try {
                const stopped = await windowRef.stopGameInEditor();
                return stopped === false
                    ? { success: false, environment: 'editor', reason: 'editor-stop-failed' }
                    : { success: true, environment: 'editor' };
            } catch (_error) {
                return {
                    success: false,
                    environment: 'editor',
                    reason: 'editor-stop-failed'
                };
            }
        }

        if (!windowRef) {
            return {
                success: false,
                environment: 'unavailable',
                reason: 'window-unavailable'
            };
        }

        try {
            const desktopHost = windowRef.edgeDesktop && typeof windowRef.edgeDesktop.exitGame === 'function'
                ? windowRef.edgeDesktop
                : null;
            const exitHost = desktopHost
                || (windowRef.edgeHost && typeof windowRef.edgeHost.exitGame === 'function' ? windowRef.edgeHost : null);
            if (exitHost) {
                const environment = desktopHost ? 'desktop' : (exitHost.platform || 'native');
                const accepted = await Promise.resolve(exitHost.exitGame());
                return accepted === false
                    ? { success: false, environment, reason: 'exit-request-rejected' }
                    : { success: true, environment };
            }

            if (typeof windowRef.close === 'function') {
                windowRef.close();
                return { success: true, environment: 'browser' };
            }
        } catch (_error) {
            return {
                success: false,
                environment: windowRef.edgeDesktop
                    ? 'desktop'
                    : (windowRef.edgeHost && windowRef.edgeHost.platform ? windowRef.edgeHost.platform : (windowRef.edgeHost ? 'native' : 'browser')),
                reason: 'exit-request-failed'
            };
        }

        return {
            success: false,
            environment: 'browser',
            reason: 'window-close-unavailable'
        };
    }

    setDisplayMode(mode) {
        const engine = this.engine;
        if (!engine || typeof engine.setDisplayMode !== 'function') {
            return Promise.resolve({
                success: false,
                mode: String(mode || ''),
                reason: 'api-unavailable'
            });
        }
        return engine.setDisplayMode(mode);
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') {
    installPythonKeywordArgumentSupport(SystemAPI.prototype);
}
