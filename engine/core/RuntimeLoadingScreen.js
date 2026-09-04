export class RuntimeLoadingScreen {
    constructor(engine) {
        this.engine = engine;
        this.element = null;
        this.visible = false;
        this.boundSyncBounds = this.syncBounds.bind(this);
        this.pendingBoundsFrame = null;
        this.resizeObserver = null;
    }

    ensureElement() {
        if (typeof document === 'undefined' || !document.body) return null;
        if (this.element && this.element.isConnected !== false) return this.element;

        let element = document.getElementById('EDGE-runtime-loading-screen');
        if (!element) {
            element = document.createElement('div');
            element.id = 'EDGE-runtime-loading-screen';
            element.setAttribute('aria-hidden', 'true');
            document.body.appendChild(element);
        }

        Object.assign(element.style, {
            position: 'fixed',
            left: '0px',
            top: '0px',
            width: '100vw',
            height: '100vh',
            margin: '0',
            padding: '0',
            border: '0',
            boxSizing: 'border-box',
            background: '#000',
            zIndex: '10050',
            pointerEvents: 'auto',
            display: 'none'
        });
        this.element = element;
        return element;
    }

    syncBounds() {
        const element = this.element;
        if (!element || !this.visible) return;

        const canvas = this.engine?.canvas || this.engine?.renderer?.domElement || null;
        let rect = canvas && typeof canvas.getBoundingClientRect === 'function'
            ? canvas.getBoundingClientRect()
            : null;
        if (!rect || !(Number(rect.width) > 0) || !(Number(rect.height) > 0)) {
            rect = this.engine && typeof this.engine.getRenderViewportRect === 'function'
                ? this.engine.getRenderViewportRect()
                : null;
        }
        if (!rect) {
            element.style.left = '0px';
            element.style.top = '0px';
            element.style.width = '100vw';
            element.style.height = '100vh';
            return;
        }

        // The camera viewport may be letterboxed inside the canvas. The loading
        // screen must cover the complete render surface, including those bars.
        // Round outwards so fractional CSS pixels cannot leave a one-pixel seam.
        const rawLeft = Number(rect.left) || 0;
        const rawTop = Number(rect.top) || 0;
        const rawWidth = Math.max(1, Number(rect.width) || 1);
        const rawHeight = Math.max(1, Number(rect.height) || 1);
        const left = Math.floor(rawLeft);
        const top = Math.floor(rawTop);
        const right = Math.ceil(Number.isFinite(Number(rect.right)) ? Number(rect.right) : rawLeft + rawWidth);
        const bottom = Math.ceil(Number.isFinite(Number(rect.bottom)) ? Number(rect.bottom) : rawTop + rawHeight);
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
        element.style.width = `${Math.max(1, right - left)}px`;
        element.style.height = `${Math.max(1, bottom - top)}px`;
    }

    scheduleBoundsSync() {
        if (!this.visible || this.pendingBoundsFrame !== null) return;
        if (typeof requestAnimationFrame !== 'function') {
            this.syncBounds();
            return;
        }
        this.pendingBoundsFrame = requestAnimationFrame(() => {
            this.pendingBoundsFrame = null;
            this.syncBounds();
        });
    }

    startBoundsTracking() {
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', this.boundSyncBounds);
            window.visualViewport?.addEventListener?.('resize', this.boundSyncBounds);
        }
        const canvas = this.engine?.canvas || this.engine?.renderer?.domElement || null;
        if (typeof ResizeObserver === 'function' && canvas) {
            this.resizeObserver?.disconnect?.();
            this.resizeObserver = new ResizeObserver(() => this.scheduleBoundsSync());
            this.resizeObserver.observe(canvas);
            if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
        }
        this.scheduleBoundsSync();
    }

    stopBoundsTracking() {
        if (typeof window !== 'undefined') {
            window.removeEventListener('resize', this.boundSyncBounds);
            window.visualViewport?.removeEventListener?.('resize', this.boundSyncBounds);
        }
        this.resizeObserver?.disconnect?.();
        this.resizeObserver = null;
        if (this.pendingBoundsFrame !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.pendingBoundsFrame);
        }
        this.pendingBoundsFrame = null;
    }

    show() {
        const element = this.ensureElement();
        if (!element) return false;
        this.visible = true;
        element.style.display = 'block';
        this.syncBounds();
        this.startBoundsTracking();
        return true;
    }

    hide() {
        this.visible = false;
        if (this.element) this.element.style.display = 'none';
        this.stopBoundsTracking();
        return true;
    }

    async waitForPaintFrames(count = 2) {
        const frameCount = Math.max(1, Math.floor(Number(count) || 1));
        for (let frame = 0; frame < frameCount; frame += 1) {
            await new Promise((resolve) => {
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => {
                        this.syncBounds();
                        resolve();
                    });
                } else {
                    setTimeout(resolve, 16);
                }
            });
        }
    }

    destroy() {
        this.hide();
        if (this.element?.parentNode) this.element.parentNode.removeChild(this.element);
        this.element = null;
    }
}
