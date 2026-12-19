import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { setBlendShape } from '../../core/BlendShapes.js?v=2';
import { bindLightProbeGridInspector } from './LightProbeGridInspectorBinding.js?v=2';
import { bindTrailRendererInspectorControls } from './TrailRendererInspector.js?v=1';
import { bindDirectionalShadowInspector } from './DirectionalShadowInspector.js';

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
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const relativizePath = (...args) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(...args);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(...args);
        return args[0];
    };
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };
    const refreshInspector = (...args) => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector(...args);
        return undefined;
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

    function bindModelControls(obj) {
        if (!obj || (obj.type !== 'GameObject' && obj.type !== 'PrefabActor' && obj.type !== 'Empty')) return;
        const modelInvisibleCheckbox = document.getElementById('inspector-model-invisible');
        if (modelInvisibleCheckbox) {
            modelInvisibleCheckbox.addEventListener('change', () => {
                executePropertyChange(obj, 'runtimeInvisible', modelInvisibleCheckbox.checked);
            });
        }
        const modelShowBonesCheckbox = document.getElementById('inspector-model-show-bones');
        if (modelShowBonesCheckbox) {
            modelShowBonesCheckbox.addEventListener('change', () => {
                executePropertyChange(obj, 'editorShowBones', modelShowBonesCheckbox.checked);
            });
        }

        const cloneVisibilityOverrides = () => (Array.isArray(obj.meshVisibilityOverrides)
            ? obj.meshVisibilityOverrides.map((entry) => ({ ...entry }))
            : []);
        const updateMeshVisibilityButton = (button, visible) => {
            button.dataset.meshVisible = String(visible);
            button.title = visible ? 'Mesh visible (click to hide)' : 'Mesh hidden (click to show)';
            const icon = button.querySelector('.inspector-model-mesh-visibility-icon');
            const iconPath = `engine/editor/ui/icons/${visible ? 'show.svg' : 'hide.svg'}`;
            if (icon) {
                icon.style.webkitMask = `url('${iconPath}') center / contain no-repeat`;
                icon.style.mask = `url('${iconPath}') center / contain no-repeat`;
            }
            const name = button.parentElement?.querySelector('.inspector-model-mesh-name');
            if (name) name.style.color = visible ? 'var(--editor-text)' : 'var(--editor-text-muted)';
        };
        const meshListToggle = document.getElementById('inspector-model-mesh-list-toggle');
        const meshList = document.getElementById('inspector-model-mesh-list');
        const meshListArrow = document.getElementById('inspector-model-mesh-list-arrow');
        if (meshListToggle && meshList) {
            meshListToggle.addEventListener('click', () => {
                const expanded = meshListToggle.getAttribute('aria-expanded') !== 'true';
                meshListToggle.setAttribute('aria-expanded', String(expanded));
                meshList.style.display = expanded ? 'block' : 'none';
                if (meshListArrow) meshListArrow.innerHTML = expanded ? '&#9660;' : '&#9654;';
            });
        }
        const blendListToggle = document.getElementById('inspector-blend-shape-list-toggle');
        const blendList = document.getElementById('inspector-blend-shape-list');
        const blendListArrow = document.getElementById('inspector-blend-shape-list-arrow');
        if (blendListToggle && blendList) {
            blendListToggle.addEventListener('click', () => {
                const expanded = blendListToggle.getAttribute('aria-expanded') !== 'true';
                blendListToggle.setAttribute('aria-expanded', String(expanded));
                blendList.style.display = expanded ? 'block' : 'none';
                if (blendListArrow) blendListArrow.innerHTML = expanded ? '&#9660;' : '&#9654;';
            });
        }
        document.querySelectorAll('.inspector-blend-shape-slider').forEach((slider) => {
            const name = slider.dataset.shapeName;
            slider.addEventListener('input', () => {
                const value = Number(slider.value);
                setBlendShape(obj, name, value, false);
                const label = slider.parentElement?.querySelector('.inspector-blend-shape-value');
                if (label) label.textContent = value.toFixed(2);
            });
            slider.addEventListener('change', () => {
                const next = { ...(obj.blendShapeOverrides || {}), [name]: Number(slider.value) };
                executePropertyChange(obj, 'blendShapeOverrides', next);
            });
        });
        document.querySelectorAll('.inspector-model-mesh-visible').forEach((button) => {
            button.addEventListener('click', () => {
                const engine = getEngine();
                const meshReference = String(button.dataset.meshReference || '').trim();
                const mesh = engine?.logic?.getMesh?.(obj, meshReference);
                if (!mesh) return;
                const visible = button.dataset.meshVisible !== 'true';

                const nextOverrides = cloneVisibilityOverrides();
                let entryIndex = nextOverrides.findIndex((entry) => (
                    String(entry?.uuid || '') === String(mesh.uuid || '')
                ));
                if (entryIndex < 0) {
                    entryIndex = nextOverrides.findIndex((entry) => (
                        String(entry?.name || '') === String(mesh.name || '')
                    ));
                }
                const nextEntry = {
                    uuid: String(mesh.uuid || ''),
                    name: String(mesh.name || ''),
                    visible
                };
                if (entryIndex >= 0) nextOverrides[entryIndex] = nextEntry;
                else nextOverrides.push(nextEntry);

                if (!executePropertyChange(obj, 'meshVisibilityOverrides', nextOverrides)) return;
                updateMeshVisibilityButton(button, visible);
            });
        });

        const copyText = async (value) => {
            if (!value) return false;
            if (windowRef.navigator?.clipboard && windowRef.isSecureContext) {
                try {
                    await windowRef.navigator.clipboard.writeText(value);
                    return true;
                } catch (_error) { }
            }
            const textarea = document.createElement('textarea');
            textarea.value = value;
            textarea.setAttribute('readonly', '');
            textarea.style.position = 'fixed';
            textarea.style.top = '-10000px';
            document.body.appendChild(textarea);
            textarea.select();
            const copied = document.execCommand('copy');
            textarea.remove();
            return copied;
        };
        document.querySelectorAll('.inspector-model-mesh-copy').forEach((button) => {
            button.addEventListener('click', async () => {
                const originalTitle = button.title;
                const copied = await copyText(String(button.dataset.meshName || ''));
                button.title = copied ? 'Copied!' : 'Copy failed';
                setTimeout(() => { button.title = originalTitle; }, 1200);
            });
        });
    }

    function bindCameraControls(obj) {
        if (!obj || obj.type !== 'Camera') return;

        const projectionSelect = document.getElementById('inspector-camera-projection');
        const focalInput = document.getElementById('inspector-focal-len');
        const fovInput = document.getElementById('inspector-fov');
        const orthoSizeInput = document.getElementById('inspector-camera-ortho-size');
        const fisheyeFovInput = document.getElementById('inspector-camera-fisheye-fov');
        const fisheyeZoomInput = document.getElementById('inspector-camera-fisheye-zoom');
        const fisheyeFeatherInput = document.getElementById('inspector-camera-fisheye-feather');
        const fisheyeResolutionInput = document.getElementById('inspector-camera-fisheye-resolution');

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

        const bindFisheyeNumber = (input, property) => {
            if (!input) return;
            input.addEventListener('change', () => {
                const value = parseFloat(input.value);
                if (!Number.isFinite(value)) return;
                if (executePropertyChange(obj, property, value)) updateCameraPreview();
            });
        };
        bindFisheyeNumber(fisheyeFovInput, 'fisheyeFov');
        bindFisheyeNumber(fisheyeZoomInput, 'fisheyeZoom');
        bindFisheyeNumber(fisheyeFeatherInput, 'fisheyeEdgeFeather');
        if (fisheyeResolutionInput) {
            fisheyeResolutionInput.addEventListener('change', () => {
                if (executePropertyChange(obj, 'fisheyeResolution', parseInt(fisheyeResolutionInput.value, 10))) {
                    updateCameraPreview();
                }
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
        const lockViewCheck = document.getElementById('inspector-camera-lock-view');
        if (lockViewCheck) {
            lockViewCheck.addEventListener('change', () => {
                executePropertyChange(obj, 'lockViewToCamera', lockViewCheck.checked);
            });
        }
        if (lockCheck) {
            lockCheck.addEventListener('change', () => {
                setLockedInspectorUUID(lockCheck.checked ? obj.uuid : null);
            });
        }
    }

    function bindLightControls(obj) {
        if (!obj || (obj.type !== 'DirectionalLight' && obj.type !== 'PointLight' && obj.type !== 'SpotLight')) return;
        bindDirectionalShadowInspector(obj, { documentRef: windowRef.document || globalThis.document, markSceneDirty, executePropertyChange,
            maxTextureSize: getEngine()?.renderer?.capabilities?.maxTextureSize });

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
                const previousValue = obj.castShadow;
                obj.castShadow = event.target.checked;
                event.target.checked = obj.castShadow;
                if (obj.castShadow !== previousValue) markSceneDirty();
            });
        }

        const shadowBiasInput = document.getElementById('inspector-light-shadow-bias');
        const shadowMapTypeInput = document.getElementById('inspector-light-shadow-map-type');
        if (shadowMapTypeInput) {
            shadowMapTypeInput.addEventListener('change', (event) => {
                obj.shadowMapType = event.target.value === 'basic' ? 'basic' : 'pcf';
                markSceneDirty();
            });
        }
        if (shadowBiasInput) {
            shadowBiasInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.shadowBias = value;
                markSceneDirty();
            });
        }

        const shadowNormalBiasInput = document.getElementById('inspector-light-shadow-normal-bias');
        if (shadowNormalBiasInput) {
            shadowNormalBiasInput.addEventListener('input', (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                obj.shadowNormalBias = Math.max(0, value);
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
        if (shadowResolutionInput && obj.type !== 'DirectionalLight') {
            shadowResolutionInput.addEventListener('change', (event) => {
                const value = parseInt(event.target.value, 10);
                if (!Number.isFinite(value)) return;
                obj.shadowResolution = value;
                markSceneDirty();
            });
        }

        const shadowUpdateFpsInput = document.getElementById('inspector-light-shadow-update-fps');
        if (shadowUpdateFpsInput) {
            shadowUpdateFpsInput.addEventListener('change', (event) => {
                const value = parseInt(event.target.value, 10);
                if (!Number.isFinite(value)) return;
                obj.shadowUpdateFPS = Math.min(240, Math.max(1, value));
                event.target.value = String(obj.shadowUpdateFPS);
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

    function bindParticleEmitterControls(obj) {
        if (!obj || obj.type !== 'ParticleEmitter') return;

        const parseNumber = (value, fallback = 0) => {
            const numeric = parseFloat(value);
            return Number.isFinite(numeric) ? numeric : fallback;
        };

        const parseInteger = (value, fallback = 0) => {
            const numeric = parseInt(value, 10);
            return Number.isFinite(numeric) ? numeric : fallback;
        };

        const normalizeParticleAnimationRange = () => {
            const horizontal = Math.max(1, parseInteger(obj.spriteFrameHorizontal, 1));
            const vertical = Math.max(1, parseInteger(obj.spriteFrameVertical, 1));
            obj.spriteFrameHorizontal = horizontal;
            obj.spriteFrameVertical = vertical;

            const totalFrames = Math.max(1, horizontal * vertical);
            const maxFrame = totalFrames - 1;
            const startFrame = Math.max(0, Math.min(maxFrame, parseInteger(obj.spriteStartFrame, 0)));
            const endFrame = Math.max(startFrame, Math.min(maxFrame, parseInteger(obj.spriteEndFrame, maxFrame)));
            obj.spriteStartFrame = startFrame;
            obj.spriteEndFrame = endFrame;
        };

        const syncParticleAnimationInputs = () => {
            const horizontalInput = document.getElementById('inspector-particle-frames-horizontal');
            const verticalInput = document.getElementById('inspector-particle-frames-vertical');
            const startInput = document.getElementById('inspector-particle-frame-start');
            const endInput = document.getElementById('inspector-particle-frame-end');
            if (horizontalInput) horizontalInput.value = String(obj.spriteFrameHorizontal ?? 1);
            if (verticalInput) verticalInput.value = String(obj.spriteFrameVertical ?? 1);
            if (startInput) startInput.value = String(obj.spriteStartFrame ?? 0);
            if (endInput) endInput.value = String(obj.spriteEndFrame ?? 0);
        };

        const bindNumberInput = (id, callback) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => callback(input));
        };

        const bindCheckbox = (id, callback) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => callback(input));
        };

        normalizeParticleAnimationRange();
        syncParticleAnimationInputs();

        bindCheckbox('inspector-particle-enabled', (input) => {
            obj.particleEnabled = input.checked;
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-rate', (input) => {
            obj.emissionRate = Math.max(0, parseNumber(input.value, obj.emissionRate || 0));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-burst', (input) => {
            obj.emissionBurst = Math.max(0, parseInteger(input.value, obj.emissionBurst || 0));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-lifetime', (input) => {
            obj.particleLifetime = Math.max(0.016, parseNumber(input.value, obj.particleLifetime || 1));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-max', (input) => {
            const value = Math.max(1, parseInteger(input.value, obj.maxParticles || 256));
            if (typeof obj.setMaxParticles === 'function') obj.setMaxParticles(value);
            else obj.maxParticles = value;
            markSceneDirty();
        });

        const shapeInput = document.getElementById('inspector-particle-shape');
        if (shapeInput) {
            shapeInput.addEventListener('change', () => {
                obj.shapeType = String(shapeInput.value || 'point');
                markSceneDirty();
                refreshInspector();
            });
        }

        bindNumberInput('inspector-particle-shape-radius', (input) => {
            obj.shapeRadius = Math.max(0, parseNumber(input.value, obj.shapeRadius || 0.5));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-shape-box-x', (input) => {
            obj.shapeBox = obj.shapeBox || { x: 1, y: 1, z: 1 };
            obj.shapeBox.x = Math.max(0, parseNumber(input.value, obj.shapeBox.x || 1));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-shape-box-y', (input) => {
            obj.shapeBox = obj.shapeBox || { x: 1, y: 1, z: 1 };
            obj.shapeBox.y = Math.max(0, parseNumber(input.value, obj.shapeBox.y || 1));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-shape-box-z', (input) => {
            obj.shapeBox = obj.shapeBox || { x: 1, y: 1, z: 1 };
            obj.shapeBox.z = Math.max(0, parseNumber(input.value, obj.shapeBox.z || 1));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-shape-cone-angle', (input) => {
            obj.shapeConeAngle = Math.max(0, Math.min(89.9, parseNumber(input.value, obj.shapeConeAngle || 22.5)));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-shape-cone-radius', (input) => {
            obj.shapeConeRadius = Math.max(0, parseNumber(input.value, obj.shapeConeRadius || 0.5));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-shape-circle-radius', (input) => {
            obj.shapeCircleRadius = Math.max(0, parseNumber(input.value, obj.shapeCircleRadius || 0.5));
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-speed', (input) => {
            obj.startSpeed = Math.max(0, parseNumber(input.value, obj.startSpeed || 0));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-dir-x', (input) => {
            obj.direction = obj.direction || { x: 0, y: 1, z: 0 };
            obj.direction.x = parseNumber(input.value, obj.direction.x || 0);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-dir-y', (input) => {
            obj.direction = obj.direction || { x: 0, y: 1, z: 0 };
            obj.direction.y = parseNumber(input.value, obj.direction.y || 1);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-dir-z', (input) => {
            obj.direction = obj.direction || { x: 0, y: 1, z: 0 };
            obj.direction.z = parseNumber(input.value, obj.direction.z || 0);
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-grav-x', (input) => {
            obj.gravity = obj.gravity || { x: 0, y: -2.5, z: 0 };
            obj.gravity.x = parseNumber(input.value, obj.gravity.x || 0);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-grav-y', (input) => {
            obj.gravity = obj.gravity || { x: 0, y: -2.5, z: 0 };
            obj.gravity.y = parseNumber(input.value, obj.gravity.y || -2.5);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-grav-z', (input) => {
            obj.gravity = obj.gravity || { x: 0, y: -2.5, z: 0 };
            obj.gravity.z = parseNumber(input.value, obj.gravity.z || 0);
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-acc-x', (input) => {
            obj.acceleration = obj.acceleration || { x: 0, y: 0, z: 0 };
            obj.acceleration.x = parseNumber(input.value, obj.acceleration.x || 0);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-acc-y', (input) => {
            obj.acceleration = obj.acceleration || { x: 0, y: 0, z: 0 };
            obj.acceleration.y = parseNumber(input.value, obj.acceleration.y || 0);
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-acc-z', (input) => {
            obj.acceleration = obj.acceleration || { x: 0, y: 0, z: 0 };
            obj.acceleration.z = parseNumber(input.value, obj.acceleration.z || 0);
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-drag', (input) => {
            obj.drag = Math.max(0, parseNumber(input.value, obj.drag || 0));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-spread', (input) => {
            obj.randomSpread = Math.max(0, parseNumber(input.value, obj.randomSpread || 0));
            markSceneDirty();
        });

        const spriteInput = document.getElementById('inspector-particle-sprite');
        if (spriteInput) {
            spriteInput.addEventListener('change', () => {
                const engine = getEngine();
                const normalizedPath = relativizePath(String(spriteInput.value || '').replace(/\\/g, '/').trim());
                if (typeof obj.setSpritePath === 'function') obj.setSpritePath(normalizedPath, engine);
                else obj.spritePath = normalizedPath;
                spriteInput.value = obj.spritePath || '';
                markSceneDirty();
            });
        }

        const spritePickButton = document.getElementById('inspector-particle-sprite-pick');
        if (spritePickButton) {
            spritePickButton.addEventListener('click', () => {
                const projectRoot = getProjectRoot();
                const texturesRoot = projectRoot ? `${projectRoot}/textures` : '';
                const startPath = texturesRoot || projectRoot || 'C:/';
                showPicker(
                    'Select Particle Sprite',
                    startPath,
                    (pickedPath) => {
                        if (!pickedPath) return;
                        const engine = getEngine();
                        const relativePath = relativizePath(String(pickedPath).replace(/\\/g, '/'));
                        if (typeof obj.setSpritePath === 'function') obj.setSpritePath(relativePath, engine);
                        else obj.spritePath = relativePath;
                        const input = document.getElementById('inspector-particle-sprite');
                        if (input) input.value = obj.spritePath || '';
                        markSceneDirty();
                    },
                    ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
                    {
                        rootPath: projectRoot || null,
                        rootLabel: projectRoot ? 'project' : ''
                    }
                );
            });
        }

        const blendModeInput = document.getElementById('inspector-particle-blend-mode');
        if (blendModeInput) {
            blendModeInput.addEventListener('change', () => {
                const safeMode = String(blendModeInput.value || 'normal').toLowerCase();
                if (typeof obj.setBlendMode === 'function') {
                    obj.setBlendMode(safeMode);
                } else if (typeof obj._applyBlendMode === 'function') {
                    obj.blendMode = safeMode;
                    obj._applyBlendMode();
                } else {
                    obj.blendMode = safeMode;
                }
                markSceneDirty();
            });
        }

        bindNumberInput('inspector-particle-start-size', (input) => {
            obj.startSize = Math.max(0.001, parseNumber(input.value, obj.startSize || 0.001));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-end-size', (input) => {
            obj.endSize = Math.max(0, parseNumber(input.value, obj.endSize || 0));
            markSceneDirty();
        });

        const startColorInput = document.getElementById('inspector-particle-start-color');
        if (startColorInput) {
            startColorInput.addEventListener('input', () => {
                obj.startColor = parseInt(String(startColorInput.value || '#ffffff').replace('#', '0x'), 16);
                markSceneDirty();
            });
        }
        const endColorInput = document.getElementById('inspector-particle-end-color');
        if (endColorInput) {
            endColorInput.addEventListener('input', () => {
                obj.endColor = parseInt(String(endColorInput.value || '#ffffff').replace('#', '0x'), 16);
                markSceneDirty();
            });
        }

        bindNumberInput('inspector-particle-start-opacity', (input) => {
            obj.startOpacity = Math.max(0, Math.min(1, parseNumber(input.value, obj.startOpacity || 0)));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-end-opacity', (input) => {
            obj.endOpacity = Math.max(0, Math.min(1, parseNumber(input.value, obj.endOpacity || 0)));
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-spin', (input) => {
            obj.spin = parseNumber(input.value, obj.spin || 0);
            markSceneDirty();
        });

        bindNumberInput('inspector-particle-frames-horizontal', (input) => {
            obj.spriteFrameHorizontal = Math.max(1, parseInteger(input.value, obj.spriteFrameHorizontal || 1));
            normalizeParticleAnimationRange();
            syncParticleAnimationInputs();
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-frames-vertical', (input) => {
            obj.spriteFrameVertical = Math.max(1, parseInteger(input.value, obj.spriteFrameVertical || 1));
            normalizeParticleAnimationRange();
            syncParticleAnimationInputs();
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-frame-start', (input) => {
            obj.spriteStartFrame = Math.max(0, parseInteger(input.value, obj.spriteStartFrame || 0));
            normalizeParticleAnimationRange();
            syncParticleAnimationInputs();
            markSceneDirty();
        });
        bindNumberInput('inspector-particle-frame-end', (input) => {
            obj.spriteEndFrame = Math.max(0, parseInteger(input.value, obj.spriteEndFrame || 0));
            normalizeParticleAnimationRange();
            syncParticleAnimationInputs();
            markSceneDirty();
        });

        const animationModeInput = document.getElementById('inspector-particle-animation-mode');
        if (animationModeInput) {
            animationModeInput.addEventListener('change', () => {
                obj.spriteAnimationMode = String(animationModeInput.value || 'lifetime').toLowerCase() === 'loop'
                    ? 'loop'
                    : 'lifetime';
                markSceneDirty();
                refreshInspector();
            });
        }

        bindNumberInput('inspector-particle-animation-speed', (input) => {
            obj.spriteAnimationSpeed = Math.max(0, parseNumber(input.value, obj.spriteAnimationSpeed || 0));
            markSceneDirty();
        });

        bindCheckbox('inspector-particle-loop', (input) => {
            obj.loop = input.checked;
            markSceneDirty();
        });

        const spaceSelect = document.getElementById('inspector-particle-space');
        if (spaceSelect) {
            spaceSelect.addEventListener('change', () => {
                obj.space = String(spaceSelect.value || 'local') === 'world' ? 'world' : 'local';
                markSceneDirty();
                refreshInspector();
            });
        }

        bindCheckbox('inspector-particle-follow', (input) => {
            obj.followEmitter = input.checked;
            markSceneDirty();
        });
        bindCheckbox('inspector-particle-collision', (input) => {
            obj.collision = input.checked;
            markSceneDirty();
        });
        bindCheckbox('inspector-particle-destroy', (input) => {
            obj.destroyWhenFinished = input.checked;
            markSceneDirty();
        });

        const resetButton = document.getElementById('inspector-particle-reset-btn');
        if (resetButton) {
            resetButton.addEventListener('click', () => {
                if (typeof obj.resetParticleEmitterRuntime === 'function') {
                    obj.resetParticleEmitterRuntime(true);
                }
                markSceneDirty();
            });
        }
    }

    function bindText3DControls(obj) {
        if (!obj || obj.type !== 'Text3D') return;

        const bindText = (id, property) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                executePropertyChange(obj, property, input.value);
                refreshInspector();
            });
        };

        const bindNumber = (id, property) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                const value = parseFloat(input.value);
                if (!Number.isFinite(value)) return;
                executePropertyChange(obj, property, value);
                refreshInspector();
            });
        };

        const bindInteger = (id, property) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                const value = Math.round(parseFloat(input.value));
                if (!Number.isFinite(value)) return;
                executePropertyChange(obj, property, value);
                refreshInspector();
            });
        };

        const bindCheckbox = (id, property) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                executePropertyChange(obj, property, input.checked);
                refreshInspector();
            });
        };

        bindText('inspector-text3d-text', 'textValue');
        bindText('inspector-text3d-font-path', 'fontPath');
        bindNumber('inspector-text3d-font-size', 'fontSize');
        bindNumber('inspector-text3d-depth', 'depth');
        bindInteger('inspector-text3d-curve-segments', 'curveSegments');
        bindInteger('inspector-text3d-steps', 'steps');
        bindText('inspector-text3d-align', 'align');
        bindNumber('inspector-text3d-line-height', 'lineHeight');
        bindNumber('inspector-text3d-letter-spacing', 'letterSpacing');
        bindCheckbox('inspector-text3d-bold', 'bold');
        bindCheckbox('inspector-text3d-italic', 'italic');
        bindNumber('inspector-text3d-italic-slant', 'italicSlant');
        bindText('inspector-text3d-color', 'textColor');
        bindNumber('inspector-text3d-metalness', 'metalness');
        bindNumber('inspector-text3d-roughness', 'roughness');
        bindCheckbox('inspector-text3d-bevel-enabled', 'bevelEnabled');
        bindNumber('inspector-text3d-bevel-size', 'bevelSize');
        bindNumber('inspector-text3d-bevel-thickness', 'bevelThickness');
        bindInteger('inspector-text3d-bevel-segments', 'bevelSegments');

        const fontInput = document.getElementById('inspector-text3d-font-path');
        const pickButton = document.getElementById('inspector-text3d-font-pick');
        const clearButton = document.getElementById('inspector-text3d-font-clear');
        if (pickButton && fontInput) {
            pickButton.addEventListener('click', () => {
                const projectRoot = String(getProjectRoot() || '').replace(/\\/g, '/').replace(/\/+$/, '');
                const startPath = projectRoot ? `${projectRoot}/others` : '';
                showPicker('Select 3D Text Font', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    const normalized = String(pickedPath || '').replace(/\\/g, '/');
                    const relative = typeof relativizePath === 'function' ? relativizePath(normalized) : normalized;
                    fontInput.value = relative;
                    executePropertyChange(obj, 'fontPath', relative);
                    refreshInspector();
                }, ['.json', '.typeface.json', '.ttf', '.otf'], { rootPath: startPath });
            });
        }
        if (clearButton && fontInput) {
            clearButton.addEventListener('click', () => {
                fontInput.value = '';
                executePropertyChange(obj, 'fontPath', '');
                refreshInspector();
            });
        }
    }

    function bindRenderInspectorControls(obj) {
        bindModelControls(obj);
        bindCameraControls(obj);
        bindLightControls(obj);
        bindLightProbeGridInspector(obj, { getEngine, markSceneDirty, refreshInspector });
        bindParticleEmitterControls(obj);
        bindTrailRendererInspectorControls(obj, {
            documentRef: windowRef.document || globalThis.document,
            engine: getEngine(), markSceneDirty, refreshInspector, showPicker,
            projectRoot: getProjectRoot(), relativizePath
        });
        bindText3DControls(obj);
    }

    const controller = {
        bindModelControls,
        bindCameraControls,
        bindLightControls,
        bindParticleEmitterControls,
        bindText3DControls,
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
