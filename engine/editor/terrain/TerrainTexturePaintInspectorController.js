import { MAX_TERRAIN_TEXTURE_LAYERS } from '../../core/terrain/TerrainTexturePaint.js?v=5';
import { createTerrainViewportEditingController } from './TerrainViewportEditingController.js?v=12';

const REGION_LABELS = Object.freeze({ top: 'Top / Upward', side: 'Sides', bottom: 'Bottom / Downward' });

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeMaterialName(value) {
    return String(value || 'Terrain').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Terrain';
}

function fileName(value) {
    return String(value || '').replace(/\\/g, '/').split('/').pop() || 'None';
}

function texturePreviewUrl(texturePath, engine) {
    if (!texturePath) return '';
    const absolutePath = engine?.absolutizePath ? engine.absolutizePath(texturePath) : texturePath;
    return `/fs/read?path=${encodeURIComponent(absolutePath)}`;
}

function paintSlider({ label, numberId, sliderId, value, min, max, step, decimals }) {
    return `<div class="terrain-paint-control">
        <div class="terrain-paint-control-head"><label for="${sliderId}">${label}</label>
            <input id="${numberId}" class="ins-input" type="number" value="${Number(value).toFixed(decimals)}" min="${min}" max="${max}" step="${step}">
        </div>
        <input id="${sliderId}" type="range" value="${value}" min="${min}" max="${max}" step="${step}">
    </div>`;
}

function mapPickerHtml({ label, path, layerIndex, field, region = '', compact = false }) {
    const data = `data-layer-index="${layerIndex}" data-field="${field}"${region ? ` data-region="${region}"` : ''}`;
    const canClear = field !== 'texturePath';
    return `<div class="terrain-map-picker${compact ? ' is-compact' : ''}">
        <button type="button" class="terrain-map-pick" ${data} title="Choose ${label} texture">
            <span>${label}</span><small>${escapeHtml(fileName(path))}</small>
        </button>
        <button type="button" class="terrain-map-clear" ${data} title="Clear ${label}" ${canClear && path ? '' : 'disabled'}>×</button>
    </div>`;
}

function getSubLayer(layer, region, index) {
    const source = Array.isArray(layer.subLayers) ? layer.subLayers : [];
    return source.find((entry) => entry?.region === region) || source[index] || {
        region,
        texturePath: layer.texturePath || '',
        normalPath: layer.normalPath || '',
        roughnessPath: layer.roughnessPath || ''
    };
}

function mappingSettingsHtml(settings, layerIndex, region = '') {
    const data = `data-layer-index="${layerIndex}"${region ? ` data-region="${region}"` : ''}`;
    const isTriplanar = settings.mapping !== 'uv';
    const tiling = Number(settings.tiling || 4);
    const blend = Number(settings.triplanarBlend || 1);
    return `<label class="terrain-layer-row"><span>Mapping</span><select class="ins-input terrain-paint-mapping" ${data}>
            <option value="triplanar" ${isTriplanar ? 'selected' : ''}>Triplanar</option>
            <option value="uv" ${!isTriplanar ? 'selected' : ''}>Planar UV</option>
        </select></label>
        <label class="terrain-layer-row"><span>Tiling</span><input class="ins-input terrain-paint-tiling" ${data} type="number" min="0.05" max="128" step="0.25" value="${tiling.toFixed(2)}"></label>
        ${isTriplanar || region ? `<div class="terrain-layer-blend">
            <div><span>Blend</span><input class="ins-input terrain-paint-blend-number" ${data} type="number" min="0.25" max="16" step="0.25" value="${blend.toFixed(2)}"></div>
            <input class="terrain-paint-blend-slider" ${data} type="range" min="0.25" max="16" step="0.25" value="${blend}">
        </div>` : ''}`;
}

function subLayersHtml(layer, layerIndex) {
    if (layer.mapping === 'uv' || !layer.multiTexture) return '';
    return `<div class="terrain-multi-sublayers">
        ${['top', 'side', 'bottom'].map((region, regionIndex) => {
        const subLayer = getSubLayer(layer, region, regionIndex);
        return `<div class="terrain-axis-layer">
                <div class="terrain-axis-title"><strong>${REGION_LABELS[region]}</strong><small>${region} projection</small></div>
                ${mapPickerHtml({ label: 'Albedo', path: subLayer.texturePath, layerIndex, field: 'texturePath', region, compact: true })}
                ${mapPickerHtml({ label: 'Normal', path: subLayer.normalPath, layerIndex, field: 'normalPath', region, compact: true })}
                ${mapPickerHtml({ label: 'Roughness', path: subLayer.roughnessPath, layerIndex, field: 'roughnessPath', region, compact: true })}
                ${mappingSettingsHtml(subLayer, layerIndex, region)}
            </div>`;
    }).join('')}
    </div>`;
}

