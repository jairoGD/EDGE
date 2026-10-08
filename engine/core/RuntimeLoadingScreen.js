import { normalizeLoadingScreenSettings } from '../shared/LoadingScreenSettings.js?v=1';

export class RuntimeLoadingScreen {
    constructor(engine) {
        this.engine = engine;
        this.element = null;
        this.visible = false;
        this.boundSyncBounds = this.syncBounds.bind(this);
        this.pendingBoundsFrame = null;
        this.resizeObserver = null;
        this.settings = normalizeLoadingScreenSettings();
        this.progress = 0;
        this.projectRoot = '';
        this.backgroundUrl = '';
        this.backgroundRequest = 0;
        this.ownsElement = true;
        this.backgroundElement = null;
        this.contentElement = null;
        this.trackElement = null;
        this.fillElement = null;
        this.percentElement = null;
        this.errorElement = null;
    }

    adoptElement(element) {
        if (!element) return false;
        this.element = element;
        this.ownsElement = false;
        this.visible = true;
        this.ensureElement();
        return true;
    }

    ensureElement() {
        if (typeof document === 'undefined' || !document.body) return null;
        let element = this.element && this.element.isConnected !== false
            ? this.element : document.getElementById('EDGE-runtime-loading-screen');
        if (!element) {
            element = document.createElement('div');
            element.id = 'EDGE-runtime-loading-screen';
            document.body.appendChild(element);
            this.ownsElement = true;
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
            background: this.settings.backgroundColor,
            zIndex: '10050',
            pointerEvents: 'auto',
            overflow: 'hidden',
            display: this.visible ? 'block' : 'none'
        });
        this.element = element;
        if (!this.backgroundElement || this.backgroundElement.parentNode !== element) {
            element.replaceChildren();
            const background = document.createElement('div');
            const content = document.createElement('div');
            const track = document.createElement('div');
            const fill = document.createElement('div');
            const percent = document.createElement('div');
            const error = document.createElement('div');
            background.id = 'EDGE-loading-background';
            content.id = 'EDGE-loading-content';
            track.id = 'EDGE-loading-track';
            fill.id = 'EDGE-loading-fill';
            percent.id = 'EDGE-loading-percent';
            error.id = 'EDGE-loading-error';
            track.appendChild(fill);
            content.appendChild(track);
            content.appendChild(percent);
            element.appendChild(background);
            element.appendChild(content);
            element.appendChild(error);
            this.backgroundElement = background;
            this.contentElement = content;
            this.trackElement = track;
            this.fillElement = fill;
            this.percentElement = percent;
            this.errorElement = error;
        }
        element.setAttribute('role', 'progressbar');
        element.setAttribute('aria-label', 'Loading game');
        this.applyAppearance();
        this.setProgress(this.progress);
        return element;
    }

    configure(settings, projectRoot = '') {
        this.settings = normalizeLoadingScreenSettings(settings);
        this.projectRoot = String(projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
        if (this.element) this.applyAppearance();
        return this.loadBackgroundImage();
    }

    async loadBackgroundImage() {
        const request = ++this.backgroundRequest;
        const image = this.settings.backgroundImage;
        if (!image || !this.projectRoot || typeof fetch !== 'function') {
            this.setBackgroundUrl('');
            return;
        }
        const path = `${this.projectRoot}/${image}`;
        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(path)}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            if (request !== this.backgroundRequest) {
                URL.revokeObjectURL(url);
                return;
            }
            this.setBackgroundUrl(url);
        } catch (error) {
            if (request !== this.backgroundRequest) return;
            console.warn('[Loading Screen] Background image could not be loaded:', error);
            this.setBackgroundUrl('');
        }
    }

    setBackgroundUrl(url) {
        const previous = this.backgroundUrl;
        this.backgroundUrl = url;
        if (this.backgroundElement) {
            this.backgroundElement.style.backgroundImage = url ? `url("${url}")` : 'none';
        }
        if (previous && previous !== url) URL.revokeObjectURL(previous);
    }

    applyAppearance() {
        if (!this.element || !this.backgroundElement) return;
        const settings = this.settings;
        this.element.style.background = settings.backgroundColor;
        Object.assign(this.backgroundElement.style, {
            position: 'absolute', inset: '0', pointerEvents: 'none',
            backgroundImage: this.backgroundUrl ? `url("${this.backgroundUrl}")` : 'none',
            backgroundRepeat: 'no-repeat',
            backgroundPosition: `${settings.backgroundX}% ${settings.backgroundY}%`,
            backgroundSize: settings.backgroundFit === 'stretch' ? '100% 100%'
                : settings.backgroundFit === 'custom' ? `${settings.backgroundWidth}px ${settings.backgroundHeight}px`
                    : settings.backgroundFit
        });
        Object.assign(this.contentElement.style, {
            position: 'absolute', left: `${settings.barX}%`, top: `${settings.barY}%`,
            width: `${settings.barWidth}%`, transform: 'translate(-50%, -50%)',
            display: settings.barType === 'none' ? 'none' : 'block',
            textAlign: 'center', pointerEvents: 'none'
        });
        Object.assign(this.trackElement.style, {
            position: 'relative', left: 'auto', top: 'auto',
            width: '100%', height: `${settings.barHeight}px`,
            background: settings.barTrackColor,
            display: settings.barType === 'percent' ? 'none' : 'block'
        });
        Object.assign(this.fillElement.style, {
            height: '100%', background: settings.barFillColor,
            transition: 'width 120ms linear'
        });
        Object.assign(this.percentElement.style, {
            display: settings.barType === 'bar-percent' || settings.barType === 'percent' ? 'block' : 'none',
            marginTop: settings.barType === 'bar-percent' ? '8px' : '0',
            color: settings.textColor, fontSize: `${settings.textSize}px`,
            fontFamily: 'Arial, sans-serif', lineHeight: '1.2'
        });
        Object.assign(this.errorElement.style, {
            display: 'none', position: 'absolute', inset: '0',
            alignItems: 'center', justifyContent: 'center',
            padding: '24px', boxSizing: 'border-box', textAlign: 'center',
            color: '#ffffff', font: '16px Arial, sans-serif'
        });
    }

    setProgress(percent) {
        this.progress = Math.max(0, Math.min(100, Number(percent) || 0));
        if (this.fillElement) this.fillElement.style.width = `${this.progress}%`;
        if (this.percentElement) this.percentElement.textContent = `${Math.round(this.progress)}%`;
        this.element?.setAttribute?.('aria-valuenow', String(Math.round(this.progress)));
    }

    setError(message) {
        this.show();
        if (this.contentElement) this.contentElement.style.display = 'none';
        if (this.errorElement) {
            this.errorElement.textContent = String(message || 'Loading failed');
            this.errorElement.style.display = 'flex';
        }
        this.element?.removeAttribute?.('role');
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
        ++this.backgroundRequest;
        this.setBackgroundUrl('');
        if (this.ownsElement && this.element?.parentNode) this.element.parentNode.removeChild(this.element);
        this.element = null;
    }
}
