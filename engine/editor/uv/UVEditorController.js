export function createUVEditorController({ windowRef = globalThis.window } = {}) {
    if (!windowRef) return null;
    if (windowRef.__uvEditorController) return windowRef.__uvEditorController;
    function open(uuid) {
        const engine=windowRef.engineRef;
        const object=engine?.gameObjects?.find(entry=>entry.uuid===uuid);
        if (engine?.isPlaying || !object?.mesh?.isMesh || !object.mesh.userData?.isPrimitive) return false;
        const meshEdit=windowRef.__meshEditController;
        if (!meshEdit?.isEditing(object) && !meshEdit?.enter(uuid)) return false;
        const panel=windowRef.layoutMgr?.openPanel('uveditor',{objectUUID:uuid});
        panel?._uvEditor?.setObject(uuid);
        return !!panel;
    }
    windowRef.uiEditUV=open;
    return windowRef.__uvEditorController={open};
}
