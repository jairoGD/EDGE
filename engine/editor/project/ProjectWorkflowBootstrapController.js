import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { bakeTerrainAssetsInBuildProject } from './TerrainBuildBakeController.js?v=1';

export function createProjectWorkflowBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__projectWorkflowBootstrapController) return windowRef.__projectWorkflowBootstrapController;

    const createProjectSceneControllerRef = options.createProjectSceneController || null;
    const createProjectAssetCreationControllerRef = options.createProjectAssetCreationController || null;
    const createProjectImportControllerRef = options.createProjectImportController || null;
    const createGameControllerUIControllerRef = options.createGameControllerUIController || null;
    const createGameControllerDataControllerRef = options.createGameControllerDataController || null;
    const createProjectManagerControllerRef = options.createProjectManagerController || null;
    const createProjectLifecycleControllerRef = options.createProjectLifecycleController || null;
    const createProjectSaveControllerRef = options.createProjectSaveController || null;
    const createProjectPlayControllerRef = options.createProjectPlayController || null;

    if (!createProjectSceneControllerRef
        || !createProjectAssetCreationControllerRef
        || !createProjectImportControllerRef
        || !createGameControllerUIControllerRef
        || !createGameControllerDataControllerRef
        || !createProjectManagerControllerRef
        || !createProjectLifecycleControllerRef
        || !createProjectSaveControllerRef
        || !createProjectPlayControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;
    const FBXLoader = options.FBXLoader || globalThis.FBXLoader;
    const GLTFLoader = options.GLTFLoader || globalThis.GLTFLoader;

    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const setCurrentSceneName = (...args) => (typeof options.setCurrentSceneName === 'function' ? options.setCurrentSceneName(...args) : undefined);
    const getCurrentSceneName = (...args) => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName(...args) : 'Untitled');
    const markSceneClean = () => (typeof options.markSceneClean === 'function' ? options.markSceneClean() : undefined);
    const markSceneDirty = () => (typeof options.markSceneDirty === 'function' ? options.markSceneDirty() : undefined);
    const updateTitle = () => (typeof options.updateTitle === 'function' ? options.updateTitle() : undefined);
    const refreshOutliner = () => (typeof options.refreshOutliner === 'function' ? options.refreshOutliner() : undefined);
    const refreshInspector = () => (typeof options.refreshInspector === 'function' ? options.refreshInspector() : undefined);
    const loadDirectory = (...args) => (typeof options.loadDirectory === 'function' ? options.loadDirectory(...args) : undefined);
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : undefined);
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };

    const projectSceneController = createProjectSceneControllerRef({
        windowRef: windowRef,
        getEngine: () => windowRef.engineRef,
        getProjectRoot: () => windowRef.projectRoot || '',
        normalizePath: (...args) => normalizePath(...args),
        getGameControllerData: () => windowRef.gcData || {},
        setCurrentSceneName: (...args) => setCurrentSceneName(...args),
        getCurrentSceneName: (...args) => getCurrentSceneName(...args),
        markSceneClean: () => markSceneClean(),
        markSceneDirty: () => markSceneDirty(),
        updateTitle: () => updateTitle(),
        refreshOutliner: () => refreshOutliner(),
        refreshInspector: () => refreshInspector(),
        loadDirectory: (...args) => loadDirectory(...args),
        getEditorModal: () => windowRef.EditorModal,
        showToast: (...args) => showToast(...args)
    });

    const projectAssetCreationController = createProjectAssetCreationControllerRef({
        windowRef: windowRef,
        THREE,
        getProjectRoot: () => windowRef.projectRoot || '',
        getEditorModal: () => windowRef.EditorModal,
        loadDirectory: (...args) => loadDirectory(...args),
        showToast: (...args) => showToast(...args)
    });

    const projectImportController = createProjectImportControllerRef({
        windowRef: windowRef,
        FBXLoader,
        GLTFLoader,
        getProjectRoot: () => windowRef.projectRoot || '',
        showPicker: (...args) => showPicker(...args),
        loadDirectory: (...args) => windowRef.loadDirectory && windowRef.loadDirectory(...args),
        normalizePath: (...args) => normalizePath(...args),
        showToast: (...args) => showToast(...args),
        fetchFn: (...args) => windowRef.fetch(...args)
    });

    const gameControllerUIController = createGameControllerUIControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getProjectRoot: () => windowRef.projectRoot || '',
        getEngine: () => windowRef.engineRef,
        relativizePath: (...args) => windowRef.relativizePath(...args),
        fetchFn: (...args) => windowRef.fetch(...args)
    });

    const gameControllerDataController = createGameControllerDataControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getProjectRoot: () => windowRef.projectRoot || '',
        getEngine: () => windowRef.engineRef,
        getGCDataFromUI: () => gameControllerUIController.getGCDataFromUI(),
        setGCDataToUI: (data) => gameControllerUIController.setGCDataToUI(data),
        populateSceneDropdown: () => gameControllerUIController.populateSceneDropdown(),
        uiRefreshProjectGUIViewport: (force) => windowRef.uiRefreshProjectGUIViewport && windowRef.uiRefreshProjectGUIViewport(force),
        syncInputConfigs: () => windowRef.syncInputConfigs && windowRef.syncInputConfigs(),
        showToast: (...args) => showToast(...args)
    });

    const projectManagerController = createProjectManagerControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        storage: windowRef.localStorage,
        uiNewProject: (...args) => windowRef.uiNewProject && windowRef.uiNewProject(...args),
        uiOpenProject: (...args) => windowRef.uiOpenProject && windowRef.uiOpenProject(...args),
        openProjectInternal: (...args) => windowRef.openProjectInternal && windowRef.openProjectInternal(...args)
    });

    const projectLifecycleController = createProjectLifecycleControllerRef({
        windowRef: windowRef,
        setProjectName: (...args) => (typeof options.setProjectName === 'function' ? options.setProjectName(...args) : undefined),
        addRecentProject: (...args) => projectManagerController.addRecentProject(...args),
        loadDirectory: (...args) => loadDirectory(...args),
        loadScene: (...args) => windowRef.loadScene(...args),
        loadGameControllerData: (...args) => windowRef.loadGameControllerData(...args),
        ensureProjectGUIAsset: (...args) => windowRef.uiEnsureProjectGUIAsset(...args),
        reloadProjectGUIEditors: (...args) => windowRef.uiReloadProjectGUIEditors(...args),
        updateModelList: (...args) => windowRef.updateModelList(...args),
        hideProjectManager: () => projectManagerController.hideProjectManager(),
        showProjectManager: () => projectManagerController.showProjectManager(),
        getEngine: () => windowRef.engineRef,
        showPicker: (...args) => showPicker(...args),
        getEditorModal: () => windowRef.EditorModal,
        getGameControllerData: () => windowRef.gcData || {},
        setGameControllerData: (data) => { windowRef.gcData = data; }
    });

    const projectSaveController = createProjectSaveControllerRef({
        windowRef: windowRef,
        getEngine: () => windowRef.engineRef,
        getProjectRoot: () => windowRef.projectRoot || '',
        getCurrentSceneName: () => getCurrentSceneName(),
        getCurrentScenePath: () => windowRef.currentScenePath || '',
        getCurrentSceneInitialCamera: () => windowRef.currentSceneInitialCamera || '',
        getPrefabEditState: () => ({
            isPrefabEditMode: !!windowRef.isPrefabEditMode,
            editingPrefabPath: windowRef.editingPrefabPath || null
        }),
        showToast: (...args) => showToast(...args),
        markSceneClean: () => markSceneClean(),
        saveMaterial: (...args) => windowRef.saveMaterial(...args),
        saveGameControllerData: (...args) => windowRef.saveGameControllerData(...args),
        saveProjectGUI: (...args) => windowRef.uiSaveProjectGUI(...args)
    });

    const projectPlayController = createProjectPlayControllerRef({
        windowRef: windowRef,
        getProjectRoot: () => windowRef.projectRoot || '',
        saveProject: (...args) => projectSaveController.saveProject(...args),
        getEngine: () => windowRef.engineRef,
        getGameControllerData: () => windowRef.gcData || {},
        showToast: (...args) => showToast(...args)
    });

    function normalizeFsPath(value) {
        let normalized = String(value || '').trim().replace(/\\/g, '/');
        if (!normalized) return '';
        if (/^[a-zA-Z]:$/.test(normalized)) normalized += '/';
        normalized = normalized.replace(/^([a-zA-Z]):\/+$/, (_match, driveLetter) => `${driveLetter.toUpperCase()}:/`);
        normalized = normalized.replace(/\/{2,}/g, '/');
        return normalized;
    }

    function joinPath(base, segment) {
        const normalizedBase = normalizeFsPath(base);
        const normalizedSegment = String(segment || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!normalizedBase) return normalizedSegment;
        if (!normalizedSegment) return normalizedBase;
        return normalizedBase.endsWith('/')
            ? normalizedBase + normalizedSegment
            : normalizedBase + '/' + normalizedSegment;
    }

    function getParentPath(path) {
        const normalized = normalizeFsPath(path).replace(/\/+$/g, '');
        if (!normalized) return '';
        const index = normalized.lastIndexOf('/');
        if (index <= 0) return normalized;
        return normalized.slice(0, index);
    }

    function isSameOrDescendantPath(targetPath, parentPath) {
        const target = normalizeFsPath(targetPath).replace(/\/+$/g, '');
        const parent = normalizeFsPath(parentPath).replace(/\/+$/g, '');
        if (!target || !parent) return false;
        const targetLower = target.toLowerCase();
        const parentLower = parent.toLowerCase();
        return targetLower === parentLower || targetLower.startsWith(parentLower + '/');
    }

    function sanitizeText(value, fallback = '') {
        const text = String(value == null ? '' : value).trim();
        return text || fallback;
    }

    function sanitizeFolderName(value, fallback = 'web-build') {
        const cleaned = String(value || '')
            .trim()
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^\.+/, '')
            .replace(/^-+|-+$/g, '');
        return cleaned || fallback;
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function serializeJsonForScript(value) {
        return JSON.stringify(value).replace(/</g, '\\u003c');
    }

    function resolveErrorMessage(error) {
        if (!error) return 'Unknown error';
        if (typeof error === 'string') return error;
        if (typeof error.message === 'string') return error.message;
        if (typeof error.error === 'string') return error.error;
        if (typeof error.reason === 'string') return error.reason;
        try {
            const serialized = JSON.stringify(error);
            if (serialized && serialized !== '{}') return serialized;
        } catch (_error) {
            // Fall through to the safest available string representation.
        }
        return String(error);
    }

    function notifyUser(message, type = 'info') {
        if (typeof showToast === 'function') {
            showToast(message, type);
            return;
        }
        if (typeof windowRef.showToast === 'function') {
            windowRef.showToast(message, type);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    async function apiPostJson(url, payload, options = {}) {
        const response = await windowRef.fetch(url, {
            method: 'POST',
            body: JSON.stringify(payload || {})
        });

        if (!response.ok) {
            const allowConflict = !!(options && options.allowConflict === true);
            if (allowConflict && response.status === 409) {
                return response;
            }
            let details = '';
            try {
                details = await response.text();
            } catch (_error) {
                details = '';
            }
            throw new Error(details ? `${url} failed: ${details}` : `${url} failed with status ${response.status}`);
        }

        return response;
    }

    async function compilePythonAssetsForBuild(projectRoot) {
        const response = await windowRef.fetch('/api/python/compile_project', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectRoot })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.status !== 'compiled') {
            const errors = Array.isArray(result.errors)
                ? result.errors.map((entry) => `${entry.sourcePath || 'Python script'}: ${entry.error || 'compilation failed'}`)
                : [];
            throw new Error(errors.join('\n') || result.error || 'Python compilation failed.');
        }
        return result;
    }

    async function listDirectory(path) {
        try {
            const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(path));
            if (!response.ok) return [];
            const data = await response.json();
            return Array.isArray(data.items) ? data.items : [];
        } catch (_error) {
            return [];
        }
    }

    const webBuildDirectoryDetectionCache = new Map();

    async function isGeneratedWebBuildDirectory(path) {
        const normalizedPath = normalizeFsPath(path);
        if (!normalizedPath) return false;
        if (webBuildDirectoryDetectionCache.has(normalizedPath)) {
            return webBuildDirectoryDetectionCache.get(normalizedPath);
        }

        const items = await listDirectory(normalizedPath);
        const fileNames = new Set();
        const dirNames = new Set();
        items.forEach((item) => {
            const name = String(item && item.name || '').toLowerCase();
            if (!name) return;
            if (item && item.isDir) dirNames.add(name);
            else fileNames.add(name);
        });

        const isBuildDir = (dirNames.has('project') || fileNames.has('project.edgepack'))
            && dirNames.has('engine')
            && fileNames.has('build-config.json')
            && fileNames.has('index.html');

        webBuildDirectoryDetectionCache.set(normalizedPath, isBuildDir);
        return isBuildDir;
    }

    async function copyProjectContentsForWebBuild(sourceDir, destinationDir, options = {}) {
        const normalizedSourceDir = normalizeFsPath(sourceDir);
        const normalizedDestinationDir = normalizeFsPath(destinationDir);
        if (!normalizedSourceDir || !normalizedDestinationDir) return { fileCount: 0, directoryCount: 0, skippedBuildDirs: 0 };

        const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
        function reportProgress(payload) {
            if (!onProgress) return;
            try {
                onProgress(payload || {});
            } catch (_error) {
                // Progress updates should never interrupt the build.
            }
        }

        let fileCount = 0;
        let directoryCount = 0;
        let skippedBuildDirs = 0;

        await apiPostJson('/api/create_folder', { path: normalizedDestinationDir }, { allowConflict: true });

        const plannedDirectories = [];
        const plannedFiles = [];

        async function collectCopyPlan(currentSourceDir, relativeDirPath = '') {
            const items = await listDirectory(currentSourceDir);
            for (const item of items) {
                if (!item || !item.path || !item.name) continue;

                const sourcePath = normalizeFsPath(item.path);
                const relativePath = relativeDirPath ? `${relativeDirPath}/${item.name}` : item.name;
                const lowerItemName = String(item.name || '').toLowerCase();

                if (item.isDir) {
                    // Only `.edge` is runtime data. Excluding other hidden folders
                    // keeps editor backups and VCS metadata out of exported games.
                    if (lowerItemName.startsWith('.') && lowerItemName !== '.edge') {
                        continue;
                    }
                    if (await isGeneratedWebBuildDirectory(sourcePath)) {
                        skippedBuildDirs++;
                        continue;
                    }

                    plannedDirectories.push(relativePath);
                    await collectCopyPlan(sourcePath, relativePath);
                    continue;
                }

                const lowerFileName = String(item.name || '').toLowerCase();
                // `.project.gui` is the only hidden project file required at
                // runtime. AAPT is configured to retain it in Android assets.
                if (lowerFileName.startsWith('.') && lowerFileName !== '.project.gui') {
                    continue;
                }
                if (lowerFileName.endsWith('.py')
                    || lowerFileName.endsWith('.pyi')
                    || lowerFileName === 'pyrightconfig.json') {
                    continue;
                }

                plannedFiles.push({
                    sourcePath,
                    relativePath
                });
            }
        }

        reportProgress({
            phase: 'scan',
            completed: 0,
            total: 0,
            fileCount: 0,
            directoryCount: 0,
            skippedBuildDirs: 0
        });
        await collectCopyPlan(normalizedSourceDir, '');

        const totalOperations = plannedDirectories.length + plannedFiles.length;
        let completedOperations = 0;
        function reportCopyProgress() {
            reportProgress({
                phase: 'copy',
                completed: completedOperations,
                total: totalOperations,
                fileCount,
                directoryCount,
                skippedBuildDirs
            });
        }

        reportCopyProgress();
        for (const relativePath of plannedDirectories) {
            const destinationPath = joinPath(normalizedDestinationDir, relativePath);
            await apiPostJson('/api/create_folder', { path: destinationPath }, { allowConflict: true });
            directoryCount++;
            completedOperations++;
            reportCopyProgress();
        }

        for (const fileEntry of plannedFiles) {
            const destinationPath = joinPath(normalizedDestinationDir, fileEntry.relativePath);
            await apiPostJson('/api/copy', {
                sourcePath: fileEntry.sourcePath,
                destinationPath
            });
            fileCount++;
            completedOperations++;
            reportCopyProgress();
        }

        return { fileCount, directoryCount, skippedBuildDirs };
    }

    async function findAvailableBuildRoot(basePath) {
        const normalizedBase = normalizeFsPath(basePath);
        if (!normalizedBase) throw new Error('Invalid build path.');

        for (let attempt = 0; attempt < 50; attempt++) {
            const candidate = attempt === 0 ? normalizedBase : `${normalizedBase}-${attempt + 1}`;
            const items = await listDirectory(candidate);
            if (items.length === 0) return candidate;
        }

        throw new Error('Could not find an available output folder name.');
    }

    async function readJsonFile(path, fallbackValue = {}) {
        try {
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path));
            if (!response.ok) return fallbackValue;
            const text = await response.text();
            if (!text) return fallbackValue;
            return JSON.parse(text);
        } catch (_error) {
            return fallbackValue;
        }
    }

    async function writeTextFile(path, content) {
        await apiPostJson('/api/save', { path, content });
    }

    function createLightweightXorKey() {
        const bytes = new Uint8Array(24);
        const cryptoRef = windowRef.crypto || globalThis.crypto;
        if (cryptoRef && typeof cryptoRef.getRandomValues === 'function') {
            cryptoRef.getRandomValues(bytes);
        } else {
            for (let index = 0; index < bytes.length; index++) {
                bytes[index] = Math.floor(Math.random() * 256);
            }
        }
        return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    }

    async function buildProjectEdgePack(projectRoot, destinationPath, xorKey) {
        const response = await apiPostJson('/api/build_edgepack', {
            projectRoot,
            destinationPath,
            xorKey
        });
        return response.json();
    }

    async function bakeProjectTerrains(buildProjectRoot) {
        return bakeTerrainAssetsInBuildProject(buildProjectRoot, windowRef.fetch.bind(windowRef), THREE);
    }

    async function buildBakedProjectEdgePack(projectRoot, outputRoot, destinationPath, xorKey) {
        const stagingRoot = joinPath(outputRoot, '.edge-terrain-bake-staging');
        try {
            await copyProjectContentsForWebBuild(projectRoot, stagingRoot);
            await bakeProjectTerrains(stagingRoot);
            return await buildProjectEdgePack(stagingRoot, destinationPath, xorKey);
        } finally {
            await deletePathIfExists(stagingRoot);
        }
    }

    async function createWebBuildLauncher(buildRoot, gameName, iconPath) {
        const response = await apiPostJson('/api/create_web_build_launcher', {
            buildRoot,
            gameName,
            iconPath
        });
        return response.json();
    }

    function normalizeRelativePath(value) {
        const raw = String(value || '').replace(/\\/g, '/').split('?')[0].split('#')[0];
        if (!raw) return '';
        const parts = raw.split('/');
        const normalizedParts = [];
        for (const part of parts) {
            if (!part || part === '.') continue;
            if (part === '..') {
                if (normalizedParts.length > 0) normalizedParts.pop();
                continue;
            }
            normalizedParts.push(part);
        }
        return normalizedParts.join('/');
    }

    function getPathDirname(path) {
        const normalized = normalizeRelativePath(path);
        if (!normalized) return '';
        const index = normalized.lastIndexOf('/');
        if (index < 0) return '';
        return normalized.slice(0, index);
    }

    function extractJavaScriptModuleSpecifiers(sourceCode) {
        const code = String(sourceCode || '');
        const specifiers = new Set();
        const staticImportRegex = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
        const dynamicImportRegex = /import\s*\(\s*["']([^"']+)["']\s*\)/g;

        let match;
        while ((match = staticImportRegex.exec(code)) !== null) {
            if (match[1]) specifiers.add(match[1]);
        }
        while ((match = dynamicImportRegex.exec(code)) !== null) {
            if (match[1]) specifiers.add(match[1]);
        }

        return Array.from(specifiers);
    }

    function resolveEngineImportPath(fromFilePath, importSpecifier) {
        const specifier = String(importSpecifier || '').trim();
        if (!specifier) return null;
        if (/^(three(?:\/|$)|https?:|data:|blob:|javascript:|#)/i.test(specifier)) return null;

        if (specifier.startsWith('/')) {
            const absoluteLike = normalizeRelativePath(specifier.slice(1));
            return absoluteLike.startsWith('engine/') ? absoluteLike : null;
        }

        if (specifier.startsWith('./') || specifier.startsWith('../')) {
            const baseDir = getPathDirname(fromFilePath);
            const joined = normalizeRelativePath(baseDir ? `${baseDir}/${specifier}` : specifier);
            return joined.startsWith('engine/') ? joined : null;
        }

        const bare = normalizeRelativePath(specifier);
        return bare.startsWith('engine/') ? bare : null;
    }

    async function readTextFile(path) {
        try {
            const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path));
            if (!response.ok) return null;
            return await response.text();
        } catch (_error) {
            return null;
        }
    }

    async function collectRuntimeEngineDependencyFiles(entryFiles = []) {
        const queue = entryFiles.map((item) => normalizeRelativePath(item)).filter((item) => !!item);
        const discovered = new Set();

        while (queue.length > 0) {
            const current = queue.pop();
            if (!current || discovered.has(current)) continue;
            if (!current.startsWith('engine/')) continue;

            discovered.add(current);

            const lower = current.toLowerCase();
            const isJavaScriptModule = lower.endsWith('.js') || lower.endsWith('.mjs');
            if (!isJavaScriptModule) continue;

            const source = await readTextFile(current);
            if (source == null) continue;

            const imports = extractJavaScriptModuleSpecifiers(source);
            for (const importSpecifier of imports) {
                const resolved = resolveEngineImportPath(current, importSpecifier);
                if (resolved && !discovered.has(resolved)) queue.push(resolved);
            }
        }

        return discovered;
    }

    async function copyRuntimeEngineSubset(buildRoot, options = {}) {
        const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
        function reportProgress(payload) {
            if (!onProgress) return;
            try {
                onProgress(payload || {});
            } catch (_error) {
                // Progress updates should never interrupt the build.
            }
        }

        const runtimeEntryFiles = [
            'engine/Runtime.js',
            'engine/core/Engine.js',
            'engine/core/EdgePackRuntime.js',
            'engine/libs/rapier.js'
        ];

        reportProgress({
            phase: 'scan',
            completed: 0,
            total: 0,
            fileCount: 0,
            extraDirectoryCount: 0
        });
        const dependencyFiles = await collectRuntimeEngineDependencyFiles(runtimeEntryFiles);

        // Primitive meshes are referenced directly by scene/prefab meshPath values.
        const extraDirectoryPaths = [
            'engine/editor/basicGeometry',
            // Minimal vendored Three.js addon subset. Copy it as one audited
            // unit so generated builds never depend on a runtime CDN.
            'engine/addons'
        ];

        const createdDirs = new Set();
        async function ensureDestinationDir(dirPath) {
            const normalized = normalizeFsPath(dirPath);
            if (!normalized || createdDirs.has(normalized)) return;
            await apiPostJson('/api/create_folder', { path: normalized }, { allowConflict: true });
            createdDirs.add(normalized);
        }

        const sortedFiles = Array.from(dependencyFiles)
            .map((filePath) => normalizeRelativePath(filePath))
            .filter((filePath) => !!filePath)
            .sort();

        const totalOperations = sortedFiles.length + extraDirectoryPaths.length;
        let completedOperations = 0;
        function reportCopyProgress(fileCountDone, extraDirsDone) {
            reportProgress({
                phase: 'copy',
                completed: completedOperations,
                total: totalOperations,
                fileCount: fileCountDone,
                extraDirectoryCount: extraDirsDone
            });
        }

        reportCopyProgress(0, 0);
        let copiedFileCount = 0;
        for (const sourcePath of sortedFiles) {
            const destinationPath = joinPath(buildRoot, sourcePath);
            const destinationDir = getPathDirname(destinationPath);
            if (destinationDir) await ensureDestinationDir(destinationDir);
            await apiPostJson('/api/copy', {
                sourcePath,
                destinationPath
            });
            copiedFileCount++;
            completedOperations++;
            reportCopyProgress(copiedFileCount, 0);
        }

        let copiedExtraDirectoryCount = 0;
        for (const sourceDirectoryPath of extraDirectoryPaths) {
            const normalizedSourceDir = normalizeRelativePath(sourceDirectoryPath);
            const destinationDirPath = joinPath(buildRoot, normalizedSourceDir);
            const destinationParentDir = getPathDirname(destinationDirPath);
            if (destinationParentDir) await ensureDestinationDir(destinationParentDir);
            await apiPostJson('/api/copy', {
                sourcePath: normalizedSourceDir,
                destinationPath: destinationDirPath
            });
            copiedExtraDirectoryCount++;
            completedOperations++;
            reportCopyProgress(copiedFileCount, copiedExtraDirectoryCount);
        }

        return {
            fileCount: copiedFileCount,
            extraDirectoryCount: copiedExtraDirectoryCount
        };
    }

    const WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH = 'engine/windows-build-template/win-unpacked';
    const ELECTRON_DIST_RUNTIME_PATH = 'node_modules/electron/dist';

    function sanitizeWindowsFileName(value, fallback = 'EDGE Game') {
        const cleaned = String(value || '')
            .trim()
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
            .replace(/\s+/g, ' ')
            .replace(/[. ]+$/g, '')
            .trim();
        return cleaned || fallback;
    }

    function getFileExtension(path) {
        const match = String(path || '').match(/\.([a-z0-9]+)$/i);
        return match ? match[1].toLowerCase() : '';
    }

    async function directoryHasFile(directoryPath, fileName) {
        const items = await listDirectory(directoryPath);
        const expected = String(fileName || '').toLowerCase();
        return items.some((item) => !item.isDir && String(item.name || '').toLowerCase() === expected);
    }

    async function deletePathIfExists(path) {
        try {
            await windowRef.fetch('/api/delete', {
                method: 'POST',
                body: JSON.stringify({ path })
            });
        } catch (_error) {
            // Best effort cleanup only.
        }
    }

    async function createFolderIfMissing(path) {
        const normalizedPath = normalizeFsPath(path);
        if (!normalizedPath) return;

        try {
            const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(normalizedPath));
            if (response.ok) return;
        } catch (_error) {
            // Fall through and try to create it.
        }

        await apiPostJson('/api/create_folder', { path: normalizedPath }, { allowConflict: true });
    }

    async function getWindowsBuildTemplateStatus() {
        const ready = await directoryHasFile(WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH, 'electron.exe');
        const localElectronRuntimeReady = await directoryHasFile(ELECTRON_DIST_RUNTIME_PATH, 'electron.exe');
        return {
            ready,
            localElectronRuntimeReady,
            templatePath: WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH,
            localElectronRuntimePath: ELECTRON_DIST_RUNTIME_PATH
        };
    }

    async function getAndroidBuildToolchainStatus() {
        try {
            const response = await windowRef.fetch('/api/android_build_toolchain_status', { cache: 'no-store' });
            if (!response.ok) throw new Error(`Android toolchain status failed (${response.status}).`);
            return await response.json();
        } catch (error) {
            return {
                ready: false,
                templateReady: false,
                javaHome: '',
                sdkRoot: '',
                compileSdk: 0,
                minSdk: 24,
                gradleVersion: '9.5.0',
                missing: [resolveErrorMessage(error)]
            };
        }
    }

    function sanitizeAndroidPackageSegment(value, fallback = 'game') {
        let cleaned = String(value || '')
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9_]+/g, '')
            .replace(/^_+|_+$/g, '');
        if (!cleaned) cleaned = fallback;
        if (!/^[a-z]/.test(cleaned)) cleaned = `game_${cleaned}`;
        return cleaned;
    }

    function defaultAndroidApplicationId(gameName) {
        return `com.edge.game.${sanitizeAndroidPackageSegment(gameName, 'exportedgame')}`;
    }

    async function requestAndroidApkBuild(payload) {
        const response = await windowRef.fetch('/api/build_android_apk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {})
        });
        const text = await response.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch (_error) {
            data = null;
        }
        if (!response.ok || !data || data.success === false) {
            throw new Error(resolveErrorMessage(
                (data && (data.error || data.reason)) || text || `Android build failed (${response.status}).`
            ));
        }
        return data;
    }

    async function ensureWindowsRuntimeTemplate(repairTemplate = true) {
        if (await directoryHasFile(WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH, 'electron.exe')) {
            return {
                runtimePath: WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH,
                repaired: false,
                source: 'template'
            };
        }

        if (!repairTemplate) {
            throw new Error('Windows build template is missing. Enable template repair or restore engine/windows-build-template/win-unpacked.');
        }

        if (await directoryHasFile(ELECTRON_DIST_RUNTIME_PATH, 'electron.exe')) {
            await createFolderIfMissing('engine/windows-build-template');
            await deletePathIfExists(WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH);
            await apiPostJson('/api/copy', {
                sourcePath: ELECTRON_DIST_RUNTIME_PATH,
                destinationPath: WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH
            });
            return {
                runtimePath: WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH,
                repaired: true,
                source: 'local-electron'
            };
        }

        try {
            const response = await apiPostJson('/api/repair_windows_build_template', {});
            const data = await response.json().catch(() => ({}));
            return {
                runtimePath: WINDOWS_BUILD_TEMPLATE_RUNTIME_PATH,
                repaired: !!data.repaired,
                source: 'server-repair'
            };
        } catch (error) {
            throw new Error('Windows runtime repair failed. Check the connection to GitHub or restart the editor after updating the engine. Details: ' + resolveErrorMessage(error));
        }
    }

    async function copyWindowsRuntimeToOutput(runtimePath, finalBuildRoot) {
        await deletePathIfExists(finalBuildRoot);
        await apiPostJson('/api/copy', {
            sourcePath: runtimePath,
            destinationPath: finalBuildRoot
        });
    }

    function buildWindowsPlayerMainJs() {
        return `const { app, BrowserWindow, ipcMain, protocol, net, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([
    {
        scheme: 'edge-game',
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            stream: true
        }
    }
]);

const APP_ROOT = __dirname;
const GAME_ROOT = path.join(APP_ROOT, 'game');
const CONFIG_PATH = path.join(GAME_ROOT, 'build-config.json');
const windowedBoundsByWindow = new WeakMap();
const ICON_PATHS = [
    path.join(APP_ROOT, 'app-icon.ico'),
    path.join(APP_ROOT, 'app-icon.png'),
    path.join(APP_ROOT, 'app-icon.jpg'),
    path.join(APP_ROOT, 'app-icon.jpeg'),
    path.join(APP_ROOT, 'app-icon.webp'),
    path.join(APP_ROOT, 'app-icon.bmp'),
    path.join(APP_ROOT, 'app-icon.gif'),
    path.join(APP_ROOT, 'app-icon.svg')
];

function readConfig() {
    try {
        return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (_error) {
        return {};
    }
}

function findIconPath() {
    for (const iconPath of ICON_PATHS) {
        if (fs.existsSync(iconPath)) return iconPath;
    }
    return undefined;
}

function safeGamePath(requestPath) {
    const decodedPath = decodeURIComponent(String(requestPath || '/'));
    const withoutLeadingSlash = decodedPath.replace(/^\\/+/, '') || 'index.html';
    const normalizedPath = path.normalize(withoutLeadingSlash);
    const absolutePath = path.resolve(GAME_ROOT, normalizedPath);
    const relativePath = path.relative(GAME_ROOT, absolutePath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) return null;
    return absolutePath;
}

function sanitizeSavePathSegment(value, fallback = 'edge-game') {
    const sanitized = String(value || '').trim()
        .replace(/\\.save$/i, '')
        .replace(/[<>:"/\\\\|?*\\x00-\\x1F]/g, '_')
        .replace(/\\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return sanitized || fallback;
}

function resolveSaveFilePath(request = {}) {
    const location = String(request.location || 'user').trim().toLowerCase();
    const namespace = sanitizeSavePathSegment(request.namespace, 'edge-game');
    let directory = '';

    if (location === 'user') {
        directory = path.join(app.getPath('appData'), 'EDGE Games', namespace, 'saves');
    } else if (location === 'executable') {
        directory = path.dirname(process.execPath);
    } else if (location === 'project') {
        const projectRoot = String(request.projectRoot || 'project').trim();
        const resolvedProjectRoot = path.resolve(GAME_ROOT, projectRoot);
        const relativeProjectRoot = path.relative(GAME_ROOT, resolvedProjectRoot);
        if (relativeProjectRoot.startsWith('..') || path.isAbsolute(relativeProjectRoot)) {
            throw new Error('Project save location is outside the packaged game.');
        }
        directory = path.join(resolvedProjectRoot, 'saves');
    } else if (location === 'custom') {
        const requestedDirectory = String(request.directory || '').trim();
        if (!requestedDirectory) throw new Error('Custom save location requires a directory.');
        directory = path.resolve(requestedDirectory);
    } else {
        throw new Error('Unsupported native save location: ' + location);
    }

    const fileName = sanitizeSavePathSegment(request.fileName, 'savegame');
    const parsedSlot = Number.parseInt(request.slot, 10);
    const slot = Number.isFinite(parsedSlot) && parsedSlot >= 0 ? parsedSlot : 0;
    return path.join(directory, fileName + '_' + slot + '.save');
}

function registerGameProtocol() {
    protocol.handle('edge-game', (request) => {
        const url = new URL(request.url);
        let filePath = safeGamePath(url.pathname);
        if (!filePath) return new Response('Forbidden', { status: 403 });
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath)) return new Response('Not found', { status: 404 });
        return net.fetch(pathToFileURL(filePath).toString());
    });
}

function createWindow() {
    const config = readConfig();
    const render = config.render || {};
    const iconPath = findIconPath();
    const width = Number.isFinite(Number(render.windowWidth)) ? Number(render.windowWidth) : 1280;
    const height = Number.isFinite(Number(render.windowHeight)) ? Number(render.windowHeight) : 720;

    const windowRef = new BrowserWindow({
        width,
        height,
        minWidth: 320,
        minHeight: 240,
        fullscreen: !!config.fullscreen,
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        show: false,
        icon: iconPath,
        webPreferences: {
            preload: path.join(APP_ROOT, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    });

    windowRef.setMenuBarVisibility(false);
    windowRef.once('ready-to-show', () => windowRef.show());
    windowRef.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/i.test(url)) shell.openExternal(url).catch(() => undefined);
        return { action: 'deny' };
    });
    windowRef.loadURL('edge-game://game/index.html');
}

function normalizeDisplayMode(mode) {
    const normalized = String(mode || '').trim().toLowerCase();
    if (normalized === 'fullscreen') return 'fullscreen';
    if (normalized === 'borderless') return 'borderless';
    return 'windowed';
}

function applyNativeDisplayMode(windowRef, requestedMode) {
    if (!windowRef || windowRef.isDestroyed()) {
        return { success: false, mode: normalizeDisplayMode(requestedMode), reason: 'window-unavailable' };
    }

    const mode = normalizeDisplayMode(requestedMode);
    const wasFullscreen = windowRef.isFullScreen();
    if (mode === 'fullscreen') {
        if (!wasFullscreen) {
            windowedBoundsByWindow.set(windowRef, windowRef.getNormalBounds());
            windowRef.setFullScreen(true);
        }
        return { success: true, mode };
    }

    const applyWindowedState = () => {
        if (!windowRef || windowRef.isDestroyed()) return;
        if (mode === 'borderless') {
            windowRef.maximize();
            return;
        }
        if (windowRef.isMaximized()) windowRef.unmaximize();
        const bounds = windowedBoundsByWindow.get(windowRef) || windowRef.getNormalBounds();
        if (bounds) windowRef.setBounds(bounds);
    };

    if (wasFullscreen) windowRef.once('leave-full-screen', applyWindowedState);
    windowRef.setFullScreen(false);
    if (!wasFullscreen) applyWindowedState();
    return { success: true, mode };
}

ipcMain.on('edge-game:exit', (event) => {
    const windowRef = BrowserWindow.fromWebContents(event.sender);
    if (windowRef && !windowRef.isDestroyed()) windowRef.close();
});

ipcMain.handle('edge-game:set-display-mode', (event, mode) => (
    applyNativeDisplayMode(BrowserWindow.fromWebContents(event.sender), mode)
));

ipcMain.handle('edge-game:write-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveSaveFilePath(request);
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(filePath, String(request.content || ''), 'utf8');
        return { ok: true, path: filePath };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

ipcMain.handle('edge-game:read-save-file', async (_event, request = {}) => {
    try {
        const filePath = resolveSaveFilePath(request);
        const content = await fs.promises.readFile(filePath, 'utf8');
        return { ok: true, path: filePath, content };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
});

app.whenReady().then(() => {
    const config = readConfig();
    app.setName(String(config.gameName || 'EDGE Game'));
    if (process.platform === 'win32') app.setAppUserModelId(String(config.appId || 'com.edge.exported-game'));
    registerGameProtocol();
    createWindow();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
`;
    }

    function buildWindowsPlayerPreloadJs() {
        return `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('edgeDesktop', {
    platform: process.platform,
    setDisplayMode: (mode) => ipcRenderer.invoke('edge-game:set-display-mode', mode),
    writeSaveFile: (request) => ipcRenderer.invoke('edge-game:write-save-file', request),
    readSaveFile: (request) => ipcRenderer.invoke('edge-game:read-save-file', request),
    exitGame: () => {
        ipcRenderer.send('edge-game:exit');
        return true;
    },
    versions: {
        chrome: process.versions.chrome,
        electron: process.versions.electron,
        node: process.versions.node
    }
});
`;
    }

    async function writeWindowsPlayerApp(finalBuildRoot, buildConfig, iconPath = '') {
        const appRoot = joinPath(finalBuildRoot, 'resources/app');
        await apiPostJson('/api/create_folder', { path: appRoot }, { allowConflict: true });
        await apiPostJson('/api/create_folder', { path: joinPath(appRoot, 'game') }, { allowConflict: true });

        await writeTextFile(joinPath(appRoot, 'package.json'), JSON.stringify({
            name: 'edge-exported-game',
            version: String(buildConfig.version || '1.0.0'),
            private: true,
            main: 'main.js'
        }, null, 2));
        await writeTextFile(joinPath(appRoot, 'main.js'), buildWindowsPlayerMainJs());
        await writeTextFile(joinPath(appRoot, 'preload.js'), buildWindowsPlayerPreloadJs());
        await writeTextFile(joinPath(appRoot, 'windows-build-metadata.json'), JSON.stringify(buildConfig, null, 2));

        if (iconPath) {
            const extension = getFileExtension(iconPath);
            if (['ico', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'svg'].includes(extension)) {
                await apiPostJson('/api/copy', {
                    sourcePath: iconPath,
                    destinationPath: joinPath(appRoot, `app-icon.${extension}`)
                });
            }
        }
    }

    async function editWindowsExeResources(exePath, buildConfig, iconPath = '') {
        const response = await windowRef.fetch('/api/edit_windows_executable_resources', {
            method: 'POST',
            body: JSON.stringify({
                exePath,
                iconPath,
                metadata: buildConfig
            })
        });

        let payload = null;
        let text = '';
        try {
            text = await response.text();
            payload = text ? JSON.parse(text) : null;
        } catch (_error) {
            payload = null;
        }

        if (!response.ok) {
            let reason = payload && payload.reason
                ? payload.reason
                : (text ? text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : `status ${response.status}`);
            if (response.status === 404 && /api endpoint not found/i.test(reason)) {
                reason = 'The Windows icon endpoint is not active yet. Fully close and reopen the editor so server.py restarts.';
            }
            throw new Error(reason);
        }

        return payload || { success: true };
    }

    function ensureWebBuildProgressStyles() {
        const styleId = 'web-build-progress-style';
        if (documentRef.getElementById(styleId)) return;

        const style = documentRef.createElement('style');
        style.id = styleId;
        style.textContent = `
            #web-build-progress-overlay {
                position: fixed;
                inset: 0;
                z-index: 14600;
                background: rgba(0, 0, 0, 0.58);
                backdrop-filter: blur(2px);
                display: flex;
                align-items: center;
                justify-content: center;
            }
            #web-build-progress-box {
                width: min(540px, 92vw);
                border-radius: 10px;
                border: 1px solid var(--editor-border-strong, #4a4a4a);
                background: var(--editor-surface-1, #252526);
                box-shadow: 0 20px 52px rgba(0, 0, 0, 0.55);
                padding: 18px;
                display: flex;
                flex-direction: column;
                gap: 10px;
                color: var(--editor-text, #ddd);
            }
            #web-build-progress-title {
                font-size: 15px;
                font-weight: 700;
            }
            #web-build-progress-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                font-size: 12px;
            }
            #web-build-progress-percent {
                font-weight: 700;
                color: var(--editor-accent, #2f7fff);
                min-width: 44px;
                text-align: right;
            }
            #web-build-progress-track {
                width: 100%;
                height: 10px;
                border-radius: 999px;
                border: 1px solid var(--editor-border, #3a3a3a);
                background: var(--editor-surface-2, #202020);
                overflow: hidden;
            }
            #web-build-progress-fill {
                width: 0%;
                height: 100%;
                background: linear-gradient(90deg, #2f7fff 0%, #41b2ff 100%);
                transition: width 120ms linear;
            }
            #web-build-progress-detail {
                font-size: 11px;
                color: var(--editor-text-muted, #aaaaaa);
                min-height: 16px;
                word-break: break-word;
            }
        `;
        documentRef.head.appendChild(style);
    }

    function createWebBuildProgressOverlay(initialStatus = 'Preparing web build...', title = 'Building Project For Web', ariaLabel = 'Web build progress') {
        ensureWebBuildProgressStyles();

        const previous = documentRef.getElementById('web-build-progress-overlay');
        if (previous) previous.remove();

        const overlay = documentRef.createElement('div');
        overlay.id = 'web-build-progress-overlay';
        overlay.innerHTML = `
            <div id="web-build-progress-box" role="status" aria-live="polite" aria-label="${escapeHtml(ariaLabel)}">
                <div id="web-build-progress-title">${escapeHtml(title)}</div>
                <div id="web-build-progress-row">
                    <div id="web-build-progress-status"></div>
                    <div id="web-build-progress-percent">0%</div>
                </div>
                <div id="web-build-progress-track">
                    <div id="web-build-progress-fill"></div>
                </div>
                <div id="web-build-progress-detail"></div>
            </div>
        `;
        documentRef.body.appendChild(overlay);

        const statusEl = overlay.querySelector('#web-build-progress-status');
        const percentEl = overlay.querySelector('#web-build-progress-percent');
        const fillEl = overlay.querySelector('#web-build-progress-fill');
        const detailEl = overlay.querySelector('#web-build-progress-detail');

        let closed = false;

        function clampPercent(value) {
            const numeric = Number(value);
            if (!Number.isFinite(numeric)) return 0;
            if (numeric < 0) return 0;
            if (numeric > 100) return 100;
            return numeric;
        }

        function setProgress(percent, statusText, detailText = '') {
            if (closed) return;
            const clampedPercent = clampPercent(percent);
            const roundedPercent = Math.round(clampedPercent);
            fillEl.style.width = clampedPercent.toFixed(2) + '%';
            percentEl.textContent = `${roundedPercent}%`;
            statusEl.textContent = sanitizeText(statusText, 'Building...');
            detailEl.textContent = sanitizeText(detailText, '');
        }

        function close() {
            if (closed) return;
            closed = true;
            overlay.remove();
        }

        setProgress(0, initialStatus, '');

        return {
            setProgress,
            close,
            isClosed: () => closed
        };
    }

    function ensureWebBuildDialogStyles() {
        const styleId = 'web-build-dialog-style';
        if (documentRef.getElementById(styleId)) return;

        const style = documentRef.createElement('style');
        style.id = styleId;
        style.textContent = `
            #web-build-overlay,
            #windows-build-overlay,
            #android-build-overlay {
                position: fixed;
                inset: 0;
                background: rgba(0, 0, 0, 0.68);
                z-index: 14500;
                display: flex;
                justify-content: center;
                align-items: center;
                backdrop-filter: blur(2px);
            }
            #web-build-box {
                width: min(760px, 92vw);
                max-height: 88vh;
                background: var(--editor-surface-1, #252526);
                color: var(--editor-text, #ddd);
                border: 1px solid var(--editor-border-strong, #444);
                border-radius: 10px;
                box-shadow: 0 20px 60px rgba(0, 0, 0, 0.65);
                display: flex;
                flex-direction: column;
                overflow: hidden;
            }
            #web-build-header {
                padding: 14px 16px;
                border-bottom: 1px solid var(--editor-border, #333);
                background: var(--editor-surface-2, #2d2d2d);
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 10px;
            }
            #web-build-title {
                font-size: 15px;
                font-weight: 700;
            }
            #web-build-close,
            #windows-build-close,
            #android-build-close {
                background: transparent;
                color: var(--editor-text-soft, #999);
                border: 1px solid var(--editor-border, #444);
                border-radius: 6px;
                width: 28px;
                height: 28px;
                cursor: pointer;
                font-size: 14px;
                line-height: 1;
            }
            #web-build-close:hover,
            #windows-build-close:hover,
            #android-build-close:hover {
                color: var(--editor-text, #ddd);
                border-color: var(--editor-border-strong, #666);
            }
            #web-build-body {
                padding: 16px;
                overflow: auto;
                display: flex;
                flex-direction: column;
                gap: 14px;
            }
            .web-build-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
            }
            .web-build-field {
                display: flex;
                flex-direction: column;
                gap: 6px;
                min-width: 0;
            }
            .web-build-field span {
                font-size: 11px;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                color: var(--editor-text-muted, #b8b8b8);
            }
            .web-build-span-2 {
                grid-column: span 2;
            }
            .web-build-input,
            .web-build-textarea {
                width: 100%;
                box-sizing: border-box;
                background: var(--editor-surface-2, #1f1f1f);
                color: var(--editor-text, #ddd);
                border: 1px solid var(--editor-border-strong, #444);
                border-radius: 6px;
                outline: none;
                font-size: 12px;
                padding: 8px 10px;
            }
            .web-build-input:focus,
            .web-build-textarea:focus {
                border-color: var(--editor-accent, #2f7fff);
                box-shadow: 0 0 0 1px var(--editor-accent, #2f7fff);
            }
            .web-build-input[type="color"] {
                min-height: 36px;
                padding: 4px;
                cursor: pointer;
            }
            .web-build-input[type="color"]::-webkit-color-swatch-wrapper {
                padding: 0;
            }
            .web-build-input[type="color"]::-webkit-color-swatch {
                border: 0;
                border-radius: 4px;
            }
            .web-build-textarea {
                min-height: 70px;
                resize: vertical;
            }
            .web-build-folder-row {
                display: flex;
                gap: 8px;
            }
            .web-build-folder-row .web-build-input {
                flex: 1;
            }
            .web-build-btn {
                border: 1px solid var(--editor-border-strong, #555);
                border-radius: 6px;
                background: var(--editor-surface-2, #2d2d2d);
                color: var(--editor-text, #ddd);
                padding: 0 12px;
                font-size: 12px;
                cursor: pointer;
                height: 34px;
                white-space: nowrap;
            }
            .web-build-btn:hover {
                border-color: var(--editor-accent, #2f7fff);
            }
            .web-build-btn:disabled {
                opacity: 0.55;
                cursor: not-allowed;
            }
            .web-build-check {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 12px;
                color: var(--editor-text-muted, #b8b8b8);
            }
            .web-build-check input {
                cursor: pointer;
            }
            #web-build-runtime-box {
                border: 1px solid var(--editor-border, #333);
                background: var(--editor-surface-2, #202020);
                border-radius: 8px;
                padding: 10px 12px;
                display: flex;
                flex-direction: column;
                gap: 5px;
                font-size: 12px;
            }
            #web-build-runtime-title {
                font-size: 11px;
                font-weight: 700;
                color: var(--editor-text-muted, #b8b8b8);
                text-transform: uppercase;
                letter-spacing: 0.05em;
                margin-bottom: 3px;
            }
            .web-build-runtime-line {
                display: flex;
                justify-content: space-between;
                gap: 8px;
                color: var(--editor-text-soft, #bfbfbf);
            }
            .web-build-runtime-line b {
                color: var(--editor-text, #f0f0f0);
                font-weight: 600;
                text-align: right;
            }
            #web-build-error {
                display: none;
                background: rgba(220, 68, 68, 0.14);
                border: 1px solid rgba(220, 68, 68, 0.45);
                color: #ff9090;
                border-radius: 6px;
                padding: 8px 10px;
                font-size: 12px;
            }
            #web-build-footer {
                border-top: 1px solid var(--editor-border, #333);
                background: var(--editor-surface-2, #2d2d2d);
                padding: 12px 16px;
                display: flex;
                justify-content: flex-end;
                gap: 10px;
            }
            #web-build-cancel,
            #windows-build-cancel,
            #android-build-cancel {
                background: var(--editor-surface-1, #2b2b2b);
            }
            #web-build-submit,
            #windows-build-submit,
            #android-build-submit {
                background: var(--editor-accent, #2f7fff);
                border-color: var(--editor-accent, #2f7fff);
                color: #fff;
                font-weight: 600;
            }
            #web-build-submit:hover,
            #windows-build-submit:hover,
            #android-build-submit:hover {
                filter: brightness(1.08);
            }
            @media (max-width: 680px) {
                .web-build-grid {
                    grid-template-columns: minmax(0, 1fr);
                }
                .web-build-span-2 {
                    grid-column: span 1;
                }
                .web-build-runtime-line {
                    flex-direction: column;
                }
                .web-build-runtime-line b {
                    text-align: left;
                }
            }
        `;

        documentRef.head.appendChild(style);
    }

    function openWebBuildDialog(initialData = {}) {
        ensureWebBuildDialogStyles();

        const previous = documentRef.getElementById('web-build-overlay');
        if (previous) previous.remove();

        return new Promise((resolve) => {
            const defaultGameName = sanitizeText(initialData.gameName, 'EDGEGame');
            const defaultBuildFolder = sanitizeFolderName(initialData.buildFolderName || defaultGameName, 'web-build');
            const defaultOutputFolder = normalizeFsPath(initialData.outputFolder || '');
            const canUsePicker = typeof showPicker === 'function';

            const overlay = documentRef.createElement('div');
            overlay.id = 'web-build-overlay';
            overlay.innerHTML = `
                <div id="web-build-box" role="dialog" aria-modal="true" aria-label="Build For Web">
                    <div id="web-build-header">
                        <div id="web-build-title">Build > For Web</div>
                        <button id="web-build-close" type="button" title="Close">x</button>
                    </div>
                    <div id="web-build-body">
                        <div class="web-build-grid">
                            <label class="web-build-field">
                                <span>Game Name</span>
                                <input id="web-build-game-name" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Version</span>
                                <input id="web-build-version" class="web-build-input" type="text" maxlength="40">
                            </label>
                            <label class="web-build-field">
                                <span>Author / Studio</span>
                                <input id="web-build-author" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Build Folder Name</span>
                                <input id="web-build-folder" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Description</span>
                                <textarea id="web-build-description" class="web-build-textarea" maxlength="300"></textarea>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Output Folder</span>
                                <div class="web-build-folder-row">
                                    <input id="web-build-output-folder" class="web-build-input" type="text" placeholder="C:/...">
                                    <button id="web-build-browse" class="web-build-btn" type="button">Choose...</button>
                                </div>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>ICON <small style="font-weight:500;text-transform:none;letter-spacing:0;color:var(--editor-text-soft,#9a9a9a);">Recommended: 256 x 256 px PNG or ICO</small></span>
                                <div class="web-build-folder-row">
                                    <input id="web-build-icon-path" class="web-build-input" type="text" placeholder="Optional image file">
                                    <button id="web-build-browse-icon" class="web-build-btn" type="button">Choose...</button>
                                    <button id="web-build-clear-icon" class="web-build-btn" type="button">Clear</button>
                                </div>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Project Packaging</span>
                                <label class="web-build-check">
                                    <input id="web-build-package-project" type="checkbox">
                                    Pack project files
                                </label>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Extras</span>
                                <label class="web-build-check">
                                    <input id="web-build-open-folder" type="checkbox" checked>
                                    Open generated folder in Explorer when finished
                                </label>
                            </label>
                        </div>
                        <div id="web-build-runtime-box">
                            <div id="web-build-runtime-title">Useful Runtime Info (Game Controller)</div>
                            <div class="web-build-runtime-line"><span>Initial Scene</span><b id="web-build-info-scene"></b></div>
                            <div class="web-build-runtime-line"><span>Window Size</span><b id="web-build-info-resolution"></b></div>
                            <div class="web-build-runtime-line"><span>Render Options</span><b id="web-build-info-render"></b></div>
                        </div>
                        <div id="web-build-error"></div>
                    </div>
                    <div id="web-build-footer">
                        <button id="web-build-cancel" class="web-build-btn" type="button">Cancel</button>
                        <button id="web-build-submit" class="web-build-btn" type="button">Generate Web Build</button>
                    </div>
                </div>
            `;

            documentRef.body.appendChild(overlay);

            const gameNameInput = overlay.querySelector('#web-build-game-name');
            const versionInput = overlay.querySelector('#web-build-version');
            const authorInput = overlay.querySelector('#web-build-author');
            const folderInput = overlay.querySelector('#web-build-folder');
            const descriptionInput = overlay.querySelector('#web-build-description');
            const outputFolderInput = overlay.querySelector('#web-build-output-folder');
            const browseBtn = overlay.querySelector('#web-build-browse');
            const iconPathInput = overlay.querySelector('#web-build-icon-path');
            const browseIconBtn = overlay.querySelector('#web-build-browse-icon');
            const clearIconBtn = overlay.querySelector('#web-build-clear-icon');
            const packageProjectCheckbox = overlay.querySelector('#web-build-package-project');
            const openFolderCheckbox = overlay.querySelector('#web-build-open-folder');
            const cancelBtn = overlay.querySelector('#web-build-cancel');
            const submitBtn = overlay.querySelector('#web-build-submit');
            const closeBtn = overlay.querySelector('#web-build-close');
            const errorBox = overlay.querySelector('#web-build-error');

            overlay.querySelector('#web-build-info-scene').textContent = sanitizeText(initialData.initialScene, 'scenes/mainScene.scene');
            overlay.querySelector('#web-build-info-resolution').textContent = `${initialData.windowWidth || 1280} x ${initialData.windowHeight || 720}`;
            overlay.querySelector('#web-build-info-render').textContent = `FPS: ${initialData.fpsLimit || 0} | AA: ${initialData.antialias ? 'ON' : 'OFF'} | Mipmaps: ${initialData.useMipmaps ? 'ON' : 'OFF'} | UI Mipmaps: ${initialData.useInterfaceMipmaps ? 'ON' : 'OFF'}`;

            gameNameInput.value = defaultGameName;
            versionInput.value = sanitizeText(initialData.version, '1.0.0');
            authorInput.value = sanitizeText(initialData.author, '');
            folderInput.value = defaultBuildFolder;
            descriptionInput.value = sanitizeText(initialData.description, '');
            outputFolderInput.value = defaultOutputFolder;
            iconPathInput.value = normalizeFsPath(initialData.iconPath || '');
            packageProjectCheckbox.checked = initialData.packageProject !== false;

            if (!canUsePicker) {
                browseBtn.disabled = true;
                browseIconBtn.disabled = true;
                browseBtn.title = 'Picker unavailable';
                browseIconBtn.title = 'Picker unavailable';
            }

            let folderManuallyEdited = false;

            function showDialogError(message) {
                if (!message) {
                    errorBox.textContent = '';
                    errorBox.style.display = 'none';
                    return;
                }
                errorBox.textContent = message;
                errorBox.style.display = 'block';
            }

            function cleanup(result) {
                windowRef.removeEventListener('keydown', onKeyDown, true);
                overlay.remove();
                resolve(result);
            }

            function submit() {
                const gameName = sanitizeText(gameNameInput.value, defaultGameName);
                const version = sanitizeText(versionInput.value, '1.0.0');
                const author = sanitizeText(authorInput.value, '');
                const description = sanitizeText(descriptionInput.value, '');
                const outputFolder = normalizeFsPath(outputFolderInput.value);
                const iconPath = normalizeFsPath(iconPathInput.value);
                const buildFolderName = sanitizeFolderName(folderInput.value, sanitizeFolderName(gameName, 'web-build'));

                if (!gameName) {
                    showDialogError('Game name is required.');
                    gameNameInput.focus();
                    return;
                }
                if (!outputFolder) {
                    showDialogError('Please select an output folder.');
                    outputFolderInput.focus();
                    return;
                }
                if (iconPath && !/\.(ico|png|jpe?g|webp|bmp|gif|svg)$/i.test(iconPath)) {
                    showDialogError('Icon must be an ICO, PNG, JPG, WEBP, BMP, GIF, or SVG image.');
                    iconPathInput.focus();
                    return;
                }

                const projectRoot = normalizeFsPath(initialData.projectRoot || '');
                const requestedBuildRoot = joinPath(outputFolder, buildFolderName);
                if (projectRoot && isSameOrDescendantPath(requestedBuildRoot, projectRoot)) {
                    showDialogError('Choose an output folder outside the project folder to avoid recursive export.');
                    outputFolderInput.focus();
                    return;
                }

                showDialogError('');
                try {
                    windowRef.localStorage.setItem('edge.webBuild.packageProject', packageProjectCheckbox.checked ? '1' : '0');
                } catch (_error) {}
                cleanup({
                    gameName,
                    version,
                    author,
                    description,
                    outputFolder,
                    requestedFolderName: buildFolderName,
                    iconPath,
                    packageProject: !!packageProjectCheckbox.checked,
                    openFolderOnFinish: !!openFolderCheckbox.checked
                });
            }

            function onKeyDown(event) {
                if (documentRef.getElementById('modal-overlay')?.style.display === 'flex') return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    cleanup(null);
                    return;
                }
                if (event.key === 'Enter' && event.target && event.target.tagName !== 'TEXTAREA') {
                    event.preventDefault();
                    submit();
                }
            }

            gameNameInput.addEventListener('input', () => {
                if (folderManuallyEdited) return;
                folderInput.value = sanitizeFolderName(gameNameInput.value, 'web-build');
            });
            folderInput.addEventListener('input', () => {
                folderManuallyEdited = true;
            });

            browseBtn.onclick = () => {
                if (!canUsePicker) return;
                const startPath = normalizeFsPath(outputFolderInput.value || defaultOutputFolder || initialData.projectRoot || 'C:/');
                showPicker('Select Build Output Folder', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    outputFolderInput.value = normalizeFsPath(pickedPath);
                    showDialogError('');
                });
            };

            browseIconBtn.onclick = () => {
                if (!canUsePicker) return;
                const currentIconPath = normalizeFsPath(iconPathInput.value);
                const startPath = normalizeFsPath((currentIconPath && getParentPath(currentIconPath)) || initialData.projectRoot || outputFolderInput.value || 'C:/');
                showPicker('Select Web Build Icon', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    iconPathInput.value = normalizeFsPath(pickedPath);
                    showDialogError('');
                }, ['.ico', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg'], { confirmLabel: 'Use Icon' });
            };

            clearIconBtn.onclick = () => {
                iconPathInput.value = '';
                showDialogError('');
            };

            cancelBtn.onclick = () => cleanup(null);
            closeBtn.onclick = () => cleanup(null);
            submitBtn.onclick = () => submit();

            overlay.addEventListener('mousedown', (event) => {
                if (event.target === overlay) cleanup(null);
            });

            windowRef.addEventListener('keydown', onKeyDown, true);
            windowRef.setTimeout(() => gameNameInput.focus(), 20);
        });
    }

    async function openWindowsBuildDialog(initialData = {}) {
        ensureWebBuildDialogStyles();

        const previous = documentRef.getElementById('windows-build-overlay');
        if (previous) previous.remove();

        const templateStatus = await getWindowsBuildTemplateStatus();

        return new Promise((resolve) => {
            const defaultGameName = sanitizeText(initialData.gameName, 'EDGEGame');
            const defaultBuildFolder = sanitizeFolderName(initialData.buildFolderName || `${defaultGameName}-Windows`, 'windows-build');
            const defaultOutputFolder = normalizeFsPath(initialData.outputFolder || '');
            const canUsePicker = typeof showPicker === 'function';

            const overlay = documentRef.createElement('div');
            overlay.id = 'windows-build-overlay';
            overlay.innerHTML = `
                <div id="web-build-box" role="dialog" aria-modal="true" aria-label="Build For Windows">
                    <div id="web-build-header">
                        <div id="web-build-title">Build > For Windows</div>
                        <button id="windows-build-close" type="button" title="Close">x</button>
                    </div>
                    <div id="web-build-body">
                        <div class="web-build-grid">
                            <label class="web-build-field">
                                <span>Game Name</span>
                                <input id="windows-build-game-name" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Version</span>
                                <input id="windows-build-version" class="web-build-input" type="text" maxlength="40">
                            </label>
                            <label class="web-build-field">
                                <span>Author / Studio</span>
                                <input id="windows-build-author" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Build Folder Name</span>
                                <input id="windows-build-folder" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Description</span>
                                <textarea id="windows-build-description" class="web-build-textarea" maxlength="300"></textarea>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Output Folder</span>
                                <div class="web-build-folder-row">
                                    <input id="windows-build-output-folder" class="web-build-input" type="text" placeholder="C:/...">
                                    <button id="windows-build-browse-output" class="web-build-btn" type="button">Choose...</button>
                                </div>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>ICON <small style="font-weight:500;text-transform:none;letter-spacing:0;color:var(--editor-text-soft,#9a9a9a);">Recommended: 256 x 256 px PNG or ICO</small></span>
                                <div class="web-build-folder-row">
                                    <input id="windows-build-icon-path" class="web-build-input" type="text" placeholder="Optional image file">
                                    <button id="windows-build-browse-icon" class="web-build-btn" type="button">Choose...</button>
                                    <button id="windows-build-clear-icon" class="web-build-btn" type="button">Clear</button>
                                </div>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Project Packaging</span>
                                <label class="web-build-check">
                                    <input id="windows-build-package-project" type="checkbox">
                                    Pack project files
                                </label>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Extras</span>
                                <label class="web-build-check">
                                    <input id="windows-build-fullscreen" type="checkbox">
                                    Start in fullscreen
                                </label>
                                <label class="web-build-check">
                                    <input id="windows-build-repair-template" type="checkbox" checked>
                                    Repair/regenerate missing Windows template automatically
                                </label>
                                <label class="web-build-check">
                                    <input id="windows-build-open-folder" type="checkbox" checked>
                                    Open generated executable in Explorer when finished
                                </label>
                            </label>
                        </div>
                        <div id="web-build-runtime-box">
                            <div id="web-build-runtime-title">Useful Runtime Info (Game Controller + Windows Template)</div>
                            <div class="web-build-runtime-line"><span>Initial Scene</span><b id="windows-build-info-scene"></b></div>
                            <div class="web-build-runtime-line"><span>Window Size</span><b id="windows-build-info-resolution"></b></div>
                            <div class="web-build-runtime-line"><span>Render Options</span><b id="windows-build-info-render"></b></div>
                            <div class="web-build-runtime-line"><span>Template</span><b id="windows-build-info-template"></b></div>
                        </div>
                        <div id="web-build-error"></div>
                    </div>
                    <div id="web-build-footer">
                        <button id="windows-build-repair-now" class="web-build-btn" type="button">Repair Template Now</button>
                        <button id="windows-build-cancel" class="web-build-btn" type="button">Cancel</button>
                        <button id="windows-build-submit" class="web-build-btn" type="button">Generate Windows Build</button>
                    </div>
                </div>
            `;

            documentRef.body.appendChild(overlay);

            const gameNameInput = overlay.querySelector('#windows-build-game-name');
            const versionInput = overlay.querySelector('#windows-build-version');
            const authorInput = overlay.querySelector('#windows-build-author');
            const folderInput = overlay.querySelector('#windows-build-folder');
            const descriptionInput = overlay.querySelector('#windows-build-description');
            const outputFolderInput = overlay.querySelector('#windows-build-output-folder');
            const iconPathInput = overlay.querySelector('#windows-build-icon-path');
            const browseOutputBtn = overlay.querySelector('#windows-build-browse-output');
            const browseIconBtn = overlay.querySelector('#windows-build-browse-icon');
            const clearIconBtn = overlay.querySelector('#windows-build-clear-icon');
            const packageProjectCheckbox = overlay.querySelector('#windows-build-package-project');
            const fullscreenCheckbox = overlay.querySelector('#windows-build-fullscreen');
            const repairTemplateCheckbox = overlay.querySelector('#windows-build-repair-template');
            const openFolderCheckbox = overlay.querySelector('#windows-build-open-folder');
            const repairNowBtn = overlay.querySelector('#windows-build-repair-now');
            const cancelBtn = overlay.querySelector('#windows-build-cancel');
            const submitBtn = overlay.querySelector('#windows-build-submit');
            const closeBtn = overlay.querySelector('#windows-build-close');
            const errorBox = overlay.querySelector('#web-build-error');
            const templateInfoEl = overlay.querySelector('#windows-build-info-template');

            overlay.querySelector('#windows-build-info-scene').textContent = sanitizeText(initialData.initialScene, 'scenes/mainScene.scene');
            overlay.querySelector('#windows-build-info-resolution').textContent = `${initialData.windowWidth || 1280} x ${initialData.windowHeight || 720}`;
            overlay.querySelector('#windows-build-info-render').textContent = `FPS: ${initialData.fpsLimit || 0} | AA: ${initialData.antialias ? 'ON' : 'OFF'} | Mipmaps: ${initialData.useMipmaps ? 'ON' : 'OFF'} | UI Mipmaps: ${initialData.useInterfaceMipmaps ? 'ON' : 'OFF'}`;

            function renderTemplateStatus(status) {
                if (!templateInfoEl) return;
                const ready = !!(status && status.ready);
                const localReady = !!(status && status.localElectronRuntimeReady);
                templateInfoEl.textContent = ready
                    ? 'Ready'
                    : (localReady ? 'Missing, can regenerate offline' : 'Missing, needs dependencies');
                templateInfoEl.title = sanitizeText(status && (status.templatePath || status.templateRoot), '');
            }
            renderTemplateStatus(templateStatus);

            gameNameInput.value = defaultGameName;
            versionInput.value = sanitizeText(initialData.version, '1.0.0');
            authorInput.value = sanitizeText(initialData.author, '');
            folderInput.value = defaultBuildFolder;
            descriptionInput.value = sanitizeText(initialData.description, '');
            outputFolderInput.value = defaultOutputFolder;
            iconPathInput.value = normalizeFsPath(initialData.iconPath || '');
            packageProjectCheckbox.checked = initialData.packageProject !== false;

            if (!canUsePicker) {
                browseOutputBtn.disabled = true;
                browseIconBtn.disabled = true;
                browseOutputBtn.title = 'Picker unavailable';
                browseIconBtn.title = 'Picker unavailable';
            }

            let folderManuallyEdited = false;

            function showDialogError(message) {
                if (!message) {
                    errorBox.textContent = '';
                    errorBox.style.display = 'none';
                    return;
                }
                errorBox.textContent = message;
                errorBox.style.display = 'block';
            }

            function cleanup(result) {
                windowRef.removeEventListener('keydown', onKeyDown, true);
                overlay.remove();
                resolve(result);
            }

            function submit() {
                const gameName = sanitizeText(gameNameInput.value, defaultGameName);
                const version = sanitizeText(versionInput.value, '1.0.0');
                const author = sanitizeText(authorInput.value, '');
                const description = sanitizeText(descriptionInput.value, '');
                const outputFolder = normalizeFsPath(outputFolderInput.value);
                const iconPath = normalizeFsPath(iconPathInput.value);
                const buildFolderName = sanitizeFolderName(folderInput.value, sanitizeFolderName(`${gameName}-Windows`, 'windows-build'));

                if (!gameName) {
                    showDialogError('Game name is required.');
                    gameNameInput.focus();
                    return;
                }
                if (!outputFolder) {
                    showDialogError('Please select an output folder.');
                    outputFolderInput.focus();
                    return;
                }
                if (iconPath && !/\.(ico|png|jpe?g|webp|bmp|gif|svg)$/i.test(iconPath)) {
                    showDialogError('Icon must be an image file.');
                    iconPathInput.focus();
                    return;
                }

                const projectRoot = normalizeFsPath(initialData.projectRoot || '');
                const requestedBuildRoot = joinPath(outputFolder, buildFolderName);
                if (projectRoot && isSameOrDescendantPath(requestedBuildRoot, projectRoot)) {
                    showDialogError('Choose an output folder outside the project folder to avoid recursive export.');
                    outputFolderInput.focus();
                    return;
                }

                showDialogError('');
                try {
                    windowRef.localStorage.setItem('edge.windowsBuild.packageProject', packageProjectCheckbox.checked ? '1' : '0');
                } catch (_error) {}
                cleanup({
                    gameName,
                    version,
                    author,
                    description,
                    outputFolder,
                    iconPath,
                    requestedFolderName: buildFolderName,
                    packageProject: !!packageProjectCheckbox.checked,
                    fullscreen: !!fullscreenCheckbox.checked,
                    repairTemplate: !!repairTemplateCheckbox.checked,
                    openFolderOnFinish: !!openFolderCheckbox.checked
                });
            }

            function onKeyDown(event) {
                if (documentRef.getElementById('modal-overlay')?.style.display === 'flex') return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    cleanup(null);
                    return;
                }
                if (event.key === 'Enter' && event.target && event.target.tagName !== 'TEXTAREA') {
                    event.preventDefault();
                    submit();
                }
            }

            gameNameInput.addEventListener('input', () => {
                if (folderManuallyEdited) return;
                folderInput.value = sanitizeFolderName(`${gameNameInput.value}-Windows`, 'windows-build');
            });
            folderInput.addEventListener('input', () => {
                folderManuallyEdited = true;
            });

            browseOutputBtn.onclick = () => {
                if (!canUsePicker) return;
                const startPath = normalizeFsPath(outputFolderInput.value || defaultOutputFolder || initialData.projectRoot || 'C:/');
                showPicker('Select Windows Build Output Folder', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    outputFolderInput.value = normalizeFsPath(pickedPath);
                    showDialogError('');
                });
            };

            browseIconBtn.onclick = () => {
                if (!canUsePicker) return;
                const currentIconPath = normalizeFsPath(iconPathInput.value);
                const startPath = normalizeFsPath((currentIconPath && getParentPath(currentIconPath)) || initialData.projectRoot || outputFolderInput.value || 'C:/');
                showPicker('Select Windows Build Icon', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    iconPathInput.value = normalizeFsPath(pickedPath);
                    showDialogError('');
                }, ['.ico', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg'], { confirmLabel: 'Use Icon' });
            };

            clearIconBtn.onclick = () => {
                iconPathInput.value = '';
                showDialogError('');
            };

            repairNowBtn.onclick = async () => {
                repairNowBtn.disabled = true;
                showDialogError('');
                templateInfoEl.textContent = 'Repairing...';
                try {
                    const data = await ensureWindowsRuntimeTemplate(true);
                    renderTemplateStatus(await getWindowsBuildTemplateStatus());
                    notifyUser(data.repaired ? 'Windows build template repaired.' : 'Windows build template already ready.');
                } catch (error) {
                    renderTemplateStatus(await getWindowsBuildTemplateStatus());
                    showDialogError('Template repair failed: ' + resolveErrorMessage(error));
                } finally {
                    repairNowBtn.disabled = false;
                }
            };

            cancelBtn.onclick = () => cleanup(null);
            closeBtn.onclick = () => cleanup(null);
            submitBtn.onclick = () => submit();

            overlay.addEventListener('mousedown', (event) => {
                if (event.target === overlay) cleanup(null);
            });

            windowRef.addEventListener('keydown', onKeyDown, true);
            windowRef.setTimeout(() => gameNameInput.focus(), 20);
        });
    }

    async function openAndroidBuildDialog(initialData = {}) {
        ensureWebBuildDialogStyles();

        const previous = documentRef.getElementById('android-build-overlay');
        if (previous) previous.remove();
        let toolchainStatus = await getAndroidBuildToolchainStatus();

        return new Promise((resolve) => {
            const defaultGameName = sanitizeText(initialData.gameName, 'EDGEGame');
            const defaultBuildFolder = sanitizeFolderName(
                initialData.buildFolderName || `${defaultGameName}-Android`,
                'android-build'
            );
            const defaultOutputFolder = normalizeFsPath(initialData.outputFolder || '');
            const canUsePicker = typeof showPicker === 'function';

            const overlay = documentRef.createElement('div');
            overlay.id = 'android-build-overlay';
            overlay.innerHTML = `
                <div id="web-build-box" role="dialog" aria-modal="true" aria-label="Build For Android">
                    <div id="web-build-header">
                        <div id="web-build-title">Build &gt; For Android</div>
                        <button id="android-build-close" type="button" title="Close">x</button>
                    </div>
                    <div id="web-build-body">
                        <div class="web-build-grid">
                            <label class="web-build-field">
                                <span>Game Name</span>
                                <input id="android-build-game-name" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Build Folder Name</span>
                                <input id="android-build-folder" class="web-build-input" type="text" maxlength="120">
                            </label>
                            <label class="web-build-field">
                                <span>Version Name</span>
                                <input id="android-build-version-name" class="web-build-input" type="text" maxlength="40">
                            </label>
                            <label class="web-build-field">
                                <span>Version Code</span>
                                <input id="android-build-version-code" class="web-build-input" type="number" min="1" max="2100000000" step="1">
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Android Package ID</span>
                                <input id="android-build-package-id" class="web-build-input" type="text" maxlength="180" placeholder="com.studio.game">
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Description</span>
                                <textarea id="android-build-description" class="web-build-textarea" maxlength="300"></textarea>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Output Folder</span>
                                <div class="web-build-folder-row">
                                    <input id="android-build-output-folder" class="web-build-input" type="text" placeholder="C:/...">
                                    <button id="android-build-browse-output" class="web-build-btn" type="button">Choose...</button>
                                </div>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>App Icon <small style="font-weight:500;text-transform:none;letter-spacing:0;color:var(--editor-text-soft,#9a9a9a);">PNG, JPG or WebP; square image recommended</small></span>
                                <div class="web-build-folder-row">
                                    <input id="android-build-icon-path" class="web-build-input" type="text" placeholder="Optional; EDGE icon used by default">
                                    <button id="android-build-browse-icon" class="web-build-btn" type="button">Choose...</button>
                                    <button id="android-build-clear-icon" class="web-build-btn" type="button">Clear</button>
                                </div>
                            </label>
                            <label class="web-build-field">
                                <span>Icon Background</span>
                                <input id="android-build-icon-background" class="web-build-input" type="color" value="#0b1020">
                            </label>
                            <label class="web-build-field">
                                <span>Splash Background</span>
                                <input id="android-build-splash-background" class="web-build-input" type="color" value="#070a12">
                            </label>
                            <label class="web-build-field">
                                <span>Orientation</span>
                                <select id="android-build-orientation" class="web-build-input">
                                    <option value="unspecified">Automatic</option>
                                    <option value="sensorLandscape">Landscape</option>
                                    <option value="sensorPortrait">Portrait</option>
                                </select>
                            </label>
                            <label class="web-build-field">
                                <span>APK Type</span>
                                <select id="android-build-type" class="web-build-input">
                                    <option value="debug">Testing APK (automatic debug signature)</option>
                                    <option value="release">Release APK (your keystore)</option>
                                </select>
                            </label>
                            <div id="android-build-release-signing" class="web-build-field web-build-span-2" style="display:none;gap:10px;">
                                <span>Release Signing</span>
                                <div class="web-build-folder-row">
                                    <input id="android-build-keystore-path" class="web-build-input" type="text" placeholder="Keystore file (.jks or .keystore)">
                                    <button id="android-build-browse-keystore" class="web-build-btn" type="button">Choose...</button>
                                </div>
                                <div class="web-build-grid">
                                    <input id="android-build-key-alias" class="web-build-input" type="text" placeholder="Key alias" autocomplete="off">
                                    <input id="android-build-store-password" class="web-build-input" type="password" placeholder="Keystore password" autocomplete="new-password">
                                    <input id="android-build-key-password" class="web-build-input web-build-span-2" type="password" placeholder="Key password" autocomplete="new-password">
                                </div>
                                <small style="color:var(--editor-text-soft,#9a9a9a);">Passwords are sent only to the local build process and are not saved in the project or build metadata.</small>
                            </div>
                            <label class="web-build-field web-build-span-2">
                                <span>Project Files</span>
                                <label class="web-build-check">
                                    <input id="android-build-package-project" type="checkbox">
                                    Pack project into one EDGE pack (loose files use less peak memory on Android)
                                </label>
                            </label>
                            <label class="web-build-field web-build-span-2">
                                <span>Finish</span>
                                <label class="web-build-check">
                                    <input id="android-build-open-folder" type="checkbox" checked>
                                    Show generated APK in Explorer
                                </label>
                            </label>
                        </div>
                        <div id="web-build-runtime-box">
                            <div id="web-build-runtime-title">Android Toolchain</div>
                            <div class="web-build-runtime-line"><span>Status</span><b id="android-build-info-status"></b></div>
                            <div class="web-build-runtime-line"><span>JDK</span><b id="android-build-info-java"></b></div>
                            <div class="web-build-runtime-line"><span>Android SDK</span><b id="android-build-info-sdk"></b></div>
                            <div class="web-build-runtime-line"><span>Target</span><b id="android-build-info-target"></b></div>
                            <div class="web-build-runtime-line"><span>Player</span><b>Kotlin + Android System WebView</b></div>
                        </div>
                        <div id="web-build-error"></div>
                    </div>
                    <div id="web-build-footer">
                        <button id="android-build-refresh-tools" class="web-build-btn" type="button">Refresh Tools</button>
                        <button id="android-build-cancel" class="web-build-btn" type="button">Cancel</button>
                        <button id="android-build-submit" class="web-build-btn" type="button">Generate APK</button>
                    </div>
                </div>
            `;
            documentRef.body.appendChild(overlay);

            const byId = (id) => overlay.querySelector(`#${id}`);
            const gameNameInput = byId('android-build-game-name');
            const folderInput = byId('android-build-folder');
            const versionNameInput = byId('android-build-version-name');
            const versionCodeInput = byId('android-build-version-code');
            const packageIdInput = byId('android-build-package-id');
            const descriptionInput = byId('android-build-description');
            const outputFolderInput = byId('android-build-output-folder');
            const iconPathInput = byId('android-build-icon-path');
            const iconBackgroundInput = byId('android-build-icon-background');
            const splashBackgroundInput = byId('android-build-splash-background');
            const orientationInput = byId('android-build-orientation');
            const buildTypeInput = byId('android-build-type');
            const signingPanel = byId('android-build-release-signing');
            const keystorePathInput = byId('android-build-keystore-path');
            const keyAliasInput = byId('android-build-key-alias');
            const storePasswordInput = byId('android-build-store-password');
            const keyPasswordInput = byId('android-build-key-password');
            const packageProjectCheckbox = byId('android-build-package-project');
            const openFolderCheckbox = byId('android-build-open-folder');
            const errorBox = byId('web-build-error');

            gameNameInput.value = defaultGameName;
            folderInput.value = defaultBuildFolder;
            versionNameInput.value = sanitizeText(initialData.version, '1.0.0');
            versionCodeInput.value = String(Math.max(1, Number(initialData.versionCode) || 1));
            packageIdInput.value = sanitizeText(initialData.applicationId, defaultAndroidApplicationId(defaultGameName));
            descriptionInput.value = sanitizeText(initialData.description, '');
            outputFolderInput.value = defaultOutputFolder;
            iconPathInput.value = normalizeFsPath(initialData.iconPath || '');
            packageProjectCheckbox.checked = initialData.packageProject === true;

            if (!canUsePicker) {
                ['android-build-browse-output', 'android-build-browse-icon', 'android-build-browse-keystore'].forEach((id) => {
                    const button = byId(id);
                    button.disabled = true;
                    button.title = 'Picker unavailable';
                });
            }

            function showDialogError(message) {
                errorBox.textContent = message || '';
                errorBox.style.display = message ? 'block' : 'none';
            }

            function renderToolchainStatus(status) {
                const missing = Array.isArray(status && status.missing) ? status.missing : [];
                const submitButton = byId('android-build-submit');
                byId('android-build-info-status').textContent = status && status.ready
                    ? 'Ready'
                    : `Missing: ${missing.join(', ') || 'unknown tools'}`;
                byId('android-build-info-java').textContent = status && status.javaHome
                    ? `JDK ${status.javaVersion || '17+'} | ${status.javaHome}`
                    : 'Not found';
                byId('android-build-info-sdk').textContent = sanitizeText(status && status.sdkRoot, 'Not found');
                byId('android-build-info-target').textContent = status && status.compileSdk
                    ? `API ${status.compileSdk} | Min API ${status.minSdk || 24} | Gradle ${status.gradleVersion || '9.5.0'}`
                    : 'Install an Android SDK Platform and Build-Tools';
                submitButton.disabled = !(status && status.ready);
                submitButton.title = submitButton.disabled
                    ? 'Install the missing Android tools, then choose Refresh Tools.'
                    : 'Compile an installable Android APK';
            }
            renderToolchainStatus(toolchainStatus);

            function cleanup(result) {
                windowRef.removeEventListener('keydown', onKeyDown, true);
                overlay.remove();
                resolve(result);
            }

            function submit() {
                const gameName = sanitizeText(gameNameInput.value, defaultGameName);
                const buildFolderName = sanitizeFolderName(
                    folderInput.value,
                    sanitizeFolderName(`${gameName}-Android`, 'android-build')
                );
                const versionName = sanitizeText(versionNameInput.value, '1.0.0');
                const versionCode = Math.trunc(Number(versionCodeInput.value));
                const applicationId = String(packageIdInput.value || '').trim().toLowerCase();
                const outputFolder = normalizeFsPath(outputFolderInput.value);
                const iconPath = normalizeFsPath(iconPathInput.value);
                const buildType = buildTypeInput.value === 'release' ? 'release' : 'debug';

                if (!gameName) return showDialogError('Game name is required.');
                if (!/^[0-9A-Za-z][0-9A-Za-z._+\-]{0,39}$/.test(versionName)) {
                    versionNameInput.focus();
                    return showDialogError('Version name must use 1-40 letters, numbers, dots, underscores, +, or -.');
                }
                if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
                    versionCodeInput.focus();
                    return showDialogError('Version code must be an integer between 1 and 2100000000.');
                }
                if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(applicationId)) {
                    packageIdInput.focus();
                    return showDialogError('Package ID must look like com.studio.game and use only letters, numbers, or underscores.');
                }
                if (!outputFolder) {
                    outputFolderInput.focus();
                    return showDialogError('Please select an output folder.');
                }
                if (iconPath && !/\.(png|jpe?g|webp)$/i.test(iconPath)) {
                    iconPathInput.focus();
                    return showDialogError('Android icon must be PNG, JPG, JPEG, or WebP.');
                }

                const requestedBuildRoot = joinPath(outputFolder, buildFolderName);
                const projectRoot = normalizeFsPath(initialData.projectRoot || '');
                if (projectRoot && isSameOrDescendantPath(requestedBuildRoot, projectRoot)) {
                    outputFolderInput.focus();
                    return showDialogError('Choose an output folder outside the project folder.');
                }

                const signing = {
                    keystorePath: normalizeFsPath(keystorePathInput.value),
                    keyAlias: String(keyAliasInput.value || '').trim(),
                    storePassword: String(storePasswordInput.value || ''),
                    keyPassword: String(keyPasswordInput.value || '')
                };
                if (buildType === 'release' && Object.values(signing).some((value) => !value)) {
                    return showDialogError('Release builds require a keystore, alias, keystore password, and key password.');
                }

                try {
                    windowRef.localStorage.setItem('edge.androidBuild.packageProject', packageProjectCheckbox.checked ? '1' : '0');
                } catch (_error) {}
                showDialogError('');
                cleanup({
                    gameName,
                    versionName,
                    versionCode,
                    applicationId,
                    description: sanitizeText(descriptionInput.value, ''),
                    outputFolder,
                    requestedFolderName: buildFolderName,
                    iconPath,
                    iconBackground: String(iconBackgroundInput.value || '#0b1020'),
                    splashBackground: String(splashBackgroundInput.value || '#070a12'),
                    orientation: orientationInput.value || 'unspecified',
                    buildType,
                    signing,
                    packageProject: !!packageProjectCheckbox.checked,
                    openFolderOnFinish: !!openFolderCheckbox.checked
                });
            }

            function onKeyDown(event) {
                if (documentRef.getElementById('modal-overlay')?.style.display === 'flex') return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    cleanup(null);
                }
            }

            let folderManuallyEdited = false;
            let packageManuallyEdited = false;
            gameNameInput.addEventListener('input', () => {
                if (!folderManuallyEdited) {
                    folderInput.value = sanitizeFolderName(`${gameNameInput.value}-Android`, 'android-build');
                }
                if (!packageManuallyEdited) packageIdInput.value = defaultAndroidApplicationId(gameNameInput.value);
            });
            folderInput.addEventListener('input', () => { folderManuallyEdited = true; });
            packageIdInput.addEventListener('input', () => { packageManuallyEdited = true; });
            buildTypeInput.addEventListener('change', () => {
                signingPanel.style.display = buildTypeInput.value === 'release' ? 'flex' : 'none';
            });

            byId('android-build-browse-output').onclick = () => {
                if (!canUsePicker) return;
                const startPath = normalizeFsPath(outputFolderInput.value || defaultOutputFolder || initialData.projectRoot || 'C:/');
                showPicker('Select Android Build Output Folder', startPath, (pickedPath) => {
                    if (pickedPath) outputFolderInput.value = normalizeFsPath(pickedPath);
                });
            };
            byId('android-build-browse-icon').onclick = () => {
                if (!canUsePicker) return;
                const current = normalizeFsPath(iconPathInput.value);
                const startPath = normalizeFsPath((current && getParentPath(current)) || initialData.projectRoot || 'C:/');
                showPicker('Select Android App Icon', startPath, (pickedPath) => {
                    if (pickedPath) iconPathInput.value = normalizeFsPath(pickedPath);
                }, ['.png', '.jpg', '.jpeg', '.webp'], { confirmLabel: 'Use Icon' });
            };
            byId('android-build-clear-icon').onclick = () => { iconPathInput.value = ''; };
            byId('android-build-browse-keystore').onclick = () => {
                if (!canUsePicker) return;
                const current = normalizeFsPath(keystorePathInput.value);
                const startPath = normalizeFsPath((current && getParentPath(current)) || initialData.projectRoot || 'C:/');
                showPicker('Select Android Release Keystore', startPath, (pickedPath) => {
                    if (pickedPath) keystorePathInput.value = normalizeFsPath(pickedPath);
                }, ['.jks', '.keystore', '.p12', '.pfx'], { confirmLabel: 'Use Keystore' });
            };
            byId('android-build-refresh-tools').onclick = async () => {
                byId('android-build-refresh-tools').disabled = true;
                toolchainStatus = await getAndroidBuildToolchainStatus();
                renderToolchainStatus(toolchainStatus);
                byId('android-build-refresh-tools').disabled = false;
            };
            byId('android-build-cancel').onclick = () => cleanup(null);
            byId('android-build-close').onclick = () => cleanup(null);
            byId('android-build-submit').onclick = () => submit();
            overlay.addEventListener('mousedown', (event) => {
                if (event.target === overlay) cleanup(null);
            });
            windowRef.addEventListener('keydown', onKeyDown, true);
            windowRef.setTimeout(() => gameNameInput.focus(), 20);
        });
    }

    function buildWebReadme(buildConfig) {
        const projectContentLine = buildConfig.package && buildConfig.package.enabled
            ? '- project.edgepack: packaged game project assets with lightweight XOR protection'
            : '- project/: exported game project assets';
        const launcherContentLine = buildConfig.launcher && buildConfig.launcher.executable
            ? `- ${buildConfig.launcher.executable}: custom-icon launcher for run.bat`
            : '';
        const lines = [
            `${buildConfig.gameName} - Web Build`,
            '',
            'This folder was generated by EDGE Editor.',
            '',
            'Contents:',
            '- index.html: entry point to run the game in browser',
            projectContentLine,
            '- engine/: runtime engine files',
            '- build-config.json: build metadata and runtime settings',
            '- run.bat: starts a local test server on an available port',
            ...(launcherContentLine ? [launcherContentLine] : []),
            '',
            'Run locally with a static server:',
            '1. Double-click run.bat',
            '2. Or run manually: python -m http.server 8081',
            '3. Open: http://localhost:8081',
            '',
            'Metadata:',
            `- Name: ${buildConfig.gameName}`,
            `- Version: ${buildConfig.version}`,
            `- Author: ${buildConfig.author || 'N/A'}`,
            `- Generated At: ${buildConfig.generatedAt}`
        ];
        return lines.join('\n');
    }

    function buildWindowsReadme(buildConfig) {
        const gameName = sanitizeText(buildConfig && buildConfig.gameName, 'EDGE Game');
        const projectContentLine = buildConfig.package && buildConfig.package.enabled
            ? '- resources/app/game/project.edgepack: packaged game project assets with lightweight XOR protection'
            : '- resources/app/game/project/: exported game project assets';
        const lines = [
            `${gameName} - Windows Build`,
            '',
            'This folder was generated by EDGE Editor.',
            '',
            'Run:',
            `- Double-click ${gameName}.exe`,
            '',
            'Contents:',
            '- *.exe: Windows desktop launcher',
            '- resources/app/: packaged EDGE game player',
            projectContentLine,
            '- resources/app/game/engine/: runtime engine files',
            '- resources/app/game/build-config.json: game metadata and runtime settings',
            '',
            'Notes:',
            '- Keep the .exe beside the generated resources/ folder.',
            '- The game runs from a local Electron runtime and does not need the editor or Python server.',
            '',
            'Metadata:',
            `- Name: ${buildConfig.gameName}`,
            `- Version: ${buildConfig.version}`,
            `- Author: ${buildConfig.author || 'N/A'}`,
            `- Generated At: ${buildConfig.generatedAt}`
        ];
        return lines.join('\n');
    }

    function buildWebLauncherBat(buildConfig) {
        const gameName = sanitizeText(buildConfig && buildConfig.gameName, 'EDGE Web Game');
        const cacheKey = encodeURIComponent(String(buildConfig?.assetCacheKey || buildConfig?.generatedAt || Date.now()));
        return [
            '@echo off',
            'setlocal',
            'cd /d "%~dp0"',
            'set "EDGE_PORT="',
            'for /f "delims=" %%P in (\'powershell -NoProfile -Command "$listener=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,0);$listener.Start();$port=$listener.LocalEndpoint.Port;$listener.Stop();Write-Output $port"\') do set "EDGE_PORT=%%P"',
            'if not defined EDGE_PORT set "EDGE_PORT=8081"',
            `set "EDGE_URL=http://127.0.0.1:%EDGE_PORT%/?v=${cacheKey}"`,
            `echo Starting ${gameName} on %EDGE_URL%`,
            'start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 750; Start-Process \'%EDGE_URL%\'"',
            'python -m http.server %EDGE_PORT% --bind 127.0.0.1',
            'if errorlevel 1 (',
            '    echo.',
            '    echo Python was not found or the selected port could not be opened.',
            '    pause',
            ')',
            'endlocal'
        ].join('\r\n');
    }

    function buildWebIndexHtml(buildConfig) {
        const serializedConfig = serializeJsonForScript(buildConfig);
        const gameName = escapeHtml(buildConfig.gameName || 'EDGE Web Game');
        const gameDescription = escapeHtml(buildConfig.description || '');
        const importCacheKey = encodeURIComponent(String(buildConfig.assetCacheKey || buildConfig.generatedAt || Date.now()));

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, user-scalable=no">
    <meta name="description" content="${gameDescription}">
    <title>${gameName}</title>
    <style>
        :root { color-scheme: dark; }
        html, body {
            margin: 0;
            width: 100%;
            height: 100%;
            overflow: hidden;
            background: #000;
            font-family: "Segoe UI", sans-serif;
        }
        #game-canvas {
            width: 100vw;
            height: 100vh;
            display: block;
            touch-action: none;
        }
        #loading {
            position: fixed;
            inset: 0;
            overflow: hidden;
            background: #000;
            z-index: 10050;
        }
        #loading #EDGE-loading-track {
            position: absolute;
            left: 3%;
            top: 90%;
            width: 94%;
            height: 4px;
            background: #505050;
        }
        #loading #EDGE-loading-fill {
            height: 100%;
            width: 0%;
            background: #fff;
        }
        #loading.is-error {
            display: flex;
            align-items: center;
            justify-content: center;
            color: #fff;
            font: 16px Arial, sans-serif;
            text-align: center;
            padding: 24px;
            box-sizing: border-box;
        }
        #fps-counter {
            position: fixed;
            top: 10px;
            right: 10px;
            background: rgba(20, 20, 20, 0.4);
            color: #ddd;
            padding: 10px;
            border-radius: 4px;
            font-family: "Consolas", monospace;
            font-size: 11px;
            z-index: 10001;
            pointer-events: none;
            display: none;
            border: 1px solid rgba(255, 255, 255, 0.1);
            backdrop-filter: blur(8px);
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.5);
            min-width: 160px;
            max-width: calc(100vw - 20px);
            max-height: calc(100vh - 20px);
            overflow-y: auto;
            overflow-x: hidden;
            box-sizing: border-box;
            overflow-wrap: anywhere;
            word-break: break-word;
            white-space: normal;
            line-height: 1.4;
        }
    </style>
