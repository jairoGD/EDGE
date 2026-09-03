import { createGPUInstanceViewportController } from '../instances/GPUInstanceViewportController.js?v=1';

const TOOLS = Object.freeze([
    { id: 'none', label: 'Disable tools', icon: 'gpu_instancer.svg' },
    { id: 'select', label: 'Select instance', icon: 'instance_select.svg' },
    { id: 'place', label: 'Place one instance', icon: 'instance_place.svg' },
    { id: 'paint', label: 'Paint instances', icon: 'instance_paint.svg' },
    { id: 'erase', label: 'Erase instances', icon: 'instance_erase.svg' }
]);

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function checked(value) {
    return value ? 'checked' : '';
}

function selected(value, expected) {
    return value === expected ? 'selected' : '';
}

function numberInput(path, value, step = '0.01', extra = '') {
    return `<input class="ins-input gpu-instance-field" data-gpu-path="${path}" type="number" value="${Number(value)}" step="${step}" ${extra}>`;
}

function boundedSlider(path, value, min, max, step = 1) {
    const numeric = Math.max(min, Math.min(max, Number(value) || 0));
    return `<div class="gpu-instance-slider-pair">
        <input class="gpu-instance-slider" data-gpu-slider-for="${path}" type="range" value="${numeric}" min="${min}" max="${max}" step="${step}">
        <input class="ins-input gpu-instance-field gpu-instance-slider-number" data-gpu-path="${path}" type="number" value="${numeric}" min="${min}" max="${max}" step="${step}">
    </div>`;
}

function row(label, control) {
    return `<label class="gpu-instance-row"><span>${label}</span>${control}</label>`;
}

function subsection(title, content, open = false, key = '') {
    return `<details class="gpu-instance-subsection" data-gpu-section="${escapeHtml(key)}" ${open ? 'open' : ''}><summary>${title}</summary><div class="gpu-instance-subsection-body">${content}</div></details>`;
}

function canonicalPath(value) {
    const normalized = String(value || '').replace(/\\/g, '/').replace(/\/{2,}/g, '/');
    const drive = normalized.match(/^[A-Za-z]:/)?.[0] || '';
    const absolute = !!drive || normalized.startsWith('/');
    const body = drive ? normalized.slice(2) : normalized;
    const parts = [];
    body.split('/').forEach((part) => {
        if (!part || part === '.') return;
        if (part === '..') {
            if (parts.length) parts.pop();
            return;
        }
        parts.push(part);
    });
    return `${drive}${absolute ? '/' : ''}${parts.join('/')}`.replace(/\/$/, '');
}

export function resolveGPUInstanceModelPath(value, projectRoot) {
    const root = canonicalPath(projectRoot);
    const raw = String(value || '').trim();
    if (!root || !raw || !raw.toLowerCase().endsWith('.model')) return null;
    const absoluteInput = /^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith('/');
    const absolute = canonicalPath(absoluteInput ? raw : `${root}/${raw.replace(/^[/\\]+/, '')}`);
    const modelsRoot = canonicalPath(`${root}/models`);
    const comparable = absolute.toLowerCase();
    const comparableModels = modelsRoot.toLowerCase();
    if (!comparable.startsWith(`${comparableModels}/`)) return null;
    return `models/${absolute.slice(modelsRoot.length + 1)}`;
}

function getSurfaceInfo(owner) {
    const attributes = new Set();
    const materials = new Set();
    const visit = (mesh) => {
        if (!mesh?.geometry || mesh.userData?.isGPUInstance || mesh.userData?.isHelper) return;
        Object.keys(mesh.geometry.attributes || {}).forEach((name) => {
            if (!['position', 'normal', 'uv', 'uv1', 'tangent'].includes(name)) attributes.add(name);
        });
        const entries = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        entries.filter(Boolean).forEach((material, index) => materials.add(String(material.name || `Material ${index}`)));
    };
    if (owner?.type === 'Terrain' && owner._terrainChunks instanceof Map) {
        owner._terrainChunks.forEach((record) => visit(record?.mesh));
        attributes.add('terrainPaintWeights');
    } else {
        owner?.mesh?.traverse?.(visit);
    }
    return { attributes: [...attributes].sort(), materials: [...materials].sort() };
}

