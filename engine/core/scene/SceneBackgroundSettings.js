export function createDefaultSceneBackgroundSettings() {
    return {
        mode: 'solid',
        solidColor: 0x363645,
        gradientTopColor: 0x7d8bb0,
        gradientBottomColor: 0x2b2b40,
        gradientMode: 'dynamic',
        gradientSharpness: 0.35,
        panoramicTexturePath: '',
        texturePath: '',
        textureLayout: 'expand'
    };
}

export function normalizeSceneBackgroundTextureLayout(value) {
    return String(value || '').trim().toLowerCase() === 'repeat' ? 'repeat' : 'expand';
}

export function configureSceneBackgroundTextureProjection(THREE, texture, mode, layout) {
    const mapping = mode === 'texture' ? THREE.UVMapping : THREE.EquirectangularReflectionMapping;
    const repeat = mode === 'texture' && layout === 'repeat';
    const wrapping = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (texture.mapping !== mapping || texture.wrapS !== wrapping || texture.wrapT !== wrapping) {
        texture.mapping = mapping;
        texture.wrapS = wrapping;
        texture.wrapT = wrapping;
        texture.needsUpdate = true;
    }
    if (mode === 'texture') texture.userData.sceneBackgroundTextureLayout = repeat ? 'repeat' : 'expand';
    else delete texture.userData.sceneBackgroundTextureLayout;
}
