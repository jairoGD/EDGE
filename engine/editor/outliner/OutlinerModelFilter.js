export const OUTLINER_BONE_PHYSICS_FILTER = 'BonePhysics';

function normalizeSearchQuery(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeSearchToken(value) {
    return normalizeSearchQuery(value).replace(/[^a-z0-9]/g, '');
}

function getOutlinerModelNodeSearchNames(node) {
    if (!node) return [];
    const userData = node.userData && typeof node.userData === 'object' ? node.userData : {};
    return [
        node.name,
        userData.name,
        userData.originalName,
        userData.sourceName,
        userData.__edgeSourceName
    ]
        .map((value) => String(value || '').trim())
        .filter(Boolean);
}

export function isRenderableOutlinerModelNode(node, ownerGo) {
    if (!node) return false;
    if (node.userData && node.userData.gameObject && node.userData.gameObject !== ownerGo) return false;
    const name = String(node.name || '');
    const nameLower = name.toLowerCase();
    const isArmature = nameLower.includes('armature');
    return (node.isBone === true || node.isMesh === true || isArmature)
        && name !== 'EmptyGizmo'
        && name !== 'ModelContainer'
        && !nameLower.includes('bone_end')
        && !nameLower.endsWith('_end');
}

export function getEnabledBonePhysicsNames(ownerGo) {
    const names = new Set();
    const settings = ownerGo && Array.isArray(ownerGo.bonePhysics) ? ownerGo.bonePhysics : [];
    settings.forEach((entry) => {
        const boneName = String(entry && entry.boneName || '').trim();
        if (boneName && entry.active !== false) names.add(boneName);
    });
    return names;
}

export function createOutlinerModelFilterContext(ownerGo, searchQuery = '', typeFilter = 'All') {
    const normalizedQuery = normalizeSearchQuery(searchQuery);
    return {
        ownerGo,
        searchQuery: normalizedQuery,
        searchToken: normalizeSearchToken(normalizedQuery),
        typeFilter: String(typeFilter || 'All'),
        enabledBoneNames: getEnabledBonePhysicsNames(ownerGo)
    };
}

export function outlinerModelNodeMatchesFilters(node, context) {
    if (!context || !isRenderableOutlinerModelNode(node, context.ownerGo)) return false;
    const typeFilter = context.typeFilter;
    if (typeFilter !== 'All' && typeFilter !== OUTLINER_BONE_PHYSICS_FILTER) return false;
    if (typeFilter === OUTLINER_BONE_PHYSICS_FILTER) {
        if (node.isBone !== true || !context.enabledBoneNames.has(String(node.name || ''))) return false;
    }
    if (!context.searchQuery) return true;
    return getOutlinerModelNodeSearchNames(node).some((name) => {
        const normalizedName = normalizeSearchQuery(name);
        if (normalizedName.includes(context.searchQuery)) return true;
        return !!context.searchToken && normalizeSearchToken(normalizedName).includes(context.searchToken);
    });
}

export function outlinerModelSubtreeMatchesFilters(node, context) {
    if (!node || !context) return false;
    if (outlinerModelNodeMatchesFilters(node, context)) return true;
    const children = Array.isArray(node.children) ? node.children : [];
    return children.some((child) => outlinerModelSubtreeMatchesFilters(child, context));
}