function buildLayerEditor(owner, layer, stats, surfaceInfo) {
    const openSections = owner.gpuInstancer.editorOpenSections instanceof Set
        ? owner.gpuInstancer.editorOpenSections
        : (owner.gpuInstancer.editorOpenSections = new Set(['viewportTools', 'distribution']));
    const tool = owner.gpuInstancer.editorTool || 'none';
    const manual = layer.mode === 'manual';
    const collision = layer.collision || { enabled: false, meshNames: [], maxDistance: 60, friction: 1, restitution: 0 };
    const terrainLayers = Array.isArray(owner.terrainTextureLayers) ? owner.terrainTextureLayers : [];
    const selectedTerrainLayer = terrainLayers[Number(layer.mask.terrainLayer) || 0] || null;
    const terrainUsesTriplanar = !!selectedTerrainLayer && selectedTerrainLayer.mapping !== 'uv';
    const attributeOptions = surfaceInfo.attributes.length
        ? surfaceInfo.attributes.map((name) => `<option value="${escapeHtml(name)}" ${selected(layer.mask.attribute, name)}>${escapeHtml(name)}</option>`).join('')
        : `<option value="${escapeHtml(layer.mask.attribute)}">${escapeHtml(layer.mask.attribute)} (missing)</option>`;
    const materialOptions = surfaceInfo.materials.length
        ? surfaceInfo.materials.map((name) => `<label class="gpu-instance-check"><input type="checkbox" data-gpu-material="${escapeHtml(name)}" ${checked(layer.surface.materialNames.includes(name))}><span>${escapeHtml(name)}</span></label>`).join('')
        : '<span class="gpu-instance-note">No surface materials found.</span>';
    const scaleAxisRows = layer.transform.uniformScale
        ? `${row('Scale Min', numberInput('transform.scaleMin.0', layer.transform.scaleMin[0], '0.01', 'min="0.0001"'))}${row('Scale Max', numberInput('transform.scaleMax.0', layer.transform.scaleMax[0], '0.01', 'min="0.0001"'))}`
        : ['X', 'Y', 'Z'].map((axis, index) => row(`Scale ${axis}`, `<div class="gpu-instance-pair">${numberInput(`transform.scaleMin.${index}`, layer.transform.scaleMin[index], '0.01', 'min="0.0001"')}${numberInput(`transform.scaleMax.${index}`, layer.transform.scaleMax[index], '0.01', 'min="0.0001"')}</div>`)).join('');
    const sourceMeshOptions = Array.isArray(stats?.sourceMeshOptions) && stats.sourceMeshOptions.length > 0
        ? stats.sourceMeshOptions
        : (Array.isArray(stats?.sourceMeshNames) ? stats.sourceMeshNames.map((name) => ({ key: name, name })) : []);
    const colliderMeshOptions = sourceMeshOptions.length > 0
        ? sourceMeshOptions.map((entry) => {
            const key = String(entry?.key || entry?.name || '');
            const name = String(entry?.name || key || 'Mesh');
            const isSelected = collision.meshNames.includes(key) || collision.meshNames.includes(name);
            return `<label class="gpu-instance-check"><input type="checkbox" data-gpu-collider-mesh="${escapeHtml(key)}" ${checked(isSelected)}><span>${escapeHtml(name)}</span></label>`;
        }).join('')
        : `<span class="gpu-instance-note">${layer.modelPath ? 'Loading mesh list…' : 'Select a source .model first.'}</span>`;

    return `
        <div class="gpu-instance-layer-editor" data-gpu-layer-id="${escapeHtml(layer.id)}">
            ${row('Name', `<input class="ins-input gpu-instance-field" data-gpu-path="name" value="${escapeHtml(layer.name)}">`)}
            ${row('Source Model', `<div class="gpu-instance-path"><input class="ins-input gpu-instance-field" data-gpu-path="modelPath" value="${escapeHtml(layer.modelPath)}" placeholder="models/grass.model"><button type="button" id="gpu-instance-model-pick" class="gc-btn-small" title="Choose .model">...</button></div>`)}
            ${row('Mode', `<select class="ins-input gpu-instance-field" data-gpu-path="mode"><option value="manual" ${selected(layer.mode, 'manual')}>Manual</option><option value="scatter" ${selected(layer.mode, 'scatter')}>Surface Scatter</option></select>`)}

            ${manual ? subsection('Viewport Tools', `
                <div class="gpu-instance-tools">${TOOLS.map((entry) => `<button type="button" class="gpu-instance-tool ${tool === entry.id ? 'is-active' : ''}" data-gpu-tool="${entry.id}" title="${entry.label}" aria-label="${entry.label}" aria-pressed="${tool === entry.id}"><span style="--gpu-instance-icon:url('engine/editor/ui/icons/${entry.icon}')"></span></button>`).join('')}</div>
                ${row('Brush Radius', numberInput('brush.radius', layer.brush.radius, '0.1', 'min="0.05"'))}
                ${row('Paint Spacing', numberInput('brush.spacing', layer.brush.spacing, '0.05', 'min="0.01"'))}
                <div class="gpu-instance-note">Place, paint and erase are restricted to this object's surface. Select uses the standard transform gizmo. Delete removes the selected instance.</div>
            `, openSections.has('viewportTools'), 'viewportTools') : subsection('Distribution', `
                ${row('Density / m²', numberInput('density', layer.density, '0.05', 'min="0"'))}
                ${row('Max Instances', boundedSlider('maxInstances', layer.maxInstances, 0, 250000, 1))}
                ${row('Min Distance', numberInput('minDistance', layer.minDistance, '0.05', 'min="0"'))}
                ${row('Seed', numberInput('seed', layer.seed, '1'))}
                <div class="gpu-instance-actions"><button type="button" id="gpu-instance-regenerate" class="gc-btn-small">Regenerate</button><button type="button" id="gpu-instance-convert-manual" class="gc-btn-small">Convert to Manual</button></div>
            `, openSections.has('distribution'), 'distribution')}

            ${subsection('Surface Filters', `
                ${row('Slope Min°', boundedSlider('surface.slopeMin', layer.surface.slopeMin, 0, 180, 1))}
                ${row('Slope Max°', boundedSlider('surface.slopeMax', layer.surface.slopeMax, 0, 180, 1))}
                ${row('Height Filter', `<input class="gpu-instance-field" data-gpu-path="surface.heightEnabled" type="checkbox" ${checked(layer.surface.heightEnabled)}>`)}
                ${layer.surface.heightEnabled ? `${row('Height Min', numberInput('surface.heightMin', layer.surface.heightMin))}${row('Height Max', numberInput('surface.heightMax', layer.surface.heightMax))}` : ''}
                <div class="gpu-instance-label">Surface Materials</div><div class="gpu-instance-check-list">${materialOptions}</div>
                <div class="gpu-instance-note">With no material selected, every material is allowed.</div>
            `, openSections.has('surfaceFilters'), 'surfaceFilters')}

            ${subsection('Geometry Mask', `
                ${row('Source', `<select class="ins-input gpu-instance-field" data-gpu-path="mask.mode"><option value="none" ${selected(layer.mask.mode, 'none')}>None</option><option value="channel" ${selected(layer.mask.mode, 'channel')}>Vertex Attribute Channel</option><option value="color" ${selected(layer.mask.mode, 'color')}>Vertex Color Match</option>${owner.type === 'Terrain' ? `<option value="terrainLayer" ${selected(layer.mask.mode, 'terrainLayer')}>Terrain Paint Layer</option>` : ''}</select>`)}
                ${['channel', 'color'].includes(layer.mask.mode) ? row('Attribute', `<select class="ins-input gpu-instance-field" data-gpu-path="mask.attribute">${attributeOptions}</select>`) : ''}
                ${layer.mask.mode === 'channel' ? `${row('Channel', `<select class="ins-input gpu-instance-field" data-gpu-path="mask.channel">${['r', 'g', 'b', 'a', 'luminance'].map((name) => `<option value="${name}" ${selected(layer.mask.channel, name)}>${name.toUpperCase()}</option>`).join('')}</select>`)}${row('Threshold Min', boundedSlider('mask.min', layer.mask.min, 0, 1, 0.01))}${row('Threshold Max', boundedSlider('mask.max', layer.mask.max, 0, 1, 0.01))}` : ''}
                ${layer.mask.mode === 'color' ? `${row('Target Color', `<input class="gpu-instance-field" data-gpu-path="mask.targetColor" type="color" value="${escapeHtml(layer.mask.targetColor)}">`)}${row('Tolerance', boundedSlider('mask.tolerance', layer.mask.tolerance, 0, 1, 0.01))}` : ''}
                ${layer.mask.mode === 'terrainLayer' ? `${row('Paint Layer', `<select class="ins-input gpu-instance-field" data-gpu-path="mask.terrainLayer">${[0, 1, 2, 3].map((index) => `<option value="${index}" ${Number(layer.mask.terrainLayer) === index ? 'selected' : ''}>${escapeHtml(terrainLayers[index]?.name || `Layer ${index + 1}`)}</option>`).join('')}</select>`)}
                    ${row('Paint Min', boundedSlider('mask.min', layer.mask.min, 0, 1, 0.01))}
                    ${row('Paint Max', boundedSlider('mask.max', layer.mask.max, 0, 1, 0.01))}
                    ${row('Triplanar Filter', `<input class="gpu-instance-field" data-gpu-path="mask.triplanarEnabled" type="checkbox" ${checked(layer.mask.triplanarEnabled)}>`)}
                    ${layer.mask.triplanarEnabled ? `${row('Region', `<select class="ins-input gpu-instance-field" data-gpu-path="mask.triplanarRegion"><option value="top" ${selected(layer.mask.triplanarRegion, 'top')}>Top</option><option value="side" ${selected(layer.mask.triplanarRegion, 'side')}>Sides</option><option value="bottom" ${selected(layer.mask.triplanarRegion, 'bottom')}>Bottom</option></select>`)}${row('Min Region Weight', boundedSlider('mask.triplanarMinWeight', layer.mask.triplanarMinWeight, 0, 1, 0.01))}${terrainUsesTriplanar ? `<div class="gpu-instance-note">Uses the paint layer's triplanar blend${selectedTerrainLayer?.multiTexture ? ' and matches its MultiTexture region' : ''}.</div>` : '<div class="gpu-instance-note has-warning">The selected paint layer uses Planar UV. Choose a triplanar layer for this filter.</div>'}` : ''}` : ''}
                ${layer.mask.mode !== 'none' ? row('Invert', `<input class="gpu-instance-field" data-gpu-path="mask.invert" type="checkbox" ${checked(layer.mask.invert)}>`): ''}
            `, openSections.has('geometryMask'), 'geometryMask')}

            ${subsection('Rotation & Scale', `
                ${row('Align to Normal', boundedSlider('transform.alignToNormal', layer.transform.alignToNormal, 0, 1, 0.05))}
                ${row('Surface Offset', numberInput('transform.surfaceOffset', layer.transform.surfaceOffset, '0.01'))}
                ${row('Base Rotation X', boundedSlider('transform.baseRotation.0', layer.transform.baseRotation[0], -180, 180, 1))}
                ${row('Base Rotation Y', boundedSlider('transform.baseRotation.1', layer.transform.baseRotation[1], -180, 180, 1))}
                ${row('Base Rotation Z', boundedSlider('transform.baseRotation.2', layer.transform.baseRotation[2], -180, 180, 1))}
                ${row('Yaw Min', boundedSlider('transform.yawMin', layer.transform.yawMin, -360, 360, 1))}
                ${row('Yaw Max', boundedSlider('transform.yawMax', layer.transform.yawMax, -360, 360, 1))}
                ${row('Pitch Min', boundedSlider('transform.pitchMin', layer.transform.pitchMin, -180, 180, 1))}
                ${row('Pitch Max', boundedSlider('transform.pitchMax', layer.transform.pitchMax, -180, 180, 1))}
                ${row('Roll Min', boundedSlider('transform.rollMin', layer.transform.rollMin, -180, 180, 1))}
                ${row('Roll Max', boundedSlider('transform.rollMax', layer.transform.rollMax, -180, 180, 1))}
                ${row('Uniform Scale', `<input class="gpu-instance-field" data-gpu-path="transform.uniformScale" type="checkbox" ${checked(layer.transform.uniformScale)}>`)}
                ${scaleAxisRows}
            `, openSections.has('rotationScale'), 'rotationScale')}

            ${subsection('Rendering', `
                ${row('Cast Shadows', `<input class="gpu-instance-field" data-gpu-path="rendering.castShadow" type="checkbox" ${checked(layer.rendering.castShadow)}>`)}
                ${row('Receive Shadows', `<input class="gpu-instance-field" data-gpu-path="rendering.receiveShadow" type="checkbox" ${checked(layer.rendering.receiveShadow)}>`)}
                ${row('Frustum Culling', `<input class="gpu-instance-field" data-gpu-path="rendering.frustumCulling" type="checkbox" ${checked(layer.rendering.frustumCulling)}>`)}
                ${row('Distance LOD', `<input class="gpu-instance-field" data-gpu-path="rendering.lodEnabled" type="checkbox" ${checked(layer.rendering.lodEnabled)}>`)}
                ${layer.rendering.lodEnabled ? row('LOD Range', boundedSlider('rendering.lodDistance', layer.rendering.lodDistance, 1, 10000, 1)) : ''}
                <div class="gpu-instance-note">LOD uses a circular world-space range centered on the editor viewer or active game camera. Every instance inside the circle remains visible.</div>
            `, openSections.has('rendering'), 'rendering')}

            ${subsection('Static Collision', `
                ${row('Enabled', `<input class="gpu-instance-field" data-gpu-path="collision.enabled" type="checkbox" ${checked(collision.enabled)}>`)}
                ${collision.enabled ? `
                    ${row('Active Range', boundedSlider('collision.maxDistance', collision.maxDistance, 1, 10000, 1))}
                    ${row('Friction', boundedSlider('collision.friction', collision.friction, 0, 10, 0.05))}
                    ${row('Restitution', boundedSlider('collision.restitution', collision.restitution, 0, 1, 0.01))}
                    <div class="gpu-instance-label">Collider Mesh Picker</div>
                    <div class="gpu-instance-check-list" data-gpu-collider-mesh-list>${colliderMeshOptions}</div>
                    ${sourceMeshOptions.length > 0 ? '<div class="gpu-instance-actions"><button type="button" id="gpu-instance-collider-all" class="gc-btn-small">Select All</button><button type="button" id="gpu-instance-collider-none" class="gc-btn-small">Clear</button></div>' : ''}
                    <div class="gpu-instance-note">Selected meshes are merged into one static Rapier trimesh per nearby spatial cell. Cells are streamed around the active camera and dynamic or character bodies.</div>
                ` : '<div class="gpu-instance-note">Enable this for solid instances such as tree trunks. Visual-only foliage remains outside physics and camera collision queries.</div>'}
            `, openSections.has('collision'), 'collision')}

            <div class="gpu-instance-stats ${stats?.error ? 'has-error' : ''}">${stats?.error ? escapeHtml(stats.error) : `${Number(stats?.instances || 0).toLocaleString()} instances · ${Number(stats?.sourceMeshes || 0).toLocaleString()} source meshes · ${Number(stats?.drawCalls || 0).toLocaleString()} draw calls${collision.enabled ? ` · ${Number(stats?.activeColliders || 0).toLocaleString()} active collision cells` : ''}`}</div>
        </div>`;
}

