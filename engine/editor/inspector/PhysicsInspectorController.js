import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { buildCollisionLayersControl } from './CollisionLayersControl.js';

export function createPhysicsInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__physicsInspectorController) return windowRef.__physicsInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function buildPhysicsInspectorContent(obj) {
        if (!obj) return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();

        if (obj.type !== 'GameObject' && obj.type !== 'SpriteObj') {
            return '<div style="padding: 20px; color: #666; font-size: 11px; text-align: center; font-style: italic;">Physics not applicable to this object type</div>';
        }

        const isCapsuleCollider = obj.physicsType === 'CHARACTER' || obj.colliderType === 'CAPSULE';
        const colliderScaleX = obj.colliderScale?.x !== undefined ? obj.colliderScale.x : 1;
        const colliderScaleY = obj.colliderScale?.y !== undefined ? obj.colliderScale.y : 1;
        const colliderScaleZ = obj.colliderScale?.z !== undefined ? obj.colliderScale.z : 1;
        const capsuleThicknessScale = Math.max(colliderScaleX, colliderScaleZ);
        const colliderScaleContent = isCapsuleCollider
            ? `
                <div style="display: flex; gap: 6px; padding-left: 5px; margin-bottom: 8px;">
                    <label style="flex:1; min-width:0; color: var(--editor-text-soft); font-size: 10px;">
                        <span style="display:block; margin-bottom:3px;">Thickness</span>
                        ${ui.input('inspector-collider-capsule-thickness', capsuleThicknessScale.toFixed(2), 'number', 'step="0.1" min="0.01" style="width:100%"')}
                    </label>
                    <label style="flex:1; min-width:0; color: var(--editor-text-soft); font-size: 10px;">
                        <span style="display:block; margin-bottom:3px;">Height</span>
                        ${ui.input('inspector-collider-capsule-height', colliderScaleY.toFixed(2), 'number', 'step="0.1" min="0.01" style="width:100%"')}
                    </label>
                </div>
            `
            : `
                <div style="display: flex; gap: 4px; padding-left: 5px; margin-bottom: 8px;">
                    ${ui.input('inspector-collider-scale-x', colliderScaleX.toFixed(2), 'number', 'step="0.1" style="width:33%" min="0.01"')}
                    ${ui.input('inspector-collider-scale-y', colliderScaleY.toFixed(2), 'number', 'step="0.1" style="width:33%" min="0.01"')}
                    ${ui.input('inspector-collider-scale-z', colliderScaleZ.toFixed(2), 'number', 'step="0.1" style="width:33%" min="0.01"')}
                </div>
            `;

        const physicsContent = `
            <div style="padding: 0;">
                ${ui.row('Type', ui.select('inspector-physics-type', [
                    { value: 'NONE', label: 'None' },
                    { value: 'STATIC', label: 'Static' },
                    { value: 'DYNAMIC', label: 'Dynamic' },
                    { value: 'CHARACTER', label: 'Character' },
                    { value: 'TRIGGER', label: 'Trigger' }
                ], obj.physicsType))}
                ${obj.physicsType !== 'CHARACTER' ? ui.row('Bounds', ui.select('inspector-collider-type', [
                    { value: 'BOX', label: 'Box' },
                    { value: 'SPHERE', label: 'Sphere' },
                    { value: 'CAPSULE', label: 'Capsule' },
                    { value: 'CYLINDER', label: 'Cylinder' },
                    { value: 'CONVEX', label: 'Convex Hull' },
                    { value: 'MESH', label: 'Mesh (Concave)' }
                ], obj.colliderType)) : ''}

                ${obj.colliderType === 'MESH' && obj.physicsType !== 'CHARACTER' ? `
                    ${ui.row('Mesh Reduction (%)', ui.input('inspector-mesh-collider-reduction', obj.meshColliderReduction ?? 0, 'number', 'min="0" max="90" step="5"'))}
                    <div style="padding: 0 5px 8px; color: var(--editor-text-soft); font-size: 10px;">Approximate collision mesh reduction. High values can remove small gaps.</div>
                ` : ''}

                ${ui.header('Collider Offset')}
                <div style="display: flex; gap: 4px; padding-left: 5px; margin-bottom: 8px;">
                    ${ui.input('inspector-collider-offset-x', (obj.colliderOffset?.x || 0).toFixed(2), 'number', 'step="0.1" style="width:33%"')}
                    ${ui.input('inspector-collider-offset-y', (obj.colliderOffset?.y || 0).toFixed(2), 'number', 'step="0.1" style="width:33%"')}
                    ${ui.input('inspector-collider-offset-z', (obj.colliderOffset?.z || 0).toFixed(2), 'number', 'step="0.1" style="width:33%"')}
                </div>

                ${ui.header('Collider Scale')}
                ${colliderScaleContent}

                <div id="physics-static-props" style="display: ${obj.physicsType === 'STATIC' ? 'block' : 'none'}">
                    ${ui.header('Static Props')}
                    ${ui.row('Friction', ui.input('inspector-friction-static', (obj.friction !== undefined ? obj.friction : 1.0), 'number', 'step="0.1" min="0"'))}
                </div>

                <div id="physics-dynamic-props" style="display: ${(obj.physicsType === 'DYNAMIC' || obj.physicsType === 'CHARACTER') ? 'block' : 'none'}">
                    ${ui.header(obj.physicsType === 'CHARACTER' ? 'Props' : 'Rigid Body Props')}
                    ${ui.row('Mass', ui.input('inspector-mass', obj.mass, 'number', 'step="0.1"'))}
                    ${obj.physicsType !== 'CHARACTER' ? ui.row('Bounciness', ui.input('inspector-restitution', obj.restitution || 0, 'number', 'step="0.1" min="0"')) : ''}
                    ${obj.physicsType !== 'CHARACTER' ? ui.row('Linear Damping', ui.input('inspector-linear-damping', obj.linearDamping || 0.04, 'number', 'step="0.01" min="0"')) : ''}
                    ${obj.physicsType !== 'CHARACTER' ? ui.row('Angular Damping', ui.input('inspector-angular-damping', obj.angularDamping !== undefined ? obj.angularDamping : 0.1, 'number', 'step="0.01" min="0"')) : ''}
                    ${obj.physicsType !== 'CHARACTER' ? ui.row('Friction', ui.input('inspector-friction-dynamic', (obj.friction !== undefined ? obj.friction : 1.0), 'number', 'step="0.1" min="0"')) : ''}
                    ${obj.physicsType === 'CHARACTER' ? ui.row('Fall Speed', ui.input('inspector-fall-speed', obj.fallSpeed || 15.0, 'number', 'step="0.1" min="0.001"')) : ''}
                    ${obj.physicsType === 'CHARACTER' ? ui.row('Friction Scale', ui.input('inspector-character-friction-scale', (obj.characterSurfaceFrictionScale !== undefined ? obj.characterSurfaceFrictionScale : 1.0), 'number', 'step="0.05" min="0"')) : ''}
                    ${obj.physicsType === 'CHARACTER' ? ui.row('Step Height', ui.input('inspector-character-step-height', (obj.characterStepHeight !== undefined ? obj.characterStepHeight : 0.35), 'number', 'step="0.01" min="0"')) : ''}
                    ${obj.physicsType === 'CHARACTER' ? ui.row('Max Slope (deg)', ui.input('inspector-character-max-slope-deg', (obj.characterMaxSlopeAngleDeg !== undefined ? obj.characterMaxSlopeAngleDeg : 60), 'number', 'step="0.1" min="1" max="89.5"')) : ''}
                    ${(obj.physicsType === 'DYNAMIC' || obj.physicsType === 'CHARACTER')
                        ? `
                            <div class="ins-row">
                                <label for="inspector-trigger-detection-enabled" style="display: flex; align-items: center; gap: 6px; color: var(--editor-text-soft); font-size: 11px; white-space: nowrap;">
                                    ${ui.checkbox('inspector-trigger-detection-enabled', obj.triggerDetectionEnabled === true)}
                                    <span>Can Trigger</span>
                                </label>
                            </div>
                        `
                        : ''}

                    ${obj.physicsType !== 'CHARACTER' ? `
                        ${ui.header('Lock Translation')}
                        <div style="display: flex; gap: 10px; padding-left: 5px; margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-lin-x', obj.linearFactor && obj.linearFactor.x === 0)} X
                            </label>
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-lin-y', obj.linearFactor && obj.linearFactor.y === 0)} Y
                            </label>
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-lin-z', obj.linearFactor && obj.linearFactor.z === 0)} Z
                            </label>
                        </div>

                        ${ui.header('Lock Rotation')}
                        <div style="display: flex; gap: 10px; padding-left: 5px;">
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-ang-x', obj.angularFactor && obj.angularFactor.x === 0)} X
                            </label>
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-ang-y', obj.angularFactor && obj.angularFactor.y === 0)} Y
                            </label>
                            <label style="color: var(--editor-text-soft); font-size: 10px; display: flex; align-items: center; gap: 4px;">
                                ${ui.checkbox('inspector-lock-ang-z', obj.angularFactor && obj.angularFactor.z === 0)} Z
                            </label>
                        </div>
                    ` : ''}
                </div>
                ${buildCollisionLayersControl('inspector', obj)}
            </div>
        `;

        return createInspectorSection('Physics', physicsContent, 'physics');
    }

    const controller = {
        buildPhysicsInspectorContent,
        installGlobals() {
            windowRef.buildPhysicsInspectorContent = buildPhysicsInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__physicsInspectorController = controller;
    setEditorContextValue('physicsInspectorController', controller);
    return controller;
}