</head>
<body>
    <div id="loading" role="progressbar" aria-label="Loading game" aria-valuenow="0"><div id="EDGE-loading-track"><div id="EDGE-loading-fill"></div></div></div>
    <div id="fps-counter">0 FPS</div>
    <canvas id="game-canvas"></canvas>

    <script id="EDGE-build-config" type="application/json">${serializedConfig}</script>

    <script type="importmap">
        {
            "imports": {
                "three": "./engine/Runtime.js?v=${importCacheKey}",
                "three/addons/": "./engine/addons/"
            }
        }
    </script>

    <script type="module">
        import * as THREE from 'three';
        import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
        import { installWebBuildFsBridge } from './engine/core/EdgePackRuntime.js?v=${importCacheKey}';

        const buildConfig = JSON.parse(document.getElementById('EDGE-build-config').textContent || '{}');
        document.title = buildConfig.gameName || 'EDGE Web Game';
        const loadingElement = document.getElementById('loading');
        const setInitialProgress = (percent) => {
            const fill = loadingElement.querySelector('#EDGE-loading-fill');
            if (fill) fill.style.width = String(percent) + '%';
            loadingElement.setAttribute('aria-valuenow', String(percent));
        };
        const showLoadingError = (message) => {
            if (window.engineRef && window.engineRef.runtimeLoadingScreen) {
                window.engineRef.runtimeLoadingScreen.setError(message);
            } else {
                loadingElement.textContent = message;
                loadingElement.classList.add('is-error');
            }
        };

        if (window.EdgeAndroid && !window.edgeHost) {
            const parseNativeResult = (rawValue) => {
                if (rawValue && typeof rawValue === 'object') return rawValue;
                try {
                    return JSON.parse(String(rawValue || '{}'));
                } catch (_error) {
                    return { ok: false, success: false, error: String(rawValue || 'Invalid Android bridge response.') };
                }
            };
            window.edgeHost = Object.freeze({
                platform: 'android',
                exitGame: () => parseNativeResult(window.EdgeAndroid.exitGame()),
                setDisplayMode: (mode) => Promise.resolve(parseNativeResult(window.EdgeAndroid.setDisplayMode(String(mode || 'fullscreen')))),
                writeSaveFile: (request) => Promise.resolve(parseNativeResult(window.EdgeAndroid.writeSaveFile(JSON.stringify(request || {})))),
                readSaveFile: (request) => Promise.resolve(parseNativeResult(window.EdgeAndroid.readSaveFile(JSON.stringify(request || {}))))
            });
            window.edgeAndroid = window.edgeHost;
        }

        window.THREE = THREE;
        window.FBXLoader = FBXLoader;

        const projectRoot = String(buildConfig.projectRoot || 'project').replace(/\\\\/g, '/').replace(/^\\/+/g, '').replace(/\\/+$/g, '');
        const initialScene = String(buildConfig.initialScene || 'scenes/mainScene.scene').replace(/\\\\/g, '/').replace(/^\\/+/g, '');
        const buildAssetCacheKey = encodeURIComponent(String(buildConfig.assetCacheKey || buildConfig.generatedAt || Date.now()));
        window.projectRoot = projectRoot;
        window.__EDGEBuildConfig = buildConfig;
        window.__EDGEBuildAssetCacheKey = buildAssetCacheKey;

        await installWebBuildFsBridge(buildConfig);

        const { Engine, getRuntimeConsoleBridge } = await import('./engine/core/Engine.js?v=' + buildAssetCacheKey);
        setInitialProgress(5);
        getRuntimeConsoleBridge({
            windowRef: window,
            isEditorMode: false,
            projectRoot
        })?.activate();

        import('./engine/libs/rapier.js?v=' + buildAssetCacheKey).then(RAPIER => {
            window.RAPIER = RAPIER;
            return RAPIER.init();
        }).then(async () => {
            setInitialProgress(10);
            const canvas = document.getElementById('game-canvas');
            const renderSettings = buildConfig.render || {};
            const useAA = renderSettings.antialias !== false;
            const useMip = renderSettings.useMipmaps !== false;
            const useInterfaceMip = renderSettings.useInterfaceMipmaps !== false;
            const useVsync = renderSettings.vsync !== false;

            const engine = new Engine(canvas, false, {
                antialias: useAA,
                useMipmaps: useMip,
                useInterfaceMipmaps: useInterfaceMip
            });
            window.engineRef = engine;
            engine.runtimeLoadingScreen.adoptElement(loadingElement);
            engine.runtimeLoadingScreen.setProgress(10);
            if (engine.loop) engine.loop.vsync = useVsync;

            if (renderSettings.showFPS === true) {
                engine.showFPS = true;
                const fpsEl = document.getElementById('fps-counter');
                if (fpsEl) fpsEl.style.display = 'block';
            }

            const resScale = Number.isFinite(Number(renderSettings.internalRes))
                ? Number(renderSettings.internalRes)
                : 1.0;
            if (engine.renderer) {
                engine.renderer.setPixelRatio(window.devicePixelRatio * resScale);
                if (!useAA) {
                    canvas.style.imageRendering = 'pixelated';
                    canvas.style.imageRendering = 'crisp-edges';
                }
            }

            const fpsLimit = Number.isFinite(Number(renderSettings.fpsLimit))
                ? Number(renderSettings.fpsLimit)
                : 0;
            if (engine.loop) engine.loop.targetFPS = fpsLimit;

            engine.initPhysics();
            await loadGameScene(engine);
        }).catch((error) => {
            console.error('Initialization error:', error);
            showLoadingError('Error: ' + (error && error.message ? error.message : String(error)));
        });

        async function loadGameScene(engine) {
            try {
                const gcPath = projectRoot + '/gameController.json';
                const gcResponse = await fetch('/fs/read?path=' + encodeURIComponent(gcPath));
                const fallbackGCData = {
                    initialScene: initialScene,
                    globalLogicPath: String(buildConfig.globalLogicPath || '').replace(/\\\\/g, '/').replace(/^\\/+/g, ''),
                    globalScripts: Array.isArray(buildConfig.globalScripts) ? buildConfig.globalScripts : [],
                    loadingScreen: buildConfig.loadingScreen || null
                };
                if (gcResponse.ok) {
                    const gcData = await gcResponse.json();
                    window.gcData = {
                        ...fallbackGCData,
                        ...(gcData || {})
                    };
                } else {
                    window.gcData = fallbackGCData;
                }

                if (engine.applyInterfaceMipmapSetting) {
                    engine.applyInterfaceMipmapSetting(window.gcData?.useInterfaceMipmaps !== false);
                }
                await engine.runtimeLoadingScreen.configure(window.gcData?.loadingScreen, projectRoot);
                engine.runtimeLoadingScreen.setProgress(15);

                const scenePath = projectRoot + '/' + initialScene;
                const response = await fetch('/fs/read?path=' + encodeURIComponent(scenePath));
                if (!response.ok) {
                    throw new Error('Scene file not found: ' + scenePath);
                }

                const sceneText = await response.text();
                const sceneData = JSON.parse(sceneText);
                engine.runtimeLoadingScreen.setProgress(25);
                await engine.fromJSON(sceneData, {
                    onProgress: (fraction) => engine.runtimeLoadingScreen.setProgress(25 + 55 * fraction)
                });

                if (typeof engine.activateSceneCamera === 'function') {
                    engine.activateSceneCamera(sceneData.initialCamera || '', {
                        fallbackToFirst: true,
                        keepExistingSceneCamera: false
                    });
                }

                await engine.start();

                loadingElement.style.display = 'none';
            } catch (error) {
                console.error('Error loading game scene:', error);
                showLoadingError('Error loading scene: ' + (error && error.message ? error.message : String(error)));
            }
        }

    </script>