export function buildGPUInstancerInspectorContent(owner, options = {}) {
    if (!owner?.gpuInstancer || !['GameObject', 'Terrain'].includes(owner.type)) return '';
    const createInspectorSection = options.createInspectorSection;
    if (typeof createInspectorSection !== 'function') return '';
    const instancer = owner.gpuInstancer;
    const active = instancer.getLayer(instancer.activeLayerId) || instancer.layers[0] || null;
    if (active && instancer.activeLayerId !== active.id) instancer.activeLayerId = active.id;
    const surfaceInfo = getSurfaceInfo(owner);
    const layerTabs = instancer.layers.map((layer) => `
        <button type="button" class="gpu-instance-layer-tab ${active?.id === layer.id ? 'is-active' : ''}" data-gpu-layer-select="${escapeHtml(layer.id)}" title="${escapeHtml(layer.name)}">
            <input type="checkbox" data-gpu-layer-enabled="${escapeHtml(layer.id)}" ${checked(layer.enabled)} aria-label="Enable ${escapeHtml(layer.name)}">
            <span>${escapeHtml(layer.name)}</span>
        </button>`).join('');
    const content = `
        <style>
            .gpu-instance-panel { display:flex; flex-direction:column; gap:7px; }
            .gpu-instance-topbar { display:flex; align-items:center; gap:6px; }
            .gpu-instance-topbar > label { display:flex; align-items:center; gap:5px; flex:1; color:var(--editor-text-soft); font-size:10px; }
            .gpu-instance-layer-list { display:flex; flex-direction:column; gap:3px; max-height:126px; overflow:auto; }
            .gpu-instance-layer-tab { min-width:0; display:flex; align-items:center; gap:6px; padding:5px 6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); color:var(--editor-text-soft); text-align:left; }
            .gpu-instance-layer-tab.is-active { border-color:var(--editor-accent); color:var(--editor-text); background:color-mix(in srgb, var(--editor-accent) 10%, var(--editor-input-bg)); }
            .gpu-instance-layer-tab span { min-width:0; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:10px; }
            .gpu-instance-layer-actions, .gpu-instance-actions { display:grid; grid-template-columns:1fr 1fr; gap:5px; }
            .gpu-instance-layer-editor { display:flex; flex-direction:column; gap:6px; }
            .gpu-instance-row { min-height:24px; display:grid; grid-template-columns:76px minmax(0,1fr); align-items:center; gap:7px; color:var(--editor-text-soft); font-size:10px; }
            .gpu-instance-row > input[type=checkbox] { justify-self:end; }
            .gpu-instance-path, .gpu-instance-pair { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:4px; min-width:0; }
            .gpu-instance-path { grid-template-columns:minmax(0,1fr) 28px; }
            .gpu-instance-slider-pair { display:grid; grid-template-columns:minmax(0,1fr) 58px; align-items:center; gap:5px; min-width:0; }
            .gpu-instance-slider { width:100%; min-width:0; height:4px; padding:0; accent-color:var(--editor-accent); }
            .gpu-instance-slider-number { min-width:0; width:100%; text-align:right; }
            .gpu-instance-triple { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; }
            .gpu-instance-triple label { display:flex; align-items:center; gap:2px; color:var(--editor-text-soft); font-size:8px; }
            .gpu-instance-triple input { min-width:0; }
            .gpu-instance-subsection { border:1px solid var(--editor-border); border-radius:3px; overflow:hidden; background:var(--editor-surface-1); }
            .gpu-instance-subsection > summary { cursor:pointer; list-style:none; padding:6px 7px; background:var(--editor-surface-2); color:var(--editor-text); font-size:9px; font-weight:600; letter-spacing:.25px; text-transform:uppercase; }
            .gpu-instance-subsection > summary::-webkit-details-marker { display:none; }
            .gpu-instance-subsection > summary::before { content:'▸'; display:inline-block; width:12px; color:var(--editor-text-soft); }
            .gpu-instance-subsection[open] > summary::before { transform:rotate(90deg); }
            .gpu-instance-subsection-body { display:flex; flex-direction:column; gap:5px; padding:7px; border-top:1px solid var(--editor-border); }
            .gpu-instance-tools { display:grid; grid-template-columns:repeat(5,1fr); gap:4px; }
            .gpu-instance-tool { height:30px; display:grid; place-items:center; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); color:var(--editor-text-soft); }
            .gpu-instance-tool:hover, .gpu-instance-tool.is-active { color:var(--editor-accent); border-color:var(--editor-accent); }
            .gpu-instance-tool span { width:17px; height:17px; display:block; background:currentColor; -webkit-mask:var(--gpu-instance-icon) center/contain no-repeat; mask:var(--gpu-instance-icon) center/contain no-repeat; }
            .gpu-instance-check-list { display:flex; flex-direction:column; gap:3px; max-height:100px; overflow:auto; }
            .gpu-instance-check { display:flex; align-items:center; gap:5px; color:var(--editor-text-soft); font-size:9px; }
            .gpu-instance-label { margin-top:3px; color:var(--editor-text); font-size:9px; font-weight:600; text-transform:uppercase; }
            .gpu-instance-note { padding:5px; border-left:2px solid var(--editor-border-strong); background:var(--editor-input-bg); color:var(--editor-text-soft); font-size:9px; line-height:1.35; }
            .gpu-instance-note.has-warning { border-left-color:var(--editor-warning,#d39b3a); }
            .gpu-instance-stats { padding:6px; border:1px solid var(--editor-border); border-radius:3px; background:var(--editor-input-bg); color:var(--editor-text-soft); font-size:9px; line-height:1.35; }
            .gpu-instance-stats.has-error { border-color:var(--editor-danger,#b84b4b); color:var(--editor-danger,#e16a6a); }
        </style>
        <div class="gpu-instance-panel">
            <div class="gpu-instance-topbar"><label><input id="gpu-instance-enabled" type="checkbox" ${checked(instancer.enabled)}> Enabled</label><button type="button" id="gpu-instance-add-layer" class="gc-btn-small">+ Layer</button></div>
            ${instancer.layers.length ? `<div class="gpu-instance-layer-list">${layerTabs}</div><div class="gpu-instance-layer-actions"><button type="button" id="gpu-instance-duplicate-layer" class="gc-btn-small">Duplicate</button><button type="button" id="gpu-instance-remove-layer" class="gc-btn-small">Remove</button></div>${buildLayerEditor(owner, active, instancer.statsByLayer.get(active.id), surfaceInfo)}` : '<div class="gpu-instance-note">Add a layer, select a static .model and choose Manual or Surface Scatter distribution.</div>'}
        </div>`;
    return createInspectorSection('GPU Instancer', content, 'gpuInstancer');
}

