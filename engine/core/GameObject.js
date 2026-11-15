
import * as THREE from 'three';
import { syncCharacterKinematicPose } from './character/CharacterTeleport.js?v=1';
import { SceneObject } from './SceneObject.js?v=19';
import {
    BonePhysicsRuntime,
    findBonePhysicsSettings,
    normalizeBonePhysicsSettingsList,
    removeBonePhysicsSettings,
    upsertBonePhysicsSettings
} from './BonePhysicsRuntime.js?v=7';
import {
    findEditorBoneIKSettings,
    normalizeEditorBoneIKSettingsList,
    removeEditorBoneIKSettings,
    upsertEditorBoneIKSettings
} from '../shared/EditorBoneIK.js?v=10';
import {
    addEditorBoneChildOfSettings,
    getEditorBoneChildOfSettings,
    normalizeEditorBoneChildOfSettingsList,
    removeEditorBoneChildOfSettings,
    updateEditorBoneChildOfSettings
} from '../shared/EditorBoneChildOf.js?v=5';
import {
    addEditorBoneDampedTrackSettings,
    getEditorBoneDampedTrackSettings,
    normalizeEditorBoneDampedTrackSettingsList,
    removeEditorBoneDampedTrackSettings,
    updateEditorBoneDampedTrackSettings
} from '../shared/EditorBoneDampedTrack.js?v=1';
import { applyActionCurveHandlesToClip } from '../shared/ActionCurveHandles.js?v=6';
import {
    getAdditiveObjectMotionOffset,
    saveAdditiveObjectMotionBase,
    syncAdditiveObjectMotionCollider,
    updateActionMixerWithAdditiveMotion
} from './animation/AdditiveObjectMotion.js?v=1';
import {
    addVirtualBoneConstraint,
    captureVirtualBoneConstraints,
    normalizeVirtualBoneConstraints,
    removeVirtualBoneConstraint,
    syncVirtualBoneConstraints
} from '../shared/VirtualBoneConstraint.js?v=1';
import { resolveActionPlaybackArguments } from './ActionPlaybackArguments.js?v=1';
import { GPUInstancer } from './GPUInstancer.js?v=8';
import { installPythonKeywordArgumentSupport } from './PythonKeywordArguments.js?v=2';
import { simplifyMeshCollider } from './physics/MeshColliderSimplifier.js?v=1';
import { CollisionLayers, collisionBits, DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, rapierCollisionGroups } from './physics/CollisionGroups.js';

export class GameObject extends SceneObject {
    get collisionGroup() {
        return this._collisionGroupView ||= new CollisionLayers(this, 'collisionGroup');
    }
    set collisionGroup(value) {
        this._collisionGroup = collisionBits(value, DEFAULT_COLLISION_GROUP);
        this._updateCollisionGroups();
    }

    get collisionMask() {
        return this._collisionMaskView ||= new CollisionLayers(this, 'collisionMask');
    }
    set collisionMask(value) {
        this._collisionMask = collisionBits(value, DEFAULT_COLLISION_MASK);
        this._updateCollisionGroups();
    }

    _updateCollisionGroups() {
        const groups = rapierCollisionGroups(this);
        if (this.body) {
            const count = typeof this.body.numColliders === 'function' ? this.body.numColliders() : 0;
            for (let i = 0; i < count; i++) this.body.collider(i)?.setCollisionGroups?.(groups);
            if (count === 0) this.collider?.setCollisionGroups?.(groups);
        }
        this.gpuInstancer?.updateCollisionGroups?.(groups);
    }

    get animator() {
        return this.animatorPath ? this._engine?.animatorRuntime?.controller(this) || null : null;
    }

    constructor(name = 'GameObject', uuid = null) {
        super();
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'GameObject';
        this.enabled = true;
        this.invisible = false;
        this.runtimeInvisible = false;
        this.editorShowBones = false;
        this.editorRenderMode = 'Shaded';
        this.editorUnpickable = false;
        this.meshPath = null; // Path to the 3D model file (e.g., .fbx)
        this.editableMesh = null; // Per-object polygon mesh for edited primitives
        this.animatorPath = null; // Assigned .anmtr asset
        this.meshAssetUUID = null; // UUID of the source asset file (for rescue)
        this.materialPath = null; // DEPRECATED: Use materialSlots[0]
        this.materialSlots = []; // Array of material paths (.mat)
        this.materialSlotNames = []; // Array of material names from the source model (parallel to materialSlots)
        this.materialUUIDs = []; // Array of material UUIDs (parallel to materialSlots, for rescue)
        this.meshVisibilityOverrides = [];
        this.blendShapeOverrides = {};
        this.boneShapeOverrides = [];
        this.editorBoneIK = [];
        this.editorBoneChildOf = [];
        this.editorBoneDampedTrack = [];
        this.editorBoneConstraintOrder = {};
        this.virtualBones = [];
        this.bonePhysics = [];
        this._bonePhysicsRuntime = new BonePhysicsRuntime(THREE);
        this.activeMaterialSlotIndex = 0; // For UI selection
        this.parentBoneName = null; // Name of the bone this object is parented to (if any)

        // Parent-child hierarchy
        this.parent = null;
        this.children = [];

        // Physics
        this.body = null; // Rapier RigidBody
        this.collider = null; // Primary Rapier Collider
        this.physicsOffset = null; // Stored during init

        // Character Platform Riding State
        this._standingOn = null;
        this._platformLastPos = new THREE.Vector3();
        this._hasPlatformContact = false;
        this._hadPlatformContact = false;

        // Rotation Lock (Dynamic for Characters)
        this._rotationLockYRequested = false;
        this._kccDesiredVelocity = new THREE.Vector3();
        this._kccPlanarVelocity = new THREE.Vector3();
        this._kccVerticalVelocity = 0;
        this._kccVerticalVelocityDriven = false;
        this._kccGrounded = false;
        this._kccJumpQueued = false;
        this._kccJumpSpeed = 0;
        this._kccJumpCount = 0;
        this._kccMaxJumps = 1;
        this._kccPlatformDelta = new THREE.Vector3();
        this._kccPlatformDeltaQuat = new THREE.Quaternion();
        this._kccExternalDisplacement = new THREE.Vector3();
        this._kccForcedDisplacement = new THREE.Vector3();
        this._kccLastCorrectedMove = new THREE.Vector3();
        this._kccSurfaceFriction = 1.0;
        this._contactMotionPrevPos = null;
        this._contactMotionPrevQuat = null;
        this._contactMotionCurrPos = new THREE.Vector3();
        this._contactMotionCurrQuat = new THREE.Quaternion();
        this._contactMotionDeltaPos = new THREE.Vector3();
        this._contactMotionDeltaQuat = new THREE.Quaternion();

        // Keep transform ownership without forcing a visible fallback mesh.
        // Objects with no .model should stay visually empty.
        this.mesh = new THREE.Group();
        this.mesh.name = name;
        this.mesh.userData.gameObject = this; // Link back
        this.gpuInstancer = new GPUInstancer(this);

        // Physics Properties
        this.physicsType = 'NONE'; // NONE, STATIC, DYNAMIC, CHARACTER, TRIGGER
        this.collisionGroup = DEFAULT_COLLISION_GROUP;
        this.collisionMask = DEFAULT_COLLISION_MASK;
        this.triggerDetectionEnabled = false;
        this.mass = 1;
        this.friction = 1.0;
        this.restitution = 0.0; // Bounciness
        this.linearDamping = 0.04; // Fall speed / air resistance
        this.angularDamping = 0.1;
        this.fallSpeed = 15.0; // Artificial gravity for kinetic jumps/falls
        this.characterStepHeight = 0.35; // KCC auto-step max height
        this.characterMaxSlopeAngleDeg = 60; // KCC max climb slope angle
        this.characterSurfaceFrictionScale = 1.0; // Relative ground friction multiplier for CHARACTER movement
        this._vVel = 0; // Vertical velocity for custom gravity
        this.colliderType = 'BOX'; // BOX, SPHERE, CAPSULE, CYLINDER, CONVEX, MESH
        this.meshColliderReduction = 0; // Target triangle reduction for concave mesh colliders (0-90%).
        this.colliderOffset = new THREE.Vector3(0, 0, 0);
        this.colliderScale = new THREE.Vector3(1, 1, 1);

        // Axis Locks (1 = free, 0 = locked)
        this.linearFactor = new THREE.Vector3(1, 1, 1);
        this.angularFactor = new THREE.Vector3(1, 1, 1);

        // Scripts System
        this.scripts = []; // { path, enabled, instance, state, _started }

        // Animation System
        this.mixer = null; // THREE.AnimationMixer
        this.actions = {}; // Map of clip name -> THREE.AnimationAction
        this._loadingActions = new Set();
        this._activeAction = null;
        this._activeActionName = null;
        this._actionRuntime = new Map();
        this._actionRequestFrameSerial = 0;
        this._actionRequestCount = 0;
        this._manualActionFrameSerial = 0;
        this._actionFinishedVersion = 0;
        this._lastFinishedActionName = '';
        this._lastFinishedActionTime = 0;
        this._actionLoopVersion = 0;
        this._lastLoopedActionName = '';
        this._lastLoopedActionTime = 0;
        this._mixerFinishedHandler = null;
        this._mixerLoopHandler = null;
        this._heldAnimationPose = null;
        this._heldAnimationPoseActionName = '';

        // Tag System
        this.tags = [];

        // Variable System (Blender-style)
        this.vars = []; // { name, type, value, saveEnabled, debugEnabled }
    }

    bindEngine(engine) {
        super.bindEngine(engine);
        this.gpuInstancer?.bindEngine(engine);
        return this;
    }

