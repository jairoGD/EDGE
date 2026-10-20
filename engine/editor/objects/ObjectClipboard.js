let objectClipboard = null;

function cloneSerializable(value) {
    return JSON.parse(JSON.stringify(value));
}

function getObjectByUUID(engine, uuid) {
    if (!engine || !uuid) return null;
    if (typeof engine.getGameObjectByUUID === 'function') {
        return engine.getGameObjectByUUID(uuid) || null;
    }
    return Array.isArray(engine.gameObjects)
        ? engine.gameObjects.find((object) => object && object.uuid === uuid) || null
        : null;
}

function hasSelectedAncestor(object, selectedUUIDs) {
    let parent = object ? object.parent : null;
    while (parent) {
        if (selectedUUIDs.has(parent.uuid)) return true;
        parent = parent.parent;
    }
    return false;
}

export function getClipboardRootObjects(engine, objectUUIDs = []) {
    const selectedUUIDs = new Set(
        (Array.isArray(objectUUIDs) ? objectUUIDs : [])
            .filter((uuid) => typeof uuid === 'string' && uuid.length > 0)
    );
    const seen = new Set();

    return [...selectedUUIDs]
        .map((uuid) => getObjectByUUID(engine, uuid))
        .filter((object) => {
            if (!object || seen.has(object.uuid) || object.isVirtual) return false;
            seen.add(object.uuid);
            return !hasSelectedAncestor(object, selectedUUIDs);
        });
}

export function copyGameObjectsToClipboard(engine, objectUUIDs = []) {
    const roots = getClipboardRootObjects(engine, objectUUIDs);
    if (roots.length === 0) return 0;

    objectClipboard = {
        operation: 'copy',
        entries: roots.map((object) => ({
            parentUUID: object.parent ? object.parent.uuid : null,
            prefabData: cloneSerializable(
                typeof object.toPrefabJSON === 'function' ? object.toPrefabJSON() : object.toJSON()
            )
        }))
    };
    return objectClipboard.entries.length;
}

export function cutGameObjectsToClipboard(engine, objectUUIDs = []) {
    const roots = getClipboardRootObjects(engine, objectUUIDs);
    if (roots.length === 0 || roots.some((object) => object.type === 'Terrain' || object.editorTransformLocked === true)) return 0;
    objectClipboard = {
        operation: 'cut',
        objectUUIDs: roots.map((object) => object.uuid)
    };
    return roots.length;
}

export function hasCutGameObjectsInClipboard() {
    return objectClipboard?.operation === 'cut' && objectClipboard.objectUUIDs.length > 0;
}

export function isGameObjectCut(uuid) {
    return hasCutGameObjectsInClipboard() && objectClipboard.objectUUIDs.includes(uuid);
}

export function hasGameObjectsInClipboard() {
    return hasCutGameObjectsInClipboard()
        || !!(objectClipboard && Array.isArray(objectClipboard.entries) && objectClipboard.entries.length > 0);
}

export function clearGameObjectClipboard() {
    objectClipboard = null;
}

export function getGameObjectClipboardSnapshot() {
    return hasGameObjectsInClipboard() ? cloneSerializable(objectClipboard) : null;
}

class PasteGameObjectsCommand {
    constructor(engine, clipboardSnapshot) {
        this.engine = engine;
        this.entries = cloneSerializable(clipboardSnapshot.entries || []);
        this.redoEntries = null;
        this.createdObjectUUIDs = [];
    }

    execute() {
        if (!this.engine || typeof this.engine.instantiatePrefab !== 'function') return;

        const sourceEntries = this.redoEntries || this.entries;
        const createdRoots = [];
        sourceEntries.forEach((entry) => {
            if (!entry || !entry.prefabData) return;
            const parent = getObjectByUUID(this.engine, entry.parentUUID);
            const result = this.engine.instantiatePrefab(cloneSerializable(entry.prefabData), null, parent);
            const roots = Array.isArray(result) ? result : [result];
            roots.filter(Boolean).forEach((root) => createdRoots.push(root));
        });

        this.createdObjectUUIDs = createdRoots.map((object) => object.uuid).filter(Boolean);
        if (!this.redoEntries) {
            this.redoEntries = createdRoots.map((object, index) => ({
                parentUUID: this.entries[index] ? this.entries[index].parentUUID : null,
                prefabData: cloneSerializable(object.toJSON())
            }));
        }

        this._syncEditorSelection(this.createdObjectUUIDs);
    }

