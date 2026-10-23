/**
 * Child Of constraint math.
 *
 * The implementation mirrors Blender's Child Of solver so bones and objects
 * behave exactly like the reference constraint:
 *
 *   localResult(t) = driverLocal(t) * inverse * baseLocal(t)
 *
 * where every matrix is expressed in the controlled element's own space, i.e.
 * the space of its parent:
 *
 *   driverLocal(t) = parentWorld(t)^-1 * driverWorld(t)
 *   baseLocal(t)   = the controlled element's own (unconstrained) local matrix
 *
 * The stored `inverse` is a constant captured once ("Set Inverse"):
 *
 *   inverse = driverLocal(t0)^-1
 *
 * Because `inverse` is captured against `baseLocal`, evaluating at t0 is a
 * no-op, which is what keeps the element from jumping when the constraint is
 * added. Every later frame rigidly carries the element with the driver's delta
 * while its own animation keeps being applied inside the driver's frame.
 *
 * Solving in the parent space (instead of mixing a world matrix with a local
 * one) is what removes the offset drift that appears while animating.
 */

export const CHILD_OF_DIRECTION_OWNER_FOLLOWS_TARGET = 'ownerFollowsTarget';
export const CHILD_OF_DIRECTION_TARGET_FOLLOWS_OWNER = 'targetFollowsOwner';
export const CHILD_OF_DIRECTIONS = Object.freeze([
    CHILD_OF_DIRECTION_OWNER_FOLLOWS_TARGET,
    CHILD_OF_DIRECTION_TARGET_FOLLOWS_OWNER
]);

export const CHILD_OF_AFFECT_BONE = 'bone';
export const CHILD_OF_AFFECT_IK_TARGET = 'ikTarget';
export const CHILD_OF_AFFECTS = Object.freeze(['auto', CHILD_OF_AFFECT_BONE, CHILD_OF_AFFECT_IK_TARGET]);

export function clampChildOfInfluence(value, fallback = 1) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(1, Math.max(0, numeric));
}

export function normalizeChildOfDirection(value) {
    const normalized = String(value || '').trim();
    return CHILD_OF_DIRECTIONS.includes(normalized)
        ? normalized
        : CHILD_OF_DIRECTION_OWNER_FOLLOWS_TARGET;
}

export function normalizeChildOfAffect(value) {
    const normalized = String(value || '').trim();
    return CHILD_OF_AFFECTS.includes(normalized) ? normalized : 'auto';
}

/**
 * Resolves the "auto" affect mode the same way the constraint stack does:
 * the IK handle is only driven when the constrained bone actually owns an
 * enabled IK constraint.
 */
export function resolveChildOfAffect(affect, hasEnabledIK = false) {
    const normalized = normalizeChildOfAffect(affect);
    if (normalized !== 'auto') return normalized;
    return hasEnabledIK ? CHILD_OF_AFFECT_IK_TARGET : CHILD_OF_AFFECT_BONE;
}

/**
 * Identity signature of everything that defines the space an inverse matrix
 * was captured in. When it changes the stored inverse cannot be reused, so the
 * constraint re-anchors instead of applying a stale offset.
 */
export function buildChildOfInverseKey(parts = {}) {
    return [
        'v2',
        parts.ownerId,
        parts.boneName,
        parts.direction,
        parts.affect,
        parts.controlledId,
        parts.driverId,
        parts.driverBoneName,
        parts.spaceParentId
    ].map((value) => String(value ?? '').trim()).join('|');
}

/** An older IK-handle key used the recreated reference bone UUID as its identity. */
export function isLegacyIKHandleInverseKey(storedKey, currentKey) {
    const stored = String(storedKey || '').split('|');
    const current = String(currentKey || '').split('|');
    return stored.length === 9 && current.length === 9
        && stored[0] === 'v2' && current[0] === 'v2'
        && current[5].startsWith('ik-handle:')
        && current[8].startsWith('ik-reference:')
        && !stored[5].startsWith('ik-handle:')
        && [0, 1, 2, 3, 4, 6, 7].every((index) => stored[index] === current[index]);
}

/**
 * Compares matrices with a relative tolerance so a decompose/compose round trip
 * is never mistaken for an external edit.
 */
export function matrixAlmostEqual(a, b, relativeEpsilon = 1e-6) {
    if (!a?.elements || !b?.elements || a.elements.length !== b.elements.length) return false;
    for (let index = 0; index < a.elements.length; index += 1) {
        const left = a.elements[index];
        const right = b.elements[index];
        const scale = Math.max(1, Math.abs(left), Math.abs(right));
        if (Math.abs(left - right) > relativeEpsilon * scale) return false;
    }
    return true;
}

/** `parentWorld^-1 * worldMatrix`, i.e. the matrix expressed in the owner space. */
export function toSpaceLocalMatrix(THREE, worldMatrix, spaceParentWorldMatrix) {
    if (!worldMatrix) return null;
    const local = worldMatrix.clone();
    if (spaceParentWorldMatrix) local.premultiply(spaceParentWorldMatrix.clone().invert());
    return local;
}

/** `spaceParentWorldMatrix * localMatrix`, i.e. the matrix expressed in world space. */
export function toSpaceWorldMatrix(THREE, localMatrix, spaceParentWorldMatrix) {
    if (!localMatrix) return null;
    if (!spaceParentWorldMatrix) return localMatrix.clone();
    return spaceParentWorldMatrix.clone().multiply(localMatrix);
}

/** Blender's "Set Inverse": the constant offset is the inverse driver matrix. */
export function computeChildOfInverseMatrix(THREE, driverLocalMatrix) {
    if (!driverLocalMatrix) return new THREE.Matrix4();
    return driverLocalMatrix.clone().invert();
}

export function blendChildOfLocalMatrices(THREE, fromLocalMatrix, toLocalMatrix, influence) {
    if (!fromLocalMatrix) return toLocalMatrix ? toLocalMatrix.clone() : null;
    if (!toLocalMatrix) return fromLocalMatrix.clone();
    const weight = clampChildOfInfluence(influence);
    if (weight >= 1 - 1e-8) return toLocalMatrix.clone();
    if (weight <= 1e-8) return fromLocalMatrix.clone();

    const fromPosition = new THREE.Vector3();
    const fromRotation = new THREE.Quaternion();
    const fromScale = new THREE.Vector3();
    const toPosition = new THREE.Vector3();
    const toRotation = new THREE.Quaternion();
    const toScale = new THREE.Vector3();
    fromLocalMatrix.decompose(fromPosition, fromRotation, fromScale);
    toLocalMatrix.decompose(toPosition, toRotation, toScale);
    fromPosition.lerp(toPosition, weight);
    fromRotation.slerp(toRotation, weight).normalize();
    fromScale.lerp(toScale, weight);
    return new THREE.Matrix4().compose(fromPosition, fromRotation, fromScale);
}

/**
 * Evaluates the Child Of constraint for one instance and returns the local
 * matrix the controlled element must end up with.
 */
export function evaluateChildOfLocalMatrix(THREE, options = {}) {
    const {
        driverLocalMatrix,
        inverseMatrix,
        baseLocalMatrix,
        influence = 1
    } = options;
    if (!driverLocalMatrix || !baseLocalMatrix) return null;
    const offset = inverseMatrix || new THREE.Matrix4();
    const constrained = driverLocalMatrix.clone()
        .multiply(offset)
        .multiply(baseLocalMatrix);
    return blendChildOfLocalMatrices(THREE, baseLocalMatrix, constrained, influence);
}
