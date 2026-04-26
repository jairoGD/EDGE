import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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

    function markSceneDirty() {
        if (typeof options.markSceneDirty === 'function') options.markSceneDirty();
    }

    function refreshInspector() {
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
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
        const backgroundMode = ['solid', 'gradient', 'panorama'].includes(String(background.mode || '').toLowerCase())
            ? String(background.mode || '').toLowerCase()
            : 'solid';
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
        const postProcessStack = (engine && typeof engine.getScenePostProcessStack === 'function')
            ? engine.getScenePostProcessStack()
            : [];
        const postProcessEffectOptions = [
            { value: 'ambient occlusion', label: 'Ambient Occlusion' },
            { value: 'vinheta', label: 'Vinheta' },
            { value: 'bloom', label: 'Bloom' },
            { value: 'outline', label: 'Outline' },
            { value: 'monochrome', label: 'Monochrome' },
            { value: 'solid color', label: 'Solid Color' },
            { value: 'invert color', label: 'Invert Color' }
        ];
        const escapeInspectorHtml = (value) => String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        const formatPPNumber = (value, fallback, decimals = 2) => {
            const n = Number(value);
            return Number.isFinite(n) ? n.toFixed(decimals) : Number(fallback).toFixed(decimals);
        };
        const buildPostProcessFields = (entry, index) => {
            if (!entry || !entry.effect) return '';

            const inputStyle = 'width:100%; padding:4px 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 11px;';
            const row = (label, html) => `
                <div style="display:grid; grid-template-columns: 106px minmax(0, 1fr); gap:8px; align-items:center; margin-bottom:6px;">
                    <label style="font-size:11px; color:var(--editor-text-soft);">${label}</label>
                    ${html}
                </div>
            `;

            switch (String(entry.effect || '').toLowerCase()) {
                case 'ambient occlusion':
                    return `
                        ${row('AO Radius', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="aoRadius" value="${formatPPNumber(entry.aoRadius, 4.0, 2)}" min="0.1" max="32" step="0.1" style="${inputStyle}">`)}
                        ${row('AO Intensity', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="aoIntensity" value="${formatPPNumber(entry.aoIntensity, 1.0, 2)}" min="0" max="5" step="0.05" style="${inputStyle}">`)}
                        ${row('AO Falloff', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="aoDistanceFalloff" value="${formatPPNumber(entry.aoDistanceFalloff, 1.0, 2)}" min="0.01" max="10" step="0.05" style="${inputStyle}">`)}
                    `;
                case 'vinheta':
                    return `
                        ${row('Offset', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="vignetteOffset" value="${formatPPNumber(entry.vignetteOffset, 1.2, 2)}" min="0.1" max="4" step="0.05" style="${inputStyle}">`)}
                        ${row('Darkness', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="vignetteDarkness" value="${formatPPNumber(entry.vignetteDarkness, 1.2, 2)}" min="0" max="3" step="0.05" style="${inputStyle}">`)}
                    `;
                case 'bloom':
                    return `
                        ${row('Strength', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="bloomStrength" value="${formatPPNumber(entry.bloomStrength, 1.2, 2)}" min="0" max="5" step="0.05" style="${inputStyle}">`)}
                        ${row('Radius', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="bloomRadius" value="${formatPPNumber(entry.bloomRadius, 0.2, 2)}" min="0" max="1" step="0.01" style="${inputStyle}">`)}
                        ${row('Threshold', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="bloomThreshold" value="${formatPPNumber(entry.bloomThreshold, 0.85, 2)}" min="0" max="1" step="0.01" style="${inputStyle}">`)}
                    `;
                case 'outline':
                    return `
                        ${row('Color', `<input type="color" class="scene-pp-field" data-pp-index="${index}" data-pp-field="outlineColor" value="${toColorHex(entry.outlineColor, '#ffffff')}" style="width:100%; height:24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">`)}
                        ${row('Strength', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="outlineStrength" value="${formatPPNumber(entry.outlineStrength, 3.0, 2)}" min="0" max="20" step="0.1" style="${inputStyle}">`)}
                        ${row('Thickness', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="outlineThickness" value="${formatPPNumber(entry.outlineThickness, 1.0, 2)}" min="0" max="8" step="0.1" style="${inputStyle}">`)}
                        ${row('Pulse Speed', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="outlinePulseSpeed" value="${formatPPNumber(entry.outlinePulseSpeed, 0.0, 2)}" min="0" max="10" step="0.1" style="${inputStyle}">`)}
                        <div style="display:grid; grid-template-columns: 106px minmax(0, 1fr); gap:8px; align-items:start;">
                            <label style="font-size:11px; color:var(--editor-text-soft); margin-top:4px;">Object Names</label>
                            <textarea class="scene-pp-field" data-pp-index="${index}" data-pp-field="outlineObjects" rows="2" style="${inputStyle} resize:vertical; min-height:44px;" placeholder="Player, Enemy01">${escapeInspectorHtml(entry.outlineObjects || '')}</textarea>
                        </div>
                    `;
                case 'monochrome':
                    return `
                        ${row('Strength', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="monochromeStrength" value="${formatPPNumber(entry.monochromeStrength, 1.0, 2)}" min="0" max="1" step="0.01" style="${inputStyle}">`)}
                    `;
                case 'solid color':
                    return `
                        ${row('Color', `<input type="color" class="scene-pp-field" data-pp-index="${index}" data-pp-field="solidColor" value="${toColorHex(entry.solidColor, '#ff8800')}" style="width:100%; height:24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">`)}
                        ${row('Opacity', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="solidOpacity" value="${formatPPNumber(entry.solidOpacity, 0.3, 2)}" min="0" max="1" step="0.01" style="${inputStyle}">`)}
                    `;
                case 'invert color':
                    return `
                        ${row('Strength', `<input type="number" class="scene-pp-field" data-pp-index="${index}" data-pp-field="invertStrength" value="${formatPPNumber(entry.invertStrength, 1.0, 2)}" min="0" max="1" step="0.01" style="${inputStyle}">`)}
                    `;
                default:
                    return '';
            }
        };
        const postProcessRows = postProcessStack.length > 0
            ? postProcessStack.map((entry, index) => `
                <div style="border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent); padding:8px; margin-bottom:8px;" data-pp-index="${index}">
                    <div style="display:flex; align-items:center; gap:6px; margin-bottom:8px;">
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
                <div style="font-size:10px; color:var(--editor-text-muted); margin-top:6px;">Filters are applied in list order (top to bottom).</div>
            </div>
        `;

        const generalContent = `
            <div style="padding: 0;">
                ${extraNotice || ''}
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
                <div style="margin-bottom: 8px; border-top: 1px solid var(--editor-border-strong); padding-top: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ambient Color:</label>
                    <input type="color" id="scene-ambient-color" value="#${engine ? new THREERef.Color(engine.ambientColor).getHexString() : 'ffffff'}"
                           style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Ambient Intensity:</label>
                    <input type="range" id="scene-ambient-intensity" min="0" max="2" step="0.05" value="${engine ? engine.ambientIntensity : 0.5}"
                           style="width: 100%;">
                </div>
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
                <button class="gc-btn-small" style="padding: 6px 8px; width: 100%; font-size: 11px; margin-top: 10px; background: var(--editor-success); color: var(--editor-surface-1);"
                        onclick="window.saveProject()">
                    Save Scene Assets
                </button>
            </div>
        `;
        const backgroundContent = `
            <div style="padding: 0;">
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Mode:</label>
                    <select id="scene-bg-mode" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        <option value="solid" ${backgroundMode === 'solid' ? 'selected' : ''}>Solid Color</option>
                        <option value="gradient" ${backgroundMode === 'gradient' ? 'selected' : ''}>Gradient</option>
                        <option value="panorama" ${backgroundMode === 'panorama' ? 'selected' : ''}>Panoramic Texture</option>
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
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Panoramic Texture:</label>
                    <div style="display: flex; gap: 6px;">
                        <input type="text" id="scene-bg-panorama-path" value="${background.panoramicTexturePath ? String(background.panoramicTexturePath).replace(/"/g, '&quot;') : ''}" placeholder="textures/sky/panorama.jpg"
                               style="flex: 1; min-width: 0; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        <button type="button" id="scene-bg-panorama-browse" class="gc-btn-small" style="padding: 2px 8px; font-size: 10px; white-space: nowrap;">Browse...</button>
                        <button type="button" id="scene-bg-panorama-clear" class="gc-btn-small" style="padding: 2px 8px; font-size: 10px; white-space: nowrap;">Clear</button>
                    </div>
                    <div style="font-size: 10px; color: #666; margin-top: 5px;">Use equirectangular image formats like PNG/JPG/WebP.</div>
                </div>
            </div>
        `;
        const sunLightContent = `
            <div style="padding: 0;">
                <div style="margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Enabled</label>
                    <input type="checkbox" id="scene-sun-enabled" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.enabled !== false ? 'checked' : ''}>
                </div>
                <div style="margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Cast Shadows</label>
                    <input type="checkbox" id="scene-sun-cast-shadow" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.castShadow === true ? 'checked' : ''}>
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Sun Color:</label>
                    <input type="color" id="scene-sun-color" value="#${engine && engine.sceneDirectionalLight ? new THREERef.Color(engine.sceneDirectionalLight.color).getHexString() : 'ffffff'}"
                           style="width: 100%; height: 24px; border: 1px solid var(--editor-border-strong); border-radius: 3px; background: var(--editor-surface-1); cursor: pointer;">
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Sun Intensity:</label>
                    <input type="range" id="scene-sun-intensity" min="0" max="5" step="0.05" value="${engine && engine.sceneDirectionalLight ? engine.sceneDirectionalLight.intensity : 1.0}" style="width: 100%;">
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Sun Rotation:</label>
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;">
                        <input type="number" id="scene-sun-rot-x" value="${engine && engine.sceneDirectionalLight ? THREERef.MathUtils.radToDeg(engine.sceneDirectionalLight.mesh.rotation.x).toFixed(1) : '-45.0'}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;" placeholder="X">
                        <input type="number" id="scene-sun-rot-y" value="${engine && engine.sceneDirectionalLight ? THREERef.MathUtils.radToDeg(engine.sceneDirectionalLight.mesh.rotation.y).toFixed(1) : '45.0'}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;" placeholder="Y">
                        <input type="number" id="scene-sun-rot-z" value="${engine && engine.sceneDirectionalLight ? THREERef.MathUtils.radToDeg(engine.sceneDirectionalLight.mesh.rotation.z).toFixed(1) : '0.0'}" step="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;" placeholder="Z">
                    </div>
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Shadow Distance:</label>
                    <input type="number" id="scene-sun-shadow-distance" value="${engine && engine.sceneDirectionalLight ? engine.sceneDirectionalLight.shadowDistance : 120}" step="1" min="1" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Shadow Resolution:</label>
                    <select id="scene-sun-shadow-resolution" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                        <option value="512" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowResolution === 512 ? 'selected' : ''}>512</option>
                        <option value="1024" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowResolution === 1024 ? 'selected' : ''}>1024</option>
                        <option value="2048" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowResolution === 2048 ? 'selected' : ''}>2048</option>
                        <option value="4096" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowResolution === 4096 ? 'selected' : ''}>4096</option>
                    </select>
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Shadow Bias:</label>
                    <input type="number" id="scene-sun-shadow-bias" value="${engine && engine.sceneDirectionalLight ? (engine.sceneDirectionalLight.shadowBias || 0).toFixed(5) : '-0.00010'}" step="0.00001" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                </div>
                <div style="margin-bottom: 8px;">
                    <label style="color: var(--editor-text-soft); font-size: 11px; display: block; margin-bottom: 4px;">Shadow Smoothness:</label>
                    <input type="number" id="scene-sun-shadow-radius" value="${engine && engine.sceneDirectionalLight ? (engine.sceneDirectionalLight.shadowRadius || 0).toFixed(2) : '1.00'}" step="0.1" min="0" style="width: 100%; padding: 6px; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid var(--editor-border-strong); border-radius: 3px; font-size: 12px;">
                </div>
                <div style="margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Static Cache</label>
                    <input type="checkbox" id="scene-sun-shadow-cache" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowStaticCache !== false ? 'checked' : ''}>
                </div>
                <div style="margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
                    <label style="color: var(--editor-text-soft); font-size: 11px;">Caster Culling</label>
                    <input type="checkbox" id="scene-sun-shadow-cull" ${engine && engine.sceneDirectionalLight && engine.sceneDirectionalLight.shadowCasterCulling !== false ? 'checked' : ''}>
                </div>
            </div>
        `;

        return createInspectorSection('General', generalContent, 'sceneGeneral')
            + createInspectorSection('3D View Background', backgroundContent, 'sceneViewBackground')
            + createInspectorSection('Sun Light', sunLightContent, 'sceneSunLight')
            + createInspectorSection('Pos Process', postProcessContent, 'scenePostProcess');
    }

    function bindSceneInspectorControls(scenePathOverride = null) {
        const scenePath = scenePathOverride || getCurrentScenePath() || null;
        const cameras = getCamerasInScene();
        const engine = getEngine();
        const dropdown = document.getElementById('scene-initial-camera-select');

        if (dropdown) {
            dropdown.innerHTML = '<option value="">-- None --</option>';
            cameras.forEach((cam) => {
                const option = document.createElement('option');
                option.value = cam.name;
                option.textContent = cam.name;
                dropdown.appendChild(option);
            });
            dropdown.value = getCurrentSceneInitialCamera() || '';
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

        const sceneBgModeInput = document.getElementById('scene-bg-mode');
        const sceneBgSolidOptions = document.getElementById('scene-bg-solid-options');
        const sceneBgGradientOptions = document.getElementById('scene-bg-gradient-options');
        const sceneBgPanoramaOptions = document.getElementById('scene-bg-panorama-options');
        const sceneBgSolidColorInput = document.getElementById('scene-bg-solid-color');
        const sceneBgGradientTopInput = document.getElementById('scene-bg-gradient-top');
        const sceneBgGradientBottomInput = document.getElementById('scene-bg-gradient-bottom');
        const sceneBgGradientFixedInput = document.getElementById('scene-bg-gradient-fixed');
        const sceneBgGradientSharpnessInput = document.getElementById('scene-bg-gradient-sharpness');
        const sceneBgGradientSharpnessValue = document.getElementById('scene-bg-gradient-sharpness-value');
        const sceneBgPanoramaPathInput = document.getElementById('scene-bg-panorama-path');
        const sceneBgPanoramaBrowseBtn = document.getElementById('scene-bg-panorama-browse');
        const sceneBgPanoramaClearBtn = document.getElementById('scene-bg-panorama-clear');

        const updateSceneBackgroundOptionsVisibility = (mode) => {
            const normalizedMode = String(mode || 'solid').toLowerCase();
            if (sceneBgSolidOptions) sceneBgSolidOptions.style.display = normalizedMode === 'solid' ? 'block' : 'none';
            if (sceneBgGradientOptions) sceneBgGradientOptions.style.display = normalizedMode === 'gradient' ? 'block' : 'none';
            if (sceneBgPanoramaOptions) sceneBgPanoramaOptions.style.display = normalizedMode === 'panorama' ? 'block' : 'none';
        };

        const getSceneBackgroundMode = () => (sceneBgModeInput ? sceneBgModeInput.value : 'solid');

        const applyPanoramaPath = (rawPath, forcePanoramaMode = false) => {
            const normalized = normalizePath(rawPath).trim();
            const relativized = normalized ? relativizePath(normalized) : '';
            const finalPath = normalized ? normalizePath(relativized || normalized) : '';
            if (sceneBgPanoramaPathInput) sceneBgPanoramaPathInput.value = finalPath;

            const patch = { panoramicTexturePath: finalPath };
            if (forcePanoramaMode || getSceneBackgroundMode() === 'panorama') {
                patch.mode = 'panorama';
                if (sceneBgModeInput) sceneBgModeInput.value = 'panorama';
                updateSceneBackgroundOptionsVisibility('panorama');
            }
            applySceneBackgroundSettings(patch);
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

        if (sceneBgPanoramaPathInput) {
            sceneBgPanoramaPathInput.onchange = () => {
                const typedPath = sceneBgPanoramaPathInput.value || '';
                const shouldForceMode = String(typedPath).trim().length > 0;
                applyPanoramaPath(typedPath, shouldForceMode);
            };
        }

        if (sceneBgPanoramaBrowseBtn) {
            const canUsePicker = typeof options.showPicker === 'function' || typeof windowRef.showPicker === 'function';
            if (!canUsePicker) {
                sceneBgPanoramaBrowseBtn.disabled = true;
                sceneBgPanoramaBrowseBtn.title = 'Picker unavailable';
            } else {
                sceneBgPanoramaBrowseBtn.onclick = () => {
                    let startPath = getProjectRoot() || 'C:/';
                    if (sceneBgPanoramaPathInput && sceneBgPanoramaPathInput.value) {
                        const currentPath = normalizePath(sceneBgPanoramaPathInput.value).trim();
                        if (currentPath) {
                            const isAbsolute = /^[A-Za-z]:\//.test(currentPath) || currentPath.startsWith('//');
                            if (isAbsolute) startPath = currentPath;
                            else if (engine && typeof engine.absolutizePath === 'function') {
                                startPath = normalizePath(engine.absolutizePath(currentPath));
                            }
                        }
                    }

                    const allowedExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tga'];
                    showPicker('Select Panoramic Texture', startPath, (pickedPath) => {
                        if (!pickedPath) return;
                        applyPanoramaPath(pickedPath, true);
                    }, allowedExtensions);
                };
            }
        }

        if (sceneBgPanoramaClearBtn) {
            sceneBgPanoramaClearBtn.onclick = () => {
                applyPanoramaPath('', false);
            };
        }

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

        const applySceneSunSettings = (patch) => {
            if (!engine || !engine.setSceneDirectionalLightSettings) return;
            engine.setSceneDirectionalLightSettings(patch);
            markSceneDirty();
        };

        const sceneSunEnabledInput = document.getElementById('scene-sun-enabled');
        if (sceneSunEnabledInput) {
            sceneSunEnabledInput.onchange = (event) => applySceneSunSettings({ enabled: event.target.checked });
        }

        const sceneSunCastShadowInput = document.getElementById('scene-sun-cast-shadow');
        if (sceneSunCastShadowInput) {
            sceneSunCastShadowInput.onchange = (event) => applySceneSunSettings({ castShadow: event.target.checked });
        }

        const sceneSunColorInput = document.getElementById('scene-sun-color');
        if (sceneSunColorInput) {
            sceneSunColorInput.oninput = (event) => applySceneSunSettings({ color: parseInt(event.target.value.replace('#', '0x'), 16) });
        }

        const sceneSunIntensityInput = document.getElementById('scene-sun-intensity');
        if (sceneSunIntensityInput) {
            sceneSunIntensityInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneSunSettings({ intensity: value });
            };
        }

        const sceneSunRotationInputs = [
            document.getElementById('scene-sun-rot-x'),
            document.getElementById('scene-sun-rot-y'),
            document.getElementById('scene-sun-rot-z')
        ];
        const applySceneSunRotation = () => {
            const x = parseFloat(sceneSunRotationInputs[0] && sceneSunRotationInputs[0].value);
            const y = parseFloat(sceneSunRotationInputs[1] && sceneSunRotationInputs[1].value);
            const z = parseFloat(sceneSunRotationInputs[2] && sceneSunRotationInputs[2].value);
            if ([x, y, z].some((value) => Number.isNaN(value))) return;
            applySceneSunSettings({
                rotation: {
                    x: THREERef.MathUtils.degToRad(x),
                    y: THREERef.MathUtils.degToRad(y),
                    z: THREERef.MathUtils.degToRad(z)
                }
            });
        };
        sceneSunRotationInputs.forEach((input) => {
            if (input) input.oninput = applySceneSunRotation;
        });

        const sceneSunShadowDistanceInput = document.getElementById('scene-sun-shadow-distance');
        if (sceneSunShadowDistanceInput) {
            sceneSunShadowDistanceInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneSunSettings({ shadowDistance: value });
            };
        }

        const sceneSunShadowResolutionInput = document.getElementById('scene-sun-shadow-resolution');
        if (sceneSunShadowResolutionInput) {
            sceneSunShadowResolutionInput.onchange = (event) => {
                const value = parseInt(event.target.value, 10);
                if (!Number.isNaN(value)) applySceneSunSettings({ shadowResolution: value });
            };
        }

        const sceneSunShadowBiasInput = document.getElementById('scene-sun-shadow-bias');
        if (sceneSunShadowBiasInput) {
            sceneSunShadowBiasInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneSunSettings({ shadowBias: value });
            };
        }

        const sceneSunShadowRadiusInput = document.getElementById('scene-sun-shadow-radius');
        if (sceneSunShadowRadiusInput) {
            sceneSunShadowRadiusInput.oninput = (event) => {
                const value = parseFloat(event.target.value);
                if (!Number.isNaN(value)) applySceneSunSettings({ shadowRadius: value });
            };
        }

        const sceneSunShadowCacheInput = document.getElementById('scene-sun-shadow-cache');
        if (sceneSunShadowCacheInput) {
            sceneSunShadowCacheInput.onchange = (event) => applySceneSunSettings({ shadowStaticCache: event.target.checked });
        }

        const sceneSunShadowCullInput = document.getElementById('scene-sun-shadow-cull');
        if (sceneSunShadowCullInput) {
            sceneSunShadowCullInput.onchange = (event) => applySceneSunSettings({ shadowCasterCulling: event.target.checked });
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

        const buildDefaultPostProcessEntry = (effect = 'ambient occlusion') => ({
            effect,
            enabled: true,
            aoRadius: 4.0,
            aoIntensity: 1.0,
            aoDistanceFalloff: 1.0,
            vignetteOffset: 1.2,
            vignetteDarkness: 1.2,
            bloomStrength: 1.2,
            bloomRadius: 0.2,
            bloomThreshold: 0.85,
            outlineColor: '#ffffff',
            outlineStrength: 3.0,
            outlineThickness: 1.0,
            outlinePulseSpeed: 0.0,
            outlineObjects: '',
            monochromeStrength: 1.0,
            solidColor: '#ff8800',
            solidOpacity: 0.3,
            invertStrength: 1.0
        });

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

        const postProcessNumericFields = new Set([
            'aoRadius',
            'aoIntensity',
            'aoDistanceFalloff',
            'vignetteOffset',
            'vignetteDarkness',
            'bloomStrength',
            'bloomRadius',
            'bloomThreshold',
            'outlineStrength',
            'outlineThickness',
            'outlinePulseSpeed',
            'monochromeStrength',
            'solidOpacity',
            'invertStrength'
        ]);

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
            } else if (postProcessNumericFields.has(field)) {
                const value = parseFloat(target.value);
                if (Number.isNaN(value)) return;
                entry[field] = value;
            } else if (field === 'outlineObjects') {
                entry.outlineObjects = String(target.value || '');
            } else if (field === 'outlineColor' || field === 'solidColor') {
                entry[field] = String(target.value || '');
            } else {
                entry[field] = target.value;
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
