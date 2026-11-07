import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const PROJECT_TAGS_STORAGE_KEY_PREFIX = 'EDGE_project_tags:';
const DEFAULT_PROJECT_TAGS = ['Untagged', 'Player', 'Enemy','Projectile','Obstacle'];
const DEFAULT_INSPECTOR_SECTION_STATE = {
    general: true,
    sceneSettings: true,
    sceneSky: false,
    sceneSkyBackground: false,
    sceneSkyAtmosphere: false,
    sceneSkySun: false,
    sceneSkyMoon: false,
    sceneSkyStars: false,
    sceneSkyClouds: false,
    scenePostProcess: true,
    transform: true,
    modelMaterial: true,
    physics: true,
    scripts: true,
    camera: true,
    audio: true,
    matBase: true,
    matPBR: true,
    matLayers: true
};
const INSPECTOR_RENDER_SUB_TABS = ['model', 'material', 'texture'];

function normalizeProjectTagsStorageId(projectRoot) {
    return String(projectRoot || '')
        .trim()
        .replace(/\\/g, '/')
        .replace(/\/+$/g, '')
        .toLowerCase();
}

function getProjectTagsStorageKey(projectRoot) {
    const projectId = normalizeProjectTagsStorageId(projectRoot);
    return `${PROJECT_TAGS_STORAGE_KEY_PREFIX}${projectId || '__no_project__'}`;
}

function normalizeProjectTags(tags) {
    if (!Array.isArray(tags)) return [...DEFAULT_PROJECT_TAGS];
    const unique = [];
    const seen = new Set();
    tags.forEach((entry) => {
        const text = String(entry || '').trim();
        if (!text || seen.has(text)) return;
        seen.add(text);
        unique.push(text);
    });
    return unique.length > 0 ? unique : [...DEFAULT_PROJECT_TAGS];
}

function loadProjectTags(storage, storageKey) {
    try {
        const raw = storage && typeof storage.getItem === 'function'
            ? storage.getItem(storageKey)
            : null;
        const parsed = raw ? JSON.parse(raw) : null;
        return normalizeProjectTags(parsed);
    } catch (error) {
        return [...DEFAULT_PROJECT_TAGS];
    }
}

function saveProjectTags(storage, storageKey, tags) {
    if (!storage || typeof storage.setItem !== 'function') return tags;
    storage.setItem(storageKey, JSON.stringify(tags));
    return tags;
}

function getAvailableInspectorTabsForObject(obj) {
    const tabs = ['scene', 'data', 'logic'];
    if (!obj) return tabs;

    if (obj.type === 'GameObject' || obj.type === 'SpriteObj' || obj.type === 'Terrain' || obj.type === 'Text3D' || obj.type === 'Camera' || obj.type === 'DirectionalLight' || obj.type === 'PointLight' || obj.type === 'SpotLight' || obj.type === 'LightProbeGrid' || obj.type === 'ParticleEmitter' || obj.type === 'TrailRenderer') {
        tabs.push('render');
    }

    if (obj.type === 'GameObject' || obj.type === 'SpriteObj') {
        tabs.push('physics');
    }

    if (obj.type === 'Speaker') {
        tabs.push('audio');
    }

    return tabs;
}

function normalizeInspectorRenderSubTab(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return INSPECTOR_RENDER_SUB_TABS.includes(normalized) ? normalized : 'model';
}

