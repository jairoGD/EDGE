
export class Loop {
    constructor(updateCallback, renderCallback) {
        this.updateCallback = updateCallback;
        this.renderCallback = renderCallback;
        this.isRunning = false;
        this.animationFrameId = null;
        this.targetFPS = 0; // 0 = Unlimited
        this.vsync = true;  // true = use rAF (synced), false = use setTimeout (uncapped)
        this.lastFrameTime = 0;

        // Bind context
        this.animate = this.animate.bind(this);
    }

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.lastFrameTime = performance.now();
        this.animate();
    }

    stop() {
        this.isRunning = false;
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            clearTimeout(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    animate(currentTime) {
        if (!this.isRunning) return;

        // Schedule next frame based on vsync setting
        if (this.vsync) {
            this.animationFrameId = requestAnimationFrame(this.animate);
        } else {
            this.animationFrameId = setTimeout(() => this.animate(performance.now()), 0);
        }

        if (currentTime === undefined) currentTime = performance.now();

        if (this.targetFPS > 0) {
            const minFrameTime = 1000 / this.targetFPS;
            const elapsed = currentTime - this.lastFrameTime;
            if (elapsed < minFrameTime) return;
            this.lastFrameTime = currentTime - (elapsed % minFrameTime);
        } else {
            this.lastFrameTime = currentTime;
        }

        try {
            if (this.updateCallback) this.updateCallback();
        } catch (e) {
            console.error("Engine Update Error:", e);
        }

        try {
            if (this.renderCallback) this.renderCallback();
        } catch (e) {
            console.error("Engine Render Error:", e);
        }
    }
}
