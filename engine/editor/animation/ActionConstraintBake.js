const CONSTRAINT_TYPES = [
    { type: 'inverseKinematics', label: 'Inverse Kinematics', field: 'editorBoneIK' },
    { type: 'childOf', label: 'Child Of', field: 'editorBoneChildOf' },
    { type: 'dampedTrack', label: 'Damped Track', field: 'editorBoneDampedTrack' },
    { type: 'bonePhysics', label: 'Bone Physics', field: 'bonePhysics' }
];

const clone = (value) => JSON.parse(JSON.stringify(value));

export function collectActiveActionConstraintTypes(owner, bones) {
    const names = new Set((bones || []).map((bone) => String(bone?.name || '')).filter(Boolean));
    return CONSTRAINT_TYPES.flatMap(({ type, label, field }) => {
        const boneNames = [...new Set((owner?.[field] || [])
            .filter((entry) => (type === 'bonePhysics' ? entry?.enabled === true : entry?.enabled !== false)
                && (type === 'inverseKinematics' || type === 'bonePhysics'
                    || (entry.targetObjectId && (entry.influence === undefined || Number(entry.influence) > 0)))
                && (type !== 'bonePhysics' || entry.active !== false)
                && names.has(String(entry.boneName || '')))
            .map((entry) => String(entry.boneName)))];
        return boneNames.length ? [{ type, label, boneNames }] : [];
    });
}

export function resolveActionConstraintBakeTypes(owner, selectedTypes) {
    const selected = new Set(selectedTypes || []);
    if (selected.has('childOf')) {
        const ikBones = new Set((owner?.editorBoneIK || [])
            .filter((entry) => entry?.enabled !== false).map((entry) => entry.boneName));
        if ((owner?.editorBoneChildOf || []).some((entry) => entry?.enabled !== false
            && entry.targetObjectId && entry.affect !== 'bone' && ikBones.has(entry.boneName))) {
            selected.add('inverseKinematics');
        }
    }
    return selected;
}

export function withActionConstraintBakeSelection(owner, selectedTypes, sample) {
    const selected = new Set(selectedTypes || []);
    const snapshots = CONSTRAINT_TYPES.map(({ field }) => [field, clone(owner?.[field] || [])]);
    const mask = () => {
        CONSTRAINT_TYPES.forEach(({ type, field }) => {
            if (selected.has(type) || !Array.isArray(owner?.[field])) return;
            owner[field] = owner[field].map((entry) => ({ ...entry, enabled: false }));
        });
    };
    try {
        mask();
        return sample(mask);
    } finally {
        snapshots.forEach(([field, entries]) => { owner[field] = entries; });
    }
}
