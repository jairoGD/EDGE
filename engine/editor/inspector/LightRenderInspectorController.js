import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { buildDirectionalShadowInspector, buildDirectionalShadowResolutionInspector } from './DirectionalShadowInspector.js';

export function createLightRenderInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__lightRenderInspectorController) return windowRef.__lightRenderInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function buildLightRenderInspectorContent(obj) {
        if (!obj) return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();
        if (obj.type === 'LightProbeGrid') {
            const probeCount = obj.resolutionX * obj.resolutionY * obj.resolutionZ;
            const content = `
                <div style="padding:0">
                    ${ui.row('Enabled', ui.checkbox('inspector-probe-enabled', obj.enabled))}
                    ${ui.row('Show Probes', ui.checkbox('inspector-probe-show', obj.showProbes))}
                    ${ui.row('Intensity', ui.input('inspector-probe-intensity', obj.intensity.toFixed(2), 'number', 'step="0.05" min="0"'))}
                    ${ui.header('Bleed')}
                    ${ui.row('Bleed Amount', `<span id="inspector-probe-bleed-amount-value" style="font-size:10px;margin-right:6px">${obj.bleedAmount.toFixed(1)}×</span>` + ui.input('inspector-probe-bleed-amount', obj.bleedAmount, 'range', 'min="0" max="12" step="0.1" style="width:90px"'))}
                    ${ui.row('Reach (probes)', `<span id="inspector-probe-bleed-reach-value" style="font-size:10px;margin-right:6px">${obj.bleedReach.toFixed(1)}</span>` + ui.input('inspector-probe-bleed-reach', obj.bleedReach, 'range', 'min="0" max="6" step="0.1" style="width:90px"'))}
                    ${ui.header('Volume Size')}
                    ${ui.row('Width X', ui.input('inspector-probe-width', obj.width.toFixed(2), 'number', 'step="0.1" min="0.1"'))}
                    ${ui.row('Height Y', ui.input('inspector-probe-height', obj.height.toFixed(2), 'number', 'step="0.1" min="0.1"'))}
                    ${ui.row('Depth Z', ui.input('inspector-probe-depth', obj.depth.toFixed(2), 'number', 'step="0.1" min="0.1"'))}
                    ${ui.header('Probe Resolution')}
                    ${ui.row('X', ui.input('inspector-probe-resolution-x', obj.resolutionX, 'number', 'step="1" min="2" max="12"'))}
                    ${ui.row('Y', ui.input('inspector-probe-resolution-y', obj.resolutionY, 'number', 'step="1" min="2" max="12"'))}
                    ${ui.row('Z', ui.input('inspector-probe-resolution-z', obj.resolutionZ, 'number', 'step="1" min="2" max="12"'))}
                    ${ui.header('Bake Settings')}
                    ${ui.row('Cube Face', ui.select('inspector-probe-cubemap-size', [8, 16, 32, 64, 128].map((size) => ({ value: String(size), label: String(size) })), obj.cubemapSize))}
                    ${ui.row('Near', ui.input('inspector-probe-near', obj.captureNear.toFixed(3), 'number', 'step="0.01" min="0.001"'))}
                    ${ui.row('Far', ui.input('inspector-probe-far', obj.captureFar.toFixed(1), 'number', 'step="1" min="0.1"'))}
                    <button type="button" id="inspector-probe-bake" class="gc-btn-small" style="margin-top:10px;width:100%">Bake Lighting</button>
                    <div id="inspector-probe-status" style="font-size:10px;opacity:.75;margin-top:6px">${obj.bakedCoefficients ? `Baked ${probeCount} probes` : `Not baked · ${probeCount} probes`}</div>
                </div>`;
            return createInspectorSection('Light Probe Grid', content, 'lightProbeGrid');
        }
        if (obj.type !== 'DirectionalLight' && obj.type !== 'PointLight' && obj.type !== 'SpotLight') return '';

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
                ${obj.type === 'DirectionalLight' ? ui.row('Shadow Map', ui.select('inspector-light-shadow-map-type', [
                    { value: 'pcf', label: 'PCF (Soft)' },
                    { value: 'basic', label: 'Basic (Hard)' }
                ], obj.shadowMapType || 'pcf')) : ''}
                ${ui.row('Bias', ui.input('inspector-light-shadow-bias', (obj.shadowBias || 0).toFixed(5), 'number', 'step="0.00001"'))}
                ${obj.type === 'DirectionalLight' ? ui.row('Normal Bias', ui.input('inspector-light-shadow-normal-bias', Number(obj.shadowNormalBias ?? 0).toFixed(4), 'number', 'step="0.0001" min="0"')) : ''}
                ${ui.row('Smoothness', ui.input('inspector-light-shadow-radius', Number(obj.shadowRadius ?? 1).toFixed(1), 'number', 'step="0.1" min="0"'))}
                ${obj.type === 'DirectionalLight' ? buildDirectionalShadowResolutionInspector(obj, ui) : ui.row('Resolution', ui.select('inspector-light-shadow-res', [
                    { value: '512', label: '512' },
                    { value: '1024', label: '1024' },
                    { value: '2048', label: '2048' },
                    { value: '4096', label: '4096' }
                ], obj.shadowResolution))}
                ${obj.type === 'DirectionalLight' ? buildDirectionalShadowInspector(obj, ui, windowRef.engineRef?.renderer?.capabilities?.maxTextureSize) : ''}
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
                    ${ui.row('Cast Shadows', ui.checkbox('inspector-light-shadow', obj.castShadow,
                        obj.type === 'DirectionalLight' && !obj.castShadow && !obj.canCastShadow()
                            ? 'disabled title="Another Directional Light already casts shadows"'
                            : ''))}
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
