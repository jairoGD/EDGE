export class ActionHistory {
    constructor(maxSize = 50, onChange = null) {
        this.undoStack = [];
        this.redoStack = [];
        this.maxSize = maxSize;
        this.onChange = onChange; // Callback for when history changes
    }

    execute(command) {
        if (!command) return;

        // Execute the command
        command.execute();

        // Push to undo stack
        this.undoStack.push(command);

        // Clear redo stack because we branched off
        this.redoStack = [];

        // Limit size
        if (this.undoStack.length > this.maxSize) {
            this.undoStack.shift();
        }

        console.log(`[History] Action Executed. Undo: ${this.undoStack.length}, Redo: ${this.redoStack.length}`);

        // Trigger change callback
        if (this.onChange) this.onChange();
    }

    undo() {
        if (this.undoStack.length === 0) {
            console.log("[History] Nothing to undo.");
            return;
        }

        const command = this.undoStack.pop();
        command.undo();
        this.redoStack.push(command);
        console.log(`[History] Undone. Undo: ${this.undoStack.length}, Redo: ${this.redoStack.length}`);

        // Trigger change callback
        if (this.onChange) this.onChange();
    }

    redo() {
        if (this.redoStack.length === 0) {
            console.log("[History] Nothing to redo.");
            return;
        }

        const command = this.redoStack.pop();
        command.execute();
        this.undoStack.push(command);
        console.log(`[History] Redone. Undo: ${this.undoStack.length}, Redo: ${this.redoStack.length}`);

        // Trigger change callback
        if (this.onChange) this.onChange();
    }
}
