const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const normalizeSpriteSheetPath = (value) => String(value || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
const isTextureCategoryPath = (value) => {
    const path = normalizeSpriteSheetPath(value);
    return /^textures\/[^/]/i.test(path) && !path.split('/').includes('..');
};

export function buildSpriteInspectorContent(object, createInspectorSection) {
    if (object?.type !== 'SpriteObj') return '';
    const animations = object.spriteAnimations;
    const activeIndex = Math.max(0, animations.findIndex(animation => animation.name === object.spriteActiveAnimation));
    const selectedIndex = Math.max(0, Math.min(animations.length - 1, object._spriteEditorIndex ?? activeIndex));
    const selected = animations[selectedIndex];
    const materialPath = object.materialSlots[0] || '';
    const animationList = animations.map((animation, index) => `
        <div class="sprite-animation-item ${index === selectedIndex ? 'is-selected' : ''}">
            <button type="button" class="sprite-animation-select" data-sprite-action="select" data-index="${index}" aria-current="${index === selectedIndex ? 'true' : 'false'}">${escapeHtml(animation.name)}</button>
            <div class="sprite-animation-actions">
                <button type="button" class="sprite-icon-button" data-sprite-action="up" data-index="${index}" title="Move animation up" aria-label="Move ${escapeHtml(animation.name)} up" ${index === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="sprite-icon-button" data-sprite-action="down" data-index="${index}" title="Move animation down" aria-label="Move ${escapeHtml(animation.name)} down" ${index === animations.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="sprite-icon-button sprite-remove-button" data-sprite-action="remove" data-index="${index}" title="Remove animation" aria-label="Remove ${escapeHtml(animation.name)}">×</button>
            </div>
        </div>`).join('');
    const layers = selected?.layers.map((layer, index) => `
        <div class="sprite-layer-item">
            <div class="sprite-layer-heading">
                <label class="sprite-check"><input type="checkbox" data-sprite-field="layer-visible" data-index="${index}" ${layer.visible ? 'checked' : ''} aria-label="Show ${escapeHtml(layer.name)}"></label>
                <input class="sprite-input sprite-layer-name" type="text" data-sprite-field="layer-name" data-index="${index}" value="${escapeHtml(layer.name)}" aria-label="Layer name">
                <button type="button" class="sprite-icon-button sprite-remove-button" data-sprite-action="remove-layer" data-index="${index}" title="Remove layer" aria-label="Remove ${escapeHtml(layer.name)}">×</button>
            </div>
            <div class="sprite-path-row">
                <input class="sprite-input" type="text" data-sprite-field="layer-path" data-index="${index}" value="${escapeHtml(layer.path)}" placeholder="Choose a sprite sheet image" aria-label="Sprite sheet path">
                <button type="button" class="sprite-pick-button" data-sprite-action="pick-layer" data-index="${index}" title="Choose image">Browse</button>
            </div>
        </div>`).join('') || '<div class="sprite-empty-state">No sprite sheets yet. Add a layer to display an image.</div>';
    const directionLabels = { 2: ['→ Right', '← Left'], 4: ['→ Right', '← Left', '↓ Down', '↑ Up'],
        8: ['→ Right', '↘ Down right', '↓ Down', '↙ Down left', '← Left', '↖ Up left', '↑ Up', '↗ Up right'] };
    const directionSymbols = { 1: ['1'], 2: ['→', '←'], 4: ['→', '←', '↓', '↑'],
        8: ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'] };
    const rangeRows = selected?.ranges.map((range, index) => `
        <div class="sprite-range-row">
            <button type="button" class="sprite-direction-button ${Math.min(object.spriteDirection, selected.directions - 1) === index ? 'is-active' : ''}" data-sprite-action="preview-direction" data-index="${index}" title="${selected.directions === 1 ? 'Direction 1' : directionLabels[selected.directions]?.[index]}" aria-label="Preview ${selected.directions === 1 ? 'Direction 1' : directionLabels[selected.directions]?.[index]}" aria-pressed="${Math.min(object.spriteDirection, selected.directions - 1) === index ? 'true' : 'false'}">${directionSymbols[selected.directions][index]}</button>
            <label class="sprite-field">Start<input class="sprite-input" type="number" min="1" data-sprite-field="range-start" data-index="${index}" value="${range.start}"></label>
            <label class="sprite-field">End<input class="sprite-input" type="number" min="1" data-sprite-field="range-end" data-index="${index}" value="${range.end}"></label>
        </div>`).join('') || '';
    const content = `
        <div class="sprite-inspector">
            <div class="sprite-group-header"><span class="sprite-group-title">Animations <span class="sprite-count">${animations.length}</span></span><button type="button" class="sprite-add-button" data-sprite-action="add">+ Add animation</button></div>
            <div class="sprite-animation-list">${animationList || '<div class="sprite-empty-state">Add an animation to begin.</div>'}</div>
            ${selected ? `<div class="sprite-edit-panel">
                <div class="sprite-edit-heading">Editing <strong>${escapeHtml(selected.name)}</strong></div>
                <div class="sprite-name-row"><label class="sprite-field">Animation name<input class="sprite-input" type="text" data-sprite-field="name" value="${escapeHtml(selected.name)}"></label>
                    <label class="sprite-active-toggle"><input type="radio" name="sprite-active" data-sprite-field="active" ${object.spriteActiveAnimation === selected.name ? 'checked' : ''}> Active</label></div>
                <div class="sprite-divider"></div>
                <div class="sprite-group-header"><span class="sprite-group-title">Sprite sheet layers</span><button type="button" class="sprite-add-button" data-sprite-action="add-layer">+ Add layer</button></div>
                <div class="sprite-layer-list">${layers}</div>
                <div class="sprite-divider"></div>
                <div class="sprite-group-title">Sheet layout</div>
                <div class="sprite-grid-two"><label class="sprite-field">Rows<input class="sprite-input" type="number" min="1" data-sprite-field="rows" value="${selected.rows}"></label>
                    <label class="sprite-field">Columns<input class="sprite-input" type="number" min="1" data-sprite-field="columns" value="${selected.columns}"></label></div>
                <div class="sprite-divider"></div>
                <div class="sprite-group-title">Playback</div>
                <div class="sprite-playback-grid"><label class="sprite-field">Directions<select class="sprite-input" data-sprite-field="directions">${[1,2,4,8].map(count => `<option value="${count}" ${selected.directions === count ? 'selected' : ''}>${count}</option>`).join('')}</select></label>
                    <label class="sprite-field">Frames / sec<input class="sprite-input" type="number" min="0" step="0.1" data-sprite-field="fps" value="${selected.fps}"></label>
                    <label class="sprite-field">Speed<input class="sprite-input" type="number" step="any" data-sprite-field="speed" value="${selected.speed}" title="Playback multiplier: 1 = normal, 0 = paused, negative = reverse"></label>
                    <div class="sprite-playback-toggles">
                        <label class="sprite-loop-toggle"><input type="checkbox" data-sprite-field="loop" ${selected.loop ? 'checked' : ''}> Loop</label>
                        <label class="sprite-loop-toggle" title="Mirror the sprite horizontally when the object moves left; vertical movement does not change its facing"><input type="checkbox" data-sprite-field="flip" ${selected.flip ? 'checked' : ''}> Flip</label>
                    </div></div>
                <div class="sprite-range-heading"><span class="sprite-group-title">Frame ranges</span><span>Frames start at 1</span></div>
                <label class="sprite-loop-toggle sprite-range-preview"><input type="checkbox" data-sprite-field="editor-preview" ${object.editorPreviewPlaying !== false ? 'checked' : ''}> Preview</label>
                <div class="sprite-range-list">${rangeRows}</div>
                <div class="sprite-help">Frames run left to right, then top to bottom. All layers share these ranges.</div>
            </div>` : ''}
            <div class="sprite-material-panel">
                <div class="sprite-group-title">Material</div>
                <div class="sprite-material-row"><input class="sprite-input" type="text" data-sprite-field="material" value="${escapeHtml(materialPath)}" placeholder="Built-in Standard (default)" aria-label="Material path">
                    <button type="button" class="sprite-pick-button" data-sprite-action="pick-material">Browse</button>
                    ${materialPath ? '<button type="button" class="sprite-icon-button" data-sprite-action="reset-material" title="Use default material" aria-label="Use default material">×</button>' : ''}</div>
                <div class="sprite-help">${materialPath ? 'Using a project material.' : 'Using the built-in lit Standard material.'}</div>
            </div>
        </div>`;
    return createInspectorSection('Sprite animations', content, 'spriteAnimations');
}

export function bindSpriteInspectorControls(object, options = {}) {
    if (object?.type !== 'SpriteObj') return;
    const documentRef = options.documentRef || globalThis.document;
    const windowRef = options.windowRef || globalThis.window;
    const root = documentRef.getElementById('section-spriteAnimations');
    if (!root) return;
    const redraw = () => { options.markSceneDirty?.(); options.rebuildInspector?.(); };
    const selectedIndex = () => Math.max(0, Math.min(object.spriteAnimations.length - 1,
        object._spriteEditorIndex ?? object.spriteAnimations.findIndex(animation => animation.name === object.spriteActiveAnimation)));
    const selected = () => object.spriteAnimations[selectedIndex()];
    const commit = (callback) => {
        callback();
        object.setAnimations(object.spriteAnimations);
        redraw();
    };
    root.querySelectorAll('[data-sprite-action]').forEach(button => button.addEventListener('click', () => {
        const action = button.dataset.spriteAction;
        const index = Number(button.dataset.index);
        if (action === 'preview-direction') { object.setDirection(index); redraw(); return; }
        if (action === 'select') {
            object._spriteEditorIndex = index;
            object.play(object.spriteAnimations[index].name);
            object.setDirection(0);
            redraw();
            return;
        }
        if (action === 'pick-layer' || action === 'pick-material') {
            const projectRoot = String(options.projectRoot || '').replace(/\\/g, '/').replace(/\/+$/, '');
            const image = action === 'pick-layer';
            const categoryRoot = projectRoot ? `${projectRoot}/${image ? 'textures' : 'materials'}` : '';
            const extensions = image ? ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'] : ['.mat'];
            options.showPicker?.(image ? 'Select Sprite Sheet' : 'Select Material', categoryRoot || projectRoot || 'C:/', path => {
                if (!path) return;
                const relative = normalizeSpriteSheetPath(options.relativizePath?.(String(path).replace(/\\/g, '/')) || path);
                if (image && !isTextureCategoryPath(relative)) {
                    windowRef?.showToast?.('Choose a sprite sheet from Textures.', 'warning');
                    return;
                }
                if (image) commit(() => { selected().layers[index].path = relative; });
                else commit(() => { object.materialSlots[0] = relative; });
            }, extensions, { rootPath: categoryRoot || null, rootLabel: image ? 'Textures' : 'Materials' });
            return;
        }
        commit(() => {
            const animations = object.spriteAnimations;
            if (action === 'add') {
                const names = new Set(animations.map(item => item.name));
                let name = 'Animation';
                for (let suffix = 2; names.has(name); suffix++) name = `Animation ${suffix}`;
                animations.push({ name, columns: 1, rows: 1, directions: 1, fps: 8, speed: 1, loop: true, flip: false,
                    ranges: [{ start: 1, end: 1 }], layers: [] });
                object._spriteEditorIndex = animations.length - 1;
            } else if (action === 'remove') {
                animations.splice(index, 1);
                object._spriteEditorIndex = Math.max(0, Math.min(index, animations.length - 1));
            } else if (action === 'up' && index > 0) {
                [animations[index - 1], animations[index]] = [animations[index], animations[index - 1]];
                object._spriteEditorIndex = index - 1;
            } else if (action === 'down' && index < animations.length - 1) {
                [animations[index + 1], animations[index]] = [animations[index], animations[index + 1]];
                object._spriteEditorIndex = index + 1;
            } else if (action === 'add-layer') {
                const layers = selected().layers;
                layers.push({ name: `Layer ${layers.length + 1}`, path: '', visible: true });
            } else if (action === 'remove-layer') selected().layers.splice(index, 1);
            else if (action === 'reset-material') object.materialSlots[0] = null;
        });
    }));
    root.querySelectorAll('[data-sprite-field]').forEach(input => input.addEventListener('change', () => {
        const field = input.dataset.spriteField;
        const index = Number(input.dataset.index);
        if (field === 'active') { object.play(selected().name); redraw(); return; }
        if (field === 'editor-preview') { object.editorPreviewPlaying = input.checked; options.rebuildInspector?.(); return; }
        if (field === 'speed') {
            if (object.setAnimationSpeed(selected()?.name, input.value)) redraw();
            else input.value = String(selected()?.speed ?? 1);
            return;
        }
        if (field === 'layer-path' && input.value.trim() && !isTextureCategoryPath(input.value)) {
            windowRef?.showToast?.('Sprite sheets must be inside Textures.', 'warning');
            input.value = selected()?.layers[index]?.path || '';
            return;
        }
        commit(() => {
            if (field === 'material') { object.materialSlots[0] = input.value.trim(); return; }
            const animation = selected();
            if (!animation) return;
            if (field === 'name') {
                const oldName = animation.name;
                const name = input.value.trim();
                if (name && !object.spriteAnimations.some(item => item !== animation && item.name === name)) {
                    animation.name = name;
                    if (object.spriteActiveAnimation === oldName) object.spriteActiveAnimation = name;
                }
            } else if (field === 'rows' || field === 'columns') animation[field] = Math.max(1, Math.floor(Number(input.value) || 1));
            else if (field === 'fps') animation.fps = Math.max(0, Number(input.value) || 0);
            else if (field === 'loop') animation.loop = input.checked;
            else if (field === 'flip') animation.flip = input.checked;
            else if (field === 'directions') {
                animation.directions = Number(input.value);
                while (animation.ranges.length < animation.directions) animation.ranges.push({ start: 1, end: 1 });
                animation.ranges.length = animation.directions;
            } else if (field === 'range-start' || field === 'range-end') {
                animation.ranges[index][field === 'range-start' ? 'start' : 'end'] = Math.max(1, Math.floor(Number(input.value) || 1));
            } else if (field === 'layer-name') animation.layers[index].name = input.value.trim() || `Layer ${index + 1}`;
            else if (field === 'layer-path') animation.layers[index].path = normalizeSpriteSheetPath(input.value);
            else if (field === 'layer-visible') animation.layers[index].visible = input.checked;
        });
    }));
}
