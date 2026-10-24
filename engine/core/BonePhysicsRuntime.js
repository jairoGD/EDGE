const MAX_CHILD_DEPTH = 32;

const PRESETS = {
    hair: {
        intensity: 0.9,
        stiffness: 0.28,
        damping: 0.55,
        weight: 0.35,
        maxAngle: 45
    },
    cloth: {
        intensity: 0.8,
        stiffness: 0.18,
        damping: 0.68,
        weight: 0.7,
        maxAngle: 60
    },
    spring: {
        intensity: 1,
        stiffness: 0.5,
        damping: 0.35,
        weight: 0,
        maxAngle: 30
    },
    silk: {
        intensity: 0.95,
        stiffness: 0.12,
        damping: 0.28,
        weight: 0,
        maxAngle: 75
    },
    weightless: {
        intensity: 1,
        stiffness: 0.22,
        damping: 0.16,
        weight: 0,
        maxAngle: 90
    },
    jelly: {
        intensity: 0.9,
        stiffness: 0.25,
        damping: 0.5,
        weight: 0.3,
        maxAngle: 65
    },
    rubber: {
        intensity: 0.75,
        stiffness: 0.68,
        damping: 0.4,
        weight: 0.1,
        maxAngle: 35
    }
};

export const BONE_PHYSICS_PRESETS = Object.freeze(Object.fromEntries(
    Object.entries(PRESETS).map(([key, value]) => [key, Object.freeze({ ...value })])
));

function clampNumber(value, fallback, min, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(max, Math.max(min, numeric));
}

function normalizePreset(value) {
    const token = String(value || 'hair').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(PRESETS, token) ? token : 'hair';
}

function normalizeSimulationRate(value) {
    const rate = String(value || 'default').toLowerCase();
    return ['default', '30', '60', '120', 'custom'].includes(rate) ? rate : 'default';
}

export function createBonePhysicsPresetSettings(preset = 'hair', overrides = {}) {
    const normalizedPreset = normalizePreset(preset);
    return normalizeBonePhysicsSettings({
        ...PRESETS[normalizedPreset],
        active: true,
        enabled: true,
        ...overrides,
        preset: normalizedPreset
    }, overrides.boneName || '');
}

export function normalizeBonePhysicsSettings(value = {}, fallbackBoneName = '') {
    const source = value && typeof value === 'object' ? value : {};
    const preset = normalizePreset(source.preset);
    const defaults = PRESETS[preset];
    return {
        boneName: String(source.boneName || fallbackBoneName || '').trim(),
        active: source.active !== false,
        enabled: source.enabled === true,
        whileRunAnim: source.whileRunAnim === true,
        simulationRate: normalizeSimulationRate(source.simulationRate),
        customSimulationFPS: Math.round(clampNumber(source.customSimulationFPS, 45, 15, 240)),
        preset,
        childDepth: Math.round(clampNumber(source.childDepth, 0, 0, MAX_CHILD_DEPTH)),
        intensity: clampNumber(source.intensity, defaults.intensity, 0, 1),
        stiffness: clampNumber(source.stiffness, defaults.stiffness, 0, 1),
        damping: clampNumber(source.damping, defaults.damping, 0, 1),
        weight: clampNumber(source.weight, defaults.weight, 0, 2),
        maxAngle: clampNumber(source.maxAngle, defaults.maxAngle, 0, 180)
    };
}

export function normalizeBonePhysicsSettingsList(value) {
    if (!Array.isArray(value)) return [];
    const byName = new Map();
    value.forEach((entry) => {
        const normalized = normalizeBonePhysicsSettings(entry);
        if (normalized.boneName) byName.set(normalized.boneName, normalized);
    });
    return [...byName.values()];
}

export function findBonePhysicsSettings(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return null;
    const settings = normalizeBonePhysicsSettingsList(owner.bonePhysics);
    return settings.find((entry) => entry.boneName === name) || null;
}

export function upsertBonePhysicsSettings(owner, boneName, patch = {}) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return null;
    const settings = normalizeBonePhysicsSettingsList(owner.bonePhysics);
    const index = settings.findIndex((entry) => entry.boneName === name);
    const current = index >= 0 ? settings[index] : createBonePhysicsPresetSettings(patch.preset || 'hair', { boneName: name });
    const next = normalizeBonePhysicsSettings({ ...current, ...patch, boneName: name }, name);
    if (index >= 0) settings[index] = next;
    else settings.push(next);
    owner.bonePhysics = settings;
    return next;
}

