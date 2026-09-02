export class TerrainDensityCommand {
    constructor(terrain, beforeDensity, afterDensity, label = 'Sculpt Terrain', options = {}) {
        this.terrain = terrain;
        this.label = label;
        this.alreadyApplied = options.alreadyApplied === true;
        const indices = [];
        const beforeValues = [];
        const afterValues = [];
        const before = beforeDensity || [];
        const after = afterDensity || [];
        const length = Math.min(before.length || 0, after.length || 0);
        for (let index = 0; index < length; index += 1) {
            if (before[index] === after[index]) continue;
            indices.push(index);
            beforeValues.push(before[index]);
            afterValues.push(after[index]);
        }
        this.indices = Uint32Array.from(indices);
        this.beforeValues = Float32Array.from(beforeValues);
        this.afterValues = Float32Array.from(afterValues);
    }

    _apply(values) {
        if (!this.terrain) return;
        if (typeof this.terrain.applyDensityPatch === 'function') {
            this.terrain.applyDensityPatch(this.indices, values);
            return;
        }
        if (typeof this.terrain.captureDensity !== 'function' || typeof this.terrain.restoreDensity !== 'function') return;
        const density = this.terrain.captureDensity();
        this.indices.forEach((densityIndex, valueIndex) => {
            density[densityIndex] = values[valueIndex];
        });
        this.terrain.restoreDensity(density);
    }

    execute() {
        if (this.alreadyApplied) {
            this.alreadyApplied = false;
            return;
        }
        this._apply(this.afterValues);
    }

    undo() {
        this._apply(this.beforeValues);
    }
}

export class TerrainTexturePaintCommand {
    constructor(terrain, beforeWeights, afterWeights, label = 'Paint Terrain Texture') {
        this.terrain = terrain;
        this.label = label;
        const indices = [];
        const beforeValues = [];
        const afterValues = [];
        const before = beforeWeights || [];
        const after = afterWeights || [];
        const length = Math.min(before.length || 0, after.length || 0);
        for (let index = 0; index < length; index += 1) {
            if (before[index] === after[index]) continue;
            indices.push(index);
            beforeValues.push(before[index]);
            afterValues.push(after[index]);
        }
        this.indices = Uint32Array.from(indices);
        this.beforeValues = Uint8Array.from(beforeValues);
        this.afterValues = Uint8Array.from(afterValues);
    }

    _apply(values) {
        if (!this.terrain) return;
        if (typeof this.terrain.applyTexturePaintPatch === 'function') {
            this.terrain.applyTexturePaintPatch(this.indices, values);
            return;
        }
        if (typeof this.terrain.restoreTexturePaintWeights !== 'function') return;
        const weights = this.terrain.captureTexturePaintWeights();
        this.indices.forEach((weightIndex, valueIndex) => { weights[weightIndex] = values[valueIndex]; });
        this.terrain.restoreTexturePaintWeights(weights);
    }

    execute() { this._apply(this.afterValues); }
    undo() { this._apply(this.beforeValues); }
}
