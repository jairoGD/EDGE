import { normalizeTimelineMarkers } from '../../shared/TimelineMarkerTrack.js?v=1';

export class TimelineMarkerCommand {
    constructor(engine, nextMarkers, label = 'Edit Timeline Markers') {
        this.engine = engine;
        this.scenePath = String(engine?.currentScenePath || '');
        this.before = normalizeTimelineMarkers(engine?.timelineMarkers);
        this.after = normalizeTimelineMarkers(nextMarkers);
        this.label = label;
        this.kind = 'timeline-markers';
    }

    _apply(markers) {
        if (!this.engine || String(this.engine.currentScenePath || '') !== this.scenePath) return;
        this.engine.timelineMarkers = normalizeTimelineMarkers(markers);
        this.engine.timelineMarkerListeners?.forEach((listener) => listener());
    }

    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}
