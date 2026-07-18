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

    setActive(targetReference, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.setActiveCamera !== 'function') return false;

        const target = this._resolveTarget(targetReference) || targetReference;
        const cameraOptions = options && typeof options === 'object' ? options : {};
        return !!engine.setActiveCamera(target, {
            source: cameraOptions.source || 'api-set-camera',
            controlId: cameraOptions.controlId || cameraOptions.controllerId || '',
            nodeId: cameraOptions.nodeId || '',
            explicit: cameraOptions.explicit !== false
        });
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

        const objects = typeof engine.getAllGameObjects === 'function'
            ? engine.getAllGameObjects()
            : (Array.isArray(engine.gameObjects) ? engine.gameObjects : []);
        return objects.find((go) => go && (go.mesh === activeCamera || go.cameraComponent === activeCamera)) || null;

    }

    getActiveCamera() {
        return this.getActive();
    }
}
