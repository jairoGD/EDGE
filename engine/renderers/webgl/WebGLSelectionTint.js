function createWebGLSelectionTint() {

	let scene = null;
	let targets = null;
	const selectedByNode = new Map();

	function setSelection( selectionScene, selectionTargets ) {

		scene = selectionScene;
		targets = selectionTargets;
		selectedByNode.clear();

	}

	function isSelected( object ) {

		if ( ! object ) return false;
		const cached = selectedByNode.get( object );
		if ( cached !== undefined ) return cached;

		const owner = object.userData.gameObject;
		const selected = ! object.userData.isHelper && ! object.userData.editorHelper
			&& ( targets.has( object ) || ( owner?.mesh === object && targets.has( owner ) ) || isSelected( object.parent ) );
		selectedByNode.set( object, selected );
		return selected;

	}

	function contains( renderScene, object ) {

		return targets && scene === renderScene && ! renderScene.overrideMaterial
			&& object.layers.isEnabled( 0 ) && isSelected( object );

	}

	return { setSelection, contains };

}

export { createWebGLSelectionTint };
