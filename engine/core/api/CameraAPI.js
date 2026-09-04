import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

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

    setActive(targetReference, source = 'api-set-camera', controlId = '', explicit = true) {
        const lastArgument = arguments.length > 1 ? arguments[arguments.length - 1] : null;
        if (lastArgument && typeof lastArgument === 'object'
            && Object.prototype.hasOwnProperty.call(lastArgument, '__kwargtrans__')) {
            if (Object.prototype.hasOwnProperty.call(lastArgument, 'source')) source = lastArgument.source;
            if (Object.prototype.hasOwnProperty.call(lastArgument, 'controlId')) controlId = lastArgument.controlId;
            if (Object.prototype.hasOwnProperty.call(lastArgument, 'explicit')) explicit = lastArgument.explicit;
        }

        const engine = this.engine;
        if (!engine || typeof engine.setActiveCamera !== 'function') return false;

        const target = this._resolveTarget(targetReference) || targetReference;
        return !!engine.setActiveCamera(target, {
            source: String(source || 'api-set-camera'),
            controlId: String(controlId || ''),
            explicit: explicit !== false
        });
    }

    _getProperty(propertyName) {
        const camera = this._getActive();
        return camera ? camera[propertyName] : null;
    }

    _setProperty(propertyName, value) {
        const camera = this._getActive();
        if (!camera) return;
        camera[propertyName] = value;
    }

    get projection() { return this._getProperty('projection'); }
    set projection(value) { this._setProperty('projection', value); }

    get projectionType() { return this._getProperty('projectionType'); }
    set projectionType(value) { this._setProperty('projectionType', value); }

    get fov() { return this._getProperty('fov'); }
    set fov(value) { this._setProperty('fov', value); }

    get near() { return this._getProperty('near'); }
    set near(value) { this._setProperty('near', value); }

    get far() { return this._getProperty('far'); }
    set far(value) { this._setProperty('far', value); }

    get aspect() { return this._getProperty('aspect'); }
    set aspect(value) { this._setProperty('aspect', value); }

    get zoom() { return this._getProperty('zoom'); }
    set zoom(value) { this._setProperty('zoom', value); }

    get focalLength() { return this._getProperty('focalLength'); }
    set focalLength(value) { this._setProperty('focalLength', value); }

    get orthographicSize() { return this._getProperty('orthographicSize'); }
    set orthographicSize(value) { this._setProperty('orthographicSize', value); }

    get fisheyeFov() { return this._getProperty('fisheyeFov'); }
    set fisheyeFov(value) { this._setProperty('fisheyeFov', value); }

    get fisheyeZoom() { return this._getProperty('fisheyeZoom'); }
    set fisheyeZoom(value) { this._setProperty('fisheyeZoom', value); }

    get fisheyeEdgeFeather() { return this._getProperty('fisheyeEdgeFeather'); }
    set fisheyeEdgeFeather(value) { this._setProperty('fisheyeEdgeFeather', value); }

    get fisheyeResolution() { return this._getProperty('fisheyeResolution'); }
    set fisheyeResolution(value) { this._setProperty('fisheyeResolution', value); }

    get fixedAspect() { return this._getProperty('fixedAspect'); }
    set fixedAspect(value) { this._setProperty('fixedAspect', value === true); }

    get resolutionWidth() { return this._getProperty('resolutionWidth'); }
    set resolutionWidth(value) { this._setProperty('resolutionWidth', value); }

    get resolutionHeight() { return this._getProperty('resolutionHeight'); }
    set resolutionHeight(value) { this._setProperty('resolutionHeight', value); }

    get showFOV() { return this._getProperty('showFOV'); }
    set showFOV(value) { this._setProperty('showFOV', value === true); }

    _getActive() {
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

}

if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(CameraAPI.prototype, {
    signatures: {
        setActive: [['target', 'targetReference'], 'source', 'controlId', 'explicit']
    }
});