export function buildTerrainTexturePaintInspectorContent(terrain, options = {}) {
    if (!terrain || terrain.type !== 'Terrain') return '';
    const createInspectorSection = options.createInspectorSection;
    if (typeof createInspectorSection !== 'function') return '';
    const engine = options.engine;
    const layers = Array.isArray(terrain.terrainTextureLayers) ? terrain.terrainTextureLayers : [];
    const enabled = !!terrain.terrainTexturePaintEnabled;
    const layerHtml = layers.map((layer, index) => {
        const selected = index === terrain.activeTerrainTextureLayer;
        const preview = texturePreviewUrl(layer.texturePath, engine);
        const isTriplanar = layer.mapping !== 'uv';
        return `<div class="terrain-paint-layer${selected ? ' is-selected' : ''}" data-layer-index="${index}">
            <button type="button" class="terrain-paint-layer-select" data-layer-index="${index}" title="Select this layer for painting">
                <span class="terrain-paint-thumb">${preview ? `<img src="${escapeHtml(preview)}" alt="">` : '<span>Texture</span>'}</span>
                <span class="terrain-paint-layer-copy"><strong>${escapeHtml(layer.name)}</strong><small>${escapeHtml(fileName(layer.texturePath))}</small></span>
                <span class="terrain-paint-layer-channel">${['R', 'G', 'B', 'A'][index]}</span>
            </button>
            <div class="terrain-paint-layer-settings">
                ${layer.multiTexture ? subLayersHtml(layer, index) : `<div class="terrain-layer-map-grid">
                    ${mapPickerHtml({ label: 'Albedo', path: layer.texturePath, layerIndex: index, field: 'texturePath' })}
                    ${mapPickerHtml({ label: 'Normal', path: layer.normalPath, layerIndex: index, field: 'normalPath' })}
                    ${mapPickerHtml({ label: 'Roughness', path: layer.roughnessPath, layerIndex: index, field: 'roughnessPath' })}
                </div>`}
                <button type="button" class="gc-btn-small terrain-paint-remove" data-layer-index="${index}" title="Remove layer">Remove Layer</button>
                ${layer.multiTexture ? '' : mappingSettingsHtml(layer, index)}
                ${isTriplanar ? `<label class="terrain-multi-toggle"><input class="terrain-paint-multi" data-layer-index="${index}" type="checkbox" ${layer.multiTexture ? 'checked' : ''}><span><strong>MultiTexture</strong><small>Use separate texture sets for top, sides and bottom.</small></span></label>` : ''}
            </div>
        </div>`;
    }).join('');

    const content = `<style>
        .terrain-paint-panel{display:flex;flex-direction:column;gap:8px}.terrain-paint-panel input[type="checkbox"]{accent-color:var(--editor-toggle-active)}.terrain-paint-toolbar{display:flex;gap:5px}.terrain-paint-toggle{flex:1;min-height:32px;display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border:1px solid var(--editor-border-strong);background:var(--editor-button-bg);color:var(--editor-text)}
        .terrain-paint-toggle.is-active{border-color:var(--editor-toggle-active);background:var(--editor-toggle-active);color:var(--editor-toggle-active-text)}.terrain-paint-toggle small{color:var(--editor-text-soft);font-size:9px}.terrain-paint-toggle.is-active small{color:var(--editor-toggle-active-text)}.terrain-paint-shortcuts{display:flex;gap:8px;padding:5px 7px;border:1px solid var(--editor-border);border-radius:3px;background:var(--editor-input-bg);font-size:9px;color:var(--editor-text-soft)}.terrain-paint-shortcuts kbd{padding:1px 4px;border:1px solid var(--editor-border-strong);border-radius:2px;color:var(--editor-text)}
        .terrain-paint-controls{display:flex;flex-direction:column;gap:7px}.terrain-paint-control{display:flex;flex-direction:column;gap:4px}.terrain-paint-control-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px;color:var(--editor-text-soft)}.terrain-paint-control-head input{width:66px;text-align:right}.terrain-paint-control>input{width:100%;height:4px;padding:0}
        .terrain-paint-layers{display:flex;flex-direction:column;gap:6px}.terrain-paint-layer{border:1px solid var(--editor-border);border-radius:4px;background:var(--editor-surface-1);overflow:hidden}.terrain-paint-layer.is-selected{border-color:var(--editor-accent)}.terrain-paint-layer-select{width:100%;display:flex;align-items:center;gap:7px;padding:6px;border:0;background:var(--editor-surface-2);color:var(--editor-text);text-align:left}.terrain-paint-thumb{width:42px;height:32px;flex:0 0 42px;display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px solid var(--editor-border-strong);border-radius:3px;background:#111;font-size:8px;color:var(--editor-text-soft)}.terrain-paint-thumb img{width:100%;height:100%;object-fit:cover}.terrain-paint-layer-copy{display:flex;flex:1;min-width:0;flex-direction:column}.terrain-paint-layer-copy strong,.terrain-paint-layer-copy small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.terrain-paint-layer-copy strong{font-size:10px}.terrain-paint-layer-copy small{font-size:8px;color:var(--editor-text-soft)}.terrain-paint-layer-channel{font:600 9px monospace;color:var(--editor-accent)}
        .terrain-paint-layer-settings{display:flex;flex-direction:column;gap:6px;padding:6px}.terrain-layer-map-grid{display:grid;grid-template-columns:1fr;gap:4px}.terrain-map-picker{display:grid;grid-template-columns:1fr 25px;gap:3px;min-width:0}.terrain-map-pick{display:flex;align-items:center;justify-content:space-between;min-width:0;gap:7px;padding:4px 6px;border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-button-bg);color:var(--editor-text);font-size:9px}.terrain-map-pick small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--editor-text-soft)}.terrain-map-clear{border:1px solid var(--editor-border-strong);border-radius:3px;background:var(--editor-button-bg);color:var(--editor-text-soft)}.terrain-map-clear:disabled{opacity:.35}.terrain-layer-row{display:grid;grid-template-columns:62px 1fr;align-items:center;gap:5px;font-size:9px;color:var(--editor-text-soft)}.terrain-layer-row .ins-input{width:100%;min-width:0}.terrain-layer-blend{display:flex;flex-direction:column;gap:4px}.terrain-layer-blend>div{display:grid;grid-template-columns:62px 1fr;align-items:center;gap:5px;font-size:9px;color:var(--editor-text-soft)}.terrain-layer-blend .ins-input{width:100%;min-width:0}.terrain-layer-blend>input{width:100%;height:4px;padding:0}
        .terrain-multi-toggle{display:flex;align-items:flex-start;gap:6px;padding:6px;border:1px solid var(--editor-border);border-radius:3px;background:var(--editor-input-bg)}.terrain-multi-toggle>span{display:flex;flex-direction:column;gap:1px}.terrain-multi-toggle strong{font-size:9px;color:var(--editor-text)}.terrain-multi-toggle small{font-size:8px;line-height:1.3;color:var(--editor-text-soft)}.terrain-multi-sublayers{display:flex;flex-direction:column;gap:5px;padding-left:7px;border-left:2px solid var(--editor-accent)}.terrain-axis-layer{display:flex;flex-direction:column;gap:3px;padding:5px;border:1px solid var(--editor-border);border-radius:3px;background:var(--editor-input-bg)}.terrain-axis-title{display:flex;justify-content:space-between;gap:5px}.terrain-axis-title strong{font-size:9px}.terrain-axis-title small{font-size:8px;color:var(--editor-text-soft)}.terrain-map-picker.is-compact .terrain-map-pick{padding:3px 5px}
        .terrain-paint-note{padding:6px;border-left:2px solid var(--editor-accent);background:var(--editor-input-bg);font-size:9px;line-height:1.4;color:var(--editor-text-soft)}.terrain-paint-actions{display:grid;grid-template-columns:1fr;gap:5px}.terrain-shader-node-button{width:100%;font-weight:600}
    </style><div class="terrain-paint-panel">
        <div class="terrain-paint-toolbar"><button type="button" id="terrain-texture-paint-toggle" class="terrain-paint-toggle${enabled ? ' is-active' : ''}" aria-pressed="${enabled}" ${layers.length ? '' : 'disabled'}><span>Paint Textures</span><small>${enabled ? 'ON' : 'OFF'}</small></button><button type="button" id="terrain-paint-add-layer" class="gc-btn-small" ${layers.length >= MAX_TERRAIN_TEXTURE_LAYERS ? 'disabled' : ''}>+ Layer</button></div>
        <div class="terrain-paint-shortcuts"><span><kbd>Click</kbd> Paint</span><span><kbd>Ctrl</kbd> Base</span><span><kbd>Shift</kbd> Smooth</span></div>
        <div class="terrain-paint-controls">
            ${paintSlider({ label: 'Brush Radius', numberId: 'terrain-paint-radius-number', sliderId: 'terrain-paint-radius-slider', value: terrain.textureBrushRadius || 3, min: 0.05, max: Math.max(10, terrain.terrainSize.x * 0.5), step: 0.05, decimals: 2 })}
            ${paintSlider({ label: 'Opacity', numberId: 'terrain-paint-strength-number', sliderId: 'terrain-paint-strength-slider', value: terrain.textureBrushStrength ?? 0.5, min: 0.001, max: 1, step: 0.01, decimals: 3 })}
            ${paintSlider({ label: 'Falloff', numberId: 'terrain-paint-falloff-number', sliderId: 'terrain-paint-falloff-slider', value: terrain.textureBrushFalloff ?? 0.65, min: 0, max: 1, step: 0.01, decimals: 2 })}
        </div>
        <div class="terrain-paint-layers">${layerHtml || '<div class="terrain-paint-note">Add a layer and choose a texture. The first layer becomes the terrain base; additional layers can be painted and blended.</div>'}</div>
        <div class="terrain-paint-actions"><button type="button" id="terrain-paint-fill-layer" class="gc-btn-small" ${layers.length ? '' : 'disabled'}>Fill Selected Layer</button><button type="button" id="terrain-paint-open-nodes" class="gc-btn-small terrain-shader-node-button" ${terrain.terrainMaterialPath ? '' : 'disabled'}>Edit Shader Nodes</button></div>
        <div class="terrain-paint-note">Four painted layers share one compact RGBA mask. MultiTexture uses surface direction to select the top, side and bottom texture sets.</div>
    </div>`;
    return createInspectorSection('Terrain Texture Layers', content, 'terrainTexturePaint');
}

