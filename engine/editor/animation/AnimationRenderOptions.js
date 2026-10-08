export function getAnimationRenderDimensions(windowWidth, windowHeight, scalePercent) {
    const baseWidth = Math.max(2, Math.round(Number(windowWidth) || 1280));
    const baseHeight = Math.max(2, Math.round(Number(windowHeight) || 720));
    const requestedScale = Math.max(0.25, Math.min(2, (Number(scalePercent) || 100) / 100));
    const scale = Math.min(requestedScale, 8192 / baseWidth, 8192 / baseHeight);
    const even = (value) => Math.max(2, Math.round(value / 2) * 2);
    return { width: even(baseWidth * scale), height: even(baseHeight * scale) };
}

export function resolveAnimationRenderPath(value, projectRoot, format = 'webm') {
    const root = String(projectRoot || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
    let path = String(value || '').trim().replace(/\\/g, '/');
    if (!path) path = 'others/renders/Animation';
    if (path.endsWith('/')) path += 'Animation';
    if (!/^(?:[a-z]:\/|\/)/i.test(path)) path = root ? `${root}/${path.replace(/^\.\//, '')}` : path;
    const extension = format === 'png-sequence' ? '.png' : format === 'mp4' ? '.mp4' : '.webm';
    return path.replace(/\.(?:webm|mp4|png)$/i, '') + extension;
}

export function resolveAnimationImagePath(value, projectRoot, frame) {
    const videoPath = resolveAnimationRenderPath(value, projectRoot, 'webm');
    const frameLabel = String(Math.max(0, Math.round(Number(frame) || 0))).padStart(4, '0');
    return videoPath.replace(/\.webm$/i, `_frame${frameLabel}.png`);
}

export function getAnimationRecorderMime(format, MediaRecorderRef) {
    if (format === 'png-sequence') return '';
    if (!MediaRecorderRef || typeof MediaRecorderRef.isTypeSupported !== 'function') return '';
    const candidates = format === 'mp4'
        ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
        : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return candidates.find((mime) => MediaRecorderRef.isTypeSupported(mime)) || '';
}
