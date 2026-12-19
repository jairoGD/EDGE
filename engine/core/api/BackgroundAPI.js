class BackgroundGradientAPI {
    constructor(engine) {
        this.engine = engine;
    }

    get ColorA() { return this.engine.sceneBackground.gradientTopColor; }
    set ColorA(value) { this.engine.setSceneBackgroundSettings({ mode: 'gradient', gradientTopColor: value }); }

    get ColorB() { return this.engine.sceneBackground.gradientBottomColor; }
    set ColorB(value) { this.engine.setSceneBackgroundSettings({ mode: 'gradient', gradientBottomColor: value }); }

    get mode() { return this.engine.sceneBackground.gradientMode; }
    set mode(value) { this.engine.setSceneBackgroundSettings({ gradientMode: value }); }

    get sharpness() { return this.engine.sceneBackground.gradientSharpness; }
    set sharpness(value) { this.engine.setSceneBackgroundSettings({ gradientSharpness: value }); }
}

export class BackgroundAPI {
    constructor(engine) {
        this.engine = engine;
        this.gradient = new BackgroundGradientAPI(engine);
    }

    get mode() { return this.engine.sceneBackground.mode; }
    set mode(value) { this.engine.setSceneBackgroundSettings({ mode: value }); }

    get texture() { return this.engine.sceneBackground.texturePath; }
    set texture(path) { this.engine.setSceneBackgroundSettings({ mode: 'texture', texturePath: path }); }

    get Ptexture() { return this.engine.sceneBackground.panoramicTexturePath; }
    set Ptexture(path) { this.engine.setSceneBackgroundSettings({ mode: 'panorama', panoramicTexturePath: path }); }

    get textureLayout() { return this.engine.sceneBackground.textureLayout; }
    set textureLayout(value) { this.engine.setSceneBackgroundSettings({ textureLayout: value }); }

    get solidColor() { return this.engine.sceneBackground.solidColor; }
    set solidColor(value) { this.engine.setSceneBackgroundSettings({ mode: 'solid', solidColor: value }); }

    set(settings) {
        const current = this.engine.sceneBackground;
        if (Object.entries(settings).some(([key, value]) => value !== undefined && value !== current?.[key])) {
            this.engine.setSceneBackgroundSettings(settings);
        }
    }

    clear() {
        this.set({ texturePath: '', panoramicTexturePath: '' });
    }
}
