import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import { getScriptTemplate, getScriptTemplates } from '../templates/ScriptTemplateCatalog.js?v=2';
import { serializeDatabaseDocument } from '../../shared/DatabaseDocument.js?v=1';
import { createAnimatorDocument } from '../animation/AnimatorDocument.js?v=3';
import { HTML_INTERFACE_TEMPLATE } from '../templates/HTMLInterfaceTemplate.js?v=1';

export function createProjectAssetCreationController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;
    const documentRef = options.documentRef || windowRef?.document || globalThis.document;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__projectAssetCreationController) return windowRef.__projectAssetCreationController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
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

    async function findAvailableTemplatePath(parentPath, filename) {
        const dotIndex = filename.lastIndexOf('.');
        const stem = dotIndex > 0 ? filename.slice(0, dotIndex) : filename;
        const extension = dotIndex > 0 ? filename.slice(dotIndex) : '';

        for (let index = 0; index < 1000; index += 1) {
            const suffix = index === 0 ? '' : `_${String(index).padStart(3, '0')}`;
            const candidateName = `${stem}${suffix}${extension}`;
            const candidatePath = `${parentPath}/${candidateName}`;
            const response = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(candidatePath)}&t=${Date.now()}`);
            if (response.status === 404) return { filename: candidateName, fullPath: candidatePath };
            if (!response.ok) throw new Error(`Could not check template destination (${response.status}).`);
        }

        throw new Error(`Could not find an available filename for ${filename}.`);
    }

    async function uiCreateScriptTemplate(language, templateId) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return false;
        }

        const template = getScriptTemplate(language, templateId);
        if (!template) {
            alertUser(`Script template not found: ${language}/${templateId}`);
            return false;
        }

        try {
            const sourceResponse = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(template.sourcePath)}&t=${Date.now()}`);
            if (!sourceResponse.ok) {
                throw new Error(`Could not read template source (${sourceResponse.status}).`);
            }

            const source = await sourceResponse.text();
            const parentPath = `${projectRoot.replace(/\\/g, '/').replace(/\/$/, '')}/scripts`;
            const destination = await findAvailableTemplatePath(parentPath, template.filename);
            const saveResponse = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: destination.fullPath, content: source })
            });
            const payload = await saveResponse.json().catch(() => ({}));
            if (!saveResponse.ok) {
                throw new Error(payload.error || saveResponse.statusText || 'Failed to save script template.');
            }

            const compilation = payload.compilation || {};
            showToast(
                compilation.status === 'error'
                    ? `Template created with compilation errors: ${destination.filename}`
                    : `Template created: ${destination.filename}`,
                compilation.status === 'error' ? 'error' : 'success'
            );
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('scripteditor');
            }
            if (typeof windowRef.uiScriptEditorLoad === 'function') {
                windowRef.uiScriptEditorLoad(destination.fullPath);
            }
            return true;
        } catch (error) {
            console.error('Error creating script template:', error);
            alertUser('Error creating script template: ' + error.message);
            return false;
        }
    }

    function populatePythonTemplateMenu() {
        const menu = documentRef?.getElementById?.('help-python-templates-menu');
        if (!menu) return false;

        menu.innerHTML = '';
        getScriptTemplates('python').forEach((template) => {
            const item = documentRef.createElement('a');
            item.textContent = template.label;
            item.title = template.description || template.filename;
            item.dataset.templateId = template.id;
            item.addEventListener('click', (event) => {
                event.preventDefault();
                uiCreateScriptTemplate('python', template.id);
            });
            menu.appendChild(item);
        });
        return true;
    }

    function shouldMinifyJsonAsset(path) {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.actionsrc')
            || normalized.endsWith('.mat');
    }

    async function uiAddLogic(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Logic Name:', 'NewLogic')
            : null;
        if (!name) return;

        const filename = name.endsWith('.logic') ? name : name + '.logic';
        const parentPath = targetDir || (projectRoot.replace(/\\/g, '/') + '/logics');
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;

        const defaultLogic = {
            last_node_id: 0,
            last_link_id: 0,
            nodes: [],
            links: [],
            groups: [],
            config: {},
            extra: {},
            version: 0.4
        };

        try {
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: JSON.stringify(defaultLogic, null, 2)
                })
            });

            if (res.ok) {
                showToast('Logic file created: ' + filename);
                loadDirectory(targetDir || (projectRoot.replace(/\\/g, '/') + '/logics'));
            } else {
                alertUser('Failed to create logic file: ' + await res.text());
            }
        } catch (error) {
            console.error('Error creating logic:', error);
            alertUser('Error creating logic: ' + error.message);
        }
    }

    async function uiAddMaterial(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Material Name:', 'NewMaterial')
            : null;
        if (!name) return;

        const filename = name.endsWith('.mat') ? name : name + '.mat';
        const parentPath = targetDir || projectRoot;
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;

        const defaultMat = {
            metadata: { version: 4.5, type: 'Material', generator: 'Material.toJSON' },
            uuid: THREERef.MathUtils.generateUUID(),
            type: 'MeshStandardMaterial',
            color: 16777215,
            roughness: 0.5,
            metalness: 0,
            emissive: 0,
            side: 0
        };

        try {
            const serializedMaterial = shouldMinifyJsonAsset(fullPath)
                ? JSON.stringify(defaultMat)
                : JSON.stringify(defaultMat, null, 2);
            await windowRef.fetch('/api/save', {
                method: 'POST',
                body: JSON.stringify({
                    path: fullPath,
                    content: serializedMaterial
                })
            });

            showToast('Material Created!');
            loadDirectory(parentPath);
        } catch (error) {
            alertUser('Error creating material: ' + error);
        }
    }

    async function uiAddAction(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return false;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Action Name:', 'NewAction')
            : null;
        if (!name) return false;

        const filename = name.toLowerCase().endsWith('.action') ? name : name + '.action';
        const parentPath = targetDir || (projectRoot.replace(/\\/g, '/') + '/actions');
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;
        const defaultAction = {
            name: filename.slice(0, -'.action'.length),
            duration: 0,
            tracks: [],
            uuid: THREERef.MathUtils.generateUUID(),
            blendMode: 2500,
            userData: '{}'
        };

        try {
            const response = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: JSON.stringify(defaultAction)
                })
            });
            if (!response.ok) {
                alertUser('Failed to create action file: ' + await response.text());
                return false;
            }

            showToast('Action file created: ' + filename, 'success');
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('actioneditor', {
                    fixedTitle: 'Action Editor',
                    openActionPath: fullPath
                });
            }
            if (typeof windowRef.uiActionEditorLoad === 'function') {
                windowRef.uiActionEditorLoad(fullPath);
            }
            return true;
        } catch (error) {
            console.error('Error creating action:', error);
            alertUser('Error creating action: ' + error.message);
            return false;
        }
    }

    async function uiAddActionSource(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return false;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Action Source Name:', 'NewActionSource')
            : null;
        if (!name) return false;

        const filename = name.toLowerCase().endsWith('.actionsrc') ? name : name + '.actionsrc';
        const parentPath = targetDir || (projectRoot.replace(/\\/g, '/') + '/actions');
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;
        const sourceName = filename.slice(0, -'.actionsrc'.length);
        const layerId = THREERef.MathUtils.generateUUID();
        const defaultActionSource = {
            assetType: 'edge-action-source',
            version: 1,
            name: sourceName,
            uuid: THREERef.MathUtils.generateUUID(),
            fps: 60,
            duration: 0,
            layers: [{
                id: layerId,
                name: 'Base Layer',
                blendMode: 'override',
                weight: 1,
                muted: false,
                solo: false,
                locked: false,
                mask: { bones: [], channels: [] },
                referencePose: {},
                clip: {
                    name: `${sourceName} Base Layer`,
                    duration: 0,
                    tracks: [],
                    blendMode: 2500
                },
                blocks: [{
                    id: THREERef.MathUtils.generateUUID(),
                    name: 'Base Layer Keys',
                    type: 'keyframes',
                    start: 0,
                    end: null,
                    sourceStart: 0,
                    timeScale: 1,
                    enabled: true,
                    constraintIds: []
                }]
            }],
            constraints: [],
            markers: []
        };

        try {
            const response = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: JSON.stringify(defaultActionSource)
                })
            });
            if (!response.ok) {
                alertUser('Failed to create action source file: ' + await response.text());
                return false;
            }

            showToast('Action source created: ' + filename, 'success');
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('actioneditor', {
                    fixedTitle: 'Action Editor',
                    openActionPath: fullPath
                });
            }
            if (typeof windowRef.uiActionEditorLoad === 'function') {
                windowRef.uiActionEditorLoad(fullPath);
            }
            return true;
        } catch (error) {
            console.error('Error creating action source:', error);
            alertUser('Error creating action source: ' + error.message);
            return false;
        }
    }

    async function uiAddAnimator(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return false;
        }
        const editorModal = getEditorModal();
        const requested = await editorModal?.prompt?.('Animator Name:', 'NewAnimator');
        const name = String(requested || '').trim().replace(/\.anmtr$/i, '').replace(/[\\/]/g, '_');
        if (!name) return false;
        const parentPath = targetDir || `${projectRoot.replace(/\\/g, '/')}/actions`;
        const fullPath = `${parentPath.replace(/\/$/, '')}/${name}.anmtr`;
        try {
            const existing = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(fullPath)}`);
            if (existing.ok) throw new Error(`Animator already exists: ${name}.anmtr`);
            if (existing.status !== 404) throw new Error('Could not check the Animator destination.');
            const response = await windowRef.fetch('/api/save', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: fullPath, content: JSON.stringify(createAnimatorDocument(name)) })
            });
            if (!response.ok) throw new Error(await response.text());
            showToast(`Animator created: ${name}.anmtr`, 'success');
            loadDirectory(parentPath);
            windowRef.layoutMgr?.openPanel?.('animatoreditor', { openAnimatorPath: fullPath });
            windowRef.uiAnimatorEditorLoad?.(fullPath);
            return true;
        } catch (error) {
            console.error('Error creating Animator:', error);
            alertUser(error.message || String(error));
            return false;
        }
    }

    async function uiAddHTMLInterface(targetDir) {
        const projectRoot = getProjectRoot().replace(/\\/g, '/').replace(/\/$/, '');
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }
        const scripts = `${projectRoot}/scripts`;
        const selected = String(targetDir || '').replace(/\\/g, '/').replace(/\/$/, '');
        const lower = selected.toLowerCase();
        const scriptsLower = scripts.toLowerCase();
        const parent = (lower === scriptsLower || lower.startsWith(scriptsLower + '/'))
            && !selected.split('/').includes('..') ? selected : scripts;
        const name = String(await getEditorModal()?.prompt('HTML Interface Folder:', 'Interface') || '').trim();
        if (!name) return;
        if (/^[.]|[<>:"/\\|?*\u0000-\u001f]|[.]$/.test(name)
            || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)) {
            alertUser('Enter a valid folder name.');
            return;
        }
        const folder = `${parent}/${name}`;
        const post = (url, data) => windowRef.fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        try {
            const created = await post('/api/create_folder', { path: folder });
            if (!created.ok) throw new Error(await created.text());
            if ((await created.json()).alreadyExists) throw new Error('This folder already exists.');
            await Promise.all(Object.entries(HTML_INTERFACE_TEMPLATE).map(async ([file, content]) => {
                const saved = await post('/api/save', { path: `${folder}/${file}`, content });
                if (!saved.ok) throw new Error(`Could not save ${file}.`);
            }));
            loadDirectory(folder);
            showToast(`HTML interface created: ${name}`, 'success');
            return `${folder}/index.html`;
        } catch (error) {
            alertUser(`Could not create HTML interface: ${error.message}`);
        }
    }

    async function uiAddScriptAsset(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Script Name:', 'NewScript')
            : null;
        if (!name) return;

        const filename = name.endsWith('.js') ? name : name + '.js';
        const parentPath = targetDir || (projectRoot.replace(/\\/g, '/') + '/scripts');
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;
        const template = `
