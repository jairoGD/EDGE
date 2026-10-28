import { Group } from '../objects/Group.js';
import { Quaternion } from '../math/Quaternion.js';
import { Vector3 } from '../math/Vector3.js';
import { PropertyBinding } from '../animation/PropertyBinding.js';

function storeRootRestTransform(bone) {
    bone.updateMatrix();
    bone.userData.EDGERootRestTransform = {
        position: bone.position.toArray(),
        quaternion: bone.quaternion.toArray(),
        scale: bone.scale.toArray()
    };
}

function remapRootTracks(root, clips, orientations) {
    const vector = new Vector3();
    const quaternion = new Quaternion();
    const processed = new Set();
    for (const clip of clips) {
        for (const track of clip.tracks || []) {
            if (processed.has(track)) continue;
            processed.add(track);
            let binding;
            try { binding = PropertyBinding.parseTrackName(track.name); } catch { continue; }
            let node = PropertyBinding.findNode(root, binding.nodeName);
            if (binding.objectName === 'bones') {
                node = node?.skeleton?.bones?.find((bone, index) => (
                    bone.name === binding.objectIndex || String(index) === binding.objectIndex
                ));
            }
            const orientation = orientations.get(node);
            if (!orientation || binding.propertyIndex !== undefined) continue;
            const { inverse, pivot } = orientation;
            const property = binding.propertyName;
            if (property !== 'position' && property !== 'quaternion') continue;
            const size = property === 'quaternion' ? 4 : 3;
            // glTF stores each cubic key as [in tangent, value, out tangent].
            // Tangents are vectors: rotate them without translating or normalizing.
            const cubic = track.createInterpolant?.isInterpolantFactoryMethodGLTFCubicSpline === true;
            for (let offset = 0; offset < track.values.length; offset += size) {
                const tangent = cubic && (offset / size) % 3 !== 1;
                if (property === 'quaternion') {
                    quaternion.fromArray(track.values, offset).premultiply(inverse).toArray(track.values, offset);
                } else {
                    vector.fromArray(track.values, offset);
                    if (!tangent) vector.sub(pivot);
                    vector.applyQuaternion(inverse);
                    if (!tangent) vector.add(pivot);
                    vector.toArray(track.values, offset);
                }
            }
        }
    }
}

/** Separate the imported root's rest orientation from its editable rotation.
 * A fixed parent rotates about the root's origin. Bone world matrices, inverse
 * bind matrices, mesh bindings, and descendant local transforms stay unchanged.
 */
export function stabilizeImportedRootOrientation(root, clips = root?.animations || []) {
    if (!root?.traverse) return root;
    const bones = [];
    root.traverse((node) => {
        if (node.isBone && !node.parent?.isBone && !node.userData.EDGERootRestTransform) bones.push(node);
    });
    const orientations = new Map();
    for (const bone of bones) {
        const rotation = bone.quaternion.clone().normalize();
        if (rotation.x === 0 && rotation.y === 0 && rotation.z === 0) {
            storeRootRestTransform(bone);
            continue;
        }
        const pivot = bone.position.clone();
        const orientation = new Group();
        orientation.name = `__EDGE_Rest_${bone.uuid.replace(/-/g, '')}`;
        orientation.userData.EDGERootOrientation = true;
        orientation.quaternion.copy(rotation);
        orientation.position.copy(pivot).sub(pivot.clone().applyQuaternion(rotation));
        const parent = bone.parent;
        if (parent) {
            const index = parent.children.indexOf(bone);
            parent.add(orientation);
            orientation.add(bone);
            parent.children.splice(parent.children.indexOf(orientation), 1);
            parent.children.splice(index, 0, orientation);
        } else {
            orientation.add(bone);
            orientation.animations = root.animations;
            root = orientation;
        }
        bone.quaternion.identity();
        // Skeleton.pose() must restore the root in this local rest space, even
        // after the model has been moved, scaled, cloned, or loaded from JSON.
        storeRootRestTransform(bone);
        orientations.set(bone, { inverse: rotation.clone().invert(), pivot });
    }
    remapRootTracks(root, clips, orientations);
    root.updateMatrixWorld(true);
    return root;
}
