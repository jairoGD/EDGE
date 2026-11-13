export class ObjectStateNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _emitUnavailableApi(runtime, node, apiName) {
        runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
            api: apiName
        }, {
            nodeLabel: runtime.describeNode(node)
        });
    }

    _normalizeVariableType(typeName, runtime) {
        if (runtime && typeof runtime.normalizeLogicVariableTypeName === 'function') {
            return runtime.normalizeLogicVariableTypeName(typeName);
        }
        const token = String(typeName || '').trim().toLowerCase();
        if (token === 'int' || token === 'integer') return 'Int';
        if (token === 'string' || token === 'str' || token === 'text') return 'String';
        if (token === 'boolean' || token === 'bool') return 'Boolean';
        if (token === 'array' || token === 'list') return 'Array';
        if (token === 'object') return 'Object';
        if (token === 'dictionary' || token === 'dict' || token === 'map' || token === 'json') return 'Dictionary';
        if (token === 'vector2' || token === 'vec2') return 'Vector2';
        if (token === 'vector3' || token === 'vec3') return 'Vector3';
        if (token === 'prefab') return 'Prefab';
        return 'Float';
    }

    _buildVariableDescriptor(name, typeName, value, saveEnabled, runtime) {
        const normalizedType = this._normalizeVariableType(typeName, runtime);
        const coercedValue = runtime && typeof runtime.coerceLogicVariableValue === 'function'
            ? runtime.coerceLogicVariableValue(normalizedType, value)
            : value;
        return {
            name: String(name || ''),
            type: normalizedType,
            value: coercedValue,
            saveEnabled: !!saveEnabled
        };
    }

    _normalizeColorInput(value) {
        if (value && typeof value === 'object') {
            return {
                x: Math.max(0, Math.min(1, Number(value.x) || 0)),
                y: Math.max(0, Math.min(1, Number(value.y) || 0)),
                z: Math.max(0, Math.min(1, Number(value.z) || 0))
            };
        }
        if (typeof value === 'string') {
            const hex = value.trim().replace(/^#/, '');
            if (/^[0-9a-fA-F]{6}$/.test(hex)) {
                const numeric = parseInt(hex, 16);
                return {
                    x: ((numeric >> 16) & 255) / 255,
                    y: ((numeric >> 8) & 255) / 255,
                    z: (numeric & 255) / 255
                };
            }
        }
        return { x: 1, y: 1, z: 1 };
    }

    _colorToHex(color) {
        const normalized = this._normalizeColorInput(color);
        const toHex = (value) => {
            const channel = Math.max(0, Math.min(255, Math.round((Number(value) || 0) * 255)));
            return channel.toString(16).padStart(2, '0');
        };
        return `#${toHex(normalized.x)}${toHex(normalized.y)}${toHex(normalized.z)}`;
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        runtime.node = node;

        if (node.type === 'EDGE-set-var' || node.type === 'EDGE-set-object-var') {
            const targetName = runtime.resolveData(node, 'target');
            const varName = runtime.resolveData(node, 'varName');
            const value = runtime.resolveData(node, 'value');
            const operation = runtime.resolveData(node, 'operation');
            const target = runtime.resolveTargetFromInput(node, 'target', targetName, true);
            if (target && target.vars) {
                const variable = target.vars.find((entry) => entry && entry.name === varName);
                if (variable) {
                    if (typeof runtime.applyLogicVariableOperation === 'function') {
                        runtime.applyLogicVariableOperation(variable, value, operation, {
                            nodeLabel: runtime.describeNode(node),
                            objectName: target && target.name ? String(target.name) : '',
                            scope: 'object',
                            varName,
                            variable,
                            target
                        });
                    } else {
                        variable.value = runtime.coerceLogicVariableValue(variable.type, value);
                    }
                }
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-new-var') {
            const targetInput = runtime.resolveData(node, 'target');
            const varNameRaw = runtime.resolveData(node, 'varName');
            const varTypeRaw = runtime.resolveData(node, 'varType');
            const initialValue = runtime.resolveData(node, 'value');
            const saveEnabled = !!runtime.resolveData(node, 'saveEnabled');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const varName = String(varNameRaw || '').trim();
            const data = this._ensureNodeData(node);

            data.created = false;
            data.result = 0;

            if (!target) {
                runtime.emitLogicDiagnostic('warn', 'logic.target.unresolved', {
                    nodeLabel: runtime.describeNode(node),
                    targetHint: String(targetInput || '').trim() || '[Self]'
                }, {
                    nodeLabel: runtime.describeNode(node)
                });
                runtime.followExec('execOut');
                return { handled: true, stop: true };
            }

            if (!varName) {
                runtime.followExec('execOut');
                return { handled: true, stop: true };
            }

            if (!Array.isArray(target.vars)) target.vars = [];
            let variable = target.vars.find((entry) => entry && String(entry.name || '').trim() === varName);

            if (!variable) {
                variable = this._buildVariableDescriptor(varName, varTypeRaw, initialValue, saveEnabled, runtime);
                target.vars.push(variable);
                data.created = true;
            }

            const outputValue = variable ? variable.value : 0;
            data.result = outputValue;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-global-var') {
            const varName = runtime.resolveData(node, 'varName');
            const value = runtime.resolveData(node, 'value');
            const operation = runtime.resolveData(node, 'operation');
            runtime.setGlobalVariableValue(varName, value, operation, {
                nodeLabel: runtime.describeNode(node)
            });
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-visibility') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const visible = !!runtime.resolveData(node, 'visible');
            const includeChildren = !!runtime.resolveData(node, 'includeChildren');
            const objectApi = this.engine && this.engine.logic ? this.engine.logic._objects : null;
            if (target) {
                if (objectApi && typeof objectApi.setVisibility === 'function') {
                    objectApi.setVisibility(target, !visible, includeChildren);
                } else {
                    this._emitUnavailableApi(runtime, node, 'object.setVisibility');
                }
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-active') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const active = !!runtime.resolveData(node, 'active');
            const includeChildren = !!runtime.resolveData(node, 'includeChildren');
            const objectApi = this.engine && this.engine.logic ? this.engine.logic._objects : null;

            if (target && objectApi && typeof objectApi.setEnabled === 'function') {
                objectApi.setEnabled(target, active, { includeChildren });
            } else if (target) {
                this._emitUnavailableApi(runtime, node, 'object.setActive');
            } else {
                runtime.emitLogicDiagnostic('warn', 'logic.setActive.invalidTarget', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            }

            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-destroy-object') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const includeChildren = !!runtime.resolveData(node, 'includeChildren');
            const objectApi = this.engine && this.engine.logic ? this.engine.logic._objects : null;

            if (target && objectApi && typeof objectApi.destroy === 'function') {
                objectApi.destroy(target, { includeChildren });
            } else if (target) {
                this._emitUnavailableApi(runtime, node, 'object.destroy');
            } else {
                runtime.emitLogicDiagnostic('warn', 'logic.destroy.invalidTarget', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            }

            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-dynamics') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const suspend = !!runtime.resolveData(node, 'suspend');
            const ghost = !!runtime.resolveData(node, 'ghost');
            if (target) {
                runtime.setSuspendState(target, suspend);
                runtime.setGhostState(target, ghost);
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-collision-mask' || node.type === 'EDGE-set-collision-group') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const layer = runtime.resolveData(node, 'layer');
            const enabled = runtime.resolveData(node, 'enabled');
            const objectApi = this.engine?.logic?._objects;
            const method = node.type === 'EDGE-set-collision-mask' ? 'setCollisionMask' : 'setCollisionGroup';
            if (target && objectApi && typeof objectApi[method] === 'function') {
                objectApi[method](target, layer, enabled);
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-get-value') {
            const valueType = runtime.resolveData(node, 'valueType') || 'World Position';
            const axisMode = String(runtime.resolveData(node, 'axisMode') || 'XYZ').toUpperCase();
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const objectApi = this.engine?.logic?._objects;
            const data = this._ensureNodeData(node);
            data.value = objectApi?.getValue(target, valueType) || { x: 0, y: 0, z: 0 };
            if (axisMode === 'X' || axisMode === 'Y' || axisMode === 'Z') {
                data.singleValue = Number(data.value[axisMode.toLowerCase()]) || 0;
            }
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-get-color') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const slotIndex = Math.max(0, Math.floor(Number(runtime.resolveData(node, 'slotIndex')) || 0));
            const data = this._ensureNodeData(node);
            data.color = this.engine && this.engine.logic
                ? this.engine.logic.getMaterialColor(target, slotIndex)
                : { x: 0, y: 0, z: 0 };
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-get-current-action') {
            const targetName = runtime.resolveData(node, 'targetName');
            const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
            const data = this._ensureNodeData(node);
            data.actionName = target && typeof target.getCurrentActionName === 'function'
                ? target.getCurrentActionName()
                : (target && typeof target._activeActionName === 'string' ? target._activeActionName : '');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-get-angle-by') {
            const referenceInput = runtime.resolveData(node, 'reference');
            const targetInput = runtime.resolveData(node, 'target');
            const frontAxis = String(runtime.resolveData(node, 'front') || '-Z Axis').trim();
            const upAxis = String(runtime.resolveData(node, 'up') || '+Y Axis').trim();
            const reference = runtime.resolveTargetFromInput(node, 'reference', referenceInput, true);
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const data = this._ensureNodeData(node);
            data.output = runtime.readAngleByTarget(reference, target, frontAxis, upAxis);
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-value') {
            const valueType = runtime.resolveData(node, 'valueType') || 'World Position';
            const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const objectApi = this.engine?.logic?._objects;
            const influenceRaw = Number(runtime.resolveData(node, 'influence'));
            const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
            const allValue = {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            };
            if (target && objectApi) {
                const axis = String(axisMode).trim().toUpperCase();
                if (axis === 'X' || axis === 'Y' || axis === 'Z') {
                    objectApi.setValueAxis(target, valueType, axis, runtime.resolveData(node, 'singleValue'), influence);
                } else {
                    objectApi.setValue(target, valueType, allValue, influence);
                }
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-material') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const slotIndex = Math.max(0, Math.floor(Number(runtime.resolveData(node, 'slotIndex')) || 0));
            const materialPath = runtime.resolveData(node, 'materialPath');
            if (target && this.engine && this.engine.logic) {
                const operation = this.engine.logic._objects._setMaterialSlot(target, slotIndex, materialPath);
                if (operation && typeof operation.catch === 'function') {
                    operation.catch((error) => console.error('[EDGE] SET MATERIAL node failed:', error));
                }
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-color') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const slotIndex = Math.max(0, Math.floor(Number(runtime.resolveData(node, 'slotIndex')) || 0));
            const influenceRaw = Number(runtime.resolveData(node, 'influence'));
            const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
            const color = {
                x: Number(runtime.resolveData(node, 'color', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'color', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'color', 'z')) || 0
            };
            if (target && this.engine && this.engine.logic) {
                this.engine.logic._objects.setMaterialColor(target, slotIndex, color, influence);
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-3d-text') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const nextText = String(runtime.resolveData(node, 'text') ?? '');
            const shouldSetColor = !!runtime.resolveData(node, 'setColor');
            const data = this._ensureNodeData(node);
            data.success = false;

            if (target && target.type === 'Text3D') {
                const canBatchRebuild = shouldSetColor
                    && typeof target.rebuildTextMesh === 'function'
                    && Object.prototype.hasOwnProperty.call(target, '_rebuildSuspended');
                const previousRebuildSuspended = target._rebuildSuspended;
                if (canBatchRebuild) target._rebuildSuspended = true;
                try {
                    if (typeof target.setText === 'function') {
                        target.setText(nextText);
                    } else {
                        target.textValue = nextText;
                    }
                    if (shouldSetColor) {
                        const color = {
                            x: Number(runtime.resolveData(node, 'color', 'x')) || 0,
                            y: Number(runtime.resolveData(node, 'color', 'y')) || 0,
                            z: Number(runtime.resolveData(node, 'color', 'z')) || 0
                        };
                        target.textColor = this._colorToHex(color);
                    }
                } finally {
                    if (canBatchRebuild) {
                        target._rebuildSuspended = previousRebuildSuspended;
                        if (!previousRebuildSuspended) target.rebuildTextMesh();
                    }
                }
                data.success = true;
            } else if (target) {
                runtime.emitLogicDiagnostic('warn', 'logic.3dText.invalidTarget', {
                    nodeLabel: runtime.describeNode(node),
                    targetName: target && target.name ? String(target.name) : ''
                }, {
                    nodeLabel: runtime.describeNode(node)
                });
            }

            data.text = target && target.type === 'Text3D'
                ? String(target.textValue ?? nextText)
                : '';
            data.output = data.text;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-set-parent') {
            const targetInput = runtime.resolveData(node, 'target');
            const parentInput = runtime.resolveData(node, 'parent');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const parent = runtime.resolveTargetFromInput(node, 'parent', parentInput, false);
            const keepWorld = !!runtime.resolveData(node, 'keepWorld');
            const objectApi = this.engine && this.engine.logic ? this.engine.logic._objects : null;

            if (!target) {
                runtime.followExec('execOut');
                return { handled: true, stop: true };
            }

            if (!parent) {
                runtime.emitLogicDiagnostic('warn', 'logic.setParent.invalidParent', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            } else if (target === parent) {
                runtime.emitLogicDiagnostic('warn', 'logic.setParent.invalidHierarchy', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            } else if (objectApi && typeof objectApi.setParent === 'function') {
                const changed = objectApi.setParent(target, parent, { keepWorldTransform: keepWorld });
                if (!changed) {
                    runtime.emitLogicDiagnostic('warn', 'logic.setParent.invalidHierarchy', {}, {
                        nodeLabel: runtime.describeNode(node)
                    });
                }
            } else {
                this._emitUnavailableApi(runtime, node, 'object.setParent');
            }

            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (node.type === 'EDGE-clear-parent') {
            const targetInput = runtime.resolveData(node, 'target');
            const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
            const keepWorld = !!runtime.resolveData(node, 'keepWorld');
            const objectApi = this.engine && this.engine.logic ? this.engine.logic._objects : null;

            if (!target) {
                runtime.followExec('execOut');
                return { handled: true, stop: true };
            }

            if (objectApi && typeof objectApi.clearParent === 'function') {
                objectApi.clearParent(target, { keepWorldTransform: keepWorld });
            } else {
                this._emitUnavailableApi(runtime, node, 'object.clearParent');
            }

            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: false, stop: false };
    }
}
