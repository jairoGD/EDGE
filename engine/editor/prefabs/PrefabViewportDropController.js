import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { createMaterialShaderGraphFromTexturePaths } from '../../shared/MaterialShaderGraph.js?v=82';

export function createPrefabViewportDropController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__prefabViewportDropController) return windowRef.__prefabViewportDropController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getViewportContainer = () => {
        if (typeof options.getViewportContainer === 'function') return options.getViewportContainer();
        return documentRef.getElementById(options.viewportContainerId || 'panel-viewport-container');
    };
    const createPrefabProxy = (path, position) => {
        if (typeof options.uiCreatePrefabProxy === 'function') {
            options.uiCreatePrefabProxy(path, position);
            return;
        }
        if (typeof windowRef.uiCreatePrefabProxy === 'function') windowRef.uiCreatePrefabProxy(path, position);
    };
    const createGameObjectFromModel = (path, position) => {
        if (typeof options.uiCreateGameObjectFromModel === 'function') {
            return options.uiCreateGameObjectFromModel(path, position);
        }
        if (typeof windowRef.uiCreateGameObjectFromModel === 'function') {
            return windowRef.uiCreateGameObjectFromModel(path, position);
        }
        return null;
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    const TEXTURE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tga', 'svg', 'avif']);

    function normalizePath(value) {
        return String(value || '').replace(/\\/g, '/');
    }

    function shouldMinifyJsonAsset(path) {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.mat');
    }

    function getFileExtension(pathValue) {
        const normalized = normalizePath(pathValue);
        if (!normalized || !normalized.includes('.')) return '';
        return normalized.split('.').pop().toLowerCase();
    }

    function getFileBaseName(pathValue) {
        const normalized = normalizePath(pathValue);
        const fileName = normalized.split('/').pop() || 'New Material';
        const dotIndex = fileName.lastIndexOf('.');
        const base = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
        return base.trim() || 'New Material';
    }

    function getPrimaryDraggedPath(dataTransfer = null) {
        const fromTransfer = normalizePath(
            (dataTransfer && typeof dataTransfer.getData === 'function'
                ? dataTransfer.getData('text/plain')
                : '') || ''
        );
        if (fromTransfer) return fromTransfer;

        const fromState = Array.isArray(windowRef.__assetDragPaths) && windowRef.__assetDragPaths.length > 0
            ? normalizePath(windowRef.__assetDragPaths[0])
            : '';
        return fromState;
    }

    function isEventInsideViewport(event) {
        const viewportContainer = getViewportContainer();
        if (!viewportContainer || !event) return false;
        const target = event.target;
        return viewportContainer === target || viewportContainer.contains(target);
    }

    function getProjectRootPath() {
        const fromWindow = normalizePath(windowRef.projectRoot || '');
        if (fromWindow) return fromWindow;
        const engine = getEngine();
        return engine && engine.projectRoot ? normalizePath(engine.projectRoot) : '';
    }

    function toRelativeAssetPath(pathValue) {
        const normalized = normalizePath(pathValue);
        if (!normalized) return normalized;

        if (typeof windowRef.relativizePath === 'function') {
            const relative = normalizePath(windowRef.relativizePath(normalized));
            if (relative) return relative;
        }

        const projectRoot = getProjectRootPath();
        if (projectRoot && normalized.toLowerCase().startsWith(projectRoot.toLowerCase() + '/')) {
            return normalized.slice(projectRoot.length + 1);
        }
        return normalized;
    }

    async function ensureDirectoryExists(pathValue) {
        const normalizedPath = normalizePath(pathValue);
        if (!normalizedPath) return false;
        try {
            const response = await windowRef.fetch('/api/create_folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: normalizedPath })
            });
            return response.ok || response.status === 409;
        } catch (_error) {
            return false;
        }
    }

    async function allocateUniqueMaterialPath(materialsDirectory, desiredBaseName) {
        const normalizedDir = normalizePath(materialsDirectory);
        const baseName = String(desiredBaseName || 'New Material').trim() || 'New Material';

        const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(normalizedDir));
        if (!response.ok) {
            throw new Error(`Failed to list materials folder (HTTP ${response.status}).`);
        }

        const payload = await response.json();
        const existingNames = new Set(
            Array.isArray(payload && payload.items)
                ? payload.items.map((item) => String(item && item.name ? item.name : '').toLowerCase())
                : []
        );

        const plainCandidate = `${baseName}.mat`;
        if (!existingNames.has(plainCandidate.toLowerCase())) {
            return normalizePath(`${normalizedDir}/${plainCandidate}`);
        }

        for (let index = 1; index < 10000; index += 1) {
            const numberedCandidate = `${baseName} ${String(index).padStart(3, '0')}.mat`;
            if (!existingNames.has(numberedCandidate.toLowerCase())) {
                return normalizePath(`${normalizedDir}/${numberedCandidate}`);
            }
        }

        throw new Error('Could not allocate a unique material name.');
    }

    function resolveGameObjectFromNode(nodeRef) {
        let node = nodeRef || null;
        while (node) {
            if (node.userData && node.userData.gameObject) return node.userData.gameObject;
            node = node.parent || null;
        }
        return null;
    }

    function resolveMaterialArrayIndexFromHit(hit, meshNode) {
        if (hit && hit.face && Number.isInteger(hit.face.materialIndex)) {
            return Math.max(0, hit.face.materialIndex);
        }

        if (!hit || !Number.isInteger(hit.faceIndex) || !meshNode || !meshNode.geometry || !Array.isArray(meshNode.geometry.groups)) {
            return 0;
        }

        const indexStart = hit.faceIndex * 3;
        const group = meshNode.geometry.groups.find((entry) => {
            const start = Number(entry && entry.start);
            const count = Number(entry && entry.count);
            if (!Number.isFinite(start) || !Number.isFinite(count)) return false;
            return indexStart >= start && indexStart < (start + count);
        });
        if (group && Number.isInteger(group.materialIndex)) return Math.max(0, group.materialIndex);
        return 0;
    }

    function resolveSlotIndexFromHit(gameObject, hit, meshNode) {
        if (!gameObject) return 0;

        const materialArrayIndex = resolveMaterialArrayIndexFromHit(hit, meshNode);
        const slotMap = meshNode && meshNode.userData && Array.isArray(meshNode.userData.__EDGESlotMap)
            ? meshNode.userData.__EDGESlotMap
            : null;
        if (slotMap && Number.isInteger(slotMap[materialArrayIndex])) {
            return Math.max(0, slotMap[materialArrayIndex]);
        }

        if (Array.isArray(meshNode && meshNode.material)) {
            const materials = meshNode.material;
            const clampedMaterialIndex = Math.min(Math.max(materialArrayIndex, 0), materials.length - 1);
            const slotNames = Array.isArray(gameObject.materialSlotNames) ? gameObject.materialSlotNames : [];
            const materialName = materials[clampedMaterialIndex] && materials[clampedMaterialIndex].name
                ? materials[clampedMaterialIndex].name
                : 'DefaultMaterial';
            const mappedByName = slotNames.indexOf(materialName);
            if (mappedByName >= 0) return mappedByName;
            if (Array.isArray(gameObject.materialSlots) && gameObject.materialSlots.length === materials.length) {
                return clampedMaterialIndex;
            }
            return clampedMaterialIndex;
        }

        return 0;
    }

    function isEditableMaterialDropTarget(gameObject) {
        if (!gameObject || typeof gameObject !== 'object') return false;
        // Guardrail: texture/material drag-drop in viewport must affect only regular GameObjects.
        return String(gameObject.type || '') === 'GameObject';
    }

    function findMaterialDropTarget(event, viewportContainer) {
        const engine = getEngine();
        if (!engine || !engine.camera || !engine.scene || !viewportContainer) return null;

        const rect = viewportContainer.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREERef.Raycaster();
        raycaster.setFromCamera({ x, y }, engine.getEditorViewportCamera?.() || engine.camera);
        const intersections = raycaster.intersectObject(engine.scene, true);

        for (let index = 0; index < intersections.length; index += 1) {
            const hit = intersections[index];
            const meshNode = hit && hit.object && hit.object.isMesh ? hit.object : null;
            if (!meshNode || !meshNode.material) continue;
            if (meshNode.userData && (meshNode.userData.isHelper || meshNode.userData._sceneSystemVisual === true)) continue;

            const gameObject = resolveGameObjectFromNode(meshNode);
            if (!gameObject || !gameObject.mesh) continue;
            if (gameObject.editorUnpickable || gameObject._editorViewportSuppressed === true) continue;
            if (!isEditableMaterialDropTarget(gameObject)) continue;

            const slotIndex = resolveSlotIndexFromHit(gameObject, hit, meshNode);
            return { gameObject, slotIndex };
        }

        return null;
    }

    async function createTextureMaterialAsset(texturePath) {
        const engine = getEngine();
        const projectRoot = getProjectRootPath();
        if (!engine || !projectRoot) throw new Error('Project is not loaded.');

        const normalizedTexturePath = normalizePath(texturePath);
        const textureAssetPath = toRelativeAssetPath(normalizedTexturePath);
        const desiredMaterialName = getFileBaseName(normalizedTexturePath)
            .replace(/[\\/:*?"<>|]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim() || 'New Material';

        const materialsDirectory = normalizePath(`${projectRoot}/materials`);
        const hasMaterialsDirectory = await ensureDirectoryExists(materialsDirectory);
        if (!hasMaterialsDirectory) throw new Error('Could not access materials folder.');

        const materialAbsolutePath = await allocateUniqueMaterialPath(materialsDirectory, desiredMaterialName);
        const materialAssetPath = toRelativeAssetPath(materialAbsolutePath);
        const shaderGraph = createMaterialShaderGraphFromTexturePaths(
            { map: textureAssetPath },
            { roughness: 0.5, metalness: 0, alpha: 1 }
        );

        const materialPayload = {
            metadata: { version: 4.5, type: 'Material', generator: 'Material.toJSON' },
            uuid: THREERef.MathUtils.generateUUID(),
            name: desiredMaterialName,
            type: 'MeshStandardMaterial',
            color: 16777215,
            roughness: 0.5,
            metalness: 0,
            emissive: 0,
            side: 0,
            map: textureAssetPath,
            renderPriority: 0,
            userData: {
                standardTexturePaths: {
                    map: textureAssetPath
                },
                shaderGraph
            }
        };

        const saveResponse = await windowRef.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                path: materialAbsolutePath,
                content: shouldMinifyJsonAsset(materialAbsolutePath)
                    ? JSON.stringify(materialPayload)
                    : JSON.stringify(materialPayload, null, 2)
            })
        });
        if (!saveResponse.ok) {
            const message = await saveResponse.text().catch(() => '');
            throw new Error(message || `Failed to save material (HTTP ${saveResponse.status}).`);
        }

        return {
            materialAbsolutePath,
            materialAssetPath,
            materialFileName: materialAbsolutePath.split('/').pop() || 'material.mat'
        };
    }

    async function applyTextureDropToObject(texturePath, event, viewportContainer) {
        const target = findMaterialDropTarget(event, viewportContainer);
        if (!target) {
            showToast('Drop a texture directly on a mesh in the 3D view.', 'warning');
            return;
        }

        const createdMaterial = await createTextureMaterialAsset(texturePath);
        const slotMaterialPath = createdMaterial.materialAssetPath || createdMaterial.materialAbsolutePath;

        if (typeof windowRef.uiSetMaterialSlot !== 'function') {
            throw new Error('Material slot setter is unavailable.');
        }
        await windowRef.uiSetMaterialSlot(target.gameObject.uuid, target.slotIndex, slotMaterialPath);
        target.gameObject.activeMaterialSlotIndex = target.slotIndex;

        if (typeof windowRef.selectGameObject === 'function') {
            windowRef.selectGameObject(target.gameObject.uuid);
        }
        if (typeof windowRef.refreshInspector === 'function') {
            windowRef.refreshInspector();
        }
        if (typeof windowRef.refreshAssetSidebar === 'function') {
            windowRef.refreshAssetSidebar();
        }

        showToast(`Material "${createdMaterial.materialFileName}" applied to slot ${target.slotIndex}.`, 'success');
    }

    async function applyMaterialDropToObject(materialPath, event, viewportContainer) {
        const target = findMaterialDropTarget(event, viewportContainer);
        if (!target) {
            showToast('Drop a material directly on a mesh in the 3D view.', 'warning');
            return;
        }

        const normalizedMaterialPath = normalizePath(materialPath);
        const slotMaterialPath = toRelativeAssetPath(normalizedMaterialPath);
        if (!slotMaterialPath || getFileExtension(slotMaterialPath) !== 'mat') {
            throw new Error('Dropped asset is not a valid material (.mat).');
        }

        if (typeof windowRef.uiSetMaterialSlot !== 'function') {
            throw new Error('Material slot setter is unavailable.');
        }

        await windowRef.uiSetMaterialSlot(target.gameObject.uuid, target.slotIndex, slotMaterialPath);
        target.gameObject.activeMaterialSlotIndex = target.slotIndex;

        if (typeof windowRef.selectGameObject === 'function') {
            windowRef.selectGameObject(target.gameObject.uuid);
        }
        if (typeof windowRef.refreshInspector === 'function') {
            windowRef.refreshInspector();
        }

        const materialName = normalizedMaterialPath.split('/').pop() || 'material.mat';
        showToast(`Material "${materialName}" applied to slot ${target.slotIndex}.`, 'success');
    }

    function handleDragOver(event) {
        const dataTransfer = event && event.dataTransfer;
        if (!dataTransfer || !dataTransfer.types) return;
        if (!isEventInsideViewport(event)) return;

        const dragPath = getPrimaryDraggedPath(dataTransfer);
        const ext = getFileExtension(dragPath);
        if (ext !== 'prefab' && ext !== 'model' && ext !== 'mat' && !TEXTURE_EXTENSIONS.has(ext)) return;

        event.preventDefault();
        // Asset Browser drags currently use effectAllowed="move".
        // Using "move" keeps the cursor valid while still allowing us to perform copy-like behavior internally.
        dataTransfer.dropEffect = 'move';
    }

    async function handleDrop(event) {
        const dataTransfer = event && event.dataTransfer;
        if (!dataTransfer) return;

        const data = getPrimaryDraggedPath(dataTransfer);
        const isPrefabDrop = !!data && data.toLowerCase().endsWith('.prefab');
        const isModelDrop = !!data && data.toLowerCase().endsWith('.model');
        const isTextureDrop = !!data && TEXTURE_EXTENSIONS.has(getFileExtension(data));
        const isMaterialDrop = !!data && getFileExtension(data) === 'mat';
        if (!isPrefabDrop && !isModelDrop && !isTextureDrop && !isMaterialDrop) return;

        event.preventDefault();

        const viewportContainer = getViewportContainer();
        if (!viewportContainer) return;
        if (!isEventInsideViewport(event)) return;

        if (isTextureDrop) {
            try {
                await applyTextureDropToObject(data, event, viewportContainer);
            } catch (error) {
                console.error('Texture drop to viewport failed:', error);
                showToast(`Failed to apply dropped texture: ${error}`, 'error');
            }
            return;
        }

        if (isMaterialDrop) {
            try {
                await applyMaterialDropToObject(data, event, viewportContainer);
            } catch (error) {
                console.error('Material drop to viewport failed:', error);
                showToast(`Failed to apply dropped material: ${error}`, 'error');
            }
            return;
        }

        const engine = getEngine();
        if (!engine || !engine.camera) return;

        const rect = viewportContainer.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREERef.Raycaster();
        raycaster.setFromCamera({ x, y }, engine.getEditorViewportCamera?.() || engine.camera);

        const plane = new THREERef.Plane(new THREERef.Vector3(0, 1, 0), 0);
        const targetPos = new THREERef.Vector3();
        if (raycaster.ray.intersectPlane(plane, targetPos)) {
            if (isPrefabDrop) createPrefabProxy(data, targetPos);
            else await Promise.resolve(createGameObjectFromModel(data, targetPos));
            return;
        }

        if (isPrefabDrop) createPrefabProxy(data, new THREERef.Vector3(0, 0, 0));
        else await Promise.resolve(createGameObjectFromModel(data, new THREERef.Vector3(0, 0, 0)));
    }

    function install() {
        windowRef.addEventListener('dragover', handleDragOver);
        windowRef.addEventListener('drop', handleDrop);
        return controller;
    }

    function dispose() {
        windowRef.removeEventListener('dragover', handleDragOver);
        windowRef.removeEventListener('drop', handleDrop);
    }

    const controller = {
        handleDragOver,
        handleDrop,
        install,
        dispose
    };

    controller.install();
    windowRef.__prefabViewportDropController = controller;
    setEditorContextValue('prefabViewportDropController', controller);
    return controller;
}


