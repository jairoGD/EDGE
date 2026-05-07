import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createParticleEmitterRenderInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__particleEmitterRenderInspectorController) return windowRef.__particleEmitterRenderInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function fieldset(title, content) {
        return `
            <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--editor-border);">
                <div style="font-size: 11px; font-weight: 700; color: var(--editor-text-soft); margin-bottom: 8px;">${title}</div>
                ${content}
            </div>
        `;
    }

    function buildParticleEmitterRenderInspectorContent(obj) {
        if (!obj || obj.type !== 'ParticleEmitter') return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();

        const shapeType = String(obj.shapeType || 'point').toLowerCase();
        const isSphere = shapeType === 'sphere';
        const isBox = shapeType === 'box';
        const isCone = shapeType === 'cone';
        const isCircle = shapeType === 'circle';
        const isWorldSpace = String(obj.space || 'local') === 'world';
        const blendMode = String(obj.blendMode || 'normal').toLowerCase();
        const animationMode = String(obj.spriteAnimationMode || 'lifetime').toLowerCase() === 'loop' ? 'loop' : 'lifetime';

        const content = `
            <div style="padding: 0;">
                ${fieldset('Emission', `
                    ${ui.row('Enabled', ui.checkbox('inspector-particle-enabled', obj.particleEnabled !== false))}
                    ${ui.row('Rate', ui.input('inspector-particle-rate', Number(obj.emissionRate || 0).toFixed(2), 'number', 'step="0.1" min="0"'))}
                    ${ui.row('Burst', ui.input('inspector-particle-burst', Math.max(0, Number(obj.emissionBurst || 0)), 'number', 'step="1" min="0"'))}
                    ${ui.row('Lifetime', ui.input('inspector-particle-lifetime', Number(obj.particleLifetime || 1).toFixed(2), 'number', 'step="0.01" min="0.016"'))}
                    ${ui.row('Max Particles', ui.input('inspector-particle-max', Math.max(1, Math.floor(Number(obj.maxParticles || 256))), 'number', 'step="1" min="1"'))}
                `)}

                ${fieldset('Shape', `
                    ${ui.row('Type', ui.select('inspector-particle-shape', [
                        { value: 'point', label: 'Point' },
                        { value: 'sphere', label: 'Sphere' },
                        { value: 'box', label: 'Box' },
                        { value: 'cone', label: 'Cone' },
                        { value: 'circle', label: 'Circle' }
                    ], shapeType))}
                    ${isSphere ? ui.row('Radius', ui.input('inspector-particle-shape-radius', Number(obj.shapeRadius ?? 0.5).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                    ${isBox ? ui.row('Box X', ui.input('inspector-particle-shape-box-x', Number(obj.shapeBox?.x ?? 1).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                    ${isBox ? ui.row('Box Y', ui.input('inspector-particle-shape-box-y', Number(obj.shapeBox?.y ?? 1).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                    ${isBox ? ui.row('Box Z', ui.input('inspector-particle-shape-box-z', Number(obj.shapeBox?.z ?? 1).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                    ${isCone ? ui.row('Cone Angle', ui.input('inspector-particle-shape-cone-angle', Number(obj.shapeConeAngle ?? 22.5).toFixed(1), 'number', 'step="0.1" min="0" max="89.9"')) : ''}
                    ${isCone ? ui.row('Cone Radius', ui.input('inspector-particle-shape-cone-radius', Number(obj.shapeConeRadius ?? 0.5).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                    ${isCircle ? ui.row('Circle Radius', ui.input('inspector-particle-shape-circle-radius', Number(obj.shapeCircleRadius ?? 0.5).toFixed(2), 'number', 'step="0.1" min="0"')) : ''}
                `)}

                ${fieldset('Motion', `
                    ${ui.row('Start Speed', ui.input('inspector-particle-speed', Number(obj.startSpeed ?? 2.5).toFixed(2), 'number', 'step="0.1" min="0"'))}
                    ${ui.row('Direction X', ui.input('inspector-particle-dir-x', Number(obj.direction?.x ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Direction Y', ui.input('inspector-particle-dir-y', Number(obj.direction?.y ?? 1).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Direction Z', ui.input('inspector-particle-dir-z', Number(obj.direction?.z ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Gravity X', ui.input('inspector-particle-grav-x', Number(obj.gravity?.x ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Gravity Y', ui.input('inspector-particle-grav-y', Number(obj.gravity?.y ?? -2.5).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Gravity Z', ui.input('inspector-particle-grav-z', Number(obj.gravity?.z ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Accel X', ui.input('inspector-particle-acc-x', Number(obj.acceleration?.x ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Accel Y', ui.input('inspector-particle-acc-y', Number(obj.acceleration?.y ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Accel Z', ui.input('inspector-particle-acc-z', Number(obj.acceleration?.z ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                    ${ui.row('Drag', ui.input('inspector-particle-drag', Number(obj.drag ?? 0).toFixed(3), 'number', 'step="0.01" min="0"'))}
                    ${ui.row('Random Spread', ui.input('inspector-particle-spread', Number(obj.randomSpread ?? 0.25).toFixed(2), 'number', 'step="0.01" min="0"'))}
                `)}

                ${fieldset('Visual', `
                    ${ui.field('Sprite', `
                        <div style="display:flex; width:100%; gap:4px;">
                            <input id="inspector-particle-sprite" type="text" value="${String(obj.spritePath || '').replace(/"/g, '&quot;')}" class="ins-input" style="flex:1; min-width:0;" placeholder="/textures/particle.png">
                            <button id="inspector-particle-sprite-pick" type="button" class="tool-btn" style="padding:4px 10px;">Browse</button>
                        </div>
                    `)}
                    ${ui.row('Blend Mode', ui.select('inspector-particle-blend-mode', [
                        { value: 'normal', label: 'Normal' },
                        { value: 'add', label: 'Add' },
                        { value: 'multiply', label: 'Multiply' },
                        { value: 'screen', label: 'Screen' }
                    ], blendMode))}
                    ${ui.row('Start Size', ui.input('inspector-particle-start-size', Number(obj.startSize ?? 0.12).toFixed(3), 'number', 'step="0.01" min="0.001"'))}
                    ${ui.row('End Size', ui.input('inspector-particle-end-size', Number(obj.endSize ?? 0.02).toFixed(3), 'number', 'step="0.01" min="0"'))}
                    ${ui.row('Start Color', ui.color('inspector-particle-start-color', '#' + Number(obj.startColor ?? 0xffffff).toString(16).padStart(6, '0')))}
                    ${ui.row('End Color', ui.color('inspector-particle-end-color', '#' + Number(obj.endColor ?? 0xffc477).toString(16).padStart(6, '0')))}
                    ${ui.row('Start Opacity', ui.input('inspector-particle-start-opacity', Number(obj.startOpacity ?? 1).toFixed(2), 'number', 'step="0.01" min="0" max="1"'))}
                    ${ui.row('End Opacity', ui.input('inspector-particle-end-opacity', Number(obj.endOpacity ?? 0).toFixed(2), 'number', 'step="0.01" min="0" max="1"'))}
                    ${ui.row('Spin', ui.input('inspector-particle-spin', Number(obj.spin ?? 0).toFixed(2), 'number', 'step="0.1"'))}
                `)}

                ${fieldset('Animation', `
                    ${ui.row('Horizontal Frames', ui.input('inspector-particle-frames-horizontal', Math.max(1, Math.floor(Number(obj.spriteFrameHorizontal || 1))), 'number', 'step="1" min="1"'))}
                    ${ui.row('Vertical Frames', ui.input('inspector-particle-frames-vertical', Math.max(1, Math.floor(Number(obj.spriteFrameVertical || 1))), 'number', 'step="1" min="1"'))}
                    ${ui.row('Start Frame', ui.input('inspector-particle-frame-start', Math.max(0, Math.floor(Number(obj.spriteStartFrame || 0))), 'number', 'step="1" min="0"'))}
                    ${ui.row('End Frame', ui.input('inspector-particle-frame-end', Math.max(0, Math.floor(Number(obj.spriteEndFrame || 0))), 'number', 'step="1" min="0"'))}
                    ${ui.row('Mode', ui.select('inspector-particle-animation-mode', [
                        { value: 'lifetime', label: 'LifeTime' },
                        { value: 'loop', label: 'Loop' }
                    ], animationMode))}
                    ${animationMode === 'loop'
                        ? ui.row('Animation Speed', ui.input('inspector-particle-animation-speed', Number(obj.spriteAnimationSpeed ?? 12).toFixed(2), 'number', 'step="0.1" min="0"'))
                        : ''}
                `)}

                ${fieldset('Behavior', `
                    ${ui.row('Loop', ui.checkbox('inspector-particle-loop', obj.loop !== false))}
                    ${ui.row('Space', ui.select('inspector-particle-space', [
                        { value: 'local', label: 'Local' },
                        { value: 'world', label: 'World' }
                    ], String(obj.space || 'local') === 'world' ? 'world' : 'local'))}
                    ${isWorldSpace ? ui.row('Follow In World', ui.checkbox('inspector-particle-follow', obj.followEmitter === true)) : ''}
                    ${ui.row('Collision', ui.checkbox('inspector-particle-collision', obj.collision === true))}
                    ${ui.row('Destroy End', ui.checkbox('inspector-particle-destroy', obj.destroyWhenFinished === true))}
                    <div style="margin-top:8px;">
                        <button id="inspector-particle-reset-btn" type="button" class="ins-tag-add-btn" style="width:100%;">Restart Preview</button>
                    </div>
                `)}
            </div>
        `;

        return createInspectorSection('Particle Emitter', content, 'particleEmitter');
    }

    const controller = {
        buildParticleEmitterRenderInspectorContent,
        installGlobals() {
            windowRef.buildParticleEmitterRenderInspectorContent = buildParticleEmitterRenderInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__particleEmitterRenderInspectorController = controller;
    setEditorContextValue('particleEmitterRenderInspectorController', controller);
    return controller;
}
