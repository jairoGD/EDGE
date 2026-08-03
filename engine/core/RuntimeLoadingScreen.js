export class RuntimeLoadingScreen {
    constructor(engine) {
        this.engine = engine;
        this.element = null;
        this.visible = false;
        this.boundSyncBounds = this.syncBounds.bind(this);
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

        const rect = this.engine && typeof this.engine.getRenderViewportRect === 'function'
            ? this.engine.getRenderViewportRect()
            : null;
        if (!rect) {
            element.style.left = '0px';
            element.style.top = '0px';
            element.style.width = '100vw';
            element.style.height = '100vh';
            return;
        }

        element.style.left = `${Number(rect.left) || 0}px`;
        element.style.top = `${Number(rect.top) || 0}px`;
        element.style.width = `${Math.max(1, Number(rect.width) || 1)}px`;
        element.style.height = `${Math.max(1, Number(rect.height) || 1)}px`;
    }

    show() {
        const element = this.ensureElement();
        if (!element) return false;
        this.visible = true;
        element.style.display = 'block';
        this.syncBounds();
        if (typeof window !== 'undefined') window.addEventListener('resize', this.boundSyncBounds);
        return true;
    }

    hide() {
        this.visible = false;
        if (this.element) this.element.style.display = 'none';
        if (typeof window !== 'undefined') window.removeEventListener('resize', this.boundSyncBounds);
        return true;
    }

    async waitForPaintFrames(count = 2) {
        const frameCount = Math.max(1, Math.floor(Number(count) || 1));
        for (let frame = 0; frame < frameCount; frame += 1) {
            await new Promise((resolve) => {
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => resolve());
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
