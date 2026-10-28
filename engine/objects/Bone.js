import { Object3D } from '../runtime_core/Object3D.js';

/**
 * A bone which is part of a {@link Skeleton}. The skeleton in turn is used by
 * the {@link SkinnedMesh}.
 *
 * ```js
 * const root = new THREE.Bone();
 * const child = new THREE.Bone();
 *
 * root.add( child );
 * child.position.y = 5;
 * ```
 *
 * @augments Object3D
 */
class Bone extends Object3D {

	/**
	 * Constructs a new bone.
	 */
	constructor() {

		super();

		/**
		 * This flag can be used for type testing.
		 *
		 * @type {boolean}
		 * @readonly
		 * @default true
		 */
		this.isBone = true;

		this.type = 'Bone';

	}

	toJSON( meta ) {

		const data = super.toJSON( meta );
		if ( this.userData.EDGERootRestTransform && this.matrixAutoUpdate ) {

			// Keep the editable TRS, including reflected scale signs. Decomposing
			// a serialized matrix can otherwise reintroduce a 180-degree rotation.
			delete data.object.matrix;
			data.object.position = this.position.toArray();
			data.object.quaternion = this.quaternion.toArray();
			data.object.scale = this.scale.toArray();

		}
		return data;

	}

}

export { Bone };
