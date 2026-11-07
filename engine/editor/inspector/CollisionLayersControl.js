import { collisionBits, DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK } from '../../core/physics/CollisionGroups.js';

const ACTIVE = 'background:#5b7f9c;color:#fff;';
const INACTIVE = 'background:#252525;color:#aaa;';

export function buildCollisionLayersControl(prefix, object) {
    const controls = ['collisionGroup', 'collisionMask'].map((property) => {
        const value = collisionBits(object[property], property === 'collisionGroup' ? DEFAULT_COLLISION_GROUP : DEFAULT_COLLISION_MASK);
        const label = property === 'collisionGroup' ? 'Collision Group' : 'Collision Mask';
        const buttons = Array.from({ length: 16 }, (_, bit) => {
            const selected = (value & (1 << bit)) !== 0;
            return `<button type="button" data-collision-property="${property}" data-collision-bit="${bit}"
                aria-label="${label} ${bit + 1}" title="${label} ${bit + 1}" aria-pressed="${selected}"
                style="min-width:0;height:15px;padding:0;border:1px solid #393939;${selected ? ACTIVE : INACTIVE}"></button>`;
        }).join('');
        return `<div style="flex:1;min-width:0;">
            <div style="color:var(--editor-text-soft);font-size:10px;margin-bottom:4px;">${label}</div>
            <div id="${prefix}-${property}" style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:1px;">${buttons}</div>
        </div>`;
    }).join('');
    return `<div style="display:flex;gap:10px;margin:8px 5px 10px;min-width:0;">${controls}</div>`;
}

export function bindCollisionLayersControl(prefix, object, onChange) {
    for (const property of ['collisionGroup', 'collisionMask']) {
        const root = document.getElementById(`${prefix}-${property}`);
        if (!root) continue;
        root.querySelectorAll('[data-collision-bit]').forEach((button) => {
            button.addEventListener('click', () => {
                const bit = Number(button.dataset.collisionBit);
                const fallback = property === 'collisionGroup' ? DEFAULT_COLLISION_GROUP : DEFAULT_COLLISION_MASK;
                const oldValue = collisionBits(object[property], fallback);
                const nextValue = oldValue ^ (1 << bit);
                onChange(property, oldValue, nextValue);
                syncCollisionLayersControl(prefix, object);
            });
        });
    }
}

export function syncCollisionLayersControl(prefix, object) {
    for (const property of ['collisionGroup', 'collisionMask']) {
        const root = document.getElementById(`${prefix}-${property}`);
        if (!root) continue;
        const fallback = property === 'collisionGroup' ? DEFAULT_COLLISION_GROUP : DEFAULT_COLLISION_MASK;
        const value = collisionBits(object[property], fallback);
        root.querySelectorAll('[data-collision-bit]').forEach((button) => {
            const selected = (value & (1 << Number(button.dataset.collisionBit))) !== 0;
            button.setAttribute('aria-pressed', String(selected));
            button.style.background = selected ? '#5b7f9c' : '#252525';
            button.style.color = selected ? '#fff' : '#aaa';
        });
    }
}
