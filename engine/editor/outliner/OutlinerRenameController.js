import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createOutlinerRenameController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__outlinerRenameController) return windowRef.__outlinerRenameController;

    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function'
        ? options.getSingleSelectedUUID()
        : null);

    const getSelectedObjectUUIDs = () => {
        if (typeof options.getSelectedObjectUUIDs === 'function') {
            const selected = options.getSelectedObjectUUIDs();
            return Array.isArray(selected) ? selected : [];
        }
        if (typeof windowRef.getSelectedObjectUUIDs === 'function') {
            const selected = windowRef.getSelectedObjectUUIDs();
            return Array.isArray(selected) ? selected : [];
        }
        return [];
    };

    const getEngine = () => (typeof options.getEngine === 'function'
        ? options.getEngine()
        : windowRef.engineRef);

    const getHistory = () => (typeof options.getHistory === 'function'
        ? options.getHistory()
        : windowRef.historyRef);

    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') {
            options.refreshOutliner();
            return;
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };

    const PropertyChangeCommand = options.PropertyChangeCommand || null;

    function getRenameTargets(anchorUUID) {
        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return [];

        const selectedUUIDs = getSelectedObjectUUIDs();
        const useSelection = anchorUUID && selectedUUIDs.includes(anchorUUID) && selectedUUIDs.length > 1;
        const targetUUIDs = useSelection ? selectedUUIDs : [anchorUUID || getSingleSelectedUUID()].filter(Boolean);

        const domOrder = Array.from(documentRef.querySelectorAll('.outliner-item[data-uuid]'))
            .map((item) => item.getAttribute('data-uuid'))
            .filter(Boolean);
        const orderedUUIDs = [
            ...domOrder.filter((uuid) => targetUUIDs.includes(uuid)),
            ...targetUUIDs.filter((uuid) => !domOrder.includes(uuid))
        ];

        return orderedUUIDs
            .map((uuid) => engine.gameObjects.find((gameObject) => gameObject.uuid === uuid))
            .filter(Boolean);
    }

    function makeSequencedName(baseName, index) {
        if (index === 0) return baseName;
        return `${baseName}.${String(index).padStart(3, '0')}`;
    }

    function getUniqueRenamePlans(engine, targets, baseName) {
        const targetUUIDs = new Set(targets.map((target) => target.uuid).filter(Boolean));
        const usedNames = new Set(
            (engine.gameObjects || [])
                .filter((gameObject) => gameObject && !targetUUIDs.has(gameObject.uuid))
                .map((gameObject) => String(gameObject.name || '').trim())
                .filter(Boolean)
        );

        return targets.map((target, index) => {
            const desiredName = makeSequencedName(baseName, index);
            const uniqueName = typeof engine.getUniqueNameFromUsedNames === 'function'
                ? engine.getUniqueNameFromUsedNames(desiredName, usedNames)
                : desiredName;
            usedNames.add(uniqueName);
            return { target, name: uniqueName };
        });
    }

    function syncAfterRename() {
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
        if (typeof windowRef.updateInspectorValues === 'function') windowRef.updateInspectorValues();
        refreshOutliner();
    }

    function createRenameObjectsCommand(engine, renamePlans) {
        const entries = renamePlans
            .filter(({ target, name }) => target && name && name !== target.name)
            .map(({ target, name }) => ({
                uuid: target.uuid,
                oldName: target.name,
                newName: name
            }));
        const affectedUUIDs = entries.map((entry) => entry.uuid).filter(Boolean);

        const applyNames = (useOldNames) => {
            const affectedSet = new Set(affectedUUIDs);
            const usedNames = new Set(
                (engine.gameObjects || [])
                    .filter((gameObject) => gameObject && !affectedSet.has(gameObject.uuid))
                    .map((gameObject) => String(gameObject.name || '').trim())
                    .filter(Boolean)
            );

            entries.forEach((entry) => {
                const gameObject = engine.gameObjects.find((object) => object && object.uuid === entry.uuid);
                if (!gameObject) return;
                const desiredName = useOldNames ? entry.oldName : entry.newName;
                const uniqueName = typeof engine.getUniqueNameFromUsedNames === 'function'
                    ? engine.getUniqueNameFromUsedNames(desiredName, usedNames)
                    : desiredName;
                usedNames.add(uniqueName);

                if (typeof engine.setGameObjectName === 'function') {
                    engine.setGameObjectName(gameObject, uniqueName);
                } else {
                    gameObject.name = uniqueName;
                    if (gameObject.mesh) gameObject.mesh.name = uniqueName;
                }
            });

            syncAfterRename();
        };

        return {
            name: 'Rename Selected Objects',
            execute() {
                applyNames(false);
            },
            undo() {
                applyNames(true);
            }
        };
    }

    function startRenaming(uuid) {
        const targets = getRenameTargets(uuid);
        if (targets.length === 0) return;

        const anchor = targets[0];
        const itemEl = documentRef.querySelector(`.outliner-item[data-uuid="${anchor.uuid}"]`);
        if (!itemEl) return;
        if (itemEl.querySelector('input')) return;

        const engine = getEngine();
        if (!engine || !engine.gameObjects) return;

        const nameNode = itemEl.querySelector('.outliner-name');
        if (!nameNode) return;

        const input = documentRef.createElement('input');
        input.type = 'text';
        input.value = anchor.name;
        input.style.width = '120px';
        input.style.background = 'var(--editor-input-bg)';
        input.style.color = 'var(--editor-text)';
        input.style.border = '1px solid var(--editor-border-strong)';
        input.style.padding = '0 2px';
        input.style.fontSize = 'inherit';
        input.style.fontFamily = 'inherit';

        nameNode.replaceWith(input);
        input.focus();
        input.select();

        let committed = false;

        const commit = () => {
            if (committed) return;
            committed = true;
            const newName = input.value.trim();

            if (newName && PropertyChangeCommand) {
                const renamePlans = getUniqueRenamePlans(engine, targets, newName);
                const history = getHistory();
                const changedPlans = renamePlans.filter(({ target, name }) => target && name && name !== target.name);

                if (history && typeof history.execute === 'function' && changedPlans.length > 0) {
                    if (targets.length > 1) {
                        history.execute(createRenameObjectsCommand(engine, renamePlans));
                    } else {
                        const { target, name } = changedPlans[0];
                        history.execute(new PropertyChangeCommand(engine, target.uuid, 'name', target.name, name));
                    }
                } else {
                    refreshOutliner();
                }
            } else {
                refreshOutliner();
            }
        };

        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                commit();
            } else if (event.key === 'Escape') {
                committed = true;
                refreshOutliner();
            }
            event.stopPropagation();
        });
        input.onclick = (event) => event.stopPropagation();
    }

    function handleKeyDown(event) {
        if (!event || event.key !== 'F2') return;
        const selectedUUIDs = getSelectedObjectUUIDs();
        const selectedUUID = selectedUUIDs.length > 0 ? selectedUUIDs[0] : getSingleSelectedUUID();
        if (selectedUUID) startRenaming(selectedUUID);
    }

    windowRef.addEventListener('keydown', handleKeyDown);

    const controller = {
        startRenaming,
        dispose() {
            windowRef.removeEventListener('keydown', handleKeyDown);
        },
        installGlobals() {
            windowRef.startRenaming = startRenaming;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__outlinerRenameController = controller;
    setEditorContextValue('outlinerRenameController', controller);
    return controller;
}
