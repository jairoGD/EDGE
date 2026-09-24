import { normalizeCameraMarkers } from '../../shared/CameraMarkerTrack.js?v=1';

export class CameraMarkerCommand {
    constructor(engine, nextMarkers, label = 'Edit Camera Markers') {
        this.engine = engine;
        this.scenePath = String(engine?.currentScenePath || '');
        this.before = normalizeCameraMarkers(engine?.cameraMarkers);
        this.after = normalizeCameraMarkers(nextMarkers);
        this.label = label;
        this.kind = 'camera-markers';
    }

    _apply(markers) {
        if (!this.engine || String(this.engine.currentScenePath || '') !== this.scenePath) return;
        this.engine.cameraMarkers = normalizeCameraMarkers(markers);
        this.engine.cameraMarkerListeners?.forEach((listener) => listener());
    }

    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}
