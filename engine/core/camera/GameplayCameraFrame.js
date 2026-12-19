export function projectViewportTarget(camera, target, aspect) {
    const object = target.isObject3D ? target : target.isEdgeBone ? target.bone : target.mesh;
    if (!object?.isObject3D) return null;

    camera.updateWorldMatrix(true, false);
    const point = object.getWorldPosition(object.position.clone()).applyMatrix4(camera.matrixWorldInverse);
    const settings = camera.userData?.gameObject;
    if (settings?.projectionType !== 'fisheye') {
        point.applyMatrix4(camera.projectionMatrix);
        return point.z >= -1 && point.z <= 1 ? point : null;
    }
    if (!(aspect > 0) || point.lengthSq() === 0) return null;

    // Invert the equidistant lens mapping used by FisheyeCameraRenderer.
    const radialLength = Math.hypot(point.x, point.y);
    const angle = Math.atan2(radialLength, -point.z);
    const radius = angle / (settings.fisheyeFov * Math.PI / 360);
    if (radius >= 1) return null;
    const scale = radialLength > 0 ? radius * settings.fisheyeZoom / radialLength : 0;
    return { x: point.x * scale / aspect, y: point.y * scale };
}

export function beginGameplayCameraFrame(THREE, camera, frame, viewport) {
    if (!frame || !camera || !viewport) return null;
    const { scale, panX, panY } = frame;
    const zoomingOut = scale < 1;
    const scaleInProjection = zoomingOut ? 1 : scale;
    const previousFrame = camera.userData.gameplayCameraFrame;
    const originalProjection = camera.projectionMatrix.clone();
    const originalInverse = camera.projectionMatrixInverse.clone();

    // Zoom-in crops the original projection and behaves identically at every
    // depth. Zoom-out draws the entire camera into a smaller, centered viewport.
    if (!zoomingOut) {
        const clipTransform = new THREE.Matrix4().makeScale(scale, scale, 1);
        clipTransform.setPosition(panX, panY, 0);
        camera.projectionMatrix.premultiply(clipTransform);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.userData.gameplayCameraFrame = {
        scaleX: scaleInProjection, scaleY: scaleInProjection, panX, panY,
        aspect: viewport.aspect || viewport.width / viewport.height,
        referenceViewport: zoomingOut ? viewport : null
    };

    let renderViewport = viewport;
    if (zoomingOut) {
        const width = Math.max(1, Math.round(viewport.width * scale));
        const height = Math.max(1, Math.round(viewport.height * scale));
        renderViewport = {
            ...viewport,
            x: viewport.x + Math.floor((viewport.width - width) / 2),
            y: viewport.y + Math.floor((viewport.height - height) / 2),
            width, height, fixedAspect: true
        };
    }
    return {
        viewport: renderViewport,
        restore() {
            camera.projectionMatrix.copy(originalProjection);
            camera.projectionMatrixInverse.copy(originalInverse);
            if (previousFrame) camera.userData.gameplayCameraFrame = previousFrame;
            else delete camera.userData.gameplayCameraFrame;
        }
    };
}
