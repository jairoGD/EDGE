export function normalizeHTMLViewerPath(value) {
    if (typeof value !== 'string') return '';
    const path = value.trim().replace(/\\/g, '/');
    const segments = path.split('/');
    if (!/\.html?$/i.test(path) || /[:?#\u0000-\u001f]/.test(path)
        || segments.some(segment => !segment || segment === '.' || segment === '..')) return '';
    return path;
}

export function getHTMLViewerUrl(projectRoot, path, location, buildConfig) {
    const entry = normalizeHTMLViewerPath(path);
    if (!entry || !projectRoot) return null;
    const relativeUrl = entry.split('/').map(encodeURIComponent).join('/');
    if (buildConfig) {
        const root = String(buildConfig.projectRoot || projectRoot)
            .split('/').filter(Boolean).map(encodeURIComponent).join('/');
        return new URL(`./${root}/${relativeUrl}`, location).href;
    }
    const root = encodeURIComponent(projectRoot.replace(/\\/g, '/'));
    return new URL(`/project-web/${root}/${relativeUrl}`, location).href;
}
