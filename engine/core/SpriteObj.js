import * as THREE from 'three';
import { GameObject } from './GameObject.js?v=188';

const clampInt = (value, fallback = 1) => Math.max(1, Math.floor(Number(value) || fallback));
const directions = [1, 2, 4, 8];
const imageExtensions = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

export function normalizeSpriteAnimations(source) {
    if (!Array.isArray(source)) return [];
    const names = new Set();
    return source.map((entry, index) => {
        const base = String(entry?.name || `Animation ${index + 1}`).trim();
        let name = base;
        for (let suffix = 2; names.has(name); suffix++) name = `${base} ${suffix}`;
        names.add(name);
        const count = directions.includes(Number(entry?.directions)) ? Number(entry.directions) : 1;
        const layerNames = new Set();
        const layers = Array.isArray(entry?.layers) ? entry.layers.map((layer, layerIndex) => {
            const baseLayerName = String(layer?.name || `Layer ${layerIndex + 1}`).trim();
            let layerName = baseLayerName;
            for (let suffix = 2; layerNames.has(layerName); suffix++) layerName = `${baseLayerName} ${suffix}`;
            layerNames.add(layerName);
            return {
                name: layerName,
                path: imageExtensions.test(String(layer?.path || '')) ? String(layer.path).replace(/\\/g, '/') : '',
                visible: layer?.visible !== false
            };
        }) : [];
        return {
            name,
            columns: clampInt(entry?.columns),
            rows: clampInt(entry?.rows),
            directions: count,
            fps: Math.max(0, Number(entry?.fps) || 0),
            speed: Number.isFinite(Number(entry?.speed)) ? Number(entry.speed) : 1,
            loop: entry?.loop !== false,
            flip: entry?.flip === true,
            ranges: Array.from({ length: count }, (_, direction) => ({
                start: clampInt(entry?.ranges?.[direction]?.start),
                end: clampInt(entry?.ranges?.[direction]?.end)
            })),
            layers
        };
    });
}

