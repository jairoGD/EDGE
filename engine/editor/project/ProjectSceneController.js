import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createProjectSceneController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__projectSceneController) return windowRef.__projectSceneController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    function sanitizeFsPath(value) {
        let normalized = String(value || '').trim();
        if (!normalized) return '';
        normalized = normalized.replace(/^\\\\\?\\/, '');
        normalized = normalized.replace(/^\/\/\?\//, '');
        normalized = normalized.replace(/\\/g, '/');
        normalized = normalized.replace(/^\/+([A-Za-z]:\/)/, '$1');
        normalized = normalized.replace(/\/+/g, '/');
        if (/^[A-Za-z]:\/$/.test(normalized)) return normalized;
        return normalized.replace(/\/+$/g, '');
    }
    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return sanitizeFsPath(options.normalizePath(...args));
        if (typeof windowRef.normalizePath === 'function') return sanitizeFsPath(windowRef.normalizePath(...args));
        return sanitizeFsPath(args[0]);
    };
    const getGameControllerData = () => (typeof options.getGameControllerData === 'function' ? options.getGameControllerData() : (windowRef.gcData || {}));
    const setCurrentSceneName = (...args) => {
        if (typeof options.setCurrentSceneName === 'function') return options.setCurrentSceneName(...args);
        if (typeof windowRef.setCurrentSceneName === 'function') return windowRef.setCurrentSceneName(...args);
        return undefined;
    };
    const getCurrentSceneName = (...args) => {
        if (typeof options.getCurrentSceneName === 'function') return options.getCurrentSceneName(...args);
        if (typeof windowRef.getCurrentSceneName === 'function') return windowRef.getCurrentSceneName(...args);
        return 'Untitled';
    };
    const markSceneClean = (...args) => {
        if (typeof options.markSceneClean === 'function') return options.markSceneClean(...args);
        if (typeof windowRef.markSceneClean === 'function') return windowRef.markSceneClean(...args);
        return undefined;
    };
    const markSceneDirty = (...args) => {
        if (typeof options.markSceneDirty === 'function') return options.markSceneDirty(...args);
        if (typeof windowRef.markSceneDirty === 'function') return windowRef.markSceneDirty(...args);
        return undefined;
    };
    const updateTitle = (...args) => {
        if (typeof options.updateTitle === 'function') return options.updateTitle(...args);
        if (typeof windowRef.updateTitle === 'function') return windowRef.updateTitle(...args);
        return undefined;
    };
    const refreshOutliner = (...args) => {
        if (typeof options.refreshOutliner === 'function') return options.refreshOutliner(...args);
        if (typeof windowRef.refreshOutliner === 'function') return windowRef.refreshOutliner(...args);
        return undefined;
    };
    const refreshInspector = (...args) => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector(...args);
        return undefined;
    };
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    function isAbsoluteFsPath(pathValue) {
        const normalized = normalizePath(pathValue || '');
        return /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//') || normalized.startsWith('/');
    }

    function resolveScenePath(pathValue) {
        const normalizedTarget = normalizePath(pathValue || '');
        const normalizedRoot = normalizePath(getProjectRoot());
        if (!normalizedTarget) return { target: '', root: normalizedRoot, allowed: false };

        const isAbsolute = isAbsoluteFsPath(normalizedTarget);
        const absoluteTarget = isAbsolute
            ? normalizedTarget
            : normalizePath(`${normalizedRoot}/${normalizedTarget.replace(/^\/+/, '')}`);
        const allowed = isAbsolute || !/(^|\/)\.\.(\/|$)/.test(normalizedTarget);

        return { target: absoluteTarget, root: normalizedRoot, allowed };
    }

    function getCamerasInScene() {
        const engine = getEngine();
        if (!engine || !engine.gameObjects) return [];
        return (engine.getAllGameObjects?.() || engine.gameObjects).filter((go) => go.type === 'Camera');
    }

    function resetEditorCameraToWorldCenter(engine) {
        if (!engine || !engine.editorCamera || !engine.camera) return;

        const editorCamera = engine.editorCamera;
        const fallbackTarget = engine.camera.position.clone();
        fallbackTarget.set(0, 0, 0);

        const fallbackPosition = engine.camera.position.clone();
        fallbackPosition.set(0, 0.5, 1);

        const offset = fallbackPosition.clone().sub(fallbackTarget);

        editorCamera.enableSmoothing = false;
        editorCamera.target.copy(fallbackTarget);
        editorCamera.targetEnd.copy(fallbackTarget);
        editorCamera.spherical.setFromVector3(offset);
        editorCamera.sphericalEnd.copy(editorCamera.spherical);
        editorCamera.update();
    }

    function alignEditorCameraToActiveSceneCamera(sceneData) {
        const engine = getEngine();
        if (!engine || !engine.editorCamera || !engine.camera) return;

        const cameraName = String((sceneData && sceneData.initialCamera) || windowRef.currentSceneInitialCamera || '').trim();
        if (!cameraName) {
            resetEditorCameraToWorldCenter(engine);
            return;
        }

        const activeCamera = engine.resolveCameraGameObject?.(cameraName, { allowTagLookup: false });

        if (!activeCamera || !activeCamera.cameraComponent || !activeCamera.mesh) {
            resetEditorCameraToWorldCenter(engine);
            return;
        }

        activeCamera.mesh.updateMatrixWorld(true);

        const Vector3Class = engine.camera.position.constructor;
        const QuaternionClass = engine.camera.quaternion.constructor;

        const sceneCamPos = activeCamera.mesh.getWorldPosition(engine.camera.position.clone());
        const sceneCamQuat = activeCamera.mesh.getWorldQuaternion(engine.camera.quaternion.clone());
        const flipQuat = new QuaternionClass().setFromAxisAngle(new Vector3Class(0, 1, 0), Math.PI);
        sceneCamQuat.multiply(flipQuat);

        const forward = new Vector3Class(0, 0, -1).applyQuaternion(sceneCamQuat);
        if (!Number.isFinite(forward.x) || !Number.isFinite(forward.y) || !Number.isFinite(forward.z) || forward.lengthSq() < 1e-8) {
            forward.set(0, 0, -1);
        } else {
            forward.normalize();
        }

        const viewDistance = 10;
        const target = sceneCamPos.clone().add(forward.multiplyScalar(viewDistance));
        const offset = sceneCamPos.clone().sub(target);

        engine.editorCamera.enableSmoothing = false;
        engine.editorCamera.target.copy(target);
        engine.editorCamera.targetEnd.copy(target);
        engine.editorCamera.spherical.setFromVector3(offset);
        engine.editorCamera.sphericalEnd.copy(engine.editorCamera.spherical);
        engine.editorCamera.update();
    }

    async function loadScene(path) {
        const engine = getEngine();
        if (!engine) return;

        const resolved = resolveScenePath(path);
        if (!resolved.allowed || !resolved.target) {
            console.error('Security Violation: Attempted to load scene outside project root.', {
                requestedPath: path,
                normalizedRequestedPath: normalizePath(path),
                projectRoot: getProjectRoot(),
                normalizedProjectRoot: normalizePath(getProjectRoot()),
                resolvedTarget: resolved.target,
                allowed: resolved.allowed
            });
            alertUser('Access Denied: You cannot load files outside the project folder.');
            return;
        }

        try {
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(resolved.target));
            if (res.ok) {
                const content = await res.text();
                const json = JSON.parse(content);

                if (windowRef.isPilotingCamera) windowRef.togglePilotCamera?.(false);
                // Store initial camera if present
                windowRef.currentSceneInitialCamera = json.initialCamera || '';

                // Update scene identity before load so auto-save knows the correct target path.
                const normPath = normalizePath(resolved.target);
                const filename = normPath.split('/').pop().replace('.scene', '');
                setCurrentSceneName(filename, { updateTitle: false });
                windowRef.currentScenePath = normPath;
                console.log('Scene Loading:', resolved.target, 'Name:', getCurrentSceneName(), 'Path:', windowRef.currentScenePath);

                // Clear and load
                await engine.fromJSON(json);
                alignEditorCameraToActiveSceneCamera(json);

                // Apply mipmap setting after scene load (textures are re-created by fromJSON).
                const gcData = getGameControllerData();
                if (gcData && engine.applyMipmapSetting) {
                    const mip = gcData.useMipmaps !== undefined ? gcData.useMipmaps : true;
                    setTimeout(() => engine.applyMipmapSetting(mip), 500);
                }

                markSceneClean();
                updateTitle();
                refreshOutliner();
                refreshInspector();
            } else {
                console.warn('Could not find scene file:', path);
            }
        } catch (error) {
            console.error('Failed to load scene:', error);
        }
    }

    async function updateSceneInitialCamera(scenePath, cameraName) {
        const engine = getEngine();
        if (!scenePath || !engine) return;

        try {
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(scenePath));
            if (!res.ok) {
                console.error('Could not read scene file:', scenePath, res.status);
                return;
            }

            const content = await res.text();
            const sceneData = JSON.parse(content);
            sceneData.initialCamera = cameraName;

            const saveRes = await windowRef.fetch('/api/save', {
                method: 'POST',
                body: JSON.stringify({
                    path: scenePath,
                    content: JSON.stringify(sceneData, null, 2)
                })
            });

            if (!saveRes.ok) {
                console.error('Save failed:', saveRes.status);
                return;
            }

            if (windowRef.currentSceneInitialCamera === cameraName) engine.currentSceneInitialCamera = cameraName;
            markSceneDirty();
        } catch (error) {
            console.error('Error updating initial camera:', error);
        }
    }

    async function uiAddScene(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Scene Name (e.g. MyLevel):', 'NewScene')
            : null;
        if (!name) return;

        const filename = name.endsWith('.scene') ? name : name + '.scene';
        const parentPath = targetDir || projectRoot;
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;
        const defaultScene = { metadata: { type: 'EDGEScene', version: 1.0 }, objects: [] };

        try {
            await windowRef.fetch('/api/save', {
                method: 'POST',
                body: JSON.stringify({
                    path: fullPath,
                    content: JSON.stringify(defaultScene, null, 2)
                })
            });

            showToast('Scene Created!');
            loadDirectory(parentPath);
            await loadScene(fullPath);
        } catch (error) {
            alertUser('Error creating scene: ' + error);
        }
    }

    const controller = {
        getCamerasInScene,
        loadScene,
        updateSceneInitialCamera,
        uiAddScene,
        installGlobals() {
            windowRef.getCamerasInScene = getCamerasInScene;
            windowRef.loadScene = loadScene;
            windowRef.uiLoadScene = loadScene;
            windowRef.updateSceneInitialCamera = updateSceneInitialCamera;
            windowRef.uiAddScene = uiAddScene;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectSceneController = controller;
    setEditorContextValue('projectSceneController', controller);
    return controller;
}