</body>
</html>`;
    }

    async function uiBuildForWeb() {
        const projectRoot = normalizeFsPath(windowRef.projectRoot || '');
        if (!projectRoot) {
            notifyUser('No project open!', 'error');
            return;
        }

        try {
            if (await projectSaveController.saveProject({ silentToast: true }) === false) return;
        } catch (error) {
            notifyUser('Save the project before building for Web: ' + resolveErrorMessage(error), 'error');
            return;
        }

        const projectData = await readJsonFile(joinPath(projectRoot, 'projectData.vv'), {});
        const fallbackName = sanitizeText(projectData.name || projectRoot.split('/').filter(Boolean).pop(), 'EDGEGame');
        const fallbackVersion = sanitizeText(projectData.version, '1.0.0');
        const fallbackAuthor = sanitizeText(projectData.author, '');
        const fallbackDescription = sanitizeText(projectData.description, '');

        const gcData = windowRef.gcData || {};
        const initialScene = sanitizeText(gcData.initialScene, 'scenes/mainScene.scene').replace(/^\/+/, '');
        const globalLogicPath = sanitizeText(gcData.globalLogicPath, '').replace(/^\/+/, '');
        const globalScripts = Array.isArray(gcData.globalScripts)
            ? gcData.globalScripts
                .map((entry) => ({
                    path: sanitizeText(typeof entry === 'string' ? entry : entry && entry.path, '').replace(/^\/+/, ''),
                    enabled: !(entry && typeof entry === 'object' && entry.enabled === false)
                }))
                .filter((entry) => entry.path)
            : [];
        const renderInfo = {
            windowWidth: Number.isFinite(Number(gcData.windowWidth)) ? Number(gcData.windowWidth) : 1280,
            windowHeight: Number.isFinite(Number(gcData.windowHeight)) ? Number(gcData.windowHeight) : 720,
            internalRes: Number.isFinite(Number(gcData.internalRes)) ? Number(gcData.internalRes) : 1,
            fpsLimit: Number.isFinite(Number(gcData.fpsLimit)) ? Number(gcData.fpsLimit) : 0,
            antialias: gcData.antialias !== undefined ? !!gcData.antialias : true,
            useMipmaps: gcData.useMipmaps !== undefined ? !!gcData.useMipmaps : true,
            useInterfaceMipmaps: gcData.useInterfaceMipmaps !== undefined ? !!gcData.useInterfaceMipmaps : true,
            vsync: gcData.vsync !== undefined ? !!gcData.vsync : true,
            showFPS: !!(windowRef.engineRef && windowRef.engineRef.showFPS)
        };

        const dialogData = await openWebBuildDialog({
            projectRoot,
            gameName: fallbackName,
            version: fallbackVersion,
            author: fallbackAuthor,
            description: fallbackDescription,
            outputFolder: getParentPath(projectRoot) || projectRoot,
            buildFolderName: sanitizeFolderName(fallbackName, 'web-build'),
            packageProject: (() => {
                try {
                    const storedValue = windowRef.localStorage.getItem('edge.webBuild.packageProject');
                    return storedValue === null ? true : storedValue !== '0';
                } catch (_error) {
                    return true;
                }
            })(),
            initialScene,
            ...renderInfo
        });

        if (!dialogData) return;

        const buildProgress = createWebBuildProgressOverlay('Starting web build...');
        function updateBuildProgress(percent, status, details = '') {
            if (!buildProgress) return;
            buildProgress.setProgress(percent, status, details);
        }
        function mapRangeProgress(rangeStart, rangeEnd, completed, total) {
            const start = Number(rangeStart);
            const end = Number(rangeEnd);
            if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
            const safeTotal = Number(total);
            const safeCompleted = Number(completed);
            if (!Number.isFinite(safeTotal) || safeTotal <= 0 || !Number.isFinite(safeCompleted)) return start;
            const ratio = Math.max(0, Math.min(1, safeCompleted / safeTotal));
            return start + (end - start) * ratio;
        }

        try {
            notifyUser('Generating Web build...');
            updateBuildProgress(4, 'Preparing build output...', 'Validating target folder');

            const requestedBuildRoot = joinPath(dialogData.outputFolder, dialogData.requestedFolderName);
            const finalBuildRoot = await findAvailableBuildRoot(requestedBuildRoot);

            if (isSameOrDescendantPath(finalBuildRoot, projectRoot)) {
                throw new Error('Web build output must stay outside the project folder to avoid recursive copying.');
            }

            await apiPostJson('/api/create_folder', { path: finalBuildRoot }, { allowConflict: true });
            updateBuildProgress(12, 'Output folder ready', finalBuildRoot);
            updateBuildProgress(16, 'Compiling Python scripts...', 'Transcrypt → JavaScript');
            await compilePythonAssetsForBuild(projectRoot);
            let packageConfig = { enabled: false };
            let projectCopyStats;
            if (dialogData.packageProject) {
                notifyUser('Packing project files...');
                updateBuildProgress(24, 'Packing project files...', 'Creating project.edgepack');
                const xorKey = createLightweightXorKey();
                const packageResult = await buildBakedProjectEdgePack(
                    projectRoot,
                    finalBuildRoot,
                    joinPath(finalBuildRoot, 'project.edgepack'),
                    xorKey
                );
                packageConfig = {
                    enabled: true,
                    file: 'project.edgepack',
                    formatVersion: Number(packageResult.formatVersion) || 1,
                    protection: 'xor',
                    xorKey
                };
                projectCopyStats = {
                    fileCount: Number(packageResult.fileCount) || 0,
                    directoryCount: 0,
                    skippedBuildDirs: Number(packageResult.skippedBuildDirs) || 0,
                    packageBytes: Number(packageResult.packageBytes) || 0
                };
                updateBuildProgress(76, 'Project package complete', `${projectCopyStats.fileCount} files | ${projectCopyStats.packageBytes} bytes`);
            } else {
                notifyUser('Copying project files...');
                projectCopyStats = await copyProjectContentsForWebBuild(projectRoot, joinPath(finalBuildRoot, 'project'), {
                    onProgress: (progress) => {
                        if (progress && progress.phase === 'scan') {
                            updateBuildProgress(22, 'Scanning project files...', 'Preparing copy plan');
                            return;
                        }
                        const completed = progress && Number(progress.completed);
                        const total = progress && Number(progress.total);
                        const fileCount = progress && Number(progress.fileCount);
                        const directoryCount = progress && Number(progress.directoryCount);
                        const percent = mapRangeProgress(28, 74, completed, total);
                        let detail = 'Copying project files...';
                        if (Number.isFinite(total) && total > 0) {
                            const safeCompleted = Number.isFinite(completed) ? Math.max(0, Math.trunc(completed)) : 0;
                            const safeTotal = Math.max(0, Math.trunc(total));
                            const safeFileCount = Number.isFinite(fileCount) ? Math.max(0, Math.trunc(fileCount)) : 0;
                            const safeDirectoryCount = Number.isFinite(directoryCount) ? Math.max(0, Math.trunc(directoryCount)) : 0;
                            detail = `Items ${safeCompleted}/${safeTotal} | Files ${safeFileCount} | Folders ${safeDirectoryCount}`;
                        }
                        updateBuildProgress(percent, 'Copying project files...', detail);
                    }
                });
                await bakeProjectTerrains(joinPath(finalBuildRoot, 'project'));
                updateBuildProgress(76, 'Project copy complete', `Files ${projectCopyStats.fileCount} | Folders ${projectCopyStats.directoryCount}`);
            }
            notifyUser('Packaging runtime files...');
            const runtimeCopyStats = await copyRuntimeEngineSubset(finalBuildRoot, {
                onProgress: (progress) => {
                    if (progress && progress.phase === 'scan') {
                        updateBuildProgress(80, 'Resolving runtime dependencies...', 'Collecting required engine modules');
                        return;
                    }
                    const completed = progress && Number(progress.completed);
                    const total = progress && Number(progress.total);
                    const fileCount = progress && Number(progress.fileCount);
                    const extraDirectoryCount = progress && Number(progress.extraDirectoryCount);
                    const percent = mapRangeProgress(82, 92, completed, total);
                    let detail = 'Packaging runtime files...';
                    if (Number.isFinite(total) && total > 0) {
                        const safeCompleted = Number.isFinite(completed) ? Math.max(0, Math.trunc(completed)) : 0;
                        const safeTotal = Math.max(0, Math.trunc(total));
                        const safeFileCount = Number.isFinite(fileCount) ? Math.max(0, Math.trunc(fileCount)) : 0;
                        const safeExtraDirectoryCount = Number.isFinite(extraDirectoryCount) ? Math.max(0, Math.trunc(extraDirectoryCount)) : 0;
                        detail = `Items ${safeCompleted}/${safeTotal} | Files ${safeFileCount} | Asset Folders ${safeExtraDirectoryCount}`;
                    }
                    updateBuildProgress(percent, 'Packaging runtime files...', detail);
                }
            });

            const buildConfig = {
                gameName: dialogData.gameName,
                version: dialogData.version,
                author: dialogData.author,
                description: dialogData.description,
                generatedAt: new Date().toISOString(),
                assetCacheKey: Date.now().toString(36),
                projectRoot: 'project',
                projectAbsoluteRoot: projectRoot,
                package: packageConfig,
                launcher: dialogData.iconPath
                    ? {
                        batch: 'run.bat',
                        executable: sanitizeWindowsFileName(dialogData.gameName, 'EDGE Web Game') + '.exe',
                        icon: 'embedded'
                    }
                    : { batch: 'run.bat', executable: '', icon: '' },
                initialScene,
                globalLogicPath,
                globalScripts,
                loadingScreen: gcData.loadingScreen || null,
                render: renderInfo
            };

            const generatedBuildFiles = [
                { name: 'build-config.json', content: JSON.stringify(buildConfig, null, 2) },
                { name: 'index.html', content: buildWebIndexHtml(buildConfig) },
                { name: 'README.txt', content: buildWebReadme(buildConfig) },
                { name: 'run.bat', content: buildWebLauncherBat(buildConfig) }
            ];

            for (let i = 0; i < generatedBuildFiles.length; i++) {
                const fileDef = generatedBuildFiles[i];
                await writeTextFile(joinPath(finalBuildRoot, fileDef.name), fileDef.content);
                const percent = mapRangeProgress(94, 99, i + 1, generatedBuildFiles.length);
                updateBuildProgress(percent, 'Writing build files...', `${fileDef.name} (${i + 1}/${generatedBuildFiles.length})`);
            }

            if (dialogData.iconPath) {
                updateBuildProgress(99, 'Creating web launcher...', buildConfig.launcher.executable);
                await createWebBuildLauncher(finalBuildRoot, dialogData.gameName, dialogData.iconPath);
            }

            if (finalBuildRoot !== requestedBuildRoot) {
                notifyUser('Target folder was in use. Build created at: ' + finalBuildRoot);
            }
            if (projectCopyStats.skippedBuildDirs > 0) {
                notifyUser(`Ignored ${projectCopyStats.skippedBuildDirs} old web build folder(s) inside the project.`);
            }
            notifyUser(`Runtime packaged: ${runtimeCopyStats.fileCount} files + ${runtimeCopyStats.extraDirectoryCount} asset folders.`);
            notifyUser('Web build complete: ' + finalBuildRoot);
            updateBuildProgress(100, 'Web build complete', finalBuildRoot);

            if (dialogData.openFolderOnFinish) {
                windowRef.fetch('/api/show_in_explorer', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: joinPath(finalBuildRoot, buildConfig.launcher.executable || 'index.html')
                    })
                }).catch(() => undefined);
            }

            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 700);
        } catch (error) {
            console.error('Web build failed:', error);
            notifyUser('Web build failed: ' + resolveErrorMessage(error), 'error');
            updateBuildProgress(100, 'Web build failed', resolveErrorMessage(error));
            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 2200);
        }
    }

    async function uiBuildForWindows() {
        const projectRoot = normalizeFsPath(windowRef.projectRoot || '');
        if (!projectRoot) {
            notifyUser('No project open!', 'error');
            return;
        }

        try {
            if (await projectSaveController.saveProject({ silentToast: true }) === false) return;
        } catch (error) {
            notifyUser('Save the project before building for Windows: ' + resolveErrorMessage(error), 'error');
            return;
        }

        const projectData = await readJsonFile(joinPath(projectRoot, 'projectData.vv'), {});
        const fallbackName = sanitizeText(projectData.name || projectRoot.split('/').filter(Boolean).pop(), 'EDGEGame');
        const fallbackVersion = sanitizeText(projectData.version, '1.0.0');
        const fallbackAuthor = sanitizeText(projectData.author, '');
        const fallbackDescription = sanitizeText(projectData.description, '');

        const gcData = windowRef.gcData || {};
        const initialScene = sanitizeText(gcData.initialScene, 'scenes/mainScene.scene').replace(/^\/+/, '');
        const globalLogicPath = sanitizeText(gcData.globalLogicPath, '').replace(/^\/+/, '');
        const globalScripts = Array.isArray(gcData.globalScripts)
            ? gcData.globalScripts
                .map((entry) => ({
                    path: sanitizeText(typeof entry === 'string' ? entry : entry && entry.path, '').replace(/^\/+/, ''),
                    enabled: !(entry && typeof entry === 'object' && entry.enabled === false)
                }))
                .filter((entry) => entry.path)
            : [];
        const renderInfo = {
            windowWidth: Number.isFinite(Number(gcData.windowWidth)) ? Number(gcData.windowWidth) : 1280,
            windowHeight: Number.isFinite(Number(gcData.windowHeight)) ? Number(gcData.windowHeight) : 720,
            internalRes: Number.isFinite(Number(gcData.internalRes)) ? Number(gcData.internalRes) : 1,
            fpsLimit: Number.isFinite(Number(gcData.fpsLimit)) ? Number(gcData.fpsLimit) : 0,
            antialias: gcData.antialias !== undefined ? !!gcData.antialias : true,
            useMipmaps: gcData.useMipmaps !== undefined ? !!gcData.useMipmaps : true,
            useInterfaceMipmaps: gcData.useInterfaceMipmaps !== undefined ? !!gcData.useInterfaceMipmaps : true,
            vsync: gcData.vsync !== undefined ? !!gcData.vsync : true,
            showFPS: !!(windowRef.engineRef && windowRef.engineRef.showFPS)
        };

        const dialogData = await openWindowsBuildDialog({
            projectRoot,
            gameName: fallbackName,
            version: fallbackVersion,
            author: fallbackAuthor,
            description: fallbackDescription,
            outputFolder: getParentPath(projectRoot) || projectRoot,
            buildFolderName: sanitizeFolderName(`${fallbackName}-Windows`, 'windows-build'),
            packageProject: (() => {
                try {
                    const storedValue = windowRef.localStorage.getItem('edge.windowsBuild.packageProject');
                    return storedValue === null ? true : storedValue !== '0';
                } catch (_error) {
                    return true;
                }
            })(),
            initialScene,
            ...renderInfo
        });

        if (!dialogData) return;

        const buildProgress = createWebBuildProgressOverlay(
            'Starting Windows build...',
            'Building Project For Windows',
            'Windows build progress'
        );
        function updateBuildProgress(percent, status, details = '') {
            if (!buildProgress) return;
            buildProgress.setProgress(percent, status, details);
        }
        function mapRangeProgress(rangeStart, rangeEnd, completed, total) {
            const start = Number(rangeStart);
            const end = Number(rangeEnd);
            const safeTotal = Number(total);
            const safeCompleted = Number(completed);
            if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
            if (!Number.isFinite(safeTotal) || safeTotal <= 0 || !Number.isFinite(safeCompleted)) return start;
            const ratio = Math.max(0, Math.min(1, safeCompleted / safeTotal));
            return start + (end - start) * ratio;
        }

        try {
            notifyUser('Generating Windows build...');
            updateBuildProgress(4, 'Preparing Windows output...', 'Validating target folder');

            const requestedBuildRoot = joinPath(dialogData.outputFolder, dialogData.requestedFolderName);
            const finalBuildRoot = await findAvailableBuildRoot(requestedBuildRoot);

            if (isSameOrDescendantPath(finalBuildRoot, projectRoot)) {
                throw new Error('Windows build output must stay outside the project folder to avoid recursive copying.');
            }

            const buildConfig = {
                gameName: dialogData.gameName,
                version: dialogData.version,
                author: dialogData.author,
                description: dialogData.description,
                generatedAt: new Date().toISOString(),
                assetCacheKey: Date.now().toString(36),
                projectRoot: 'project',
                projectAbsoluteRoot: projectRoot,
                package: { enabled: false },
                initialScene,
                globalLogicPath,
                globalScripts,
                loadingScreen: gcData.loadingScreen || null,
                fullscreen: !!dialogData.fullscreen,
                appId: `com.edge.game.${sanitizeFolderName(dialogData.gameName, 'edge-game').toLowerCase()}`,
                platform: 'windows',
                render: renderInfo
            };

            updateBuildProgress(10, 'Preparing Windows template...', 'Checking local Electron runtime');
            const templateInfo = await ensureWindowsRuntimeTemplate(dialogData.repairTemplate);
            if (templateInfo.repaired) {
                notifyUser('Windows build template was regenerated.');
            }

            updateBuildProgress(14, 'Copying Windows runtime...', finalBuildRoot);
            await copyWindowsRuntimeToOutput(templateInfo.runtimePath, finalBuildRoot);
            const exeName = sanitizeWindowsFileName(dialogData.gameName, 'EDGE Game') + '.exe';
            const exePath = joinPath(finalBuildRoot, exeName);
            await apiPostJson('/api/rename', {
                oldPath: joinPath(finalBuildRoot, 'electron.exe'),
                newPath: exePath
            });
            const gameBuildRoot = joinPath(finalBuildRoot, 'resources/app/game');
            updateBuildProgress(18, 'Windows player ready', gameBuildRoot);

            updateBuildProgress(20, 'Compiling Python scripts...', 'Transcrypt → JavaScript');
            await compilePythonAssetsForBuild(projectRoot);

            let projectCopyStats;
            if (dialogData.packageProject) {
                notifyUser('Packing project files...');
                updateBuildProgress(24, 'Packing project files...', 'Creating resources/app/game/project.edgepack');
                const xorKey = createLightweightXorKey();
                const packageResult = await buildBakedProjectEdgePack(
                    projectRoot,
                    gameBuildRoot,
                    joinPath(gameBuildRoot, 'project.edgepack'),
                    xorKey
                );
                buildConfig.package = {
                    enabled: true,
                    file: 'project.edgepack',
                    formatVersion: Number(packageResult.formatVersion) || 1,
                    protection: 'xor',
                    xorKey
                };
                projectCopyStats = {
                    fileCount: Number(packageResult.fileCount) || 0,
                    directoryCount: 0,
                    skippedBuildDirs: Number(packageResult.skippedBuildDirs) || 0,
                    packageBytes: Number(packageResult.packageBytes) || 0
                };
                updateBuildProgress(70, 'Project package complete', `${projectCopyStats.fileCount} files | ${projectCopyStats.packageBytes} bytes`);
            } else {
                notifyUser('Copying project files...');
                projectCopyStats = await copyProjectContentsForWebBuild(projectRoot, joinPath(gameBuildRoot, 'project'), {
                    onProgress: (progress) => {
                        if (progress && progress.phase === 'scan') {
                            updateBuildProgress(24, 'Scanning project files...', 'Preparing copy plan');
                            return;
                        }
                        const completed = progress && Number(progress.completed);
                        const total = progress && Number(progress.total);
                        const fileCount = progress && Number(progress.fileCount);
                        const directoryCount = progress && Number(progress.directoryCount);
                        const percent = mapRangeProgress(28, 68, completed, total);
                        let detail = 'Copying project files...';
                        if (Number.isFinite(total) && total > 0) {
                            const safeCompleted = Number.isFinite(completed) ? Math.max(0, Math.trunc(completed)) : 0;
                            const safeTotal = Math.max(0, Math.trunc(total));
                            const safeFileCount = Number.isFinite(fileCount) ? Math.max(0, Math.trunc(fileCount)) : 0;
                            const safeDirectoryCount = Number.isFinite(directoryCount) ? Math.max(0, Math.trunc(directoryCount)) : 0;
                            detail = `Items ${safeCompleted}/${safeTotal} | Files ${safeFileCount} | Folders ${safeDirectoryCount}`;
                        }
                        updateBuildProgress(percent, 'Copying project files...', detail);
                    }
                });
                await bakeProjectTerrains(joinPath(gameBuildRoot, 'project'));
                updateBuildProgress(70, 'Project copy complete', `Files ${projectCopyStats.fileCount} | Folders ${projectCopyStats.directoryCount}`);
            }

            await writeWindowsPlayerApp(finalBuildRoot, buildConfig, dialogData.iconPath);
            try {
                updateBuildProgress(72, 'Applying executable metadata...', exePath);
                await editWindowsExeResources(exePath, buildConfig, dialogData.iconPath);
            } catch (error) {
                notifyUser('Could not apply executable metadata/icon: ' + resolveErrorMessage(error), 'error');
            }
            notifyUser('Packaging runtime files...');
            const runtimeCopyStats = await copyRuntimeEngineSubset(gameBuildRoot, {
                onProgress: (progress) => {
                    if (progress && progress.phase === 'scan') {
                        updateBuildProgress(74, 'Resolving runtime dependencies...', 'Collecting required engine modules');
                        return;
                    }
                    const completed = progress && Number(progress.completed);
                    const total = progress && Number(progress.total);
                    const fileCount = progress && Number(progress.fileCount);
                    const extraDirectoryCount = progress && Number(progress.extraDirectoryCount);
                    const percent = mapRangeProgress(76, 90, completed, total);
                    let detail = 'Packaging runtime files...';
                    if (Number.isFinite(total) && total > 0) {
                        const safeCompleted = Number.isFinite(completed) ? Math.max(0, Math.trunc(completed)) : 0;
                        const safeTotal = Math.max(0, Math.trunc(total));
                        const safeFileCount = Number.isFinite(fileCount) ? Math.max(0, Math.trunc(fileCount)) : 0;
                        const safeExtraDirectoryCount = Number.isFinite(extraDirectoryCount) ? Math.max(0, Math.trunc(extraDirectoryCount)) : 0;
                        detail = `Items ${safeCompleted}/${safeTotal} | Files ${safeFileCount} | Asset Folders ${safeExtraDirectoryCount}`;
                    }
                    updateBuildProgress(percent, 'Packaging runtime files...', detail);
                }
            });

            const generatedBuildFiles = [
                { path: joinPath(gameBuildRoot, 'build-config.json'), name: 'game/build-config.json', content: JSON.stringify(buildConfig, null, 2) },
                { path: joinPath(gameBuildRoot, 'index.html'), name: 'game/index.html', content: buildWebIndexHtml(buildConfig) },
                { path: joinPath(finalBuildRoot, 'README.txt'), name: 'README.txt', content: buildWindowsReadme(buildConfig) }
            ];

            for (let i = 0; i < generatedBuildFiles.length; i++) {
                const fileDef = generatedBuildFiles[i];
                await writeTextFile(fileDef.path, fileDef.content);
                const percent = mapRangeProgress(92, 99, i + 1, generatedBuildFiles.length);
                updateBuildProgress(percent, 'Writing Windows build files...', `${fileDef.name} (${i + 1}/${generatedBuildFiles.length})`);
            }

            if (finalBuildRoot !== requestedBuildRoot) {
                notifyUser('Target folder was in use. Build created at: ' + finalBuildRoot);
            }
            if (projectCopyStats.skippedBuildDirs > 0) {
                notifyUser(`Ignored ${projectCopyStats.skippedBuildDirs} old web build folder(s) inside the project.`);
            }
            notifyUser(`Runtime packaged: ${runtimeCopyStats.fileCount} files + ${runtimeCopyStats.extraDirectoryCount} asset folders.`);
            notifyUser('Windows build complete: ' + finalBuildRoot);
            updateBuildProgress(100, 'Windows build complete', exePath);

            if (dialogData.openFolderOnFinish) {
                windowRef.fetch('/api/show_in_explorer', {
                    method: 'POST',
                    body: JSON.stringify({ path: exePath })
                }).catch(() => undefined);
            }

            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 900);
        } catch (error) {
            console.error('Windows build failed:', error);
            notifyUser('Windows build failed: ' + resolveErrorMessage(error), 'error');
            updateBuildProgress(100, 'Windows build failed', resolveErrorMessage(error));
            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 2600);
        }
    }

    async function uiBuildForAndroid() {
        const projectRoot = normalizeFsPath(windowRef.projectRoot || '');
        if (!projectRoot) {
            notifyUser('No project open!', 'error');
            return;
        }

        try {
            if (await projectSaveController.saveProject({ silentToast: true }) === false) return;
        } catch (error) {
            notifyUser('Save the project before building for Android: ' + resolveErrorMessage(error), 'error');
            return;
        }

        const projectData = await readJsonFile(joinPath(projectRoot, 'projectData.vv'), {});
        const fallbackName = sanitizeText(
            projectData.name || projectRoot.split('/').filter(Boolean).pop(),
            'EDGEGame'
        );
        const fallbackVersion = sanitizeText(projectData.version, '1.0.0');
        const fallbackDescription = sanitizeText(projectData.description, '');
        const gcData = windowRef.gcData || {};
        const initialScene = sanitizeText(gcData.initialScene, 'scenes/mainScene.scene').replace(/^\/+/, '');
        const globalLogicPath = sanitizeText(gcData.globalLogicPath, '').replace(/^\/+/, '');
        const globalScripts = Array.isArray(gcData.globalScripts)
            ? gcData.globalScripts
                .map((entry) => ({
                    path: sanitizeText(typeof entry === 'string' ? entry : entry && entry.path, '').replace(/^\/+/, ''),
                    enabled: !(entry && typeof entry === 'object' && entry.enabled === false)
                }))
                .filter((entry) => entry.path)
            : [];
        const renderInfo = {
            windowWidth: Number.isFinite(Number(gcData.windowWidth)) ? Number(gcData.windowWidth) : 1280,
            windowHeight: Number.isFinite(Number(gcData.windowHeight)) ? Number(gcData.windowHeight) : 720,
            internalRes: Number.isFinite(Number(gcData.internalRes)) ? Number(gcData.internalRes) : 1,
            fpsLimit: Number.isFinite(Number(gcData.fpsLimit)) ? Number(gcData.fpsLimit) : 0,
            antialias: gcData.antialias !== undefined ? !!gcData.antialias : true,
            useMipmaps: gcData.useMipmaps !== undefined ? !!gcData.useMipmaps : true,
            useInterfaceMipmaps: gcData.useInterfaceMipmaps !== undefined ? !!gcData.useInterfaceMipmaps : true,
            vsync: gcData.vsync !== undefined ? !!gcData.vsync : true,
            showFPS: !!(windowRef.engineRef && windowRef.engineRef.showFPS)
        };

        const dialogData = await openAndroidBuildDialog({
            projectRoot,
            gameName: fallbackName,
            version: fallbackVersion,
            versionCode: Number(projectData.androidVersionCode) || 1,
            applicationId: sanitizeText(projectData.androidApplicationId, defaultAndroidApplicationId(fallbackName)),
            description: fallbackDescription,
            outputFolder: getParentPath(projectRoot) || projectRoot,
            buildFolderName: sanitizeFolderName(`${fallbackName}-Android`, 'android-build'),
            packageProject: (() => {
                try {
                    return windowRef.localStorage.getItem('edge.androidBuild.packageProject') === '1';
                } catch (_error) {
                    return false;
                }
            })(),
            initialScene,
            ...renderInfo
        });
        if (!dialogData) return;

        const buildProgress = createWebBuildProgressOverlay(
            'Starting Android build...',
            'Building Project For Android',
            'Android build progress'
        );
        const updateBuildProgress = (percent, status, details = '') => {
            if (buildProgress) buildProgress.setProgress(percent, status, details);
        };
        const mapRangeProgress = (rangeStart, rangeEnd, completed, total) => {
            const safeTotal = Number(total);
            const safeCompleted = Number(completed);
            if (!Number.isFinite(safeTotal) || safeTotal <= 0 || !Number.isFinite(safeCompleted)) {
                return Number(rangeStart) || 0;
            }
            const ratio = Math.max(0, Math.min(1, safeCompleted / safeTotal));
            return Number(rangeStart) + (Number(rangeEnd) - Number(rangeStart)) * ratio;
        };

        try {
            updateBuildProgress(3, 'Checking Android tools...', 'JDK, Android SDK and build template');
            const toolchain = await getAndroidBuildToolchainStatus();
            if (!toolchain.ready) {
                const missing = Array.isArray(toolchain.missing) ? toolchain.missing.join(', ') : 'required tools';
                throw new Error(
                    `Android toolchain is not ready: ${missing}. Install Android Studio with JDK 17-26, an SDK Platform, and SDK Build-Tools, then use Refresh Tools.`
                );
            }

            const requestedBuildRoot = joinPath(dialogData.outputFolder, dialogData.requestedFolderName);
            const finalBuildRoot = await findAvailableBuildRoot(requestedBuildRoot);
            if (isSameOrDescendantPath(finalBuildRoot, projectRoot)) {
                throw new Error('Android build output must stay outside the project folder.');
            }
            await apiPostJson('/api/create_folder', { path: finalBuildRoot }, { allowConflict: true });
            const payloadRoot = joinPath(finalBuildRoot, '.edge-android-payload');
            await apiPostJson('/api/create_folder', { path: payloadRoot }, { allowConflict: true });

            updateBuildProgress(10, 'Compiling Python scripts...', 'Transcrypt → JavaScript');
            await compilePythonAssetsForBuild(projectRoot);

            let packageConfig = { enabled: false };
            let projectCopyStats;
            if (dialogData.packageProject) {
                updateBuildProgress(18, 'Packing project files...', 'Creating project.edgepack');
                const xorKey = createLightweightXorKey();
                const packageResult = await buildBakedProjectEdgePack(
                    projectRoot,
                    payloadRoot,
                    joinPath(payloadRoot, 'project.edgepack'),
                    xorKey
                );
                packageConfig = {
                    enabled: true,
                    file: 'project.edgepack',
                    formatVersion: Number(packageResult.formatVersion) || 1,
                    protection: 'xor',
                    xorKey
                };
                projectCopyStats = {
                    fileCount: Number(packageResult.fileCount) || 0,
                    directoryCount: 0,
                    skippedBuildDirs: Number(packageResult.skippedBuildDirs) || 0,
                    packageBytes: Number(packageResult.packageBytes) || 0
                };
                updateBuildProgress(58, 'Project package complete', `${projectCopyStats.fileCount} files`);
            } else {
                projectCopyStats = await copyProjectContentsForWebBuild(
                    projectRoot,
                    joinPath(payloadRoot, 'project'),
                    {
                        onProgress: (progress) => {
                            const percent = mapRangeProgress(20, 57, progress && progress.completed, progress && progress.total);
                            const completed = Math.max(0, Math.trunc(Number(progress && progress.completed) || 0));
                            const total = Math.max(0, Math.trunc(Number(progress && progress.total) || 0));
                            updateBuildProgress(percent, 'Copying project files...', total ? `${completed}/${total} items` : 'Scanning project');
                        }
                    }
                );
                await bakeProjectTerrains(joinPath(payloadRoot, 'project'));
                updateBuildProgress(58, 'Project copy complete', `${projectCopyStats.fileCount} files`);
            }

            const runtimeCopyStats = await copyRuntimeEngineSubset(payloadRoot, {
                onProgress: (progress) => {
                    const percent = mapRangeProgress(61, 77, progress && progress.completed, progress && progress.total);
                    updateBuildProgress(percent, 'Packaging runtime files...', `${Number(progress && progress.fileCount) || 0} files`);
                }
            });

            const buildConfig = {
                gameName: dialogData.gameName,
                version: dialogData.versionName,
                versionName: dialogData.versionName,
                versionCode: dialogData.versionCode,
                description: dialogData.description,
                generatedAt: new Date().toISOString(),
                assetCacheKey: Date.now().toString(36),
                projectRoot: 'project',
                projectAbsoluteRoot: projectRoot,
                package: packageConfig,
                initialScene,
                globalLogicPath,
                globalScripts,
                loadingScreen: gcData.loadingScreen || null,
                fullscreen: true,
                appId: dialogData.applicationId,
                applicationId: dialogData.applicationId,
                platform: 'android',
                orientation: dialogData.orientation,
                render: renderInfo
            };
            await writeTextFile(joinPath(payloadRoot, 'build-config.json'), JSON.stringify(buildConfig, null, 2));
            await writeTextFile(joinPath(payloadRoot, 'index.html'), buildWebIndexHtml(buildConfig));

            updateBuildProgress(80, 'Compiling native Android player...', `API ${toolchain.compileSdk} | Gradle ${toolchain.gradleVersion}`);
            const result = await requestAndroidApkBuild({
                payloadRoot,
                outputRoot: finalBuildRoot,
                iconPath: dialogData.iconPath,
                metadata: {
                    ...buildConfig,
                    buildType: dialogData.buildType,
                    iconBackground: dialogData.iconBackground,
                    splashBackground: dialogData.splashBackground
                },
                signing: dialogData.buildType === 'release' ? dialogData.signing : {}
            });

            updateBuildProgress(100, 'Android APK complete', result.apkPath);
            notifyUser(`Android build complete: ${result.apkPath}`);
            notifyUser(`Runtime packaged: ${runtimeCopyStats.fileCount} files + ${runtimeCopyStats.extraDirectoryCount} asset folders.`);
            if (projectCopyStats.skippedBuildDirs > 0) {
                notifyUser(`Ignored ${projectCopyStats.skippedBuildDirs} old build folder(s) inside the project.`);
            }
            if (dialogData.openFolderOnFinish) {
                windowRef.fetch('/api/show_in_explorer', {
                    method: 'POST',
                    body: JSON.stringify({ path: result.apkPath })
                }).catch(() => undefined);
            }
            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 1000);
        } catch (error) {
            console.error('Android build failed:', error);
            notifyUser('Android build failed: ' + resolveErrorMessage(error), 'error');
            updateBuildProgress(100, 'Android build failed', resolveErrorMessage(error));
            windowRef.setTimeout(() => {
                if (buildProgress && !buildProgress.isClosed()) buildProgress.close();
            }, 3500);
        }
    }

    windowRef.uiBuildForWeb = uiBuildForWeb;
    windowRef.uiBuildForWindows = uiBuildForWindows;
    windowRef.uiBuildForAndroid = uiBuildForAndroid;

    const controller = {
        projectSceneController,
        projectAssetCreationController,
        projectImportController,
        gameControllerUIController,
        gameControllerDataController,
        projectManagerController,
        projectLifecycleController,
        projectSaveController,
        projectPlayController,
        uiBuildForWeb,
        uiBuildForWindows,
        uiBuildForAndroid
    };

    windowRef.__projectWorkflowBootstrapController = controller;
    setEditorContextValue('projectWorkflowBootstrapController', controller);
    return controller;
}
