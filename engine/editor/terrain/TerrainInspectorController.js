import { createTerrainViewportEditingController } from './TerrainViewportEditingController.js?v=5';
import { TerrainDensityCommand } from './TerrainEditingHistory.js?v=3';

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTerrainStats(terrain) {
    if (terrain && typeof terrain.getTerrainStats === 'function') return terrain.getTerrainStats();
    const geometry = terrain && terrain.surfaceMesh ? terrain.surfaceMesh.geometry : null;
    const positions = geometry && geometry.getAttribute ? geometry.getAttribute('position') : null;
    const index = geometry && geometry.getIndex ? geometry.getIndex() : null;
    return {
        vertices: positions ? positions.count : 0,
        triangles: index ? Math.floor(index.count / 3) : (positions ? Math.floor(positions.count / 3) : 0),
        samples: terrain && terrain._density ? terrain._density.length : 0,
        chunks: 1,
        colliders: terrain && terrain.collider ? 1 : 0
    };
}

function buildBrushSlider({ label, numberId, sliderId, value, min, max, step, decimals }) {
    return `
        <div class="terrain-brush-control">
            <div class="terrain-brush-control-header">
                <label for="${sliderId}">${label}</label>
                <input id="${numberId}" class="ins-input terrain-brush-number" type="number"
                    value="${Number(value).toFixed(decimals)}" min="${min}" max="${max}" step="${step}">
            </div>
            <input id="${sliderId}" class="terrain-brush-slider" type="range"
                value="${value}" min="${min}" max="${max}" step="${step}" style="margin:0;">
        </div>
    `;
}