    // --- TRANSFORM ACCESSORS ---
    // Using getters/setters ensures that gameObject.position always points to the ACTIVE mesh.position
    get position() { return this.mesh.position; }
    set position(v) { if (v && v.isVector3) this.mesh.position.copy(v); else if (v) this.mesh.position.set(v.x || 0, v.y || 0, v.z || 0); }

    get rotation() { return this.mesh.rotation; }
    set rotation(v) { if (v && (v.isEuler || v.isQuaternion)) this.mesh.rotation.copy(v); else if (v) this.mesh.rotation.set(v.x || 0, v.y || 0, v.z || 0); }

    get scale() { return this.mesh.scale; }
    set scale(v) { if (v && v.isVector3) this.mesh.scale.copy(v); else if (v) this.mesh.scale.set(v.x || 1, v.y || 1, v.z || 1); }

    // --- SCRIPTING ---
    addScript(path, assetId = '') {
        const script = {
            path: path,
            assetId: assetId || '',
            enabled: true,
            functionName: '',
            executionMode: 'Start',
            instance: null,
            state: {},
            _started: false
        };
        this.scripts.push(script);
        return script;
    }

    removeScript(path, scriptIndex = -1) {
        const index = Number.isInteger(scriptIndex) && scriptIndex >= 0 && scriptIndex < this.scripts.length
            ? scriptIndex
            : this.scripts.findIndex(s => s.path === path);
        if (index > -1) {
            const script = this.scripts[index];
            if (!script.functionName && script.instance && script.instance.onDestroy) {
                try {
                    script.instance.onDestroy({ gameObject: this, state: script.state });
                } catch (e) {
                    console.error(`Error in onDestroy for ${script.path}:`, e);
                }
            }
            this.scripts.splice(index, 1);
        }
    }

    setPosition(x, y, z) {
        if ((x === null || (x && typeof x === 'object')) && this._getObjectAPI()) {
            return this._getObjectAPI().setPosition(this, x, y || {});
        }
        this.mesh.position.set(x, y, z);
        return true;
    }

    setRotation(x, y, z) {
        if ((x === null || (x && typeof x === 'object')) && this._getObjectAPI()) {
            return this._getObjectAPI().setRotation(this, x, y || {});
        }
        this.mesh.rotation.set(x, y, z);
        return true;
    }

    setScale(x, y, z) {
        this.mesh.scale.set(x, y, z);
        return true;
    }

    // --- TAGS ---
    addTag(tag) {
        if (!tag || this.tags.includes(tag)) return;
        this.tags.push(tag);
    }

    removeTag(tag) {
        const index = this.tags.indexOf(tag);
        if (index > -1) {
            this.tags.splice(index, 1);
        }
    }

    // --- ANIMATION ---

    getAnimationActions() {
        return Object.keys(this.actions);
    }

    getBonePhysicsSettings(boneName) {
        return findBonePhysicsSettings(this, boneName);
    }

    getEditorBoneIKSettings(boneName) {
        return findEditorBoneIKSettings(this, boneName);
    }

    addVirtualBone(boneName) { return addVirtualBoneConstraint(this, boneName); }
    removeVirtualBone(id) { return removeVirtualBoneConstraint(this, id); }
    syncVirtualBones() { return syncVirtualBoneConstraints(this); }
    captureVirtualBones() { this.virtualBones = captureVirtualBoneConstraints(this); return this.virtualBones; }

    setEditorBoneIKSettings(boneName, settings = {}) {
        return upsertEditorBoneIKSettings(this, boneName, settings);
    }

    removeEditorBoneIKSettings(boneName) {
        return removeEditorBoneIKSettings(this, boneName);
    }

    getEditorBoneChildOfSettings(boneName) {
        return getEditorBoneChildOfSettings(this, boneName);
    }

    addEditorBoneChildOfSettings(boneName, settings = {}) {
        return addEditorBoneChildOfSettings(this, boneName, settings);
    }

    updateEditorBoneChildOfSettings(constraintId, patch = {}) {
        return updateEditorBoneChildOfSettings(this, constraintId, patch);
    }

    removeEditorBoneChildOfSettings(constraintId) {
        return removeEditorBoneChildOfSettings(this, constraintId);
    }

    getEditorBoneDampedTrackSettings(boneName) {
        return getEditorBoneDampedTrackSettings(this, boneName);
    }

    addEditorBoneDampedTrackSettings(boneName, settings = {}) {
        return addEditorBoneDampedTrackSettings(this, boneName, settings);
    }

    updateEditorBoneDampedTrackSettings(constraintId, patch = {}) {
        return updateEditorBoneDampedTrackSettings(this, constraintId, patch);
    }

    removeEditorBoneDampedTrackSettings(constraintId) {
        return removeEditorBoneDampedTrackSettings(this, constraintId);
    }

    setBonePhysicsSettings(boneName, settings = {}) {
        const result = upsertBonePhysicsSettings(this, boneName, settings);
        this.resetBonePhysicsRuntime(true);
        return result;
    }

    removeBonePhysicsSettings(boneName) {
        const removed = removeBonePhysicsSettings(this, boneName);
        if (removed) this.resetBonePhysicsRuntime(true);
        return removed;
    }

    prepareBonePhysicsFrame(preserveExternalChanges = false, animationPlaying = true) {
        if (this._bonePhysicsRuntime) this._bonePhysicsRuntime.prepare(preserveExternalChanges, animationPlaying);
    }

    updateBonePhysics(deltaTime, animationPlaying = false) {
        if (!this._bonePhysicsRuntime) this._bonePhysicsRuntime = new BonePhysicsRuntime(THREE);
        return this._bonePhysicsRuntime.update(this, deltaTime, this.bonePhysics, animationPlaying);
    }

    isAnimationRunning() {
        if (this.animatorPath && this._engine?.animatorRuntime?.isAnimationRunning?.(this)) return true;
        return Object.values(this.actions || {}).some((action) => (
            action && (typeof action.isRunning === 'function'
                ? action.isRunning()
                : action.enabled === true && action.paused !== true)
        ));
    }

    resetBonePhysicsRuntime(restore = true) {
        if (this._bonePhysicsRuntime) this._bonePhysicsRuntime.reset(restore);
    }

    _resolveAnimationFrameSerial() {
        const logic = (typeof window !== 'undefined' && window.logic) ? window.logic : null;
        const engine = this._engine || (logic && logic.engine ? logic.engine : null);
        const serial = Number(engine && engine._animationIntentFrame);
        if (Number.isFinite(serial) && serial > 0) return Math.floor(serial);
        this._manualActionFrameSerial = (Number(this._manualActionFrameSerial) || 0) + 1;
        return this._manualActionFrameSerial;
    }

    _ensureActionFrameContext(frameSerial = null) {
        const rawSerial = Number(frameSerial);
        const resolvedSerial = (Number.isFinite(rawSerial) && rawSerial > 0)
            ? Math.floor(rawSerial)
            : this._resolveAnimationFrameSerial();
        if (this._actionRequestFrameSerial !== resolvedSerial) {
            this._actionRequestFrameSerial = resolvedSerial;
            this._actionRequestCount = 0;
        }
        return resolvedSerial;
    }

    beginActionPlaybackFrame(frameSerial = null) {
        this._ensureActionFrameContext(frameSerial);
    }

    _readActionEffectiveWeight(action) {
        if (!action) return 0;
        if (typeof action.getEffectiveWeight === 'function') {
            const effectiveWeight = Number(action.getEffectiveWeight());
            if (Number.isFinite(effectiveWeight)) return Math.max(0, effectiveWeight);
        }
        const fallbackWeight = Number(action.weight);
        return Number.isFinite(fallbackWeight) ? Math.max(0, fallbackWeight) : 0;
    }

