import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    applySceneAppearanceSettings,
    captureSceneAppearanceSettings,
    createSceneAppearanceProfileId,
    normalizeSceneAppearanceProfiles,
    sceneAppearanceSettingsEqual
} from '../project/SceneAppearanceProfiles.js?v=1';

export function createSceneInspectorController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__sceneInspectorController) return windowRef.__sceneInspectorController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot || '');
    const getCurrentSceneName = () => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName() : 'Untitled');
    const getCurrentScenePath = () => (typeof options.getCurrentScenePath === 'function' ? options.getCurrentScenePath() : windowRef.currentScenePath || '');
    const getCurrentSceneInitialCamera = () => (typeof options.getCurrentSceneInitialCamera === 'function' ? options.getCurrentSceneInitialCamera() : windowRef.currentSceneInitialCamera || '');
    const setCurrentSceneInitialCamera = (value) => {
        if (typeof options.setCurrentSceneInitialCamera === 'function') {
            options.setCurrentSceneInitialCamera(value);
            return;
        }
        windowRef.currentSceneInitialCamera = value;
    };
    const getCreateInspectorSection = () => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection : windowRef.createInspectorSection);
    const getCamerasInScene = () => (typeof options.getCamerasInScene === 'function' ? options.getCamerasInScene() : (windowRef.getCamerasInScene ? windowRef.getCamerasInScene() : []));
    const normalizePath = (value) => String(value || '').replace(/\\/g, '/');
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return normalizePath(value);
    };
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return null;
    };
    const canonicalizePath = (path) => {
        const normalized = normalizePath(path).trim();
        const driveMatch = normalized.match(/^([A-Za-z]:)(?:\/|$)/);
        const prefix = driveMatch ? `${driveMatch[1].toUpperCase()}/` : (normalized.startsWith('/') ? '/' : '');
        const remainder = driveMatch
            ? normalized.slice(driveMatch[0].length)
            : normalized.replace(/^\/+/, '');
        const segments = [];
        remainder.split('/').forEach((segment) => {
            if (!segment || segment === '.') return;
            if (segment === '..') {
                if (segments.length > 0) segments.pop();
                return;
            }
            segments.push(segment);
        });
        return `${prefix}${segments.join('/')}`.replace(/\/+$/, '');
    };
    const isPathInsideRoot = (path, root) => {
        const normalizedPath = canonicalizePath(path).toLowerCase();
        const normalizedRoot = canonicalizePath(root).toLowerCase();
        return !!normalizedPath && !!normalizedRoot
            && (normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}/`));
    };

    function markSceneDirty() {
        if (typeof options.markSceneDirty === 'function') options.markSceneDirty();
    }

    function refreshInspector() {
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    }

    function getSceneAppearanceProfiles() {
        const profiles = normalizeSceneAppearanceProfiles(windowRef.gcData?.sceneAppearanceProfiles);
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') windowRef.gcData = {};
        windowRef.gcData.sceneAppearanceProfiles = profiles;
        return profiles;
    }

    function getSceneAppearanceProfileSelectionKey() {
        const projectKey = normalizePath(getProjectRoot() || '__project__').toLowerCase();
        const sceneKey = normalizePath(getCurrentScenePath() || getCurrentSceneName() || '__scene__').toLowerCase();
        return `${projectKey}::${sceneKey}`;
    }

    function getSelectedSceneAppearanceProfileId() {
        const selections = windowRef.__sceneAppearanceProfileSelections;
        if (!selections || typeof selections !== 'object') return '';
        return String(selections[getSceneAppearanceProfileSelectionKey()] || '');
    }

    function setSelectedSceneAppearanceProfileId(profileId) {
        if (!windowRef.__sceneAppearanceProfileSelections || typeof windowRef.__sceneAppearanceProfileSelections !== 'object') {
            windowRef.__sceneAppearanceProfileSelections = {};
        }
        windowRef.__sceneAppearanceProfileSelections[getSceneAppearanceProfileSelectionKey()] = String(profileId || '');
    }

    async function persistSceneAppearanceProfiles(profiles) {
        const normalized = normalizeSceneAppearanceProfiles(profiles);
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') windowRef.gcData = {};
        windowRef.gcData.sceneAppearanceProfiles = normalized;
        if (getProjectRoot() && typeof windowRef.saveGameControllerData === 'function') {
            await windowRef.saveGameControllerData({ silentToast: true });
        }
        return normalized;
    }

    async function updateSceneInitialCamera(scenePath, cameraName) {
        if (typeof options.updateSceneInitialCamera === 'function') {
            return options.updateSceneInitialCamera(scenePath, cameraName);
        }
        if (typeof windowRef.updateSceneInitialCamera === 'function') {
            return windowRef.updateSceneInitialCamera(scenePath, cameraName);
        }
        return null;
    }

    function buildSceneInspectorContent(extraNotice = '') {
        const engine = getEngine();
        const createInspectorSection = getCreateInspectorSection();
        const currentScenePath = getCurrentScenePath();
        const projectRoot = getProjectRoot();
        const mist = engine && engine.sceneMist ? engine.sceneMist : {
            enabled: false,
            falloff: 'quadratic',
            start: 5,
            depth: 25,
            minimumIntensity: 0
        };
        const background = engine && engine.sceneBackground ? engine.sceneBackground : {
            mode: 'solid',
            solidColor: 0x363645,
            gradientTopColor: 0x7d8bb0,
            gradientBottomColor: 0x2b2b40,
            gradientMode: 'dynamic',
            gradientSharpness: 0.35,
            panoramicTexturePath: ''
        };
        const backgroundMode = ['solid', 'gradient', 'panorama', 'texture'].includes(String(background.mode || '').toLowerCase())
            ? String(background.mode || '').toLowerCase()
            : 'solid';
        const sky = engine?.sceneSky || { enabled: false, overrideBackground: false };
        const ambient = engine?.sceneAmbient || { mode: 'solid', skyColor: 0xbfdcff, groundColor: 0x5b5060, tiltX: 0, tiltZ: 0 };
        const lighting = engine && engine.sceneLighting ? engine.sceneLighting : {
            method: 'default',
            timeOfDay: 12,
            azimuth: 0,
            horizonHeight: 0,
            intensity: 0.6,
            turbidity: 3,
            rayleigh: 2,
            tint: 0xffffff,
            sunriseColor: 0xffb06a,
            sunsetColor: 0xff754d,
            daySkyColor: 0x73b5ff,
            nightSkyColor: 0x07132f,
            directionalLightUUID: '',
            sunEnabled: true,
            sunColor: 0xfff1cf,
            sunSize: 2,
            sunTexturePath: '',
            moonEnabled: true,
            moonColor: 0xc8d8ff,
            moonSize: 2.5,
            moonGlow: 0.35,
            moonTexturePath: '',
            starsEnabled: true,
            starsColor: 0xdde8ff,
            starsSeed: 1,
            starsAmount: 0.45,
            starsBrightness: 1,
            starsSize: 1,
            starsSizeVariation: 0.65,
            starsDistributionVariation: 0.55
        };
        const clouds = engine && engine.sceneClouds ? engine.sceneClouds : {
            enabled: false,
            colorProfile: 'custom',
            atmosphericSunriseColor: 0xffd2ad,
            atmosphericSunsetColor: 0xff9a78,
            atmosphericDayColor: 0xffffff,
            atmosphericNightColor: 0x263653,
            atmosphericSunriseShadowColor: 0x9c7168,
            atmosphericSunsetShadowColor: 0x874f53,
            atmosphericDayShadowColor: 0x9aa9bf,
            atmosphericNightShadowColor: 0x10182a,
            coverage: 0.5,
            opacity: 0.8,
            color: 0xffffff,
            shadowColor: 0x98a4b8,
            height: 150,
            scale: 220,
            softness: 0.2,
            detail: 0.55,
            noiseMode: '2d',
            evolutionSpeed: 0.08,
            windDirection: 20,
            windSpeed: 4,
            horizonFade: 0.08,
            seed: 1
        };
        const toColorHex = (value, fallback) => {
            try {
                const color = new THREERef.Color(value !== undefined ? value : fallback);
                return `#${color.getHexString()}`;
            } catch (_error) {
                return `#${new THREERef.Color(fallback).getHexString()}`;
            }
        };
        const gradientSharpness = Math.max(0, Math.min(1, Number(background.gradientSharpness ?? 0.35)));
        const gradientMode = String(background.gradientMode || '').toLowerCase() === 'fixed' ? 'fixed' : 'dynamic';
        const formatTimeOfDay = (value) => {
            const totalMinutes = Math.round(Math.max(0, Math.min(24, Number(value) || 0)) * 60) % (24 * 60);
            const hours = Math.floor(totalMinutes / 60);
            const minutes = totalMinutes % 60;
            return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
        };
        const postProcessStack = (engine && typeof engine.getScenePostProcessStack === 'function')
            ? engine.getScenePostProcessStack()
            : [];
        const postProcessDefinitions = (engine && typeof engine.getPostProcessEffectDefinitions === 'function')
            ? engine.getPostProcessEffectDefinitions()
            : [];
        const postProcessDefinitionById = new Map(
            postProcessDefinitions
                .filter((definition) => definition && definition.id)
                .map((definition) => [String(definition.id).toLowerCase(), definition])
        );
        const postProcessEffectOptions = postProcessDefinitions.length > 0
            ? postProcessDefinitions.map((definition) => ({
                value: String(definition.id).toLowerCase(),
                label: definition.label || definition.id
            }))
            : [{ value: 'ambient occlusion', label: 'Ambient Occlusion' }];
        const escapeInspectorHtml = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        const directionalLights = engine && typeof engine.getAllGameObjects === 'function'
            ? engine.getAllGameObjects().filter((gameObject) => gameObject?.type === 'DirectionalLight')
            : [];
        const directionalLightOptions = directionalLights.map((light) => {
            const uuid = String(light.uuid || '');
            const label = String(light.name || 'Directional Light');
            return `<option value="${escapeInspectorHtml(uuid)}" ${uuid === String(lighting.directionalLightUUID || '') ? 'selected' : ''}>${escapeInspectorHtml(label)}</option>`;
        }).join('');
        const formatPPNumber = (value, fallback, decimals = 2) => {
            const n = Number(value);
            return Number.isFinite(n) ? n.toFixed(decimals) : Number(fallback).toFixed(decimals);
        };
        const buildPostProcessFields = (entry, index) => {
            if (!entry || !entry.effect) return '';
            const definition = postProcessDefinitionById.get(String(entry.effect || '').toLowerCase());
            if (!definition || !Array.isArray(definition.fields) || definition.fields.length === 0) return '';

            const inputStyle = 'width:100%; padding:4px 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 11px;';
            const row = (label, html, align = 'center') => `
                <div style="display:grid; grid-template-columns: 106px minmax(0, 1fr); gap:8px; align-items:${align}; margin-bottom:6px;">
                    <label style="font-size:11px; color:var(--editor-text-soft);">${label}</label>
                    ${html}
                </div>
            `;
            const buildFieldHtml = (field) => {
                if (!field || !field.key) return '';
                const fieldKey = String(field.key);
                const type = String(field.type || 'text').toLowerCase();
                const rawValue = entry[fieldKey];
                if (type === 'number') {
                    const fallback = (definition.defaults && definition.defaults[fieldKey] !== undefined) ? definition.defaults[fieldKey] : 0;
                    const decimals = Number.isFinite(Number(field.decimals)) ? Number(field.decimals) : 2;
                    const minAttr = field.min !== undefined ? ` min="${field.min}"` : '';
                    const maxAttr = field.max !== undefined ? ` max="${field.max}"` : '';
                    const stepAttr = field.step !== undefined ? ` step="${field.step}"` : ' step="0.01"';
                    return `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" value="${formatPPNumber(rawValue, fallback, decimals)}"${minAttr}${maxAttr}${stepAttr} style="${inputStyle}">`;
                }
                if (type === 'slider') {
                    const fallback = (definition.defaults && definition.defaults[fieldKey] !== undefined) ? definition.defaults[fieldKey] : 0;
                    const decimals = Number.isFinite(Number(field.decimals)) ? Number(field.decimals) : 2;
                    const value = formatPPNumber(rawValue, fallback, decimals);
                    const minAttr = field.min !== undefined ? ` min="${field.min}"` : '';
                    const maxAttr = field.max !== undefined ? ` max="${field.max}"` : '';
                    const stepAttr = field.step !== undefined ? ` step="${field.step}"` : ' step="0.01"';
                    const attrs = `class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" value="${value}"${minAttr}${maxAttr}${stepAttr}`;
                    return `<div style="display:flex; align-items:center; gap:6px; min-width:0;">
                        <input type="range" ${attrs} style="flex:1; min-width:0; accent-color:var(--editor-accent);">
                        <input type="number" ${attrs} style="${inputStyle} width:58px; flex:0 0 58px;">
                    </div>`;
                }
                if (type === 'color') {
                    const fallbackColor = (definition.defaults && definition.defaults[fieldKey] !== undefined) ? definition.defaults[fieldKey] : '#ffffff';
                    return `<input type="color" class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" value="${toColorHex(rawValue, fallbackColor)}" style="width:100%; height:24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">`;
                }
                if (type === 'select') {
                    const fallback = (definition.defaults && definition.defaults[fieldKey] !== undefined)
                        ? definition.defaults[fieldKey]
                        : '';
                    const selectedValue = String(rawValue === undefined ? fallback : rawValue);
                    const options = Array.isArray(field.options) ? field.options : [];
                    return `<select class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" style="${inputStyle} cursor:pointer;">
                        ${options.map((option) => {
                            const optionValue = option && typeof option === 'object' ? option.value : option;
                            const optionLabel = option && typeof option === 'object' ? option.label : option;
                            return `<option value="${escapeInspectorHtml(optionValue)}" ${String(optionValue) === selectedValue ? 'selected' : ''}>${escapeInspectorHtml(optionLabel)}</option>`;
                        }).join('')}
                    </select>`;
                }
                if (type === 'textarea') {
                    const rows = Number(field.rows) > 0 ? Number(field.rows) : 2;
                    const placeholder = field.placeholder ? ` placeholder="${escapeInspectorHtml(field.placeholder)}"` : '';
                    const textArea = `<textarea class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" rows="${rows}" style="${inputStyle} resize:vertical; min-height:44px;"${placeholder}>${escapeInspectorHtml(rawValue || '')}</textarea>`;
                    const help = field.help
                        ? `<div style="font-size:9px; color:var(--editor-text-muted); margin-top:3px; line-height:1.25;">${escapeInspectorHtml(field.help)}</div>`
                        : '';
                    const hasMaterialEyedrop = String(field.eyedrop || '').toLowerCase() === 'material';
                    const hasMaterialPicker = String(field.picker || '').toLowerCase() === 'material';
                    if (hasMaterialEyedrop || hasMaterialPicker) {
                        return `<div style="display:flex; gap:6px; align-items:flex-start;">
                            <div style="flex:1; min-width:0;">${textArea}${help}</div>
                            <div style="display:flex; flex-direction:column; gap:4px;">
                                ${hasMaterialEyedrop ? `<button type="button" class="gc-btn-small scene-pp-eyedrop" data-pp-index="${index}" data-pp-field="${fieldKey}" data-pp-eyedrop="material" title="Pick material name from viewport" style="width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;">
                                    <span style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask-image:url('engine/editor/ui/icons/eyedropper.svg'); mask-image:url('engine/editor/ui/icons/eyedropper.svg'); -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain;"></span>
                                </button>` : ''}
                                ${hasMaterialPicker ? `<button type="button" class="gc-btn-small scene-pp-browse" data-pp-index="${index}" data-pp-field="${fieldKey}" data-pp-picker="material" title="Select material asset" style="width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center;">
                                    <span style="width:14px; height:14px; display:block; background:var(--editor-text); -webkit-mask-image:url('engine/editor/ui/icons/assetbrowser.svg'); mask-image:url('engine/editor/ui/icons/assetbrowser.svg'); -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain;"></span>
                                </button>` : ''}
                            </div>
                        </div>`;
                    }
                    return `${textArea}${help}`;
                }
                if (type === 'checkbox' || type === 'boolean') {
                    return `<input type="checkbox" class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" ${rawValue ? 'checked' : ''}>`;
                }
                const placeholder = field.placeholder ? ` placeholder="${escapeInspectorHtml(field.placeholder)}"` : '';
                const textInput = `<input type="text" class="scene-pp-field" data-pp-index="${index}" data-pp-field="${fieldKey}" value="${escapeInspectorHtml(rawValue || '')}" style="${inputStyle}"${placeholder}>`;
                if (field.picker) {
                    return `<div style="display:flex; gap:6px; align-items:center;">
                        <div style="flex:1; min-width:0;">${textInput}</div>
                        <button type="button" class="gc-btn-small scene-pp-browse" data-pp-index="${index}" data-pp-field="${fieldKey}" data-pp-picker="${escapeInspectorHtml(field.picker)}" style="padding:2px 8px; font-size:10px; white-space:nowrap;">Browse...</button>
                    </div>`;
                }
                return textInput;
            };
            return definition.fields.map((field) => row(field.label || field.key, buildFieldHtml(field), String(field.type || '').toLowerCase() === 'textarea' ? 'start' : 'center')).join('');
        };
        const postProcessRows = postProcessStack.length > 0
            ? postProcessStack.map((entry, index) => `
                <div style="border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent); padding:8px; margin-bottom:8px;" data-pp-index="${index}">
                    <div style="display:flex; align-items:center; gap:6px; margin-bottom:8px;">
                        <span title="Scripting API filter index" aria-label="Post-process filter index ${index}" style="flex:0 0 auto; min-width:24px; padding:3px 4px; border:1px solid var(--editor-border-strong); border-radius:3px; background:var(--editor-surface-1); color:var(--editor-accent); font-size:10px; font-weight:bold; text-align:center;">#${index}</span>
                        <select class="scene-pp-field" data-pp-index="${index}" data-pp-field="effect" style="flex:1; min-width:0; padding:4px 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 11px; cursor:pointer;">
                            ${postProcessEffectOptions.map((opt) => `<option value="${opt.value}" ${String(entry.effect || '').toLowerCase() === opt.value ? 'selected' : ''}>${opt.label}</option>`).join('')}
                        </select>
                        <label style="display:flex; align-items:center; gap:4px; font-size:10px; color:var(--editor-text-soft); white-space:nowrap;">
                            <input type="checkbox" class="scene-pp-field" data-pp-index="${index}" data-pp-field="enabled" ${entry.enabled !== false ? 'checked' : ''}>
                            Enabled
                        </label>
                        <button type="button" class="gc-btn-small scene-pp-remove" data-pp-index="${index}" style="font-size:10px; padding:1px 7px; background:var(--editor-danger); border:1px solid var(--editor-danger-strong); color:var(--editor-text);">x</button>
                    </div>
                    <div>
                        ${buildPostProcessFields(entry, index)}
                    </div>
                </div>
            `).join('')
            : '<div style="color: var(--editor-text-muted); font-size: 11px; font-style: italic; padding: 6px 2px;">No post-process filters configured.</div>';
        const postProcessContent = `
            <div style="padding: 0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span style="color:var(--editor-accent); font-size:10px; font-weight:bold; text-transform:uppercase;">Filter Stack</span>
                    <button type="button" id="scene-pp-add" class="gc-btn-small" style="font-size:10px; padding:2px 8px; background:var(--editor-border-strong);">+ Add</button>
                </div>
                <div id="scene-pp-list">
                    ${postProcessRows}
                </div>
                <div style="font-size:10px; color:var(--editor-text-muted); margin-top:6px;">Filters are applied in list order (top to bottom). The # number is the scripting API index.</div>
            </div>
        `;

        const appearanceProfiles = getSceneAppearanceProfiles();
        const currentAppearance = captureSceneAppearanceSettings(engine);
        const selectedHint = getSelectedSceneAppearanceProfileId();
        const selectedHintProfile = appearanceProfiles.find((profile) => profile.id === selectedHint) || null;
        const matchingProfile = selectedHintProfile || appearanceProfiles.find((profile) => (
            sceneAppearanceSettingsEqual(profile.settings, currentAppearance)
        )) || null;
        const selectedProfileId = matchingProfile ? matchingProfile.id : '';
        const selectedProfileIsModified = !!matchingProfile
            && !sceneAppearanceSettingsEqual(matchingProfile.settings, currentAppearance);
        const appearanceProfileOptions = appearanceProfiles.map((profile) => {
            const modifiedSuffix = profile.id === selectedProfileId && selectedProfileIsModified ? ' *' : '';
            return `<option value="${escapeInspectorHtml(profile.id)}" ${profile.id === selectedProfileId ? 'selected' : ''}>${escapeInspectorHtml(profile.name)}${modifiedSuffix}</option>`;
        }).join('');
        const appearanceProfileControls = `
            <div id="scene-appearance-profile-controls" style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--editor-border-strong);">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">
                    <span style="font-size:11px;color:var(--editor-text-soft);">Profile:</span>
                    <span style="font-size:9px;color:var(--editor-text-muted);">Project</span>
                </div>
                <div style="display:flex;gap:5px;align-items:center;">
                    <select id="scene-appearance-profile-select" title="Apply a project appearance profile" style="flex:1;min-width:0;padding:5px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;">
                        <option value="" ${selectedProfileId ? '' : 'selected'}>Custom (Scene)</option>
                        ${appearanceProfileOptions}
                    </select>
                    <button type="button" id="scene-appearance-profile-create" class="gc-btn-small" title="Save the current scene appearance as a new project profile" style="width:25px;height:25px;padding:0;font-size:15px;">+</button>
                    <button type="button" id="scene-appearance-profile-update" class="gc-btn-small" title="Update the selected profile from the current scene" style="width:25px;height:25px;padding:0;font-size:13px;" ${selectedProfileId ? '' : 'disabled'}>&#x21BB;</button>
                    <button type="button" id="scene-appearance-profile-delete" class="gc-btn-small" title="Delete the selected project profile" style="width:25px;height:25px;padding:0;font-size:14px;" ${selectedProfileId ? '' : 'disabled'}>&times;</button>
                </div>
            </div>
        `;

        const generalContent = `
            <div style="padding: 0;">
                ${extraNotice || ''}
                ${appearanceProfileControls}
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Initial Camera:</label>
                    <select id="scene-initial-camera-select" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        <option value="">-- None --</option>
                    </select>
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Global Gravity (Y):</label>
                    <input type="number" id="scene-gravity" value="${engine ? engine.gravity : -9.8}" step="0.1"
                           style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                </div>
                <div id="scene-default-lighting-options" style="display: ${sky.enabled ? 'none' : 'block'}; border-top: 1px solid var(--editor-border-strong); padding-top: 8px;">
                    <div style="margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ambient Mode:</label>
                        <select id="scene-ambient-mode" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                            <option value="solid" ${ambient.mode !== 'hemisphere' ? 'selected' : ''}>Solid Color</option>
                            <option value="hemisphere" ${ambient.mode === 'hemisphere' ? 'selected' : ''}>Hemisphere Light</option>
                        </select>
                    </div>
                    <div id="scene-ambient-solid-controls" style="display: ${ambient.mode === 'hemisphere' ? 'none' : 'block'};">
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ambient Color:</label>
                            <input type="color" id="scene-ambient-color" value="#${engine ? new THREERef.Color(engine.ambientColor).getHexString() : 'ffffff'}"
                                   style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                    </div>
                    <div id="scene-ambient-hemisphere-controls" style="display: ${ambient.mode === 'hemisphere' ? 'block' : 'none'};">
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Sky Color:</label>
                            <input type="color" id="scene-ambient-sky-color" value="#${new THREERef.Color(ambient.skyColor).getHexString()}"
                                   style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ground Color:</label>
                            <input type="color" id="scene-ambient-ground-color" value="#${new THREERef.Color(ambient.groundColor).getHexString()}"
                                   style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;">Tilt X <span id="scene-ambient-tilt-x-value">${ambient.tiltX ?? 0}°</span></label>
                            <input type="range" id="scene-ambient-tilt-x" min="-90" max="90" step="1" value="${ambient.tiltX ?? 0}" style="width: 100%;">
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;">Tilt Z <span id="scene-ambient-tilt-z-value">${ambient.tiltZ ?? 0}°</span></label>
                            <input type="range" id="scene-ambient-tilt-z" min="-90" max="90" step="1" value="${ambient.tiltZ ?? 0}" style="width: 100%;">
                        </div>
                    </div>
                    <div style="margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ambient Intensity:</label>
                        <input type="range" id="scene-ambient-intensity" min="0" max="2" step="0.05" value="${engine ? engine.ambientIntensity : 0.5}" style="width: 100%;">
                    </div>
                </div>
                <fieldset id="scene-atmospheric-lighting-options" class="scene-sky-controls" style="display: ${sky.enabled ? 'block' : 'none'}; border-top: 1px solid var(--editor-border-strong); padding-top: 8px;" ${sky.enabled ? '' : 'disabled'}>
                    <div style="margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Sky Ambient Intensity:</label>
                            <input type="number" id="scene-atmosphere-intensity" value="${Number(lighting.intensity ?? 0.6).toFixed(2)}" min="0" max="4" step="0.05" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                    <div style="margin-bottom: 10px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Directional Light:</label>
                        <select id="scene-atmosphere-directional-light" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                            <option value="">-- None --</option>
                            ${directionalLightOptions}
                        </select>
                        <div style="font-size: 10px; color: var(--editor-text-muted); margin-top: 4px; line-height: 1.3;">Rotation follows the sun. The light's Intensity remains the base value and is multiplied by daylight.</div>
                    </div>
                </fieldset>
                <div style="margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Enable Lighting</label>
                    <input type="checkbox" id="scene-lighting-enabled" ${engine && engine.isLit !== false ? 'checked' : ''}>
                </div>
                <div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--editor-border-strong);">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                        <div style="font-weight: bold; color: #dcb67a; font-size: 12px;">Mist</div>
                        <input type="checkbox" id="scene-mist-enabled" ${mist.enabled ? 'checked' : ''}>
                    </div>
                    <div id="scene-mist-options" style="display: ${mist.enabled ? 'block' : 'none'};">
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Falloff:</label>
                            <select id="scene-mist-falloff" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                                <option value="linear" ${mist.falloff === 'linear' ? 'selected' : ''}>Linear</option>
                                <option value="quadratic" ${mist.falloff !== 'linear' ? 'selected' : ''}>Quadratic</option>
                            </select>
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Start:</label>
                            <input type="number" id="scene-mist-start" value="${Number(mist.start || 0).toFixed(2)}" step="0.1" min="0"
                                   style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Depth:</label>
                            <input type="number" id="scene-mist-depth" value="${Number(mist.depth || 25).toFixed(2)}" step="0.1" min="0.1"
                                   style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div style="margin-bottom: 8px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Minimum Intensity:</label>
                            <input type="number" id="scene-mist-min-intensity" value="${Number(mist.minimumIntensity || 0).toFixed(3)}" step="0.01" min="0" max="1"
                                   style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div style="font-size: 10px; color: #666;">Mist color follows Ambient Color.</div>
                    </div>
                </div>
            </div>
        `;
        const renderBackgroundPath = (mode, label, value, placeholder) => `
            <label for="scene-bg-${mode}-path" style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">${label}:</label>
            <div style="display: flex; gap: 6px;">
                <input type="text" id="scene-bg-${mode}-path" value="${String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" placeholder="${placeholder}"
                       style="flex: 1; min-width: 0; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                <button type="button" id="scene-bg-${mode}-browse" class="gc-btn-small" style="padding: 2px 8px; font-size: 10px; white-space: nowrap;">Browse...</button>
                <button type="button" id="scene-bg-${mode}-clear" class="gc-btn-small" style="padding: 2px 8px; font-size: 10px; white-space: nowrap;">Clear</button>
            </div>`;
        const backgroundContent = `
            <div style="padding: 0;">
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Mode:</label>
                    <select id="scene-bg-mode" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        <option value="solid" ${backgroundMode === 'solid' ? 'selected' : ''}>Solid Color</option>
                        <option value="gradient" ${backgroundMode === 'gradient' ? 'selected' : ''}>Gradient</option>
                        <option value="panorama" ${backgroundMode === 'panorama' ? 'selected' : ''}>Panoramic Texture</option>
                        <option value="texture" ${backgroundMode === 'texture' ? 'selected' : ''}>Texture</option>
                    </select>
                </div>
                <div id="scene-bg-solid-options" style="display: ${backgroundMode === 'solid' ? 'block' : 'none'}; margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Color:</label>
                    <input type="color" id="scene-bg-solid-color" value="${toColorHex(background.solidColor, 0x363645)}"
                           style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                </div>
                <div id="scene-bg-gradient-options" style="display: ${backgroundMode === 'gradient' ? 'block' : 'none'}; margin-bottom: 8px;">
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Top:</label>
                            <input type="color" id="scene-bg-gradient-top" value="${toColorHex(background.gradientTopColor, 0x7d8bb0)}"
                                   style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Bottom:</label>
                            <input type="color" id="scene-bg-gradient-bottom" value="${toColorHex(background.gradientBottomColor, 0x2b2b40)}"
                                   style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                    </div>
                    <div style="margin-top: 8px; display: flex; align-items: center; justify-content: space-between;">
                        <label style="color: var(--editor-text-soft); font-size: 11px;">Fixed Gradient (Sky-like)</label>
                        <input type="checkbox" id="scene-bg-gradient-fixed" ${gradientMode === 'fixed' ? 'checked' : ''}>
                    </div>
                    <div style="font-size: 10px; color: #666; margin-top: 4px;">Unchecked = Dynamic (screen-space), checked = Fixed (world-space).</div>
                    <div style="margin-top: 8px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                            <label style="color: var(--editor-text-soft); font-size: 11px;">Transition Hardness</label>
                            <span id="scene-bg-gradient-sharpness-value" style="color: var(--editor-text-muted); font-size: 10px;">${Math.round(gradientSharpness * 100)}%</span>
                        </div>
                        <input type="range" id="scene-bg-gradient-sharpness" min="0" max="1" step="0.01" value="${gradientSharpness.toFixed(2)}" style="width: 100%;">
                        <div style="font-size: 10px; color: #666; margin-top: 4px;">0 = smooth blend, 1 = hard transition.</div>
                    </div>
                </div>
                <div id="scene-bg-panorama-options" style="display: ${backgroundMode === 'panorama' ? 'block' : 'none'};">
                    ${renderBackgroundPath('panorama', 'Panoramic Texture / Video', background.panoramicTexturePath, 'textures/sky/panorama.jpg')}
                    <div style="font-size: 10px; color: #666; margin-top: 5px;">Only project textures are allowed. Use equirectangular PNG/JPG/WebP/HDR images or MP4/WebM/OGV videos.</div>
                </div>
                <div id="scene-bg-texture-options" style="display: ${backgroundMode === 'texture' ? 'block' : 'none'};">
                    ${renderBackgroundPath('texture', 'Texture / Video', background.texturePath, 'textures/background.png')}
                    <div style="margin-top: 8px;">
                        <label for="scene-bg-texture-layout" style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Layout:</label>
                        <select id="scene-bg-texture-layout" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                            <option value="expand" ${background.textureLayout !== 'repeat' ? 'selected' : ''}>Expand</option>
                            <option value="repeat" ${background.textureLayout === 'repeat' ? 'selected' : ''}>Repeat</option>
                        </select>
                    </div>
                </div>
                <div id="scene-bg-sky-override-note" style="display:${sky.enabled && sky.overrideBackground ? 'block' : 'none'};font-size:10px;color:var(--editor-text-muted);line-height:1.4;margin-top:8px;">Sky is overriding this background. Your selected mode is retained.</div>
            </div>
        `;
        const cloudsContent = `
            <div style="padding: 0;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                    <label for="scene-clouds-enabled" style="color: var(--editor-text-soft); font-size: 11px;">Enabled</label>
                    <input type="checkbox" id="scene-clouds-enabled" ${clouds.enabled ? 'checked' : ''}>
                </div>
                <div id="scene-clouds-options" style="display: ${clouds.enabled ? 'block' : 'none'};">
                    <div style="margin-bottom:8px;">
                        <label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Cloud Color Profile:</label>
                        <select id="scene-clouds-color-profile" style="width:100%;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;">
                            <option value="custom" ${clouds.colorProfile !== 'atmospheric' ? 'selected' : ''}>Custom</option>
                            <option value="atmospheric" ${clouds.colorProfile === 'atmospheric' ? 'selected' : ''}>Atmospheric</option>
                        </select>
                        <div id="scene-clouds-atmospheric-colors" style="display:${clouds.colorProfile === 'atmospheric' ? 'block' : 'none'};margin-top:7px;">
                            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;">
                                <label title="Sunrise cloud color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Rise<input type="color" id="scene-clouds-atmospheric-sunrise-color" value="${toColorHex(clouds.atmosphericSunriseColor, 0xffd2ad)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                                <label title="Sunset cloud color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Set<input type="color" id="scene-clouds-atmospheric-sunset-color" value="${toColorHex(clouds.atmosphericSunsetColor, 0xff9a78)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                                <label title="Day cloud color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Day<input type="color" id="scene-clouds-atmospheric-day-color" value="${toColorHex(clouds.atmosphericDayColor, 0xffffff)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                                <label title="Night cloud color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Night<input type="color" id="scene-clouds-atmospheric-night-color" value="${toColorHex(clouds.atmosphericNightColor, 0x263653)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                            </div>
                            <div style="color:var(--editor-text-muted);font-size:9px;margin:5px 0 2px;">Shadows</div>
                            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;">
                                <input title="Sunrise shadow color" aria-label="Sunrise shadow color" type="color" id="scene-clouds-atmospheric-sunrise-shadow-color" value="${toColorHex(clouds.atmosphericSunriseShadowColor, 0x9c7168)}" style="width:100%;height:20px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;">
                                <input title="Sunset shadow color" aria-label="Sunset shadow color" type="color" id="scene-clouds-atmospheric-sunset-shadow-color" value="${toColorHex(clouds.atmosphericSunsetShadowColor, 0x874f53)}" style="width:100%;height:20px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;">
                                <input title="Day shadow color" aria-label="Day shadow color" type="color" id="scene-clouds-atmospheric-day-shadow-color" value="${toColorHex(clouds.atmosphericDayShadowColor, 0x9aa9bf)}" style="width:100%;height:20px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;">
                                <input title="Night shadow color" aria-label="Night shadow color" type="color" id="scene-clouds-atmospheric-night-shadow-color" value="${toColorHex(clouds.atmosphericNightShadowColor, 0x10182a)}" style="width:100%;height:20px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;">
                            </div>
                        </div>
                    </div>
                    <div id="scene-clouds-custom-colors" style="display: ${clouds.colorProfile === 'atmospheric' ? 'none' : 'grid'}; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Cloud Color:</label>
                            <input type="color" id="scene-clouds-color" value="${toColorHex(clouds.color, 0xffffff)}" style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Detail / Shadow:</label>
                            <input type="color" id="scene-clouds-shadow-color" value="${toColorHex(clouds.shadowColor, 0x98a4b8)}" style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Height:</label>
                            <input type="number" id="scene-clouds-height" value="${Number(clouds.height ?? 150).toFixed(1)}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Cloud Scale:</label>
                            <input type="number" id="scene-clouds-scale" value="${Number(clouds.scale ?? 220).toFixed(1)}" min="1" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                    <div style="margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Coverage</span><span id="scene-clouds-coverage-value">${Math.round(Number(clouds.coverage ?? 0.5) * 100)}%</span></label>
                        <input type="range" id="scene-clouds-coverage" min="0" max="1" step="0.01" value="${Number(clouds.coverage ?? 0.5)}" style="width: 100%;">
                    </div>
                    <div id="scene-clouds-custom-opacity" style="display:${clouds.colorProfile === 'atmospheric' ? 'none' : 'block'}; margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Opacity</span><span id="scene-clouds-opacity-value">${Math.round(Number(clouds.opacity ?? 0.8) * 100)}%</span></label>
                        <input type="range" id="scene-clouds-opacity" min="0" max="1" step="0.01" value="${Number(clouds.opacity ?? 0.8)}" style="width: 100%;">
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Softness:</label>
                            <input type="range" id="scene-clouds-softness" min="0" max="1" step="0.01" value="${Number(clouds.softness ?? 0.2)}" style="width: 100%;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Detail:</label>
                            <input type="range" id="scene-clouds-detail" min="0" max="1" step="0.01" value="${Number(clouds.detail ?? 0.55)}" style="width: 100%;">
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Noise Mode:</label>
                            <select id="scene-clouds-noise-mode" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                                <option value="2d" ${clouds.noiseMode !== '3d' ? 'selected' : ''}>2D</option>
                                <option value="3d" ${clouds.noiseMode === '3d' ? 'selected' : ''}>3D</option>
                            </select>
                        </div>
                        <div id="scene-clouds-evolution-options" style="display: ${clouds.noiseMode === '3d' ? 'block' : 'none'};">
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Evolution Speed:</label>
                            <input type="number" id="scene-clouds-evolution-speed" value="${Number(clouds.evolutionSpeed ?? 0.08).toFixed(2)}" min="0" max="10" step="0.01" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Wind Direction:</label>
                            <input type="number" id="scene-clouds-wind-direction" value="${Number(clouds.windDirection ?? 20).toFixed(1)}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Wind Speed:</label>
                            <input type="number" id="scene-clouds-wind-speed" value="${Number(clouds.windSpeed ?? 4).toFixed(1)}" step="0.5" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Horizon Fade:</label>
                            <input type="range" id="scene-clouds-horizon-fade" min="0" max="0.5" step="0.01" value="${Number(clouds.horizonFade ?? 0.08)}" style="width: 100%;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Seed:</label>
                            <input type="number" id="scene-clouds-seed" value="${Number(clouds.seed ?? 1).toFixed(0)}" min="0" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                </div>
            </div>
        `;
        const skyDisclosureOpen = (key) => windowRef.inspectorSectionState?.[key] === true ? 'open' : '';
        const skyContent = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <label for="scene-sky-enabled" style="color:var(--editor-text-soft);font-size:11px;">Enabled</label>
                <input type="checkbox" id="scene-sky-enabled" ${sky.enabled ? 'checked' : ''}>
            </div>
            <fieldset id="scene-sky-controls" class="scene-sky-controls" ${sky.enabled ? '' : 'disabled'}>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkyBackground" ${skyDisclosureOpen('sceneSkyBackground')}>
                <summary>Background Override</summary>
                <div class="scene-sky-disclosure-content">
                    <label for="scene-sky-override-background" style="display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--editor-text-soft);font-size:11px;">
                        <span>Override 3D View Background</span>
                        <input type="checkbox" id="scene-sky-override-background" ${sky.overrideBackground ? 'checked' : ''}>
                    </label>
                    <div style="font-size:10px;color:var(--editor-text-muted);line-height:1.4;margin-top:5px;">Replaces the selected background with sky colors and stars. Sun, moon, and clouds can appear over the regular background.</div>
                </div>
            </details>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkyAtmosphere" ${skyDisclosureOpen('sceneSkyAtmosphere')}>
                <summary>Atmosphere</summary>
                <div id="scene-atmospheric-sky-options" class="scene-sky-disclosure-content">
                    <div style="margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Time of Day</span><span id="scene-atmosphere-time-value">${formatTimeOfDay(lighting.timeOfDay ?? 12)}</span></label>
                        <input type="range" id="scene-atmosphere-time" min="0" max="24" step="0.05" value="${Number(lighting.timeOfDay ?? 12)}" style="width: 100%;">
                    </div>
                    <div style="margin-bottom: 8px;">
                        <label style="color: var(--editor-text-soft); font-size: 11px; display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Horizon Height</span><span id="scene-atmosphere-horizon-height-value">${Number(lighting.horizonHeight ?? 0).toFixed(1)}°</span></label>
                        <input type="range" id="scene-atmosphere-horizon-height" min="-45" max="45" step="0.5" value="${Number(lighting.horizonHeight ?? 0)}" style="width: 100%;">
                    </div>
                    <div style="margin-bottom: 8px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Azimuth:</label>
                            <input type="number" id="scene-atmosphere-azimuth" value="${Number(lighting.azimuth ?? 0).toFixed(1)}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px;">
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Haze:</label>
                            <input type="number" id="scene-atmosphere-turbidity" value="${Number(lighting.turbidity ?? 3).toFixed(1)}" min="1" max="20" step="0.1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div>
                            <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Rayleigh:</label>
                            <input type="number" id="scene-atmosphere-rayleigh" value="${Number(lighting.rayleigh ?? 2).toFixed(1)}" min="0" max="4" step="0.1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        </div>
                        <div style="grid-column: 1 / -1;">
                            <label title="Applies a subtle 20% global color correction after the sky-state colors." style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Subtle Tint:</label>
                            <input type="color" id="scene-atmosphere-tint" value="${toColorHex(lighting.tint, 0xffffff)}" style="width: 100%; height: 29px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                        </div>
                    </div>
                    <div class="scene-sky-subtitle">Sky Colors</div>
                    <div id="scene-atmosphere-sky-colors" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin-bottom:10px;">
                        <label title="Sunrise sky color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Rise<input aria-label="Sunrise sky color" type="color" id="scene-atmosphere-sunrise-color" value="${toColorHex(lighting.sunriseColor, 0xffb06a)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                        <label title="Sunset sky color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Set<input aria-label="Sunset sky color" type="color" id="scene-atmosphere-sunset-color" value="${toColorHex(lighting.sunsetColor, 0xff754d)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                        <label title="Day sky color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Day<input aria-label="Day sky color" type="color" id="scene-atmosphere-day-sky-color" value="${toColorHex(lighting.daySkyColor, 0x73b5ff)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                        <label title="Night sky color" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Night<input aria-label="Night sky color" type="color" id="scene-atmosphere-night-sky-color" value="${toColorHex(lighting.nightSkyColor, 0x07132f)}" style="display:block;width:100%;height:20px;margin-top:2px;padding:1px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></label>
                    </div>
                </div>
            </details>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkySun" ${skyDisclosureOpen('sceneSkySun')}>
                <summary>Sun</summary>
                <div class="scene-sky-disclosure-content">
                        <div class="scene-sky-toggle-row"><label for="scene-atmosphere-sun-enabled">Enabled</label><input type="checkbox" id="scene-atmosphere-sun-enabled" ${lighting.sunEnabled !== false ? 'checked' : ''}></div>
                        <div id="scene-atmosphere-sun-options" style="display:${lighting.sunEnabled !== false ? 'block' : 'none'};">
                            <div style="display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-bottom:8px;">
                                <div><label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Color:</label><input type="color" id="scene-atmosphere-sun-color" value="${toColorHex(lighting.sunColor, 0xfff1cf)}" style="width:100%;height:24px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></div>
                                <div><label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Size:</label><input type="number" id="scene-atmosphere-sun-size" value="${Number(lighting.sunSize ?? 2).toFixed(1)}" min="0.1" max="20" step="0.1" style="width:100%;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;"></div>
                            </div>
                            <label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Texture (Optional):</label>
                            <div class="scene-sky-texture-row"><input type="text" id="scene-atmosphere-sun-texture" value="${escapeInspectorHtml(lighting.sunTexturePath || '')}" placeholder="Procedural" style="min-width:0;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;"><button type="button" id="scene-atmosphere-sun-browse" class="gc-btn-small">Browse...</button><button type="button" id="scene-atmosphere-sun-clear" class="gc-btn-small">Clear</button></div>
                        </div>
                </div>
            </details>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkyMoon" ${skyDisclosureOpen('sceneSkyMoon')}>
                <summary>Moon</summary>
                <div class="scene-sky-disclosure-content">
                        <div class="scene-sky-toggle-row"><label for="scene-atmosphere-moon-enabled">Enabled</label><input type="checkbox" id="scene-atmosphere-moon-enabled" ${lighting.moonEnabled !== false ? 'checked' : ''}></div>
                        <div id="scene-atmosphere-moon-options" style="display:${lighting.moonEnabled !== false ? 'block' : 'none'};">
                            <div style="display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-bottom:8px;">
                                <div><label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Color:</label><input type="color" id="scene-atmosphere-moon-color" value="${toColorHex(lighting.moonColor, 0xc8d8ff)}" style="width:100%;height:24px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;"></div>
                                <div><label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Size:</label><input type="number" id="scene-atmosphere-moon-size" value="${Number(lighting.moonSize ?? 2.5).toFixed(1)}" min="0.1" max="20" step="0.1" style="width:100%;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;"></div>
                                <div><label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Glow:</label><input type="number" id="scene-atmosphere-moon-glow" value="${Number(lighting.moonGlow ?? 0.35).toFixed(2)}" min="0" max="2" step="0.05" style="width:100%;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;"></div>
                            </div>
                            <label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Texture (Optional):</label>
                            <div class="scene-sky-texture-row"><input type="text" id="scene-atmosphere-moon-texture" value="${escapeInspectorHtml(lighting.moonTexturePath || '')}" placeholder="Procedural" style="min-width:0;padding:6px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:12px;"><button type="button" id="scene-atmosphere-moon-browse" class="gc-btn-small">Browse...</button><button type="button" id="scene-atmosphere-moon-clear" class="gc-btn-small">Clear</button></div>
                        </div>
                </div>
            </details>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkyStars" ${skyDisclosureOpen('sceneSkyStars')}>
                <summary>Stars</summary>
                <div class="scene-sky-disclosure-content">
                        <div class="scene-sky-toggle-row"><label for="scene-atmosphere-stars-enabled">Enabled</label><input type="checkbox" id="scene-atmosphere-stars-enabled" ${lighting.starsEnabled !== false ? 'checked' : ''}></div>
                        <label style="color:var(--editor-text-soft);font-size:11px;display:block;margin-bottom:4px;">Color:</label>
                        <input aria-label="Star color" title="Star color" type="color" id="scene-atmosphere-stars-color" value="${toColorHex(lighting.starsColor, 0xdde8ff)}" style="width:100%;height:24px;padding:1px;margin-bottom:8px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-surface-1);cursor:pointer;">
                        <div id="scene-atmosphere-stars-options" style="display:${lighting.starsEnabled !== false ? 'grid' : 'none'};grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
                            <label title="Pattern seed" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Seed<input type="number" id="scene-atmosphere-stars-seed" value="${Math.round(Number(lighting.starsSeed ?? 1))}" min="0" max="100000" step="1" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                            <label title="Star amount" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Amount<input type="number" id="scene-atmosphere-stars-amount" value="${Number(lighting.starsAmount ?? 0.45).toFixed(2)}" min="0" max="1" step="0.05" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                            <label title="Star brightness" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Brightness<input type="number" id="scene-atmosphere-stars-brightness" value="${Number(lighting.starsBrightness ?? 1).toFixed(2)}" min="0" max="5" step="0.05" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                            <label title="Average star size" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Size<input type="number" id="scene-atmosphere-stars-size" value="${Number(lighting.starsSize ?? 1).toFixed(2)}" min="0.25" max="3" step="0.05" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                            <label title="Random size variation" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Size Variation<input type="number" id="scene-atmosphere-stars-size-variation" value="${Number(lighting.starsSizeVariation ?? 0.65).toFixed(2)}" min="0" max="1" step="0.05" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                            <label title="Distribution variation" style="min-width:0;color:var(--editor-text-muted);font-size:9px;text-align:center;">Distribution<input type="number" id="scene-atmosphere-stars-distribution-variation" value="${Number(lighting.starsDistributionVariation ?? 0.55).toFixed(2)}" min="0" max="1" step="0.05" style="display:block;width:100%;margin-top:2px;padding:4px 2px;background:var(--editor-surface-1);color:var(--editor-text);border:1px solid var(--editor-border-strong);border-radius:3px;font-size:11px;text-align:center;"></label>
                        </div>
                </div>
            </details>
            <details class="scene-sky-disclosure" data-sky-section="sceneSkyClouds" ${skyDisclosureOpen('sceneSkyClouds')}>
                <summary>Clouds</summary>
                <div class="scene-sky-disclosure-content">
                ${cloudsContent}
                </div>
            </details>
            </fieldset>
        `;
        return createInspectorSection('General', generalContent, 'sceneGeneral')
            + createInspectorSection('3D View Background', backgroundContent, 'sceneViewBackground')
            + createInspectorSection('Sky', skyContent, 'sceneSky')
            + createInspectorSection('Pos Process', postProcessContent, 'scenePostProcess');
    }

    function bindSceneInspectorControls(scenePathOverride = null) {
        const scenePath = scenePathOverride || getCurrentScenePath() || null;
        const cameras = getCamerasInScene();
        const engine = getEngine();
        const postProcessDefinitions = (engine && typeof engine.getPostProcessEffectDefinitions === 'function')
            ? engine.getPostProcessEffectDefinitions()
            : [];
        const appearanceProfileSelect = document.getElementById('scene-appearance-profile-select');
        const appearanceProfileCreateButton = document.getElementById('scene-appearance-profile-create');
        const appearanceProfileUpdateButton = document.getElementById('scene-appearance-profile-update');
        const appearanceProfileDeleteButton = document.getElementById('scene-appearance-profile-delete');
        const showProfileToast = (message, type = 'success') => windowRef.showToast?.(message, type);

        if (appearanceProfileSelect) {
            appearanceProfileSelect.onchange = (event) => {
                const profileId = String(event.target.value || '');
                if (!profileId) {
                    setSelectedSceneAppearanceProfileId('');
                    if (appearanceProfileUpdateButton) appearanceProfileUpdateButton.disabled = true;
                    if (appearanceProfileDeleteButton) appearanceProfileDeleteButton.disabled = true;
                    return;
                }
                const profile = getSceneAppearanceProfiles().find((entry) => entry.id === profileId);
                if (!profile) return;
                applySceneAppearanceSettings(engine, profile.settings);
                setSelectedSceneAppearanceProfileId(profile.id);
                markSceneDirty();
                showProfileToast(`Appearance profile "${profile.name}" applied.`);
                refreshInspector();
            };
        }

        if (appearanceProfileCreateButton) {
            appearanceProfileCreateButton.onclick = async () => {
                const modal = windowRef.EditorModal;
                if (!modal || typeof modal.prompt !== 'function') {
                    showProfileToast('Modal dialog is not available.', 'error');
                    return;
                }
                const defaultName = `${getCurrentSceneName() || 'Scene'} Look`;
                const rawName = await modal.prompt('Create Appearance Profile', defaultName);
                if (rawName == null) return;
                const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 80);
                if (!name) {
                    showProfileToast('Enter a profile name.', 'warning');
                    return;
                }
                const profiles = getSceneAppearanceProfiles();
                if (profiles.some((profile) => profile.name.toLowerCase() === name.toLowerCase())) {
                    showProfileToast(`A profile named "${name}" already exists.`, 'warning');
                    return;
                }
                const profile = {
                    id: createSceneAppearanceProfileId(name, profiles),
                    name,
                    settings: captureSceneAppearanceSettings(engine)
                };
                profiles.push(profile);
                await persistSceneAppearanceProfiles(profiles);
                setSelectedSceneAppearanceProfileId(profile.id);
                showProfileToast(`Appearance profile "${name}" created.`);
                refreshInspector();
            };
        }

        if (appearanceProfileUpdateButton) {
            appearanceProfileUpdateButton.onclick = async () => {
                const profileId = String(appearanceProfileSelect?.value || '');
                if (!profileId) return;
                const profiles = getSceneAppearanceProfiles();
                const index = profiles.findIndex((profile) => profile.id === profileId);
                if (index < 0) return;
                profiles[index] = {
                    ...profiles[index],
                    settings: captureSceneAppearanceSettings(engine)
                };
                await persistSceneAppearanceProfiles(profiles);
                setSelectedSceneAppearanceProfileId(profileId);
                showProfileToast(`Appearance profile "${profiles[index].name}" updated.`);
                refreshInspector();
            };
        }

        if (appearanceProfileDeleteButton) {
            appearanceProfileDeleteButton.onclick = async () => {
                const profileId = String(appearanceProfileSelect?.value || '');
                if (!profileId) return;
                const profiles = getSceneAppearanceProfiles();
                const profile = profiles.find((entry) => entry.id === profileId);
                if (!profile) return;
                const modal = windowRef.EditorModal;
                const confirmed = modal && typeof modal.confirm === 'function'
                    ? await modal.confirm('Delete Appearance Profile', `Delete profile "${profile.name}" from this project?`, true)
                    : false;
                if (!confirmed) return;
                await persistSceneAppearanceProfiles(profiles.filter((entry) => entry.id !== profileId));
                const selections = windowRef.__sceneAppearanceProfileSelections;
                if (selections && typeof selections === 'object') {
                    Object.keys(selections).forEach((key) => {
                        if (selections[key] === profileId) selections[key] = '';
                    });
                }
                showProfileToast(`Appearance profile "${profile.name}" deleted.`);
                refreshInspector();
            };
        }
        const dropdown = document.getElementById('scene-initial-camera-select');

        if (dropdown) {
            dropdown.innerHTML = '<option value="">-- None --</option>';
            cameras.forEach((cam) => {
                const option = document.createElement('option');
                option.value = cam.uuid || cam.name;
                option.textContent = cam.name;
                dropdown.appendChild(option);
            });
            const currentCamera = getCurrentSceneInitialCamera();
            const camera = cameras.find(cam => cam.uuid === currentCamera) || cameras.find(cam => cam.name === currentCamera);
            dropdown.value = camera?.uuid || camera?.name || '';
            dropdown.onchange = async (event) => {
                const cameraName = event.target.value;
                setCurrentSceneInitialCamera(cameraName);
                markSceneDirty();
                if (scenePath) {
                    await updateSceneInitialCamera(scenePath, cameraName);
                }
            };
        }

        const applySceneBackgroundSettings = (patch) => {
            if (!engine || !engine.setSceneBackgroundSettings) return;
            engine.setSceneBackgroundSettings(patch);
            markSceneDirty();
        };

        const skyEnabledInput = document.getElementById('scene-sky-enabled');
        const skyOverrideInput = document.getElementById('scene-sky-override-background');
        const skyControls = document.getElementById('scene-sky-controls');
        const skyDisclosures = document.querySelectorAll?.('#scene-sky-controls .scene-sky-disclosure') || [];
        skyDisclosures.forEach((disclosure) => {
            disclosure.ontoggle = () => {
                const key = disclosure.dataset.skySection;
                if (!key) return;
                if (!windowRef.inspectorSectionState) windowRef.inspectorSectionState = {};
                windowRef.inspectorSectionState[key] = disclosure.open;
            };
        });
        const skyBackgroundNote = document.getElementById('scene-bg-sky-override-note');
        const updateSkyVisibility = () => {
            const enabled = skyEnabledInput?.checked === true;
            if (skyControls) skyControls.disabled = !enabled;
            const defaultLightingControls = document.getElementById('scene-default-lighting-options');
            if (defaultLightingControls) defaultLightingControls.style.display = enabled ? 'none' : 'block';
            const atmosphericLightingControls = document.getElementById('scene-atmospheric-lighting-options');
            if (atmosphericLightingControls) {
                atmosphericLightingControls.disabled = !enabled;
                atmosphericLightingControls.style.display = enabled ? 'block' : 'none';
            }
            if (skyBackgroundNote) {
                skyBackgroundNote.style.display = enabled && skyOverrideInput?.checked ? 'block' : 'none';
            }
        };
        const applySceneSkySettings = (patch) => {
            if (!engine || typeof engine.setSceneSkySettings !== 'function') return;
            engine.setSceneSkySettings(patch);
            updateSkyVisibility();
            markSceneDirty();
        };
        if (skyEnabledInput) skyEnabledInput.onchange = (event) => applySceneSkySettings({ enabled: event.target.checked });
        if (skyOverrideInput) skyOverrideInput.onchange = (event) => applySceneSkySettings({ overrideBackground: event.target.checked });

        const sceneBgModeInput = document.getElementById('scene-bg-mode');
        const sceneBgSolidOptions = document.getElementById('scene-bg-solid-options');
        const sceneBgGradientOptions = document.getElementById('scene-bg-gradient-options');
        const sceneBgPanoramaOptions = document.getElementById('scene-bg-panorama-options');
        const sceneBgTextureOptions = document.getElementById('scene-bg-texture-options');
        const sceneBgSolidColorInput = document.getElementById('scene-bg-solid-color');
        const sceneBgGradientTopInput = document.getElementById('scene-bg-gradient-top');
        const sceneBgGradientBottomInput = document.getElementById('scene-bg-gradient-bottom');
        const sceneBgGradientFixedInput = document.getElementById('scene-bg-gradient-fixed');
        const sceneBgGradientSharpnessInput = document.getElementById('scene-bg-gradient-sharpness');
        const sceneBgGradientSharpnessValue = document.getElementById('scene-bg-gradient-sharpness-value');
        const sceneBgTextureLayout = document.getElementById('scene-bg-texture-layout');
        const getTexturesRoot = () => {
            const projectRoot = normalizePath(getProjectRoot()).trim().replace(/\/+$/, '');
            return projectRoot ? `${projectRoot}/textures` : '';
        };
        const isAbsolutePath = (path) => /^[A-Za-z]:\//.test(path) || path.startsWith('/') || path.startsWith('//');
        const toAbsolutePath = (path) => {
            if (isAbsolutePath(path)) return canonicalizePath(path);
            if (engine && typeof engine.absolutizePath === 'function') {
                return canonicalizePath(engine.absolutizePath(path));
            }
            const projectRoot = normalizePath(getProjectRoot()).trim().replace(/\/+$/, '');
            return canonicalizePath(projectRoot ? `${projectRoot}/${path.replace(/^\/+/, '')}` : path);
        };

        const updateSceneBackgroundOptionsVisibility = (mode) => {
            const normalizedMode = String(mode || 'solid').toLowerCase();
            if (sceneBgSolidOptions) sceneBgSolidOptions.style.display = normalizedMode === 'solid' ? 'block' : 'none';
            if (sceneBgGradientOptions) sceneBgGradientOptions.style.display = normalizedMode === 'gradient' ? 'block' : 'none';
            if (sceneBgPanoramaOptions) sceneBgPanoramaOptions.style.display = normalizedMode === 'panorama' ? 'block' : 'none';
            if (sceneBgTextureOptions) sceneBgTextureOptions.style.display = normalizedMode === 'texture' ? 'block' : 'none';
        };

        const bindBackgroundPath = (mode, pathKey, mediaLabel, allowedExtensions) => {
            const pathInput = document.getElementById(`scene-bg-${mode}-path`);
            const browse = document.getElementById(`scene-bg-${mode}-browse`);
            const clear = document.getElementById(`scene-bg-${mode}-clear`);
            const applyPath = (rawPath) => {
                const normalized = normalizePath(rawPath).trim();
                const texturesRoot = getTexturesRoot();
                if (normalized && (!texturesRoot || !isPathInsideRoot(toAbsolutePath(normalized), texturesRoot))) {
                    windowRef.showToast?.('Select a file inside the project textures folder.', 'warning');
                    if (pathInput) pathInput.value = engine?.sceneBackground?.[pathKey] || '';
                    return;
                }
                const finalPath = normalized ? normalizePath(relativizePath(normalized) || normalized) : '';
                if (pathInput) pathInput.value = finalPath;
                const patch = { [pathKey]: finalPath };
                if (normalized || sceneBgModeInput?.value === mode) {
                    patch.mode = mode;
                    if (sceneBgModeInput) sceneBgModeInput.value = mode;
                    updateSceneBackgroundOptionsVisibility(mode);
                }
                applySceneBackgroundSettings(patch);
            };

            if (pathInput) pathInput.onchange = () => applyPath(pathInput.value);
            if (clear) clear.onclick = () => applyPath('');
            if (!browse) return;
            if (typeof options.showPicker !== 'function' && typeof windowRef.showPicker !== 'function') {
                browse.disabled = true;
                browse.title = 'Picker unavailable';
                return;
            }
            browse.onclick = () => {
                const texturesRoot = getTexturesRoot();
                if (!texturesRoot) {
                    browse.disabled = true;
                    browse.title = 'Open a project before selecting a background texture';
                    return;
                }
                const currentPath = normalizePath(pathInput?.value).trim();
                const candidate = currentPath ? toAbsolutePath(currentPath) : texturesRoot;
                const startPath = isPathInsideRoot(candidate, texturesRoot) ? candidate : texturesRoot;
                showPicker(`Select ${mediaLabel}`, startPath, (pickedPath) => {
                    if (pickedPath) applyPath(pickedPath);
                }, allowedExtensions, { rootPath: texturesRoot, rootLabel: 'Textures' });
            };
        };

        if (sceneBgModeInput) {
            updateSceneBackgroundOptionsVisibility(sceneBgModeInput.value);
            sceneBgModeInput.onchange = (event) => {
                const mode = String(event.target.value || 'solid').toLowerCase();
                updateSceneBackgroundOptionsVisibility(mode);
                applySceneBackgroundSettings({ mode });
            };
        }

        if (sceneBgSolidColorInput) {
            sceneBgSolidColorInput.oninput = (event) => {
                applySceneBackgroundSettings({ solidColor: event.target.value });
            };
        }

        if (sceneBgGradientTopInput) {
            sceneBgGradientTopInput.oninput = (event) => {
                applySceneBackgroundSettings({ gradientTopColor: event.target.value });
            };
        }

        if (sceneBgGradientBottomInput) {
            sceneBgGradientBottomInput.oninput = (event) => {
                applySceneBackgroundSettings({ gradientBottomColor: event.target.value });
            };
        }

        if (sceneBgGradientFixedInput) {
            sceneBgGradientFixedInput.onchange = (event) => {
                applySceneBackgroundSettings({ gradientMode: event.target.checked ? 'fixed' : 'dynamic' });
            };
        }

        if (sceneBgGradientSharpnessInput) {
            const updateSharpnessLabel = (value) => {
                if (!sceneBgGradientSharpnessValue) return;
                const pct = Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100);
                sceneBgGradientSharpnessValue.textContent = `${pct}%`;
            };

            updateSharpnessLabel(sceneBgGradientSharpnessInput.value);
            sceneBgGradientSharpnessInput.oninput = (event) => {
                const value = Math.max(0, Math.min(1, Number(event.target.value) || 0));
                updateSharpnessLabel(value);
                applySceneBackgroundSettings({ gradientSharpness: value });
            };
        }

        const backgroundVideoExtensions = ['.mp4', '.webm', '.ogv', '.m4v', '.mov'];
        bindBackgroundPath('panorama', 'panoramicTexturePath', 'Panoramic Texture or Video', [
            '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tga', '.hdr', ...backgroundVideoExtensions
        ]);
        bindBackgroundPath('texture', 'texturePath', 'Background Texture or Video', [
            '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif', '.hdr', ...backgroundVideoExtensions
        ]);
        if (sceneBgTextureLayout) {
            sceneBgTextureLayout.onchange = (event) => applySceneBackgroundSettings({ textureLayout: event.target.value });
        }

        const applySceneCloudSettings = (patch) => {
            if (!engine || typeof engine.setSceneCloudSettings !== 'function') return;
            engine.setSceneCloudSettings(patch);
            if (patch.enabled !== undefined) {
                const cloudOptions = document.getElementById('scene-clouds-options');
                if (cloudOptions) cloudOptions.style.display = patch.enabled ? 'block' : 'none';
            }
            markSceneDirty();
        };

        const sceneCloudsEnabledInput = document.getElementById('scene-clouds-enabled');
        if (sceneCloudsEnabledInput) {
            sceneCloudsEnabledInput.onchange = (event) => applySceneCloudSettings({ enabled: event.target.checked });
        }

        const updateCloudColorProfileVisibility = (profile) => {
            const atmospheric = profile === 'atmospheric';
            const customColors = document.getElementById('scene-clouds-custom-colors');
            const customOpacity = document.getElementById('scene-clouds-custom-opacity');
            const atmosphericColors = document.getElementById('scene-clouds-atmospheric-colors');
            if (customColors) customColors.style.display = atmospheric ? 'none' : 'grid';
            if (customOpacity) customOpacity.style.display = atmospheric ? 'none' : 'block';
            if (atmosphericColors) atmosphericColors.style.display = atmospheric ? 'block' : 'none';
        };
        const sceneCloudsColorProfileInput = document.getElementById('scene-clouds-color-profile');
        if (sceneCloudsColorProfileInput) {
            sceneCloudsColorProfileInput.onchange = (event) => {
                const colorProfile = event.target.value === 'atmospheric' ? 'atmospheric' : 'custom';
                updateCloudColorProfileVisibility(colorProfile);
                applySceneCloudSettings({ colorProfile });
            };
        }

        const sceneCloudsColorInput = document.getElementById('scene-clouds-color');
        if (sceneCloudsColorInput) {
            sceneCloudsColorInput.oninput = (event) => applySceneCloudSettings({ color: event.target.value });
        }

        const sceneCloudsShadowColorInput = document.getElementById('scene-clouds-shadow-color');
        if (sceneCloudsShadowColorInput) {
            sceneCloudsShadowColorInput.oninput = (event) => applySceneCloudSettings({ shadowColor: event.target.value });
        }

        const bindAtmosphericCloudColor = (id, key) => {
            const input = document.getElementById(id);
            if (input) input.oninput = (event) => applySceneCloudSettings({ [key]: event.target.value });
        };
        bindAtmosphericCloudColor('scene-clouds-atmospheric-sunrise-color', 'atmosphericSunriseColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-sunset-color', 'atmosphericSunsetColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-day-color', 'atmosphericDayColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-night-color', 'atmosphericNightColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-sunrise-shadow-color', 'atmosphericSunriseShadowColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-sunset-shadow-color', 'atmosphericSunsetShadowColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-day-shadow-color', 'atmosphericDayShadowColor');
        bindAtmosphericCloudColor('scene-clouds-atmospheric-night-shadow-color', 'atmosphericNightShadowColor');

        const sceneCloudsNoiseModeInput = document.getElementById('scene-clouds-noise-mode');
        if (sceneCloudsNoiseModeInput) {
            sceneCloudsNoiseModeInput.onchange = (event) => {
                const noiseMode = event.target.value === '3d' ? '3d' : '2d';
                const evolutionOptions = document.getElementById('scene-clouds-evolution-options');
                if (evolutionOptions) evolutionOptions.style.display = noiseMode === '3d' ? 'block' : 'none';
                applySceneCloudSettings({ noiseMode });
            };
        }

        const bindCloudNumberInput = (id, key, labelId = '') => {
            const input = document.getElementById(id);
            if (!input) return;
            input.oninput = (event) => {
                const value = Number.parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                if (labelId) {
                    const label = document.getElementById(labelId);
                    if (label) label.textContent = `${Math.round(value * 100)}%`;
                }
                applySceneCloudSettings({ [key]: value });
            };
        };

        bindCloudNumberInput('scene-clouds-height', 'height');
        bindCloudNumberInput('scene-clouds-scale', 'scale');
        bindCloudNumberInput('scene-clouds-coverage', 'coverage', 'scene-clouds-coverage-value');
        bindCloudNumberInput('scene-clouds-opacity', 'opacity', 'scene-clouds-opacity-value');
        bindCloudNumberInput('scene-clouds-softness', 'softness');
        bindCloudNumberInput('scene-clouds-detail', 'detail');
        bindCloudNumberInput('scene-clouds-evolution-speed', 'evolutionSpeed');
        bindCloudNumberInput('scene-clouds-wind-direction', 'windDirection');
        bindCloudNumberInput('scene-clouds-wind-speed', 'windSpeed');
        bindCloudNumberInput('scene-clouds-horizon-fade', 'horizonFade');
        bindCloudNumberInput('scene-clouds-seed', 'seed');

        const applySceneLightingSettings = (patch) => {
            if (!engine || typeof engine.setSceneLightingSettings !== 'function') return;
            engine.setSceneLightingSettings(patch);
            markSceneDirty();
        };
        const formatAtmosphereTime = (value) => {
            const totalMinutes = Math.round(Math.max(0, Math.min(24, Number(value) || 0)) * 60) % (24 * 60);
            return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
        };
        const bindAtmosphereNumberInput = (id, key) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.oninput = (event) => {
                const value = Number.parseFloat(event.target.value);
                if (!Number.isFinite(value)) return;
                if (key === 'timeOfDay') {
                    const label = document.getElementById('scene-atmosphere-time-value');
                    if (label) label.textContent = formatAtmosphereTime(value);
                }
                if (key === 'horizonHeight') {
                    const label = document.getElementById('scene-atmosphere-horizon-height-value');
                    if (label) label.textContent = `${value.toFixed(1)}°`;
                }
                applySceneLightingSettings({ [key]: value });
            };
        };
        bindAtmosphereNumberInput('scene-atmosphere-time', 'timeOfDay');
        bindAtmosphereNumberInput('scene-atmosphere-horizon-height', 'horizonHeight');
        bindAtmosphereNumberInput('scene-atmosphere-azimuth', 'azimuth');
        bindAtmosphereNumberInput('scene-atmosphere-intensity', 'intensity');
        bindAtmosphereNumberInput('scene-atmosphere-turbidity', 'turbidity');
        bindAtmosphereNumberInput('scene-atmosphere-rayleigh', 'rayleigh');
        bindAtmosphereNumberInput('scene-atmosphere-sun-size', 'sunSize');
        bindAtmosphereNumberInput('scene-atmosphere-moon-size', 'moonSize');
        bindAtmosphereNumberInput('scene-atmosphere-moon-glow', 'moonGlow');
        bindAtmosphereNumberInput('scene-atmosphere-stars-seed', 'starsSeed');
        bindAtmosphereNumberInput('scene-atmosphere-stars-amount', 'starsAmount');
        bindAtmosphereNumberInput('scene-atmosphere-stars-brightness', 'starsBrightness');
        bindAtmosphereNumberInput('scene-atmosphere-stars-size', 'starsSize');
        bindAtmosphereNumberInput('scene-atmosphere-stars-size-variation', 'starsSizeVariation');
        bindAtmosphereNumberInput('scene-atmosphere-stars-distribution-variation', 'starsDistributionVariation');

        const bindAtmosphereColor = (id, key) => {
            const input = document.getElementById(id);
            if (input) input.oninput = (event) => applySceneLightingSettings({ [key]: event.target.value });
        };
        bindAtmosphereColor('scene-atmosphere-tint', 'tint');
        bindAtmosphereColor('scene-atmosphere-sunrise-color', 'sunriseColor');
        bindAtmosphereColor('scene-atmosphere-sunset-color', 'sunsetColor');
        bindAtmosphereColor('scene-atmosphere-day-sky-color', 'daySkyColor');
        bindAtmosphereColor('scene-atmosphere-night-sky-color', 'nightSkyColor');
        bindAtmosphereColor('scene-atmosphere-sun-color', 'sunColor');
        bindAtmosphereColor('scene-atmosphere-moon-color', 'moonColor');
        bindAtmosphereColor('scene-atmosphere-stars-color', 'starsColor');

        const atmosphericDirectionalLightInput = document.getElementById('scene-atmosphere-directional-light');
        if (atmosphericDirectionalLightInput) {
            atmosphericDirectionalLightInput.onchange = (event) => {
                applySceneLightingSettings({ directionalLightUUID: String(event.target.value || '') });
            };
        }

        const bindAtmosphereToggle = (id, key, optionsId, enabledDisplay = 'block') => {
            const input = document.getElementById(id);
            if (!input) return;
            input.onchange = (event) => {
                const enabled = event.target.checked;
                const targetOptions = document.getElementById(optionsId);
                if (targetOptions) targetOptions.style.display = enabled ? enabledDisplay : 'none';
                applySceneLightingSettings({ [key]: enabled });
            };
        };
        bindAtmosphereToggle('scene-atmosphere-sun-enabled', 'sunEnabled', 'scene-atmosphere-sun-options');
        bindAtmosphereToggle('scene-atmosphere-moon-enabled', 'moonEnabled', 'scene-atmosphere-moon-options');
        bindAtmosphereToggle('scene-atmosphere-stars-enabled', 'starsEnabled', 'scene-atmosphere-stars-options', 'grid');

        const applyCelestialTexturePath = (kind, rawPath) => {
            const normalized = normalizePath(rawPath).trim();
            const texturesRoot = getTexturesRoot();
            if (normalized && (!texturesRoot || !isPathInsideRoot(toAbsolutePath(normalized), texturesRoot))) {
                windowRef.showToast?.(`Select a ${kind} texture inside the project textures folder.`, 'warning');
                return;
            }
            const finalPath = normalized ? normalizePath(relativizePath(normalized) || normalized) : '';
            const input = document.getElementById(`scene-atmosphere-${kind}-texture`);
            if (input) input.value = finalPath;
            applySceneLightingSettings({ [`${kind}TexturePath`]: finalPath });
        };
        const bindCelestialTexturePicker = (kind, label) => {
            const input = document.getElementById(`scene-atmosphere-${kind}-texture`);
            const browse = document.getElementById(`scene-atmosphere-${kind}-browse`);
            const clear = document.getElementById(`scene-atmosphere-${kind}-clear`);
            if (input) input.onchange = () => applyCelestialTexturePath(kind, input.value);
            if (clear) clear.onclick = () => applyCelestialTexturePath(kind, '');
            if (!browse) return;
            const canUsePicker = typeof options.showPicker === 'function' || typeof windowRef.showPicker === 'function';
            if (!canUsePicker) {
                browse.disabled = true;
                browse.title = 'Picker unavailable';
                return;
            }
            browse.onclick = () => {
                const texturesRoot = getTexturesRoot();
                if (!texturesRoot) {
                    browse.disabled = true;
                    browse.title = 'Open a project before selecting a texture';
                    return;
                }
                let startPath = texturesRoot;
                if (input && input.value) {
                    const candidate = toAbsolutePath(normalizePath(input.value).trim());
                    if (isPathInsideRoot(candidate, texturesRoot)) startPath = candidate;
                }
                const extensions = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'];
                showPicker(`Select ${label} Texture`, startPath, (pickedPath) => {
                    if (pickedPath) applyCelestialTexturePath(kind, pickedPath);
                }, extensions, { rootPath: texturesRoot, rootLabel: 'Textures' });
            };
        };
        bindCelestialTexturePicker('sun', 'Sun');
        bindCelestialTexturePicker('moon', 'Moon');

        const gravInput = document.getElementById('scene-gravity');
        if (gravInput) {
            gravInput.onchange = () => {
                const value = parseFloat(gravInput.value);
                if (!Number.isNaN(value) && engine) {
                    engine.setGravity(value);
                    markSceneDirty();
                }
            };
        }

        const ambientModeInput = document.getElementById('scene-ambient-mode');
        if (ambientModeInput) {
            ambientModeInput.onchange = () => {
                const useHemisphere = ambientModeInput.value === 'hemisphere';
                document.getElementById('scene-ambient-solid-controls').style.display = useHemisphere ? 'none' : 'block';
                document.getElementById('scene-ambient-hemisphere-controls').style.display = useHemisphere ? 'block' : 'none';
                engine?.setSceneAmbientSettings({ mode: ambientModeInput.value });
                markSceneDirty();
            };
        }

        for (const [id, key] of [
            ['scene-ambient-sky-color', 'skyColor'],
            ['scene-ambient-ground-color', 'groundColor']
        ]) {
            const input = document.getElementById(id);
            if (!input) continue;
            input.oninput = () => {
                engine?.setSceneAmbientSettings({ [key]: input.value });
                markSceneDirty();
            };
        }

        for (const [axis, key] of [['x', 'tiltX'], ['z', 'tiltZ']]) {
            const input = document.getElementById(`scene-ambient-tilt-${axis}`);
            const value = document.getElementById(`scene-ambient-tilt-${axis}-value`);
            if (!input) continue;
            input.oninput = () => {
                const angle = Number(input.value);
                if (value) value.textContent = `${angle}°`;
                engine?.setSceneAmbientSettings({ [key]: angle });
                markSceneDirty();
            };
        }

        const ambientColorInput = document.getElementById('scene-ambient-color');
        if (ambientColorInput) {
            ambientColorInput.oninput = (event) => {
                if (engine) {
                    engine.setAmbientLight(undefined, event.target.value);
                    markSceneDirty();
                }
            };
        }

        const ambientIntensityInput = document.getElementById('scene-ambient-intensity');
        if (ambientIntensityInput) {
            ambientIntensityInput.oninput = (event) => {
                if (engine) {
                    engine.setAmbientLight(parseFloat(event.target.value), undefined);
                    markSceneDirty();
                }
            };
        }

        const lightingEnabledInput = document.getElementById('scene-lighting-enabled');
        if (lightingEnabledInput) {
            lightingEnabledInput.onchange = (event) => {
                if (engine) {
                    engine.setLightingEnabled(event.target.checked);
                    markSceneDirty();
                }
            };
        }

        const applySceneMistSettings = (patch) => {
            if (!engine || !engine.setSceneMistSettings) return;
            engine.setSceneMistSettings(patch);
            const mistOptions = document.getElementById('scene-mist-options');
            if (mistOptions && patch.enabled !== undefined) {
                mistOptions.style.display = patch.enabled ? 'block' : 'none';
            }
            markSceneDirty();
        };

        const sceneMistEnabledInput = document.getElementById('scene-mist-enabled');
        if (sceneMistEnabledInput) {
            sceneMistEnabledInput.onchange = (event) => applySceneMistSettings({ enabled: event.target.checked });
        }

        const sceneMistFalloffInput = document.getElementById('scene-mist-falloff');
        if (sceneMistFalloffInput) {
            sceneMistFalloffInput.onchange = (event) => applySceneMistSettings({ falloff: event.target.value });
        }

        const sceneMistStartInput = document.getElementById('scene-mist-start');
        if (sceneMistStartInput) {
            sceneMistStartInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneMistSettings({ start: value });
            };
        }

        const sceneMistDepthInput = document.getElementById('scene-mist-depth');
        if (sceneMistDepthInput) {
            sceneMistDepthInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneMistSettings({ depth: value });
            };
        }

        const sceneMistMinIntensityInput = document.getElementById('scene-mist-min-intensity');
        if (sceneMistMinIntensityInput) {
            sceneMistMinIntensityInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneMistSettings({ minimumIntensity: value });
            };
        }

        const buildDefaultPostProcessEntry = (effect = 'ambient occlusion') => {
            if (engine && typeof engine.createDefaultScenePostProcessEntry === 'function') {
                return engine.createDefaultScenePostProcessEntry(effect);
            }
            return { effect, enabled: true };
        };

        const getScenePostProcessStack = () => {
            if (!engine || typeof engine.getScenePostProcessStack !== 'function') return [];
            const stack = engine.getScenePostProcessStack();
            return Array.isArray(stack) ? stack : [];
        };

        const applyScenePostProcessStack = (nextStack, rerenderInspector = false) => {
            if (!engine || typeof engine.setScenePostProcessStack !== 'function') return;
            engine.setScenePostProcessStack(Array.isArray(nextStack) ? nextStack : []);
            markSceneDirty();
            if (rerenderInspector) refreshInspector();
        };

        const postProcessAddButton = document.getElementById('scene-pp-add');
        if (postProcessAddButton) {
            postProcessAddButton.onclick = () => {
                const stack = getScenePostProcessStack();
                stack.push(buildDefaultPostProcessEntry('ambient occlusion'));
                applyScenePostProcessStack(stack, true);
            };
        }

        const postProcessRemoveButtons = document.querySelectorAll('.scene-pp-remove');
        postProcessRemoveButtons.forEach((button) => {
            button.onclick = () => {
                const index = parseInt(button.dataset.ppIndex, 10);
                if (Number.isNaN(index)) return;
                const stack = getScenePostProcessStack();
                if (index < 0 || index >= stack.length) return;
                stack.splice(index, 1);
                applyScenePostProcessStack(stack, true);
            };
        });

        const appendPostProcessMaterialSelector = (index, field, materialSelector) => {
            const selector = String(materialSelector || '').trim();
            if (!selector) return;
            const stack = getScenePostProcessStack();
            if (index < 0 || index >= stack.length) return;
            const entry = { ...stack[index] };
            const raw = String(entry[field] || '').trim();
            const names = raw
                ? raw.split(/[\n,;]+/).map((name) => name.trim()).filter(Boolean)
                : [];
            if (!names.some((name) => String(name).toLowerCase() === selector.toLowerCase())) {
                names.push(selector);
            }
            entry[field] = names.join(', ');
            stack[index] = entry;
            applyScenePostProcessStack(stack, true);
        };

        const resolveMaterialSelectorFromAsset = async (pickedPath) => {
            const normalizedPath = normalizePath(pickedPath).trim();
            const basename = normalizedPath.split('/').pop() || normalizedPath;
            const fallbackName = basename.replace(/\.mat$/i, '') || 'Material';
            try {
                const fetchImpl = typeof windowRef.fetch === 'function'
                    ? windowRef.fetch.bind(windowRef)
                    : globalThis.fetch;
                if (typeof fetchImpl !== 'function') return fallbackName;
                const response = await fetchImpl(`/fs/read?path=${encodeURIComponent(normalizedPath)}`);
                if (!response.ok) return fallbackName;
                const json = await response.json();
                const name = String(json && json.name ? json.name : fallbackName).trim() || fallbackName;
                const uuid = String(json && json.uuid ? json.uuid : '').trim();
                return uuid ? `${name} [uuid:${uuid}]` : name;
            } catch (_error) {
                return fallbackName;
            }
        };

        const postProcessBrowseButtons = document.querySelectorAll('.scene-pp-browse');
        postProcessBrowseButtons.forEach((button) => {
            button.onclick = () => {
                const index = parseInt(button.dataset.ppIndex, 10);
                const field = String(button.dataset.ppField || '');
                const pickerKind = String(button.dataset.ppPicker || '').toLowerCase();
                if (Number.isNaN(index) || !field) return;

                const stack = getScenePostProcessStack();
                if (index < 0 || index >= stack.length) return;

                if (pickerKind === 'material') {
                    const projectRoot = normalizePath(getProjectRoot()).replace(/\/+$/, '');
                    const materialsRoot = projectRoot ? `${projectRoot}/materials` : 'C:/';
                    showPicker('Select Material (.mat)', materialsRoot, async (pickedPath) => {
                        if (!pickedPath) return;
                        const selector = await resolveMaterialSelectorFromAsset(pickedPath);
                        appendPostProcessMaterialSelector(index, field, selector);
                    }, ['.mat'], projectRoot ? {
                        rootPath: materialsRoot,
                        rootLabel: 'Materials',
                        confirmLabel: 'Select Material'
                    } : null);
                    return;
                }

                const currentPath = String(stack[index][field] || '').trim();
                let startPath = getProjectRoot() || 'C:/';
                if (currentPath) {
                    const normalizedCurrentPath = normalizePath(currentPath);
                    const isAbsolute = /^[A-Za-z]:\//.test(normalizedCurrentPath) || normalizedCurrentPath.startsWith('//');
                    if (isAbsolute) {
                        startPath = normalizedCurrentPath;
                    } else if (engine && typeof engine.absolutizePath === 'function') {
                        startPath = normalizePath(engine.absolutizePath(normalizedCurrentPath));
                    }
                }

                const allowedExtensions = pickerKind === 'vertex'
                    ? ['.vert', '.vs', '.glsl', '.txt']
                    : ['.frag', '.fs', '.glsl', '.txt'];
                showPicker('Select Shader File', startPath, (pickedPath) => {
                    if (!pickedPath) return;
                    const normalized = normalizePath(pickedPath).trim();
                    const relativized = normalized ? relativizePath(normalized) : '';
                    stack[index][field] = normalizePath(relativized || normalized);
                    applyScenePostProcessStack(stack, true);
                }, allowedExtensions);
            };
        });

        const resolveMaterialIndexFromHit = (hit, meshNode) => {
            if (hit && hit.face && Number.isInteger(hit.face.materialIndex)) {
                return Math.max(0, hit.face.materialIndex);
            }
            if (!hit || !Number.isInteger(hit.faceIndex) || !meshNode || !meshNode.geometry || !Array.isArray(meshNode.geometry.groups)) {
                return 0;
            }
            const indexStart = hit.faceIndex * 3;
            const group = meshNode.geometry.groups.find((entry) => {
                const start = Number(entry && entry.start);
                const count = Number(entry && entry.count);
                if (!Number.isFinite(start) || !Number.isFinite(count)) return false;
                return indexStart >= start && indexStart < (start + count);
            });
            if (group && Number.isInteger(group.materialIndex)) return Math.max(0, group.materialIndex);
            return 0;
        };

        const resolveMaterialSelectorFromHit = (hit) => {
            const meshNode = hit && hit.object && hit.object.isMesh ? hit.object : null;
            if (!meshNode || !meshNode.material) return '';
            let material = null;
            if (Array.isArray(meshNode.material)) {
                const materials = meshNode.material;
                if (!materials.length) return '';
                const matIndex = Math.min(
                    Math.max(resolveMaterialIndexFromHit(hit, meshNode), 0),
                    Math.max(0, materials.length - 1)
                );
                material = materials[matIndex] || null;
            } else {
                material = meshNode.material;
            }
            if (!material) return '';
            const name = String(material.name || 'Material').trim() || 'Material';
            return name;
        };

        const pickMaterialNameFromViewport = (onPicked) => {
            const activeEngine = getEngine();
            if (!activeEngine || !activeEngine.scene || !activeEngine.camera) return;

            const viewportContainer = document.getElementById('panel-viewport-container')
                || (activeEngine.canvas ? activeEngine.canvas.parentElement : null);
            if (!viewportContainer) return;

            let active = true;
            const previousCursor = viewportContainer.style.cursor;
            viewportContainer.style.cursor = 'crosshair';

            const cleanup = () => {
                if (!active) return;
                active = false;
                viewportContainer.style.cursor = previousCursor || '';
                windowRef.removeEventListener('pointerdown', handlePointerDown, true);
                windowRef.removeEventListener('keydown', handleKeyDown, true);
            };

            const handleKeyDown = (event) => {
                if (!active) return;
                if (event.key === 'Escape') {
                    cleanup();
                }
            };

            const handlePointerDown = (event) => {
                if (!active) return;
                const rect = viewportContainer.getBoundingClientRect();
                const insideViewport = event.clientX >= rect.left
                    && event.clientX <= rect.right
                    && event.clientY >= rect.top
                    && event.clientY <= rect.bottom;
                if (!insideViewport) return;

                event.preventDefault();
                event.stopPropagation();

                const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
                const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
                const raycaster = new THREERef.Raycaster();
                raycaster.setFromCamera({ x, y }, activeEngine.getEditorViewportCamera?.() || activeEngine.camera);

                const hits = raycaster.intersectObject(activeEngine.scene, true);
                for (let i = 0; i < hits.length; i += 1) {
                    const hit = hits[i];
                    const meshNode = hit && hit.object && hit.object.isMesh ? hit.object : null;
                    if (!meshNode || !meshNode.material) continue;
                    if (meshNode.userData && (meshNode.userData.isHelper || meshNode.userData._sceneSystemVisual === true)) continue;
                    const materialSelector = resolveMaterialSelectorFromHit(hit);
                    if (!materialSelector) continue;
                    cleanup();
                    onPicked(materialSelector);
                    return;
                }
            };

            windowRef.addEventListener('pointerdown', handlePointerDown, true);
            windowRef.addEventListener('keydown', handleKeyDown, true);
        };

        const postProcessEyedropButtons = document.querySelectorAll('.scene-pp-eyedrop');
        postProcessEyedropButtons.forEach((button) => {
            button.onclick = () => {
                const index = parseInt(button.dataset.ppIndex, 10);
                const field = String(button.dataset.ppField || '');
                if (Number.isNaN(index) || !field) return;

                pickMaterialNameFromViewport((materialSelector) => {
                    appendPostProcessMaterialSelector(index, field, materialSelector);
                });
            };
        });

        const postProcessFieldTypeMap = new Map();
        postProcessDefinitions.forEach((definition) => {
            if (!definition || !Array.isArray(definition.fields)) return;
            definition.fields.forEach((field) => {
                if (!field || !field.key) return;
                postProcessFieldTypeMap.set(String(field.key), String(field.type || 'text').toLowerCase());
            });
        });

        const handlePostProcessFieldUpdate = (target, rerenderOnChange = false) => {
            if (!target || !target.dataset) return;
            const field = String(target.dataset.ppField || '');
            const index = parseInt(target.dataset.ppIndex, 10);
            if (!field || Number.isNaN(index)) return;

            const stack = getScenePostProcessStack();
            if (index < 0 || index >= stack.length) return;
            const entry = { ...stack[index] };

            if (field === 'effect') {
                const nextEffect = String(target.value || '').toLowerCase().trim();
                const normalizedEffect = nextEffect || 'ambient occlusion';
                const nextEntry = buildDefaultPostProcessEntry(normalizedEffect);
                nextEntry.enabled = entry.enabled !== false;
                stack[index] = nextEntry;
                applyScenePostProcessStack(stack, true);
                return;
            }

            if (field === 'enabled') {
                entry.enabled = !!target.checked;
            } else if (postProcessFieldTypeMap.get(field) === 'number' || postProcessFieldTypeMap.get(field) === 'slider') {
                const value = parseFloat(target.value);
                if (!Number.isFinite(value)) return;
                if (postProcessFieldTypeMap.get(field) === 'slider') {
                    const min = Number(target.min);
                    const max = Number(target.max);
                    entry[field] = Math.min(max, Math.max(min, value));
                    target.closest('div')?.querySelectorAll('.scene-pp-field').forEach((control) => {
                        if (control !== target) control.value = String(entry[field]);
                    });
                } else {
                    entry[field] = value;
                }
            } else if (postProcessFieldTypeMap.get(field) === 'color') {
                entry[field] = String(target.value || '');
            } else if (postProcessFieldTypeMap.get(field) === 'checkbox' || postProcessFieldTypeMap.get(field) === 'boolean') {
                entry[field] = !!target.checked;
            } else {
                entry[field] = String(target.value || '');
            }

            stack[index] = entry;
            applyScenePostProcessStack(stack, rerenderOnChange);
        };

        const postProcessFields = document.querySelectorAll('.scene-pp-field');
        postProcessFields.forEach((fieldEl) => {
            const tag = String(fieldEl.tagName || '').toLowerCase();
            const type = String(fieldEl.type || '').toLowerCase();
            const shouldRerender = String(fieldEl.dataset.ppField || '') === 'effect';

            if (tag === 'textarea') {
                fieldEl.addEventListener('input', (event) => handlePostProcessFieldUpdate(event.target, shouldRerender));
                return;
            }

            if (type === 'number' || type === 'range' || type === 'color') {
                fieldEl.addEventListener('input', (event) => handlePostProcessFieldUpdate(event.target, shouldRerender));
            }
            fieldEl.addEventListener('change', (event) => handlePostProcessFieldUpdate(event.target, shouldRerender));
        });
    }

    const controller = {
        buildSceneInspectorContent,
        bindSceneInspectorControls,
        installGlobals() {
            windowRef.buildSceneInspectorContent = buildSceneInspectorContent;
            windowRef.bindSceneInspectorControls = bindSceneInspectorControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__sceneInspectorController = controller;
    setEditorContextValue('sceneInspectorController', controller);
    return controller;
}