export function buildTerrainInspectorContent(terrain, options = {}) {
    if (!terrain || terrain.type !== 'Terrain') return '';
    const ui = options.editorUI;
    const createInspectorSection = options.createInspectorSection;
    if (!ui || typeof createInspectorSection !== 'function') return '';
    const stats = getTerrainStats(terrain);
    const radiusMax = Math.max(
        10,
        Math.ceil(Number(terrain.brushRadius) || 0),
        Math.ceil(Math.max(terrain.terrainSize.x, terrain.terrainSize.y, terrain.terrainSize.z) * 0.75)
    );
    const brushEnabled = !!terrain.terrainEditEnabled;
    const gridResolution = terrain.voxelGridResolution || {
        x: terrain.voxelResolution || 24,
        y: terrain.voxelResolution || 24,
        z: terrain.voxelResolution || 24
    };
    const voxelCellSize = Number(terrain.voxelCellSize) || 0.5;
    const content = `
        <style>
            .terrain-editor-panel { display:flex; flex-direction:column; gap:6px; }
            .terrain-category { border:1px solid var(--editor-border); border-radius:4px; background:var(--editor-surface-1); overflow:hidden; }
            .terrain-category > summary {
                min-height:28px; box-sizing:border-box; padding:6px 8px; cursor:pointer; list-style:none;
                display:flex; align-items:center; color:var(--editor-text); font-size:10px; font-weight:600;
                letter-spacing:.35px; text-transform:uppercase; background:var(--editor-surface-2);
            }
            .terrain-category > summary::-webkit-details-marker { display:none; }
            .terrain-category > summary::before { content:'▸'; width:13px; color:var(--editor-text-soft); transform-origin:40% 50%; transition:transform .12s; }
            .terrain-category[open] > summary::before { transform:rotate(90deg); }
            .terrain-category-body { display:flex; flex-direction:column; gap:8px; padding:8px; border-top:1px solid var(--editor-border); }
            .terrain-brush-button {
                width:100%; min-height:34px; display:flex; align-items:center; gap:8px; padding:6px 8px;
                border:1px solid var(--editor-border-strong); background:var(--editor-button-bg);
                color:var(--editor-button-text); text-align:left; transition:background .15s, border-color .15s;
            }
            .terrain-brush-button:hover { background:var(--editor-button-hover); }
            .terrain-brush-button.is-active {
                border-color:var(--editor-accent); background:color-mix(in srgb, var(--editor-accent) 16%, var(--editor-button-bg));
            }
            .terrain-brush-icon {
                width:14px; height:14px; flex:0 0 14px; border:2px solid currentColor; border-radius:50%;
                box-sizing:border-box; box-shadow:inset 0 0 0 3px var(--editor-button-bg);
            }
            .terrain-brush-button.is-active .terrain-brush-icon { background:var(--editor-accent); color:var(--editor-accent); }
            .terrain-brush-copy { min-width:0; flex:1; display:flex; flex-direction:column; gap:1px; }
            .terrain-brush-title { font-size:11px; color:var(--editor-text); }
            .terrain-brush-subtitle { font-size:9px; font-weight:normal; color:var(--editor-text-soft); }
            .terrain-brush-state { font-size:9px; letter-spacing:.5px; color:var(--editor-text-soft); }
            .terrain-brush-button.is-active .terrain-brush-state { color:var(--editor-accent); }
            .terrain-shortcuts { display:flex; align-items:center; gap:8px; padding:4px 6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); }
            .terrain-shortcut { display:flex; align-items:center; gap:4px; color:var(--editor-text-soft); font-size:9px; min-width:0; }
            .terrain-shortcut kbd {
                min-width:0; padding:1px 4px; box-sizing:border-box; text-align:center; font-size:9px; font-family:inherit;
                color:var(--editor-text); border:1px solid var(--editor-border-strong); border-radius:3px;
                background:var(--editor-input-bg); box-shadow:0 1px 0 rgba(255,255,255,.04);
            }
            .terrain-brush-controls { display:flex; flex-direction:column; gap:7px; }
            .terrain-brush-control { display:flex; flex-direction:column; gap:5px; }
            .terrain-brush-control-header { display:flex; align-items:center; justify-content:space-between; gap:8px; }
            .terrain-brush-control-header label { color:var(--editor-text-soft); font-size:10px; }
            .terrain-brush-number { width:64px; flex:0 0 64px; padding:3px 5px; text-align:right; }
            .terrain-brush-slider { width:100%; height:4px; padding:0; }
            .terrain-actions { display:grid; grid-template-columns:1fr 1fr; gap:5px; }
            .terrain-action-button {
                min-height:26px; border:1px solid var(--editor-border-strong); background:var(--editor-button-bg);
                color:var(--editor-button-text); font-size:10px;
            }
            .terrain-action-button:hover { background:var(--editor-button-hover); }
            .terrain-toggle-row { display:flex; align-items:center; justify-content:space-between; min-height:25px; gap:8px; }
            .terrain-toggle-row label { color:var(--editor-text-soft); font-size:10px; }
            .terrain-asset-path { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:9px; color:var(--editor-text-soft); }
            .terrain-note { padding:6px; border-left:2px solid var(--editor-border-strong); background:var(--editor-input-bg); font-size:9px; line-height:1.35; color:var(--editor-text-soft); }
            .terrain-metric-grid { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
            .terrain-metric { min-width:0; padding:6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); }
            .terrain-metric-label { display:block; margin-bottom:3px; font-size:9px; color:var(--editor-text-soft); }
            .terrain-metric-value { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:10px; color:var(--editor-text); }
            .terrain-axis-labels { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-bottom:3px; font-size:8px; text-align:center; color:var(--editor-text-soft); }
            .terrain-material-link { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); }
        </style>
        <div class="terrain-editor-panel">
            <details class="terrain-category" open>
                <summary>Sculpt Tools</summary>
                <div class="terrain-category-body">
            <button type="button" id="terrain-brush-toggle" class="gc-btn-small terrain-brush-button${brushEnabled ? ' is-active' : ''}" aria-pressed="${brushEnabled}">
                <span class="terrain-brush-icon" aria-hidden="true"></span>
                <span class="terrain-brush-copy">
                    <span class="terrain-brush-title">Terrain Brush</span>
                    <span id="terrain-brush-subtitle" class="terrain-brush-subtitle">${brushEnabled ? 'Paint directly in the 3D View' : 'Click to enable sculpting'}</span>
                </span>
                <span id="terrain-brush-state" class="terrain-brush-state">${brushEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <div class="terrain-shortcuts" aria-label="Terrain brush controls">
                <span class="terrain-shortcut"><kbd>Click</kbd><span>Add</span></span>
                <span class="terrain-shortcut"><kbd>Ctrl</kbd><span>Remove</span></span>
                <span class="terrain-shortcut"><kbd>Shift</kbd><span>Smooth</span></span>
            </div>
            ${ui.header('Brush')}
            <div class="terrain-brush-controls">
                ${buildBrushSlider({ label: 'Radius', numberId: 'terrain-brush-radius-number', sliderId: 'terrain-brush-radius-slider', value: terrain.brushRadius || 1.5, min: 0.05, max: radiusMax, step: 0.05, decimals: 2 })}
                ${buildBrushSlider({ label: 'Strength', numberId: 'terrain-brush-strength-number', sliderId: 'terrain-brush-strength-slider', value: terrain.brushStrength || 0.65, min: 0.001, max: 10, step: 0.01, decimals: 3 })}
                ${buildBrushSlider({ label: 'Falloff', numberId: 'terrain-brush-falloff-number', sliderId: 'terrain-brush-falloff-slider', value: terrain.brushFalloff ?? 0.7, min: 0, max: 1, step: 0.01, decimals: 2 })}
            </div>
                </div>
            </details>
            <details class="terrain-category" open>
                <summary>Terrain Volume</summary>
                <div class="terrain-category-body">
            <div class="terrain-brush-controls">
                ${buildBrushSlider({ label: 'Voxel Cell Size', numberId: 'terrain-cell-size-number', sliderId: 'terrain-cell-size-slider', value: voxelCellSize, min: 0.125, max: 8, step: 0.125, decimals: 3 })}
            </div>
            <div class="terrain-metric-grid">
                <div class="terrain-metric"><span class="terrain-metric-label">Grid Cells</span><span class="terrain-metric-value">${gridResolution.x} × ${gridResolution.y} × ${gridResolution.z}</span></div>
                <label class="terrain-metric"><span class="terrain-metric-label">Chunk Cells</span><select id="terrain-chunk-cells" class="ins-input" style="width:100%;"><option value="4" ${terrain.chunkCells === 4 ? 'selected' : ''}>4 · Detailed</option><option value="8" ${terrain.chunkCells === 8 ? 'selected' : ''}>8 · Balanced</option><option value="16" ${terrain.chunkCells === 16 ? 'selected' : ''}>16 · Fewer</option></select></label>
            </div>
            <div class="terrain-note">Uniform cells preserve sculpted proportions. Up to 1000 units per axis are supported; very large volumes automatically use a safe coarser cell size.</div>
            <div>
                <span style="display:block; font-size:9px; color:var(--editor-text-soft); margin-bottom:3px;">Volume Size</span>
                <div class="terrain-axis-labels"><span>X</span><span>Y</span><span>Z</span></div>
                <div class="ins-grid-3">
                ${ui.input('terrain-size-x', Number(terrain.terrainSize.x).toFixed(3), 'number', `min="${voxelCellSize * 2}" max="1000" step="${voxelCellSize * 2}" placeholder="X"`)}
                ${ui.input('terrain-size-y', Number(terrain.terrainSize.y).toFixed(3), 'number', `min="${voxelCellSize * 2}" max="1000" step="${voxelCellSize * 2}" placeholder="Y"`)}
                ${ui.input('terrain-size-z', Number(terrain.terrainSize.z).toFixed(3), 'number', `min="${voxelCellSize * 2}" max="1000" step="${voxelCellSize * 2}" placeholder="Z"`)}
                </div>
            </div>
            ${ui.row('Surface Level', ui.input('terrain-iso-level', Number(terrain.isoLevel || 0).toFixed(3), 'number', 'step="0.05"'))}
            <div class="terrain-material-link">
                <div style="min-width:0;"><div style="font-size:10px; color:var(--editor-text);">Surface Material</div><div style="font-size:9px; color:var(--editor-text-soft); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(terrain.terrainMaterialPath ? terrain.terrainMaterialPath.split('/').pop() : 'Built-in fallback')}</div></div>
                <button type="button" class="gc-btn-small" onclick="window.inspectorTab='render'; window.rebuildInspector();" style="padding:3px 8px; font-size:9px;">Edit in Render</button>
            </div>
                </div>
            </details>
            <details class="terrain-category" open>
                <summary>Level of Detail</summary>
                <div class="terrain-category-body">
            <div class="terrain-toggle-row"><label for="terrain-lod-enabled">Distance-based LOD</label><input id="terrain-lod-enabled" type="checkbox" ${terrain.lodEnabled !== false ? 'checked' : ''}></div>
            <div class="terrain-brush-controls">
                ${buildBrushSlider({ label: 'LOD 1 Distance', numberId: 'terrain-lod-near-number', sliderId: 'terrain-lod-near-slider', value: terrain.lodNearDistance || 80, min: 2, max: 500, step: 1, decimals: 0 })}
                ${buildBrushSlider({ label: 'LOD 2 Distance', numberId: 'terrain-lod-far-number', sliderId: 'terrain-lod-far-slider', value: terrain.lodFarDistance || 150, min: 4, max: 1000, step: 1, decimals: 0 })}
            </div>
            <div class="terrain-note">Hysteresis stabilizes transitions; batched rendering keeps per-chunk culling.</div>
                </div>
            </details>
            <details class="terrain-category">
                <summary>Terrain Physics</summary>
                <div class="terrain-category-body">
            <div class="terrain-toggle-row"><label for="terrain-collision-enabled">Static Collision</label><input id="terrain-collision-enabled" type="checkbox" ${terrain.collisionEnabled !== false ? 'checked' : ''}></div>
            ${ui.row('Collision Detail', `<select id="terrain-collision-lod" class="ins-input"><option value="0" ${terrain.collisionLod === 0 ? 'selected' : ''}>High</option><option value="1" ${terrain.collisionLod === 1 ? 'selected' : ''}>Balanced</option><option value="2" ${terrain.collisionLod === 2 ? 'selected' : ''}>Low</option></select>`)}
            ${ui.row('Friction', ui.input('terrain-friction', Number(terrain.friction ?? 1).toFixed(2), 'number', 'min="0" max="4" step="0.05"'))}
            ${ui.row('Restitution', ui.input('terrain-restitution', Number(terrain.restitution ?? 0).toFixed(2), 'number', 'min="0" max="1" step="0.05"'))}
                </div>
            </details>
            <details class="terrain-category">
                <summary>Asset & Statistics</summary>
                <div class="terrain-category-body">
            <div class="terrain-asset-path" title="${escapeHtml(terrain.terrainAssetPath || '')}">${escapeHtml(terrain.terrainAssetPath || 'Assigned when saved')}</div>
            <div class="terrain-actions">
                <button type="button" id="terrain-reset-flat" class="gc-btn-small terrain-action-button">Reset Flat</button>
                <button type="button" id="terrain-rebuild" class="gc-btn-small terrain-action-button">Rebuild Mesh</button>
            </div>
            <div id="terrain-mesh-stats" style="font-size:9px; line-height:1.4; color:var(--editor-text-soft); margin-top:8px;">
                ${stats.chunks.toLocaleString()} chunks · ${stats.vertices.toLocaleString()} vertices · ${stats.triangles.toLocaleString()} triangles<br>
                ${stats.colliders.toLocaleString()} active colliders · ${stats.samples.toLocaleString()} density samples
            </div>
                </div>
            </details>
        </div>
    `;
    return createInspectorSection('Voxel Terrain', content, 'terrain');
}

