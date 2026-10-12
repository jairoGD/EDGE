import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { hasBoneConstraint } from '../../shared/BoneConstraintOrder.js?v=2';

function isScaleRestrictedType(type) {
    return type === 'Camera' || type === 'GlobalLight' || type === 'DirectionalLight';
}

export function buildSkeletonHelperBoneSegments(helper) {
    const bones = Array.isArray(helper?.bones) ? helper.bones : [];
    return bones
        .filter((bone) => bone?.parent?.isBone === true)
        .map((bone) => ({ child: bone, parent: bone.parent }));
}

export function resolveSkeletonHelperBoneIntersection(helper, intersection) {
    if (!helper || !intersection) return null;
    const segments = Array.isArray(helper.userData?.editorBoneSegments)
        ? helper.userData.editorBoneSegments
        : buildSkeletonHelperBoneSegments(helper);
    const vertexIndex = Number(intersection.index);
    const segment = segments[Math.floor(vertexIndex / 2)];
    if (!segment) return null;

    const point = intersection.point;
    if (!point || typeof point.distanceToSquared !== 'function') return segment.child || segment.parent || null;
    const PointClass = point.constructor;
    if (typeof PointClass !== 'function') return segment.child || segment.parent || null;

    try {
        const childPosition = segment.child.getWorldPosition(new PointClass());
        const parentPosition = segment.parent.getWorldPosition(new PointClass());
        return point.distanceToSquared(parentPosition) < point.distanceToSquared(childPosition)
            ? segment.parent
            : segment.child;
    } catch (_error) {
        return segment.child || segment.parent || null;
    }
}

const EDITOR_BONE_SHAPES = new Set(['LINE', 'STICK', 'PRISM', 'SPHERE', 'CUBE', 'TORUS', 'CAPSULE', 'CONE']);
export const EDITOR_BONE_STICK_THICKNESS_RATIO = 0.035;
export const EDITOR_BONE_STICK_MIN_THICKNESS = 0.004;
const MIN_BONE_SHAPE_CHILD_OFFSET_SQ = 1e-12;
const MAX_CONNECTED_BONE_LATERAL_RATIO = 0.1;
const DISCONNECTED_BONE_DASH_COUNT = 6;
const DISCONNECTED_BONE_DASH_FILL = 0.58;
const EDITOR_BONE_SHAPE_COLOR = 0x4aa3ff;
const EDITOR_BONE_SHAPE_CONSTRAINT_COLOR = 0x50d98a;
const EDITOR_BONE_SHAPE_SELECTED_COLOR = 0xffa726;

export function isEditorBoneSelected(owner, bone, selectedUUIDs) {
    if (!owner?.uuid || !bone?.name || !Array.isArray(selectedUUIDs)) return false;
    return selectedUUIDs.includes(`${owner.uuid}_node_${bone.name}`);
}

export function isEditorBoneHidden(owner, bone) {
    const boneName = String(bone?.name || '');
    return !!boneName && Array.isArray(owner?.editorHiddenBones) && owner.editorHiddenBones.includes(boneName);
}

export function isBoneRelationshipSpatiallyConnected(parent, child) {
    if (parent?.isBone !== true || child?.isBone !== true || child.parent !== parent) return false;
    const x = Number(child.position?.x);
    const y = Number(child.position?.y);
    const z = Number(child.position?.z);
    if (![x, y, z].every(Number.isFinite)) return false;
    const offsetLength = Math.hypot(x, y, z);
    if (offsetLength * offsetLength <= MIN_BONE_SHAPE_CHILD_OFFSET_SQ || Math.abs(y) <= 1e-6) return false;
    return Math.hypot(x, z) / offsetLength <= MAX_CONNECTED_BONE_LATERAL_RATIO;
}

export function findBoneShapeChild(bone) {
    let bestChild = null;
    let bestOffsetSq = Infinity;
    const usableBoneChildren = [];
    (Array.isArray(bone?.children) ? bone.children : []).forEach((child) => {
        if (child?.isBone !== true || child.parent !== bone) return;
        const x = Number(child.position?.x);
        const y = Number(child.position?.y);
        const z = Number(child.position?.z);
        if (![x, y, z].every(Number.isFinite)) return;
        const offsetSq = (x * x) + (y * y) + (z * z);
        if (offsetSq <= MIN_BONE_SHAPE_CHILD_OFFSET_SQ) return;
        usableBoneChildren.push({ child, offsetSq });
        if (!isBoneRelationshipSpatiallyConnected(bone, child) || offsetSq >= bestOffsetSq) return;
        bestOffsetSq = offsetSq;
        bestChild = child;
    });
    if (bestChild) return bestChild;
    return usableBoneChildren.length === 1 ? usableBoneChildren[0].child : null;
}

export function normalizeBoneShapeOverrides(overrides) {
    const result = [];
    const indexesByName = new Map();
    (Array.isArray(overrides) ? overrides : []).forEach((entry) => {
        const boneName = String(entry?.boneName || '').trim();
        const shape = String(entry?.shape || '').trim().toUpperCase();
        if (!boneName || !EDITOR_BONE_SHAPES.has(shape)) return;
        const thickness = Math.max(0.05, Math.min(10, Number(entry?.thickness) || 1));
        const length = Math.max(0.05, Math.min(10, Number(entry?.length) || 1));
        const offset = Object.fromEntries(['x', 'y', 'z'].map((axis) => {
            const value = Number(entry?.offset?.[axis]);
            return [axis, Number.isFinite(value) ? value : 0];
        }));
        const normalized = { boneName, shape, thickness, length, offset };
        if (indexesByName.has(boneName)) result[indexesByName.get(boneName)] = normalized;
        else {
            indexesByName.set(boneName, result.length);
            result.push(normalized);
        }
    });
    return result;
}

