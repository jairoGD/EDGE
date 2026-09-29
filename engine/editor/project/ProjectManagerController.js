import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createProjectManagerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const storageRef = options.storage || windowRef?.localStorage || { getItem: () => null, setItem: () => {} };
    const recentProjectsKey = options.recentProjectsKey || 'vertexEDGE_recentProjects';

    if (!windowRef || !documentRef) return null;
    if (windowRef.__projectManagerController) return windowRef.__projectManagerController;

    const uiNewProject = (...args) => {
        if (typeof options.uiNewProject === 'function') return options.uiNewProject(...args);
        if (typeof windowRef.uiNewProject === 'function') return windowRef.uiNewProject(...args);
        return undefined;
    };
    const uiOpenProject = (...args) => {
        if (typeof options.uiOpenProject === 'function') return options.uiOpenProject(...args);
        if (typeof windowRef.uiOpenProject === 'function') return windowRef.uiOpenProject(...args);
        return undefined;
    };
    const openProjectInternal = (...args) => {
        if (typeof options.openProjectInternal === 'function') return options.openProjectInternal(...args);
        if (typeof windowRef.openProjectInternal === 'function') return windowRef.openProjectInternal(...args);
        return undefined;
    };

    function getRecentProjects() {
        try {
            const stored = storageRef.getItem(recentProjectsKey);
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('Error loading recent projects:', error);
            return [];
        }
    }

    function saveRecentProjects(projects) {
        try {
            storageRef.setItem(recentProjectsKey, JSON.stringify(projects));
        } catch (error) {
            console.error('Error saving recent projects:', error);
        }
    }

    function refreshRecentProjectsList() {
        const contentDiv = documentRef.getElementById('recent-projects-list');
        if (!contentDiv) return;

        const projects = getRecentProjects();
        if (projects.length === 0) {
            contentDiv.innerHTML = '<div class="no-recent-projects">No recent projects</div>';
            return;
        }

        contentDiv.innerHTML = '';
        projects.forEach((project) => {
            const item = documentRef.createElement('div');
            item.className = 'recent-project-item';
            item.innerHTML = `
                <div class="recent-project-info">
                    <div class="recent-project-name">${project.name}</div>
                    <div class="recent-project-path">${project.path}</div>
                </div>
                <button class="recent-project-delete" onclick="event.stopPropagation(); pmDeleteProject('${project.path.replace(/\\/g, '\\\\')}')">Delete</button>
            `;
            item.onclick = () => pmOpenRecentProject(project.path, project.name);
            contentDiv.appendChild(item);
        });
    }

    function addRecentProject(name, path) {
        let projects = getRecentProjects();
        projects = projects.filter((project) => project.path !== path);
        projects.unshift({
            name,
            path,
            lastOpened: new Date().toISOString()
        });
        if (projects.length > 10) projects = projects.slice(0, 10);
        saveRecentProjects(projects);
        refreshRecentProjectsList();
    }

    function pmDeleteProject(path) {
        let projects = getRecentProjects();
        projects = projects.filter((project) => project.path !== path);
        saveRecentProjects(projects);
        refreshRecentProjectsList();
    }

    function showProjectManager() {
        const overlay = documentRef.getElementById('project-manager-overlay');
        if (!overlay) return;
        const backButton = documentRef.getElementById('pm-back-to-project');
        if (backButton) backButton.hidden = !windowRef.projectRoot;
        overlay.style.display = 'flex';
        refreshRecentProjectsList();
    }

    function hideProjectManager() {
        const overlay = documentRef.getElementById('project-manager-overlay');
        if (!overlay) return;
        overlay.style.display = 'none';
    }

    function pmBackToProject() {
        if (!windowRef.projectRoot) return;
        hideProjectManager();
    }

    function pmNewProject() {
        uiNewProject();
    }

    function pmOpenProject() {
        uiOpenProject();
    }

    function pmOpenRecentProject(path, _name) {
        openProjectInternal(path);
    }

    function installGlobals() {
        windowRef.getRecentProjects = getRecentProjects;
        windowRef.saveRecentProjects = saveRecentProjects;
        windowRef.refreshRecentProjectsList = refreshRecentProjectsList;
        windowRef.addRecentProject = addRecentProject;
        windowRef.pmDeleteProject = pmDeleteProject;
        windowRef.showProjectManager = showProjectManager;
        windowRef.hideProjectManager = hideProjectManager;
        windowRef.pmBackToProject = pmBackToProject;
        windowRef.pmNewProject = pmNewProject;
        windowRef.pmOpenProject = pmOpenProject;
        windowRef.pmOpenRecentProject = pmOpenRecentProject;
    }

    const controller = {
        getRecentProjects,
        saveRecentProjects,
        refreshRecentProjectsList,
        addRecentProject,
        pmDeleteProject,
        showProjectManager,
        hideProjectManager,
        pmBackToProject,
        pmNewProject,
        pmOpenProject,
        pmOpenRecentProject,
        installGlobals
    };

    installGlobals();
    windowRef.__projectManagerController = controller;
    setEditorContextValue('projectManagerController', controller);
    return controller;
}