    _isActionAffectingPose(action, runtime = null) {
        if (!action) return false;
        if (action.enabled === false) return false;
        const weight = this._readActionEffectiveWeight(action);
        if (weight > 1e-3) return true;
        if (runtime && runtime.holdLastFrame) return true;
        const running = (typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled;
        return !!running;
    }

    _getOrCreateActionRuntime(name) {
        const key = String(name || '').trim();
        if (!key) return null;
        if (!this._actionRuntime.has(key)) {
            this._actionRuntime.set(key, {
                lastRequestedFrame: 0,
                exiting: false,
                blendOut: 0.2,
                blendIn: 0.2,
                influence: 1.0,
                mode: 'replace',
                interruptMode: 'smooth',
                requestOrder: 0,
                holdLastFrame: false
            });
        }
        return this._actionRuntime.get(key);
    }

    _normalizePlaybackMode(modeValue) {
        return String(modeValue || 'Replace').trim().toLowerCase() === 'overlay'
            ? 'overlay'
            : 'replace';
    }

    _normalizeInterruptMode(modeValue) {
        const normalized = String(modeValue || 'Smooth').trim().toLowerCase();
        if (normalized === 'instant') return 'instant';
        if (normalized === 'responsive') return 'responsive';
        return 'smooth';
    }

    _clearHeldAnimationPose() {
        this._heldAnimationPose = null;
        this._heldAnimationPoseActionName = '';
    }

    _captureCurrentAnimationPose(actionName = '') {
        if (!this.mesh || typeof this.mesh.traverse !== 'function') {
            this._clearHeldAnimationPose();
            return;
        }

        const entries = [];
        this.mesh.traverse((node) => {
            if (!node || node.isBone !== true) return;
            entries.push({
                uuid: String(node.uuid || ''),
                position: node.position.clone(),
                quaternion: node.quaternion.clone(),
                scale: node.scale.clone()
            });
        });

        if (entries.length === 0) {
            this._clearHeldAnimationPose();
            return;
        }

        this._heldAnimationPose = entries;
        this._heldAnimationPoseActionName = String(actionName || '').trim();
    }

    _applyHeldAnimationPose() {
        if (!Array.isArray(this._heldAnimationPose) || this._heldAnimationPose.length === 0) return;
        if (!this.mesh || typeof this.mesh.traverse !== 'function') return;

        const entryMap = new Map();
        this._heldAnimationPose.forEach((entry) => {
            if (!entry || !entry.uuid) return;
            entryMap.set(entry.uuid, entry);
        });
        if (entryMap.size === 0) return;

        this.mesh.traverse((node) => {
            if (!node || node.isBone !== true) return;
            const entry = entryMap.get(String(node.uuid || ''));
            if (!entry) return;
            node.position.copy(entry.position);
            node.quaternion.copy(entry.quaternion);
            node.scale.copy(entry.scale);
            node.updateMatrix();
            node.updateMatrixWorld(true);
        });
    }

    _refreshActiveAction() {
        let bestReplaceName = '';
        let bestReplaceAction = null;
        let bestReplaceWeight = -1;
        let bestOverlayName = '';
        let bestOverlayAction = null;
        let bestOverlayWeight = -1;

        Object.keys(this.actions || {}).forEach((actionName) => {
            const action = this.actions[actionName];
            if (!action) return;
            const runtime = this._getOrCreateActionRuntime(actionName);
            if (runtime && runtime.exiting) return;
            const running = (typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled;
            if (!running) return;
            const weight = this._readActionEffectiveWeight(action);
            const isOverlay = runtime && runtime.mode === 'overlay';
            if (isOverlay) {
                if (weight > bestOverlayWeight) {
                    bestOverlayWeight = weight;
                    bestOverlayName = actionName;
                    bestOverlayAction = action;
                }
            } else if (weight > bestReplaceWeight) {
                bestReplaceWeight = weight;
                bestReplaceName = actionName;
                bestReplaceAction = action;
            }
        });

        this._activeActionName = bestReplaceName || bestOverlayName || null;
        this._activeAction = bestReplaceAction || bestOverlayAction || null;
    }

    _ensureMixerEventHooks() {
        if (!this.mixer) return;
        if (!this._mixerFinishedHandler) {
            this._mixerFinishedHandler = (event) => {
                const finishedAction = event && event.action ? event.action : null;
                if (!finishedAction) return;
                const finishedName = Object.keys(this.actions || {}).find((key) => this.actions[key] === finishedAction) || '';
                this._lastFinishedActionName = finishedName;
                this._lastFinishedActionTime = performance.now();
                this._actionFinishedVersion += 1;
                const runtime = this._getOrCreateActionRuntime(finishedName);
                if (runtime) runtime.exiting = false;

                // Keep one-shot actions on the last sampled frame instead of falling back to bind pose.
                if (finishedAction.loop === THREE.LoopOnce && finishedAction.clampWhenFinished) {
                    if (runtime) runtime.holdLastFrame = true;
                    if (typeof finishedAction.stopFading === 'function') finishedAction.stopFading();
                    finishedAction.enabled = true;
                    finishedAction.paused = true;
                    finishedAction.timeScale = 0;
                    const clip = (typeof finishedAction.getClip === 'function') ? finishedAction.getClip() : null;
                    const duration = Number(clip && clip.duration);
                    if (Number.isFinite(duration) && duration >= 0) finishedAction.time = duration;
                    const holdWeightCandidate = runtime ? Number(runtime.influence) : NaN;
                    const holdWeight = Number.isFinite(holdWeightCandidate)
                        ? holdWeightCandidate
                        : Math.max(this._readActionEffectiveWeight(finishedAction), Number(finishedAction.weight) || 0, 1);
                    finishedAction.weight = holdWeight;
                    if (typeof finishedAction.setEffectiveWeight === 'function') {
                        finishedAction.setEffectiveWeight(holdWeight);
                    } else {
                        finishedAction._effectiveWeight = holdWeight;
                    }
                    this._captureCurrentAnimationPose(finishedName);
                } else if (runtime) {
                    runtime.holdLastFrame = false;
                    this._clearHeldAnimationPose();
                }
                this._refreshActiveAction();
            };
            this.mixer.addEventListener('finished', this._mixerFinishedHandler);
        }

        if (!this._mixerLoopHandler) {
            this._mixerLoopHandler = (event) => {
                const loopedAction = event && event.action ? event.action : null;
                if (!loopedAction) return;
                const loopedName = Object.keys(this.actions || {}).find((key) => this.actions[key] === loopedAction) || '';
                this._lastLoopedActionName = loopedName;
                this._lastLoopedActionTime = performance.now();
                this._actionLoopVersion += 1;
            };
            this.mixer.addEventListener('loop', this._mixerLoopHandler);
        }
    }

    getCurrentActionName() {
        if (!this._activeAction || (typeof this._activeAction.isRunning === 'function' && !this._activeAction.isRunning())) {
            this._refreshActiveAction();
        }
        if (typeof this._activeActionName === 'string' && this._activeActionName.trim()) {
            return this._activeActionName.trim();
        }
        return '';
    }

    _createRuntimeActionClip(sourceClip, actionName = '') {
        if (!sourceClip) return null;
        const resolvedName = String(actionName || sourceClip.name || '').trim();
        const tracks = Array.isArray(sourceClip.tracks) ? sourceClip.tracks : [];
        const runtimeClip = new THREE.AnimationClip(
            resolvedName,
            Number(sourceClip.duration),
            tracks,
            sourceClip.blendMode
        );
        if (sourceClip.userData && typeof sourceClip.userData === 'object') {
            runtimeClip.userData = { ...sourceClip.userData };
        }
        return runtimeClip;
    }

    primeAnimatorAction(name, sourceClip) {
        if (!name || !sourceClip || !this.mesh || this._isMeshLoading) return false;
        if (!this.mixer) {
            this.mixer = new THREE.AnimationMixer(this.mesh);
            this.actions = {};
            this._mixerFinishedHandler = null;
            this._mixerLoopHandler = null;
        }
        this._ensureMixerEventHooks();
        const existing = this.actions?.[name];
        if (existing?._edgeSourceClip === sourceClip && existing.getMixer?.() === this.mixer) return true;
        if (existing) {
            existing.stop?.();
            this._actionRuntime.delete(name);
        }
        const clip = this._createRuntimeActionClip(sourceClip, name);
        const action = this.mixer.clipAction(clip, undefined, THREE.NormalAnimationBlendMode);
        action._edgeSourceClip = sourceClip;
        this.actions[name] = action;
        return true;
    }

    async playAction(name, speed = 1.0, loop = true, interruptMode = 'Smooth', blendIn = 0.2, blendOut = 0.2, influence = 1.0, playbackMode = 'Replace') {
        const resolvedArguments = resolveActionPlaybackArguments(arguments);
        name = resolvedArguments.actionName === undefined ? name : resolvedArguments.actionName;
        speed = resolvedArguments.speed === undefined ? 1.0 : resolvedArguments.speed;
        loop = resolvedArguments.loop === undefined ? true : resolvedArguments.loop;
        interruptMode = resolvedArguments.interruptMode === undefined ? 'Smooth' : resolvedArguments.interruptMode;
        blendIn = resolvedArguments.blendIn === undefined ? 0.2 : resolvedArguments.blendIn;
        blendOut = resolvedArguments.blendOut === undefined ? 0.2 : resolvedArguments.blendOut;
        influence = resolvedArguments.influence === undefined ? 1.0 : resolvedArguments.influence;
        playbackMode = resolvedArguments.playbackMode === undefined ? 'Replace' : resolvedArguments.playbackMode;
        const resolvedName = String(name || '').trim();
        if (!resolvedName) return null;

        if (!this.mixer) {
            if (this.mesh) {
                this.mixer = new THREE.AnimationMixer(this.mesh);
                this.actions = {};
                this._mixerFinishedHandler = null;
                this._mixerLoopHandler = null;
                this._ensureMixerEventHooks();
            } else return null;
        }
        this._ensureMixerEventHooks();
        const frameSerial = this._ensureActionFrameContext();
        this._actionRequestCount += 1;

        const speedValue = Number(speed);
        const finalSpeed = Number.isFinite(speedValue) ? speedValue : 1.0;
        const finalBlendIn = Math.max(0, Number(blendIn) || 0);
        const finalBlendOut = Math.max(0, Number(blendOut) || 0);
        const influenceValue = Number(influence);
        const finalInfluence = THREE.MathUtils.clamp(Number.isFinite(influenceValue) ? influenceValue : 1.0, 0, 1);
        const modeToken = String(playbackMode || 'Replace').trim().toLowerCase();
        const wantsAdditive = modeToken === 'additive';
        const finalPlaybackMode = wantsAdditive
            ? 'overlay'
            : this._normalizePlaybackMode(playbackMode);
        const finalInterruptMode = this._normalizeInterruptMode(interruptMode);
        const isLoop = !!loop;
        const wrapMode = isLoop ? THREE.LoopRepeat : THREE.LoopOnce;
        const requestedBlendMode = wantsAdditive
            ? THREE.AdditiveAnimationBlendMode
            : THREE.NormalAnimationBlendMode;

        const existingAction = this.actions[resolvedName];
        if (existingAction) {
            const mixerChanged = existingAction.getMixer && existingAction.getMixer() !== this.mixer;
            const blendModeChanged = existingAction.blendMode !== requestedBlendMode;
            if (mixerChanged || blendModeChanged) {
                try { existingAction.stop(); } catch (_error) { /* ignored */ }
                delete this.actions[resolvedName];
                this._actionRuntime.delete(resolvedName);
                if (this._activeAction === existingAction || this._activeActionName === resolvedName) {
                    this._activeAction = null;
                    this._activeActionName = null;
                }
            }
        }

        if (!this.actions[resolvedName]) {
            if (this._loadingActions.has(resolvedName)) return null;
            this._loadingActions.add(resolvedName);

            const engine = this._engine || (typeof window !== 'undefined' ? window.logic?.engine : null);
            const engineRoot = engine && engine.projectRoot ? String(engine.projectRoot) : '';
            const windowRoot = (typeof window !== 'undefined' && window.projectRoot) ? String(window.projectRoot) : '';
            const projectRoot = (windowRoot || engineRoot).replace(/\\/g, '/').replace(/\/+$/, '');
            if (projectRoot) {
                const requestedPath = resolvedName.replace(/\\/g, '/');
                const alreadyInProject = requestedPath.toLowerCase().startsWith(`${projectRoot.toLowerCase()}/`);
                const actionPath = /\.action$/i.test(requestedPath)
                    ? (/^(?:[a-zA-Z]:\/|\/\/)/.test(requestedPath) || alreadyInProject
                        ? requestedPath
                        : engine?.absolutizePath?.(requestedPath.includes('/') ? requestedPath : `actions/${requestedPath}`)
                            || `${projectRoot}/${requestedPath.includes('/') ? requestedPath : `actions/${requestedPath}`}`)
                    : `${projectRoot}/actions/${requestedPath}.action`;

                // --- ASSET PRELOADER (SYNC FAST PATH) ---
                if (engine && engine.preloader) {
                    const cachedClip = engine.preloader.getAsset(actionPath);
                    if (cachedClip) {
                        if (this.mixer) {
                            const runtimeClip = this._createRuntimeActionClip(cachedClip, resolvedName);
                            this.actions[resolvedName] = this.mixer.clipAction(runtimeClip, undefined, requestedBlendMode);
                        }
                        this._loadingActions.delete(resolvedName);
                        if (!this.actions[resolvedName]) return null;
                        return this._applyActionIntent(
                            resolvedName,
                            wrapMode,
                            finalSpeed,
                            finalBlendIn,
                            finalBlendOut,
                            finalInfluence,
                            finalPlaybackMode,
                            finalInterruptMode,
                            requestedBlendMode,
                            frameSerial
                        );
                    }
                }

                // --- ASYNC SLOW PATH (Fallback) ---
                try {
                    const actRes = await fetch(`/fs/read?path=${encodeURIComponent(actionPath)}`);
                    if (actRes.ok) {
                        const json = await actRes.json();
                        const sourceClip = applyActionCurveHandlesToClip(THREE, THREE.AnimationClip.parse(json), json);
                        const clip = this._createRuntimeActionClip(sourceClip, resolvedName);

                        // Re-check mixer right before binding (in case it swapped during await)
                        if (this.mixer) {
                            this.actions[resolvedName] = this.mixer.clipAction(clip, undefined, requestedBlendMode);
                        }
                    }
                } catch (e) {
                    console.error(`[Animation] Failed to load ${resolvedName}:`, e);
                } finally {
                    this._loadingActions.delete(resolvedName);
                    if (!this.actions[resolvedName]) return null;
                }
            } else {
                this._loadingActions.delete(resolvedName);
                return null;
            }
        }

        return this._applyActionIntent(
            resolvedName,
            wrapMode,
            finalSpeed,
            finalBlendIn,
            finalBlendOut,
            finalInfluence,
            finalPlaybackMode,
            finalInterruptMode,
            requestedBlendMode,
            frameSerial
        );
    }

    _stopCompetingReplaceActionsInstantly(keepActionName) {
        let stoppedCount = 0;
        Object.keys(this.actions || {}).forEach((actionName) => {
            if (actionName === keepActionName) return;
            const action = this.actions[actionName];
            if (!action) return;
            const runtime = this._getOrCreateActionRuntime(actionName);
            if (runtime && runtime.mode === 'overlay') return;
            if (!this._isActionAffectingPose(action, runtime)) return;

            if (typeof action.stopFading === 'function') action.stopFading();
            if (typeof action.stop === 'function') action.stop();
            if (runtime) {
                runtime.exiting = false;
                runtime.holdLastFrame = false;
                runtime.lastRequestedFrame = -1;
            }
            stoppedCount += 1;
        });
        return stoppedCount;
    }

    _applyActionIntent(name, wrapMode, finalSpeed, finalBlendIn, finalBlendOut, finalInfluence, finalPlaybackMode, finalInterruptMode, blendMode, frameSerial = null) {
        const resolvedFrame = this._ensureActionFrameContext(frameSerial);
        const action = this.actions[name];
        if (!action) return null;

        if (typeof blendMode === 'number' && action.blendMode !== blendMode) {
            try { action.stop(); } catch (_error) { /* ignored */ }
            delete this.actions[name];
            this._actionRuntime.delete(name);
            return null;
        }

        const runtime = this._getOrCreateActionRuntime(name);
        const wasExiting = !!runtime.exiting;
        const wasRunning = ((typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled)
            || (action.isScheduled?.() === true && (
                (action.timeScale === 0 && !action.paused)
                || (action.paused && action.clampWhenFinished && action.loop === THREE.LoopOnce)
            ));
        const isWeightFading = action._weightInterpolant !== null;
        const isInstant = finalInterruptMode === 'instant';
        const effectiveBlendIn = isInstant ? 0 : finalBlendIn;
        const stoppedCompetingActions = isInstant && finalPlaybackMode === 'replace'
            ? this._stopCompetingReplaceActionsInstantly(name)
            : 0;

        runtime.lastRequestedFrame = resolvedFrame;
        runtime.exiting = false;
        runtime.holdLastFrame = false;
        runtime.blendOut = finalBlendOut;
        runtime.blendIn = effectiveBlendIn;
        runtime.influence = finalInfluence;
        runtime.mode = finalPlaybackMode;
        runtime.interruptMode = finalInterruptMode;
        runtime.requestOrder = this._actionRequestCount;
        this._clearHeldAnimationPose();

        action.setLoop(wrapMode);
        action.clampWhenFinished = (wrapMode === THREE.LoopOnce);
        action.setEffectiveTimeScale(finalSpeed);

        if ((wasExiting || isInstant) && typeof action.stopFading === 'function') {
            action.stopFading();
        }

        if (!wasRunning) {
            action.reset();
            action.setEffectiveWeight(finalInfluence);
            action.play();
            if (effectiveBlendIn > 0 && typeof action.fadeIn === 'function') {
                action.fadeIn(effectiveBlendIn);
            }
        } else if (wasExiting) {
            action.setEffectiveWeight(finalInfluence);
            if (effectiveBlendIn > 0 && typeof action.fadeIn === 'function') {
                action.fadeIn(effectiveBlendIn);
            }
        } else {
            if (isInstant || !isWeightFading) {
                const currentWeight = this._readActionEffectiveWeight(action);
                if (Math.abs(currentWeight - finalInfluence) > 1e-3) {
                    action.setEffectiveWeight(finalInfluence);
                }
            }
            if (!action.isRunning()) action.play();
        }

        if (
            isInstant
            && (stoppedCompetingActions > 0 || !wasRunning || wasExiting || isWeightFading)
            && this.mixer
            && typeof this.mixer.update === 'function'
        ) {
            updateActionMixerWithAdditiveMotion(this, 0);
        }

        this._refreshActiveAction();
        return action;
    }

    finalizeActionPlaybackFrame(frameSerial = null) {
        const resolvedFrame = this._ensureActionFrameContext(frameSerial);
        const hasFrameRequests = this._actionRequestFrameSerial === resolvedFrame && this._actionRequestCount > 0;
        let keepReplaceActionName = '';
        let keepReplaceRequestOrder = -1;

        if (hasFrameRequests) {
            Object.keys(this.actions || {}).forEach((actionName) => {
                const runtime = this._getOrCreateActionRuntime(actionName);
                if (!runtime || runtime.lastRequestedFrame !== resolvedFrame) return;
                if (runtime.mode === 'overlay') return;
                const order = Number(runtime.requestOrder) || 0;
                if (order >= keepReplaceRequestOrder) {
                    keepReplaceRequestOrder = order;
                    keepReplaceActionName = actionName;
                }
            });
        }

        const hasReplaceRequests = keepReplaceActionName !== '';
        const keepRuntime = hasReplaceRequests ? this._getOrCreateActionRuntime(keepReplaceActionName) : null;
        const incomingInterruptMode = this._normalizeInterruptMode(keepRuntime && keepRuntime.interruptMode);
        const incomingBlendIn = Math.max(0, Number(keepRuntime && keepRuntime.blendIn) || 0);

        Object.keys(this.actions || {}).forEach((actionName) => {
            const action = this.actions[actionName];
            if (!action) return;

            const runtime = this._getOrCreateActionRuntime(actionName);
            const requestedThisFrame = runtime && runtime.lastRequestedFrame === resolvedFrame;
            const affectingPose = this._isActionAffectingPose(action, runtime);
            const isOverlay = runtime && runtime.mode === 'overlay';
            const keepThisReplaceAction = requestedThisFrame && actionName === keepReplaceActionName;

            if (hasFrameRequests && hasReplaceRequests && !isOverlay && affectingPose && runtime && !runtime.exiting && !keepThisReplaceAction) {
                let safeBlendOut = Math.max(0, Number(runtime.blendOut) || 0);
                if (incomingInterruptMode === 'instant') {
                    safeBlendOut = 0;
                } else if (incomingInterruptMode === 'responsive') {
                    safeBlendOut = incomingBlendIn;
                }

                if (safeBlendOut > 0 && typeof action.fadeOut === 'function') {
                    if (typeof action.stopFading === 'function') action.stopFading();
                    action.fadeOut(safeBlendOut);
                    runtime.exiting = true;
                    runtime.holdLastFrame = false;
                } else {
                    if (typeof action.stopFading === 'function') action.stopFading();
                    try { action.stop(); } catch (_error) { /* ignored */ }
                    runtime.exiting = false;
                    runtime.holdLastFrame = false;
                }
            }

            if (runtime && runtime.exiting) {
                const weight = this._readActionEffectiveWeight(action);
                const stillAffectingPose = this._isActionAffectingPose(action, runtime);
                if (!stillAffectingPose || weight <= 1e-3) {
                    try { action.stop(); } catch (_error) { /* ignored */ }
                    runtime.exiting = false;
                }
            }
        });

        this._refreshActiveAction();
        if (!hasReplaceRequests) this._applyHeldAnimationPose();
    }

    stopAllAnimations(fadeTime = 0.2) {
        const safeFade = Math.max(0, Number(fadeTime) || 0);
        for (const key in this.actions) {
            const action = this.actions[key];
            if (!action) continue;
            const runtime = this._getOrCreateActionRuntime(key);
            if (runtime) {
                runtime.lastRequestedFrame = -1;
                runtime.blendOut = safeFade;
            }
            const running = (typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled;
            if (!running) continue;
            if (safeFade > 0 && typeof action.fadeOut === 'function') {
                if (typeof action.stopFading === 'function') action.stopFading();
                action.fadeOut(safeFade);
                if (runtime) runtime.exiting = true;
            } else {
                action.stop();
                if (runtime) runtime.exiting = false;
            }
        }
        this._refreshActiveAction();
    }

    stopAction(name = '', fadeTime = 0.0) {
        const requestedName = String(name || '').trim();
        const targets = [];
        if (requestedName) {
            const action = this.actions ? this.actions[requestedName] : null;
            if (action) targets.push([requestedName, action]);
        } else {
            Object.keys(this.actions || {}).forEach((actionName) => {
                const action = this.actions[actionName];
                if (action) targets.push([actionName, action]);
            });
        }

        if (targets.length === 0) return false;

        saveAdditiveObjectMotionBase(this);
        const safeFade = Math.max(0, Number(fadeTime) || 0);
        targets.forEach(([actionName, action]) => {
            const runtime = this._getOrCreateActionRuntime(actionName);
            if (runtime) {
                runtime.lastRequestedFrame = -1;
                runtime.blendOut = safeFade;
            }

            const running = (typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled;
            if (safeFade > 0 && typeof action.fadeOut === 'function' && running) {
                if (typeof action.stopFading === 'function') action.stopFading();
                action.fadeOut(safeFade);
                if (runtime) runtime.exiting = true;
            } else if (typeof action.stop === 'function') {
                action.stop();
                if (runtime) runtime.exiting = false;
            }
        });

        if (this._additiveObjectMotion && !getAdditiveObjectMotionOffset(this)) {
            syncAdditiveObjectMotionCollider(this);
            this._additiveObjectMotion = null;
        }

        this._refreshActiveAction();
        return true;
    }

    setActionSpeed(name = '', speed = 1.0) {
        const nextSpeed = Number(speed);
        const safeSpeed = Number.isFinite(nextSpeed) ? nextSpeed : 1.0;
        const requestedName = String(name || '').trim();

        if (requestedName) {
            const action = this.actions ? this.actions[requestedName] : null;
            if (!action || typeof action.setEffectiveTimeScale !== 'function') return false;
            action.setEffectiveTimeScale(safeSpeed);
            return true;
        }

        if (this._activeAction && typeof this._activeAction.setEffectiveTimeScale === 'function') {
            this._activeAction.setEffectiveTimeScale(safeSpeed);
            return true;
        }

        return false;
    }

    setActionLoop(name = '', loop = true) {
        const wrapMode = loop ? THREE.LoopRepeat : THREE.LoopOnce;
        const requestedName = String(name || '').trim();

        if (requestedName) {
            const action = this.actions ? this.actions[requestedName] : null;
            if (!action || typeof action.setLoop !== 'function') return false;
            action.setLoop(wrapMode);
            action.clampWhenFinished = (wrapMode === THREE.LoopOnce);
            return true;
        }

        if (this._activeAction && typeof this._activeAction.setLoop === 'function') {
            this._activeAction.setLoop(wrapMode);
            this._activeAction.clampWhenFinished = (wrapMode === THREE.LoopOnce);
            return true;
        }

        return false;
    }

    setActionPlayback(name = '', isPlaying = true) {
        const requestedName = String(name || '').trim();

        if (requestedName) {
            const action = this.actions ? this.actions[requestedName] : null;
            if (!action) return false;
            action.paused = !isPlaying;
            if (isPlaying && typeof action.play === 'function' && !action.isRunning()) {
                action.play();
            }
            return true;
        }

        if (this._activeAction) {
            this._activeAction.paused = !isPlaying;
            if (isPlaying && typeof this._activeAction.play === 'function' && !this._activeAction.isRunning()) {
                this._activeAction.play();
            }
            return true;
        }

        return false;
    }

    setAnimationWeight(name, weight) {
        const safeWeight = THREE.MathUtils.clamp(Number(weight), 0, 1);
        if (!Number.isFinite(safeWeight)) return false;
        if (this.actions[name]) {
            this.actions[name].setEffectiveWeight(safeWeight);
            return true;
        }
        return false;
    }

    // --- PHYSICS ---
    initPhysicsBody(engine) {
        if (!engine || !engine.physicsWorld) return;
        if (typeof engine.deferPhysicsBodyInit === 'function' && engine.deferPhysicsBodyInit(this)) return;

        // Clean up old body if exists
        if (this.body) {
            engine.physicsWorld.removeRigidBody(this.body);
            this.body = null;
            this.collider = null;
        }

        if (this.physicsType === 'NONE') return;

        // Ensure matrix world is up to date
        this.mesh.updateMatrixWorld(true);

        // Reset vertical velocity whenever physics is re-initialized (prevents spawn-falling)
        this._vVel = 0;
        this._kineticActive = false;
        const worldScale = new THREE.Vector3();
        this.mesh.getWorldScale(worldScale);

        // Calculate size for primitives (same logic as before)
        const originalQuat = this.mesh.quaternion.clone();
        this.mesh.quaternion.set(0, 0, 0, 1);
        this.mesh.updateMatrixWorld(true);

        const box = new THREE.Box3();
        const calculateLocalBox = (node, targetBox) => {
            if (node.userData?.isHelper) return;
            if (node.isMesh) {
                if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
                const nodeBox = node.geometry.boundingBox.clone();
                nodeBox.applyMatrix4(node.matrixWorld);
                targetBox.union(nodeBox);
            }
            for (let i = 0; i < node.children.length; i++) {
                const child = node.children[i];
                if (!child.userData.gameObject || child.userData.gameObject === this) {
                    calculateLocalBox(child, targetBox);
                }
            }
        };
        if (this.type === 'SpriteObj') {
            // Sprite sheets are visual children loaded asynchronously. The physical
            // unit plane must have the same bounds before and after they arrive.
            const center = this.mesh.getWorldPosition(new THREE.Vector3());
            box.setFromCenterAndSize(center, new THREE.Vector3(
                Math.abs(worldScale.x), Math.abs(worldScale.y), 0
            ));
        } else {
            calculateLocalBox(this.mesh, box);
        }

        this.mesh.quaternion.copy(originalQuat);
        this.mesh.updateMatrixWorld(true);

        const size = new THREE.Vector3();
        box.getSize(size);
        const center = new THREE.Vector3();
        box.getCenter(center);

        let sx = Math.max(0.01, size.x) * this.colliderScale.x;
        let sy = Math.max(0.01, size.y) * this.colliderScale.y;
        let sz = Math.max(0.01, size.z) * this.colliderScale.z;

        if (this.colliderType === 'CONVEX' || this.colliderType === 'MESH') {
            sx = Math.max(0.01, worldScale.x) * this.colliderScale.x;
            sy = Math.max(0.01, worldScale.y) * this.colliderScale.y;
            sz = Math.max(0.01, worldScale.z) * this.colliderScale.z;
        }

        this.physicsSize = new THREE.Vector3(sx, sy, sz);

        // --- RAPIER RIGID BODY ---
        let rbDesc;
        if (this.physicsType === 'DYNAMIC') {
            rbDesc = RAPIER.RigidBodyDesc.dynamic();
        } else if (this.physicsType === 'CHARACTER') {
            rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased();
            // KCC standard collider: always capsule for stable stepping/sliding.
            if (this.colliderType !== 'CAPSULE') this.colliderType = 'CAPSULE';
        } else if (this.physicsType === 'STATIC' || this.physicsType === 'TRIGGER') {
            rbDesc = RAPIER.RigidBodyDesc.fixed();
        } else {
            rbDesc = RAPIER.RigidBodyDesc.fixed();
        }

        // Setup INITIAL Transform
        const worldPos = new THREE.Vector3();
        this.mesh.getWorldPosition(worldPos);
        const q = new THREE.Quaternion();
        this.mesh.getWorldQuaternion(q);

        let localCenterOffset;
        if (this.colliderType === 'CONVEX' || this.colliderType === 'MESH') {
            localCenterOffset = new THREE.Vector3(0, 0, 0);
        } else {
            localCenterOffset = center.clone().sub(worldPos);
        }

        if (this.colliderOffset) {
            const worldOffset = this.colliderOffset.clone().applyQuaternion(q);
            localCenterOffset.add(worldOffset);
        }
        this.physicsOffset = localCenterOffset;

        const finalWorldPos = worldPos.clone().add(localCenterOffset);
        rbDesc.setTranslation(finalWorldPos.x, finalWorldPos.y, finalWorldPos.z);
        rbDesc.setRotation(q);

        // Properties
        rbDesc.setLinearDamping(this.linearDamping || 0);

        // Stabilizer: CHARACTER type uses high angular damping by default to prevent wild spinning on corners
        // while still allowing friction-based rotation.
        let angDamp = this.angularDamping || 0;
        if (this.physicsType === 'CHARACTER') {
            angDamp = Math.max(angDamp, 5.0);
        }
        rbDesc.setAngularDamping(angDamp);

        if (this.physicsType !== 'CHARACTER' && this.mass !== undefined && this.mass !== null && this.mass > 0) {
            rbDesc.setAdditionalMass(this.mass);
        }

        this.body = engine.physicsWorld.createRigidBody(rbDesc);
        this.body.userData = { uuid: this.uuid };

        // --- RAPIER COLLIDER ---
        let clDesc;
        switch (this.colliderType) {
            case 'SPHERE':
                clDesc = RAPIER.ColliderDesc.ball(Math.max(sx, sy, sz) * 0.5);
                break;
            case 'CAPSULE':
                // Rapier capsule: halfHeight is distance between centers of spheres.
                // Bullet capsule: height is length of cylinder part.
                // To match desired total height (sy):
                // totalHeight = 2 * halfHeight + 2 * radius  => halfHeight = sy*0.5 - radius
                {
                    const radius = Math.max(sx, sz) * 0.5;
                    const halfHeight = Math.max(0.001, (sy * 0.5) - radius);
                    clDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius);
                    const totalHeight = (halfHeight * 2) + (radius * 2);
                    this.physicsSize.set(radius * 2, totalHeight, radius * 2);
                }
                break;
            case 'CYLINDER':
                clDesc = RAPIER.ColliderDesc.cylinder(sy * 0.5, Math.max(sx, sz) * 0.5);
                break;
            case 'CONVEX':
                clDesc = this.createConvexHullDesc();
                break;
            case 'MESH':
                if (this.physicsType === 'STATIC' || this.physicsType === 'TRIGGER') {
                    clDesc = this.createTrimeshDesc();
                } else {
                    clDesc = this.createConvexHullDesc();
                }
                break;
            case 'BOX':
            default:
                clDesc = RAPIER.ColliderDesc.cuboid(sx * 0.5, sy * 0.5, sz * 0.5);
                break;
        }

        if (clDesc) {
            // Respect per-object friction for all body types, including CHARACTER.
            // Forcing near-zero friction on characters causes noticeable sliding.
            const friction = this.friction !== undefined ? this.friction : 1.0;
            clDesc.setFriction(friction);
            clDesc.setRestitution(this.restitution !== undefined ? this.restitution : 0);
            clDesc.setSensor(this.physicsType === 'TRIGGER');
            clDesc.setCollisionGroups(rapierCollisionGroups(this));
            if (RAPIER && RAPIER.ActiveEvents && typeof clDesc.setActiveEvents === 'function') {
                clDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
            }
            if (RAPIER && RAPIER.ActiveCollisionTypes && typeof clDesc.setActiveCollisionTypes === 'function') {
                clDesc.setActiveCollisionTypes(Number(RAPIER.ActiveCollisionTypes.DEFAULT) || 0);
            }

            // Add translation offset to collider if it's not mesh-based
            // (Rapier colliders can have their own local offset relative to the body)
            // But we already baked the offset into the Body position. 
            // So clDesc should have no extra offset unless we want to support it specifically.

            this.collider = engine.physicsWorld.createCollider(clDesc, this.body);
        }

        // Apply Axis Locks (Rapier approach)
        if (this.physicsType === 'DYNAMIC') {
            const txEnabled = Math.abs(Number(this.linearFactor?.x ?? 1)) > 0.000001;
            const tyEnabled = Math.abs(Number(this.linearFactor?.y ?? 1)) > 0.000001;
            const tzEnabled = Math.abs(Number(this.linearFactor?.z ?? 1)) > 0.000001;
            this.body.setEnabledRotations(
                this.angularFactor.x > 0,
                this.angularFactor.y > 0,
                this.angularFactor.z > 0
            );
            this.body.setEnabledTranslations(
                txEnabled,
                tyEnabled,
                tzEnabled,
                true
            );
        } else if (this.physicsType === 'CHARACTER') {
            const txEnabled = Math.abs(Number(this.linearFactor?.x ?? 1)) > 0.000001;
            const tyEnabled = Math.abs(Number(this.linearFactor?.y ?? 1)) > 0.000001;
            const tzEnabled = Math.abs(Number(this.linearFactor?.z ?? 1)) > 0.000001;
            // CHARACTER (KCC): keep upright, allow yaw rotation.
            this.body.setEnabledRotations(
                false,
                true,
                false,
                true
            );
            this.body.setEnabledTranslations(
                txEnabled,
                tyEnabled,
                tzEnabled,
                true
            );
        }
    }

    createConvexHullDesc() {
        const points = [];
        const rootWorldScale = new THREE.Vector3();
        this.mesh.getWorldScale(rootWorldScale);
        const rootScaleMatrix = new THREE.Matrix4().makeScale(
            Math.max(0.000001, Math.abs(Number(rootWorldScale.x) || 1)),
            Math.max(0.000001, Math.abs(Number(rootWorldScale.y) || 1)),
            Math.max(0.000001, Math.abs(Number(rootWorldScale.z) || 1))
        );
        const traverseAndAddPoints = (node, parentMatrix, isRoot = false) => {
            if (node.userData?.isHelper) return;
            const localMatrix = isRoot
                ? parentMatrix
                : new THREE.Matrix4().copy(parentMatrix).multiply(node.matrix);
            if (node.isMesh && node.geometry) {
                const pos = node.geometry.attributes.position;
                for (let i = 0; i < pos.count; i++) {
                    const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                    v.applyMatrix4(localMatrix);
                    // Apply collider scale if needed (convex/mesh vertices are local but must respect colliderScale)
                    v.x *= this.colliderScale.x;
                    v.y *= this.colliderScale.y;
                    v.z *= this.colliderScale.z;
                    points.push(v.x, v.y, v.z);
                }
            }
            for (let i = 0; i < node.children.length; i++) {
                const child = node.children[i];
                if (!child.userData.gameObject || child.userData.gameObject === this) {
                    traverseAndAddPoints(child, localMatrix, false);
                }
            }
        };
        traverseAndAddPoints(this.mesh, rootScaleMatrix, true);
        return RAPIER.ColliderDesc.convexHull(new Float32Array(points));
    }

    createTrimeshDesc() {
        const vertices = [];
        const indices = [];
        let vertexOffset = 0;
        const rootWorldScale = new THREE.Vector3();
        this.mesh.getWorldScale(rootWorldScale);
        const rootScaleMatrix = new THREE.Matrix4().makeScale(
            Math.max(0.000001, Math.abs(Number(rootWorldScale.x) || 1)),
            Math.max(0.000001, Math.abs(Number(rootWorldScale.y) || 1)),
            Math.max(0.000001, Math.abs(Number(rootWorldScale.z) || 1))
        );

        const traverseAndAddTriangles = (node, parentMatrix, isRoot = false) => {
            if (node.userData?.isHelper) return;
            const localMatrix = isRoot
                ? parentMatrix
                : new THREE.Matrix4().copy(parentMatrix).multiply(node.matrix);
            if (node.isMesh && node.geometry) {
                const pos = node.geometry.attributes.position;
                const index = node.geometry.index;
                const meshVertices = [];
                const meshIndices = [];

                for (let i = 0; i < pos.count; i++) {
                    const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                    v.applyMatrix4(localMatrix);
                    v.x *= this.colliderScale.x;
                    v.y *= this.colliderScale.y;
                    v.z *= this.colliderScale.z;
                    meshVertices.push(v.x, v.y, v.z);
                }

                if (index) {
                    for (let i = 0; i < index.count; i++) {
                        meshIndices.push(index.getX(i));
                    }
                } else {
                    for (let i = 0; i < pos.count; i++) {
                        meshIndices.push(i);
                    }
                }
                const colliderMesh = simplifyMeshCollider(
                    new Float32Array(meshVertices), new Uint32Array(meshIndices), this.meshColliderReduction
                );
                for (let i = 0; i < colliderMesh.vertices.length; i++) vertices.push(colliderMesh.vertices[i]);
                for (let i = 0; i < colliderMesh.indices.length; i++) {
                    indices.push(colliderMesh.indices[i] + vertexOffset);
                }
                vertexOffset += colliderMesh.vertices.length / 3;
            }
            for (let i = 0; i < node.children.length; i++) {
                const child = node.children[i];
                if (!child.userData.gameObject || child.userData.gameObject === this) {
                    traverseAndAddTriangles(child, localMatrix, false);
                }
            }
        };

        traverseAndAddTriangles(this.mesh, rootScaleMatrix, true);
        return RAPIER.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices));
    }
    updatePhysicsTransform() {
        if (!this.body || !this.mesh) return;

        // DYNAMIC and CHARACTER bodies are driven by physics.
        if (this.physicsType === 'DYNAMIC' || this.physicsType === 'CHARACTER') {
            const p = this.body.translation();
            const q = this.body.rotation();

            const worldPos = new THREE.Vector3(p.x, p.y, p.z);
            const worldQuat = new THREE.Quaternion(q.x, q.y, q.z, q.w);

            // Apply offset back: VisualPos = PhysicsPos - transformed(physicsOffset)
            if (this.physicsOffset) {
                const offset = this.physicsOffset.clone();
                offset.applyQuaternion(worldQuat);
                worldPos.sub(offset);
            }

            // Update mesh world transform
            this.mesh.position.copy(worldPos);
            this.mesh.quaternion.copy(worldQuat);

            // Handle parent relative space if needed
            if (this.mesh.parent && this.mesh.parent.type !== 'Scene') {
                this.mesh.parent.worldToLocal(this.mesh.position);
                const parentWorldQuat = new THREE.Quaternion();
                this.mesh.parent.getWorldQuaternion(parentWorldQuat);
                this.mesh.quaternion.premultiply(parentWorldQuat.invert());
            }

            this.mesh.updateMatrixWorld(true);

            // Update local properties used by editor/scripts
            this.position.copy(this.mesh.position);
            this.rotation.setFromQuaternion(this.mesh.quaternion);
        }
    }

    syncPhysicsToMesh() {
        if (!this.body || !this.mesh) return;

        this.mesh.updateMatrixWorld(true);
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        this.mesh.getWorldPosition(worldPos);
        this.mesh.getWorldQuaternion(worldQuat);

        // Apply offset: PhysicsPos = MeshPos + transformed(physicsOffset)
        const physicsPos = worldPos.clone();
        if (this.physicsOffset) {
            const offset = this.physicsOffset.clone();
            offset.applyQuaternion(worldQuat);
            physicsPos.add(offset);
        }

        const engine = (typeof window !== 'undefined' && window.logic && window.logic.engine)
            ? window.logic.engine
            : null;
        const isPlaying = !!(engine && engine.isPlaying);

        if (this.physicsType === 'CHARACTER' && typeof this.body.setNextKinematicTranslation === 'function') {
            syncCharacterKinematicPose(
                this.body,
                { x: physicsPos.x, y: physicsPos.y, z: physicsPos.z },
                { x: worldQuat.x, y: worldQuat.y, z: worldQuat.z, w: worldQuat.w },
                isPlaying
            );
        } else {
            this.body.setTranslation({ x: physicsPos.x, y: physicsPos.y, z: physicsPos.z }, true);
            this.body.setRotation({ x: worldQuat.x, y: worldQuat.y, z: worldQuat.z, w: worldQuat.w }, true);
        }

        // Reset velocities if dynamic
        if (this.physicsType === 'DYNAMIC') {
            this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
    }

    collisionEnter(target = null, tag = '') {
        return this._getObjectAPI()?.collisionEnter(this, target, tag) ?? null;
    }

    collisionStay(target = null, tag = '') {
        return this._getObjectAPI()?.collisionStay(this, target, tag) ?? null;
    }

    checkCollision(target = null, tag = '') {
        return this._getObjectAPI()?.checkCollision(this, target, tag) ?? null;
    }

    collisionExit(target = null, tag = '') {
        return this._getObjectAPI()?.collisionExit(this, target, tag) ?? null;
    }

    triggerEnter(target = null, tag = '') {
        return this._getObjectAPI()?.triggerEnter(this, target, tag) ?? null;
    }

    triggerStay(target = null, tag = '') {
        return this._getObjectAPI()?.triggerStay(this, target, tag) ?? null;
    }

    triggerExit(target = null, tag = '') {
        return this._getObjectAPI()?.triggerExit(this, target, tag) ?? null;
    }

    // Set parent-child relationship
    setParent(newParent) {
        // Remove from old parent
        if (this.parent) {
            const index = this.parent.children.indexOf(this);
            if (index > -1) {
                this.parent.children.splice(index, 1);
            }
            this.parent.mesh.remove(this.mesh);
        }

        // Set new parent
        this.parent = newParent;
        if (newParent) {
            newParent.children.push(this);
            // If parented to a bone, find IT. Note: Engine will handle the actual bone attachment
            // during mesh loading if this is called before mesh exists, OR we do it now if possible.
            if (this.parentBoneName) {
                const bone = newParent.mesh.getObjectByName(this.parentBoneName);
                if (bone) {
                    bone.add(this.mesh);
                } else {
                    newParent.mesh.add(this.mesh);
                }
            } else {
                newParent.mesh.add(this.mesh);
            }
        } else {
            // No parent - add to scene root
            if (window.engineRef && window.engineRef.scene) {
                window.engineRef.scene.add(this.mesh);
            }
        }
    }

    toJSON() {
        const data = {
            name: this.name,
            uuid: this.uuid,
            type: this.type,
            invisible: this.invisible,
            runtimeInvisible: this.runtimeInvisible,
            editorShowBones: this.editorShowBones,
            editorRenderMode: this.editorRenderMode,
            editorUnpickable: this.editorUnpickable,
            parentUUID: this.parent ? this.parent.uuid : null,
            meshPath: this.meshPath,
            editableMesh: this.editableMesh,
            animatorPath: this.animatorPath,
            meshAssetUUID: this.meshAssetUUID,
            materialPath: this.materialPath, // Persist for backward compatibility
            materialSlots: this.materialSlots, // Save slots
            materialSlotNames: this.materialSlotNames, // Save names for deduplication mapping
            materialUUIDs: this.materialUUIDs, // Save UUIDs for rescue
            meshVisibilityOverrides: Array.isArray(this.meshVisibilityOverrides)
                ? this.meshVisibilityOverrides.map((entry) => ({ ...entry }))
                : [],
            blendShapeOverrides: { ...this.blendShapeOverrides },
            boneShapeOverrides: Array.isArray(this.boneShapeOverrides)
                ? this.boneShapeOverrides.map((entry) => ({ ...entry }))
                : [],
            editorBoneIK: normalizeEditorBoneIKSettingsList(this.editorBoneIK),
            editorBoneChildOf: normalizeEditorBoneChildOfSettingsList(this.editorBoneChildOf),
            editorBoneDampedTrack: normalizeEditorBoneDampedTrackSettingsList(this.editorBoneDampedTrack),
            editorBoneConstraintOrder: this.editorBoneConstraintOrder,
            virtualBones: captureVirtualBoneConstraints(this),
            bonePhysics: normalizeBonePhysicsSettingsList(this.bonePhysics),
            gpuInstancer: this.gpuInstancer ? this.gpuInstancer.toJSON() : null,
            activeMaterialSlotIndex: this.activeMaterialSlotIndex,
            parentBoneName: this.parentBoneName,
            transform: {
                position: { x: this.position.x, y: this.position.y, z: this.position.z },
                rotation: { x: this.rotation.x, y: this.rotation.y, z: this.rotation.z }, // Euler
                scale: { x: this.scale.x, y: this.scale.y, z: this.scale.z }
            },
            physics: {
                type: (this.physicsType === 'RIGIDBODY' || this.physicsType === 'KINEMATIC') ? 'DYNAMIC' : this.physicsType,
                triggerDetectionEnabled: this.triggerDetectionEnabled,
                collisionGroup: this._collisionGroup,
                collisionMask: this._collisionMask,
                mass: this.mass,
                friction: this.friction,
                restitution: this.restitution,
                linearDamping: this.linearDamping,
                angularDamping: this.angularDamping,
                colliderType: this.colliderType,
                meshColliderReduction: this.meshColliderReduction,
                colliderOffset: { x: this.colliderOffset.x, y: this.colliderOffset.y, z: this.colliderOffset.z },
                colliderScale: { x: this.colliderScale.x, y: this.colliderScale.y, z: this.colliderScale.z },
                linearFactor: { x: this.linearFactor.x, y: this.linearFactor.y, z: this.linearFactor.z },
                angularFactor: { x: this.angularFactor.x, y: this.angularFactor.y, z: this.angularFactor.z },
                fallSpeed: this.fallSpeed,
                characterStepHeight: this.characterStepHeight,
                characterMaxSlopeAngleDeg: this.characterMaxSlopeAngleDeg,
                characterSurfaceFrictionScale: this.characterSurfaceFrictionScale
            },
            scripts: this.scripts.map(s => ({
                path: s.path,
                assetId: s.assetId || '',
                enabled: s.enabled,
                functionName: s.functionName || '',
                executionMode: s.executionMode || 'Start',
                state: s.state
            })),
            tags: Array.isArray(this.tags) ? [...this.tags] : [],
            vars: this.vars.map(v => ({
                name: v.name,
                type: v.type,
                saveEnabled: !!v.saveEnabled,
                debugEnabled: !!v.debugEnabled,
                value: v.type === 'Object' && v.value && v.value.uuid ? { uuid: v.value.uuid, name: v.value.name } : v.value
            })),
            children: this.children.map(child => child.toJSON())
        };
        return data;
    }

    toPrefabJSON() {
        const data = this.toJSON();
        delete data.uuid;
        // parentUUID is no longer directly in toJSON, so no need to delete
        // delete data.parentUUID; // This line is now obsolete

        const serializeChildForPrefab = (child) => {
            if (!child) return null;
            if (typeof child.toPrefabJSON === 'function') return child.toPrefabJSON();
            if (typeof child.toJSON === 'function') {
                const childData = child.toJSON();
                delete childData.uuid;
                delete childData.parentUUID;
                if (Array.isArray(child.children) && child.children.length > 0) {
                    childData.children = child.children
                        .map(serializeChildForPrefab)
                        .filter(Boolean);
                }
                return childData;
            }
            return null;
        };

        // Recursively add children
        // The toJSON already includes children, but toPrefabJSON might want to modify them
        // If the intention is to use toPrefabJSON for children, this line should replace the children from toJSON
        if (this.children.length > 0) {
            data.children = this.children
                .map(serializeChildForPrefab)
                .filter(Boolean);
        }

        return data;
    }

    fromJSON(data) {
        this.uuid = data.uuid || this.uuid;
        this.name = data.name || this.name;
        this.type = data.type || 'GameObject';
        this.invisible = data.invisible !== undefined ? data.invisible : false;
        this.runtimeInvisible = data.runtimeInvisible !== undefined ? data.runtimeInvisible : false;
        this.editorShowBones = data.editorShowBones === true;
        this.editorRenderMode = data.editorRenderMode || 'Shaded';
        this.editorUnpickable = data.editorUnpickable !== undefined ? data.editorUnpickable : false;
        this.meshPath = data.meshPath || null;
        this.editableMesh = data.editableMesh || null;
        this.animatorPath = data.animatorPath || null;
        this.meshAssetUUID = data.meshAssetUUID || null;
        this.materialPath = data.materialPath || null;
        this.materialSlots = data.materialSlots || [];
        this.materialSlotNames = data.materialSlotNames || [];
        this.materialUUIDs = data.materialUUIDs || []; // Load UUIDs for rescue
        this.meshVisibilityOverrides = Array.isArray(data.meshVisibilityOverrides)
            ? data.meshVisibilityOverrides
                .filter((entry) => entry && typeof entry === 'object')
                .map((entry) => ({
                    uuid: String(entry.uuid || ''),
                    name: String(entry.name || ''),
                    visible: entry.visible !== false
                }))
            : [];
        const supportedBoneShapes = new Set(['LINE', 'STICK', 'PRISM', 'SPHERE', 'CUBE', 'TORUS', 'CAPSULE', 'CONE']);
        this.boneShapeOverrides = Array.isArray(data.boneShapeOverrides)
            ? data.boneShapeOverrides
                .filter((entry) => entry && String(entry.boneName || '').trim())
                .map((entry) => ({
                    boneName: String(entry.boneName).trim(),
                    shape: String(entry.shape || '').trim().toUpperCase(),
                    thickness: Math.max(0.05, Math.min(10, Number(entry.thickness) || 1)),
                    length: Math.max(0.05, Math.min(10, Number(entry.length) || 1)),
                    offset: Object.fromEntries(['x', 'y', 'z'].map((axis) => {
                        const value = Number(entry.offset?.[axis]);
                        return [axis, Number.isFinite(value) ? value : 0];
                    }))
                }))
                .filter((entry) => supportedBoneShapes.has(entry.shape))
            : [];
        this.blendShapeOverrides = Object.fromEntries(
            Object.entries(data.blendShapeOverrides || {})
                .filter(([name, value]) => name && Number.isFinite(Number(value)))
                .map(([name, value]) => [name, Number(value)])
        );
        this.editorBoneIK = normalizeEditorBoneIKSettingsList(data.editorBoneIK);
        this.editorBoneChildOf = normalizeEditorBoneChildOfSettingsList(data.editorBoneChildOf);
        this.editorBoneDampedTrack = normalizeEditorBoneDampedTrackSettingsList(data.editorBoneDampedTrack);
        this.editorBoneConstraintOrder = data.editorBoneConstraintOrder && typeof data.editorBoneConstraintOrder === 'object'
            ? Object.fromEntries(Object.entries(data.editorBoneConstraintOrder)
                .filter(([name, order]) => name && Array.isArray(order))
                .map(([name, order]) => [name, order.map(String)]))
            : {};
        this.virtualBones = normalizeVirtualBoneConstraints(data.virtualBones);
        this.syncVirtualBones();
        this.bonePhysics = normalizeBonePhysicsSettingsList(data.bonePhysics);
        this.resetBonePhysicsRuntime(false);
        if (this.gpuInstancer) this.gpuInstancer.fromJSON(data.gpuInstancer || {});
        this.activeMaterialSlotIndex = data.activeMaterialSlotIndex || 0;
        this.parentBoneName = data.parentBoneName || null;

        if (data.transform) {
            if (data.transform.position) this.setPosition(data.transform.position.x, data.transform.position.y, data.transform.position.z);
            if (data.transform.rotation) this.setRotation(data.transform.rotation.x, data.transform.rotation.y, data.transform.rotation.z);
            if (data.transform.scale) this.setScale(data.transform.scale.x, data.transform.scale.y, data.transform.scale.z);
        }

        // --- Physics Properties ---
        if (data.physics) {
            const p = data.physics;
            if (p.type !== undefined) {
                const serializedType = String(p.type || '').toUpperCase();
                if (serializedType === 'SENSOR') this.physicsType = 'TRIGGER';
                else if (serializedType === 'RIGIDBODY' || serializedType === 'KINEMATIC') this.physicsType = 'DYNAMIC';
                else this.physicsType = serializedType;
            }
            if (p.triggerDetectionEnabled !== undefined) {
                this.triggerDetectionEnabled = !!p.triggerDetectionEnabled;
            } else {
                this.triggerDetectionEnabled = this.physicsType === 'CHARACTER';
            }
            this.collisionGroup = collisionBits(p.collisionGroup, DEFAULT_COLLISION_GROUP);
            this.collisionMask = collisionBits(p.collisionMask, DEFAULT_COLLISION_MASK);
            if (p.mass !== undefined) this.mass = p.mass;
            if (p.friction !== undefined) this.friction = p.friction;
            if (p.restitution !== undefined) this.restitution = p.restitution;
            if (p.linearDamping !== undefined) this.linearDamping = p.linearDamping;
            if (p.angularDamping !== undefined) this.angularDamping = p.angularDamping;
            if (p.colliderType !== undefined) this.colliderType = p.colliderType;
            if (p.meshColliderReduction !== undefined) {
                this.meshColliderReduction = Math.max(0, Math.min(90, Number(p.meshColliderReduction) || 0));
            }

            if (p.colliderOffset) this.colliderOffset.set(p.colliderOffset.x, p.colliderOffset.y, p.colliderOffset.z);
            if (p.colliderScale) this.colliderScale.set(p.colliderScale.x, p.colliderScale.y, p.colliderScale.z);

            if (p.linearFactor) this.linearFactor.set(p.linearFactor.x, p.linearFactor.y, p.linearFactor.z);
            if (p.angularFactor) this.angularFactor.set(p.angularFactor.x, p.angularFactor.y, p.angularFactor.z);
            if (p.fallSpeed !== undefined) this.fallSpeed = p.fallSpeed;
            if (p.characterStepHeight !== undefined) this.characterStepHeight = p.characterStepHeight;
            if (p.characterMaxSlopeAngleDeg !== undefined) this.characterMaxSlopeAngleDeg = p.characterMaxSlopeAngleDeg;
            if (p.characterSurfaceFrictionScale !== undefined) this.characterSurfaceFrictionScale = p.characterSurfaceFrictionScale;
        } else {
            // DEPRECATED FALLBACK: Old format had them at root
            if (data.linearFactor) this.linearFactor.set(data.linearFactor.x, data.linearFactor.y, data.linearFactor.z);
            if (data.angularFactor) this.angularFactor.set(data.angularFactor.x, data.angularFactor.y, data.angularFactor.z);
        }

        // Load Scripts
        if (data.scripts) {
            this.scripts = data.scripts.map(s => ({
                path: s.path,
                assetId: s.assetId || '',
                enabled: s.enabled !== undefined ? s.enabled : true,
                functionName: s.functionName || '',
                executionMode: s.executionMode || 'Start',
                instance: null,
                state: s.state || {},
                _started: false
            }));
        }

        // Load Tags
        this.tags = Array.isArray(data.tags) ? [...data.tags] : [];

        // Load Variables
        if (data.vars) {
            this.vars = data.vars.map(v => {
                let val = v.value;
                // If it's an object reference that was saved as {uuid, name}, we'll need to resolve it
                // LogicRunner or Engine usually handles this resolution during runtime or post-load
                return { name: v.name, type: v.type, value: val, saveEnabled: !!v.saveEnabled, debugEnabled: !!v.debugEnabled };
            });
        }
    }

    onRemove() {
        this.gpuInstancer?.dispose?.();
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(GameObject.prototype, {
    includeInherited: true,
    include: [
        'collisionEnter', 'collisionStay', 'checkCollision', 'collisionExit',
        'triggerEnter', 'triggerStay', 'triggerExit',
        'applyMovement', 'rotate', 'setPosition', 'setRotation', 'setScale', 'moveTo',
        'getAxisVector', 'isMoving', 'raycast', 'isOnScreen', 'getNormalizedScreenPosition', 'setNormalizedScreenPosition', 'getDistance', 'getAngleBy',
        'setVisibility', 'setActive', 'destroy', 'setDynamics', 'setValue',
        'getVariable', 'setVariable', 'hasVariable', 'setParent', 'clearParent',
        'lookAt', 'lookAt2D', 'setColor', 'setMaterialColor', 'addWaterRipple', 'clearWaterRipples',
        'getMesh', 'hasMesh', 'getMeshView', 'getMeshVertices', 'getMeshVertex',
        'getMeshIndices', 'getMeshPolygon', 'setMeshVertex', 'setMeshVertices', 'replaceMesh',
        'playAction', 'stopAction', 'setActionSpeed', 'setActionLoop', 'setActionPlayback',
        'characterController', 'applyImpulse', 'applyForce', 'jump', 'setVelocity',
        'setAngularVelocity', 'getBone', 'getBoneByIndex', 'getBones', 'hasBone'
    ],
    signatures: {
        playAction: [
            ['actionName', 'name'], 'speed', 'loop', 'interruptMode',
            'blendIn', 'blendOut', 'influence', ['mode', 'playbackMode']
        ],
        stopAction: [['actionName', 'name'], 'fadeTime'],
        setActionSpeed: [['actionName', 'name'], 'speed'],
        setActionLoop: [['actionName', 'name'], 'loop'],
        setActionPlayback: [['actionName', 'name'], 'isPlaying'],
        setParent: [['parent', 'newParent'], 'options']
    }
});