export function resolveEffectiveBoneShapeOverrides(owner, bones = []) {
    const overridesByName = new Map(
        normalizeBoneShapeOverrides(owner?.boneShapeOverrides)
            .map((entry) => [entry.boneName, entry])
    );
    return (Array.isArray(bones) ? bones : [])
        .filter((bone) => bone?.isBone === true && String(bone.name || '').trim())
        .map((bone) => {
            const boneName = String(bone.name || '').trim();
            return overridesByName.get(boneName) || {
                boneName,
                shape: 'STICK',
                thickness: 1,
                length: 1,
                offset: { x: 0, y: 0, z: 0 }
            };
        });
}

function getBoneShapeSignature(owner) {
    const shapes = normalizeBoneShapeOverrides(owner?.boneShapeOverrides)
        .sort((a, b) => a.boneName.localeCompare(b.boneName))
        .map((entry) => `${entry.boneName}:${entry.shape}:${entry.thickness}:${entry.length}:${entry.offset.x},${entry.offset.y},${entry.offset.z}`)
        .join('|');
    const hidden = (Array.isArray(owner?.editorHiddenBones) ? owner.editorHiddenBones : [])
        .map((name) => String(name || ''))
        .filter(Boolean)
        .sort()
        .join(',');
    return `${shapes}#hidden:${hidden}`;
}

