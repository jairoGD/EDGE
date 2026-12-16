import * as THREE from 'three';
import { Empty } from './Empty.js?v=118';

const MIN_LIFETIME = 0.016;
const MIN_PARTICLE_SIZE = 0.001;
const DEFAULT_MAX_PARTICLES = 256;

const PARTICLE_VERTEX_SHADER = `
precision mediump float;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aFrame;
uniform float uPointScale;
varying vec4 vParticleColor;
varying float vFrame;

void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depthScale = max(1.0, -mvPosition.z);
    gl_PointSize = max(1.0, aSize * (uPointScale / depthScale));
    gl_Position = projectionMatrix * mvPosition;
    vParticleColor = vec4(aColor, aAlpha);
    vFrame = aFrame;
}
`;

const PARTICLE_FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D uMap;
uniform float uUseMap;
uniform float uFrameCols;
uniform float uFrameRows;
varying vec4 vParticleColor;
varying float vFrame;

void main() {
    vec4 texColor;
    vec2 uv = gl_PointCoord;

    if (uFrameCols > 1.5 || uFrameRows > 1.5) {
        float frameCols = max(1.0, floor(uFrameCols + 0.5));
        float frameRows = max(1.0, floor(uFrameRows + 0.5));
        float frameCount = max(1.0, frameCols * frameRows);
        float frame = clamp(floor(vFrame + 0.5), 0.0, frameCount - 1.0);
        float col = mod(frame, frameCols);
        float row = floor(frame / frameCols);
        uv = vec2(
            (uv.x + col) / frameCols,
            (uv.y + row) / frameRows
        );
    }

    if (uUseMap > 0.5) {
        texColor = texture2D(uMap, uv);
    } else {
        vec2 centered = uv - vec2(0.5);
        float dist = length(centered);
        float alpha = smoothstep(0.5, 0.4, dist);
        texColor = vec4(1.0, 1.0, 1.0, alpha);
    }

    vec4 outColor = vec4(vParticleColor.rgb * texColor.rgb, vParticleColor.a * texColor.a);
    if (outColor.a <= 0.001) discard;
    gl_FragColor = outColor;
    // EDGE_SELECTION_TINT
}
`;

function clampNumber(value, fallback, min = -Infinity, max = Infinity) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    if (numeric < min) return min;
    if (numeric > max) return max;
    return numeric;
}

function randomSigned() {
    return (Math.random() * 2) - 1;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

export class ParticleEmitter extends Empty {
    constructor(name = 'Particle Emitter', uuid = null) {
        super(name, uuid);
        this.type = 'ParticleEmitter';

        this.emissionRate = 32;
        this.emissionBurst = 0;
        this.particleLifetime = 1.2;
        this.maxParticles = DEFAULT_MAX_PARTICLES;
        this.particleEnabled = true;

        this.shapeType = 'point'; // point | sphere | box | cone | circle
        this.shapeRadius = 0.5;
        this.shapeBox = { x: 1, y: 1, z: 1 };
        this.shapeConeAngle = 22.5;
        this.shapeConeRadius = 0.5;
        this.shapeCircleRadius = 0.5;

        this.startSpeed = 2.5;
        this.direction = { x: 0, y: 1, z: 0 };
        this.gravity = { x: 0, y: -2.5, z: 0 };
        this.acceleration = { x: 0, y: 0, z: 0 };
        this.drag = 0;
        this.randomSpread = 0.25;

        this.spritePath = '';
        this.blendMode = 'normal';
        this.startSize = 0.12;
        this.endSize = 0.02;
        this.startColor = 0xffffff;
        this.endColor = 0xffc477;
        this.startOpacity = 1;
        this.endOpacity = 0;
        this.spin = 0;

        this.spriteFrameHorizontal = 1;
        this.spriteFrameVertical = 1;
        this.spriteStartFrame = 0;
        this.spriteEndFrame = 0;
        this.spriteAnimationMode = 'lifetime'; // lifetime | loop
        this.spriteAnimationSpeed = 12;

        this.loop = true;
        this.space = 'local'; // local | world
        this.followEmitter = false;
        this.collision = false;
        this.destroyWhenFinished = false;

        this._particles = [];
        this._capacity = 0;
        this._spawnAccumulator = 0;
        this._emissionElapsed = 0;
        this._nonLoopEmissionFinished = false;
        this._burstTriggered = false;
        this._activeLastFrame = false;
        this._destroyRequested = false;

        this._hasLastWorldPosition = false;
        this._lastWorldPosition = new THREE.Vector3();
        this._worldPosition = new THREE.Vector3();
        this._worldDelta = new THREE.Vector3();
        this._worldMatrix = new THREE.Matrix4();
        this._inverseWorldMatrix = new THREE.Matrix4();
        this._worldQuaternion = new THREE.Quaternion();
        this._inverseWorldQuaternion = new THREE.Quaternion();
        this._tmpVector = new THREE.Vector3();
        this._tmpDirection = new THREE.Vector3();
        this._tmpUp = new THREE.Vector3(0, 1, 0);
        this._tmpQuaternion = new THREE.Quaternion();
        this._tmpRenderPosition = new THREE.Vector3();
        this._tmpColor = new THREE.Color();
        this._tmpViewport = new THREE.Vector4();
        this._tmpSizeCss = new THREE.Vector2();
        this._tmpSizeBuffer = new THREE.Vector2();
        this._startColorObj = new THREE.Color(this.startColor);
        this._endColorObj = new THREE.Color(this.endColor);
        this._simulationSpace = this.space === 'world' ? 'world' : 'local';

        this._positions = null;
        this._colors = null;
        this._sizes = null;
        this._alphas = null;
        this._frames = null;

        this._geometry = new THREE.BufferGeometry();
        this._material = new THREE.ShaderMaterial({
            uniforms: {
                uMap: { value: null },
                uUseMap: { value: 0 },
                uFrameCols: { value: 1 },
                uFrameRows: { value: 1 },
                uPointScale: { value: 300 }
            },
            vertexShader: PARTICLE_VERTEX_SHADER,
            fragmentShader: PARTICLE_FRAGMENT_SHADER,
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending
        });

        this._points = new THREE.Points(this._geometry, this._material);
        this._points.name = 'ParticleEmitterPoints';
        this._points.frustumCulled = false;
        this._points.userData.gameObject = this;
        this._points.onBeforeRender = (renderer) => {
            this._syncPointScaleFromRenderer(renderer);
        };
        this.mesh.add(this._points);

        if (window.engineRef && window.engineRef.isEditorMode) {
            const proxyGeo = new THREE.SphereGeometry(0.35, 8, 8);
            const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
            this.pickingProxy = new THREE.Mesh(proxyGeo, proxyMat);
            this.pickingProxy.userData.isHelper = true;
            this.pickingProxy.layers.set(1);
            this.mesh.add(this.pickingProxy);
        }

        this._ensureCapacity(this.maxParticles);
        this._applySpriteTexture(window.engineRef || null);
        this._applyBlendMode();
    }

    _syncPointScaleFromRenderer(renderer) {
        const uniforms = this._material && this._material.uniforms ? this._material.uniforms : null;
        if (!uniforms || !uniforms.uPointScale) return;

        let viewportHeightCss = 0;
        let canvasHeightCss = 0;
        let canvasHeightBuffer = 0;

        if (renderer) {
            if (typeof renderer.getCurrentViewport === 'function') {
                renderer.getCurrentViewport(this._tmpViewport);
                viewportHeightCss = Number(this._tmpViewport.w) || 0;
            } else if (typeof renderer.getViewport === 'function') {
                renderer.getViewport(this._tmpViewport);
                viewportHeightCss = Number(this._tmpViewport.w) || 0;
            }

            if (typeof renderer.getSize === 'function') {
                renderer.getSize(this._tmpSizeCss);
                canvasHeightCss = Number(this._tmpSizeCss.y) || 0;
            }

            if (typeof renderer.getDrawingBufferSize === 'function') {
                renderer.getDrawingBufferSize(this._tmpSizeBuffer);
                canvasHeightBuffer = Number(this._tmpSizeBuffer.y) || 0;
            }
        }

        const effectiveViewportCss = viewportHeightCss > 0 ? viewportHeightCss : (canvasHeightCss > 0 ? canvasHeightCss : 0);
        let viewportHeightPx = 0;

        if (effectiveViewportCss > 0 && canvasHeightCss > 0 && canvasHeightBuffer > 0) {
            const cssToBufferScale = canvasHeightBuffer / canvasHeightCss;
            viewportHeightPx = effectiveViewportCss * cssToBufferScale;
        } else if (canvasHeightBuffer > 0) {
            viewportHeightPx = canvasHeightBuffer;
        } else if (effectiveViewportCss > 0) {
            viewportHeightPx = effectiveViewportCss;
        }

        const pointScale = Math.max(1, viewportHeightPx * 0.5);
        if (Number.isFinite(pointScale) && pointScale > 0) {
            uniforms.uPointScale.value = pointScale;
        }
    }

    _normalizeBlendMode(value) {
        const safe = String(value || '').trim().toLowerCase();
        if (safe === 'add' || safe === 'multiply' || safe === 'screen') return safe;
        return 'normal';
    }

    _applyBlendMode() {
        const mat = this._material;
        if (!mat) return;
        const mode = this._normalizeBlendMode(this.blendMode);
        this.blendMode = mode;

        mat.transparent = true;
        mat.depthWrite = false;
        mat.blendEquation = THREE.AddEquation;
        mat.blendEquationAlpha = THREE.AddEquation;

        if (mode === 'add') {
            mat.blending = THREE.AdditiveBlending;
        } else if (mode === 'multiply') {
            mat.blending = THREE.MultiplyBlending;
        } else if (mode === 'screen') {
            mat.blending = THREE.CustomBlending;
            mat.blendSrc = THREE.OneMinusDstColorFactor;
            mat.blendDst = THREE.OneFactor;
            mat.blendSrcAlpha = THREE.OneFactor;
            mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
        } else {
            mat.blending = THREE.NormalBlending;
        }

        mat.needsUpdate = true;
    }

    setBlendMode(mode) {
        this.blendMode = this._normalizeBlendMode(mode);
        this._applyBlendMode();
    }

    _ensureCapacity(requestedCapacity) {
        const capacity = Math.max(1, Math.floor(clampNumber(requestedCapacity, DEFAULT_MAX_PARTICLES, 1, 100000)));
        if (capacity === this._capacity) return;

        this._capacity = capacity;
        if (this._particles.length > this._capacity) {
            this._particles.length = this._capacity;
        }

        this._positions = new Float32Array(this._capacity * 3);
        this._colors = new Float32Array(this._capacity * 3);
        this._sizes = new Float32Array(this._capacity);
        this._alphas = new Float32Array(this._capacity);
        this._frames = new Float32Array(this._capacity);

        this._geometry.setAttribute('position', new THREE.BufferAttribute(this._positions, 3).setUsage(THREE.DynamicDrawUsage));
        this._geometry.setAttribute('aColor', new THREE.BufferAttribute(this._colors, 3).setUsage(THREE.DynamicDrawUsage));
        this._geometry.setAttribute('aSize', new THREE.BufferAttribute(this._sizes, 1).setUsage(THREE.DynamicDrawUsage));
        this._geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this._alphas, 1).setUsage(THREE.DynamicDrawUsage));
        this._geometry.setAttribute('aFrame', new THREE.BufferAttribute(this._frames, 1).setUsage(THREE.DynamicDrawUsage));
        this._geometry.setDrawRange(0, this._particles.length);
    }

    _applySpriteTexture(engine) {
        if (this._spriteTexture && typeof this._spriteTexture.dispose === 'function') {
            this._spriteTexture.dispose();
        }
        this._spriteTexture = null;

        const uniforms = this._material && this._material.uniforms ? this._material.uniforms : null;
        if (!uniforms) return;

        const normalizedPath = String(this.spritePath || '').trim();
        if (!normalizedPath) {
            uniforms.uMap.value = null;
            uniforms.uUseMap.value = 0;
            return;
        }

        if (engine && typeof engine.loadManagedTextureAsset === 'function') {
            this._spriteTexture = engine.loadManagedTextureAsset(normalizedPath, { flipY: false });
        } else {
            this._spriteTexture = new THREE.TextureLoader().load(normalizedPath);
            this._spriteTexture.flipY = false;
        }

        if (this._spriteTexture) {
            if ('colorSpace' in this._spriteTexture) this._spriteTexture.colorSpace = THREE.SRGBColorSpace;
            if ('encoding' in this._spriteTexture) this._spriteTexture.encoding = THREE.sRGBEncoding;
            this._spriteTexture.wrapS = THREE.ClampToEdgeWrapping;
            this._spriteTexture.wrapT = THREE.ClampToEdgeWrapping;
            uniforms.uMap.value = this._spriteTexture;
            uniforms.uUseMap.value = 1;
        } else {
            uniforms.uMap.value = null;
            uniforms.uUseMap.value = 0;
        }
    }

    setSpritePath(path, engine = null) {
        const normalized = String(path || '').replace(/\\/g, '/').trim();
        if (normalized === this.spritePath) return;
        this.spritePath = normalized;
        this._applySpriteTexture(engine || window.engineRef || null);
    }

    setMaxParticles(value) {
        this.maxParticles = Math.max(1, Math.floor(clampNumber(value, this.maxParticles, 1, 100000)));
        this._ensureCapacity(this.maxParticles);
        this._syncAttributes();
    }

    _getSpriteFrameGrid() {
        const horizontal = Math.max(1, Math.floor(clampNumber(this.spriteFrameHorizontal, 1, 1, 256)));
        const vertical = Math.max(1, Math.floor(clampNumber(this.spriteFrameVertical, 1, 1, 256)));
        return {
            horizontal,
            vertical,
            totalFrames: Math.max(1, horizontal * vertical)
        };
    }

    _getSpriteFrameRange(totalFrames) {
        const maxFrame = Math.max(0, Math.floor(totalFrames) - 1);
        const startFrame = Math.max(0, Math.min(maxFrame, Math.floor(clampNumber(this.spriteStartFrame, 0, 0, maxFrame))));
        const endFrame = Math.max(startFrame, Math.min(maxFrame, Math.floor(clampNumber(this.spriteEndFrame, maxFrame, startFrame, maxFrame))));
        return { startFrame, endFrame, frameCount: (endFrame - startFrame) + 1 };
    }

    _getSpriteAnimationMode() {
        return String(this.spriteAnimationMode || '').toLowerCase() === 'loop' ? 'loop' : 'lifetime';
    }

    _buildSpriteAnimationState() {
        const frameGrid = this._getSpriteFrameGrid();
        const frameRange = this._getSpriteFrameRange(frameGrid.totalFrames);
        return {
            startFrame: frameRange.startFrame,
            frameCount: frameRange.frameCount,
            mode: this._getSpriteAnimationMode(),
            speed: Math.max(0, clampNumber(this.spriteAnimationSpeed, 12, 0))
        };
    }

    _resolveParticleFrame(particle, animationState = null) {
        const state = animationState || this._buildSpriteAnimationState();
        const startFrame = state.startFrame;
        const frameCount = state.frameCount;

        if (frameCount <= 1) return startFrame;

        const mode = state.mode;
        if (mode === 'loop') {
            const speed = state.speed;
            if (speed <= 0) return startFrame;
            const stepped = Math.floor(Math.max(0, particle.age) * speed);
            return startFrame + (stepped % frameCount);
        }

        const lifetime = Math.max(MIN_LIFETIME, clampNumber(particle.lifetime, this.particleLifetime || 1.2, MIN_LIFETIME));
        const t = clampNumber(particle.age / lifetime, 0, 0, 1);
        const offset = Math.min(frameCount - 1, Math.floor(t * frameCount));
        return startFrame + offset;
    }

    resetParticleEmitterRuntime(clearParticles = true) {
        this._spawnAccumulator = 0;
        this._emissionElapsed = 0;
        this._nonLoopEmissionFinished = false;
        this._burstTriggered = false;
        this._activeLastFrame = false;
        this._destroyRequested = false;
        this._hasLastWorldPosition = false;
        this._simulationSpace = this.space === 'world' ? 'world' : 'local';

        if (clearParticles) {
            this._particles.length = 0;
            this._syncAttributes();
        }
    }

    _getDirectionVector() {
        const x = clampNumber(this.direction && this.direction.x, 0);
        const y = clampNumber(this.direction && this.direction.y, 1);
        const z = clampNumber(this.direction && this.direction.z, 0);
        this._tmpDirection.set(x, y, z);
        if (this._tmpDirection.lengthSq() < 0.000001) {
            this._tmpDirection.set(0, 1, 0);
        } else {
            this._tmpDirection.normalize();
        }
        return this._tmpDirection;
    }

    _setSpawnPosition(outPosition) {
        const type = String(this.shapeType || 'point').toLowerCase();
        outPosition.set(0, 0, 0);

        if (type === 'sphere') {
            const radius = Math.max(0, clampNumber(this.shapeRadius, 0.5));
            const r = Math.cbrt(Math.random()) * radius;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(1 - (2 * Math.random()));
            outPosition.set(
                r * Math.sin(phi) * Math.cos(theta),
                r * Math.cos(phi),
                r * Math.sin(phi) * Math.sin(theta)
            );
            return;
        }

        if (type === 'box') {
            const boxX = Math.max(0, clampNumber(this.shapeBox && this.shapeBox.x, 1));
            const boxY = Math.max(0, clampNumber(this.shapeBox && this.shapeBox.y, 1));
            const boxZ = Math.max(0, clampNumber(this.shapeBox && this.shapeBox.z, 1));
            outPosition.set(
                (Math.random() - 0.5) * boxX,
                (Math.random() - 0.5) * boxY,
                (Math.random() - 0.5) * boxZ
            );
            return;
        }

        if (type === 'circle') {
            const radius = Math.max(0, clampNumber(this.shapeCircleRadius, 0.5));
            const t = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * radius;
            outPosition.set(Math.cos(t) * r, 0, Math.sin(t) * r);
            return;
        }

        if (type === 'cone') {
            const radius = Math.max(0, clampNumber(this.shapeConeRadius, 0.5));
            const t = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * radius;
            outPosition.set(Math.cos(t) * r, 0, Math.sin(t) * r);
            return;
        }
    }

    _setSpawnVelocity(outVelocity) {
        const direction = this._getDirectionVector();
        outVelocity.copy(direction);

        if (String(this.shapeType || '').toLowerCase() === 'cone') {
            const coneAngle = clampNumber(this.shapeConeAngle, 22.5, 0, 89.9);
            const coneSpread = Math.tan(THREE.MathUtils.degToRad(coneAngle));
            const theta = Math.random() * Math.PI * 2;
            const radius = Math.random() * coneSpread;
            this._tmpVector.set(Math.cos(theta) * radius, 1, Math.sin(theta) * radius).normalize();

            this._tmpQuaternion.setFromUnitVectors(this._tmpUp, direction);
            outVelocity.copy(this._tmpVector.applyQuaternion(this._tmpQuaternion));
        }

        const randomSpread = Math.max(0, clampNumber(this.randomSpread, 0.25));
        if (randomSpread > 0) {
            outVelocity.x += randomSigned() * randomSpread;
            outVelocity.y += randomSigned() * randomSpread;
            outVelocity.z += randomSigned() * randomSpread;
        }

        if (outVelocity.lengthSq() < 0.000001) {
            outVelocity.set(0, 1, 0);
        } else {
            outVelocity.normalize();
        }

        const startSpeed = clampNumber(this.startSpeed, 2.5, 0);
        outVelocity.multiplyScalar(startSpeed);
    }

    _spawnParticle(animationState = null) {
        if (this._particles.length >= this._capacity) return;

        const lifetime = Math.max(MIN_LIFETIME, clampNumber(this.particleLifetime, 1.2, MIN_LIFETIME));
        const particle = {
            position: new THREE.Vector3(),
            velocity: new THREE.Vector3(),
            age: 0,
            lifetime,
            rotation: Math.random() * Math.PI * 2,
            spin: clampNumber(this.spin, 0),
            frame: 0
        };

        this._setSpawnPosition(particle.position);
        this._setSpawnVelocity(particle.velocity);

        if (this._simulationSpace === 'world' && this.mesh) {
            this.mesh.updateMatrixWorld(true);
            this._worldMatrix.copy(this.mesh.matrixWorld);
            this.mesh.getWorldQuaternion(this._worldQuaternion);
            particle.position.applyMatrix4(this._worldMatrix);
            particle.velocity.applyQuaternion(this._worldQuaternion);
        }

        particle.frame = this._resolveParticleFrame(particle, animationState);

        this._particles.push(particle);
    }

    _spawnMany(count) {
        const animationState = this._buildSpriteAnimationState();
        const spawnCount = Math.min(Math.max(0, Math.floor(count)), this._capacity - this._particles.length);
        for (let i = 0; i < spawnCount; i++) {
            this._spawnParticle(animationState);
        }
    }

    _spawnImmediateOnActivation() {
        if (this._capacity <= 0) return false;
        if (this._particles.length >= this._capacity) return false;
        if (this.emissionBurst > 0) return false; // Burst path already spawns immediately.
        const configuredRate = Math.max(0, clampNumber(this.emissionRate, 0, 0));
        if (configuredRate <= 0) return false;
        if (this._nonLoopEmissionFinished) return false;
        this._spawnMany(1);
        return true;
    }

    _syncSimulationSpace() {
        const desiredSpace = this.space === 'world' ? 'world' : 'local';
        if (desiredSpace === this._simulationSpace) return;
        if (!this.mesh) {
            this._simulationSpace = desiredSpace;
            return;
        }

        this.mesh.updateMatrixWorld(true);
        this._worldMatrix.copy(this.mesh.matrixWorld);
        this._inverseWorldMatrix.copy(this._worldMatrix).invert();
        this.mesh.getWorldQuaternion(this._worldQuaternion);
        this._inverseWorldQuaternion.copy(this._worldQuaternion).invert();

        if (desiredSpace === 'world') {
            for (let i = 0; i < this._particles.length; i++) {
                const particle = this._particles[i];
                particle.position.applyMatrix4(this._worldMatrix);
                particle.velocity.applyQuaternion(this._worldQuaternion);
            }
        } else {
            for (let i = 0; i < this._particles.length; i++) {
                const particle = this._particles[i];
                particle.position.applyMatrix4(this._inverseWorldMatrix);
                particle.velocity.applyQuaternion(this._inverseWorldQuaternion);
            }
        }

        this._simulationSpace = desiredSpace;
        this._hasLastWorldPosition = false;
    }

    _updateWorldFollowDelta() {
        if (!this.mesh || this._simulationSpace !== 'world') {
            this._hasLastWorldPosition = false;
            return;
        }

        this.mesh.updateMatrixWorld(true);
        this.mesh.getWorldPosition(this._worldPosition);

        if (!this._hasLastWorldPosition) {
            this._lastWorldPosition.copy(this._worldPosition);
            this._hasLastWorldPosition = true;
            return;
        }

        this._worldDelta.copy(this._worldPosition).sub(this._lastWorldPosition);
        this._lastWorldPosition.copy(this._worldPosition);

        if (this.followEmitter !== true) return;
        if (this._worldDelta.lengthSq() <= 0.000000001) return;

        for (let i = 0; i < this._particles.length; i++) {
            this._particles[i].position.add(this._worldDelta);
        }
    }

    _updateLifetime(dt) {
        if (!this.loop) {
            const emitDuration = Math.max(MIN_LIFETIME, clampNumber(this.particleLifetime, 1.2, MIN_LIFETIME));
            this._emissionElapsed += dt;
            if (this._emissionElapsed >= emitDuration) {
                this._nonLoopEmissionFinished = true;
            }
        }
    }

    _updateEmission(dt) {
        if (!this._burstTriggered && this.emissionBurst > 0) {
            this._spawnMany(this.emissionBurst);
            this._burstTriggered = true;
        }

        if (this._nonLoopEmissionFinished) return;

        const configuredRate = Math.max(0, clampNumber(this.emissionRate, 0, 0));
        if (configuredRate <= 0) return;

        const lifetime = Math.max(MIN_LIFETIME, clampNumber(this.particleLifetime, 1.2, MIN_LIFETIME));
        const maxStableRate = Math.max(0, this._capacity / lifetime);
        const emissionRate = Math.min(configuredRate, maxStableRate);
        if (!Number.isFinite(emissionRate) || emissionRate <= 0) return;

        const spawnInterval = 1 / emissionRate;
        this._spawnAccumulator += dt;

        const availableSlots = Math.max(0, this._capacity - this._particles.length);
        if (availableSlots <= 0) {
            // Don't build a huge backlog while full, but keep one interval buffered
            // so emission resumes smoothly as soon as a slot opens.
            this._spawnAccumulator = Math.min(this._spawnAccumulator, spawnInterval);
            return;
        }

        const spawnCount = Math.min(availableSlots, Math.floor(this._spawnAccumulator / spawnInterval));
        if (spawnCount <= 0) return;

        this._spawnAccumulator -= spawnCount * spawnInterval;
        if (!Number.isFinite(this._spawnAccumulator) || this._spawnAccumulator < 0) {
            this._spawnAccumulator = 0;
        }
        this._spawnMany(spawnCount);
    }

    _simulateParticles(dt) {
        const animationState = this._buildSpriteAnimationState();
        const accelX = clampNumber(this.acceleration && this.acceleration.x, 0);
        const accelY = clampNumber(this.acceleration && this.acceleration.y, 0);
        const accelZ = clampNumber(this.acceleration && this.acceleration.z, 0);
        const gravityX = clampNumber(this.gravity && this.gravity.x, 0);
        const gravityY = clampNumber(this.gravity && this.gravity.y, -2.5);
        const gravityZ = clampNumber(this.gravity && this.gravity.z, 0);
        const drag = Math.max(0, clampNumber(this.drag, 0));
        const dragFactor = Math.max(0, 1 - (drag * dt));

        for (let i = this._particles.length - 1; i >= 0; i--) {
            const particle = this._particles[i];
            particle.age += dt;

            if (particle.age >= particle.lifetime) {
                const lastIndex = this._particles.length - 1;
                if (i !== lastIndex) this._particles[i] = this._particles[lastIndex];
                this._particles.pop();
                continue;
            }

            particle.velocity.x = (particle.velocity.x + (accelX + gravityX) * dt) * dragFactor;
            particle.velocity.y = (particle.velocity.y + (accelY + gravityY) * dt) * dragFactor;
            particle.velocity.z = (particle.velocity.z + (accelZ + gravityZ) * dt) * dragFactor;

            particle.position.x += particle.velocity.x * dt;
            particle.position.y += particle.velocity.y * dt;
            particle.position.z += particle.velocity.z * dt;

            particle.rotation += particle.spin * dt;

            particle.frame = this._resolveParticleFrame(particle, animationState);
        }
    }

    _syncAttributes() {
        const liveCount = this._particles.length;
        this._geometry.setDrawRange(0, liveCount);

        const startSize = Math.max(MIN_PARTICLE_SIZE, clampNumber(this.startSize, 0.12, MIN_PARTICLE_SIZE));
        const endSize = Math.max(0, clampNumber(this.endSize, 0.02, 0));
        const startOpacity = clampNumber(this.startOpacity, 1, 0, 1);
        const endOpacity = clampNumber(this.endOpacity, 0, 0, 1);
        this._startColorObj.set(clampNumber(this.startColor, 0xffffff, 0, 0xffffff));
        this._endColorObj.set(clampNumber(this.endColor, 0xffc477, 0, 0xffffff));

        const renderWorldSpace = this._simulationSpace === 'world' && this.mesh;
        if (renderWorldSpace) {
            this.mesh.updateMatrixWorld(true);
            this._inverseWorldMatrix.copy(this.mesh.matrixWorld).invert();
        }

        for (let i = 0; i < liveCount; i++) {
            const particle = this._particles[i];
            const t = clampNumber(particle.age / particle.lifetime, 0, 0, 1);
            const baseIndex = i * 3;
            if (renderWorldSpace) {
                this._tmpRenderPosition.copy(particle.position).applyMatrix4(this._inverseWorldMatrix);
                this._positions[baseIndex] = this._tmpRenderPosition.x;
                this._positions[baseIndex + 1] = this._tmpRenderPosition.y;
                this._positions[baseIndex + 2] = this._tmpRenderPosition.z;
            } else {
                this._positions[baseIndex] = particle.position.x;
                this._positions[baseIndex + 1] = particle.position.y;
                this._positions[baseIndex + 2] = particle.position.z;
            }

            this._tmpColor.copy(this._startColorObj).lerp(this._endColorObj, t);
            this._colors[baseIndex] = this._tmpColor.r;
            this._colors[baseIndex + 1] = this._tmpColor.g;
            this._colors[baseIndex + 2] = this._tmpColor.b;

            this._sizes[i] = Math.max(MIN_PARTICLE_SIZE, lerp(startSize, endSize, t));
            this._alphas[i] = clampNumber(lerp(startOpacity, endOpacity, t), 1, 0, 1);
            this._frames[i] = particle.frame || 0;
        }

        const attributes = this._geometry.attributes;
        if (attributes.position) attributes.position.needsUpdate = true;
        if (attributes.aColor) attributes.aColor.needsUpdate = true;
        if (attributes.aSize) attributes.aSize.needsUpdate = true;
        if (attributes.aAlpha) attributes.aAlpha.needsUpdate = true;
        if (attributes.aFrame) attributes.aFrame.needsUpdate = true;
        if (this._material && this._material.uniforms) {
            const frameGrid = this._getSpriteFrameGrid();
            if (this._material.uniforms.uFrameCols) this._material.uniforms.uFrameCols.value = frameGrid.horizontal;
            if (this._material.uniforms.uFrameRows) this._material.uniforms.uFrameRows.value = frameGrid.vertical;
        }
    }

    updateParticleEmitter(deltaTime, engine = null) {
        const dt = clampNumber(deltaTime, 0, 0);
        if (dt <= 0) return;

        const active = this.enabled !== false && this.particleEnabled !== false;
        if (!active) {
            if (this._activeLastFrame) {
                this._particles.length = 0;
                this._syncAttributes();
            }
            this._activeLastFrame = false;
            return;
        }

        if (!this._activeLastFrame) {
            this.resetParticleEmitterRuntime(true);
            this._activeLastFrame = true;
            const spawnedImmediate = this._spawnImmediateOnActivation();
            if (spawnedImmediate) {
                // Treat the immediate particle as the first scheduled emission pulse.
                // Without this compensation, low-rate one-shot setups (loop off)
                // can emit one extra particle near the end of the emission window.
                const configuredRate = Math.max(0, clampNumber(this.emissionRate, 0, 0));
                if (configuredRate > 0) {
                    const spawnInterval = 1 / configuredRate;
                    this._spawnAccumulator = -spawnInterval;
                }
            }
        }

        this._ensureCapacity(this.maxParticles);
        this._syncSimulationSpace();
        this._updateWorldFollowDelta();
        this._updateLifetime(dt);
        this._updateEmission(dt);
        this._simulateParticles(dt);
        this._syncAttributes();

        if (!this.loop && this._nonLoopEmissionFinished && this._particles.length === 0 && this.destroyWhenFinished) {
            if (engine && engine.isPlaying) {
                this._destroyRequested = true;
            } else {
                this.enabled = false;
                this._activeLastFrame = false;
            }
        }
    }

    toJSON() {
        const data = super.toJSON();
        data.type = 'ParticleEmitter';
        data.particle = {
            particleEnabled: this.particleEnabled,
            emissionRate: this.emissionRate,
            emissionBurst: this.emissionBurst,
            particleLifetime: this.particleLifetime,
            maxParticles: this.maxParticles,

            shapeType: this.shapeType,
            shapeRadius: this.shapeRadius,
            shapeBox: {
                x: clampNumber(this.shapeBox && this.shapeBox.x, 1),
                y: clampNumber(this.shapeBox && this.shapeBox.y, 1),
                z: clampNumber(this.shapeBox && this.shapeBox.z, 1)
            },
            shapeConeAngle: this.shapeConeAngle,
            shapeConeRadius: this.shapeConeRadius,
            shapeCircleRadius: this.shapeCircleRadius,

            startSpeed: this.startSpeed,
            direction: {
                x: clampNumber(this.direction && this.direction.x, 0),
                y: clampNumber(this.direction && this.direction.y, 1),
                z: clampNumber(this.direction && this.direction.z, 0)
            },
            gravity: {
                x: clampNumber(this.gravity && this.gravity.x, 0),
                y: clampNumber(this.gravity && this.gravity.y, -2.5),
                z: clampNumber(this.gravity && this.gravity.z, 0)
            },
            acceleration: {
                x: clampNumber(this.acceleration && this.acceleration.x, 0),
                y: clampNumber(this.acceleration && this.acceleration.y, 0),
                z: clampNumber(this.acceleration && this.acceleration.z, 0)
            },
            drag: this.drag,
            randomSpread: this.randomSpread,

            spritePath: this.spritePath,
            blendMode: this._normalizeBlendMode(this.blendMode),
            startSize: this.startSize,
            endSize: this.endSize,
            startColor: this.startColor,
            endColor: this.endColor,
            startOpacity: this.startOpacity,
            endOpacity: this.endOpacity,
            spin: this.spin,

            spriteFrameHorizontal: this.spriteFrameHorizontal,
            spriteFrameVertical: this.spriteFrameVertical,
            spriteStartFrame: this.spriteStartFrame,
            spriteEndFrame: this.spriteEndFrame,
            spriteAnimationMode: this._getSpriteAnimationMode(),
            spriteAnimationSpeed: this.spriteAnimationSpeed,

            loop: this.loop,
            space: this.space,
            followEmitter: this.followEmitter,
            collision: this.collision,
            destroyWhenFinished: this.destroyWhenFinished
        };
        return data;
    }

    fromJSON(data) {
        super.fromJSON(data);
        const particle = (data && typeof data === 'object' && data.particle && typeof data.particle === 'object')
            ? data.particle
            : {};

        this.particleEnabled = particle.particleEnabled !== false;
        this.emissionRate = clampNumber(particle.emissionRate, this.emissionRate, 0);
        this.emissionBurst = Math.max(0, Math.floor(clampNumber(particle.emissionBurst, this.emissionBurst, 0)));
        this.particleLifetime = Math.max(MIN_LIFETIME, clampNumber(particle.particleLifetime, this.particleLifetime, MIN_LIFETIME));
        this.maxParticles = Math.max(1, Math.floor(clampNumber(particle.maxParticles, this.maxParticles, 1, 100000)));

        this.shapeType = String(particle.shapeType || this.shapeType || 'point');
        this.shapeRadius = Math.max(0, clampNumber(particle.shapeRadius, this.shapeRadius, 0));
        this.shapeBox = {
            x: Math.max(0, clampNumber(particle.shapeBox && particle.shapeBox.x, this.shapeBox.x, 0)),
            y: Math.max(0, clampNumber(particle.shapeBox && particle.shapeBox.y, this.shapeBox.y, 0)),
            z: Math.max(0, clampNumber(particle.shapeBox && particle.shapeBox.z, this.shapeBox.z, 0))
        };
        this.shapeConeAngle = clampNumber(particle.shapeConeAngle, this.shapeConeAngle, 0, 89.9);
        this.shapeConeRadius = Math.max(0, clampNumber(particle.shapeConeRadius, this.shapeConeRadius, 0));
        this.shapeCircleRadius = Math.max(0, clampNumber(particle.shapeCircleRadius, this.shapeCircleRadius, 0));

        this.startSpeed = Math.max(0, clampNumber(particle.startSpeed, this.startSpeed, 0));
        this.direction = {
            x: clampNumber(particle.direction && particle.direction.x, this.direction.x),
            y: clampNumber(particle.direction && particle.direction.y, this.direction.y),
            z: clampNumber(particle.direction && particle.direction.z, this.direction.z)
        };
        this.gravity = {
            x: clampNumber(particle.gravity && particle.gravity.x, this.gravity.x),
            y: clampNumber(particle.gravity && particle.gravity.y, this.gravity.y),
            z: clampNumber(particle.gravity && particle.gravity.z, this.gravity.z)
        };
        this.acceleration = {
            x: clampNumber(particle.acceleration && particle.acceleration.x, this.acceleration.x),
            y: clampNumber(particle.acceleration && particle.acceleration.y, this.acceleration.y),
            z: clampNumber(particle.acceleration && particle.acceleration.z, this.acceleration.z)
        };
        this.drag = Math.max(0, clampNumber(particle.drag, this.drag, 0));
        this.randomSpread = Math.max(0, clampNumber(particle.randomSpread, this.randomSpread, 0));

        this.spritePath = String(particle.spritePath || '').replace(/\\/g, '/').trim();
        this.blendMode = this._normalizeBlendMode(particle.blendMode || this.blendMode);
        this.startSize = Math.max(MIN_PARTICLE_SIZE, clampNumber(particle.startSize, this.startSize, MIN_PARTICLE_SIZE));
        this.endSize = Math.max(0, clampNumber(particle.endSize, this.endSize, 0));
        this.startColor = clampNumber(particle.startColor, this.startColor, 0, 0xffffff);
        this.endColor = clampNumber(particle.endColor, this.endColor, 0, 0xffffff);
        this.startOpacity = clampNumber(particle.startOpacity, this.startOpacity, 0, 1);
        this.endOpacity = clampNumber(particle.endOpacity, this.endOpacity, 0, 1);
        this.spin = clampNumber(particle.spin, this.spin);

        this.spriteFrameHorizontal = Math.max(1, Math.floor(clampNumber(particle.spriteFrameHorizontal, this.spriteFrameHorizontal, 1, 256)));
        this.spriteFrameVertical = Math.max(1, Math.floor(clampNumber(particle.spriteFrameVertical, this.spriteFrameVertical, 1, 256)));
        this.spriteStartFrame = Math.max(0, Math.floor(clampNumber(particle.spriteStartFrame, this.spriteStartFrame, 0)));
        this.spriteEndFrame = Math.max(this.spriteStartFrame, Math.floor(clampNumber(particle.spriteEndFrame, this.spriteEndFrame, this.spriteStartFrame)));
        this.spriteAnimationMode = String(particle.spriteAnimationMode || this.spriteAnimationMode || 'lifetime').toLowerCase() === 'loop'
            ? 'loop'
            : 'lifetime';
        this.spriteAnimationSpeed = Math.max(0, clampNumber(particle.spriteAnimationSpeed, this.spriteAnimationSpeed, 0));
        const loadedGrid = this._getSpriteFrameGrid();
        const loadedRange = this._getSpriteFrameRange(loadedGrid.totalFrames);
        this.spriteStartFrame = loadedRange.startFrame;
        this.spriteEndFrame = loadedRange.endFrame;

        this.loop = particle.loop !== false;
        this.space = String(particle.space || this.space || 'local') === 'world' ? 'world' : 'local';
        this.followEmitter = particle.followEmitter === true;
        this.collision = !!particle.collision;
        this.destroyWhenFinished = !!particle.destroyWhenFinished;

        this._ensureCapacity(this.maxParticles);
        this._applySpriteTexture(window.engineRef || null);
        this._applyBlendMode();
        this.resetParticleEmitterRuntime(true);
    }

    onRemove() {
        if (this._points && this._points.parent) {
            this._points.parent.remove(this._points);
        }
        if (this._points) {
            this._points.onBeforeRender = null;
        }
        if (this._geometry && typeof this._geometry.dispose === 'function') {
            this._geometry.dispose();
        }
        if (this._material && typeof this._material.dispose === 'function') {
            this._material.dispose();
        }
        if (this._spriteTexture && typeof this._spriteTexture.dispose === 'function') {
            this._spriteTexture.dispose();
        }
    }
}
