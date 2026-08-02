import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createLightRenderInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__lightRenderInspectorController) return windowRef.__lightRenderInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function buildLightRenderInspectorContent(obj) {
        if (!obj || (obj.type !== 'DirectionalLight' && obj.type !== 'PointLight' && obj.type !== 'SpotLight')) return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();

        let lightSpecificContent = '';

        if (obj.type !== 'DirectionalLight') {
            lightSpecificContent += `
                ${ui.row('Distance', ui.input('inspector-light-distance', (obj.distance || 0).toFixed(2), 'number', 'step="0.1" min="0"'))}
                ${ui.row('Decay', ui.input('inspector-light-decay', (obj.decay || 2).toFixed(2), 'number', 'step="0.1" min="0"'))}
            `;
        }

        if (obj.type === 'SpotLight') {
            lightSpecificContent += `
                ${ui.row('Angle', ui.input('inspector-light-angle', THREERef.MathUtils.radToDeg(obj.angle || Math.PI / 4).toFixed(1), 'number', 'step="1" min="0" max="90"'))}
                ${ui.row('Penumbra', ui.input('inspector-light-penumbra', (obj.penumbra || 0).toFixed(2), 'number', 'step="0.1" min="0" max="1"'))}
            `;
        }

        if (obj.type === 'DirectionalLight') {
            lightSpecificContent += `
                ${ui.row('Shadow Distance', ui.input('inspector-light-shadow-distance', Number(obj.shadowDistance ?? 120).toFixed(1), 'number', 'step="1" min="1"'))}
            `;
        }

        const lightContent = `
            <div style="padding: 0;">
                ${ui.row('Color', ui.color('inspector-light-color', '#' + new THREERef.Color(obj.color).getHexString()))}
                ${ui.row('Intensity', ui.input('inspector-light-intensity', obj.intensity.toFixed(2), 'number', 'step="0.1" min="0"'))}

                ${lightSpecificContent}

                ${ui.header('Shadow Settings')}
                ${ui.row('Bias', ui.input('inspector-light-shadow-bias', (obj.shadowBias || 0).toFixed(5), 'number', 'step="0.00001"'))}
                ${ui.row('Smoothness', ui.input('inspector-light-shadow-radius', (obj.shadowRadius || 1).toFixed(1), 'number', 'step="0.1" min="0"'))}
                ${ui.row('Resolution', ui.select('inspector-light-shadow-res', [
                    { value: '512', label: '512' },
                    { value: '1024', label: '1024' },
                    { value: '2048', label: '2048' },
                    { value: '4096', label: '4096' }
                ], obj.shadowResolution))}
                ${obj.type === 'PointLight'
                    ? ui.row('Update FPS', ui.input('inspector-light-shadow-update-fps', Number(obj.shadowUpdateFPS ?? 30).toFixed(0), 'number', 'step="1" min="1" max="240"'))
                    : ''}

                <div style="margin-top: 8px;">
                    ${obj.type === 'DirectionalLight' || obj.type === 'PointLight'
                        ? ui.row('Static Cache', ui.checkbox(
                            'inspector-light-shadow-cache',
                            obj.type === 'DirectionalLight' ? obj.shadowStaticCache !== false : obj.shadowStaticCache === true
                        ))
                        : ''}
                    ${obj.type === 'DirectionalLight' ? ui.row('Caster Culling', ui.checkbox('inspector-light-shadow-cull', obj.shadowCasterCulling !== false)) : ''}
                    ${ui.row('Cast Shadows', ui.checkbox('inspector-light-shadow', obj.castShadow))}
                    ${ui.row('Enabled', ui.checkbox('inspector-light-enabled', obj.enabled))}
                </div>

                <div style="font-size: 9px; color: #555; margin-top: 10px; font-style: italic;">
                    ${obj.type === 'DirectionalLight'
                        ? '* Directional lights affect the whole scene from their rotation. Shadows are off by default for extra lights.'
                        : (obj.type === 'SpotLight'
                            ? '* Cone indicates light range and angle.'
                            : '* Point shadows update at the configured FPS. Static Cache updates only when the light changes.')}
                </div>
            </div>
        `;

        return createInspectorSection('Light Settings', lightContent, 'directionalLight');
    }

    const controller = {
        buildLightRenderInspectorContent,
        installGlobals() {
            windowRef.buildLightRenderInspectorContent = buildLightRenderInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__lightRenderInspectorController = controller;
    setEditorContextValue('lightRenderInspectorController', controller);
    return controller;
}
