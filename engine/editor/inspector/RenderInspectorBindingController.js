import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createRenderInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;

    if (!windowRef || !THREERef || !PropertyChangeCommandRef) return null;
    if (windowRef.__renderInspectorBindingController) return windowRef.__renderInspectorBindingController;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const updateCameraPreview = () => {
        if (typeof options.updateCameraPreview === 'function') {
            options.updateCameraPreview();
            return;
        }
        if (typeof windowRef.updateCameraPreview === 'function') windowRef.updateCameraPreview();
    };
    const setLockedInspectorUUID = (value) => {
        if (typeof options.setLockedInspectorUUID === 'function') {
            options.setLockedInspectorUUID(value || null);
            return;
        }
        windowRef.lockedInspectorUUID = value || null;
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

    function bindCameraControls(obj) {
        if (!obj || obj.type !== 'Camera') return;

        const projectionSelect = document.getElementById('inspector-camera-projection');
        const focalInput = document.getElementById('inspector-focal-len');
        const fovInput = document.getElementById('inspector-fov');
        const orthoSizeInput = document.getElementById('inspector-camera-ortho-size');

        if (projectionSelect) {
            projectionSelect.addEventListener('change', () => {
                executePropertyChange(obj, 'projectionType', projectionSelect.value);
            });
        }

        if (focalInput) {
            focalInput.addEventListener('change', () => {
                const value = parseFloat(focalInput.value);
                if (!Number.isFinite(value)) return;
                if (executePropertyChange(obj, 'focalLength', value) && fovInput && obj.fov) {
                    fovInput.value = obj.fov.toFixed(1);
                }
            });
        }

        if (fovInput) {
            fovInput.addEventListener('change', () => {
                const value = parseFloat(fovInput.value);
                if (!Number.isFinite(value)) return;
                if (executePropertyChange(obj, 'fov', value) && focalInput && obj.focalLength) {
                    focalInput.value = obj.focalLength.toFixed(1);
                }
            });
        }

        if (orthoSizeInput) {
            orthoSizeInput.addEventListener('change', () => {
                const value = parseFloat(orthoSizeInput.value);
                if (!Number.isFinite(value)) return;
                executePropertyChange(obj, 'orthographicSize', value);
            });
        }

        const nearInput = document.getElementById('inspector-camera-near');
        if (nearInput) {
            nearInput.addEventListener('change', () => {
                const value = parseFloat(nearInput.value);
                if (!Number.isFinite(value)) return;
                executePropertyChange(obj, 'near', value);
            });
        }

        const farInput = document.getElementById('inspector-camera-far');
        if (farInput) {
            farInput.addEventListener('change', () => {
                const value = parseFloat(farInput.value);
                if (!Number.isFinite(value)) return;
                executePropertyChange(obj, 'far', value);
            });
        }

        const fixedAspectCheck = document.getElementById('inspector-camera-fixed-aspect');
        const customAspectRow = document.getElementById('inspector-camera-aspect-row');
        if (fixedAspectCheck) {
            fixedAspectCheck.addEventListener('change', () => {
                executePropertyChange(obj, 'fixedAspect', fixedAspectCheck.checked);
                if (customAspectRow) {
                    customAspectRow.style.display = fixedAspectCheck.checked ? 'flex' : 'none';
                }
                updateCameraPreview();
            });
        }

        const resWidthInput = document.getElementById('inspector-camera-res-width');
        if (resWidthInput) {
            resWidthInput.addEventListener('change', () => {
                const value = parseInt(resWidthInput.value, 10);
                if (!Number.isFinite(value)) return;
                if (!executePropertyChange(obj, 'resolutionWidth', value)) return;
                const container = document.getElementById('camera-preview-container');
                if (container && obj.fixedAspect) {
                    const height = obj.resolutionHeight || 1;
                    container.style.aspectRatio = (value / height).toFixed(5);
                }
                updateCameraPreview();
            });
        }

        const resHeightInput = document.getElementById('inspector-camera-res-height');
        if (resHeightInput) {
            resHeightInput.addEventListener('change', () => {
                const value = parseInt(resHeightInput.value, 10);
                if (!Number.isFinite(value)) return;
                if (!executePropertyChange(obj, 'resolutionHeight', value)) return;
                const container = document.getElementById('camera-preview-container');
                if (container && obj.fixedAspect) {
                    const width = obj.resolutionWidth || 1;
                    container.style.aspectRatio = (width / value).toFixed(5);
                }
                updateCameraPreview();
            });
        }

        const showFOVCheck = document.getElementById('inspector-camera-show-fov');
        if (showFOVCheck) {
            showFOVCheck.addEventListener('change', () => {
                executePropertyChange(obj, 'showFOV', showFOVCheck.checked);
            });
        }

        const lockCheck = document.getElementById('inspector-camera-lock');
        if (lockCheck) {
            lockCheck.addEventListener('change', () => {
                setLockedInspectorUUID(lockCheck.checked ? obj.uuid : null);
            });
        }
    }

    function bindLightControls(obj) {
        if (!obj || (obj.type !== 'DirectionalLight' && obj.type !== 'PointLight' && obj.type !== 'SpotLight')) return;

        const colorInput = document.getElementById('inspector-light-color');
        if (colorInput) {
            colorInput.addEventListener('input', (event) => {
                obj.color = parseInt(event.target.value.replace('#', '0x'), 16);
                markSceneDirty();
            });
        }

        const intensityInput = document.getElementById('inspector-light-intensity');
        if (intensityInput) {
            intensityInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.intensity = value;
                markSceneDirty();
            });
        }

        const distanceInput = document.getElementById('inspector-light-distance');
        if (distanceInput) {
            distanceInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.distance = value;
                markSceneDirty();
            });
        }

        const decayInput = document.getElementById('inspector-light-decay');
        if (decayInput) {
            decayInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.decay = value;
                markSceneDirty();
            });
        }

        const angleInput = document.getElementById('inspector-light-angle');
        if (angleInput) {
            angleInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.angle = THREERef.MathUtils.degToRad(value);
                markSceneDirty();
            });
        }

        const penumbraInput = document.getElementById('inspector-light-penumbra');
        if (penumbraInput) {
            penumbraInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.penumbra = value;
                markSceneDirty();
            });
        }

        const shadowInput = document.getElementById('inspector-light-shadow');
        if (shadowInput) {
            shadowInput.addEventListener('change', (event) => {
                obj.castShadow = event.target.checked;
                markSceneDirty();
            });
        }

        const shadowBiasInput = document.getElementById('inspector-light-shadow-bias');
        if (shadowBiasInput) {
            shadowBiasInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.shadowBias = value;
                markSceneDirty();
            });
        }

        const shadowRadiusInput = document.getElementById('inspector-light-shadow-radius');
        if (shadowRadiusInput) {
            shadowRadiusInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.shadowRadius = value;
                markSceneDirty();
            });
        }

        const shadowResolutionInput = document.getElementById('inspector-light-shadow-res');
        if (shadowResolutionInput) {
            shadowResolutionInput.addEventListener('change', (event) => {
                const value = parseInt(event.target.value, 10);
                if (!Number.isFinite(value)) return;
                obj.shadowResolution = value;
                markSceneDirty();
            });
        }

        const shadowDistanceInput = document.getElementById('inspector-light-shadow-distance');
        if (shadowDistanceInput) {
            shadowDistanceInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.shadowDistance = Math.max(1, value);
                markSceneDirty();
            });
        }

        const shadowCacheInput = document.getElementById('inspector-light-shadow-cache');
        if (shadowCacheInput) {
            shadowCacheInput.addEventListener('change', (event) => {
                obj.shadowStaticCache = event.target.checked;
                markSceneDirty();
            });
        }

        const shadowCullInput = document.getElementById('inspector-light-shadow-cull');
        if (shadowCullInput) {
            shadowCullInput.addEventListener('change', (event) => {
                obj.shadowCasterCulling = event.target.checked;
                markSceneDirty();
            });
        }

        const enabledInput = document.getElementById('inspector-light-enabled');
        if (enabledInput) {
            enabledInput.addEventListener('change', (event) => {
                obj.enabled = event.target.checked;
                markSceneDirty();
            });
        }
    }

    function bindRenderInspectorControls(obj) {
        bindCameraControls(obj);
        bindLightControls(obj);
    }

    const controller = {
        bindCameraControls,
        bindLightControls,
        bindRenderInspectorControls,
        installGlobals() {
            windowRef.bindRenderInspectorControls = bindRenderInspectorControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__renderInspectorBindingController = controller;
    setEditorContextValue('renderInspectorBindingController', controller);
    return controller;
}
