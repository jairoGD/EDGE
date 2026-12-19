export function createCameraViewFrame(THREE, document) {
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let overlay;
    let guide;
    let preview;
    let clipTransform;
    let guideLayout;

    function navigate(gesture, canvas) {
        const rect = canvas?.getBoundingClientRect();
        if (!rect?.width || !rect.height) return false;

        if (gesture.type === 'pan') {
            panX += 2 * gesture.dx / rect.width;
            panY -= 2 * gesture.dy / rect.height;
        } else {
            const nextZoom = Math.max(0.2, Math.min(8, zoom * (gesture.deltaY < 0 ? 1.15 : 1 / 1.15)));
            const ratio = nextZoom / zoom;
            const pointerX = 2 * (gesture.clientX - rect.left) / rect.width - 1;
            const pointerY = 1 - 2 * (gesture.clientY - rect.top) / rect.height;
            panX = pointerX + (panX - pointerX) * ratio;
            panY = pointerY + (panY - pointerY) * ratio;
            zoom = nextZoom;
        }

        return true;
    }

    function update(source, canvas, viewport, locked) {
        const aspect = source.isOrthographicCamera
            ? (source.right - source.left) / (source.top - source.bottom)
            : source.aspect;
        const viewportAspect = viewport.width / viewport.height;
        const scale = 0.8 * zoom;
        const scaleX = Math.min(1, aspect / viewportAspect) * scale;
        const scaleY = Math.min(1, viewportAspect / aspect) * scale;
        // Let either edge pass through the viewport while keeping part of the frame reachable.
        panX = THREE.MathUtils.clamp(panX, -scaleX - 0.9, scaleX + 0.9);
        panY = THREE.MathUtils.clamp(panY, -scaleY - 0.9, scaleY + 0.9);

        if (!preview || preview.type !== source.type) {
            preview = source.isOrthographicCamera ? new THREE.OrthographicCamera() : new THREE.PerspectiveCamera();
        }
        source.updateWorldMatrix(true, false);
        source.matrixWorld.decompose(preview.position, preview.quaternion, preview.scale);
        preview.up.copy(source.up);
        preview.layers.mask = source.layers.mask;
        preview.near = source.near;
        preview.far = source.far;
        preview.aspect = aspect;
        preview.zoom = source.zoom;
        if (source.isOrthographicCamera) {
            preview.left = source.left;
            preview.right = source.right;
            preview.top = source.top;
            preview.bottom = source.bottom;
        } else {
            preview.fov = source.fov;
        }
        preview.updateMatrixWorld(true);
        preview.userData.gameObject = source.userData.gameObject;
        Object.assign(preview.userData.editorCameraFrame ??= {}, { scaleX, scaleY, panX, panY, aspect });

        // The frame scales and translates clip coordinates equally at every depth.
        clipTransform ??= new THREE.Matrix4();
        clipTransform.makeScale(scaleX, scaleY, 1);
        clipTransform.setPosition(panX, panY, 0);
        preview.projectionMatrix.multiplyMatrices(clipTransform, source.projectionMatrix);
        preview.projectionMatrixInverse.copy(preview.projectionMatrix).invert();

        if (!canvas?.parentElement) return preview;
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'camera-view-overlay';
            overlay.setAttribute('aria-hidden', 'true');
            guide = document.createElement('div');
            guide.className = 'camera-view-frame';
            overlay.append(guide);
        }
        if (overlay.parentElement !== canvas.parentElement) canvas.after(overlay);
        if (overlay.hidden) overlay.hidden = false;
        if (!guideLayout || guideLayout.scaleX !== scaleX || guideLayout.scaleY !== scaleY
            || guideLayout.panX !== panX || guideLayout.panY !== panY || guideLayout.locked !== locked) {
            guideLayout = { scaleX, scaleY, panX, panY, locked };
            guide.classList.toggle('is-locked', locked);
            guide.style.left = `${(1 + panX - scaleX) * 50}%`;
            guide.style.top = `${(1 - panY - scaleY) * 50}%`;
            guide.style.width = `${scaleX * 100}%`;
            guide.style.height = `${scaleY * 100}%`;
        }
        return preview;
    }

    function hide() {
        if (overlay) overlay.hidden = true;
    }

    function reset() {
        zoom = 1;
        panX = 0;
        panY = 0;
        hide();
    }

    return { reset, navigate, update, hide };
}
