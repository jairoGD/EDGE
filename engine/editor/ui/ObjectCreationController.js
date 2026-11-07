import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createObjectCreationController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__objectCreationController) return windowRef.__objectCreationController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getSelectedObjectUUID = () => (
        typeof options.getSelectedObjectUUID === 'function'
            ? options.getSelectedObjectUUID()
            : windowRef.selectedObjectUUID
    );
    const getSingleSelectedUUID = () => (
        typeof options.getSingleSelectedUUID === 'function'
            ? options.getSingleSelectedUUID()
            : (typeof windowRef.getSingleSelectedUUID === 'function' ? windowRef.getSingleSelectedUUID() : null)
    );
    const getEditorModal = () => (
        typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal
    );
    const relativizePath = (...args) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(...args);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(...args);
        return args[0];
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };
    const refreshAssetSidebar = (...args) => {
        if (typeof options.refreshAssetSidebar === 'function') return options.refreshAssetSidebar(...args);
        if (typeof windowRef.refreshAssetSidebar === 'function') return windowRef.refreshAssetSidebar(...args);
        return undefined;
    };
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const getProjectRoot = () => (
        typeof options.getProjectRoot === 'function'
            ? options.getProjectRoot()
            : (windowRef.projectRoot || getEngine()?.projectRoot || '')
    );

    const CreateObjectCommandRef = options.CreateObjectCommand || windowRef.CreateObjectCommand;
    const OBJECT_TYPE_LABELS = Object.freeze({
        Text3D: '3D Text',
        SpriteObj: 'Sprite object',
        Terrain: 'Terrain',
        LightProbeGrid: 'Light Probe Grid',
        TrailRenderer: 'Trail Renderer'
    });

    async function uiAddGameObject(type = 'GameObject') {
        const engine = getEngine();
        const history = getHistory();
        const editorModal = getEditorModal();
        if (!engine || !history || !editorModal || !CreateObjectCommandRef) return;

        const label = OBJECT_TYPE_LABELS[type] || type;
        const name = await editorModal.prompt(`${label} Name:`, `New ${label}`);
        if (!name) return;

        if (type === 'Terrain' && typeof engine.hasSceneTerrain === 'function' && engine.hasSceneTerrain()) {
            try {
                const fetchRef = typeof windowRef.fetch === 'function' ? windowRef.fetch.bind(windowRef) : globalThis.fetch;
                const assetPath = await engine.createTerrainAssetOnly(name, getProjectRoot(), fetchRef);
                const browserElement = windowRef.document?.getElementById?.('browser-content');
                const currentBrowserPath = browserElement?.dataset?.currentPath || '';
                if (currentBrowserPath) await Promise.resolve(loadDirectory(currentBrowserPath));
                await Promise.resolve(refreshAssetSidebar());
                showToast(`Terrain asset created at ${assetPath}. This scene already has a Terrain.`, 'success');
            } catch (error) {
                showToast(`Could not create Terrain asset: ${error?.message || error}`, 'error');
            }
            return;
        }

        const cmd = new CreateObjectCommandRef(engine, name, type);
        const parentUUID = getSelectedObjectUUID();
        if (parentUUID) cmd.parentUUID = parentUUID;
        if (type === 'Terrain') windowRef.inspectorTab = 'data';
        history.execute(cmd);
    }

    async function uiAddPrimitive(primitive) {
        const engine = getEngine();
        const history = getHistory();
        const editorModal = getEditorModal();
        if (!engine || !history || !editorModal || !CreateObjectCommandRef) return;

        const name = await editorModal.prompt(`${primitive} Name:`, `New ${primitive}`);
        if (!name) return;

        const path = `engine/editor/basicGeometry/${primitive}.model`;
        const cmd = new CreateObjectCommandRef(engine, name, 'GameObject', path);
        const parentUUID = getSelectedObjectUUID();
        if (parentUUID) cmd.parentUUID = parentUUID;
        history.execute(cmd);
    }

    async function isTerrainModelAsset(modelPath, relativePath) {
        if (String(modelPath || '').toLowerCase().endsWith('.terrain.model')) return true;
        if (typeof windowRef.fetch !== 'function') return false;

        const engine = getEngine();
        const readablePath = engine && typeof engine.absolutizePath === 'function'
            ? engine.absolutizePath(relativePath)
            : modelPath;
        try {
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(readablePath), {
                cache: 'no-store'
            });
            if (!response.ok) return false;
            const asset = JSON.parse(await response.text());
            return asset?.metadata?.type === 'EDGEVoxelTerrain';
        } catch (_error) {
            return false;
        }
    }

    async function uiCreateGameObjectFromModel(modelPath, position = null) {
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !CreateObjectCommandRef || !modelPath) return null;

        const normalizedPath = String(modelPath).replace(/\\/g, '/');
        const relativePath = relativizePath(normalizedPath) || normalizedPath;
        const fileName = normalizedPath.split('/').pop() || 'Model';
        const isTerrainAsset = await isTerrainModelAsset(normalizedPath, relativePath);
        const objectName = fileName.replace(/\.terrain\.model$/i, '').replace(/\.model$/i, '') || 'Model';
        const initialPosition = position && typeof position === 'object'
            ? {
                x: Number(position.x) || 0,
                y: Number(position.y) || 0,
                z: Number(position.z) || 0
            }
            : null;

        if (isTerrainAsset && typeof engine.hasSceneTerrain === 'function' && engine.hasSceneTerrain()) {
            showToast('This scene already has a Terrain. Delete it before adding another terrain asset.', 'warning');
            return null;
        }

        const cmd = new CreateObjectCommandRef(
            engine,
            objectName,
            isTerrainAsset ? 'Terrain' : 'GameObject',
            relativePath,
            isTerrainAsset ? null : initialPosition
        );
        history.execute(cmd);
        if (cmd.pendingOperation) await cmd.pendingOperation;
        return cmd.createdObjectUUID || null;
    }

    function focusOnSelected() {
        const engine = getEngine();
        if (!engine) return;

        const singleSelected = getSingleSelectedUUID();
        if (!singleSelected) return;

        const go = engine.gameObjects && engine.gameObjects.find((g) => g.uuid === singleSelected);
        if (!go || !go.mesh || !engine.editorCamera) return;

        const box = new THREERef.Box3().setFromObject(go.mesh);
        const center = box.getCenter(new THREERef.Vector3());
        const size = box.getSize(new THREERef.Vector3());

        const maxDim = Math.max(size.x, size.y, size.z);
        const distance = maxDim * 2.5;
        const cameraOffset = new THREERef.Vector3(0, 0, distance);
        cameraOffset.applyQuaternion(engine.editorCamera.quaternion);

        engine.editorCamera.position.copy(center).add(cameraOffset);
        engine.editorCamera.lookAt(center);
        if (typeof engine.editorCamera.updateProjectionMatrix === 'function') {
            engine.editorCamera.updateProjectionMatrix();
        }
    }

    const controller = {
        uiAddGameObject,
        uiAddPrimitive,
        uiCreateGameObjectFromModel,
        focusOnSelected,
        installGlobals() {
            windowRef.uiAddGameObject = uiAddGameObject;
            windowRef.uiAddPrimitive = uiAddPrimitive;
            windowRef.uiCreateGameObjectFromModel = uiCreateGameObjectFromModel;
            windowRef.focusOnSelected = focusOnSelected;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__objectCreationController = controller;
    setEditorContextValue('objectCreationController', controller);
    return controller;
}