export function bindTerrainTexturePaintInspectorControls(terrain, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || windowRef?.document;
    const engine = options.engine || windowRef?.engineRef;
    if (!terrain || terrain.type !== 'Terrain' || !windowRef || !documentRef || !engine) return null;
    const viewportController = createTerrainViewportEditingController({ windowRef, documentRef });
    viewportController?.setTerrain(terrain);
    const byId = (id) => documentRef.getElementById(id);
    const rebuild = () => (options.rebuildInspector || windowRef.rebuildInspector)?.();
    const markDirty = () => (options.markSceneDirty || windowRef.markSceneDirty)?.();
    const savePaintMaterial = async () => {
        if (!terrain.terrainMaterialPath || !terrain._terrainMaterial || typeof windowRef.saveMaterial !== 'function') return;
        await windowRef.saveMaterial(terrain.terrainMaterialPath, terrain._terrainMaterial, true);
    };
    const ensurePaintMaterial = async () => {
        if (terrain.terrainMaterialPath && terrain._terrainMaterial) return true;
        const THREERef = windowRef.THREE || globalThis.THREE;
        if (!THREERef?.MeshStandardMaterial || typeof windowRef.saveMaterial !== 'function') return false;
        const materialPath = `materials/${safeMaterialName(terrain.name)}_${String(terrain.uuid).slice(0, 8)}_TerrainPaint.mat`;
        const material = new THREERef.MeshStandardMaterial({ name: `${terrain.name} Terrain Paint`, color: '#ffffff', roughness: 0.9, metalness: 0 });
        material.userData = {};
        terrain.terrainMaterialPath = materialPath;
        terrain.materialSlots = [materialPath];
        terrain._setTerrainRenderMaterial(material);
        engine.materialCache?.set(engine.absolutizePath(materialPath), material);
        terrain.syncTerrainTextureMaterialGraph(engine);
        await windowRef.saveMaterial(materialPath, material, true);
        return true;
    };
    const chooseTexture = (anchor, callback) => windowRef.uiShowTextureAssetPicker?.(anchor, callback);
    const commitLayers = async () => {
        terrain.syncTerrainTextureMaterialGraph(engine);
        await savePaintMaterial();
        markDirty();
        rebuild();
    };
    const updateLayerMap = async (layerIndex, field, texturePath) => {
        const layer = terrain.terrainTextureLayers[layerIndex];
        if (!layer) return;
        const patch = { [field]: texturePath || '' };
        if (!layer.multiTexture) {
            patch.subLayers = (layer.subLayers || []).map((subLayer) => ({ ...subLayer, [field]: texturePath || '' }));
        }
        if (field === 'texturePath' && texturePath) {
            patch.name = fileName(texturePath).replace(/\.[^.]+$/, '') || layer.name;
        }
        terrain.updateTerrainTextureLayer(layerIndex, patch, engine);
        await commitLayers();
    };
    const updateSubLayerMap = async (layerIndex, region, field, texturePath) => {
        const layer = terrain.terrainTextureLayers[layerIndex];
        if (!layer) return;
        const subLayers = ['top', 'side', 'bottom'].map((currentRegion, regionIndex) => {
            const current = getSubLayer(layer, currentRegion, regionIndex);
            return currentRegion === region ? { ...current, region: currentRegion, [field]: texturePath || '' } : { ...current, region: currentRegion };
        });
        const patch = { subLayers };
        if (region === 'top') {
            patch[field] = texturePath || '';
            if (field === 'texturePath' && texturePath) {
                patch.name = fileName(texturePath).replace(/\.[^.]+$/, '') || layer.name;
            }
        }
        terrain.updateTerrainTextureLayer(layerIndex, patch, engine);
        await commitLayers();
    };
    const updateMappingSettings = async (element, patch) => {
        const layerIndex = Number(element.dataset.layerIndex) || 0;
        const region = element.dataset.region;
        if (region) {
            const layer = terrain.terrainTextureLayers[layerIndex];
            if (!layer) return;
            const subLayers = ['top', 'side', 'bottom'].map((currentRegion, index) => {
                const current = getSubLayer(layer, currentRegion, index);
                return currentRegion === region ? { ...current, ...patch } : { ...current };
            });
            terrain.updateTerrainTextureLayer(layerIndex, { subLayers }, engine);
        } else {
            terrain.updateTerrainTextureLayer(layerIndex, patch, engine);
        }
        await commitLayers();
    };

    byId('terrain-texture-paint-toggle')?.addEventListener('click', () => {
        terrain.terrainTexturePaintEnabled = !terrain.terrainTexturePaintEnabled;
        if (terrain.terrainTexturePaintEnabled) {
            terrain.terrainEditEnabled = false;
            if (terrain.gpuInstancer) terrain.gpuInstancer.editorTool = 'none';
            windowRef.__gpuInstanceViewportController?.setTool?.('none');
        }
        viewportController?.setTerrain(terrain);
        rebuild();
    });
    const addLayer = byId('terrain-paint-add-layer');
    addLayer?.addEventListener('click', () => chooseTexture(addLayer, async (texturePath) => {
        if (!texturePath || !(await ensurePaintMaterial())) return;
        terrain.addTerrainTextureLayer({ name: fileName(texturePath).replace(/\.[^.]+$/, ''), texturePath, mapping: 'triplanar', tiling: 4, triplanarBlend: 1 }, engine);
        if (terrain.terrainTextureLayers.length === 1) terrain.fillTerrainTextureLayer(0);
        await commitLayers();
    }));

    documentRef.querySelectorAll('.terrain-paint-layer-select').forEach((button) => button.addEventListener('click', () => {
        terrain.activeTerrainTextureLayer = Number(button.dataset.layerIndex) || 0;
        markDirty(); rebuild();
    }));
    documentRef.querySelectorAll('.terrain-map-pick').forEach((button) => button.addEventListener('click', () => chooseTexture(button, async (texturePath) => {
        const layerIndex = Number(button.dataset.layerIndex) || 0;
        const field = button.dataset.field || 'texturePath';
        const region = button.dataset.region || '';
        if (region) await updateSubLayerMap(layerIndex, region, field, texturePath);
        else await updateLayerMap(layerIndex, field, texturePath);
    })));
    documentRef.querySelectorAll('.terrain-map-clear').forEach((button) => button.addEventListener('click', async () => {
        const layerIndex = Number(button.dataset.layerIndex) || 0;
        const field = button.dataset.field || 'texturePath';
        const region = button.dataset.region || '';
        if (field === 'texturePath' && !region) return;
        if (region) await updateSubLayerMap(layerIndex, region, field, '');
        else await updateLayerMap(layerIndex, field, '');
    }));
    documentRef.querySelectorAll('.terrain-paint-remove').forEach((button) => button.addEventListener('click', async () => {
        terrain.removeTerrainTextureLayer(Number(button.dataset.layerIndex) || 0, engine);
        if (!terrain.terrainTextureLayers.length) terrain.terrainTexturePaintEnabled = false;
        await commitLayers();
    }));
    documentRef.querySelectorAll('.terrain-paint-mapping').forEach((select) => select.addEventListener('change', async () => {
        await updateMappingSettings(select, select.dataset.region ? { mapping: select.value } : { mapping: select.value, multiTexture: false });
    }));
    documentRef.querySelectorAll('.terrain-paint-tiling').forEach((input) => input.addEventListener('change', async () => {
        await updateMappingSettings(input, { tiling: Number(input.value) || 4 });
    }));
    documentRef.querySelectorAll('.terrain-paint-blend-slider').forEach((slider) => {
        const regionSelector = slider.dataset.region ? `[data-region="${slider.dataset.region}"]` : ':not([data-region])';
        const number = documentRef.querySelector(`.terrain-paint-blend-number[data-layer-index="${slider.dataset.layerIndex}"]${regionSelector}`);
        const syncDisplay = (raw) => {
            const value = Math.max(0.25, Math.min(16, Number(raw) || 1));
            slider.value = String(value);
            if (number) number.value = value.toFixed(2);
            return value;
        };
        slider.addEventListener('input', () => syncDisplay(slider.value));
        slider.addEventListener('change', async () => {
            await updateMappingSettings(slider, { triplanarBlend: syncDisplay(slider.value) });
        });
        number?.addEventListener('change', async () => {
            await updateMappingSettings(slider, { triplanarBlend: syncDisplay(number.value) });
        });
    });
    documentRef.querySelectorAll('.terrain-paint-multi').forEach((input) => input.addEventListener('change', async () => {
        const layerIndex = Number(input.dataset.layerIndex) || 0;
        const layer = terrain.terrainTextureLayers[layerIndex];
        const patch = { multiTexture: input.checked };
        if (input.checked && layer) {
            patch.subLayers = ['top', 'side', 'bottom'].map((region, regionIndex) => ({
                ...getSubLayer(layer, region, regionIndex),
                region
            }));
            patch.subLayers[0] = {
                ...patch.subLayers[0],
                texturePath: layer.texturePath || '',
                normalPath: layer.normalPath || '',
                roughnessPath: layer.roughnessPath || ''
            };
        }
        terrain.updateTerrainTextureLayer(layerIndex, patch, engine);
        await commitLayers();
    }));

    const bindSlider = (numberId, sliderId, property, min, max, decimals) => {
        const number = byId(numberId); const slider = byId(sliderId);
        if (!number || !slider) return;
        const setValue = (raw, commit = false) => {
            const value = Math.max(min, Math.min(max, Number(raw) || min));
            terrain[property] = value; number.value = value.toFixed(decimals); slider.value = String(value);
            if (commit) markDirty();
        };
        slider.addEventListener('input', () => setValue(slider.value));
        slider.addEventListener('change', () => setValue(slider.value, true));
        number.addEventListener('change', () => setValue(number.value, true));
    };
    bindSlider('terrain-paint-radius-number', 'terrain-paint-radius-slider', 'textureBrushRadius', 0.05, Math.max(10, terrain.terrainSize.x * 0.5), 2);
    bindSlider('terrain-paint-strength-number', 'terrain-paint-strength-slider', 'textureBrushStrength', 0.001, 1, 3);
    bindSlider('terrain-paint-falloff-number', 'terrain-paint-falloff-slider', 'textureBrushFalloff', 0, 1, 2);

    byId('terrain-paint-fill-layer')?.addEventListener('click', () => { terrain.fillTerrainTextureLayer(terrain.activeTerrainTextureLayer); markDirty(); });
    byId('terrain-paint-open-nodes')?.addEventListener('click', () => {
        if (terrain.terrainMaterialPath) windowRef.uiOpenMaterialShaderEditor?.(terrain.terrainMaterialPath);
    });
    return { viewportController };
}
