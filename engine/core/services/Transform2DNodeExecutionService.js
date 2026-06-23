export class Transform2DNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleSetPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Local Position'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Local Position', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetRotation(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Local Angle'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Local Angle', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetScale(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Scale'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Scale', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-set-position') return this._handleSetPosition(node, runtime);
        if (node.type === 'EDGE-set-rotation') return this._handleSetRotation(node, runtime);
        if (node.type === 'EDGE-set-scale') return this._handleSetScale(node, runtime);

        return { handled: false, stop: false };
    }
}
