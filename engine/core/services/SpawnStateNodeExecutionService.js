export class SpawnStateNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleAddObjects(node, runtime) {
        const prefabRef = runtime.resolveData(node, 'prefabPath');
        const atObjectInput = runtime.resolveData(node, 'atObject');
        const localEnabled = runtime.resolveData(node, 'local');
        const offsetInput = runtime.resolveData(node, 'offsetAdjust');
        const positionInput = runtime.resolveData(node, 'position');
        const lifeTimeMs = runtime.resolveData(node, 'lifeTime');
        const data = this._ensureNodeData(node);
        data.addedObject = runtime.spawnPrefabFromLogic(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, data);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetState(node, runtime) {
        const targetState = runtime.resolveData(node, 'state');
        if (targetState) {
            const states = runtime.getLogicStates();
            const stateObj = states.find((state) => state && (state.name === targetState || state.id === targetState));
            if (stateObj) {
                runtime.setActiveStateId(stateObj.id);
                runtime.executeStartForState();
            }
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-add-objects') return this._handleAddObjects(node, runtime);
        if (node.type === 'EDGE-set-state') return this._handleSetState(node, runtime);
        return { handled: false, stop: false };
    }
}