export function start(ctx) {
    console.log("Script ${filename} started on " + ctx.gameObject.name);
}

export function update(ctx) {
    // const deltaTime = ctx.time.deltaTime;
}
`.trimStart();

        try {
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: template
                })
            });

            if (!res.ok) {
                alertUser('Failed to create script file: ' + await res.text());
                return;
            }

            showToast('Script file created: ' + filename);
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('scripteditor');
            }
            if (typeof windowRef.uiScriptEditorLoad === 'function') {
                windowRef.uiScriptEditorLoad(fullPath);
            }
        } catch (error) {
            console.error('Error creating script:', error);
            alertUser('Error creating script: ' + error.message);
        }
    }

    async function uiAddPythonScriptAsset(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Python Script Name:', 'Player')
            : null;
        if (!name) return;

        const filename = name.toLowerCase().endsWith('.py') ? name : name + '.py';
        const parentPath = targetDir || (projectRoot.replace(/\\/g, '/') + '/scripts');
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;
        const template = `from edge import gui, logic, input, Time, State, self


def start():
    print("Python script started on", self.name)


def playAction(action_name="player_idle", loop=True):
    return self.playAction(action_name, 1.0, loop)


def applyMovement(x, y, z, speed=1.0):
    self.applyMovement(x * speed, y * speed, z * speed, True)


