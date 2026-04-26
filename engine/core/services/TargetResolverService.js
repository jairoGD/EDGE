export class TargetResolverService {
    constructor(engine) {
        this.engine = engine;
    }

    hasInputLink(node, fieldId, index) {
        if (!node || !fieldId || !index || !index.linksByTarget) return false;
        const targetMap = index.linksByTarget.get(node.id);
        return !!(targetMap && targetMap.get(fieldId));
    }

    hasExplicitTargetValue(targetValue) {
        if (targetValue === undefined || targetValue === null) return false;
        if (typeof targetValue === 'string') return targetValue.trim() !== '';
        if (typeof targetValue === 'object') {
            if (!targetValue) return false;
            if (targetValue.uuid) return true;
            if (targetValue.name && typeof targetValue.name === 'string') return targetValue.name.trim() !== '';
            if (targetValue.mesh || targetValue.body) return true;
            return false;
        }
        return false;
    }

    resolveTarget(targetName, options = {}) {
        const fallbackTarget = Object.prototype.hasOwnProperty.call(options, 'fallbackTarget')
            ? options.fallbackTarget
            : null;
        const selfTarget = Object.prototype.hasOwnProperty.call(options, 'selfTarget')
            ? options.selfTarget
            : fallbackTarget;
        const selfToken = String(options.selfToken || '[Self]');
        const cameraToken = String(options.cameraToken || '@camera');
        const cameraTargetFactory = typeof options.cameraTargetFactory === 'function'
            ? options.cameraTargetFactory
            : (() => ({ mesh: this.engine ? this.engine.camera : null }));

        if (targetName === undefined || targetName === null) {
            return fallbackTarget;
        }

        if (typeof targetName === 'string') {
            const trimmed = targetName.trim();
            if (!trimmed) return fallbackTarget;
            if (trimmed === selfToken) return selfTarget;
            if (trimmed === cameraToken) return cameraTargetFactory();
            const found = (typeof this.engine.getGameObjectByUUID === 'function' ? this.engine.getGameObjectByUUID(trimmed) : null)
                || (typeof this.engine.getGameObjectByName === 'function' ? this.engine.getGameObjectByName(trimmed) : null);
            return found || fallbackTarget;
        }

        if (typeof targetName === 'object') {
            if (!targetName) return fallbackTarget;
            if (targetName.isBone) return targetName;
            if (targetName.userData && targetName.userData.gameObject) {
                return targetName.userData.gameObject;
            }
            if (targetName.isObject3D || typeof targetName.getWorldPosition === 'function') {
                return targetName;
            }
            if (targetName.uuid) {
                const found = typeof this.engine.getGameObjectByUUID === 'function'
                    ? this.engine.getGameObjectByUUID(targetName.uuid)
                    : null;
                return found || fallbackTarget;
            }
            if (targetName.name && typeof targetName.name === 'string') {
                const trimmedName = targetName.name.trim();
                if (trimmedName) {
                    const found = (typeof this.engine.getGameObjectByUUID === 'function' ? this.engine.getGameObjectByUUID(trimmedName) : null)
                        || (typeof this.engine.getGameObjectByName === 'function' ? this.engine.getGameObjectByName(trimmedName) : null);
                    return found || fallbackTarget;
                }
            }
            if (targetName.mesh || targetName.body) return targetName;
            return fallbackTarget;
        }

        return fallbackTarget;
    }

    resolveTargetFromInput(node, fieldId, targetValue, index, options = {}) {
        const fallbackToSelfWhenUnset = options.fallbackToSelfWhenUnset !== false;
        const fallbackTarget = Object.prototype.hasOwnProperty.call(options, 'fallbackTarget')
            ? options.fallbackTarget
            : null;
        const hasLink = this.hasInputLink(node, fieldId, index);
        const hasExplicitTarget = this.hasExplicitTargetValue(targetValue);
        const allowSelfFallback = !!fallbackToSelfWhenUnset && !hasLink && !hasExplicitTarget;
        const resolved = this.resolveTarget(targetValue, {
            fallbackTarget: allowSelfFallback ? fallbackTarget : null,
            selfTarget: options.selfTarget,
            selfToken: options.selfToken || '[Self]',
            cameraToken: options.cameraToken || '@camera',
            cameraTargetFactory: options.cameraTargetFactory
        });

        const hint = typeof targetValue === 'string' && targetValue.trim()
            ? targetValue.trim()
            : (hasLink ? '[linked target]' : '[empty target]');

        const missing = !resolved && !allowSelfFallback && (hasLink || hasExplicitTarget);

        return {
            resolved,
            hasLink,
            hasExplicitTarget,
            allowSelfFallback,
            missing,
            hint
        };
    }
}
