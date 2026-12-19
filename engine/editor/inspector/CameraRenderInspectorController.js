import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createCameraRenderInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__cameraRenderInspectorController) return windowRef.__cameraRenderInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);
    const getLockedInspectorUUID = () => (typeof options.getLockedInspectorUUID === 'function' ? options.getLockedInspectorUUID() : windowRef.lockedInspectorUUID);

    function buildCameraRenderInspectorContent(obj) {
        if (!obj || obj.type !== 'Camera') return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();
        const lockedInspectorUUID = getLockedInspectorUUID();
        const isOrthographic = obj.projectionType === 'orthographic';
        const isFisheye = obj.projectionType === 'fisheye';

        const camContent = `
            <div style="padding: 0;">
                <div style="margin-bottom: 10px; display: flex; justify-content: center; align-items: center; background: var(--editor-input-bg); padding: 10px; border-radius: 4px; border: 1px solid var(--editor-border); height: 180px;">
                    <div id="camera-preview-container" style="width: 100%; max-height: 100%; position: relative; display: flex; justify-content: center; align-items: center; background: var(--editor-bg); box-shadow: 0 0 0 1px var(--editor-border-strong), 0 4px 6px rgba(0,0,0,0.5); overflow: hidden; border-radius: 2px;">
                        <canvas id="camera-preview-canvas" style="display: block; width: 100%; height: 100%;"></canvas>
                        <div style="position: absolute; top: 5px; left: 5px; font-size: 10px; color: var(--editor-text); background: color-mix(in srgb, var(--editor-bg) 82%, transparent); padding: 2px 5px; border-radius: 2px; pointer-events: none;">Preview</div>
                    </div>
                </div>
                ${ui.row('Keep Preview', `<input type="checkbox" id="inspector-camera-lock" ${lockedInspectorUUID === obj.uuid ? 'checked' : ''} style="cursor:pointer;">`)}
                ${ui.row('Projection', ui.select('inspector-camera-projection', [
                    { value: 'perspective', label: 'Perspective' },
                    { value: 'orthographic', label: 'Orthographic' },
                    { value: 'fisheye', label: 'Fisheye' }
                ], obj.projectionType || 'perspective'))}
                ${isOrthographic
                    ? ui.row('Ortho Size', ui.input('inspector-camera-ortho-size', obj.orthographicSize ? obj.orthographicSize.toFixed(2) : '10', 'number', 'step="0.1" min="0.01"'))
                    : (isFisheye ? '' : ui.row('Focal Length', ui.input('inspector-focal-len', obj.focalLength ? obj.focalLength.toFixed(1) : '35', 'number', 'step="1"')))
                }
                ${isOrthographic || isFisheye ? '' : ui.row('FOV', ui.input('inspector-fov', obj.fov ? obj.fov.toFixed(1) : '50', 'number', 'step="0.1"'))}
                ${isFisheye ? `
                    ${ui.row('Lens FOV', ui.input('inspector-camera-fisheye-fov', Number(obj.fisheyeFov || 180).toFixed(1), 'number', 'step="1" min="30" max="360"'))}
                    ${ui.row('Lens Zoom', ui.input('inspector-camera-fisheye-zoom', Number(obj.fisheyeZoom || 1).toFixed(2), 'number', 'step="0.05" min="0.1" max="4"'))}
                    ${ui.row('Edge Feather', ui.input('inspector-camera-fisheye-feather', Number(obj.fisheyeEdgeFeather || 0).toFixed(3), 'number', 'step="0.005" min="0" max="0.25"'))}
                    ${ui.row('Capture Quality', ui.select('inspector-camera-fisheye-resolution', [
                        { value: '128', label: '128 (Fastest)' },
                        { value: '256', label: '256 (Fast)' },
                        { value: '512', label: '512 (Balanced)' },
                        { value: '640', label: '640 (Balanced+)' },
                        { value: '768', label: '768 (Quality)' },
                        { value: '1024', label: '1024 (High)' },
                        { value: '2048', label: '2048 (Ultra)' }
                    ], String(obj.fisheyeResolution || 512)))}
                    <div style="margin: 4px 0 8px 74px; color: var(--editor-text-muted); font-size: 10px; line-height: 1.35;">Captures six directions per frame. Lower capture quality costs less GPU time.</div>
                ` : ''}
                ${ui.row('Near', ui.input('inspector-camera-near', obj.near ? obj.near.toFixed(2) : '0.1', 'number', 'step="0.1" min="0.001"'))}
                ${ui.row('Far', ui.input('inspector-camera-far', obj.far ? obj.far.toFixed(1) : '1000', 'number', 'step="1" min="1"'))}
                ${ui.row('Fixed Aspect', ui.checkbox('inspector-camera-fixed-aspect', obj.fixedAspect))}
                <div id="inspector-camera-aspect-row" style="display: ${obj.fixedAspect ? 'flex' : 'none'}; flex-direction: column;">
                    <div style="display: flex; align-items: center; gap: 4px; padding: 3px 0; overflow: hidden;">
                        <span style="flex: 0 0 70px; font-size: 11px; color: var(--editor-text-muted); white-space: nowrap;">Resolution</span>
                        <input id="inspector-camera-res-width" type="number" step="1" min="1" value="${obj.resolutionWidth ? obj.resolutionWidth : 1920}" style="flex: 1; min-width: 0; box-sizing: border-box; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 2px 4px; font-size: 11px; border-radius: 2px;" title="Width">
                        <span style="flex-shrink: 0; color: #666; font-size: 11px;">x</span>
                        <input id="inspector-camera-res-height" type="number" step="1" min="1" value="${obj.resolutionHeight ? obj.resolutionHeight : 1080}" style="flex: 1; min-width: 0; box-sizing: border-box; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); padding: 2px 4px; font-size: 11px; border-radius: 2px;" title="Height">
                    </div>
                </div>
                ${isFisheye ? '' : ui.row('Show Frustum', ui.checkbox('inspector-camera-show-fov', obj.showFOV))}
                ${ui.row('Lock View to Camera', ui.checkbox('inspector-camera-lock-view', obj.lockViewToCamera))}
            </div>
        `;

        return createInspectorSection('Camera Settings', camContent, 'camera');
    }

    const controller = {
        buildCameraRenderInspectorContent,
        installGlobals() {
            windowRef.buildCameraRenderInspectorContent = buildCameraRenderInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__cameraRenderInspectorController = controller;
    setEditorContextValue('cameraRenderInspectorController', controller);
    return controller;
}
