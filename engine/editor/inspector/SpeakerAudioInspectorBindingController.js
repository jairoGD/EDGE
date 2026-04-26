import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const AUDIO_EXTENSIONS = ['.wav', '.ogg', '.mp3', '.m4a', '.aac', '.flac'];

export function createSpeakerAudioInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;

    if (!windowRef || !PropertyChangeCommandRef) return null;
    if (windowRef.__speakerAudioInspectorBindingController) return windowRef.__speakerAudioInspectorBindingController;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const showPicker = (...args) => (typeof options.showPicker === 'function' ? options.showPicker(...args) : (windowRef.showPicker ? windowRef.showPicker(...args) : undefined));
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') return options.markSceneDirty();
        if (typeof windowRef.markSceneDirty === 'function') return windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector();
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector();
    };
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const normalizePath = (value) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(value);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };

    function executePropertyChange(obj, property, nextValue) {
        if (!obj) return false;
        const history = getHistory();
        if (!history) return false;
        const previousValue = obj[property];
        if (previousValue === nextValue) return false;
        const command = new PropertyChangeCommandRef(windowRef.engineRef, obj.uuid, property, previousValue, nextValue);
        history.execute(command);
        markSceneDirty();
        return true;
    }

    function bindNumberInput(obj, id, property, options = {}) {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('input', (event) => {
            const value = parseFloat(event.target.value);
            if (!Number.isFinite(value)) return;
            const clamped = typeof options.clamp === 'function' ? options.clamp(value) : value;
            obj[property] = clamped;
            markSceneDirty();
        });
    }

    function bindCheckbox(obj, id, property) {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('change', (event) => {
            executePropertyChange(obj, property, !!event.target.checked);
        });
    }

    function bindSpeakerAudioControls(obj) {
        if (!obj || obj.type !== 'Speaker') return;

        bindCheckbox(obj, 'inspector-speaker-autoplay', 'autoplay');
        bindCheckbox(obj, 'inspector-speaker-loop', 'loop');

        bindNumberInput(obj, 'inspector-speaker-volume', 'volume', {
            clamp: (value) => Math.max(0, value)
        });
        bindNumberInput(obj, 'inspector-speaker-playback-rate', 'playbackRate', {
            clamp: (value) => Math.max(0.01, value)
        });
        bindNumberInput(obj, 'inspector-speaker-ref-distance', 'refDistance', {
            clamp: (value) => Math.max(0.01, value)
        });
        bindNumberInput(obj, 'inspector-speaker-max-distance', 'maxDistance', {
            clamp: (value) => Math.max(0.01, value)
        });
        bindNumberInput(obj, 'inspector-speaker-rolloff', 'rolloffFactor', {
            clamp: (value) => Math.max(0, value)
        });
        bindNumberInput(obj, 'inspector-speaker-cone-inner', 'coneInner', {
            clamp: (value) => Math.max(0, Math.min(360, value))
        });
        bindNumberInput(obj, 'inspector-speaker-cone-outer', 'coneOuter', {
            clamp: (value) => Math.max(0, Math.min(360, value))
        });
        bindNumberInput(obj, 'inspector-speaker-cone-gain', 'coneOuterGain', {
            clamp: (value) => Math.max(0, Math.min(1, value))
        });

        const distanceModelSelect = document.getElementById('inspector-speaker-distance-model');
        if (distanceModelSelect) {
            distanceModelSelect.addEventListener('change', () => {
                executePropertyChange(obj, 'distanceModel', distanceModelSelect.value || 'inverse');
            });
        }

        const browseButton = document.getElementById('inspector-speaker-browse');
        if (browseButton) {
            browseButton.addEventListener('click', () => {
                const projectRoot = normalizePath(getProjectRoot() || '');
                const soundsRoot = projectRoot ? `${projectRoot.replace(/\/$/, '')}/sounds` : '';
                showPicker(
                    'Select Audio',
                    soundsRoot || projectRoot || 'C:/',
                    (selectedPath) => {
                        const relative = relativizePath(selectedPath);
                        executePropertyChange(obj, 'soundPath', relative);
                        refreshInspector();
                    },
                    AUDIO_EXTENSIONS,
                    {
                        rootPath: soundsRoot || projectRoot || null,
                        rootLabel: 'Sounds',
                        confirmLabel: 'Select Audio'
                    }
                );
            });
        }

        const clearButton = document.getElementById('inspector-speaker-clear');
        if (clearButton) {
            clearButton.addEventListener('click', () => {
                executePropertyChange(obj, 'soundPath', '');
                refreshInspector();
            });
        }

        const previewButton = document.getElementById('inspector-speaker-preview');
        if (previewButton) {
            previewButton.addEventListener('click', () => {
                if (typeof obj.playPreview === 'function') obj.playPreview(windowRef.engineRef);
            });
        }

        const stopPreviewButton = document.getElementById('inspector-speaker-stop-preview');
        if (stopPreviewButton) {
            stopPreviewButton.addEventListener('click', () => {
                if (typeof obj.stopPreview === 'function') obj.stopPreview(windowRef.engineRef);
            });
        }
    }

    const controller = {
        bindSpeakerAudioControls,
        installGlobals() {
            windowRef.bindSpeakerAudioControls = bindSpeakerAudioControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__speakerAudioInspectorBindingController = controller;
    setEditorContextValue('speakerAudioInspectorBindingController', controller);
    return controller;
}