function setNestedPatch(patch, path, value) {
    const parts = String(path).split('.');
    let target = patch;
    for (let index = 0; index < parts.length - 1; index += 1) {
        const key = parts[index];
        const nextIsIndex = /^\d+$/.test(parts[index + 1]);
        if (target[key] == null) target[key] = nextIsIndex ? [] : {};
        target = target[key];
    }
    target[parts.at(-1)] = value;
}

function inputValue(input) {
    if (input.type === 'checkbox') return input.checked;
    if (input.type === 'number' || input.tagName === 'SELECT' && /^-?\d+(\.\d+)?$/.test(input.value)) return Number(input.value);
    return input.value;
}

export function bindGPUInstancerInspectorControls(owner, options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || windowRef?.document || globalThis.document;
    if (!owner?.gpuInstancer || !windowRef || !documentRef) return null;
    const instancer = owner.gpuInstancer;
    const active = instancer.getLayer(instancer.activeLayerId) || instancer.layers[0] || null;
    const viewport = createGPUInstanceViewportController({
        windowRef, documentRef, engine: options.engine || windowRef.engineRef,
        rebuildInspector: options.rebuildInspector, markSceneDirty: options.markSceneDirty
    });
    viewport?.setTarget(owner, active?.id || null);
    const byId = (id) => documentRef.getElementById(id);
    const dirty = () => (options.markSceneDirty || windowRef.markSceneDirty)?.();
    const rebuild = () => (options.rebuildInspector || windowRef.rebuildInspector)?.();

    byId('gpu-instance-enabled')?.addEventListener('change', (event) => {
        instancer.enabled = event.target.checked;
        dirty();
    });
    byId('gpu-instance-add-layer')?.addEventListener('click', () => {
        instancer.addLayer();
        dirty(); rebuild();
    });
    byId('gpu-instance-remove-layer')?.addEventListener('click', () => {
        if (!active) return;
        instancer.removeLayer(active.id);
        viewport?.setTool('none');
        dirty(); rebuild();
    });
    byId('gpu-instance-duplicate-layer')?.addEventListener('click', () => {
        if (!active) return;
        const copy = JSON.parse(JSON.stringify(active));
        delete copy.id;
        copy.name = `${active.name} Copy`;
        copy.manualInstances = copy.manualInstances.map((entry) => ({ ...entry, id: undefined }));
        instancer.addLayer(copy);
        dirty(); rebuild();
    });
    (documentRef.querySelectorAll?.('[data-gpu-layer-select]') || []).forEach((button) => {
        button.addEventListener('click', (event) => {
            if (event.target.matches('[data-gpu-layer-enabled]')) return;
            instancer.activeLayerId = button.dataset.gpuLayerSelect;
            viewport?.setTool('none');
            dirty(); rebuild();
        });
    });
    (documentRef.querySelectorAll?.('[data-gpu-layer-enabled]') || []).forEach((input) => {
        input.addEventListener('click', (event) => event.stopPropagation());
        input.addEventListener('change', () => {
            instancer.updateLayer(input.dataset.gpuLayerEnabled, { enabled: input.checked });
            dirty();
        });
    });
    if (!active) return viewport;

    (documentRef.querySelectorAll?.('.gpu-instance-subsection[data-gpu-section]') || []).forEach((details) => {
        details.addEventListener('toggle', () => {
            if (!(instancer.editorOpenSections instanceof Set)) instancer.editorOpenSections = new Set();
            const key = details.dataset.gpuSection;
            if (details.open) instancer.editorOpenSections.add(key);
            else instancer.editorOpenSections.delete(key);
        });
    });

    (documentRef.querySelectorAll?.('.gpu-instance-field[data-gpu-path]') || []).forEach((input) => {
        input.addEventListener('change', () => {
            const patch = {};
            const path = input.dataset.gpuPath;
            if (path === 'modelPath') {
                const projectRoot = windowRef.projectRoot || instancer.engine?.projectRoot || '';
                const restrictedPath = resolveGPUInstanceModelPath(input.value, projectRoot);
                if (!restrictedPath) {
                    input.value = active.modelPath;
                    (options.showToast || windowRef.showToast)?.('Instance models must be .model files inside the project models folder.', 'warning');
                    return;
                }
                patch.modelPath = restrictedPath;
                patch.collision = { ...active.collision, meshNames: [] };
            }
            const vectorMatch = path.match(/^transform\.(baseRotation|scaleMin|scaleMax)\.(\d)$/);
            if (path === 'modelPath') {
                // The validated path is already in the patch.
            } else if (vectorMatch) {
                patch.transform = {
                    [vectorMatch[1]]: [...active.transform[vectorMatch[1]]]
                };
                patch.transform[vectorMatch[1]][Number(vectorMatch[2])] = inputValue(input);
            } else {
                setNestedPatch(patch, path, inputValue(input));
            }
            if (path === 'transform.scaleMin.0' && active.transform.uniformScale) patch.transform.scaleMin = [Number(input.value), Number(input.value), Number(input.value)];
            if (path === 'transform.scaleMax.0' && active.transform.uniformScale) patch.transform.scaleMax = [Number(input.value), Number(input.value), Number(input.value)];
            instancer.updateLayer(active.id, patch);
            dirty();
            if (['mode', 'mask.mode', 'mask.terrainLayer', 'mask.triplanarEnabled', 'surface.heightEnabled', 'transform.uniformScale', 'rendering.lodEnabled', 'collision.enabled'].includes(path)) rebuild();
        });
    });
    (documentRef.querySelectorAll?.('[data-gpu-slider-for]') || []).forEach((slider) => {
        const path = slider.dataset.gpuSliderFor;
        const number = [...(documentRef.querySelectorAll?.('.gpu-instance-slider-number[data-gpu-path]') || [])]
            .find((entry) => entry.dataset.gpuPath === path);
        if (!number) return;
        slider.addEventListener('input', () => { number.value = slider.value; });
        slider.addEventListener('change', () => {
            number.value = slider.value;
            const EventConstructor = windowRef.Event || globalThis.Event;
            if (EventConstructor) number.dispatchEvent(new EventConstructor('change', { bubbles: true }));
        });
        number.addEventListener('input', () => { slider.value = number.value; });
    });
    (documentRef.querySelectorAll?.('[data-gpu-material]') || []).forEach((input) => {
        input.addEventListener('change', () => {
            const values = [...documentRef.querySelectorAll('[data-gpu-material]:checked')].map((entry) => entry.dataset.gpuMaterial);
            instancer.updateLayer(active.id, { surface: { materialNames: values } });
            dirty();
        });
    });
    const updateColliderMeshes = (values) => {
        instancer.updateLayer(active.id, { collision: { meshNames: values } });
        dirty();
    };
    (documentRef.querySelectorAll?.('[data-gpu-collider-mesh]') || []).forEach((input) => {
        input.addEventListener('change', () => {
            const values = [...documentRef.querySelectorAll('[data-gpu-collider-mesh]:checked')]
                .map((entry) => entry.dataset.gpuColliderMesh)
                .filter(Boolean);
            updateColliderMeshes(values);
        });
    });
    byId('gpu-instance-collider-all')?.addEventListener('click', () => {
        const values = [...documentRef.querySelectorAll('[data-gpu-collider-mesh]')]
            .map((entry) => entry.dataset.gpuColliderMesh)
            .filter(Boolean);
        updateColliderMeshes(values);
        rebuild();
    });
    byId('gpu-instance-collider-none')?.addEventListener('click', () => {
        updateColliderMeshes([]);
        rebuild();
    });
    (documentRef.querySelectorAll?.('[data-gpu-tool]') || []).forEach((button) => {
        button.addEventListener('click', () => {
            viewport?.setTarget(owner, active.id);
            viewport?.setTool(button.dataset.gpuTool);
            if (button.dataset.gpuTool !== 'none') {
                owner.terrainEditEnabled = false;
                owner.terrainTexturePaintEnabled = false;
            }
            rebuild();
        });
    });
    byId('gpu-instance-regenerate')?.addEventListener('click', () => {
        instancer.updateLayer(active.id, { seed: active.seed + 1 });
        dirty(); rebuild();
    });
    byId('gpu-instance-convert-manual')?.addEventListener('click', () => {
        if (!instancer.convertLayerToManual(active.id)) return;
        dirty(); rebuild();
    });
    byId('gpu-instance-model-pick')?.addEventListener('click', () => {
        const projectRoot = String(windowRef.projectRoot || instancer.engine?.projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
        if (!projectRoot) {
            (options.showToast || windowRef.showToast)?.('Open a project before choosing an instance model.', 'warning');
            return;
        }
        const modelsRoot = `${projectRoot}/models`;
        windowRef.showPicker?.('Select Instance Model (.model)', modelsRoot, (pickedPath) => {
            if (!pickedPath) return;
            const relative = resolveGPUInstanceModelPath(pickedPath, projectRoot);
            if (!relative) {
                (options.showToast || windowRef.showToast)?.('Choose a .model inside the project models folder.', 'warning');
                return;
            }
            instancer.updateLayer(active.id, { modelPath: relative, collision: { meshNames: [] } });
            dirty(); rebuild();
        }, ['.model'], {
            rootPath: modelsRoot,
            rootLabel: 'Models',
            confirmLabel: 'Select Model'
        });
    });
    return viewport;
}
