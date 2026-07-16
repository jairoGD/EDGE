const ASSET_OPEN_PROGRAMS_STORAGE_KEY = 'EDGE_assetOpenProgramsByExtension';

export const SCRIPT_ASSET_EXTENSIONS = Object.freeze(new Set(['js', 'py']));
export const TEXTURE_ASSET_EXTENSIONS = Object.freeze(new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tga', 'svg', 'avif', 'hdr', 'exr']));
export const AUDIO_ASSET_EXTENSIONS = Object.freeze(new Set(['wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba']));
export const VIDEO_ASSET_EXTENSIONS = Object.freeze(new Set(['mp4', 'webm', 'ogv', 'm4v', 'mov']));

function normalizePath(path) {
    return String(path || '').trim().replace(/\\/g, '/');
}

function getExtension(path) {
    const filename = normalizePath(path).split('/').pop() || '';
    const separatorIndex = filename.lastIndexOf('.');
    return separatorIndex >= 0 ? filename.slice(separatorIndex + 1).toLowerCase() : '';
}

export function getAssetOpenExtension(path) {
    const extension = getExtension(path);
    return getAssetOpenKind(path) ? `.${extension}` : '';
}

function readProgramMap(windowRef) {
    const storage = windowRef && windowRef.localStorage;
    if (!storage) return {};
    try {
        const parsed = JSON.parse(storage.getItem(ASSET_OPEN_PROGRAMS_STORAGE_KEY) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_error) {
        return {};
    }
}

function writeProgramMap(windowRef, programMap) {
    const storage = windowRef && windowRef.localStorage;
    if (!storage) return false;
    try {
        storage.setItem(ASSET_OPEN_PROGRAMS_STORAGE_KEY, JSON.stringify(programMap));
        return true;
    } catch (_error) {
        return false;
    }
}

export function getAssetOpenKind(path) {
    const extension = getExtension(path);
    if (SCRIPT_ASSET_EXTENSIONS.has(extension)) return 'script';
    if (TEXTURE_ASSET_EXTENSIONS.has(extension)) return 'texture';
    if (AUDIO_ASSET_EXTENSIONS.has(extension)) return 'audio';
    if (VIDEO_ASSET_EXTENSIONS.has(extension)) return 'video';
    return '';
}

export function isExternallyOpenableAsset(path) {
    return !!getAssetOpenKind(path);
}

export function getAssetOpenProgram(windowRef, assetPath) {
    const extension = getAssetOpenExtension(assetPath);
    return extension ? normalizePath(readProgramMap(windowRef)[extension] || '') : '';
}

export function setAssetOpenProgram(windowRef, assetPath, programPath) {
    const extension = getAssetOpenExtension(assetPath);
    const normalizedProgramPath = normalizePath(programPath);
    if (!extension) return false;
    const programMap = readProgramMap(windowRef);
    if (normalizedProgramPath) programMap[extension] = normalizedProgramPath;
    else delete programMap[extension];
    return writeProgramMap(windowRef, programMap);
}

export async function openAssetWithConfiguredProgram(windowRef, assetPath) {
    const normalizedPath = normalizePath(assetPath);
    const kind = getAssetOpenKind(normalizedPath);
    if (!normalizedPath || !kind) return { ok: false, error: 'Unsupported asset type.' };

    const programPath = getAssetOpenProgram(windowRef, normalizedPath);
    if (kind === 'script' && !programPath) return { ok: false, useBuiltInEditor: true };
    if (!windowRef || typeof windowRef.fetch !== 'function') return { ok: false, error: 'Asset launcher is unavailable.' };

    try {
        const response = await windowRef.fetch('/api/open_asset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: normalizedPath, programPath })
        });
        const payload = await response.json().catch(() => ({}));
        return response.ok ? { ok: true, ...payload } : { ok: false, error: payload.error || `HTTP ${response.status}` };
    } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
    }
}
