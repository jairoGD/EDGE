import { Uint16BufferAttribute, Uint32BufferAttribute } from '../../runtime_core/BufferAttribute.js';
import { arrayNeedsUint32 } from '../../Utils.js';
import { readPrimitivePolygons } from '../../shared/PolygonTopology.js?v=1';

function WebGLGeometries( gl, attributes, info, bindingStates ) {

	const geometries = {};
	const wireframeAttributes = new WeakMap();
	const polygonWireframeAttributes = new WeakMap();

	function onGeometryDispose( event ) {

		const geometry = event.target;

		if ( geometry.index !== null ) {

			attributes.remove( geometry.index );

		}

		for ( const name in geometry.attributes ) {

			attributes.remove( geometry.attributes[ name ] );

		}

		geometry.removeEventListener( 'dispose', onGeometryDispose );

		delete geometries[ geometry.id ];

		for ( const cache of [ wireframeAttributes, polygonWireframeAttributes ] ) {

			const attribute = cache.get( geometry );
			if ( attribute ) attributes.remove( attribute );
			cache.delete( geometry );

		}

		bindingStates.releaseStatesOfGeometry( geometry );

		if ( geometry.isInstancedBufferGeometry === true ) {

			delete geometry._maxInstanceCount;

		}

		//

		info.memory.geometries --;

	}

	function get( object, geometry ) {

		if ( geometries[ geometry.id ] === true ) return geometry;

		geometry.addEventListener( 'dispose', onGeometryDispose );

		geometries[ geometry.id ] = true;

		info.memory.geometries ++;

		return geometry;

	}

	function update( geometry ) {

		const geometryAttributes = geometry.attributes;

		// Updating index buffer in VAO now. See WebGLBindingStates.

		for ( const name in geometryAttributes ) {

			attributes.update( geometryAttributes[ name ], gl.ARRAY_BUFFER );

		}

	}

	function updateWireframeAttribute( geometry, cache, polygonBoundaries ) {

		const indices = [];

		const geometryIndex = geometry.index;
		const geometryPosition = geometry.attributes.position;
		const triangleCount = ( geometryIndex?.count ?? geometryPosition?.count ?? 0 ) / 3;
		let masks = null;
		if ( polygonBoundaries ) {

			const source = geometry.userData.polygonWireframeEdges;
			masks = source?.length === triangleCount ? source : readPrimitivePolygons( geometry )?.masks;

		}
		let version = 0;

		function addEdges( a, b, c, offset ) {

			const mask = masks?.[ offset / 3 ] ?? 7;
			// Keep six slots per triangle so drawRange and groups retain their offsets.
			indices.push( a, mask & 1 ? b : a, b, mask & 2 ? c : b, c, mask & 4 ? a : c );

		}

		if ( geometryIndex !== null ) {

			const array = geometryIndex.array;
			version = geometryIndex.version;

			for ( let i = 0, l = array.length; i < l; i += 3 ) {

				const a = array[ i + 0 ];
				const b = array[ i + 1 ];
				const c = array[ i + 2 ];

				addEdges( a, b, c, i );

			}

		} else if ( geometryPosition !== undefined ) {

			version = geometryPosition.version;

			for ( let i = 0, l = geometryPosition.count; i + 2 < l; i += 3 ) {

				const a = i + 0;
				const b = i + 1;
				const c = i + 2;

				addEdges( a, b, c, i );

			}

		} else {

			return;

		}

		const attribute = new ( arrayNeedsUint32( indices ) ? Uint32BufferAttribute : Uint16BufferAttribute )( indices, 1 );
		attribute.version = version;

		// Updating index buffer in VAO now. See WebGLBindingStates

		//

		const previousAttribute = cache.get( geometry );

		if ( previousAttribute ) attributes.remove( previousAttribute );

		//

		cache.set( geometry, attribute );

	}

	function getWireframeAttribute( geometry, polygonBoundaries = false ) {

		const cache = polygonBoundaries ? polygonWireframeAttributes : wireframeAttributes;
		const currentAttribute = cache.get( geometry );
		const version = ( geometry.index ?? geometry.attributes.position )?.version ?? 0;
		if ( ! currentAttribute || currentAttribute.version < version ) {

			updateWireframeAttribute( geometry, cache, polygonBoundaries );

		}

		return cache.get( geometry );

	}

	return {

		get: get,
		update: update,

		getWireframeAttribute: getWireframeAttribute

	};

}


export { WebGLGeometries };
