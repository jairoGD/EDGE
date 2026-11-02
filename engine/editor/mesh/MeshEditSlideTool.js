import { buildEditableSlideRails, slideEditableVertices } from '../../core/mesh/EditableMeshSlide.js?v=1';
const clone = data => JSON.parse(JSON.stringify(data));

export function createMeshEditSlideTool({ getState, getRect, projectPoint, applyData, refreshTransformGizmo, windowRef }) {
    let active = null;
    function begin() {
        const state = getState();
        if (!state.object || state.drag || !['edge', 'vertex'].includes(state.mode) || !state.selection.size) return false;
        const before = clone(state.object.editableMesh);
        const rails = buildEditableSlideRails(before, state.mode, [...state.selection]);
        if (!rails.size) return false;
        active = { object: state.object, before, rails, anchor: { ...(state.lastPointer || { x: 0, y: 0 }) }, reference: null };
        if (windowRef.activeGizmo) windowRef.activeGizmo.visible = false;
        return true;
    }
    function updatePointer(point) {
        if (!active) return false;
        const dx = point.x - active.anchor.x, dy = point.y - active.anchor.y, rect = getRect();
        if (!rect) return false;
        active.object.mesh.updateMatrixWorld(true);
        if (!active.reference && Math.hypot(dx, dy) >= 2) {
            let best = -Infinity;
            for (const [id, neighbors] of active.rails) {
                const a = projectPoint(active.before.vertices[id], rect);
                neighbors.slice(0, 2).forEach((target, side) => {
                    const b = projectPoint(active.before.vertices[target], rect);
                    const x = b.x - a.x, y = b.y - a.y, length = Math.hypot(x, y);
                    const score = length > 1 ? (dx * x + dy * y) / length : -Infinity;
                    if (score > best) { best = score; active.reference = { x, y, side }; }
                });
            }
        }
        if (!active.reference) return true;
        const { x, y, side } = active.reference;
        const factor = (dx * x + dy * y) / (x * x + y * y) * (side === 0 ? 1 : -1);
        const after = clone(active.before);
        slideEditableVertices(after, active.before, active.rails, factor);
        applyData(after, active.object, { updatePhysics: false, markDirty: false });
        return true;
    }
    function cancel() {
        if (!active) return false;
        const tool = active; active = null;
        applyData(tool.before, tool.object, { updatePhysics: false, markDirty: false });
        refreshTransformGizmo(); return true;
    }
    function confirm() {
        if (!active) return false;
        const tool = active, after = clone(tool.object.editableMesh); active = null;
        if (JSON.stringify(after.vertices) !== JSON.stringify(tool.before.vertices)) {
            const command = { name: 'Slide Mesh Selection', execute: () => applyData(after, tool.object), undo: () => applyData(tool.before, tool.object) };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
        }
        refreshTransformGizmo(); return true;
    }
    return { begin, updatePointer, cancel, confirm, isActive: () => !!active };
}
