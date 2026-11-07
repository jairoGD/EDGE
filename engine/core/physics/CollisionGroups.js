export const DEFAULT_COLLISION_GROUP = 1;
export const DEFAULT_COLLISION_MASK = 0xffff;

// A stable, array-like view for gameplay scripts. Bit writes go through the
// GameObject property setter so live Rapier colliders update immediately.
export class CollisionLayers {
    constructor(owner, property) {
        this.owner = owner;
        this.property = property;
    }

    get length() { return 16; }
    get bits() { return this.owner[`_${this.property}`]; }
    valueOf() { return this.bits; }
    toJSON() { return this.bits; }
    [Symbol.toPrimitive]() { return this.bits; }
}

for (let index = 0; index < 16; index++) {
    Object.defineProperty(CollisionLayers.prototype, index, {
        get() { return (this.bits & (1 << index)) !== 0; },
        set(enabled) {
            const bit = 1 << index;
            this.owner[this.property] = enabled ? (this.bits | bit) : (this.bits & ~bit);
        },
        enumerable: true
    });
}

export function collisionBits(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? (Math.trunc(number) & 0xffff) : fallback;
}

export function rapierCollisionGroups(object) {
    const group = collisionBits(object?.collisionGroup, DEFAULT_COLLISION_GROUP);
    const mask = collisionBits(object?.collisionMask, DEFAULT_COLLISION_MASK);
    return ((group << 16) | mask) >>> 0;
}

export function canCollide(a, b) {
    const groupA = collisionBits(a?.collisionGroup, DEFAULT_COLLISION_GROUP);
    const groupB = collisionBits(b?.collisionGroup, DEFAULT_COLLISION_GROUP);
    const maskA = collisionBits(a?.collisionMask, DEFAULT_COLLISION_MASK);
    const maskB = collisionBits(b?.collisionMask, DEFAULT_COLLISION_MASK);
    return (groupA & maskB) !== 0 && (groupB & maskA) !== 0;
}
