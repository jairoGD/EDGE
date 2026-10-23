/** Notify animation tools about a user-authored transform edit before recording history. */
export function notifyDirectTransformCommit(windowRef, objects) {
    if (typeof windowRef?.dispatchEvent !== 'function' || !Array.isArray(objects) || !objects.length) return false;
    const detail = { objects: objects.filter((object) => object?.uuid), handled: false };
    if (!detail.objects.length) return false;
    windowRef.dispatchEvent(new CustomEvent('edge-animation-transform-commit', { detail }));
    return detail.handled === true;
}