    undo() {
        if (!this.engine) return;
        this.createdObjectUUIDs.forEach((uuid) => {
            const object = getObjectByUUID(this.engine, uuid);
            if (!object) return;
            if (typeof this.engine.removeGameObjectRecursive === 'function') {
                this.engine.removeGameObjectRecursive(object);
            } else if (typeof this.engine.removeGameObject === 'function') {
                this.engine.removeGameObject(object);
            }
        });
        this._syncEditorSelection([]);
    }

    _syncEditorSelection(uuids) {
        const windowRef = globalThis.window;
        if (!windowRef) return;
        if (typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(uuids);
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    }
}

class MoveCutGameObjectsCommand {
    constructor(engine, objectUUIDs, parentUUID, boneName) {
        this.engine = engine;
        this.objectUUIDs = [...objectUUIDs];
        this.parentUUID = parentUUID;
        this.boneName = boneName;
        this.previousParents = objectUUIDs.map((uuid) => {
            const object = getObjectByUUID(engine, uuid);
            return { uuid, parentUUID: object?.parent?.uuid || null, boneName: object?.parentBoneName || null };
        });
    }

    _move(entries) {
        entries.forEach(({ uuid, parentUUID, boneName }) => {
            const object = getObjectByUUID(this.engine, uuid);
            if (!object) return;
            const previousBoneName = object.parentBoneName;
            object.parentBoneName = boneName;
            if (!this.engine.reparentGameObject(object, getObjectByUUID(this.engine, parentUUID), { keepWorldTransform: true })) {
                object.parentBoneName = previousBoneName;
            }
        });
        const windowRef = globalThis.window;
        windowRef?.applySelectionState?.(this.objectUUIDs);
        windowRef?.refreshOutliner?.();
        windowRef?.refreshInspector?.();
        windowRef?.markSceneDirty?.();
    }

    execute() {
        this._move(this.objectUUIDs.map((uuid) => ({
            uuid, parentUUID: this.parentUUID, boneName: this.boneName
        })));
    }

    undo() {
        this._move(this.previousParents);
    }
}

export function pasteGameObjectsFromClipboard(engine, history, target = {}) {
    const snapshot = getGameObjectClipboardSnapshot();
    if (!snapshot || !engine || !history || typeof history.execute !== 'function') return [];

    if (snapshot.operation === 'cut') {
        if (typeof engine.reparentGameObject !== 'function') return [];
        const parentUUID = target.parentUUID || null;
        const boneName = target.boneName || null;
        const parent = getObjectByUUID(engine, parentUUID);
        if (parentUUID && !parent) return [];
        if (boneName && !parent?.mesh?.getObjectByName?.(boneName)) return [];
        const roots = snapshot.objectUUIDs.map((uuid) => getObjectByUUID(engine, uuid));
        if (roots.some((object) => !object || !object.mesh || object.type === 'Terrain' || object.editorTransformLocked === true)) return [];
        if (parent && !parent.mesh) return [];
        if (roots.some((object) => {
            let cursor = parent;
            while (cursor) {
                if (cursor === object) return true;
                cursor = cursor.parent;
            }
            return false;
        })) return [];
        const command = new MoveCutGameObjectsCommand(engine, snapshot.objectUUIDs, parentUUID, boneName);
        history.execute(command);
        clearGameObjectClipboard();
        return [...snapshot.objectUUIDs];
    }

    const command = new PasteGameObjectsCommand(engine, snapshot);
    history.execute(command);
    return [...command.createdObjectUUIDs];
}
