import { updateEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';
import { isLegacyIKHandleInverseKey } from '../../shared/ChildOfSolver.js?v=2';

export function getActionChildOfInverseBaselines(host) {
    if (!(host.__actionChildOfInverseBaselines instanceof WeakMap)) {
        host.__actionChildOfInverseBaselines = new WeakMap();
    }
    return host.__actionChildOfInverseBaselines;
}

export function normalizeActionChildOfInverses(value) {
    if (!Array.isArray(value)) return [];
    const entries = new Map();
    value.forEach((entry) => {
        const constraintId = String(entry?.constraintId || '').trim();
        const inverseMatrix = Array.isArray(entry?.inverseMatrix) ? entry.inverseMatrix.map(Number) : null;
        if (!constraintId || inverseMatrix?.length !== 16 || !inverseMatrix.every(Number.isFinite)) return;
        entries.set(constraintId, {
            constraintId,
            inverseMatrix,
            inverseSpaceKey: String(entry.inverseSpaceKey || '').trim()
        });
    });
    return [...entries.values()];
}

export function captureChildOfInverse(constraint) {
    return {
        inverseMatrix: Array.isArray(constraint?.inverseMatrix) ? constraint.inverseMatrix.slice() : null,
        inverseSpaceKey: String(constraint?.inverseSpaceKey || '')
    };
}

export function applyActionChildOfInverses(source, owner, baseline) {
    if (!owner || !(baseline instanceof Map)) return false;
    const overrides = new Map(normalizeActionChildOfInverses(source?.childOfInverses)
        .map((entry) => [entry.constraintId, entry]));
    let changed = false;
    (owner.editorBoneChildOf || []).forEach((constraint) => {
        if (!constraint?.id) return;
        if (!baseline.has(constraint.id)) baseline.set(constraint.id, captureChildOfInverse(constraint));
        const next = overrides.get(constraint.id) || baseline.get(constraint.id);
        if (!next) return;
        const current = captureChildOfInverse(constraint);
        const wanted = captureChildOfInverse(next);
        if (JSON.stringify(current.inverseMatrix) === JSON.stringify(wanted.inverseMatrix)
            && (current.inverseSpaceKey === wanted.inverseSpaceKey
                || isLegacyIKHandleInverseKey(wanted.inverseSpaceKey, current.inverseSpaceKey))) return;
        updateEditorBoneChildOfSettings(owner, constraint.id, wanted);
        changed = true;
    });
    return changed;
}
