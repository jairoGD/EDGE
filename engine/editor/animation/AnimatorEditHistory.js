export class AnimatorEditHistory {
    constructor(document) { this.reset(document); }
    reset(document) {
        this.snapshots = [JSON.stringify(document)];
        this.index = 0;
    }
    record(document) {
        const snapshot = JSON.stringify(document);
        if (snapshot === this.snapshots[this.index]) return false;
        this.snapshots.length = this.index + 1;
        this.snapshots.push(snapshot);
        this.index += 1;
        return true;
    }
    undo() {
        if (this.index === 0) return null;
        return JSON.parse(this.snapshots[--this.index]);
    }
    redo() {
        if (this.index >= this.snapshots.length - 1) return null;
        return JSON.parse(this.snapshots[++this.index]);
    }
    get canUndo() { return this.index > 0; }
    get canRedo() { return this.index < this.snapshots.length - 1; }
}