def setVelocity(x, y, z, is_global=True):
    self.setVelocity(x, y, z, is_global)


def update():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    applyMovement(horizontal, 0, -vertical, 4.0)
`;

        try {
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: fullPath, content: template })
            });
            const payload = await res.json().catch(() => ({}));
            if (!res.ok) {
                alertUser('Failed to create Python script: ' + (payload.error || res.statusText));
                return;
            }

            const compilation = payload.compilation || {};
            showToast(
                compilation.status === 'compiled'
                    ? 'Python script created and compiled: ' + filename
                    : 'Python script created with compilation errors: ' + filename,
                compilation.status === 'compiled' ? 'success' : 'error'
            );
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('scripteditor');
            }
            if (typeof windowRef.uiScriptEditorLoad === 'function') {
                windowRef.uiScriptEditorLoad(fullPath);
            }
        } catch (error) {
            console.error('Error creating Python script:', error);
            alertUser('Error creating Python script: ' + error.message);
        }
    }

    async function uiAddDatabase(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Database Name:', 'NewDatabase')
            : null;
        if (!name) return;

        const filename = name.endsWith('.db') ? name : name + '.db';
        const parentPath = targetDir || projectRoot;
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;

        try {
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: serializeDatabaseDocument([], [])
                })
            });

            if (res.ok) {
                showToast('Database file created: ' + filename);
                loadDirectory(parentPath);
            } else {
                alertUser('Failed to create database file: ' + await res.text());
            }
        } catch (error) {
            console.error('Error creating database:', error);
            alertUser('Error creating database: ' + error.message);
        }
    }

    function createDefaultDialogueAssetContent() {
        return JSON.stringify({
            version: 1,
            format: 'EDGE_DIALOGUE',
            initialSheet: 'sheet_1',
            sheets: [
                {
                    id: 'sheet_1',
                    name: 'Sheet 1',
                    commands: []
                }
            ]
        }, null, 4);
    }

    async function uiAddDialogue(targetDir) {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return;
        }

        const editorModal = getEditorModal();
        const name = editorModal && typeof editorModal.prompt === 'function'
            ? await editorModal.prompt('Dialogue Name:', 'NewDialogue')
            : null;
        if (!name) return;

        const filename = name.endsWith('.dialogue') ? name : name + '.dialogue';
        const parentPath = targetDir || projectRoot;
        const fullPath = parentPath.replace(/\/$/, '') + '/' + filename;

        try {
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: createDefaultDialogueAssetContent()
                })
            });

            if (!res.ok) {
                alertUser('Failed to create dialogue file: ' + await res.text());
                return;
            }

            showToast('Dialogue file created: ' + filename);
            loadDirectory(parentPath);
            if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                windowRef.layoutMgr.openPanel('dialogueeditor', {
                    fixedTitle: 'Dialogue Editor'
                });
            }
            if (typeof windowRef.uiDialogueEditorLoad === 'function') {
                windowRef.uiDialogueEditorLoad(fullPath);
            }
        } catch (error) {
            console.error('Error creating dialogue:', error);
            alertUser('Error creating dialogue: ' + error.message);
        }
    }

    const controller = {
        uiAddLogic,
        uiAddMaterial,
        uiAddAction,
        uiAddActionSource,
        uiAddAnimator,
        uiAddScriptAsset,
        uiAddHTMLInterface,
        uiAddPythonScriptAsset,
        uiCreateScriptTemplate,
        populatePythonTemplateMenu,
        uiAddDatabase,
        uiAddDialogue,
        installGlobals() {
            windowRef.uiAddLogic = uiAddLogic;
            windowRef.uiAddMaterial = uiAddMaterial;
            windowRef.uiAddAction = uiAddAction;
            windowRef.uiAddActionSource = uiAddActionSource;
            windowRef.uiAddAnimator = uiAddAnimator;
            windowRef.uiAddScriptAsset = uiAddScriptAsset;
            windowRef.uiAddHTMLInterface = uiAddHTMLInterface;
            windowRef.uiAddPythonScriptAsset = uiAddPythonScriptAsset;
            windowRef.uiCreateScriptTemplate = uiCreateScriptTemplate;
            windowRef.uiAddDatabase = uiAddDatabase;
            windowRef.uiAddDialogue = uiAddDialogue;
            populatePythonTemplateMenu();
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectAssetCreationController = controller;
    setEditorContextValue('projectAssetCreationController', controller);
    return controller;
}
