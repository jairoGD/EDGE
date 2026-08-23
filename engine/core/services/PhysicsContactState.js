const CONTACT_KINDS = new Set(['collision', 'trigger']);
const CONTACT_PHASES = new Set(['enter', 'stay', 'exit']);

function createContactMaps() {
    return {
        collision: {
            enter: new Map(),
            stay: new Map(),
            exit: new Map()
        },
        trigger: {
            enter: new Map(),
            stay: new Map(),
            exit: new Map()
        }
    };
}

function objectKey(target) {
    if (!target) return null;
    const uuid = String(target.uuid || '').trim();
    return uuid || target;
}

function matchesTextReference(other, reference) {
    const text = String(reference || '').trim();
    if (!text || !other) return false;
    if (String(other.uuid || '') === text || String(other.name || '') === text) return true;
    return Array.isArray(other.tags) && other.tags.includes(text);
}

function matchesTargetReference(other, reference) {
    if (!other || reference === null || reference === undefined) return false;
    if (typeof reference === 'string') return matchesTextReference(other, reference);
    if (reference === other) return true;
    const referenceUuid = String(reference.uuid || '').trim();
    return !!referenceUuid && referenceUuid === String(other.uuid || '');
}

function matchesQuery(contact, target = null, tag = '') {
    const other = contact && contact.other;
    if (!other) return false;
    if (target !== null && target !== undefined && target !== '' && !matchesTargetReference(other, target)) return false;
    const tagText = String(tag || '').trim();
    if (tagText && (!Array.isArray(other.tags) || !other.tags.includes(tagText))) return false;
    return true;
}

export class PhysicsContactState {
    constructor() {
        this._maps = createContactMaps();
        this.frame = 0;
    }

    beginFrame() {
        this._maps = createContactMaps();
        this.frame += 1;
    }

    clear() {
        this._maps = createContactMaps();
        this.frame = 0;
    }

    record(kind, phase, self, other) {
        const normalizedKind = String(kind || '').toLowerCase();
        const normalizedPhase = String(phase || '').toLowerCase();
        if (!CONTACT_KINDS.has(normalizedKind) || !CONTACT_PHASES.has(normalizedPhase) || !self || !other) {
            return null;
        }

        const key = objectKey(self);
        if (key === null) return null;
        const contact = Object.freeze({
            kind: normalizedKind,
            phase: normalizedPhase,
            self,
            other
        });
        const phaseMap = this._maps[normalizedKind][normalizedPhase];
        const contacts = phaseMap.get(key);
        if (contacts) contacts.push(contact);
        else phaseMap.set(key, [contact]);
        return contact;
    }

    query(self, kind, phase, target = null, tag = '') {
        const normalizedKind = String(kind || '').toLowerCase();
        const normalizedPhase = String(phase || '').toLowerCase();
        if (!CONTACT_KINDS.has(normalizedKind) || !CONTACT_PHASES.has(normalizedPhase)) return null;
        const contacts = this._maps[normalizedKind][normalizedPhase].get(objectKey(self));
        if (!contacts || contacts.length === 0) return null;
        return contacts.find((contact) => matchesQuery(contact, target, tag)) || null;
    }

    removeObject(target) {
        if (!target) return;
        const targetKey = objectKey(target);
        CONTACT_KINDS.forEach((kind) => {
            CONTACT_PHASES.forEach((phase) => {
                const phaseMap = this._maps[kind][phase];
                phaseMap.delete(targetKey);
                phaseMap.forEach((contacts, key) => {
                    const filtered = contacts.filter((contact) => contact.other !== target);
                    if (filtered.length > 0) phaseMap.set(key, filtered);
                    else phaseMap.delete(key);
                });
            });
        });
    }
}