export function createSelectionController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__selectionController) return windowRef.__selectionController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getSelectedUUIDs = () => (typeof options.getSelectedUUIDs === 'function' ? options.getSelectedUUIDs() : []);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const getLockedInspectorUUID = () => (typeof options.getLockedInspectorUUID === 'function' ? options.getLockedInspectorUUID() : windowRef.lockedInspectorUUID);
    const setLockedInspectorUUID = (value) => {
        if (typeof options.setLockedInspectorUUID === 'function') {
            options.setLockedInspectorUUID(value);
            return;
        }
        windowRef.lockedInspectorUUID = value;
    };

    function refreshAssetSelection() {
        if (typeof options.refreshAssetSelection === 'function') options.refreshAssetSelection();
    }

    function refreshOutliner() {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
    }

    function refreshInspector() {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
    }

    function refreshTransformToolbarButtons() {
        if (typeof options.refreshTransformToolbarButtons === 'function') {
            options.refreshTransformToolbarButtons();
        } else if (windowRef.refreshTransformToolbarButtons) {
            windowRef.refreshTransformToolbarButtons();
        }
    }

    function updateCameraPreview() {
        if (typeof options.updateCameraPreview === 'function') options.updateCameraPreview();
    }

    function updateGizmoWithTarget(target) {
        if (typeof options.updateGizmoWithTarget === 'function') {
            options.updateGizmoWithTarget(target);
        } else if (windowRef.updateGizmoWithTarget) {
            windowRef.updateGizmoWithTarget(target);
        }
    }

    function updateGizmoForMultiSelection(objects) {
        if (typeof options.updateGizmoForMultiSelection === 'function') {
            options.updateGizmoForMultiSelection(objects);
        } else if (windowRef.updateGizmoForMultiSelection) {
            windowRef.updateGizmoForMultiSelection(objects);
        }
    }

    function setMode(mode, setModeOptions = {}) {
        if (typeof options.setMode === 'function') {
            options.setMode(mode, setModeOptions);
        } else if (windowRef.setMode) {
            windowRef.setMode(mode, setModeOptions);
        }
    }

    function replaceSelectedObjectUUIDs(uuids) {
        if (typeof options.replaceSelectedObjectUUIDs === 'function') {
            return options.replaceSelectedObjectUUIDs(uuids);
        }
        return uuids;
    }

    function clearFileSelection() {
        if (typeof options.clearFileSelection === 'function') options.clearFileSelection();
    }

    function modelHasBones(root) {
        if (!root || typeof root.traverse !== 'function') return false;
        let hasBones = false;
        root.traverse((node) => {
            if (node?.isBone === true) hasBones = true;
        });
        return hasBones;
    }

    function disposeEditorBoneHelper(ownerUuid) {
        const helpers = windowRef.editorSkeletonHelpers;
        const entry = helpers instanceof Map ? helpers.get(ownerUuid) : null;
        if (!entry) return;
        if (entry.helper?.parent) entry.helper.parent.remove(entry.helper);
        if (typeof entry.helper?.dispose === 'function') entry.helper.dispose();
        if (entry.disconnectedHelper?.parent) entry.disconnectedHelper.parent.remove(entry.disconnectedHelper);
        if (typeof entry.disconnectedHelper?.geometry?.dispose === 'function') entry.disconnectedHelper.geometry.dispose();
        if (Array.isArray(entry.disconnectedHelper?.material)) {
            entry.disconnectedHelper.material.forEach((material) => material?.dispose?.());
        } else if (typeof entry.disconnectedHelper?.material?.dispose === 'function') {
            entry.disconnectedHelper.material.dispose();
        }
        if (entry.terminalHelper?.parent) entry.terminalHelper.parent.remove(entry.terminalHelper);
        if (typeof entry.terminalHelper?.geometry?.dispose === 'function') entry.terminalHelper.geometry.dispose();
        if (Array.isArray(entry.terminalHelper?.material)) {
            entry.terminalHelper.material.forEach((material) => material?.dispose?.());
        } else if (typeof entry.terminalHelper?.material?.dispose === 'function') {
            entry.terminalHelper.material.dispose();
        }
        if (entry.shapeGroup?.parent) entry.shapeGroup.parent.remove(entry.shapeGroup);
        if (typeof entry.shapeGroup?.traverse === 'function') {
            entry.shapeGroup.traverse((node) => {
                if (node === entry.shapeGroup) return;
                if (typeof node.geometry?.dispose === 'function') node.geometry.dispose();
                if (Array.isArray(node.material)) node.material.forEach((material) => material?.dispose?.());
                else if (typeof node.material?.dispose === 'function') node.material.dispose();
            });
        }
        helpers.delete(ownerUuid);
        if (windowRef.selectionSkeletonHelper === entry.helper) windowRef.selectionSkeletonHelper = null;
    }

    function disposeSelectionSkeletonHelper() {
        windowRef.selectionSkeletonHelper = null;
        syncEditorBoneHelpers([]);
    }

    function createBoneShapeGeometry(shape) {
        if (shape === 'STICK') return new THREERef.CylinderGeometry(0.5, 0.5, 1, 8, 1, false);
        if (shape === 'PRISM') return new THREERef.OctahedronGeometry(0.5, 0);
        if (shape === 'SPHERE') return new THREERef.SphereGeometry(0.5, 16, 12);
        if (shape === 'CUBE') return new THREERef.BoxGeometry(1, 1, 1);
        if (shape === 'TORUS') return new THREERef.TorusGeometry(0.5, 0.12, 10, 24);
        if (shape === 'CAPSULE') return new THREERef.CapsuleGeometry(0.3, 0.4, 6, 12);
        if (shape === 'CONE') return new THREERef.ConeGeometry(0.5, 1, 16);
        return null;
    }

    function applyBoneShapeVolumeShading(geometry) {
        const normal = geometry?.getAttribute?.('normal');
        if (!normal || typeof THREERef.Float32BufferAttribute !== 'function') return false;
        const colors = new THREERef.Float32BufferAttribute(normal.count * 3, 3);
        const lightX = 0.32;
        const lightY = 0.58;
        const lightZ = 0.75;
        for (let index = 0; index < normal.count; index++) {
            const diffuse = Math.max(0,
                (normal.getX(index) * lightX)
                + (normal.getY(index) * lightY)
                + (normal.getZ(index) * lightZ));
            const shade = 0.38 + (diffuse * 0.62);
            colors.setXYZ(index, shade, shade, shade);
        }
        geometry.setAttribute('color', colors);
        return true;
    }

    function createBoneShapeFallbackLocalEnd(bone) {
        let localLength = 0.4;
        const storedLength = Number(bone?.userData?.edgeBoneLength);
        if (Number.isFinite(storedLength) && storedLength > 1e-6) {
            return new THREERef.Vector3(0, storedLength, 0);
        }
        const start = bone.getWorldPosition(new THREERef.Vector3());
        if (bone?.parent?.isBone === true && typeof bone.parent.getWorldPosition === 'function') {
            const parentPosition = bone.parent.getWorldPosition(new THREERef.Vector3());
            const worldLength = start.distanceTo(parentPosition);
            if (worldLength > 1e-6) {
                if (typeof bone.getWorldScale === 'function') {
                    const worldScale = bone.getWorldScale(new THREERef.Vector3());
                    const axisScale = Math.abs(Number(worldScale?.y));
                    localLength = worldLength / (Number.isFinite(axisScale) && axisScale > 1e-6 ? axisScale : 1);
                } else {
                    localLength = worldLength;
                }
            }
        }
        return new THREERef.Vector3(0, localLength, 0);
    }

    function createTerminalBoneLocalEnd(bone) {
        const start = bone.getWorldPosition(new THREERef.Vector3());
        const parentPosition = bone.parent.getWorldPosition(new THREERef.Vector3());
        const worldLength = start.distanceTo(parentPosition);
        let localLength = worldLength;
        if (typeof bone.getWorldScale === 'function') {
            const worldScale = bone.getWorldScale(new THREERef.Vector3());
            const axisScale = Math.abs(Number(worldScale?.y));
            localLength = worldLength / (Number.isFinite(axisScale) && axisScale > 1e-6 ? axisScale : 1);
        }
        return new THREERef.Vector3(0, localLength, 0);
    }

    function getBoneShapeSpan(bone, mesh) {
        if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(true, false);
        const start = bone.getWorldPosition(new THREERef.Vector3());
        const child = findBoneShapeChild(bone);
        const localEnd = child?.position && typeof child.position.clone === 'function'
            ? child.position.clone()
            : mesh?.userData?.editorBoneFallbackLocalEnd?.clone?.();

        if (child && typeof child.getWorldPosition === 'function') {
            if (typeof child.updateWorldMatrix === 'function') child.updateWorldMatrix(true, false);
            return { start, end: child.getWorldPosition(new THREERef.Vector3()) };
        }
        if (localEnd && typeof bone.localToWorld === 'function') {
            return { start, end: bone.localToWorld(localEnd) };
        }

        const fallbackLocalEnd = localEnd || new THREERef.Vector3(0, 0.4, 0);
        const direction = fallbackLocalEnd.clone();
        if (typeof bone.getWorldQuaternion === 'function' && typeof THREERef.Quaternion === 'function') {
            direction.applyQuaternion(bone.getWorldQuaternion(new THREERef.Quaternion()));
        }
        return { start, end: start.clone().add(direction) };
    }

    function updateBoneShapeMesh(mesh) {
        const bone = mesh?.userData?.editorBone;
        if (!bone || typeof bone.getWorldPosition !== 'function') return;

        const { start, end } = getBoneShapeSpan(bone, mesh);
        const direction = end.clone().sub(start);
        const baseLength = Math.max(1e-6, direction.length());
        if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
        else direction.normalize();

        const shape = mesh.userData.editorBoneShape;
        const lengthMultiplier = Math.max(0.05, Math.min(10, Number(mesh.userData.editorBoneLength) || 1));
        const thicknessMultiplier = Math.max(0.05, Math.min(10, Number(mesh.userData.editorBoneThickness) || 1));
        const length = baseLength * lengthMultiplier;
        const baseThickness = Math.max(1e-6, baseLength * 0.28);
        const thickness = baseThickness * thicknessMultiplier;
        const displayEnd = start.clone().add(direction.clone().multiplyScalar(length));
        mesh.quaternion.identity();
        mesh.position.copy(start).add(displayEnd).multiplyScalar(0.5);
        const offset = mesh.userData.editorBoneOffset;
        if (offset && typeof bone.localToWorld === 'function') {
            const worldOffset = bone.localToWorld(new THREERef.Vector3(offset.x, offset.y, offset.z)).sub(start);
            mesh.position.add(worldOffset);
        }
        mesh.quaternion.setFromUnitVectors(new THREERef.Vector3(0, 1, 0), direction);
        if (shape === 'STICK') {
            const stickThickness = Math.max(
                EDITOR_BONE_STICK_MIN_THICKNESS,
                baseLength * EDITOR_BONE_STICK_THICKNESS_RATIO * thicknessMultiplier
            );
            mesh.scale.set(stickThickness, length, stickThickness);
        } else if (shape === 'TORUS') {
            const torusDiameter = 1.24;
            mesh.scale.set(thickness / torusDiameter, length / torusDiameter, thickness);
        } else {
            const widthScale = shape === 'PRISM' ? thickness * 0.8 : thickness;
            mesh.scale.set(widthScale, length, widthScale);
        }
        mesh.updateMatrix();
        mesh.updateMatrixWorld(true);
    }

    function updateBoneShapeSelectionStyle(mesh) {
        const owner = mesh?.userData?.editorBoneOwner;
        const bone = mesh?.userData?.editorBone;
        const selected = isEditorBoneSelected(owner, bone, getSelectedUUIDs());
        const color = selected ? EDITOR_BONE_SHAPE_SELECTED_COLOR
            : hasBoneConstraint(owner, bone?.name) ? EDITOR_BONE_SHAPE_CONSTRAINT_COLOR
                : EDITOR_BONE_SHAPE_COLOR;
        if (typeof mesh?.material?.color?.setHex === 'function') mesh.material.color.setHex(color);
        else if (mesh?.material) mesh.material.color = color;
        if (mesh?.material) mesh.material.opacity = selected ? 0.96 : 0.72;
    }

    function createBoneShapeGroup(owner, helper, effectiveOverrides = null) {
        const overrides = Array.isArray(effectiveOverrides)
            ? effectiveOverrides
            : resolveEffectiveBoneShapeOverrides(owner, helper?.bones);
        if (typeof THREERef.Group !== 'function' || typeof THREERef.Mesh !== 'function') return null;

        const bonesByName = new Map((Array.isArray(helper?.bones) ? helper.bones : []).map((bone) => [String(bone?.name || ''), bone]));
        const group = new THREERef.Group();
        group.name = `EditorBoneShapes_${owner.uuid}`;
        group.renderOrder = 1001;
        group.layers.set(1);

        overrides.forEach((override) => {
            if (override.shape === 'LINE') return;
            const bone = bonesByName.get(override.boneName);
            if (!bone || isEditorBoneHidden(owner, bone)) return;
            const geometry = createBoneShapeGeometry(override.shape);
            if (!geometry) return;
            const usesVolumeShading = override.shape !== 'STICK'
                && applyBoneShapeVolumeShading(geometry);
            const material = new THREERef.MeshBasicMaterial({
                color: EDITOR_BONE_SHAPE_COLOR,
                vertexColors: usesVolumeShading,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.72,
                toneMapped: false
            });
            const mesh = new THREERef.Mesh(geometry, material);
            mesh.name = `EditorBoneShape_${override.boneName}`;
            mesh.renderOrder = 1001;
            mesh.layers.set(1);
            mesh.userData.editorBoneOwner = owner;
            mesh.userData.editorBone = bone;
            mesh.userData.editorBoneShape = override.shape;
            mesh.userData.editorBoneThickness = override.thickness;
            mesh.userData.editorBoneLength = override.length;
            mesh.userData.editorBoneOffset = override.offset;
            mesh.userData.editorBoneFallbackLocalEnd = createBoneShapeFallbackLocalEnd(bone);
            mesh.userData.updateEditorBoneShape = () => {
                updateBoneShapeMesh(mesh);
                updateBoneShapeSelectionStyle(mesh);
            };
            mesh.onBeforeRender = mesh.userData.updateEditorBoneShape;
            mesh.userData.updateEditorBoneShape();
            group.add(mesh);
        });
        return group.children.length > 0 ? group : null;
    }

    function createDisconnectedBoneRelationshipHelper(owner, relationships) {
        if (!Array.isArray(relationships) || relationships.length === 0) return null;
        if (typeof THREERef.LineSegments !== 'function'
            || typeof THREERef.BufferGeometry !== 'function'
            || typeof THREERef.Float32BufferAttribute !== 'function'
            || typeof THREERef.LineBasicMaterial !== 'function') return null;

        const segmentCount = relationships.length * DISCONNECTED_BONE_DASH_COUNT;
        const geometry = new THREERef.BufferGeometry();
        const position = new THREERef.Float32BufferAttribute(segmentCount * 2 * 3, 3);
        geometry.setAttribute('position', position);
        const material = new THREERef.LineBasicMaterial({
            color: 0x8ca1b5,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            opacity: 0.72,
            toneMapped: false
        });
        const dashedHelper = new THREERef.LineSegments(geometry, material);
        dashedHelper.name = `EditorDisconnectedBoneRelationships_${owner.uuid}`;
        dashedHelper.renderOrder = 1000;
        dashedHelper.layers.set(1);
        dashedHelper.userData.editorBoneOwner = owner;
        dashedHelper.userData.editorBoneRelationshipKind = 'DISCONNECTED_INFERRED';
        dashedHelper.userData.editorBoneSegments = relationships.flatMap((relationship) => (
            Array.from({ length: DISCONNECTED_BONE_DASH_COUNT }, () => relationship)
        ));

        const start = new THREERef.Vector3();
        const end = new THREERef.Vector3();
        const updateRelationshipLines = () => {
            relationships.forEach((relationship, relationshipIndex) => {
                const hidden = isEditorBoneHidden(owner, relationship.parent);
                relationship.parent.getWorldPosition(start);
                relationship.child.getWorldPosition(end);
                if (hidden) end.copy(start);
                const offsetX = end.x - start.x;
                const offsetY = end.y - start.y;
                const offsetZ = end.z - start.z;
                for (let dashIndex = 0; dashIndex < DISCONNECTED_BONE_DASH_COUNT; dashIndex += 1) {
                    const startT = dashIndex / DISCONNECTED_BONE_DASH_COUNT;
                    const endT = (dashIndex + DISCONNECTED_BONE_DASH_FILL) / DISCONNECTED_BONE_DASH_COUNT;
                    const vertexIndex = ((relationshipIndex * DISCONNECTED_BONE_DASH_COUNT) + dashIndex) * 2;
                    position.setXYZ(
                        vertexIndex,
                        start.x + (offsetX * startT),
                        start.y + (offsetY * startT),
                        start.z + (offsetZ * startT)
                    );
                    position.setXYZ(
                        vertexIndex + 1,
                        start.x + (offsetX * endT),
                        start.y + (offsetY * endT),
                        start.z + (offsetZ * endT)
                    );
                }
            });
            position.needsUpdate = true;
            geometry.boundingSphere = null;
        };
        dashedHelper.userData.updateEditorBoneRelationship = updateRelationshipLines;
        dashedHelper.onBeforeRender = updateRelationshipLines;
        updateRelationshipLines();
        return dashedHelper;
    }

    function createTerminalBoneHelper(owner, bones) {
        if (!Array.isArray(bones) || bones.length === 0) return null;
        if (typeof THREERef.LineSegments !== 'function'
            || typeof THREERef.BufferGeometry !== 'function'
            || typeof THREERef.Float32BufferAttribute !== 'function'
            || typeof THREERef.LineBasicMaterial !== 'function') return null;

        const entries = bones.map((bone) => ({
            bone,
            localEnd: createTerminalBoneLocalEnd(bone)
        }));
        const geometry = new THREERef.BufferGeometry();
        const position = new THREERef.Float32BufferAttribute(entries.length * 2 * 3, 3);
        const color = new THREERef.Float32BufferAttribute(entries.length * 2 * 3, 3);
        entries.forEach((_entry, index) => {
            color.setXYZ(index * 2, 0, 0, 1);
            color.setXYZ((index * 2) + 1, 0, 1, 0);
        });
        geometry.setAttribute('position', position);
        geometry.setAttribute('color', color);
        const material = new THREERef.LineBasicMaterial({
            vertexColors: true,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            opacity: 1,
            toneMapped: false
        });
        const terminalHelper = new THREERef.LineSegments(geometry, material);
        terminalHelper.name = `EditorTerminalBones_${owner.uuid}`;
        terminalHelper.renderOrder = 1000;
        terminalHelper.layers.set(1);
        terminalHelper.userData.editorBoneOwner = owner;
        terminalHelper.userData.editorBoneTerminalHelper = true;
        terminalHelper.userData.editorBoneSegments = entries.map(({ bone }) => ({ parent: bone, child: bone }));

        const start = new THREERef.Vector3();
        const updateTerminalLines = () => {
            const selectedUUIDs = getSelectedUUIDs();
            entries.forEach(({ bone, localEnd }, index) => {
                if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(true, false);
                bone.getWorldPosition(start);
                let end = null;
                if (typeof bone.localToWorld === 'function') {
                    end = bone.localToWorld(localEnd.clone());
                } else {
                    end = localEnd.clone();
                    if (typeof bone.getWorldQuaternion === 'function' && typeof THREERef.Quaternion === 'function') {
                        end.applyQuaternion(bone.getWorldQuaternion(new THREERef.Quaternion()));
                    }
                    end.add(start);
                }
                if (isEditorBoneHidden(owner, bone)) end.copy(start);
                const vertexIndex = index * 2;
                position.setXYZ(vertexIndex, start.x, start.y, start.z);
                position.setXYZ(vertexIndex + 1, end.x, end.y, end.z);
                const selected = isEditorBoneSelected(owner, bone, selectedUUIDs);
                if (selected) {
                    color.setXYZ(vertexIndex, 1, 0.55, 0.08);
                    color.setXYZ(vertexIndex + 1, 1, 0.55, 0.08);
                } else if (hasBoneConstraint(owner, bone.name)) {
                    color.setXYZ(vertexIndex, 0.31, 0.85, 0.54);
                    color.setXYZ(vertexIndex + 1, 0.31, 0.85, 0.54);
                } else {
                    color.setXYZ(vertexIndex, 0, 0, 1);
                    color.setXYZ(vertexIndex + 1, 0, 1, 0);
                }
            });
            position.needsUpdate = true;
            color.needsUpdate = true;
            geometry.boundingSphere = null;
        };
        terminalHelper.userData.updateEditorBoneTerminal = updateTerminalLines;
        terminalHelper.onBeforeRender = updateTerminalLines;
        updateTerminalLines();
        return terminalHelper;
    }

    function createEditorBoneHelper(owner) {
        const engine = getEngine();
        if (!owner?.mesh || !engine?.gizmoScene || !modelHasBones(owner.mesh)) return null;

        const helper = new THREERef.SkeletonHelper(owner.mesh);
        helper.material.depthTest = false;
        helper.material.depthWrite = false;
        helper.renderOrder = 1000;
        helper.layers.set(1);
        helper.userData.editorBoneOwner = owner;
        helper.userData.editorBoneSegments = buildSkeletonHelperBoneSegments(helper);
        const disconnectedRelationships = helper.userData.editorBoneSegments.filter((relationship) => (
            !isEditorBoneHidden(owner, relationship.parent)
            && !isBoneRelationshipSpatiallyConnected(relationship.parent, relationship.child)
        ));
        const effectiveShapeOverrides = resolveEffectiveBoneShapeOverrides(owner, helper.bones);
        const shapedBoneNames = new Set(effectiveShapeOverrides
            .filter((entry) => entry.shape !== 'LINE')
            .map((entry) => entry.boneName));
        const terminalBones = helper.bones.filter((bone) => (
            !shapedBoneNames.has(String(bone?.name || ''))
            && !isEditorBoneHidden(owner, bone)
            && bone?.parent?.isBone === true
            && isBoneRelationshipSpatiallyConnected(bone.parent, bone)
            && findBoneShapeChild(bone) === null
        ));
        const replacedLineChildren = new Set(disconnectedRelationships.map((relationship) => relationship.child));
        helper.bones.forEach((bone) => {
            if (!shapedBoneNames.has(String(bone?.name || ''))) return;
            const child = findBoneShapeChild(bone);
            if (child) replacedLineChildren.add(child);
        });
        if (typeof helper.updateMatrixWorld === 'function') {
            const updateSkeletonLines = helper.updateMatrixWorld.bind(helper);
            helper.updateMatrixWorld = (force) => {
                updateSkeletonLines(force);
                const position = helper.geometry?.getAttribute?.('position');
                if (position) {
                    helper.userData.editorBoneSegments.forEach((segment, segmentIndex) => {
                        if (!replacedLineChildren.has(segment.child) && !isEditorBoneHidden(owner, segment.parent)) return;
                        const vertexIndex = segmentIndex * 2;
                        const midX = (position.getX(vertexIndex) + position.getX(vertexIndex + 1)) * 0.5;
                        const midY = (position.getY(vertexIndex) + position.getY(vertexIndex + 1)) * 0.5;
                        const midZ = (position.getZ(vertexIndex) + position.getZ(vertexIndex + 1)) * 0.5;
                        position.setXYZ(vertexIndex, midX, midY, midZ);
                        position.setXYZ(vertexIndex + 1, midX, midY, midZ);
                    });
                    position.needsUpdate = true;
                }

                const color = helper.geometry?.getAttribute?.('color');
                if (color) {
                    const selectedUUIDs = getSelectedUUIDs();
                    helper.userData.editorBoneSegments.forEach((segment, segmentIndex) => {
                        const vertexIndex = segmentIndex * 2;
                        const selected = isEditorBoneSelected(owner, segment.parent, selectedUUIDs);
                        if (selected) {
                            color.setXYZ(vertexIndex, 1, 0.55, 0.08);
                            color.setXYZ(vertexIndex + 1, 1, 0.55, 0.08);
                        } else if (hasBoneConstraint(owner, segment.parent?.name)) {
                            color.setXYZ(vertexIndex, 0.31, 0.85, 0.54);
                            color.setXYZ(vertexIndex + 1, 0.31, 0.85, 0.54);
                        } else {
                            color.setXYZ(vertexIndex, 0, 0, 1);
                            color.setXYZ(vertexIndex + 1, 0, 1, 0);
                        }
                    });
                    color.needsUpdate = true;
                }
            };
        }
        engine.gizmoScene.add(helper);
        const disconnectedHelper = createDisconnectedBoneRelationshipHelper(owner, disconnectedRelationships);
        if (disconnectedHelper) engine.gizmoScene.add(disconnectedHelper);
        const terminalHelper = createTerminalBoneHelper(owner, terminalBones);
        if (terminalHelper) engine.gizmoScene.add(terminalHelper);
        const shapeGroup = createBoneShapeGroup(owner, helper, effectiveShapeOverrides);
        if (shapeGroup) engine.gizmoScene.add(shapeGroup);
        return { owner, helper, disconnectedHelper, terminalHelper, shapeGroup, shapeSignature: getBoneShapeSignature(owner) };
    }

    function syncEditorBoneHelpers(selectedObjects = getSelectedObjects()) {
        const engine = getEngine();
        const helpers = windowRef.editorSkeletonHelpers instanceof Map
            ? windowRef.editorSkeletonHelpers
            : new Map();
        windowRef.editorSkeletonHelpers = helpers;

        const desiredOwners = new Map();
        (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []).forEach((owner) => {
            if (owner?.editorShowBones === true && modelHasBones(owner.mesh)) {
                desiredOwners.set(owner.uuid, owner);
            }
        });

        let selectedBoneOwner = null;
        if (Array.isArray(selectedObjects) && selectedObjects.length === 1) {
            const selectedObject = selectedObjects[0];
            if (selectedObject?.isVirtual === true
                && (selectedObject.type === 'Bone' || selectedObject.isEditorIKHandle === true)
                && selectedObject.parent?.mesh) {
                selectedBoneOwner = selectedObject.parent;
                desiredOwners.set(selectedBoneOwner.uuid, selectedBoneOwner);
            }
        }

        Array.from(helpers.entries()).forEach(([ownerUuid, entry]) => {
            const desiredOwner = desiredOwners.get(ownerUuid);
            if (!desiredOwner
                || entry.owner !== desiredOwner
                || entry.helper?.root !== desiredOwner.mesh
                || entry.shapeSignature !== getBoneShapeSignature(desiredOwner)) {
                disposeEditorBoneHelper(ownerUuid);
            }
        });

        desiredOwners.forEach((owner, ownerUuid) => {
            if (helpers.has(ownerUuid)) return;
            const entry = createEditorBoneHelper(owner);
            if (entry) helpers.set(ownerUuid, entry);
        });

        windowRef.selectionSkeletonHelper = selectedBoneOwner
            ? (helpers.get(selectedBoneOwner.uuid)?.helper || null)
            : null;
        return Array.from(helpers.values()).flatMap((entry) => [
            entry.helper,
            entry.disconnectedHelper,
            entry.terminalHelper,
            ...(Array.isArray(entry.shapeGroup?.children) ? entry.shapeGroup.children : [])
        ]).filter(Boolean);
    }

    function updateSelectionSkeletonHelper(selectedObjects) {
        syncEditorBoneHelpers(selectedObjects);
    }

    function disposeSelectionOutlineHelpers() {
        const engine = getEngine();
        if (engine && typeof engine.setEditorSelectionOutlineTargets === 'function') {
            engine.setEditorSelectionOutlineTargets([]);
        }

        const entries = Array.isArray(windowRef.selectionOutlineHelpers) ? windowRef.selectionOutlineHelpers : [];

        entries.forEach((entry) => {
            const helper = entry && entry.helper;
            if (!helper) return;
            if (helper.parent) helper.parent.remove(helper);
            const material = helper.material;
            if (Array.isArray(material)) {
                material.forEach((mat) => {
                    if (mat && typeof mat.dispose === 'function') mat.dispose();
                });
            } else if (material && typeof material.dispose === 'function') {
                material.dispose();
            }
        });

        windowRef.selectionOutlineHelperGroup = null;
        windowRef.selectionOutlineHelpers = [];
    }

    function rebuildSelectionOutlineHelpers(selectedObjects) {
        disposeSelectionOutlineHelpers();

        const engine = getEngine();
        if (!engine || typeof engine.setEditorSelectionOutlineTargets !== 'function') return;

        const targets = [];
        const seen = new Set();
        (Array.isArray(selectedObjects) ? selectedObjects : []).forEach((selectedObject) => {
            if (!selectedObject) return;
            if (selectedObject.isVirtual
                && (selectedObject.type === 'Bone' || selectedObject.isEditorIKHandle === true)) return;
            const target = selectedObject.mesh || selectedObject;
            if (!target || !target.isObject3D) return;
            if (seen.has(target)) return;
            seen.add(target);
            targets.push(target);
        });
        engine.setEditorSelectionOutlineTargets(targets);
    }

    function updateSelectionOutlineHelper() {
        const engine = getEngine();
        if (!engine || typeof engine.refreshEditorSelectionOutline !== 'function') return;
        engine.refreshEditorSelectionOutline();
    }

    function refreshInspectorForSelection() {
        const engine = getEngine();
        const lockedUUID = getLockedInspectorUUID();

        if (!lockedUUID) {
            refreshInspector();
            return;
        }

        const lockedGameObject = engine && engine.gameObjects
            ? engine.gameObjects.find((gameObject) => gameObject.uuid === lockedUUID)
            : null;

        if (lockedGameObject) {
            updateCameraPreview();
            return;
        }

        setLockedInspectorUUID(null);
        refreshInspector();
    }

    function applySelectionState(uuids) {
        replaceSelectedObjectUUIDs(uuids);
        refreshAssetSelection();

        const selectedObjects = getSelectedObjects();
        const editableObjects = selectedObjects.filter((object) => (
            !(object.isVirtual && object.type !== 'Bone' && object.isEditorIKHandle !== true)
        ));

        if (editableObjects.length === 0) {
            updateGizmoWithTarget(null);
        } else if (editableObjects.length === 1) {
            const object = editableObjects[0];
            const currentMode = typeof options.getCurrentMode === 'function' ? options.getCurrentMode() : windowRef.currentMode;
            if (currentMode === 'scale' && isScaleRestrictedType(object.type)) {
                setMode('translate', { preserveDynamic: windowRef.isDynamicTransformMode === true });
            }
            updateGizmoWithTarget(object.mesh || object);
        } else {
            updateGizmoForMultiSelection(editableObjects);
        }

        refreshTransformToolbarButtons();
        refreshOutliner();
        refreshInspectorForSelection();
        updateSelectionSkeletonHelper(selectedObjects);
        rebuildSelectionOutlineHelpers(selectedObjects);
        updateSelectionOutlineHelper();
        if (typeof windowRef.dispatchEvent === 'function' && typeof windowRef.CustomEvent === 'function') {
            windowRef.dispatchEvent(new windowRef.CustomEvent('edge-object-selection-changed', {
                detail: { uuids: [...getSelectedUUIDs()] }
            }));
        }
    }

    function selectGameObject(uuid, shiftKey = false, pushToHistory = true) {
        clearFileSelection();
        refreshAssetSelection();

        const oldState = [...getSelectedUUIDs()];
        let newState = [...getSelectedUUIDs()];

        if (shiftKey) {
            const index = newState.indexOf(uuid);
            if (index > -1) {
                newState.splice(index, 1);
            } else {
                newState.push(uuid);
            }
        } else {
            newState = [uuid];
        }

        if (!pushToHistory) {
            applySelectionState(newState);
            return;
        }

        const isChanged = JSON.stringify([...oldState].sort()) !== JSON.stringify([...newState].sort());
        if (!isChanged) {
            applySelectionState(newState);
            return;
        }

        const engine = getEngine();
        const history = getHistory();
        const SelectionCommand = options.SelectionCommand;

        if (!engine || !history || !SelectionCommand) {
            applySelectionState(newState);
            return;
        }

        history.execute(new SelectionCommand(engine, newState, oldState));
    }

    function selectGameObjects(uuids, pushToHistory = true) {
        clearFileSelection();
        refreshAssetSelection();

        const oldState = [...getSelectedUUIDs()];
        const seen = new Set();
        const newState = (Array.isArray(uuids) ? uuids : [])
            .filter((uuid) => typeof uuid === 'string' && uuid.length > 0)
            .filter((uuid) => {
                if (seen.has(uuid)) return false;
                seen.add(uuid);
                return true;
            });

        const isChanged = JSON.stringify([...oldState].sort()) !== JSON.stringify([...newState].sort());
        if (!pushToHistory || !isChanged) {
            applySelectionState(newState);
            return;
        }

        const engine = getEngine();
        const history = getHistory();
        const SelectionCommand = options.SelectionCommand;
        if (!engine || !history || !SelectionCommand) {
            applySelectionState(newState);
            return;
        }

        history.execute(new SelectionCommand(engine, newState, oldState));
    }

    const controller = {
        applySelectionState,
        selectGameObject,
        selectGameObjects,
        disposeSelectionSkeletonHelper,
        updateSelectionSkeletonHelper,
        syncEditorBoneHelpers,
        getEditorBoneHelpers: () => syncEditorBoneHelpers(),
        resolveSkeletonHelperBoneIntersection,
        disposeSelectionOutlineHelpers,
        rebuildSelectionOutlineHelpers,
        updateSelectionOutlineHelper,
        installGlobals() {
            windowRef.applySelectionState = applySelectionState;
            windowRef.selectGameObject = selectGameObject;
            windowRef.selectGameObjects = selectGameObjects;
            windowRef.selectionSkeletonHelper = windowRef.selectionSkeletonHelper || null;
            windowRef.editorSkeletonHelpers = windowRef.editorSkeletonHelpers instanceof Map
                ? windowRef.editorSkeletonHelpers
                : new Map();
            windowRef.refreshEditorBoneHelpers = syncEditorBoneHelpers;
            windowRef.getEditorBoneHelpers = () => syncEditorBoneHelpers();
            windowRef.resolveEditorBoneHelperIntersection = resolveSkeletonHelperBoneIntersection;
            windowRef.selectionOutlineHelperGroup = windowRef.selectionOutlineHelperGroup || null;
            windowRef.selectionOutlineHelpers = Array.isArray(windowRef.selectionOutlineHelpers) ? windowRef.selectionOutlineHelpers : [];
            windowRef.updateSelectionOutlineHelper = updateSelectionOutlineHelper;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__selectionController = controller;
    setEditorContextValue('selectionController', controller);
    return controller;
}
