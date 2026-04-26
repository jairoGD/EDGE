import * as THREE from 'three';

export class TransformOpsService {
    constructor(engine, adapters = {}) {
        this.engine = engine;
        this.adapters = adapters;
    }

    _resolveGameObject(reference) {
        const fn = this.adapters.resolveGameObject;
        return typeof fn === 'function' ? fn(reference) : null;
    }

    _toVector3(value, fallback = { x: 0, y: 0, z: 0 }) {
        const fn = this.adapters.toVector3;
        if (typeof fn === 'function') return fn(value, fallback);
        const source = value && typeof value === 'object' ? value : fallback;
        return new THREE.Vector3(
            Number(source && source.x) || 0,
            Number(source && source.y) || 0,
            Number(source && source.z) || 0
        );
    }

    _getValue(target, valueType = 'World Position') {
        const fn = this.adapters.getValue;
        if (typeof fn === 'function') return fn(target, valueType);
        return { x: 0, y: 0, z: 0 };
    }

    _setValue(target, valueType, value, influence = 1) {
        const fn = this.adapters.setValue;
        if (typeof fn !== 'function') return false;
        return !!fn(target, valueType, value, influence);
    }

    _getWorldPositionVector(target) {
        const fn = this.adapters.getWorldPositionVector;
        if (typeof fn === 'function') return fn(target);
        return new THREE.Vector3();
    }

    _setWorldPositionVector(target, worldPos) {
        const fn = this.adapters.setWorldPositionVector;
        if (typeof fn !== 'function') return false;
        return !!fn(target, worldPos);
    }

    _composeAxisMaskedVector(targetReference, axisMode, value, singleValue, valueType) {
        const mode = String(axisMode || 'XYZ').trim().toUpperCase();
        if (mode === 'XYZ') return this._toVector3(value || { x: 0, y: 0, z: 0 });

        const target = this._resolveGameObject(targetReference);
        const current = this._getValue(target || targetReference, valueType);
        const output = this._toVector3(current);
        const numeric = Number(singleValue);
        const safeSingle = Number.isFinite(numeric) ? numeric : 0;

        if (mode === 'X') output.x = safeSingle;
        else if (mode === 'Y') output.y = safeSingle;
        else if (mode === 'Z') output.z = safeSingle;
        else return this._toVector3(value || { x: 0, y: 0, z: 0 });

        return output;
    }

    setPosition(targetReference, value, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const opts = options && typeof options === 'object' ? options : {};
        const axisMode = String(opts.axisMode || 'XYZ');
        const influenceValue = Number(opts.influence);
        const influence = Number.isFinite(influenceValue) ? influenceValue : 1;
        const nextValue = this._composeAxisMaskedVector(
            target,
            axisMode,
            value,
            opts.singleValue,
            'Local Position'
        );

        return this._setValue(target, 'Local Position', nextValue, influence);
    }

    setRotation(targetReference, value, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const opts = options && typeof options === 'object' ? options : {};
        const axisMode = String(opts.axisMode || 'XYZ');
        const influenceValue = Number(opts.influence);
        const influence = Number.isFinite(influenceValue) ? influenceValue : 1;
        const nextValue = this._composeAxisMaskedVector(
            target,
            axisMode,
            value,
            opts.singleValue,
            'Local Angle'
        );

        return this._setValue(target, 'Local Angle', nextValue, influence);
    }

    moveTo(targetReference, destination, options = {}) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return false;

        const opts = options && typeof options === 'object' ? options : {};
        const moveAsDynamic = !!opts.moveAsDynamic;
        const speed = Math.max(0.001, Number(opts.speed) || 1);
        const stopDistance = Math.max(0, Number(opts.stopDistance) || 0);
        const dtRaw = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        const dt = Number.isFinite(dtRaw) ? Math.max(0, dtRaw) : 0;

        const current = this._getWorldPositionVector(target);
        const dest = this._toVector3(destination);
        const delta = dest.clone().sub(current);
        const distance = delta.length();

        if (distance <= stopDistance) {
            if (moveAsDynamic && target.body && this.engine && this.engine.EDGE && typeof this.engine.EDGE.setVelocity === 'function') {
                this.engine.EDGE.setVelocity(target, 0, 0, 0, true);
            }
            return true;
        }

        const direction = distance > 1e-10 ? delta.normalize() : new THREE.Vector3();
        if (moveAsDynamic && target.body && this.engine && this.engine.EDGE && typeof this.engine.EDGE.setVelocity === 'function') {
            this.engine.EDGE.setVelocity(
                target,
                direction.x * speed,
                direction.y * speed,
                direction.z * speed,
                true
            );
            return false;
        }

        const step = Math.max(0, speed * dt);
        const travel = Math.min(step, Math.max(0, distance - stopDistance));
        const nextPosition = current.addScaledVector(direction, travel);
        this._setWorldPositionVector(target, nextPosition);
        return travel >= Math.max(0, distance - stopDistance);
    }
}