export function removeBonePhysicsSettings(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return false;
    const settings = normalizeBonePhysicsSettingsList(owner.bonePhysics);
    const filtered = settings.filter((entry) => entry.boneName !== name);
    if (filtered.length === settings.length) return false;
    owner.bonePhysics = filtered;
    return true;
}

export function collectBonePhysicsBones(rootBone, childDepth = 0) {
    if (!rootBone || rootBone.isBone !== true) return [];
    const maxDepth = Math.round(clampNumber(childDepth, 0, 0, MAX_CHILD_DEPTH));
    const result = [];
    const queue = [{ bone: rootBone, depth: 0 }];
    while (queue.length > 0) {
        const current = queue.shift();
        result.push(current.bone);
        if (current.depth >= maxDepth) continue;
        const children = Array.isArray(current.bone.children)
            ? current.bone.children.filter((child) => child && child.isBone === true)
            : [];
        children.forEach((bone) => queue.push({ bone, depth: current.depth + 1 }));
    }
    return result;
}

function resolveBoneByName(owner, boneName) {
    if (!owner || !owner.mesh || !boneName) return null;
    const direct = typeof owner.mesh.getObjectByName === 'function'
        ? owner.mesh.getObjectByName(boneName)
        : null;
    if (direct && direct.isBone === true) return direct;
    let result = null;
    if (typeof owner.mesh.traverse === 'function') {
        owner.mesh.traverse((node) => {
            if (!result && node && node.isBone === true && String(node.name || '') === boneName) result = node;
        });
    }
    return result;
}

export function shouldSimulateBonePhysics(settings, animationPlaying = false) {
    return !!settings && settings.active !== false
        && (settings.enabled === true || animationPlaying === true);
}

function buildBoneAssignments(owner, settings) {
    const assignments = new Map();
    settings.forEach((entry) => {
        if (entry.active === false) return;
        const root = resolveBoneByName(owner, entry.boneName);
        if (!root) return;
        const queue = [{ bone: root, depth: 0 }];
        while (queue.length > 0) {
            const current = queue.shift();
            const assigned = assignments.get(current.bone);
            if (!assigned || current.depth < assigned.depth) {
                assignments.set(current.bone, { settings: entry, depth: current.depth });
            }
            if (current.depth >= entry.childDepth) continue;
            const children = Array.isArray(current.bone.children)
                ? current.bone.children.filter((child) => child && child.isBone === true)
                : [];
            children.forEach((bone) => queue.push({ bone, depth: current.depth + 1 }));
        }
    });

    const ordered = [];
    if (owner && owner.mesh && typeof owner.mesh.traverse === 'function') {
        owner.mesh.traverse((node) => {
            const assigned = assignments.get(node);
            if (assigned) ordered.push({ bone: node, settings: assigned.settings });
        });
    }
    return ordered;
}

export class BonePhysicsRuntime {
    constructor(THREE) {
        this.THREE = THREE;
        this.states = new Map();
        this.gravity = THREE ? new THREE.Vector3(0, -9.81, 0) : null;
    }

    _stateKey(bone) {
        return String(bone && (bone.uuid || bone.name) || '');
    }

    _restoreState(state) {
        if (!state || !state.bone || !state.sourceQuaternion) return;
        state.bone.quaternion.copy(state.sourceQuaternion);
        if (typeof state.bone.updateMatrix === 'function') state.bone.updateMatrix();
        if (typeof state.bone.updateWorldMatrix === 'function') state.bone.updateWorldMatrix(true, true);
    }

    prepare(preserveExternalChanges = false, animationPlaying = true) {
        this.states.forEach((state) => {
            if ((state.whileRunAnim || state.pauseWhenStopped) && !animationPlaying) return;
            if (preserveExternalChanges
                && state.outputQuaternion
                && state.bone?.quaternion?.angleTo?.(state.outputQuaternion) > 1e-5) {
                state.sourceQuaternion.copy(state.bone.quaternion);
            }
            this._restoreState(state);
        });
    }

    reset(restore = true) {
        if (restore) this.prepare();
        this.states.clear();
    }

