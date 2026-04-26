export class CameraAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _resolveTarget(reference) {
        if (!reference) return null;
        if (typeof reference !== 'string') return reference;

        const engine = this.engine;
        if (!engine) return null;

        if (typeof engine.getGameObjectByUUID === 'function') {
            const byUuid = engine.getGameObjectByUUID(reference);
            if (byUuid) return byUuid;
        }
        if (typeof engine.getGameObjectByName === 'function') {
            const byName = engine.getGameObjectByName(reference);
            if (byName) return byName;
        }
        return null;
    }

    setActive(targetReference) {
        const engine = this.engine;
        if (!engine || typeof engine.setActiveCamera !== 'function') return false;

        const target = this._resolveTarget(targetReference);
        if (!target) return false;

        const cameraRef = target.cameraComponent || target.mesh || target;
        if (!cameraRef || !cameraRef.isCamera) return false;

        return !!engine.setActiveCamera(target);
    }

    getActive() {
        const engine = this.engine;
        if (!engine) return null;

        if (typeof engine._resolveActiveCameraReference === 'function') {
            const activeRef = engine._resolveActiveCameraReference(engine.camera);
            if (activeRef && activeRef.gameObject) return activeRef.gameObject;
        }

        const activeCamera = engine.camera || null;
        if (!activeCamera) return null;

        if (activeCamera.userData && activeCamera.userData.gameObject) {
            return activeCamera.userData.gameObject;
        }

        if (Array.isArray(engine.gameObjects)) {
            return engine.gameObjects.find((go) => go && go.mesh === activeCamera) || null;
        }

        return null;
    }
}
