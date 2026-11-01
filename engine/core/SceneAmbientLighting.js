export function createDefaultSceneAmbientSettings() {
    return {
        mode: 'solid',
        skyColor: 0xbfdcff,
        groundColor: 0x5b5060,
        tiltX: 0,
        tiltZ: 0
    };
}

export function normalizeSceneAmbientSettings(settings = {}) {
    const source = settings && typeof settings === 'object' ? settings : {};
    const defaults = createDefaultSceneAmbientSettings();
    return {
        mode: source.mode === 'hemisphere' ? 'hemisphere' : 'solid',
        skyColor: source.skyColor ?? defaults.skyColor,
        groundColor: source.groundColor ?? defaults.groundColor,
        tiltX: Number.isFinite(Number(source.tiltX)) ? Math.max(-90, Math.min(90, Number(source.tiltX))) : 0,
        tiltZ: Number.isFinite(Number(source.tiltZ)) ? Math.max(-90, Math.min(90, Number(source.tiltZ))) : 0
    };
}

export function syncSceneAmbientLights(engine) {
    const ambient = engine.ambientLight;
    const hemisphere = engine.hemisphereLight;
    if (!ambient && !hemisphere) return;

    const enabled = engine.isLit !== false;
    const useHemisphere = engine.sceneSky?.enabled !== true && engine.sceneAmbient?.mode === 'hemisphere';
    if (ambient) {
        const effective = engine._getEffectiveAmbientLighting();
        if (Array.isArray(effective.color)) {
            ambient.color.setRGB(effective.color[0], effective.color[1], effective.color[2]);
        } else {
            ambient.color.set(effective.color);
        }
        ambient.intensity = enabled && !useHemisphere ? effective.intensity : 0;
        ambient.visible = enabled && !useHemisphere;
    }
    if (hemisphere) {
        hemisphere.color.set(engine.sceneAmbient?.skyColor ?? 0xbfdcff);
        hemisphere.groundColor.set(engine.sceneAmbient?.groundColor ?? 0x5b5060);
        const x = (engine.sceneAmbient?.tiltX ?? 0) * Math.PI / 180;
        const z = (engine.sceneAmbient?.tiltZ ?? 0) * Math.PI / 180;
        hemisphere.position.set(-Math.sin(z) * Math.cos(x), Math.cos(z) * Math.cos(x), Math.sin(x));
        hemisphere.intensity = enabled && useHemisphere ? engine.ambientIntensity : 0;
        hemisphere.visible = enabled && useHemisphere;
    }
}
