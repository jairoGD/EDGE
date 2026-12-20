import { getHTMLViewerUrl } from '../../shared/HTMLViewerPath.js?v=1';

function messageDocument(document, text) {
    const message = document.createElement('p');
    message.style.cssText = 'margin:12px;color:#abb7c8;font:13px system-ui,sans-serif';
    message.textContent = text;
    return '<!doctype html>' + message.outerHTML;
}

async function loadDocument(window, url, runtime, signal) {
    const response = await window.fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const page = new window.DOMParser().parseFromString(await response.text(), 'text/html');
    const base = page.createElement('base');
    base.href = url;
    page.head.prepend(base);
    if (runtime) {
        const script = page.createElement('script');
        script.textContent = 'Object.defineProperty(window, "edge", { get: () => window.frameElement?.getEdgeAPI() });';
        page.head.prepend(script);
    } else {
        page.querySelectorAll('script').forEach(script => script.remove());
    }
    const doctype = page.doctype ? new window.XMLSerializer().serializeToString(page.doctype) : '<!doctype html>';
    return doctype + page.documentElement.outerHTML;
}

export class HTMLViewerFrames {
    constructor() {
        this.frames = new Map();
    }

    attach(key, host, { projectRoot, path, title, getEdge, interactive = false }) {
        const window = host.ownerDocument.defaultView;
        const document = host.ownerDocument;
        const buildConfig = window.__EDGEBuildConfig;
        const url = getHTMLViewerUrl(projectRoot, path, window.location.href, buildConfig);
        const runtime = typeof getEdge === 'function';
        let entry = this.frames.get(key);
        if (!entry || entry.url !== url || entry.runtime !== runtime) {
            this.remove(key);
            const frame = document.createElement('iframe');
            // Project interfaces are gameplay code. The editor preview runs without scripts.
            if (!runtime) frame.setAttribute('sandbox', 'allow-same-origin');
            frame.style.cssText = 'display:block;border:0;width:100%;height:100%;background:transparent';
            frame.style.colorScheme = 'normal';
            frame.addEventListener('load', () => {
                const page = frame.contentDocument;
                if (!page?.documentElement || !page.defaultView) return;
                // A color-scheme mismatch makes Chromium paint an opaque iframe canvas.
                frame.style.colorScheme = page.defaultView.getComputedStyle(page.documentElement).colorScheme || 'normal';
            });
            const controller = new AbortController();
            entry = { frame, controller, url, runtime };
            this.frames.set(key, entry);
            if (url) {
                frame.srcdoc = messageDocument(document, 'Loading HTML…');
                loadDocument(window, url, runtime, controller.signal).then(html => {
                    if (!controller.signal.aborted) frame.srcdoc = html;
                }).catch(error => {
                    if (!controller.signal.aborted) {
                        frame.srcdoc = messageDocument(document, `Could not load ${path} (${error.message}).`);
                    }
                });
            } else {
                frame.srcdoc = messageDocument(document, 'Select an HTML file in the Inspector.');
            }
        }
        const { frame } = entry;
        frame.getEdgeAPI = getEdge;
        frame.title = title || 'HTML Viewer';
        frame.tabIndex = interactive ? 0 : -1;
        frame.style.pointerEvents = interactive ? 'auto' : 'none';
        if (frame.parentNode !== host) {
            if (frame.isConnected && host.isConnected && typeof host.moveBefore === 'function') {
                host.moveBefore(frame, null);
            } else {
                host.appendChild(frame);
            }
        }
    }

    remove(key) {
        const entry = this.frames.get(key);
        if (!entry) return;
        this.frames.delete(key);
        entry.controller.abort();
        entry.frame.remove();
    }

    prune() {
        for (const [key, { frame }] of this.frames) {
            if (!frame.isConnected) this.remove(key);
        }
    }

    clear() {
        for (const key of this.frames.keys()) this.remove(key);
    }
}