    _getLocalTipVector(bone) {
        const THREE = this.THREE;
        const child = Array.isArray(bone.children)
            ? bone.children.find((entry) => entry && entry.isBone === true && entry.position && entry.position.lengthSq() > 1e-10)
            : null;
        if (child) return child.position.clone();
        const fallbackLength = bone.position && typeof bone.position.length === 'function'
            ? Math.max(0.05, bone.position.length())
            : 0.1;
        return new THREE.Vector3(0, fallbackLength, 0);
    }

    _limitDirection(animatedDirection, simulatedDirection, maxAngleRadians) {
        const THREE = this.THREE;
        const animatedNormal = animatedDirection.clone().normalize();
        const simulatedNormal = simulatedDirection.clone().normalize();
        const angle = animatedNormal.angleTo(simulatedNormal);
        if (!Number.isFinite(angle) || angle <= maxAngleRadians || angle <= 1e-8) return simulatedNormal;
        const rotation = new THREE.Quaternion().setFromUnitVectors(animatedNormal, simulatedNormal);
        const limitedRotation = new THREE.Quaternion().identity().slerp(rotation, maxAngleRadians / angle);
        return animatedNormal.applyQuaternion(limitedRotation).normalize();
    }

    _getAnimatedFrame(bone, sourceQuaternion) {
        const THREE = this.THREE;
        if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(true, false);
        const rootPosition = bone.getWorldPosition(new THREE.Vector3());
        const parentWorldQuaternion = bone.parent && typeof bone.parent.getWorldQuaternion === 'function'
            ? bone.parent.getWorldQuaternion(new THREE.Quaternion())
            : new THREE.Quaternion();
        const animatedWorldQuaternion = parentWorldQuaternion.clone().multiply(sourceQuaternion).normalize();
        const worldScale = typeof bone.getWorldScale === 'function'
            ? bone.getWorldScale(new THREE.Vector3(1, 1, 1))
            : new THREE.Vector3(1, 1, 1);
        const animatedDirection = this._getLocalTipVector(bone).multiply(worldScale).applyQuaternion(animatedWorldQuaternion);
        return {
            rootPosition,
            parentWorldQuaternion,
            animatedWorldQuaternion,
            animatedDirection,
            boneLength: Math.max(0.001, animatedDirection.length()),
            animatedTip: rootPosition.clone().add(animatedDirection)
        };
    }

    _integrateStep(state, frame, sourceQuaternion, entry, dt) {
        const THREE = this.THREE;
        const previousTip = state.tipPosition.clone();
        const springForce = Math.max(0, entry.stiffness) * 60;
        state.velocity.addScaledVector(frame.animatedTip.clone().sub(state.tipPosition), springForce * dt);
        state.velocity.addScaledVector(this.gravity, Math.max(0, entry.weight) * dt);
        state.velocity.multiplyScalar(Math.exp(-Math.max(0, entry.damping) * 12 * dt));
        state.tipPosition.addScaledVector(state.velocity, dt);

        let simulatedDirection = state.tipPosition.clone().sub(frame.rootPosition);
        if (simulatedDirection.lengthSq() <= 1e-10) simulatedDirection.copy(frame.animatedDirection);
        simulatedDirection = this._limitDirection(
            frame.animatedDirection,
            simulatedDirection,
            THREE.MathUtils.degToRad(entry.maxAngle)
        ).multiplyScalar(frame.boneLength);
        state.tipPosition.copy(frame.rootPosition).add(simulatedDirection);
        state.velocity.copy(state.tipPosition).sub(previousTip).divideScalar(dt);

        const rotationDelta = new THREE.Quaternion().setFromUnitVectors(
            frame.animatedDirection.clone().normalize(),
            simulatedDirection.clone().normalize()
        );
        const desiredWorldQuaternion = rotationDelta.multiply(frame.animatedWorldQuaternion).normalize();
        const desiredLocalQuaternion = frame.parentWorldQuaternion.clone().invert().multiply(desiredWorldQuaternion).normalize();
        return sourceQuaternion.clone().slerp(desiredLocalQuaternion, entry.intensity);
    }

