export class TargetResolverService {
    constructor(engine) {
        this.engine = engine;
    }

    inferTargetCapability(node, fieldId, options = {}) {
        if (options && options.capability) return String(options.capability || '');
        if (options && options.requiredCapability) return String(options.requiredCapability || '');

        const type = String(node && node.type || '');
        const field = String(fieldId || '');
        if (!type || !field) return '';

        if (type === 'EDGE-set-camera') return field === 'target' ? 'camera' : '';
        if (type === 'EDGE-3rd-person-camera') {
            if (field === 'target') return 'camera';
            if (field === 'player') return 'mesh';
            if (field === 'relativeBy') return 'transform';
        }
        if (type === 'EDGE-character-controller') {
            if (field === 'target') return 'character';
            if (field === 'relativeBy') return 'transform';
        }
        if (type === 'EDGE-car') {
            if (field === 'chassis') return 'mesh';
            if (['frontLeft', 'frontRight', 'rearLeft', 'rearRight'].includes(field)) return 'mesh';
        }
        if (type === 'EDGE-mouse-look') {
            if (field === 'target') return 'transform';
            if (field === 'camera') return 'camera';
        }
        if ((type === 'EDGE-set-value' || type === 'EDGE-get-value') && field === 'target') {
            const valueType = String(node?.data?.valueType || 'World Position');
            if (valueType.includes('Velocity') || valueType.includes('Torque')) return 'body';
            return valueType === 'Color' ? 'mesh' : 'transform';
        }

        const physicsTargetTypes = new Set([
            'EDGE-is-ground',
            'EDGE-jump',
            'EDGE-set-angular-velocity',
            'EDGE-apply-impulse',
            'EDGE-add-force'
        ]);
        if (physicsTargetTypes.has(type) && (field === 'target' || field === 'targetName')) {
            return 'body';
        }

        const transformTargetTypes = new Set([
            'EDGE-apply-movement',
            'EDGE-move-to',
            'EDGE-rotate',
            'EDGE-look-at',
            'EDGE-face-target',
            'EDGE-is-moving',
            'EDGE-motion-sensor'
        ]);
        if (transformTargetTypes.has(type) && (field === 'target' || field === 'targetName' || field === 'origin')) {
            return 'transform';
        }

        const meshTargetTypes = new Set([
            'EDGE-set-visibility',
            'EDGE-set-active',
            'EDGE-set-dynamics',
            'EDGE-set-material',
            'EDGE-set-color',
            'EDGE-3d-text',
            'EDGE-replace-mesh',
            'EDGE-raycast'
        ]);
        if (meshTargetTypes.has(type) && (field === 'target' || field === 'targetName' || field === 'origin')) {
            return 'mesh';
        }

        if (type === 'EDGE-play-action' && (field === 'target' || field === 'targetName')) return 'animation';
        return '';
    }

    applyTargetCapability(reference, node, fieldId, options = {}) {
        const capability = this.inferTargetCapability(node, fieldId, options);
        if (!capability) return reference;
        if (this.engine && typeof this.engine.resolveGameObjectTarget === 'function') {
            return this.engine.resolveGameObjectTarget(reference, {
                capability,
                includeDescendants: options.includeDescendants !== false,
                allowTagLookup: !!options.allowTagLookup
            }) || reference;
        }
        return reference;
    }

    hasInputLink(node, fieldId, index) {
        if (!node || !fieldId || !index || !index.linksByTarget) return false;
        const targetMap = index.linksByTarget.get(node.id);
        return !!(targetMap && targetMap.get(fieldId));
    }

    hasExplicitTargetValue(targetValue) {
        if (targetValue === undefined || targetValue === null) return false;
        if (typeof targetValue === 'string') return targetValue.trim() !== '';
        if (Array.isArray(targetValue)) return targetValue.length > 0;
        if (typeof targetValue === 'object') {
            if (!targetValue) return false;
            if (targetValue.isBone || targetValue.isObject3D || typeof targetValue.getWorldPosition === 'function') return true;
            if (targetValue.uuid) return true;
            if (targetValue.name && typeof targetValue.name === 'string') return targetValue.name.trim() !== '';
            if (targetValue.mesh || targetValue.body) return true;
            return false;
        }
        return false;
    }

    resolveTarget(targetName, options = {}) {
        const capability = String(options.capability || options.requiredCapability || '').trim().toLowerCase();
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

        if (Array.isArray(targetName)) {
            for (let i = 0; i < targetName.length; i++) {
                const resolved = this.resolveTarget(targetName[i], {
                    ...options,
                    fallbackTarget: null
                });
                if (resolved) return resolved;
            }
            return fallbackTarget;
        }

        if (typeof targetName === 'string') {
            const trimmed = targetName.trim();
            if (!trimmed) return fallbackTarget;
            if (trimmed === selfToken) return selfTarget;
            if (trimmed === cameraToken) return cameraTargetFactory();
            const widget = capability === 'animation'
                ? this.engine?.guiManager?.resolveWidgetInAsset?.(trimmed)
                : null;
            if (widget && typeof this.engine?.guiManager?.createWidgetRef === 'function') {
                return this.engine.guiManager.createWidgetRef(widget);
            }
            const found = (typeof this.engine.getGameObjectByUUID === 'function' ? this.engine.getGameObjectByUUID(trimmed) : null)
                || (typeof this.engine.getGameObjectByName === 'function' ? this.engine.getGameObjectByName(trimmed) : null);
            return found || fallbackTarget;
        }

        if (typeof targetName === 'object') {
            if (!targetName) return fallbackTarget;
            if (targetName.__EDGEGUIWidgetRef === true) return targetName;
            const wantsDirectTransform = capability === 'transform' || capability === 'object3d';
            if (targetName.isBone) return targetName;
            if (wantsDirectTransform && (targetName.isObject3D || typeof targetName.getWorldPosition === 'function')) {
                return targetName;
            }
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
        const capability = this.inferTargetCapability(node, fieldId, options);
        const fallbackTarget = Object.prototype.hasOwnProperty.call(options, 'fallbackTarget')
            ? options.fallbackTarget
            : null;
        const hasLink = this.hasInputLink(node, fieldId, index);
        const hasExplicitTarget = this.hasExplicitTargetValue(targetValue);
        const allowSelfFallback = !!fallbackToSelfWhenUnset && !hasLink && !hasExplicitTarget;
        const rawResolved = this.resolveTarget(targetValue, {
            fallbackTarget: allowSelfFallback ? fallbackTarget : null,
            selfTarget: options.selfTarget,
            selfToken: options.selfToken || '[Self]',
            cameraToken: options.cameraToken || '@camera',
            cameraTargetFactory: options.cameraTargetFactory,
            capability
        });
        const resolved = this.applyTargetCapability(rawResolved || targetValue, node, fieldId, { ...options, capability }) || rawResolved;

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