export function createInspectorShellController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const storage = options.storage || (windowRef ? windowRef.localStorage : null);

    if (!windowRef) return null;
    if (windowRef.__inspectorShellController) return windowRef.__inspectorShellController;

    windowRef.inspectorSectionState = Object.assign(
        {},
        DEFAULT_INSPECTOR_SECTION_STATE,
        windowRef.inspectorSectionState || {}
    );

    if (typeof windowRef.inspectorTab !== 'string' || !windowRef.inspectorTab) {
        windowRef.inspectorTab = 'data';
    }
    windowRef.inspectorRenderSubTab = normalizeInspectorRenderSubTab(windowRef.inspectorRenderSubTab);

    function getActiveProjectTagsStorageKey() {
        return getProjectTagsStorageKey(windowRef.projectRoot || '');
    }

    function getProjectTagsFromGCData() {
        const gcData = windowRef.gcData;
        if (!gcData || typeof gcData !== 'object') return null;
        if (!Array.isArray(gcData.projectTags) || gcData.projectTags.length === 0) return null;
        return normalizeProjectTags(gcData.projectTags);
    }

    function setProjectTagsToGCData(tags) {
        const normalized = normalizeProjectTags(tags);
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') {
            windowRef.gcData = {};
        }
        windowRef.gcData.projectTags = [...normalized];
        return normalized;
    }

    function reloadProjectTagsForCurrentProject() {
        const storageKey = getActiveProjectTagsStorageKey();
        windowRef.__projectTagsStorageKey = storageKey;
        const gcTags = getProjectTagsFromGCData();
        if (gcTags) {
            windowRef.projectTags = [...gcTags];
            saveProjectTags(storage, storageKey, windowRef.projectTags);
            return windowRef.projectTags;
        }
        windowRef.projectTags = loadProjectTags(storage, storageKey);
        setProjectTagsToGCData(windowRef.projectTags);
        return windowRef.projectTags;
    }

    function ensureProjectTagsForCurrentProject() {
        const storageKey = getActiveProjectTagsStorageKey();
        if (windowRef.__projectTagsStorageKey !== storageKey || !Array.isArray(windowRef.projectTags)) {
            return reloadProjectTagsForCurrentProject();
        }
        return windowRef.projectTags;
    }

    ensureProjectTagsForCurrentProject();

    function refreshInspector() {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
    }

    function getInspectorSectionState() {
        return windowRef.inspectorSectionState;
    }

    function getInspectorTab() {
        return windowRef.inspectorTab;
    }

    function setInspectorTab(tab) {
        windowRef.inspectorTab = tab;
        refreshInspector();
        return tab;
    }

    function getInspectorRenderSubTab() {
        windowRef.inspectorRenderSubTab = normalizeInspectorRenderSubTab(windowRef.inspectorRenderSubTab);
        return windowRef.inspectorRenderSubTab;
    }

    function setInspectorRenderSubTab(tab) {
        const nextTab = normalizeInspectorRenderSubTab(tab);
        if (windowRef.inspectorRenderSubTab === nextTab) return nextTab;
        windowRef.inspectorRenderSubTab = nextTab;
        refreshInspector();
        return nextTab;
    }

    function toggleInspectorSection(key) {
        windowRef.inspectorSectionState[key] = windowRef.inspectorSectionState[key] === false;
        refreshInspector();
        return windowRef.inspectorSectionState[key];
    }

    function getProjectTags() {
        return ensureProjectTagsForCurrentProject();
    }

    function persistProjectTags() {
        const storageKey = getActiveProjectTagsStorageKey();
        windowRef.projectTags = normalizeProjectTags(windowRef.projectTags || []);
        windowRef.__projectTagsStorageKey = storageKey;
        setProjectTagsToGCData(windowRef.projectTags);
        const saved = saveProjectTags(storage, storageKey, windowRef.projectTags);
        if (windowRef.projectRoot && typeof windowRef.saveGameControllerData === 'function') {
            Promise.resolve(windowRef.saveGameControllerData({ silentToast: true })).catch(() => { });
        }
        return saved;
    }

    function addProjectTag(tag) {
        const normalizedTag = typeof tag === 'string' ? tag.trim() : '';
        const projectTags = ensureProjectTagsForCurrentProject();
        if (!normalizedTag || projectTags.includes(normalizedTag)) return false;
        projectTags.push(normalizedTag);
        persistProjectTags();
        return true;
    }

    function removeProjectTag(tag) {
        const projectTags = ensureProjectTagsForCurrentProject();
        const beforeLength = projectTags.length;
        windowRef.projectTags = projectTags.filter((entry) => entry !== tag);
        if (windowRef.projectTags.length !== beforeLength) {
            persistProjectTags();
            return true;
        }
        return false;
    }

    function createInspectorSection(title, content, sectionKey) {
        const isOpen = windowRef.inspectorSectionState[sectionKey] !== false;
        const arrow = isOpen ? '&#x25BE;' : '&#x25B8;';
        const displayStyle = isOpen ? 'block' : 'none';

        return `
            <div class="inspector-section">
                <button type="button"
                        class="section-header inspector-section-header"
                        onclick="window.toggleInspectorSection('${sectionKey}')"
                        aria-expanded="${isOpen ? 'true' : 'false'}">
                    <span class="ins-section-arrow">${arrow}</span>
                    <span class="ins-section-title">${title}</span>
                </button>
                <div id="section-${sectionKey}" class="inspector-section-content" style="display: ${displayStyle};">
                    ${content}
                </div>
            </div>
        `;
    }

    function buildInspectorTabs(showObjectTabs = false, obj = null) {
        const activeTab = showObjectTabs ? windowRef.inspectorTab : 'scene';
        const sceneTab = { key: 'scene', icon: 'scene.svg', tooltip: 'Scene' };
        const dataTab = { key: 'data', icon: 'info.svg', tooltip: 'Data' };
        const tabs = [];

        if (showObjectTabs) {
            const availableTabs = getAvailableInspectorTabsForObject(obj);
            const objectTabs = [
                { key: 'render', icon: 'render.svg', tooltip: 'Render' },
                { key: 'physics', icon: 'physic.svg', tooltip: 'Physics' },
                { key: 'logic', icon: 'logic.svg', tooltip: 'Logic' },
                { key: 'audio', icon: 'speaker.svg', tooltip: 'Audio' }
            ].filter((tab) => availableTabs.includes(tab.key));

            // Keep Data pinned to the far left while Scene stays on the right side.
            if (availableTabs.includes(dataTab.key)) tabs.push(dataTab);
            tabs.push(...objectTabs);
            if (availableTabs.includes(sceneTab.key)) tabs.push(sceneTab);
        } else {
            tabs.push(sceneTab);
        }

        const tabsClass = showObjectTabs ? 'inspector-tabs' : 'inspector-tabs inspector-tabs-single';

        return `
            <div class="${tabsClass}">
                ${tabs.map((tab) => `
                    <div class="ins-tab ${activeTab === tab.key ? 'active' : ''}" onclick="window.setInspectorTab('${tab.key}')">
                        <span class="ins-tab-icon" style="--ins-tab-icon: url('engine/editor/ui/icons/${tab.icon}');" aria-hidden="true"></span>
                        <div class="ins-tab-tooltip">${tab.tooltip}</div>
                    </div>
                `).join('')}
            </div>
            <div class="inspector-tab-content">
        `;
    }

    const controller = {
        getInspectorSectionState,
        getInspectorTab,
        setInspectorTab,
        getInspectorRenderSubTab,
        setInspectorRenderSubTab,
        toggleInspectorSection,
        getProjectTags,
        reloadProjectTagsForCurrentProject,
        persistProjectTags,
        addProjectTag,
        removeProjectTag,
        createInspectorSection,
        buildInspectorTabs,
        getAvailableInspectorTabsForObject,
        installGlobals() {
            windowRef.setInspectorTab = setInspectorTab;
            windowRef.getInspectorRenderSubTab = getInspectorRenderSubTab;
            windowRef.setInspectorRenderSubTab = setInspectorRenderSubTab;
            windowRef.toggleInspectorSection = toggleInspectorSection;
            windowRef.createInspectorSection = createInspectorSection;
            windowRef.buildInspectorTabs = buildInspectorTabs;
            windowRef.getAvailableInspectorTabsForObject = getAvailableInspectorTabsForObject;
            windowRef.getProjectTags = getProjectTags;
            windowRef.reloadProjectTagsForCurrentProject = reloadProjectTagsForCurrentProject;
            windowRef.persistProjectTags = persistProjectTags;
            windowRef.addProjectTag = addProjectTag;
            windowRef.removeProjectTag = removeProjectTag;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__inspectorShellController = controller;
    setEditorContextValue('inspectorShellController', controller);
    return controller;
}


