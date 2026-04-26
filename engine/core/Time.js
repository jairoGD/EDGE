
export class Time {
    constructor() {
        this.deltaTime = 0;
        this.elapsedTime = 0;
        this.lastTime = performance.now();
        this.scale = 1.0;
    }

    update() {
        const currentTime = performance.now();
        this.deltaTime = ((currentTime - this.lastTime) / 1000) * this.scale;
        this.elapsedTime += this.deltaTime;
        this.lastTime = currentTime;
    }

    reset() {
        this.lastTime = performance.now();
    }
}
