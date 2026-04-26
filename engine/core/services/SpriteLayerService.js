export class SpriteLayerService {
    constructor(engine) {
        this.engine = engine;
    }

    _normalizeAssetPath(value) {
        return String(value || '').trim().replace(/\\/g, '/');
    }

    resolveManagedMaterialsByName(materialName) {
        const requested = String(materialName || '').trim();
        if (!requested) return [];

        const requestedLower = requested.toLowerCase();
        const requestedPath = this._normalizeAssetPath(requested);
        const requestedPathLower = requestedPath.toLowerCase();
        const requestedAbsPath = this.engine && typeof this.engine.absolutizePath === 'function'
            ? this._normalizeAssetPath(this.engine.absolutizePath(requested))
            : requestedPath;
        const requestedAbsPathLower = requestedAbsPath.toLowerCase();
        const candidateMap = new Map();

        const registerCandidate = (material, sourcePath = '') => {
            if (!material) return;
            const key = material.uuid || material;
            let candidate = candidateMap.get(key);
            if (!candidate) {
                candidate = {
                    material,
                    names: new Set(),
                    paths: new Set()
                };
                candidateMap.set(key, candidate);
            }

            const candidateName = String(material.name || '').trim();
            if (candidateName) candidate.names.add(candidateName);

            const normalizedSourcePath = this._normalizeAssetPath(sourcePath);
            if (normalizedSourcePath) {
                candidate.paths.add(normalizedSourcePath);
                if (this.engine && typeof this.engine.absolutizePath === 'function') {
                    candidate.paths.add(this._normalizeAssetPath(this.engine.absolutizePath(normalizedSourcePath)));
                }
            }
        };

        if (this.engine && this.engine.managedMaterials && typeof this.engine.managedMaterials.forEach === 'function') {
            this.engine.managedMaterials.forEach((material) => registerCandidate(material));
        }
        if (this.engine && this.engine.materialCache && typeof this.engine.materialCache.forEach === 'function') {
            this.engine.materialCache.forEach((material, sourcePath) => registerCandidate(material, sourcePath));
        }

        const exactPath = [];
        const exactName = [];
        const insensitivePath = [];
        const insensitiveName = [];
        const requestedLeaf = requestedPathLower.split('/').pop();

        candidateMap.forEach((candidate) => {
            const names = Array.from(candidate.names);
            const paths = Array.from(candidate.paths);

            if (paths.some((path) => path === requestedPath || path === requestedAbsPath)) {
                exactPath.push({ material: candidate.material });
                return;
            }
            if (names.some((name) => name === requested)) {
                exactName.push({ material: candidate.material });
                return;
            }
            if (paths.some((path) => {
                const lower = path.toLowerCase();
                return lower === requestedPathLower || lower === requestedAbsPathLower;
            })) {
                insensitivePath.push({ material: candidate.material });
                return;
            }
            if (requestedPathLower && paths.some((path) => {
                const lower = path.toLowerCase();
                return lower.endsWith('/' + requestedPathLower.replace(/^\/+/, ''));
            })) {
                insensitivePath.push({ material: candidate.material });
                return;
            }
            if (requestedLeaf && paths.some((path) => path.toLowerCase().endsWith('/' + requestedLeaf))) {
                insensitivePath.push({ material: candidate.material });
                return;
            }
            if (names.some((name) => name.toLowerCase() === requestedLower)) {
                insensitiveName.push({ material: candidate.material });
            }
        });

        if (exactPath.length > 0) return exactPath;
        if (exactName.length > 0) return exactName;
        if (insensitivePath.length > 0) return insensitivePath;
        return insensitiveName;
    }

    findTextureLayerAnimationIndex(layer, animationName) {
        const rawAnimations = Array.isArray(layer && layer.spriteAnimations) ? layer.spriteAnimations : [];
        if (rawAnimations.length === 0) return -1;

        const requested = String(animationName || '').trim();
        if (!requested) {
            const activeIndex = Number(layer && layer.activeAnimationIndex);
            return Number.isFinite(activeIndex) && activeIndex >= 0 && activeIndex < rawAnimations.length
                ? Math.floor(activeIndex)
                : 0;
        }

        const exact = rawAnimations.findIndex((animation) => String(animation && animation.name ? animation.name : '').trim() === requested);
        if (exact >= 0) return exact;
        const lowered = requested.toLowerCase();
        return rawAnimations.findIndex((animation) => String(animation && animation.name ? animation.name : '').trim().toLowerCase() === lowered);
    }

    collectTargets(materialName, animationName = '', ownerObject = null) {
        const materialTargets = this.resolveManagedMaterialsByName(materialName);
        const results = [];

        materialTargets.forEach(({ material }) => {
            if (!material || !this.engine || typeof this.engine._getRuntimeTextureLayerEntries !== 'function') return;
            if (ownerObject && typeof this.engine._gameObjectUsesMaterial === 'function' && !this.engine._gameObjectUsesMaterial(ownerObject, material)) return;

            const layerEntries = this.engine._getRuntimeTextureLayerEntries(material);
            layerEntries.forEach((entry, layerIndex) => {
                const layer = entry && entry.node;
                if (!layer || layer.isFolder) return;

                const animations = Array.isArray(layer.spriteAnimations) ? layer.spriteAnimations : [];
                const totalFrames = Math.max(1, (Number(layer.spriteSheetColumns) || 1) * (Number(layer.spriteSheetRows) || 1));
                const supportsSprite = Number(layer.blendMode) !== 5 && (!Number.isFinite(Number(layer.mappingType)) || Number(layer.mappingType) < 2);
                if (!supportsSprite) return;
                if (animations.length === 0 && totalFrames <= 1 && layer.animateTexture !== true) return;

                const animationIndex = this.findTextureLayerAnimationIndex(layer, animationName);
                results.push({
                    material,
                    materialName: String(material.name || '').trim(),
                    gameObject: ownerObject || null,
                    layer,
                    layerIndex,
                    animationIndex,
                    animation: animationIndex >= 0 && animationIndex < animations.length ? animations[animationIndex] : null
                });
            });
        });

        return results;
    }

    applyMutation(materialName, animationName, mutateLayer, options = {}) {
        if (typeof mutateLayer !== 'function') return false;

        const targets = this.collectTargets(materialName, animationName, options.ownerObject || null);
        const changedMaterials = new Set();
        let changed = false;

        targets.forEach((target) => {
            const didChange = mutateLayer(target) === true;
            if (!didChange) return;
            changed = true;
            changedMaterials.add(target.material);
        });

        changedMaterials.forEach((material) => {
            material._unsaved = true;
            if (this.engine && typeof this.engine.refreshMaterialLayerAnimationState === 'function') {
                this.engine.refreshMaterialLayerAnimationState(material, options.resetPlayback === true);
            }
            material.uniformsNeedUpdate = true;
            if (material.customDepthMaterial) material.customDepthMaterial.uniformsNeedUpdate = true;
            if (material.customDistanceMaterial) material.customDistanceMaterial.uniformsNeedUpdate = true;
        });

        return changed;
    }

    readValue(materialName, animationName, reader, fallbackValue = 0, ownerObject = null) {
        if (typeof reader !== 'function') return fallbackValue;

        const targets = this.collectTargets(materialName, animationName, ownerObject);
        for (let i = 0; i < targets.length; i++) {
            const value = reader(targets[i]);
            if (value !== undefined) return value;
        }
        return fallbackValue;
    }

    readCurrentFrame(materialName, animationName, fallbackValue = 0, ownerObject = null) {
        const targets = this.collectTargets(materialName, animationName, ownerObject);
        for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            if (!this.engine || typeof this.engine.getMaterialLayerAnimationState !== 'function') continue;

            const state = this.engine.getMaterialLayerAnimationState(target.material, target.layerIndex, {
                gameObjectRef: target.gameObject || ownerObject || null
            });
            if (!state) continue;

            const requested = String(animationName || '').trim();
            if (requested) {
                const activeName = String(state.selectedAnimationName || '').trim();
                if (activeName && activeName !== requested && activeName.toLowerCase() !== requested.toLowerCase()) {
                    continue;
                }
            }

            const currentFrame = Number(state.currentFrame);
            if (Number.isFinite(currentFrame)) return Math.max(1, Math.floor(currentFrame));
        }
        return fallbackValue;
    }

    setPlaybackState(materialName, animationName = '', ownerObject = null, options = {}) {
        if (!this.engine || typeof this.engine.setMaterialLayerAnimationPlaying !== 'function') return false;

        const targets = this.collectTargets(materialName, animationName, ownerObject);
        if (targets.length === 0) return false;

        let applied = false;
        targets.forEach(({ material, layerIndex, gameObject }) => {
            const ok = this.engine.setMaterialLayerAnimationPlaying(material, layerIndex, options.isPlaying !== false, {
                animationRef: animationName,
                restart: options.restart === true,
                resetToStart: options.resetToStart === true,
                persistSelection: options.persistSelection === true,
                gameObjectRef: gameObject || ownerObject || null,
                forceLocalOverride: !!(gameObject || ownerObject)
            });
            if (ok) applied = true;
        });

        return applied;
    }
}
