// Blend shapes belong to the model instance. A name shared by several meshes
// controls every matching morph target (as in a multi-part character model).
const initialWeights = new WeakMap();
const views = new WeakMap();

export function getBlendShapeEntries(object) {
    const root = object?.mesh;
    if (!root) return [];
    const entries = [];
    const visit = (node) => {
        if (!Array.isArray(node?.morphTargetInfluences)) return;
        if (node.userData?.gameObject && node.userData.gameObject !== object) return;
        if (!initialWeights.has(node)) initialWeights.set(node, [...node.morphTargetInfluences]);
        const names = Object.entries(node.morphTargetDictionary || {});
        node.morphTargetInfluences.forEach((value, index) => {
            const dictionaryName = names.find(([, targetIndex]) => targetIndex === index)?.[0];
            const attribute = node.geometry?.morphAttributes?.position?.[index];
            const name = String(dictionaryName || attribute?.name || `Shape ${index + 1}`).trim();
            if (name) entries.push({ node, index, name, value: Number(value) || 0 });
        });
    };
    if (typeof root.traverse === 'function') root.traverse(visit);
    else visit(root);
    return entries;
}

export function getBlendShapeNames(object) {
    return [...new Set(getBlendShapeEntries(object).map((entry) => entry.name))];
}

export function getBlendShapeView(object) {
    if (!views.has(object)) {
        views.set(object, new Proxy(Object.create(null), {
            get(_target, name) {
                return typeof name === 'string' ? getBlendShape(object, name) : undefined;
            },
            set(_target, name, value) {
                if (typeof name === 'string') setBlendShape(object, name, value);
                return true;
            },
            has(_target, name) {
                return typeof name === 'string' && getBlendShapeNames(object).includes(name);
            },
            ownKeys() {
                return getBlendShapeNames(object);
            },
            getOwnPropertyDescriptor(_target, name) {
                if (typeof name !== 'string' || !getBlendShapeNames(object).includes(name)) return undefined;
                return { enumerable: true, configurable: true, value: getBlendShape(object, name) };
            }
        }));
    }
    return views.get(object);
}

export function getBlendShape(object, name) {
    const entry = getBlendShapeEntries(object).find((candidate) => candidate.name === String(name));
    return entry ? entry.value : null;
}

export function setBlendShape(object, name, value, persist = true) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return false;
    const matches = getBlendShapeEntries(object).filter((entry) => entry.name === String(name));
    if (!matches.length) return false;
    matches.forEach(({ node, index }) => { node.morphTargetInfluences[index] = numeric; });
    if (persist) {
        object.blendShapeOverrides = { ...(object.blendShapeOverrides || {}), [String(name)]: numeric };
    }
    return true;
}

export function applyBlendShapeOverrides(object) {
    const entries = getBlendShapeEntries(object);
    for (const { node, index } of entries) {
        node.morphTargetInfluences[index] = initialWeights.get(node)?.[index] ?? 0;
    }
    for (const [name, value] of Object.entries(object?.blendShapeOverrides || {})) {
        setBlendShape(object, name, value, false);
    }
}
