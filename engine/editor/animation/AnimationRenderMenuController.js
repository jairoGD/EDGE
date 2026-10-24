import { ActionEditorAssociationStore } from './ActionEditorAssociationStore.js?v=5';
import { resolveCameraMarkerObject } from '../../shared/CameraMarkerTrack.js?v=1';
import { prepareSecondarySceneShadows } from '../camera/SecondarySceneShadows.js?v=1';
import {
    getAnimationRecorderMime,
    getAnimationRenderDimensions,
    resolveAnimationImagePath,
    resolveAnimationRenderPath
} from './AnimationRenderOptions.js?v=4';

function normalizePath(value) {
    return String(value || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
}

function collectCameras(engine) {
    const objects = typeof engine?.getAllGameObjects === 'function'
        ? engine.getAllGameObjects({ includeRemoved: false })
        : engine?.gameObjects || [];
    return objects.filter((object) => object?.type === 'Camera' && object.cameraComponent?.isCamera);
}

function getCameraViewport(cameraObject, width, height) {
    const fixedWidth = Number(cameraObject?.resolutionWidth);
    const fixedHeight = Number(cameraObject?.resolutionHeight);
    if (!cameraObject?.fixedAspect || !(fixedWidth > 0 && fixedHeight > 0)) {
        return { x: 0, y: 0, width, height };
    }
    const aspect = fixedWidth / fixedHeight;
    if (width / height > aspect) {
        const viewportWidth = Math.round(height * aspect);
        return { x: Math.floor((width - viewportWidth) / 2), y: 0, width: viewportWidth, height };
    }
    const viewportHeight = Math.round(width / aspect);
    return { x: 0, y: Math.floor((height - viewportHeight) / 2), width, height: viewportHeight };
}

function updateCameraCopy(source, copy, width, height) {
    source.updateWorldMatrix?.(true, false);
    source.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    copy.layers.disable(1);
    const aspect = width / height;
    if (copy.isPerspectiveCamera) {
        copy.aspect = aspect;
    } else if (copy.isOrthographicCamera) {
        const halfHeight = (copy.top - copy.bottom) / 2;
        const centerX = (source.left + source.right) / 2;
        copy.left = centerX - halfHeight * aspect;
        copy.right = centerX + halfHeight * aspect;
    }
    copy.updateProjectionMatrix();
    copy.updateMatrixWorld(true);
}

export function createAnimationRenderMenuController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREE = options.THREE;
    const menu = documentRef?.getElementById('menu-animation');
    if (!menu || !windowRef || !THREE) return null;

    const cameraSelect = documentRef.getElementById('animation-render-camera');
    const scaleSelect = documentRef.getElementById('animation-render-scale');
    const formatSelect = documentRef.getElementById('animation-render-format');
    const outputInput = documentRef.getElementById('animation-render-output');
    const alphaInput = documentRef.getElementById('animation-render-alpha');
    const browseButton = documentRef.getElementById('animation-render-browse');
    const renderButton = documentRef.getElementById('animation-render-submit');
    const imageButton = documentRef.getElementById('animation-render-image');
    const summary = documentRef.getElementById('animation-render-summary');
    const status = documentRef.getElementById('animation-render-status');
    const getRoot = () => normalizePath(windowRef.projectRoot || windowRef.engineRef?.projectRoot);
    const getEngine = () => windowRef.engineRef;
    const getBaseResolution = () => {
        const panel = documentRef.getElementById('panel-gamecontroller-container');
        const data = windowRef.gcData;
        return {
            width: Number(panel?.querySelector('#gc-window-width')?.value) || Number(data?.windowWidth) || 1280,
            height: Number(panel?.querySelector('#gc-window-height')?.value) || Number(data?.windowHeight) || 720
        };
    };
    const getStorageKey = () => `edge-animation-render:${getRoot()}`;
    const associations = new ActionEditorAssociationStore({
        fetch: windowRef.fetch.bind(windowRef),
        getProjectRoot: getRoot
    });
    let activeRoot = '';
    let rendering = false;
    let cancelRequested = false;
    let launchPromise = null;
    let summarySerial = 0;

    function saveSettings() {
        if (!getRoot()) return;
        try {
            windowRef.localStorage?.setItem(getStorageKey(), JSON.stringify({
                camera: cameraSelect.value,
                scale: scaleSelect.value,
                format: formatSelect.value,
                output: outputInput.value,
                alpha: alphaInput?.checked === true
            }));
        } catch (_error) { /* Storage is optional. */ }
    }

    function loadSettings() {
        try {
            return JSON.parse(windowRef.localStorage?.getItem(getStorageKey()) || '{}') || {};
        } catch (_error) { return {}; }
    }

    function getInitialOutput(saved, root) {
        const format = formatSelect.value || 'webm';
        const oldDefault = /^renders\/Animation\.(?:webm|mp4)$/i;
        const savedPath = String(saved.output || '').trim().replace(/\\/g, '/');
        const projectRelative = root && savedPath.toLowerCase().startsWith(`${root.toLowerCase()}/`)
            ? savedPath.slice(root.length + 1)
            : savedPath;
        if (!savedPath || oldDefault.test(projectRelative)) {
            return resolveAnimationRenderPath('', root, format);
        }
        return savedPath;
    }

    function setStatus(message) {
        status.textContent = message || '';
    }

    function updateFormats(preferred = formatSelect.value || 'webm') {
        const Recorder = windowRef.MediaRecorder;
        formatSelect.replaceChildren();
        for (const [value, label] of [['webm', 'WebM'], ['mp4', 'MP4'], ['png-sequence', 'Image Sequence']]) {
            const option = documentRef.createElement('option');
            option.value = value;
            option.textContent = label;
            option.disabled = value !== 'png-sequence' && !getAnimationRecorderMime(value, Recorder);
            if (option.disabled) option.textContent += ' (unavailable)';
            formatSelect.appendChild(option);
        }
        const chosen = [...formatSelect.options].find((option) => option.value === preferred && !option.disabled)
            || [...formatSelect.options].find((option) => !option.disabled);
        if (chosen) formatSelect.value = chosen.value;
    }

    function updateCameras(preferred = cameraSelect.value) {
        const cameras = collectCameras(getEngine());
        cameraSelect.replaceChildren();
        const dynamic = documentRef.createElement('option');
        dynamic.value = '';
        dynamic.textContent = 'Viewport';
        cameraSelect.appendChild(dynamic);
        cameras.forEach((camera) => {
            const option = documentRef.createElement('option');
            option.value = String(camera.uuid);
            option.textContent = String(camera.name || camera.mesh?.name || 'Camera');
            cameraSelect.appendChild(option);
        });
        cameraSelect.value = cameras.some((camera) => camera.uuid === preferred) ? preferred : '';
        return cameras;
    }

    async function getRenderRange() {
        const fromPanel = windowRef.uiActionEditorGetRenderRange?.();
        if (fromPanel && fromPanel.endFrame > fromPanel.startFrame) return fromPanel;
        await associations.load();
        const fps = associations.getTimelineFps();
        const stored = associations.document;
        if (stored.previewRangeEnabled) {
            return { fps, startFrame: stored.previewStartFrame, endFrame: stored.previewEndFrame, previewEnabled: true };
        }
        const service = windowRef.__actionEditorSceneAnimationService;
        await service?.refresh?.({ reloadAssociations: true, force: true });
        const durations = [...(service?.bindings?.values?.() || [])]
            .map((binding) => Number(binding.data?.duration) || 0);
        const duration = Math.max(0, ...durations);
        return { fps, startFrame: 0, endFrame: Math.ceil(duration * fps), previewEnabled: false };
    }

    async function refresh() {
        const root = getRoot();
        if (root !== activeRoot) {
            activeRoot = root;
            const saved = loadSettings();
            scaleSelect.value = saved.scale || '100';
            updateFormats(saved.format || 'webm');
            updateCameras(saved.camera || '');
            outputInput.value = getInitialOutput(saved, root);
            if (alphaInput) alphaInput.checked = saved.alpha === true;
        } else {
            updateFormats(formatSelect.value);
            updateCameras(cameraSelect.value);
        }
        const baseResolution = getBaseResolution();
        const dimensions = getAnimationRenderDimensions(baseResolution.width, baseResolution.height, scaleSelect.value);
        const serial = ++summarySerial;
        summary.textContent = `${dimensions.width} × ${dimensions.height} · reading timeline…`;
        try {
            const range = await getRenderRange();
            if (serial !== summarySerial) return;
            const frameCount = Math.max(0, range.endFrame - range.startFrame + 1);
            summary.textContent = `${dimensions.width} × ${dimensions.height} · ${range.fps} FPS · ${frameCount} frames (${(frameCount / range.fps).toFixed(2)} s)${range.previewEnabled ? ' · Preview Range' : ''}`;
        } catch (error) {
            if (serial === summarySerial) summary.textContent = `${dimensions.width} × ${dimensions.height} · timeline unavailable`;
            console.warn('[AnimationRender] Could not read timeline range:', error);
        }
    }

    function setTimelineTime(time) {
        const state = windowRef.__edgeActionEditorGlobalTimeline;
        if (state?.listeners instanceof Set) {
            state.time = time;
            const source = Symbol('animation-render');
            state.listeners.forEach((listener) => listener(time, source));
        }
        windowRef.__actionEditorSceneAnimationService?.evaluate?.(time);
    }

    function createRenderRenderer(canvas, width, height, engine, alpha = false) {
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha });
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        renderer.outputColorSpace = engine.renderer?.outputColorSpace || THREE.SRGBColorSpace;
        renderer.toneMapping = engine.renderer?.toneMapping ?? THREE.NoToneMapping;
        renderer.toneMappingExposure = engine.renderer?.toneMappingExposure ?? 1;
        renderer.shadowMap.enabled = engine.renderer?.shadowMap?.enabled === true;
        renderer.shadowMap.type = engine.renderer?.shadowMap?.type || THREE.PCFShadowMap;
        if (alpha) renderer.setClearColor(0x000000, 0);
        return renderer;
    }

    async function drawCameraFrame(renderer, engine, cameraObject, width, height, fisheyeRenderer, alpha = false) {
        const source = cameraObject?.cameraComponent;
        if (!source) throw new Error('The render Camera is no longer available.');
        const renderCamera = source.clone(false);
        const viewport = getCameraViewport(cameraObject, width, height);
        updateCameraCopy(source, renderCamera, viewport.width, viewport.height);
        renderer.setViewport(0, 0, width, height);
        renderer.setScissorTest(false);
        renderer.clear();
        renderer.setViewport(viewport.x, viewport.y, viewport.width, viewport.height);
        if (cameraObject.fixedAspect) {
            renderer.setScissor(viewport.x, viewport.y, viewport.width, viewport.height);
            renderer.setScissorTest(true);
        }
        if (cameraObject.projectionType === 'fisheye' && !fisheyeRenderer) {
            const FisheyeRenderer = options.FisheyeCameraRenderer
                || (await import('../../core/camera/FisheyeCameraRenderer.js?v=2')).FisheyeCameraRenderer;
            fisheyeRenderer = new FisheyeRenderer();
        }
        const previousBackground = engine.scene.background;
        const restoreShadows = prepareSecondarySceneShadows(engine, renderer, renderCamera);
        try {
            if (alpha) engine.scene.background = null;
            if (cameraObject.projectionType === 'fisheye') {
                fisheyeRenderer.renderScene(renderer, engine.scene, renderCamera, cameraObject, null, viewport, alpha);
            } else {
                renderer.render(engine.scene, renderCamera);
            }
        } finally {
            restoreShadows();
            if (alpha) engine.scene.background = previousBackground;
        }
        return fisheyeRenderer;
    }

    async function renderAnimation() {
        if (rendering) {
            cancelRequested = true;
            setStatus('Stopping render…');
            return;
        }
        const engine = getEngine();
        const root = getRoot();
        const cameras = collectCameras(engine);
        if (!engine?.scene || !root) throw new Error('Open a project and scene before rendering.');
        if (engine.isPlaying) throw new Error('Stop game playback before rendering an animation.');
        if (!cameras.length) throw new Error('Add a Camera to the scene before rendering.');
        const imageSequence = formatSelect.value === 'png-sequence';
        const mimeType = imageSequence ? '' : getAnimationRecorderMime(formatSelect.value, windowRef.MediaRecorder);
        if (!imageSequence && !mimeType) throw new Error('The selected video format is not supported by this editor.');
        const range = await getRenderRange();
        if (range.endFrame <= range.startFrame) throw new Error('No animation range found. Set a Preview Range in the Action Editor.');
        const baseResolution = getBaseResolution();
        const { width, height } = getAnimationRenderDimensions(baseResolution.width, baseResolution.height, scaleSelect.value);
        const cameraId = cameraSelect.value;
        const cameraMarkers = engine.cameraMarkers || [];
        const outputPath = resolveAnimationRenderPath(outputInput.value, root, formatSelect.value);
        if (!/^(?:[a-z]:\/|\/)/i.test(outputPath)) throw new Error('Choose an absolute output path.');
        const outputDirectory = outputPath.slice(0, outputPath.lastIndexOf('/'));
        if (imageSequence) {
            const listing = await windowRef.fetch(`/fs/list?path=${encodeURIComponent(outputDirectory)}`);
            if (!listing.ok && listing.status !== 404) {
                throw new Error(`Could not check the output folder (HTTP ${listing.status}).`);
            }
            const listedItems = listing.ok ? (await listing.json()).items : [];
            const items = Array.isArray(listedItems) ? listedItems : [];
            const existingNames = new Set(items.map((item) => String(item.name || '').toLowerCase()));
            const collisions = Array.from({ length: range.endFrame - range.startFrame + 1 }, (_, index) =>
                resolveAnimationImagePath(outputPath, root, range.startFrame + index).split('/').pop().toLowerCase()
            ).filter((name) => existingNames.has(name));
            if (collisions.length) {
                const confirmed = await windowRef.EditorModal?.confirm?.(
                    'Overwrite Image Sequence', `Replace ${collisions.length} existing PNG frame(s) in ${outputDirectory}?`, true
                );
                if (confirmed !== true) return;
            }
        } else {
            const existing = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(outputPath)}`, { method: 'HEAD' });
            if (existing.ok) {
                const confirmed = await windowRef.EditorModal?.confirm?.('Overwrite Video', `Replace ${outputPath}?`, true);
                if (confirmed !== true) return;
            } else if (existing.status !== 404) {
                throw new Error(`Could not check the output path (HTTP ${existing.status}).`);
            }
        }
        if (cancelRequested) {
            setStatus('Render cancelled.');
            return;
        }

        saveSettings();
        windowRef.uiActionEditorStopPlayback?.();
        rendering = true;
        renderButton.textContent = 'Cancel Render';
        if (imageButton) imageButton.disabled = true;
        for (const control of [cameraSelect, scaleSelect, formatSelect, outputInput, browseButton, alphaInput]) if (control) control.disabled = true;
        const previousTime = Number(windowRef.__edgeActionEditorGlobalTimeline?.time) || 0;
        let renderer = null;
        let fisheyeRenderer = null;
        let stream = null;
        let recorder = null;
        try {
            const canvas = documentRef.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const alpha = imageSequence && alphaInput?.checked === true;
            renderer = createRenderRenderer(canvas, width, height, engine, alpha);
            let track = null;
            const chunks = [];
            let finished = null;
            if (!imageSequence) {
                stream = canvas.captureStream(0);
                track = stream.getVideoTracks()[0];
                if (!track) throw new Error('Video capture could not start.');
                if (typeof track.requestFrame !== 'function') {
                    stream.getTracks().forEach((entry) => entry.stop());
                    stream = canvas.captureStream(range.fps);
                    track = stream.getVideoTracks()[0];
                    if (!track) throw new Error('Video capture could not start.');
                }
                recorder = new windowRef.MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
                finished = new Promise((resolve, reject) => {
                    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
                    recorder.onstop = resolve;
                    recorder.onerror = (event) => reject(event.error || new Error('Video encoding failed.'));
                });
                finished.catch(() => {});
                recorder.start(1000);
                await new Promise((resolve) => windowRef.setTimeout(resolve, 50));
            }
            const frameCount = range.endFrame - range.startFrame + 1;
            const beganAt = windowRef.performance.now();
            for (let index = 0; index < frameCount; index++) {
                if (cancelRequested) break;
                if (!imageSequence) {
                    const remaining = beganAt + index * 1000 / range.fps - windowRef.performance.now();
                    if (remaining > 0) await new Promise((resolve) => windowRef.setTimeout(resolve, remaining));
                }
                if (cancelRequested) break;
                const time = (range.startFrame + index) / range.fps;
                setTimelineTime(time);
                await new Promise((resolve) => windowRef.requestAnimationFrame(resolve));
                if (cancelRequested) break;
                const cameraObject = resolveCameraMarkerObject(cameraMarkers, range.startFrame + index, cameras)
                    || (cameraId
                        ? cameras.find((camera) => camera.uuid === cameraId)
                        : engine.resolveCameraGameObject?.(engine.camera, { allowTagLookup: false })
                            || engine.resolveCameraGameObject?.(engine.currentSceneInitialCamera || '', { allowTagLookup: false })
                            || cameras[0]);
                fisheyeRenderer = await drawCameraFrame(renderer, engine, cameraObject, width, height, fisheyeRenderer, alpha);
                if (imageSequence) {
                    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                    if (!blob?.size) throw new Error(`Image encoder returned an empty frame (${range.startFrame + index}).`);
                    const framePath = resolveAnimationImagePath(outputPath, root, range.startFrame + index);
                    const response = await windowRef.fetch(`/api/save_binary?path=${encodeURIComponent(framePath)}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'image/png' },
                        body: blob
                    });
                    if (!response.ok) throw new Error(`Could not save frame ${range.startFrame + index} (HTTP ${response.status}).`);
                } else {
                    track.requestFrame?.();
                }
                setStatus(`Rendering ${index + 1}/${frameCount} frames · ${Math.round((index + 1) / frameCount * 100)}%`);
            }
            if (imageSequence) {
                if (cancelRequested) {
                    setStatus('Render cancelled.');
                    return;
                }
                setStatus('');
                windowRef.showToast?.('Image sequence rendered.', 'success');
                if (normalizePath(documentRef.getElementById('browser-content')?.dataset?.currentPath) === normalizePath(outputDirectory)) {
                    windowRef.loadDirectory?.(outputDirectory);
                }
                return;
            }
            await new Promise((resolve) => windowRef.setTimeout(resolve, 1000 / range.fps));
            recorder.stop();
            await finished;
            if (cancelRequested) {
                setStatus('Render cancelled.');
                return;
            }
            const blob = new Blob(chunks, { type: mimeType });
            if (!blob.size) throw new Error('Video encoder returned an empty file.');
            setStatus('Saving video…');
            const response = await windowRef.fetch(`/api/save_binary?path=${encodeURIComponent(outputPath)}`, {
                method: 'POST',
                headers: { 'Content-Type': mimeType },
                body: blob
            });
            if (!response.ok) throw new Error(`Could not save video (HTTP ${response.status}).`);
            setStatus('');
            windowRef.showToast?.('Animation rendered.', 'success');
            const directory = outputPath.slice(0, outputPath.lastIndexOf('/'));
            if (normalizePath(documentRef.getElementById('browser-content')?.dataset?.currentPath) === normalizePath(directory)) {
                windowRef.loadDirectory?.(directory);
            }
        } finally {
            if (recorder?.state === 'recording') recorder.stop();
            stream?.getTracks().forEach((track) => track.stop());
            fisheyeRenderer?.dispose();
            renderer?.dispose();
            renderer?.forceContextLoss?.();
            setTimelineTime(previousTime);
            rendering = false;
            cancelRequested = false;
            renderButton.textContent = 'Render Animation';
            if (imageButton) imageButton.disabled = false;
            for (const control of [cameraSelect, scaleSelect, formatSelect, outputInput, browseButton, alphaInput]) if (control) control.disabled = false;
        }
    }

    async function renderImage() {
        if (rendering) return;
        const engine = getEngine();
        const root = getRoot();
        const cameras = collectCameras(engine);
        if (!engine?.scene || !root) throw new Error('Open a project and scene before rendering.');
        if (engine.isPlaying) throw new Error('Stop game playback before rendering an image.');
        if (!cameras.length) throw new Error('Add a Camera to the scene before rendering.');
        windowRef.uiActionEditorStopPlayback?.();
        const time = Number(windowRef.__edgeActionEditorGlobalTimeline?.time) || 0;
        const range = await getRenderRange();
        const frame = Math.max(0, Math.round(time * range.fps));
        const baseResolution = getBaseResolution();
        const { width, height } = getAnimationRenderDimensions(baseResolution.width, baseResolution.height, scaleSelect.value);
        const cameraId = cameraSelect.value;
        const alpha = alphaInput?.checked === true;
        const outputPath = resolveAnimationImagePath(outputInput.value, root, frame);
        const existing = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(outputPath)}`, { method: 'HEAD' });
        if (existing.ok) {
            const confirmed = await windowRef.EditorModal?.confirm?.('Overwrite Image', `Replace ${outputPath}?`, true);
            if (confirmed !== true) return;
        } else if (existing.status !== 404) {
            throw new Error(`Could not check the output path (HTTP ${existing.status}).`);
        }

        saveSettings();
        rendering = true;
        renderButton.disabled = true;
        if (imageButton) {
            imageButton.disabled = true;
            imageButton.textContent = 'Rendering Image…';
        }
        for (const control of [cameraSelect, scaleSelect, formatSelect, outputInput, browseButton, alphaInput]) if (control) control.disabled = true;
        let renderer = null;
        let fisheyeRenderer = null;
        try {
            setStatus(`Rendering frame ${frame}…`);
            setTimelineTime(time);
            await new Promise((resolve) => windowRef.requestAnimationFrame(resolve));
            const cameraObject = resolveCameraMarkerObject(engine.cameraMarkers || [], frame, cameras)
                || (cameraId
                    ? cameras.find((camera) => camera.uuid === cameraId)
                    : engine.resolveCameraGameObject?.(engine.camera, { allowTagLookup: false })
                        || engine.resolveCameraGameObject?.(engine.currentSceneInitialCamera || '', { allowTagLookup: false })
                        || cameras[0]);
            const canvas = documentRef.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            renderer = createRenderRenderer(canvas, width, height, engine, alpha);
            fisheyeRenderer = await drawCameraFrame(renderer, engine, cameraObject, width, height, fisheyeRenderer, alpha);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            if (!blob?.size) throw new Error('Image encoder returned an empty file.');
            setStatus('Saving image…');
            const response = await windowRef.fetch(`/api/save_binary?path=${encodeURIComponent(outputPath)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'image/png' },
                body: blob
            });
            if (!response.ok) throw new Error(`Could not save image (HTTP ${response.status}).`);
            setStatus('');
            windowRef.showToast?.('Image rendered.', 'success');
            const directory = outputPath.slice(0, outputPath.lastIndexOf('/'));
            if (normalizePath(documentRef.getElementById('browser-content')?.dataset?.currentPath) === normalizePath(directory)) {
                windowRef.loadDirectory?.(directory);
            }
        } finally {
            fisheyeRenderer?.dispose();
            renderer?.dispose();
            renderer?.forceContextLoss?.();
            rendering = false;
            renderButton.disabled = false;
            if (imageButton) {
                imageButton.disabled = false;
                imageButton.textContent = 'Render Image';
            }
            for (const control of [cameraSelect, scaleSelect, formatSelect, outputInput, browseButton, alphaInput]) if (control) control.disabled = false;
        }
    }

    browseButton.addEventListener('click', () => {
        if (typeof windowRef.showPicker !== 'function') return;
        const extension = formatSelect.value === 'png-sequence' ? 'png' : formatSelect.value;
        const fileName = normalizePath(outputInput.value).split('/').pop() || `Animation.${extension}`;
        windowRef.showPicker('Render Output', getRoot() || 'C:/', (selection) => {
            if (!selection?.path) return;
            const pickedPath = normalizePath(selection.path);
            const directory = /\.(?:webm|mp4|png)$/i.test(pickedPath)
                ? pickedPath.slice(0, pickedPath.lastIndexOf('/'))
                : pickedPath;
            outputInput.value = resolveAnimationRenderPath(`${directory}/${selection.fileName || fileName}`, getRoot(), formatSelect.value);
            saveSettings();
        }, [`.${extension}`], {
            confirmLabel: 'Select',
            fileName: { label: 'File Name', value: fileName, placeholder: fileName }
        });
    });
    for (const control of [cameraSelect, scaleSelect, formatSelect, outputInput, alphaInput]) {
        if (!control) continue;
        control.addEventListener('change', () => {
            if (control === formatSelect) outputInput.value = resolveAnimationRenderPath(outputInput.value, getRoot(), formatSelect.value);
            saveSettings();
            refresh();
        });
    }
    function startAnimationRender() {
        if (renderButton.disabled) return;
        if (launchPromise) {
            cancelRequested = true;
            setStatus('Stopping render…');
            return;
        }
        cancelRequested = false;
        launchPromise = renderAnimation().catch((error) => {
            console.error('[AnimationRender] Failed:', error);
            setStatus(error.message || String(error));
            windowRef.showToast?.(error.message || String(error), 'error');
        }).finally(() => {
            launchPromise = null;
            cancelRequested = false;
            renderButton.textContent = 'Render Animation';
        });
    }
    function startImageRender() {
        if (imageButton?.disabled || launchPromise) return;
        launchPromise = renderImage().catch((error) => {
            console.error('[ImageRender] Failed:', error);
            setStatus(error.message || String(error));
            windowRef.showToast?.(error.message || String(error), 'error');
        }).finally(() => { launchPromise = null; });
    }
    renderButton.addEventListener('click', startAnimationRender);
    imageButton?.addEventListener('click', startImageRender);
    windowRef.addEventListener?.('keydown', (event) => {
        if (event.key !== 'F9' && event.key !== 'F10') return;
        if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
        const target = event.target;
        if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'F9') startImageRender();
        else startAnimationRender();
    });
    windowRef.refreshAnimationRenderMenu = refresh;
    windowRef.uiAnimationRenderGetSelectedCameraId = () => cameraSelect.value;
    return { refresh, renderAnimation, renderImage };
}