export function bindTerrainInspectorControls(terrain, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);
    if (!terrain || terrain.type !== 'Terrain' || !windowRef || !documentRef) return null;
    const viewportController = createTerrainViewportEditingController({ windowRef, documentRef });
    if (viewportController) viewportController.setTerrain(terrain);

    const markDirty = () => {
        if (typeof options.markSceneDirty === 'function') options.markSceneDirty();
        else if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const rebuildInspector = () => {
        if (typeof options.rebuildInspector === 'function') options.rebuildInspector();
        else if (typeof windowRef.rebuildInspector === 'function') windowRef.rebuildInspector();
    };
    const byId = (id) => documentRef.getElementById(id);
    const bindChange = (id, callback) => {
        const input = byId(id);
        if (input) input.addEventListener('change', callback);
        return input;
    };

    const brushToggle = byId('terrain-brush-toggle');
    if (brushToggle) brushToggle.addEventListener('click', () => {
        terrain.terrainEditEnabled = !terrain.terrainEditEnabled;
        if (terrain.terrainEditEnabled) terrain.terrainTexturePaintEnabled = false;
        brushToggle.classList.toggle('is-active', terrain.terrainEditEnabled);
        brushToggle.setAttribute('aria-pressed', String(terrain.terrainEditEnabled));
        const state = byId('terrain-brush-state');
        const subtitle = byId('terrain-brush-subtitle');
        if (state) state.textContent = terrain.terrainEditEnabled ? 'ON' : 'OFF';
        if (subtitle) subtitle.textContent = terrain.terrainEditEnabled
            ? 'Paint directly in the 3D View'
            : 'Click to enable sculpting';
        if (viewportController) viewportController.setTerrain(terrain);
        if (!terrain.terrainEditEnabled && viewportController) viewportController.hidePreview();
    });

    const bindBrushValue = ({ numberId, sliderId, property, min, max, fallback, decimals }) => {
        const numberInput = byId(numberId);
        const sliderInput = byId(sliderId);
        if (!numberInput || !sliderInput) return;
        const applyValue = (rawValue) => {
            const parsed = Number(rawValue);
            const value = Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
            terrain[property] = value;
            numberInput.value = value.toFixed(decimals);
            sliderInput.value = String(value);
            markDirty();
        };
        sliderInput.addEventListener('input', () => applyValue(sliderInput.value));
        numberInput.addEventListener('change', () => applyValue(numberInput.value));
    };

    const radiusSlider = byId('terrain-brush-radius-slider');
    bindBrushValue({
        numberId: 'terrain-brush-radius-number',
        sliderId: 'terrain-brush-radius-slider',
        property: 'brushRadius',
        min: 0.05,
        max: radiusSlider ? Number(radiusSlider.max) || 10 : 10,
        fallback: 1.5,
        decimals: 2
    });
    bindBrushValue({
        numberId: 'terrain-brush-strength-number',
        sliderId: 'terrain-brush-strength-slider',
        property: 'brushStrength',
        min: 0.001,
        max: 10,
        fallback: 0.65,
        decimals: 3
    });
    bindBrushValue({
        numberId: 'terrain-brush-falloff-number',
        sliderId: 'terrain-brush-falloff-slider',
        property: 'brushFalloff',
        min: 0,
        max: 1,
        fallback: 0.7,
        decimals: 2
    });
    const cellSizeNumber = byId('terrain-cell-size-number');
    const cellSizeSlider = byId('terrain-cell-size-slider');
    if (cellSizeNumber && cellSizeSlider) {
        cellSizeSlider.addEventListener('input', () => { cellSizeNumber.value = cellSizeSlider.value; });
        const updateCellSize = (value) => {
            if (terrain.setVoxelCellSize(value)) markDirty();
            rebuildInspector();
        };
        cellSizeSlider.addEventListener('change', () => updateCellSize(cellSizeSlider.value));
        cellSizeNumber.addEventListener('change', () => updateCellSize(cellSizeNumber.value));
    }
    bindChange('terrain-chunk-cells', (event) => {
        if (terrain.setChunkCells(event.target.value)) markDirty();
        rebuildInspector();
    });

    const updateSize = () => {
        const x = byId('terrain-size-x');
        const y = byId('terrain-size-y');
        const z = byId('terrain-size-z');
        terrain.setTerrainSize(x && x.value, y && y.value, z && z.value);
        markDirty();
        rebuildInspector();
    };
    ['terrain-size-x', 'terrain-size-y', 'terrain-size-z'].forEach((id) => bindChange(id, updateSize));

    bindChange('terrain-iso-level', (event) => {
        terrain.isoLevel = Number(event.target.value) || 0;
        terrain.rebuildGeometry();
        markDirty();
        rebuildInspector();
    });
    const lodEnabled = byId('terrain-lod-enabled');
    if (lodEnabled) lodEnabled.addEventListener('change', () => {
        terrain.lodEnabled = lodEnabled.checked;
        terrain._lodElapsed = Number.POSITIVE_INFINITY;
        if (!terrain.lodEnabled) {
            terrain._terrainChunks?.forEach((record) => {
                record.desiredLod = 0;
                if (record.lod !== 0) terrain._lodChunkQueue?.add(record.descriptor.key);
            });
        }
        markDirty();
    });
    bindBrushValue({
        numberId: 'terrain-lod-near-number', sliderId: 'terrain-lod-near-slider',
        property: 'lodNearDistance', min: 2, max: 500, fallback: 80, decimals: 0
    });
    bindBrushValue({
        numberId: 'terrain-lod-far-number', sliderId: 'terrain-lod-far-slider',
        property: 'lodFarDistance', min: 4, max: 1000, fallback: 150, decimals: 0
    });

    const collisionEnabled = byId('terrain-collision-enabled');
    if (collisionEnabled) collisionEnabled.addEventListener('change', () => {
        terrain.setCollisionEnabled(collisionEnabled.checked);
        markDirty();
        rebuildInspector();
    });
    const collisionLod = byId('terrain-collision-lod');
    if (collisionLod) collisionLod.addEventListener('change', () => {
        terrain.collisionLod = Math.max(0, Math.min(2, Math.floor(Number(collisionLod.value) || 0)));
        if (terrain.collisionEnabled && terrain._engine) terrain.initPhysicsBody(terrain._engine);
        markDirty();
        rebuildInspector();
    });
    const rebuildTerrainPhysics = () => {
        terrain.friction = Math.max(0, Math.min(4, Number(byId('terrain-friction')?.value) || 0));
        terrain.restitution = Math.max(0, Math.min(1, Number(byId('terrain-restitution')?.value) || 0));
        if (terrain.collisionEnabled && terrain._engine) terrain.initPhysicsBody(terrain._engine);
        markDirty();
        rebuildInspector();
    };
    bindChange('terrain-friction', rebuildTerrainPhysics);
    bindChange('terrain-restitution', rebuildTerrainPhysics);

    const rebuildButton = byId('terrain-rebuild');
    if (rebuildButton) rebuildButton.addEventListener('click', () => {
        terrain.rebuildGeometry();
        rebuildInspector();
    });

    const resetButton = byId('terrain-reset-flat');
    if (resetButton) resetButton.addEventListener('click', async () => {
        const modal = windowRef.EditorModal;
        const accepted = modal && typeof modal.confirm === 'function'
            ? await modal.confirm('Reset Terrain', 'Reset this terrain to a flat volume?', true)
            : windowRef.confirm('Reset this terrain to a flat volume?');
        if (!accepted) return;
        const before = terrain.captureDensity();
        terrain.resetFlat();
        const after = terrain.captureDensity();
        const history = windowRef.historyRef;
        const command = new TerrainDensityCommand(terrain, before, after, 'Reset Terrain');
        if (command.indices.length > 0 && history && typeof history.execute === 'function') {
            history.execute(command);
        }
        markDirty();
        rebuildInspector();
    });
    return viewportController;
}

export function syncTerrainViewportEditor(terrain, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    if (!windowRef) return null;
    const controller = windowRef.__terrainViewportEditingController;
    if (controller && typeof controller.setTerrain === 'function') {
        controller.setTerrain(terrain && terrain.type === 'Terrain' ? terrain : null);
    }
    return controller || null;
}
