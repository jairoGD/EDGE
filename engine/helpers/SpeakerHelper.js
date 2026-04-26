import { Object3D } from '../runtime_core/Object3D.js';
import { LineSegments } from '../objects/LineSegments.js';
import { LineBasicMaterial } from '../materials/LineBasicMaterial.js';
import { Float32BufferAttribute } from '../runtime_core/BufferAttribute.js';
import { BufferGeometry } from '../runtime_core/BufferGeometry.js';

/**
 * Helper object to visualize a sound source / speaker in the scene.
 *
 * ```js
 * const soundObject = new THREE.Object3D();
 * scene.add( soundObject );
 *
 * const helper = new SpeakerHelper( soundObject );
 * scene.add( helper );
 * ```
 *
 * @augments Object3D
 */
class SpeakerHelper extends Object3D {

	/**
	 * Constructs a new speaker helper.
	 *
	 * @param {Object3D} object - The object to be visualized.
	 * @param {number|Color|string} [color] - The helper's color. If not set, a default color is used.
	 */
	constructor( object, color ) {

		super();

		/**
		 * The object being visualized.
		 *
		 * @type {Object3D}
		 */
		this.object = object;

		/**
		 * The color parameter passed in the constructor.
		 *
		 * @type {number|Color|string}
		 */
		this.color = color;

		this.type = 'SpeakerHelper';
		this.matrixAutoUpdate = false;

		const positions = [];

		function addLine( a, b ) {

			positions.push(
				a[ 0 ], a[ 1 ], a[ 2 ],
				b[ 0 ], b[ 1 ], b[ 2 ]
			);

		}

		function makeRing( cx, cy, cz, rx, ry, segments ) {

			const points = [];

			for ( let i = 0; i < segments; i ++ ) {

				const t = ( i / segments ) * Math.PI * 2;

				points.push( [
					cx,
					cy + Math.cos( t ) * ry,
					cz + Math.sin( t ) * rx
				] );

			}

			return points;

		}

		function connectRing( ring ) {

			for ( let i = 0; i < ring.length; i ++ ) {

				addLine( ring[ i ], ring[ ( i + 1 ) % ring.length ] );

			}

		}

		const SEG = 8;

		// Front ring / main cone mouth
		const dish = makeRing( - 0.55, 0, 0, 1.8, 1.8, 8 );

		// Rear body
		const bodyFront = makeRing( 1.45, 0, 0, 0.70, 0.70, SEG );
		const bodyBack = makeRing( 1.95, 0, 0, 0.82, 0.82, SEG );

		connectRing( dish );
		connectRing( bodyFront );
		connectRing( bodyBack );

		for ( let i = 0; i < SEG; i ++ ) {

			addLine( bodyFront[ i ], bodyBack[ i ] );

		}

		addLine( dish[ 1 ], bodyFront[ 1 ] );
		addLine( dish[ 3 ], bodyFront[ 3 ] );
		addLine( dish[ 5 ], bodyFront[ 5 ] );
		addLine( dish[ 7 ], bodyFront[ 7 ] );

		const geometry = new BufferGeometry();
		geometry.setAttribute( 'position', new Float32BufferAttribute( positions, 3 ) );

		const material = new LineBasicMaterial( { fog: false, toneMapped: false } );

		/**
		 * The line representation of the speaker helper.
		 *
		 * @type {LineSegments}
		 */
		this.cone = new LineSegments( geometry, material );

        // rotação (já tinha)
        this.cone.rotation.y = Math.PI;

        // offset pra frente
        this.cone.position.x += 0.08    ;


        this.add( this.cone );

		this.update();

	}

	/**
	 * Frees the GPU-related resources allocated by this instance. Call this
	 * method whenever this instance is no longer used in your app.
	 */
	dispose() {

		this.cone.geometry.dispose();
		this.cone.material.dispose();

	}

	/**
	 * Updates the helper to match the transform of the object being visualized.
	 */
	update() {

		if ( this.object === undefined ) return;

		this.object.updateWorldMatrix( true, false );

		if ( this.parent ) {

			this.parent.updateWorldMatrix( true );

			this.matrix
				.copy( this.parent.matrixWorld )
				.invert()
				.multiply( this.object.matrixWorld );

		} else {

			this.matrix.copy( this.object.matrixWorld );

		}

		this.matrixWorld.copy( this.object.matrixWorld );

		if ( this.color !== undefined ) {

			this.cone.material.color.set( this.color );

		}

		const INITIAL_SIZE = 0.2;
		const SENSITIVITY = 0.2;
		const gizmoScale = window.GIZMO_VISUAL_SCALE || 1.0;
		const totalScale = INITIAL_SIZE * ( 1.0 + ( gizmoScale - 1.0 ) * SENSITIVITY );

		this.cone.scale.set( totalScale, totalScale, totalScale );
		this.scale.set( 1, 1, 1 );

	}

}

export { SpeakerHelper };