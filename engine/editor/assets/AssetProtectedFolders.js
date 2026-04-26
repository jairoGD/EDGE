export const REQUIRED_PROJECT_ROOT_FOLDERS = Object.freeze([
    'logics',
    'actions',
    'materials',
    'models',
    'others',
    'prefabs',
    'scenes',
    'scripts',
    'sounds',
    'textures'
]);

const REQUIRED_PROJECT_ROOT_FOLDER_SET = new Set(REQUIRED_PROJECT_ROOT_FOLDERS.map((folder) => folder.toLowerCase()));
export const DEFAULT_PROJECT_ASSET_CATEGORY = 'logics';
export const PROJECT_ASSET_CATEGORY_LABELS = Object.freeze({
    logics: 'Logics',
    actions: 'Actions',
    materials: 'Materials',
    models: 'Models',
    others: 'Others',
    prefabs: 'Prefabs',
    scenes: 'Scenes',
    scripts: 'Scripts',
    sounds: 'Sounds',
    textures: 'Textures'
});

export function normalizeAssetPath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

export function getAssetProjectRoot(windowRef, fallback = '') {
    const root = fallback || (windowRef && windowRef.projectRoot) || '';
    return normalizeAssetPath(root);
}

export function getProjectAssetCategoryPath(projectRoot, categoryName = DEFAULT_PROJECT_ASSET_CATEGORY) {
    const normalizedRoot = normalizeAssetPath(projectRoot);
    const normalizedCategory = String(categoryName || DEFAULT_PROJECT_ASSET_CATEGORY).trim().toLowerCase();
    if (!normalizedRoot || !REQUIRED_PROJECT_ROOT_FOLDER_SET.has(normalizedCategory)) return '';
    return `${normalizedRoot}/${normalizedCategory}`;
}

export function getProjectAssetCategoryRoots(projectRoot) {
    return REQUIRED_PROJECT_ROOT_FOLDERS
        .map((categoryName) => getProjectAssetCategoryPath(projectRoot, categoryName))
        .filter(Boolean);
}

export function getProjectAssetCategoryLabel(categoryName) {
    const normalizedCategory = String(categoryName || '').trim().toLowerCase();
    return PROJECT_ASSET_CATEGORY_LABELS[normalizedCategory] || normalizedCategory || 'Assets';
}

export function getContainingProjectAssetCategory(path, projectRoot) {
    const normalizedPath = normalizeAssetPath(path).toLowerCase();
    const normalizedRoot = normalizeAssetPath(projectRoot);
    if (!normalizedPath || !normalizedRoot) return '';

    for (const categoryName of REQUIRED_PROJECT_ROOT_FOLDERS) {
        const categoryPath = getProjectAssetCategoryPath(normalizedRoot, categoryName).toLowerCase();
        if (!categoryPath) continue;
        if (normalizedPath === categoryPath || normalizedPath.startsWith(`${categoryPath}/`)) {
            return categoryName;
        }
    }

    return '';
}

export function isInsideProjectAssetCategory(path, projectRoot) {
    return !!getContainingProjectAssetCategory(path, projectRoot);
}

export function canTransferAssetPathToCategory(sourcePath, targetFolderPath, projectRoot) {
    const sourceCategory = getContainingProjectAssetCategory(sourcePath, projectRoot);
    const targetCategory = getContainingProjectAssetCategory(targetFolderPath, projectRoot);
    if (!sourceCategory || !targetCategory) return false;
    return sourceCategory === targetCategory;
}

export function splitCompatibleAssetPaths(paths, targetFolderPath, projectRoot) {
    const compatiblePaths = [];
    const incompatiblePaths = [];
    const rawPaths = Array.isArray(paths) ? paths : [];

    rawPaths.forEach((path) => {
        if (canTransferAssetPathToCategory(path, targetFolderPath, projectRoot)) compatiblePaths.push(path);
        else incompatiblePaths.push(path);
    });

    return {
        compatiblePaths,
        incompatiblePaths,
        targetCategory: getContainingProjectAssetCategory(targetFolderPath, projectRoot)
    };
}

export function isRequiredProjectRootFolder(path, projectRoot) {
    const normalizedPath = normalizeAssetPath(path).toLowerCase();
    const normalizedRoot = normalizeAssetPath(projectRoot).toLowerCase();
    if (!normalizedPath || !normalizedRoot) return false;
    if (!normalizedPath.startsWith(`${normalizedRoot}/`)) return false;

    const relativePath = normalizedPath.slice(normalizedRoot.length + 1);
    if (!relativePath || relativePath.includes('/')) return false;
    return REQUIRED_PROJECT_ROOT_FOLDER_SET.has(relativePath);
}

export function filterRequiredProjectRootFolders(paths, projectRoot) {
    const protectedPaths = [];
    const editablePaths = [];
    const rawPaths = Array.isArray(paths) ? paths : [];

    rawPaths.forEach((path) => {
        if (isRequiredProjectRootFolder(path, projectRoot)) protectedPaths.push(path);
        else editablePaths.push(path);
    });

    return { editablePaths, protectedPaths };
}
