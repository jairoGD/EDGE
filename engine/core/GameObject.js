
import * as THREE from 'three';

export class GameObject {
    constructor(name = 'GameObject', uuid = null) {
        this.name = name;
        this.uuid = uuid || THREE.MathUtils.generateUUID();
        this.type = 'GameObject';
        this.enabled = true;
        this.invisible = false;
        this.editorUnpickable = false;
        this.meshPath = null; // Path to the 3D model file (e.g., .fbx)
        this.meshAssetUUID = null; // UUID of the source asset file (for rescue)
        this.materialPath = null; // DEPRECATED: Use materialSlots[0]
        this.materialSlots = []; // Array of material paths (.mat)
        this.materialSlotNames = []; // Array of material names from the source model (parallel to materialSlots)
        this.materialUUIDs = []; // Array of material UUIDs (parallel to materialSlots, for rescue)
        this.activeMaterialSlotIndex = 0; // For UI selection
        this.parentBoneName = null; // Name of the bone this object is parented to (if any)

        // Parent-child hierarchy
        this.parent = null;
        this.children = [];

        // Physics
        this.body = null; // Rapier RigidBody
        this.physicsOffset = null; // Stored during init

        // Character Platform Riding State
        this._standingOn = null;
        this._platformLastPos = new THREE.Vector3();
        this._hasPlatformContact = false;

        // Rotation Lock (Dynamic for Characters)
        this._rotationLockYRequested = false;

        // For now, every GameObject has a mesh so we can see it
        // In the future, this would be a Component
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.userData.gameObject = this; // Link back

        // Physics Properties
        this.physicsType = 'NONE'; // NONE, STATIC, DYNAMIC, CHARACTER, TRIGGER
        this.triggerDetectionEnabled = false;
        this.mass = 1;
        this.friction = 0.5;
        this.restitution = 0.0; // Bounciness
        this.linearDamping = 0.04; // Fall speed / air resistance
        this.angularDamping = 0.1;
        this.fallSpeed = 15.0; // Artificial gravity for kinetic jumps/falls
        this._vVel = 0; // Vertical velocity for custom gravity
        this.colliderType = 'BOX'; // BOX, SPHERE, CAPSULE, CYLINDER, CONVEX, MESH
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
        this._actionStopTimers = new Map();
        this._actionInfluenceTimers = new Map();
        this._actionFinishedVersion = 0;
        this._lastFinishedActionName = '';
        this._lastFinishedActionTime = 0;
        this._actionLoopVersion = 0;
        this._lastLoopedActionName = '';
        this._lastLoopedActionTime = 0;
        this._mixerFinishedHandler = null;
        this._mixerLoopHandler = null;

        // Tag System
        this.tags = [];

        // Variable System (Blender-style)
        this.vars = []; // { name, type, value, saveEnabled }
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
    addScript(path) {
        if (this.scripts.find(s => s.path === path)) return;
        this.scripts.push({
            path: path,
            enabled: true,
            instance: null,
            state: {},
            _started: false
        });
    }

    removeScript(path) {
        const index = this.scripts.findIndex(s => s.path === path);
        if (index > -1) {
            const script = this.scripts[index];
            if (script.instance && script.instance.onDestroy) {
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
        this.mesh.position.set(x, y, z);
    }

    setRotation(x, y, z) {
        this.mesh.rotation.set(x, y, z);
    }

    setScale(x, y, z) {
        this.mesh.scale.set(x, y, z);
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
                if (this._activeAction === finishedAction || (finishedName && this._activeActionName === finishedName)) {
                    this._activeAction = null;
                    this._activeActionName = null;
                }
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
        if (typeof this._activeActionName === 'string' && this._activeActionName.trim()) {
            return this._activeActionName.trim();
        }
        return '';
    }

    async playAction(name, loop = true, blendSpeed = 1.0, blendIn = 0.2, blendOut = 0.2, blendMode = 'Normal', influence = 1.0) {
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

        const speedValue = Number(blendSpeed);
        const finalSpeed = Number.isFinite(speedValue) ? speedValue : 1.0;
        const finalBlendIn = Math.max(0, Number(blendIn) || 0);
        const finalBlendOut = Math.max(0, Number(blendOut) || 0);
        const influenceValue = Number(influence);
        const finalInfluence = THREE.MathUtils.clamp(Number.isFinite(influenceValue) ? influenceValue : 1.0, 0, 1);
        const isLoop = !!loop;
        const wrapMode = isLoop ? THREE.LoopRepeat : THREE.LoopOnce;
        const requestedBlendMode = String(blendMode || 'Normal').trim().toLowerCase() === 'additive'
            ? THREE.AdditiveAnimationBlendMode
            : THREE.NormalAnimationBlendMode;

        // 1. IDEMPOTENCY GUARD
        if (this._activeActionName === name) {
            const action = this.actions[name];
            if (action) {
                // ROBUSTNESS FIX: If the mixer was replaced, we must refresh the action
                if (action.getMixer() !== this.mixer || action.blendMode !== requestedBlendMode) {
                    delete this.actions[name];
                    this._activeActionName = null;
                    this._activeAction = null;
                    // FALL THROUGH to Trigger New Intent below
                } else {
                    // Update live parameters
                    action.setLoop(wrapMode);
                    action.setEffectiveTimeScale(finalSpeed);
                    action.setEffectiveWeight(finalInfluence);

                    if (!action.isRunning()) {
                        action.reset();
                        action.play();
                        if (finalBlendIn > 0) action.fadeIn(finalBlendIn);
                    }
                    return action;
                }
            } else if (this._loadingActions.has(name)) {
                // Still loading from a previous frame's call
                return null;
            }
        }

        // 2. TRIGGER NEW INTENT
        // We set the name early to guard subsequent frames while we await loading
        this._activeActionName = name;

        if (!this.actions[name]) {
            if (this._loadingActions.has(name)) return null;
            this._loadingActions.add(name);

            const engine = window.EDGE ? window.EDGE.engine : null;
            const engineRoot = engine && engine.projectRoot ? String(engine.projectRoot) : '';
            const windowRoot = (typeof window !== 'undefined' && window.projectRoot) ? String(window.projectRoot) : '';
            const projectRoot = (windowRoot || engineRoot).replace(/\\/g, '/').replace(/\/+$/, '');
            if (projectRoot) {
                const actionPath = projectRoot + '/actions/' + name + '.action';

                // --- ASSET PRELOADER (SYNC FAST PATH) ---
                if (engine && engine.preloader) {
                    const cachedClip = engine.preloader.getAsset(actionPath);
                    if (cachedClip) {
                        if (this.mixer) {
                            this.actions[name] = this.mixer.clipAction(cachedClip, undefined, requestedBlendMode);
                        }
                        this._loadingActions.delete(name);

                        if (this._activeActionName !== name) return null;
                        if (!this.actions[name]) {
                            this._activeActionName = null;
                            return null;
                        }

                        // Proceed immediately via FAST PATH
                        return this._applyActionTransition(name, wrapMode, finalSpeed, finalBlendIn, finalBlendOut, finalInfluence);
                    }
                }

                // --- ASYNC SLOW PATH (Fallback) ---
                try {
                    const actRes = await fetch(`/fs/read?path=${encodeURIComponent(actionPath)}`);
                    if (actRes.ok) {
                        const json = await actRes.json();
                        const clip = THREE.AnimationClip.parse(json);
                          clip.name = name;

                          // Re-check mixer right before binding (in case it swapped during await)
                          if (this.mixer) {
                              this.actions[name] = this.mixer.clipAction(clip, undefined, requestedBlendMode);
                          }
                      }
                } catch (e) {
                    console.error(`[Animation] Failed to load ${name}:`, e);
                } finally {
                    this._loadingActions.delete(name);
                    // If the intent changed while we were loading, don't proceed to play this one.
                    if (this._activeActionName !== name) return null;
                    if (!this.actions[name]) {
                        this._activeActionName = null;
                        return null;
                    }
                }
            } else {
                this._loadingActions.delete(name);
                this._activeActionName = null;
                return null;
            }
        }

        return this._applyActionTransition(name, wrapMode, finalSpeed, finalBlendIn, finalBlendOut, finalInfluence);
    }

    _applyActionTransition(name, wrapMode, finalSpeed, finalBlendIn, finalBlendOut, finalInfluence) {
        const newAction = this.actions[name];
        const oldAction = this._activeAction;
        this._activeAction = newAction;

        // 2. PREPARE NEW ACTION
        newAction.reset();
        newAction.setLoop(wrapMode);
        newAction.setEffectiveTimeScale(finalSpeed);
        newAction.setEffectiveWeight(finalBlendIn > 0 ? 0 : finalInfluence);

        const pendingStopTimer = this._actionStopTimers.get(name);
        if (pendingStopTimer) {
            clearTimeout(pendingStopTimer);
            this._actionStopTimers.delete(name);
        }
        const pendingInfluenceTimer = this._actionInfluenceTimers.get(name);
        if (pendingInfluenceTimer) {
            clearTimeout(pendingInfluenceTimer);
            this._actionInfluenceTimers.delete(name);
        }

        // 3. APPLY BLEND
        if (oldAction && oldAction !== newAction) {
            for (const [actionName, timer] of this._actionStopTimers.entries()) {
                if (!timer) continue;
                clearTimeout(timer);
                this._actionStopTimers.delete(actionName);
            }
        }

        if (oldAction && oldAction.isRunning() && oldAction !== newAction) {
            newAction.play();

            if (finalBlendIn > 0 && typeof newAction.fadeIn === 'function') {
                newAction.fadeIn(finalBlendIn);
            } else {
                newAction.setEffectiveWeight(finalInfluence);
            }

            if (finalBlendOut > 0 && typeof oldAction.fadeOut === 'function') {
                oldAction.fadeOut(finalBlendOut);
                const oldName = Object.keys(this.actions || {}).find((key) => this.actions[key] === oldAction);
                if (oldName) {
                    const timer = setTimeout(() => {
                        try { oldAction.stop(); } catch (_error) { /* ignored */ }
                        this._actionStopTimers.delete(oldName);
                    }, Math.max(1, Math.round(finalBlendOut * 1000)));
                    this._actionStopTimers.set(oldName, timer);
                }
            } else {
                oldAction.stop();
            }
        } else {
            newAction.play();
            if (finalBlendIn > 0) {
                newAction.fadeIn(finalBlendIn);
            } else {
                newAction.setEffectiveWeight(finalInfluence);
            }
            if (oldAction && oldAction !== newAction) oldAction.stop();
        }
        if (finalBlendIn > 0) {
            if (finalInfluence < 0.999) {
                const timer = setTimeout(() => {
                    try { newAction.setEffectiveWeight(finalInfluence); } catch (_error) { /* ignored */ }
                    this._actionInfluenceTimers.delete(name);
                }, Math.max(1, Math.round(finalBlendIn * 1000)));
                this._actionInfluenceTimers.set(name, timer);
            }
        } else {
            newAction.setEffectiveWeight(finalInfluence);
        }

        // 4. CLEANUP
        for (const key in this.actions) {
            const act = this.actions[key];
            if (act !== newAction && act !== oldAction && act.isRunning()) {
                act.stop();
            }
        }

        return newAction;
    }

    stopAllAnimations(fadeTime = 0.2) {
        for (const key in this.actions) {
            const action = this.actions[key];
            if (action.isRunning()) {
                action.fadeOut(fadeTime);
            }
        }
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

        const safeFade = Math.max(0, Number(fadeTime) || 0);
        targets.forEach(([actionName, action]) => {
            const previousTimer = this._actionStopTimers.get(actionName);
            if (previousTimer) {
                clearTimeout(previousTimer);
                this._actionStopTimers.delete(actionName);
            }
            const previousInfluenceTimer = this._actionInfluenceTimers.get(actionName);
            if (previousInfluenceTimer) {
                clearTimeout(previousInfluenceTimer);
                this._actionInfluenceTimers.delete(actionName);
            }

            if (safeFade > 0 && typeof action.fadeOut === 'function' && action.isRunning && action.isRunning()) {
                action.fadeOut(safeFade);
                const timer = setTimeout(() => {
                    try { action.stop(); } catch (_error) { /* ignored */ }
                    this._actionStopTimers.delete(actionName);
                }, Math.max(1, Math.round(safeFade * 1000)));
                this._actionStopTimers.set(actionName, timer);
            } else if (typeof action.stop === 'function') {
                action.stop();
            }

            if (this._activeAction === action || this._activeActionName === actionName) {
                this._activeAction = null;
                this._activeActionName = null;
            }
        });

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
            return true;
        }

        if (this._activeAction && typeof this._activeAction.setLoop === 'function') {
            this._activeAction.setLoop(wrapMode);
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

        // Clean up old body if exists
        if (this.body) {
            engine.physicsWorld.removeRigidBody(this.body);
            this.body = null;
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
        calculateLocalBox(this.mesh, box);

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
        if (this.physicsType === 'DYNAMIC' || this.physicsType === 'CHARACTER') {
            rbDesc = RAPIER.RigidBodyDesc.dynamic();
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

        if (this.mass !== undefined && this.mass !== null && this.mass > 0) {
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
                // They are equivalent!
                clDesc = RAPIER.ColliderDesc.capsule(sy * 0.5, Math.max(sx, sz) * 0.5);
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
            let friction = this.friction !== undefined ? this.friction : 0.5;
            if (this.physicsType === 'CHARACTER') {
                friction = 0.001; // Force minimal friction to prevent wall sticking while maintaining platform stability
            }
            clDesc.setFriction(friction);
            clDesc.setRestitution(this.restitution !== undefined ? this.restitution : 0);
            clDesc.setSensor(this.physicsType === 'TRIGGER');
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

            engine.physicsWorld.createCollider(clDesc, this.body);
        }

        // Apply Axis Locks (Rapier approach)
        if (this.physicsType === 'DYNAMIC') {
            this.body.setEnabledRotations(
                this.angularFactor.x > 0,
                this.angularFactor.y > 0,
                this.angularFactor.z > 0
            );
            this.body.lockTranslations(
                this.linearFactor.x === 0,
                this.linearFactor.y === 0,
                this.linearFactor.z === 0,
                true
            );
        } else if (this.physicsType === 'CHARACTER') {
            // CHARACTER: X and Z MUST always be locked to keep the character upright.
            // Y is always enabled at init; the anti-spin logic in Engine.js manages it per-frame.
            this.body.setEnabledRotations(
                false,  // X: always locked
                true,   // Y: free (managed dynamically per-frame)
                false,  // Z: always locked
                true
            );
            this.body.lockTranslations(
                this.linearFactor.x === 0,
                this.linearFactor.y === 0,
                this.linearFactor.z === 0,
                true
            );
            this.body.setGravityScale(0, true);
        }
    }

    createConvexHullDesc() {
        const points = [];
        const traverseAndAddPoints = (node) => {
            if (node.isMesh && node.geometry) {
                const pos = node.geometry.attributes.position;
                const localMatrix = node.matrix;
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
                    traverseAndAddPoints(child);
                }
            }
        };
        traverseAndAddPoints(this.mesh);
        return RAPIER.ColliderDesc.convexHull(new Float32Array(points));
    }

    createTrimeshDesc() {
        const vertices = [];
        const indices = [];
        let vertexOffset = 0;

        const traverseAndAddTriangles = (node) => {
            if (node.isMesh && node.geometry) {
                const pos = node.geometry.attributes.position;
                const index = node.geometry.index;
                const localMatrix = node.matrix;

                for (let i = 0; i < pos.count; i++) {
                    const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                    v.applyMatrix4(localMatrix);
                    v.x *= this.colliderScale.x;
                    v.y *= this.colliderScale.y;
                    v.z *= this.colliderScale.z;
                    vertices.push(v.x, v.y, v.z);
                }

                if (index) {
                    for (let i = 0; i < index.count; i++) {
                        indices.push(index.getX(i) + vertexOffset);
                    }
                } else {
                    for (let i = 0; i < pos.count; i++) {
                        indices.push(i + vertexOffset);
                    }
                }
                vertexOffset += pos.count;
            }
            for (let i = 0; i < node.children.length; i++) {
                const child = node.children[i];
                if (!child.userData.gameObject || child.userData.gameObject === this) {
                    traverseAndAddTriangles(child);
                }
            }
        };

        traverseAndAddTriangles(this.mesh);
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

        this.body.setTranslation({ x: physicsPos.x, y: physicsPos.y, z: physicsPos.z }, true);
        this.body.setRotation({ x: worldQuat.x, y: worldQuat.y, z: worldQuat.z, w: worldQuat.w }, true);

        // Reset velocities if dynamic
        if (this.physicsType === 'DYNAMIC' || this.physicsType === 'CHARACTER') {
            this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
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
            editorUnpickable: this.editorUnpickable,
            parentUUID: this.parent ? this.parent.uuid : null,
            meshPath: this.meshPath,
            meshAssetUUID: this.meshAssetUUID,
            materialPath: this.materialPath, // Persist for backward compatibility
            materialSlots: this.materialSlots, // Save slots
            materialSlotNames: this.materialSlotNames, // Save names for deduplication mapping
            materialUUIDs: this.materialUUIDs, // Save UUIDs for rescue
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
                mass: this.mass,
                friction: this.friction,
                restitution: this.restitution,
                linearDamping: this.linearDamping,
                angularDamping: this.angularDamping,
                colliderType: this.colliderType,
                colliderOffset: { x: this.colliderOffset.x, y: this.colliderOffset.y, z: this.colliderOffset.z },
                colliderScale: { x: this.colliderScale.x, y: this.colliderScale.y, z: this.colliderScale.z },
                linearFactor: { x: this.linearFactor.x, y: this.linearFactor.y, z: this.linearFactor.z },
                angularFactor: { x: this.angularFactor.x, y: this.angularFactor.y, z: this.angularFactor.z },
                fallSpeed: this.fallSpeed
            },
            scripts: this.scripts.map(s => ({ path: s.path, enabled: s.enabled, state: s.state })),
            tags: Array.isArray(this.tags) ? [...this.tags] : [],
            vars: this.vars.map(v => ({
                name: v.name,
                type: v.type,
                saveEnabled: !!v.saveEnabled,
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

        // Recursively add children
        // The toJSON already includes children, but toPrefabJSON might want to modify them
        // If the intention is to use toPrefabJSON for children, this line should replace the children from toJSON
        if (this.children.length > 0) {
            data.children = this.children.map(child => child.toPrefabJSON());
        }

        return data;
    }

    fromJSON(data) {
        this.uuid = data.uuid || this.uuid;
        this.name = data.name || this.name;
        this.type = data.type || 'GameObject';
        this.invisible = data.invisible !== undefined ? data.invisible : false;
        this.editorUnpickable = data.editorUnpickable !== undefined ? data.editorUnpickable : false;
        this.meshPath = data.meshPath || null;
        this.meshAssetUUID = data.meshAssetUUID || null;
        this.materialPath = data.materialPath || null;
        this.materialSlots = data.materialSlots || [];
        this.materialSlotNames = data.materialSlotNames || [];
        this.materialUUIDs = data.materialUUIDs || []; // Load UUIDs for rescue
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
            if (p.mass !== undefined) this.mass = p.mass;
            if (p.friction !== undefined) this.friction = p.friction;
            if (p.restitution !== undefined) this.restitution = p.restitution;
            if (p.linearDamping !== undefined) this.linearDamping = p.linearDamping;
            if (p.angularDamping !== undefined) this.angularDamping = p.angularDamping;
            if (p.colliderType !== undefined) this.colliderType = p.colliderType;

            if (p.colliderOffset) this.colliderOffset.set(p.colliderOffset.x, p.colliderOffset.y, p.colliderOffset.z);
            if (p.colliderScale) this.colliderScale.set(p.colliderScale.x, p.colliderScale.y, p.colliderScale.z);

            if (p.linearFactor) this.linearFactor.set(p.linearFactor.x, p.linearFactor.y, p.linearFactor.z);
            if (p.angularFactor) this.angularFactor.set(p.angularFactor.x, p.angularFactor.y, p.angularFactor.z);
            if (p.fallSpeed !== undefined) this.fallSpeed = p.fallSpeed;
        } else {
            // DEPRECATED FALLBACK: Old format had them at root
            if (data.linearFactor) this.linearFactor.set(data.linearFactor.x, data.linearFactor.y, data.linearFactor.z);
            if (data.angularFactor) this.angularFactor.set(data.angularFactor.x, data.angularFactor.y, data.angularFactor.z);
        }

        // Load Scripts
        if (data.scripts) {
            this.scripts = data.scripts.map(s => ({
                path: s.path,
                enabled: s.enabled !== undefined ? s.enabled : true,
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
                return { name: v.name, type: v.type, value: val, saveEnabled: !!v.saveEnabled };
            });
        }
    }
}


