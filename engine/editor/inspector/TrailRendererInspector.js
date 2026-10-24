const escapeAttribute = (value) => String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function buildTrailRendererInspectorContent(obj, createInspectorSection, ui) {
    if (obj?.type !== 'TrailRenderer' || !createInspectorSection || !ui) return '';
    const number = (id, value, step, min, max = '') => ui.input(
        id, value, 'number', `step="${step}" min="${min}"${max === '' ? '' : ` max="${max}"`}`
    );
    const row = (label, content) => ui.row(label, content);
    const section = (title, content) => `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--editor-border)">
        <div style="font-size:11px;font-weight:700;color:var(--editor-text-soft);margin-bottom:8px">${title}</div>${content}</div>`;
    return createInspectorSection('Trail Renderer', `
        ${section('Trail', `
            ${row('Emitting', ui.checkbox('inspector-trail-enabled', obj.trailEnabled !== false))}
            ${row('Lifetime', number('inspector-trail-lifetime', obj.lifetime, 0.05, 0.016))}
            ${row('Min Distance', number('inspector-trail-distance', obj.minDistance, 0.01, 0.001))}
            ${row('Max Points', number('inspector-trail-points', obj.maxPoints, 1, 2, 2048))}
            ${row('Divisions', number('inspector-trail-divisions', obj.subdivisions, 1, 1, 12))}
            ${row('Space', ui.select('inspector-trail-space', [
                { value: 'world', label: 'World' }, { value: 'local', label: 'Local' }
            ], obj.space))}
        `)}
        ${section('Shape', `
            ${row('Shape', ui.select('inspector-trail-shape', [
                { value: 'ribbon', label: 'Ribbon' }, { value: 'tube', label: 'Tube' }
            ], obj.shape))}
            ${obj.shape === 'tube'
                ? row('Radial Sides', number('inspector-trail-sides', obj.radialSegments, 1, 3, 16))
                : row('Alignment', ui.select('inspector-trail-alignment', [
                    { value: 'view', label: 'View' }, { value: 'transform', label: 'Transform' }
                ], obj.alignment))}
            ${row('Start Width', number('inspector-trail-start-width', obj.startWidth, 0.01, 0))}
            ${row('End Width', number('inspector-trail-end-width', obj.endWidth, 0.01, 0))}
        `)}
        ${section('Appearance', `
            ${row('Start Color', ui.color('inspector-trail-start-color', '#' + Number(obj.startColor).toString(16).padStart(6, '0')))}
            ${row('End Color', ui.color('inspector-trail-end-color', '#' + Number(obj.endColor).toString(16).padStart(6, '0')))}
            ${row('Start Opacity', number('inspector-trail-start-opacity', obj.startOpacity, 0.01, 0, 1))}
            ${row('End Opacity', number('inspector-trail-end-opacity', obj.endOpacity, 0.01, 0, 1))}
            ${ui.field('Texture', `<div style="display:flex;gap:4px;width:100%">
                <input id="inspector-trail-texture" class="ins-input" style="flex:1;min-width:0" value="${escapeAttribute(obj.texturePath)}">
                <button id="inspector-trail-texture-pick" type="button" class="tool-btn">Browse</button>
            </div>`)}
            ${row('Texture Mode', ui.select('inspector-trail-texture-mode', [
                { value: 'stretch', label: 'Stretch' }, { value: 'tile', label: 'Tile' }
            ], obj.textureMode))}
            ${obj.textureMode === 'tile' ? row('Tile Length', number('inspector-trail-tile-length', obj.tileLength, 0.1, 0.01)) : ''}
            ${row('Blend Mode', ui.select('inspector-trail-blend', [
                { value: 'normal', label: 'Normal' }, { value: 'add', label: 'Add' },
                { value: 'multiply', label: 'Multiply' }
            ], obj.blendMode))}
        `)}
        <button id="inspector-trail-clear" type="button" class="ins-tag-add-btn" style="width:100%;margin-top:10px">Clear Trail</button>
    `, 'trailRenderer');
}

export function bindTrailRendererInspectorControls(obj, context) {
    if (obj?.type !== 'TrailRenderer') return;
    const { documentRef, engine, markSceneDirty, refreshInspector, showPicker, projectRoot, relativizePath } = context;
    const bind = (id, apply) => documentRef.getElementById(id)?.addEventListener('change', (event) => {
        apply(event.target);
        markSceneDirty();
    });
    const numeric = (id, key, min, max, integer = false) => bind(id, (input) => {
        const parsed = Number(input.value);
        if (!Number.isFinite(parsed)) { input.value = String(obj[key]); return; }
        obj[key] = Math.min(max, Math.max(min, integer ? Math.floor(parsed) : parsed));
        input.value = String(obj[key]);
    });
    bind('inspector-trail-enabled', (input) => { obj.trailEnabled = input.checked; });
    numeric('inspector-trail-lifetime', 'lifetime', 0.016, 3600);
    numeric('inspector-trail-distance', 'minDistance', 0.001, 100);
    numeric('inspector-trail-points', 'maxPoints', 2, 2048, true);
    numeric('inspector-trail-divisions', 'subdivisions', 1, 12, true);
    numeric('inspector-trail-sides', 'radialSegments', 3, 16, true);
    numeric('inspector-trail-start-width', 'startWidth', 0, 100);
    numeric('inspector-trail-end-width', 'endWidth', 0, 100);
    numeric('inspector-trail-start-opacity', 'startOpacity', 0, 1);
    numeric('inspector-trail-end-opacity', 'endOpacity', 0, 1);
    numeric('inspector-trail-tile-length', 'tileLength', 0.01, 10000);
    for (const [id, key] of [
        ['inspector-trail-start-color', 'startColor'], ['inspector-trail-end-color', 'endColor']
    ]) bind(id, (input) => { obj[key] = Number.parseInt(input.value.slice(1), 16); });
    for (const [id, key, values] of [
        ['inspector-trail-space', 'space', ['local', 'world']],
        ['inspector-trail-shape', 'shape', ['ribbon', 'tube']],
        ['inspector-trail-alignment', 'alignment', ['view', 'transform']],
        ['inspector-trail-texture-mode', 'textureMode', ['stretch', 'tile']]
    ]) bind(id, (input) => {
        if (!values.includes(input.value)) return;
        obj[key] = input.value;
        if (key === 'shape' || key === 'textureMode') refreshInspector();
    });
    bind('inspector-trail-blend', (input) => obj.setBlendMode(input.value));
    const setTexture = (path) => {
        obj.setTexturePath(relativizePath(String(path || '').replace(/\\/g, '/')), engine);
        const input = documentRef.getElementById('inspector-trail-texture');
        if (input) input.value = obj.texturePath;
        markSceneDirty();
    };
    documentRef.getElementById('inspector-trail-texture')?.addEventListener('change', (event) => {
        setTexture(event.target.value);
    });
    documentRef.getElementById('inspector-trail-texture-pick')?.addEventListener('click', () => {
        const root = projectRoot || '';
        showPicker('Select Trail Texture', root ? `${root}/textures` : 'C:/', setTexture,
            ['.png', '.jpg', '.jpeg', '.webp'], { rootPath: root || null, rootLabel: root ? 'project' : '' });
    });
    documentRef.getElementById('inspector-trail-clear')?.addEventListener('click', () => obj.clearTrail());
}
