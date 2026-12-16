import * as THREE from 'three';
import { applyBlendShapeOverrides } from '../../core/BlendShapes.js?v=2';

// --- COMMAND INTERFACE ---
// execute()
// undo()

export class CreateObjectCommand {
    constructor(engine, objectName, type = 'GameObject', prefabPath = null, initialPosition = null) {
        this.engine = engine;
        this.objectName = objectName;
        this.type = type;
        this.prefabPath = prefabPath;
        this.initialPosition = initialPosition && typeof initialPosition === 'object'
            ? {
                x: Number(initialPosition.x) || 0,
                y: Number(initialPosition.y) || 0,
                z: Number(initialPosition.z) || 0
            }
            : null;
        this.parentUUID = null;
        this.createdObjectUUID = null; // Store UUID to find it later
        this.pendingOperation = null;
        console.log("CreateObjectCommand constructor:", this.type, this.prefabPath);
    }

    execute() {
        let parent = null;
        if (this.parentUUID) {
            parent = this.engine.gameObjects.find(g => g.uuid === this.parentUUID);
        }

        let obj;
        if (this.type === 'Camera') {
            obj = this.engine.createCamera(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'Speaker') {
            obj = this.engine.createSpeaker(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'Text3D') {
            obj = this.engine.createText3D(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'SpriteObj') {
            obj = this.engine.createSpriteObj(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'GlobalLight' || this.type === 'DirectionalLight') {
            obj = this.engine.createDirectionalLight(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'PointLight') {
            obj = this.engine.createPointLight(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'SpotLight') {
            obj = this.engine.createSpotLight(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'LightProbeGrid') {
            obj = this.engine.createLightProbeGrid(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'ParticleEmitter') {
            obj = this.engine.createParticleEmitter(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'TrailRenderer') {
            obj = this.engine.createTrailRenderer(this.objectName, this.createdObjectUUID, parent);
        } else if (this.type === 'Terrain') {
            obj = this.engine.createTerrain(this.objectName, this.createdObjectUUID, parent);
            if (obj && this.prefabPath) {
                obj.terrainAssetPath = this.prefabPath;
                if (typeof obj.loadTerrainAsset === 'function') {
                    this.pendingOperation = obj.loadTerrainAsset(this.engine).then(() => {
                        if (window.refreshInspector) window.refreshInspector();
                    }).catch((error) => {
                        console.error('[Terrain] Failed to load dropped terrain asset:', error);
                    });
                }
            }
        } else if (this.type === 'PrefabActor') {
            obj = this.engine.createPrefabActor(this.objectName, this.prefabPath, this.createdObjectUUID, parent);
        } else if (this.type === 'Empty') {
            obj = this.engine.createEmpty(this.objectName, this.createdObjectUUID, parent);
        } else {
            obj = this.engine.createGameObject(this.objectName, this.createdObjectUUID, parent);

            // For primitive creation via menu, we pass the mesh path
            if (this.prefabPath) {
                obj.meshPath = this.prefabPath;
                this.engine.loadMeshForObject(obj);
            }
        }

        if (!obj) return;
        if (this.initialPosition) {
            if (typeof obj.setPosition === 'function') {
                obj.setPosition(this.initialPosition.x, this.initialPosition.y, this.initialPosition.z);
            } else if (obj.mesh && obj.mesh.position) {
                obj.mesh.position.set(this.initialPosition.x, this.initialPosition.y, this.initialPosition.z);
            }
        }
        this.createdObjectUUID = obj.uuid;

        // Auto select it? Maybe handled by caller.
        if (window.selectGameObject) window.selectGameObject(obj.uuid);
    }

    undo() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.createdObjectUUID);
        if (go) {
            this.engine.removeGameObjectRecursive(go);

            // UI Update
            if (window.refreshOutliner) window.refreshOutliner();
            if (window.selectGameObject) window.selectGameObject(null); // Deselect
        }
    }
}

function findObject(engine, uuid) {
    const go = engine.gameObjects.find(g => g.uuid === uuid);
    if (go) return go;

    const editorVirtualObject = typeof window !== 'undefined'
        && typeof window.resolveEditorIKSelectionObject === 'function'
        ? window.resolveEditorIKSelectionObject(uuid)
        : null;
    if (editorVirtualObject) return editorVirtualObject;

    // Check if it's a virtual model node (Bone/Mesh in model hierarchy)
    if (typeof uuid === 'string' && uuid.includes('_node_')) {
        const parts = uuid.split('_node_');
        const ownerUuid = parts[0];
        const nodeName = parts.slice(1).join('_node_');

        const owner = engine.gameObjects.find(g => g.uuid === ownerUuid);
        if (owner && owner.mesh) {
            let targetNode = null;
            owner.mesh.traverse(node => {
                if (node.name === nodeName) targetNode = node;
            });
            if (targetNode) {
                return {
                    uuid: uuid,
                    mesh: targetNode,
                    isVirtual: true,
                    parent: owner
                };
            }
        }
    }
    return null;
}

export class TransformCommand {
    constructor(engine, objectUUID, oldTransform, newTransform, options = {}) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.editorPose = options.editorPose === true;
        if (this.editorPose) {
            this.oldTransform = cloneHistorySnapshotValue(oldTransform);
            this.newTransform = cloneHistorySnapshotValue(newTransform);
            return;
        }

        // Clone the data by extracting simple values
        // We do this to avoid THREE.Euler serialization issues (which use _x, _y, _z)
        this.oldTransform = {
            position: { x: oldTransform.position.x, y: oldTransform.position.y, z: oldTransform.position.z },
            rotation: { x: oldTransform.rotation.x, y: oldTransform.rotation.y, z: oldTransform.rotation.z }, // Euler
            scale: { x: oldTransform.scale.x, y: oldTransform.scale.y, z: oldTransform.scale.z }
        };

        this.newTransform = {
            position: { x: newTransform.position.x, y: newTransform.position.y, z: newTransform.position.z },
            rotation: { x: newTransform.rotation.x, y: newTransform.rotation.y, z: newTransform.rotation.z },
            scale: { x: newTransform.scale.x, y: newTransform.scale.y, z: newTransform.scale.z }
        };
    }

    execute() {
        this._applyTransform(this.newTransform);
    }

    undo() {
        this._applyTransform(this.oldTransform);
    }

    _applyTransform(t) {
        const obj = findObject(this.engine, this.objectUUID);
        if (obj && obj.type !== 'Terrain' && obj.editorTransformLocked !== true) {
            if (this.editorPose) {
                if (obj.applyEditorPoseTransform?.(t)) this._refreshAfterTransform();
                return;
            }
            const target = obj.mesh || obj;

            // Check if scale actually changed to trigger physics rebuild
            const oldScale = target.scale.clone();
            const scaleChanged = Math.abs(oldScale.x - t.scale.x) > 0.001 ||
                Math.abs(oldScale.y - t.scale.y) > 0.001 ||
                Math.abs(oldScale.z - t.scale.z) > 0.001;

            target.position.set(t.position.x, t.position.y, t.position.z);
            target.rotation.set(t.rotation.x, t.rotation.y, t.rotation.z);
            target.scale.set(t.scale.x, t.scale.y, t.scale.z);

            if (typeof target.updateMatrixWorld === 'function') {
                target.updateMatrixWorld(true);
            }

            // Keep the physics body aligned on Undo/Redo. Scaling requires a
            // collider rebuild; position and rotation only need a regular sync.
            if (typeof obj.syncEditorTransform === 'function') {
                obj.syncEditorTransform();
            } else if (scaleChanged && obj.physicsType && obj.physicsType !== 'NONE' && obj.initPhysicsBody) {
                obj.initPhysicsBody(this.engine);
            } else if (typeof obj.syncPhysicsToMesh === 'function') {
                obj.syncPhysicsToMesh();
            }

            this._refreshAfterTransform();
        }
    }

    _refreshAfterTransform() {
        // IK helpers must persist their authored transform before updating the visual handle.
        window.editorIKController?.update?.();
        if (window.updateGizmoVisibility) window.updateGizmoVisibility();
        if (window.updateInspectorValues) window.updateInspectorValues();
        if (window.updateCameraPreview) window.updateCameraPreview();
    }
}

export class SetTransformCommand extends TransformCommand { }

export class DeleteObjectCommand {
    constructor(engine, objectUUID) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.serializedObject = null;
        this.index = -1;
        this.terrainDensity = null;
    }

    execute() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            this.serializedObject = go.toJSON(); // Backup state
            if (go.type === 'Terrain' && typeof go.captureDensity === 'function') {
                this.terrainDensity = go.captureDensity();
            }
            this.index = this.engine.gameObjects.indexOf(go);

            // Use the engine's standard removal method to trigger lifecycle hooks (onRemove)
            this.engine.removeGameObject(go);

            // UI Update
            if (window.refreshOutliner) window.refreshOutliner();
            if (window.selectGameObject) window.selectGameObject(null);
        }
    }

    undo() {
        if (this.serializedObject && this.index > -1) {
            // Re-create
            let obj;
            if (this.serializedObject.type === 'Camera') {
                obj = this.engine.createCamera(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'Speaker') {
                obj = this.engine.createSpeaker(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'Text3D') {
                obj = this.engine.createText3D(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'SpriteObj') {
                obj = this.engine.createSpriteObj(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'GlobalLight' || this.serializedObject.type === 'DirectionalLight') {
                obj = this.engine.createDirectionalLight(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'PointLight') {
                obj = this.engine.createPointLight(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'SpotLight') {
                obj = this.engine.createSpotLight(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'LightProbeGrid') {
                obj = this.engine.createLightProbeGrid(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'ParticleEmitter') {
                obj = this.engine.createParticleEmitter(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'TrailRenderer') {
                obj = this.engine.createTrailRenderer(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'Terrain') {
                obj = this.engine.createTerrain(this.serializedObject.name, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'PrefabActor') {
                obj = this.engine.createPrefabActor(this.serializedObject.name, this.serializedObject.prefabPath, this.serializedObject.uuid);
            } else if (this.serializedObject.type === 'Empty') {
                obj = this.engine.createEmpty(this.serializedObject.name, this.serializedObject.uuid);
            } else {
                obj = this.engine.createGameObject(this.serializedObject.name, this.serializedObject.uuid);
            }

            if (obj && (this.serializedObject.type === 'Text3D' || this.serializedObject.type === 'SpriteObj' || this.serializedObject.type === 'Terrain' || this.serializedObject.type === 'LightProbeGrid' || this.serializedObject.type === 'TrailRenderer') && typeof obj.fromJSON === 'function') {
                obj.fromJSON(this.serializedObject);
            }
            if (obj && obj.type === 'Terrain' && this.terrainDensity && typeof obj.restoreDensity === 'function') {
                obj.restoreDensity(this.terrainDensity);
            }

            // Restore Transform
            if (obj && this.serializedObject.transform) {
                const t = this.serializedObject.transform;
                obj.setPosition(t.position.x, t.position.y, t.position.z);
                obj.setRotation(t.rotation.x, t.rotation.y, t.rotation.z);
                obj.setScale(t.scale.x, t.scale.y, t.scale.z);
            }
            // Restore properties
            if (obj && this.serializedObject.focalLength) {
                obj.focalLength = this.serializedObject.focalLength;
            }
            if (obj && this.serializedObject.meshPath) {
                obj.meshPath = this.serializedObject.meshPath;
                if (window.engineRef && window.engineRef.loadMeshForObject) {
                    window.engineRef.loadMeshForObject(obj);
                }
            }

            // Move to correct index if possible (push adds to end, so we might need to splice)
            // But create functions push. So we pop and insert.
            // Simplified: It's at the end now.
            // If strict order matters, we'd handle it. For now, end is fine.

            if (window.refreshOutliner) window.refreshOutliner();
        }
    }
}

export class SelectionCommand {
    constructor(engine, newUUIDs, oldUUIDs) {
        this.engine = engine;
        this.newUUIDs = Array.isArray(newUUIDs) ? [...newUUIDs] : [];
        this.oldUUIDs = Array.isArray(oldUUIDs) ? [...oldUUIDs] : [];
    }

    execute() {
        if (window.applySelectionState) window.applySelectionState(this.newUUIDs);
    }

    undo() {
        if (window.applySelectionState) window.applySelectionState(this.oldUUIDs);
    }
}

export class DuplicateObjectCommand {
    constructor(engine, originalUUID) {
        this.engine = engine;
        this.originalUUID = originalUUID;
        this.newObjectUUID = null;
    }

    execute() {
        const original = this.engine.gameObjects.find(g => g.uuid === this.originalUUID);
        if (!original) return;

        // Use serialization to perform deep clone
        const prefabData = original.toPrefabJSON();

        // Instantiate using the engine's standard workflow
        // Parent is same as original to maintain hierarchy level
        const rootNewObj = this.engine.instantiatePrefab(prefabData, null, original.parent, {
            skipTerrainAssetLoad: original.type === 'Terrain'
        });
        if (!rootNewObj) return;

        if (original.type === 'Terrain' && rootNewObj?.type === 'Terrain' && typeof original.captureDensity === 'function') {
            rootNewObj.restoreDensity(original.captureDensity());
            const safeName = String(rootNewObj.name || 'Terrain').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Terrain';
            rootNewObj.terrainAssetPath = `models/${safeName}_${String(rootNewObj.uuid).slice(0, 8)}.terrain.model`;
        }

        this.newObjectUUID = rootNewObj.uuid;

        // UI Update
        if (window.refreshOutliner) window.refreshOutliner();
        if (window.selectGameObject) window.selectGameObject(rootNewObj.uuid);
    }

    undo() {
        if (!this.newObjectUUID) return;

        const go = this.engine.gameObjects.find(g => g.uuid === this.newObjectUUID);
        if (go) {
            this.engine.removeGameObjectRecursive(go);

            // UI Update
            if (window.refreshOutliner) window.refreshOutliner();
            if (window.selectGameObject) window.selectGameObject(null);
        }
    }
}

// --- NEW COMMANDS FOR COMPREHENSIVE UNDO/REDO ---

export class CompositeCommand {
    constructor(name, commands = []) {
        this.name = name;
        this.commands = commands;
    }

    execute() {
        this.commands.forEach(cmd => cmd.execute());
    }

    undo() {
        // Undo in reverse order
        [...this.commands].reverse().forEach(cmd => cmd.undo());
    }
}

export class ReparentCommand {
    constructor(engine, objectUUID, newParentUUID, oldParentUUID, newBoneName = null, oldBoneName = null) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.newParentUUID = newParentUUID;
        this.oldParentUUID = oldParentUUID;
        this.newBoneName = newBoneName;
        this.oldBoneName = oldBoneName;
    }

    execute() {
        this._setParent(this.newParentUUID, this.newBoneName);
    }

    undo() {
        this._setParent(this.oldParentUUID, this.oldBoneName);
    }

    _setParent(parentUUID, boneName = null) {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (!go) return;
        if (go.type === 'Terrain' || go.editorTransformLocked === true) return;

        let parent = null;
        if (parentUUID) {
            parent = this.engine.gameObjects.find(g => g.uuid === parentUUID);
        }

        const previousBoneName = go.parentBoneName;
        go.parentBoneName = boneName;
        if (!this.engine.reparentGameObject(go, parent, { keepWorldTransform: true })) {
            go.parentBoneName = previousBoneName;
            return;
        }

        if (window.refreshOutliner) window.refreshOutliner();
    }
}

export class PropertyChangeCommand {
    constructor(engine, objectUUID, propertyPath, oldValue, newValue, options = {}) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.propertyPath = propertyPath; // e.g. "name", "mass", "linearFactor.x"
        this.oldValue = oldValue;
        this.newValue = newValue;
        this.options = options || {};
    }

    execute() {
        this._setValue(this.newValue);
    }

    undo() {
        this._setValue(this.oldValue);
    }

    _setValue(val) {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (!go) return;

        const parts = this.propertyPath.split('.');
        const lastPart = parts.pop();
        let target = go;

        // Traverse to the nested property
        for (const part of parts) {
            if (target[part] === undefined) {
                target[part] = {}; // Ensure path exists if possible
            }
            target = target[part];
        }

        // Pre-process mesh changes (e.g. fallback bone children to root before bones disappear)
        if (this.propertyPath === 'meshPath' && this.engine.prepareMeshChange) {
            this.engine.prepareMeshChange(go);
        }

        // Apply Value
        target[lastPart] = val;
        if (this.propertyPath === 'animatorPath' && window.refreshInspector) window.refreshInspector();

        // --- Handle Side Effects ---

        // 1. Physics Sync
        const physicsProps = ['physicsType', 'colliderType', 'meshColliderReduction', 'mass', 'friction', 'restitution', 'linearDamping', 'angularDamping', 'linearFactor', 'angularFactor', 'fallSpeed'];
        const isPhysicsProp = physicsProps.some(p => this.propertyPath.startsWith(p));

        if (isPhysicsProp && go.initPhysicsBody) {
            go.initPhysicsBody(this.engine);
        }

        // 2. Mesh/Model/Material Sync
        if (this.propertyPath === 'meshPath' || this.propertyPath === 'materialPath') {
            if (this.propertyPath === 'materialPath') {
                // Keep materialSlots[0] in sync with legacy materialPath
                if (!go.materialSlots) go.materialSlots = [];
                go.materialSlots[0] = val;
            }

            if (this.engine.loadMeshForObject) {
                this.engine.loadMeshForObject(go);
            }
            if (window.refreshOutliner) window.refreshOutliner();
            if (window.refreshInspector) window.refreshInspector();
        }

        if (this.propertyPath === 'meshVisibilityOverrides'
            && this.engine
            && typeof this.engine.applyGameObjectMeshVisibilityOverrides === 'function') {
            this.engine.applyGameObjectMeshVisibilityOverrides(go);
        }

        if (this.propertyPath === 'blendShapeOverrides') {
            applyBlendShapeOverrides(go);
            document.querySelectorAll?.('.inspector-blend-shape-slider').forEach((slider) => {
                if (slider.dataset.objectUuid !== go.uuid) return;
                const name = slider.dataset.shapeName;
                const weight = go.blendShape?.[name];
                if (weight === null || weight === undefined) return;
                slider.value = String(Math.max(0, Math.min(1, weight)));
                const label = slider.parentElement?.querySelector('.inspector-blend-shape-value');
                if (label) label.textContent = Number(weight).toFixed(2);
            });
        }

        if (this.propertyPath === 'editorShowBones'
            && typeof window.refreshEditorBoneHelpers === 'function') {
            window.refreshEditorBoneHelpers();
            if (window.refreshInspector) window.refreshInspector();
        }

        if (this.propertyPath === 'boneShapeOverrides'
            && typeof window.refreshEditorBoneHelpers === 'function') {
            window.refreshEditorBoneHelpers();
            if (window.refreshInspector) window.refreshInspector();
        }

        // 3. UI/Hierarchy Sync
        if (this.propertyPath === 'name') {
            if (this.engine && typeof this.engine.ensureUniqueGameObjectName === 'function') {
                this.engine.ensureUniqueGameObjectName(go, val, {
                    excludeUUIDs: this.options.nameExclusionUUIDs || []
                });
            } else if (go.mesh) {
                go.mesh.name = val;
            }
            if (window.refreshOutliner) window.refreshOutliner();
        }

        // 4. Camera Sync
        if (this.propertyPath === 'focalLength' && go.type === 'Camera' && go.cameraComponent) {
            go.cameraComponent.updateProjectionMatrix();
        }

        // 5. Camera Resolution Sync - force preview container to rebuild with correct aspect ratio
        if ((this.propertyPath === 'resolutionWidth' || this.propertyPath === 'resolutionHeight' || this.propertyPath === 'fixedAspect') && go.type === 'Camera') {
            // Re-apply the aspect-ratio CSS to the preview container immediately without full rebuild
            const container = document.getElementById('camera-preview-container');
            if (container && go.fixedAspect && go.resolutionHeight) {
                const aspect = go.resolutionWidth / go.resolutionHeight;
                container.style.aspectRatio = aspect.toFixed(5);
            } else if (container) {
                container.style.aspectRatio = '1.5'; // 300/200 default
            }
            if (window.refreshInspector) window.refreshInspector();
        }

        if ((this.propertyPath === 'projectionType' || this.propertyPath === 'orthographicSize') && go.type === 'Camera') {
            if (window.rebuildInspector) window.rebuildInspector();
            if (window.updateCameraPreview) window.updateCameraPreview();
        }

        // Generic UI Refresh
        if (window.updateInspectorValues) window.updateInspectorValues();
    }
}

export class AddScriptCommand {
    constructor(engine, objectUUID, scriptPath) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.scriptPath = scriptPath;
    }

    execute() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            go.addScript(this.scriptPath);
            if (window.refreshInspector) window.refreshInspector();
        }
    }

    undo() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            go.removeScript(this.scriptPath);
            if (window.refreshInspector) window.refreshInspector();
        }
    }
}

export class RemoveScriptCommand {
    constructor(engine, objectUUID, scriptPath) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.scriptPath = scriptPath;
        this.oldEnabled = true;
    }

    execute() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            const script = go.scripts.find(s => s.path === this.scriptPath);
            if (script) this.oldEnabled = script.enabled;
            go.removeScript(this.scriptPath);
            if (window.refreshInspector) window.refreshInspector();
        }
    }

    undo() {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            go.addScript(this.scriptPath);
            const script = go.scripts.find(s => s.path === this.scriptPath);
            if (script) script.enabled = this.oldEnabled;
            if (window.refreshInspector) window.refreshInspector();
        }
    }
}

export class ToggleScriptCommand {
    constructor(engine, objectUUID, scriptPath, enabled) {
        this.engine = engine;
        this.objectUUID = objectUUID;
        this.scriptPath = scriptPath;
        this.enabled = enabled;
    }

    execute() {
        this._toggle(this.enabled);
    }

    undo() {
        this._toggle(!this.enabled);
    }

    _toggle(val) {
        const go = this.engine.gameObjects.find(g => g.uuid === this.objectUUID);
        if (go) {
            const script = go.scripts.find(s => s.path === this.scriptPath);
            if (script) {
                script.enabled = val;
                if (window.refreshInspector) window.refreshInspector();
            }
        }
    }
}

function cloneHistorySnapshotValue(value) {
    if (typeof globalThis.structuredClone === 'function') {
        return globalThis.structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value));
}

export class SnapshotCommand {
    constructor(name, applySnapshot, beforeSnapshot, afterSnapshot, options = {}) {
        this.name = name || 'Snapshot';
        this.applySnapshot = (typeof applySnapshot === 'function') ? applySnapshot : null;
        this.beforeSnapshot = cloneHistorySnapshotValue(beforeSnapshot);
        this.afterSnapshot = cloneHistorySnapshotValue(afterSnapshot);
        this.alreadyApplied = options.alreadyApplied !== false;
    }

    execute() {
        if (this.alreadyApplied) {
            this.alreadyApplied = false;
            return;
        }
        if (!this.applySnapshot) return;
        this.applySnapshot(cloneHistorySnapshotValue(this.afterSnapshot));
    }

    undo() {
        if (!this.applySnapshot) return;
        this.applySnapshot(cloneHistorySnapshotValue(this.beforeSnapshot));
    }
}
