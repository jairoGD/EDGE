
export class Loop {
    constructor(updateCallback, renderCallback) {
        this.updateCallback = updateCallback;
        this.renderCallback = renderCallback;
        this.isRunning = false;
        this.animationFrameId = null;
        this.schedulerType = null;
        this.targetFPS = 0; // 0 = Unlimited
        this.vsync = true;  // true = display-paced; false = timer-paced when an FPS limit is set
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
        if (this.animationFrameId === null) return;

        if (this.schedulerType === 'timeout') {
            clearTimeout(this.animationFrameId);
        } else {
            cancelAnimationFrame(this.animationFrameId);
        }

        this.animationFrameId = null;
        this.schedulerType = null;
    }

    _scheduleNext(delay = 0) {
        // Browsers do not expose a real swap-interval switch. An unlimited
        // setTimeout(0) loop only floods the main/GPU threads, so an uncapped
        // loop remains display-paced even when the VSync option is disabled.
        if (this.vsync || this.targetFPS <= 0) {
            this.schedulerType = 'animation-frame';
            this.animationFrameId = requestAnimationFrame(this.animate);
            return;
        }

        this.schedulerType = 'timeout';
        this.animationFrameId = setTimeout(
            () => this.animate(performance.now()),
            Math.max(0, delay)
        );
    }

    animate(currentTime) {
        if (!this.isRunning) return;

        if (currentTime === undefined) currentTime = performance.now();

        if (this.targetFPS > 0) {
            const minFrameTime = 1000 / this.targetFPS;
            const elapsed = currentTime - this.lastFrameTime;
            if (elapsed < minFrameTime) {
                this._scheduleNext(minFrameTime - elapsed);
                return;
            }
            this.lastFrameTime = currentTime - (elapsed % minFrameTime);
        } else {
            this.lastFrameTime = currentTime;
        }

        // Schedule from the start of the frame. For timer-paced loops this lets
        // update/render work consume the wait instead of adding delay after it.
        const nextDelay = this.targetFPS > 0
            ? Math.max(0, (1000 / this.targetFPS) - (performance.now() - this.lastFrameTime))
            : 0;
        this._scheduleNext(nextDelay);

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