export class SpriteObj extends GameObject {
    constructor(name = 'Sprite object', uuid = null) {
        super(name, uuid);
        this.type = 'SpriteObj';
        this.spriteAnimations = normalizeSpriteAnimations([{ name: 'idle', columns: 1, rows: 1, directions: 1,
            fps: 8, speed: 1, ranges: [{ start: 1, end: 1 }], layers: [] }]);
        this.spriteActiveAnimation = 'idle';
        this.spriteDirection = 0;
        this.spriteFrame = 1;
        this.editorPreviewPlaying = true;
        this._spriteElapsed = 0;
        this._spriteFinished = false;
        this._spriteMeshes = [];
        this._spriteGeneration = 0;
        this._spriteRenderedAnimation = null;
        this._spriteTextureLoader = new THREE.TextureLoader();
        this._spriteTextures = new Map();
        this.spriteFacing = 1;
        this._spriteLastWorldX = null;
        this._spriteWorldPosition = new THREE.Vector3();
        this.mesh.userData.gameObject = this;
        this.animation = new Proxy({}, {
            get: (_target, name) => typeof name === 'string' ? this._animationHandle(name) : undefined,
            ownKeys: () => this.spriteAnimations.map(animation => animation.name),
            getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true })
        });
    }

    bindEngine(engine) {
        super.bindEngine(engine);
        this._preloadSpriteTextures();
        this.refreshSprite();
        return this;
    }

    _animationHandle(name) {
        const animation = this.spriteAnimations.find(item => item.name === name);
        if (!animation) return undefined;
        const owner = this;
        return {
            get visible() { return owner.spriteActiveAnimation === name; },
            get speed() { return animation.speed; },
            set speed(value) { owner.setAnimationSpeed(name, value); },
            set visible(value) {
                if (value) owner.play(name);
                else if (owner.spriteActiveAnimation === name) {
                    owner.spriteActiveAnimation = '';
                    owner.refreshSprite();
                }
            },
            get layer() {
                return new Proxy({}, {
                    get: (_target, key) => {
                        if (key === 'length') return animation.layers.length;
                        const layer = typeof key === 'string' && /^\d+$/.test(key)
                            ? animation.layers[Number(key)] : animation.layers.find(item => item.name === key);
                        return layer?.visible;
                    },
                    set: (_target, key, value) => owner.setLayerVisible(name, key, value)
                });
            }
        };
    }

    play(name, restart = false) {
        const animation = this.spriteAnimations.find(item => item.name === name);
        if (!animation) return false;
        if (this.spriteActiveAnimation !== name || restart) {
            this.spriteActiveAnimation = name;
            this._spriteElapsed = 0;
            this._spriteFinished = false;
            const { start, end } = this._spriteRange(animation);
            this.spriteFrame = animation.speed < 0 ? end : start;
            this.refreshSprite();
        }
        return true;
    }

    setDirection(index) {
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (!animation) return false;
        const nextDirection = Math.max(0, Math.min(animation.directions - 1, Math.floor(Number(index) || 0)));
        if (this.spriteDirection === nextDirection) return true;
        this.spriteDirection = nextDirection;
        this._spriteElapsed = 0;
        this._spriteFinished = false;
        const { start, end } = this._spriteRange(animation);
        this.spriteFrame = animation.speed < 0 ? end : start;
        this._applySpriteFrame();
        return true;
    }

    setAnimationSpeed(name, value) {
        const animation = this.spriteAnimations.find(item => item.name === name);
        const speed = Number(value);
        if (!animation || !Number.isFinite(speed)) return false;
        const previousSpeed = animation.speed;
        if (previousSpeed === speed) return true;
        animation.speed = speed;
        this._spriteElapsed = 0;
        this._spriteFinished = false;
        if (this.spriteActiveAnimation === name) {
            const { start, end } = this._spriteRange(animation);
            if (speed < 0 && previousSpeed >= 0 && this.spriteFrame === start) this.spriteFrame = end;
            else if (speed > 0 && previousSpeed <= 0 && this.spriteFrame === end) this.spriteFrame = start;
            this._applySpriteFrame();
        }
        return true;
    }

    setSpriteLoop(name, value) {
        const animation = this.spriteAnimations.find(item => item.name === name);
        if (!animation) return false;
        if (animation.loop === !!value) return true;
        animation.loop = !!value;
        if (this.spriteActiveAnimation === name) this._spriteFinished = false;
        return true;
    }

    setSpriteFrame(value) {
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        const frame = Number(value);
        if (!animation || !Number.isFinite(frame)) return false;
        const { start, end } = this._spriteRange(animation);
        this.spriteFrame = Math.max(start, Math.min(end, Math.floor(frame)));
        this._spriteElapsed = 0;
        this._spriteFinished = false;
        this._applySpriteFrame();
        return true;
    }

    setLayerVisible(animationName, layerReference, visible) {
        const animation = this.spriteAnimations.find(item => item.name === animationName);
        const layer = typeof layerReference === 'number' || /^\d+$/.test(String(layerReference))
            ? animation?.layers[Number(layerReference)]
            : animation?.layers.find(item => item.name === layerReference);
        if (!layer) return false;
        if (layer.visible === !!visible) return true;
        layer.visible = !!visible;
        if (this.spriteActiveAnimation === animationName) this.refreshSprite();
        return true;
    }

    setAnimations(animations) {
        const previous = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        const previousSpeed = previous?.speed;
        this.spriteAnimations = normalizeSpriteAnimations(animations);
        this._spriteFinished = false;
        if (!this.spriteAnimations.some(item => item.name === this.spriteActiveAnimation)) {
            this.spriteActiveAnimation = this.spriteAnimations[0]?.name || '';
            const animation = this.spriteAnimations[0];
            if (animation) {
                const { start, end } = this._spriteRange(animation);
                this.spriteFrame = animation.speed < 0 ? end : start;
            }
        } else {
            const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
            const { start, end } = this._spriteRange(animation);
            if (animation.speed < 0 && previousSpeed >= 0 && this.spriteFrame === start) this.spriteFrame = end;
            else if (animation.speed > 0 && previousSpeed <= 0 && this.spriteFrame === end) this.spriteFrame = start;
        }
        this.refreshSprite();
        if (this._engine) this._preloadSpriteTextures();
    }

    _spriteRange(animation) {
        const range = animation.ranges[Math.min(this.spriteDirection, animation.directions - 1)];
        const maximum = animation.columns * animation.rows;
        const start = Math.max(1, Math.min(maximum, range?.start || 1));
        return { start, end: Math.max(start, Math.min(maximum, range?.end || start)) };
    }

    getSpriteCompletion() {
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (!animation) return { finished: false, atLastFrame: false };
        const { end } = this._spriteRange(animation);
        return { finished: this._spriteFinished === true, atLastFrame: this.spriteFrame === end };
    }

    _spriteTextureKey(animation, index, layer) {
        const path = this._engine?.absolutizePath(layer.path) || layer.path;
        return `${animation.name}\0${index}\0${path}`;
    }

    _getSpriteTexture(animation, index, layer) {
        const key = this._spriteTextureKey(animation, index, layer);
        let pending = this._spriteTextures.get(key);
        if (!pending) {
            const path = this._engine?.absolutizePath(layer.path) || layer.path;
            pending = this._spriteTextureLoader.loadAsync(`/fs/read?path=${encodeURIComponent(path)}`)
                .then(texture => {
                    texture.colorSpace = THREE.SRGBColorSpace;
                    texture.wrapS = THREE.ClampToEdgeWrapping;
                    texture.wrapT = THREE.ClampToEdgeWrapping;
                    if (this._engine?.useMipmaps === false) {
                        texture.generateMipmaps = false;
                        texture.minFilter = THREE.NearestFilter;
                        texture.magFilter = THREE.NearestFilter;
                    }
                    return texture;
                }).catch(error => {
                    if (this._spriteTextures.get(key) === pending) this._spriteTextures.delete(key);
                    throw error;
                });
            this._spriteTextures.set(key, pending);
        }
        return pending;
    }

    _preloadSpriteTextures() {
        for (const animation of this.spriteAnimations) {
            animation.layers.forEach((layer, index) => {
                if (layer.path) this._getSpriteTexture(animation, index, layer).catch(() => {});
            });
        }
    }

    _pruneSpriteTextures() {
        const used = new Set();
        for (const animation of this.spriteAnimations) {
            animation.layers.forEach((layer, index) => {
                if (layer.path) used.add(this._spriteTextureKey(animation, index, layer));
            });
        }
        for (const [key, pending] of this._spriteTextures) {
            if (used.has(key)) continue;
            this._spriteTextures.delete(key);
            pending.then(texture => texture.dispose()).catch(() => {});
        }
    }

    async refreshSprite() {
        const generation = ++this._spriteGeneration;
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        const base = animation && this.materialSlots[0] && this._engine?.loadMaterial
            ? await this._engine.loadMaterial(this.materialSlots[0]) : null;
        if (generation !== this._spriteGeneration) return;
        const nextMeshes = [];
        const layers = (animation?.layers || []).map((layer, index) => ({ layer, index }))
            .filter(({ layer }) => layer.path && layer.visible);
        let textures;
        try {
            textures = await Promise.all(layers.map(({ layer, index }) => this._getSpriteTexture(animation, index, layer)));
        } catch (error) {
            console.warn('Sprite texture could not be loaded:', error);
            return;
        }
        if (generation !== this._spriteGeneration) return;
        if (animation && !animation.layers.some(layer => layer.path)) {
            const material = base?.clone() || new THREE.MeshStandardMaterial({
                name: 'Sprite Default', color: 0xffffff, roughness: 1, metalness: 0
            });
            material.map = null;
            material.side = THREE.DoubleSide;
            this._engine?.ensureMaterialLightingOverride?.(material, { force: true });
            const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
            plane.userData.gameObject = this;
            plane.castShadow = true;
            plane.receiveShadow = true;
            nextMeshes.push(plane);
        }
        for (const [layerIndex, { layer, index }] of layers.entries()) {
            const material = base?.clone() || new THREE.MeshStandardMaterial({
                name: 'Sprite Default', color: 0xffffff, roughness: 1, metalness: 0
            });
            material.transparent = true;
            material.side = THREE.DoubleSide;
            material.depthWrite = false;
            // Three.js shadow passes discard transparent texels only when alphaTest is enabled.
            // The shadow pass then reuses this material's animated map, including its UV offset.
            material.alphaTest = Math.max(0.5, Number(material.alphaTest) || 0);
            material.map = textures[layerIndex];
            this._engine?.ensureMaterialLightingOverride?.(material, { force: true });
            material.needsUpdate = true;
            const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
            plane.position.z = index * 0.001;
            plane.userData.gameObject = this;
            plane.userData.spriteLayer = layer.name;
            plane.castShadow = true;
            plane.receiveShadow = true;
            nextMeshes.push(plane);
        }
        for (const child of this._spriteMeshes) {
            this.mesh.remove(child);
            child.geometry.dispose();
            child.material.dispose();
        }
        this._spriteMeshes = nextMeshes;
        this._spriteRenderedAnimation = animation?.name || null;
        for (const plane of nextMeshes) this.mesh.add(plane);
        this._applySpriteFrame();
        this._pruneSpriteTextures();
        this._engine?._syncEditorEmptyGizmo?.(this);
    }

    _applySpriteFrame() {
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (!animation || this._spriteRenderedAnimation !== animation.name) return;
        const { start, end } = this._spriteRange(animation);
        const frame = Math.max(start, Math.min(end, this.spriteFrame));
        this.spriteFrame = frame;
        const column = (frame - 1) % animation.columns;
        const row = Math.floor((frame - 1) / animation.columns);
        for (const plane of this._spriteMeshes) {
            const texture = plane.material.map;
            if (!texture) continue;
            texture.repeat.set(1 / animation.columns, 1 / animation.rows);
            texture.offset.set(column / animation.columns, 1 - (row + 1) / animation.rows);
            texture.updateMatrix?.();
        }
        this._applySpriteFacing(animation);
    }

    _applySpriteFacing(animation) {
        const scaleX = animation.flip && this.spriteFacing < 0 ? -1 : 1;
        for (const plane of this._spriteMeshes) plane.scale.x = scaleX;
    }

    _updateSpriteFacing() {
        const position = this.mesh.getWorldPosition
            ? this.mesh.getWorldPosition(this._spriteWorldPosition)
            : this.mesh.position;
        const worldX = Number(position?.x);
        if (!Number.isFinite(worldX)) return;
        if (this._spriteLastWorldX === null) {
            this._spriteLastWorldX = worldX;
            return;
        }
        const movementX = worldX - this._spriteLastWorldX;
        if (Math.abs(movementX) < 0.0001) return;
        this._spriteLastWorldX = worldX;
        const facing = movementX < 0 ? -1 : 1;
        if (facing === this.spriteFacing) return;
        this.spriteFacing = facing;
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (animation) this._applySpriteFacing(animation);
    }

    updateSprite(deltaTime) {
        this._updateSpriteFacing();
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (!animation) return;
        const effectiveFps = animation.fps * Math.abs(animation.speed);
        if (effectiveFps <= 0) return;
        const { start, end } = this._spriteRange(animation);
        this._spriteElapsed += Math.max(0, Number(deltaTime) || 0);
        const steps = Math.floor(this._spriteElapsed * effectiveFps);
        if (!steps) return;
        this._spriteElapsed -= steps / effectiveFps;
        const current = this.spriteFrame < start || this.spriteFrame > end
            ? (animation.speed < 0 ? end : start) : this.spriteFrame;
        const next = current + steps * Math.sign(animation.speed);
        if (!animation.loop && (animation.speed < 0 ? next <= start : next >= end)) {
            this._spriteFinished = true;
        }
        const frameCount = end - start + 1;
        this.spriteFrame = animation.loop
            ? start + ((next - start) % frameCount + frameCount) % frameCount
            : Math.max(start, Math.min(end, next));
        this._applySpriteFrame();
    }

    toJSON() {
        return { ...super.toJSON(), spriteAnimations: normalizeSpriteAnimations(this.spriteAnimations),
            spriteActiveAnimation: this.spriteActiveAnimation, spriteDirection: this.spriteDirection };
    }

    fromJSON(data) {
        super.fromJSON(data);
        this.type = 'SpriteObj';
        this.spriteAnimations = normalizeSpriteAnimations(data.spriteAnimations);
        this.spriteActiveAnimation = String(data.spriteActiveAnimation || this.spriteAnimations[0]?.name || '');
        this.spriteDirection = Math.max(0, Math.floor(Number(data.spriteDirection) || 0));
        const animation = this.spriteAnimations.find(item => item.name === this.spriteActiveAnimation);
        if (animation) {
            const { start, end } = this._spriteRange(animation);
            this.spriteFrame = animation.speed < 0 ? end : start;
        }
        this._spriteElapsed = 0;
        this._spriteFinished = false;
        this.spriteFacing = 1;
        this._spriteLastWorldX = null;
        if (this._engine) {
            this._preloadSpriteTextures();
            this.refreshSprite();
        }
    }
}
