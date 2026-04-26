import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createSpeakerAudioInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__speakerAudioInspectorController) return windowRef.__speakerAudioInspectorController;

    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getEditorUI = () => (typeof options.getEditorUI === 'function' ? options.getEditorUI() : windowRef.editorUI);

    function buildSpeakerAudioInspectorContent(obj) {
        if (!obj || obj.type !== 'Speaker') return '';

        const createInspectorSection = getCreateInspectorSection();
        const ui = getEditorUI();
        const safeSoundPath = String(obj.soundPath || '');

        const content = `
            <div style="padding: 0;">
                ${ui.field('Sound File', `
                    <div style="display:flex; gap:6px; align-items:center;">
                        <input type="text" id="inspector-speaker-sound-path" value="${safeSoundPath.replace(/"/g, '&quot;')}" class="ins-input" readonly style="flex:1; min-width:0; font-family:monospace;">
                        <button type="button" id="inspector-speaker-browse" class="tool-btn" style="padding:4px 10px;">Browse</button>
                        <button type="button" id="inspector-speaker-clear" class="tool-btn" style="padding:4px 10px;">Clear</button>
                    </div>
                `)}
                <div style="display:flex; gap:6px; margin-bottom:10px;">
                    <button type="button" id="inspector-speaker-preview" class="tool-btn" style="flex:1; padding:5px 10px;">Play Preview</button>
                    <button type="button" id="inspector-speaker-stop-preview" class="tool-btn" style="flex:1; padding:5px 10px;">Stop</button>
                </div>
                ${ui.row('Autoplay', ui.checkbox('inspector-speaker-autoplay', obj.autoplay))}
                ${ui.row('Loop', ui.checkbox('inspector-speaker-loop', obj.loop))}
                ${ui.row('Volume', ui.input('inspector-speaker-volume', Number(obj.volume || 0).toFixed(2), 'number', 'step="0.01" min="0"'))}
                ${ui.row('Pitch', ui.input('inspector-speaker-playback-rate', Number(obj.playbackRate || 1).toFixed(2), 'number', 'step="0.01" min="0.01"'))}
                ${ui.row('Distance Model', ui.select('inspector-speaker-distance-model', [
                    { value: 'inverse', label: 'Inverse' },
                    { value: 'linear', label: 'Linear' },
                    { value: 'exponential', label: 'Exponential' }
                ], obj.distanceModel || 'inverse'))}
                ${ui.row('Ref Distance', ui.input('inspector-speaker-ref-distance', Number(obj.refDistance || 0).toFixed(2), 'number', 'step="0.1" min="0.01"'))}
                ${ui.row('Max Distance', ui.input('inspector-speaker-max-distance', Number(obj.maxDistance || 0).toFixed(2), 'number', 'step="0.1" min="0.01"'))}
                ${ui.row('Rolloff', ui.input('inspector-speaker-rolloff', Number(obj.rolloffFactor || 0).toFixed(2), 'number', 'step="0.01" min="0"'))}
                ${ui.header('Directional Cone')}
                ${ui.row('Inner', ui.input('inspector-speaker-cone-inner', Number(obj.coneInner || 0).toFixed(1), 'number', 'step="1" min="0" max="360"'))}
                ${ui.row('Outer', ui.input('inspector-speaker-cone-outer', Number(obj.coneOuter || 0).toFixed(1), 'number', 'step="1" min="0" max="360"'))}
                ${ui.row('Outer Gain', ui.input('inspector-speaker-cone-gain', Number(obj.coneOuterGain || 0).toFixed(2), 'number', 'step="0.01" min="0" max="1"'))}
            </div>
        `;

        return createInspectorSection('Speaker Audio', content, 'audio');
    }

    const controller = {
        buildSpeakerAudioInspectorContent,
        installGlobals() {
            windowRef.buildSpeakerAudioInspectorContent = buildSpeakerAudioInspectorContent;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__speakerAudioInspectorController = controller;
    setEditorContextValue('speakerAudioInspectorController', controller);
    return controller;
}