    update(owner, deltaTime, rawSettings, animationPlaying = false) {
        const THREE = this.THREE;
        if (!THREE || !owner || !owner.mesh) return false;
        const dt = Math.min(1 / 20, Math.max(1 / 240, Number(deltaTime) || (1 / 60)));
        const settings = normalizeBonePhysicsSettingsList(rawSettings);
        const assignments = buildBoneAssignments(owner, settings);
        const activeKeys = new Set(assignments.filter(({ bone, settings: entry }) => {
            if (shouldSimulateBonePhysics(entry, animationPlaying)) return true;
            return this.states.get(this._stateKey(bone))?.pauseWhenStopped === true;
        }).map(({ bone }) => this._stateKey(bone)));

        this.states.forEach((state, key) => {
            if (activeKeys.has(key)) return;
            this._restoreState(state);
            this.states.delete(key);
        });
        if (assignments.length === 0) return false;

        let active = false;
        assignments.forEach(({ bone, settings: entry }) => {
            if (!bone.quaternion || !bone.position) return;
            const key = this._stateKey(bone);
            if (!activeKeys.has(key)) return;
            const pausedState = this.states.get(key);
            if (!shouldSimulateBonePhysics(entry, animationPlaying)
                || (entry.whileRunAnim && !animationPlaying)) {
                if (pausedState?.bone === bone && pausedState.outputQuaternion) {
                    bone.quaternion.copy(pausedState.outputQuaternion);
                    if (typeof bone.updateMatrix === 'function') bone.updateMatrix();
                    if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(false, true);
                    active = true;
                }
                return;
            }
            active = true;
            const sourceQuaternion = bone.quaternion.clone();
            const rate = entry.simulationRate === 'custom'
                ? entry.customSimulationFPS
                : Number(entry.simulationRate);
            const fixedStep = Number.isFinite(rate) && rate > 0 ? 1 / rate : 0;
            let state = this.states.get(key);
            if (!state || state.bone !== bone) {
                const frame = this._getAnimatedFrame(bone, sourceQuaternion);
                state = {
                    bone,
                    tipPosition: frame.animatedTip.clone(),
                    velocity: new THREE.Vector3(),
                    sourceQuaternion: sourceQuaternion.clone(),
                    outputQuaternion: sourceQuaternion.clone(),
                    previousDelta: new THREE.Quaternion(),
                    currentDelta: new THREE.Quaternion(),
                    accumulator: 0,
                    fixedStep,
                    hasFixedStep: false,
                    whileRunAnim: entry.whileRunAnim,
                    pauseWhenStopped: entry.enabled !== true
                };
                this.states.set(key, state);
            }
            state.whileRunAnim = entry.whileRunAnim;
            state.pauseWhenStopped = entry.enabled !== true;
            if (state.fixedStep !== fixedStep) {
                state.fixedStep = fixedStep;
                state.accumulator = 0;
                state.currentDelta.copy(state.sourceQuaternion).invert().multiply(state.outputQuaternion);
                state.previousDelta.copy(state.currentDelta);
                state.hasFixedStep = fixedStep > 0;
            }

            if (fixedStep > 0) {
                const elapsed = Math.max(0, Math.min(0.1, Number(deltaTime) || (1 / 60)));
                state.accumulator = Math.min(state.accumulator + elapsed, fixedStep * 8);
                const steps = Math.min(8, Math.floor((state.accumulator + 1e-9) / fixedStep));
                if (steps > 0) {
                    const frame = this._getAnimatedFrame(bone, sourceQuaternion);
                    for (let step = 0; step < steps; step++) {
                        state.previousDelta.copy(state.currentDelta);
                        const simulatedOutput = this._integrateStep(state, frame, sourceQuaternion, entry, fixedStep);
                        state.currentDelta.copy(sourceQuaternion).invert().multiply(simulatedOutput);
                        if (!state.hasFixedStep) state.previousDelta.copy(state.currentDelta);
                        state.hasFixedStep = true;
                    }
                    state.accumulator -= steps * fixedStep;
                }
                const alpha = Math.min(1, state.accumulator / fixedStep);
                const displayedDelta = state.previousDelta.clone().slerp(state.currentDelta, alpha);
                bone.quaternion.copy(sourceQuaternion).multiply(displayedDelta);
            } else {
                const frame = this._getAnimatedFrame(bone, sourceQuaternion);
                bone.quaternion.copy(this._integrateStep(state, frame, sourceQuaternion, entry, dt));
            }
            state.sourceQuaternion.copy(sourceQuaternion);
            state.outputQuaternion.copy(bone.quaternion);

            if (typeof bone.updateMatrix === 'function') bone.updateMatrix();
            if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(false, true);
        });
        return active;
    }
}
