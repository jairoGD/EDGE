export function availableMeshMenuItems(items) {
    const visible = [];
    for (const item of items) {
        if (item.disabled) continue;
        if (Array.isArray(item.submenu)) {
            const submenu = availableMeshMenuItems(item.submenu);
            if (!submenu.length) continue;
            if (item.separator && (!visible.length || visible.at(-1).separator)) continue;
            visible.push({ ...item, submenu });
            continue;
        }
        if (item.separator && (!visible.length || visible.at(-1).separator)) continue;
        visible.push(item);
    }
    if (visible.at(-1)?.separator) visible.pop();
    return visible;
}

export function buildMeshEditMenu({ mode, count, showOccluded, canDuplicate, actions: a }) {
    const selected = count > 0, faces = mode === 'face', edges = mode === 'edge';
    return availableMeshMenuItems([
        { label: 'Mesh', submenu: [
            { label: 'Subdivide', disabled: !selected || mode === 'vertex', action: a.subdivide },
            { label: 'Loop Cut (Ctrl+R)', action: a.loopCut },
            { label: 'Fill Hole (F)', disabled: !edges || !selected, action: a.fill },
            { label: 'Connect Vertices (J)', disabled: mode !== 'vertex' || count !== 2, action: a.connect },
            { label: 'Extrude (E)', disabled: mode === 'vertex' || !selected, action: a.extrude },
            { label: 'Duplicate (Shift+D)', disabled: !canDuplicate, action: a.duplicate },
            { label: 'Remove Doubles', disabled: !selected, action: a.removeDoubles },
            { separator: true },
            ...(faces ? [
                { label: 'Delete Faces (Delete)', disabled: !selected, action: a.delete },
                { label: 'Dissolve Faces', disabled: count < 2, action: a.dissolve }
            ] : [{ label: 'Dissolve (Delete)', disabled: !selected, action: a.delete }])
        ] },
        { label: 'Transform', submenu: [
            { label: 'Slide (G, G)', disabled: faces || !selected, action: a.slide },
            { label: 'Inflate / Shrink (Alt+S)', disabled: !selected, action: a.inflate },
            { label: 'Bevel (Ctrl+B)', disabled: mode === 'vertex' || !selected, action: a.bevel }
        ] },
        { label: 'Shading', submenu: [
            { label: 'Flip Normals', disabled: !faces || !selected, action: a.flipNormals },
            { label: 'Recalculate Normals (Shift+N)', disabled: !faces || !selected, action: a.recalculateNormals },
            { label: 'Corner Angle', disabled: !faces || !selected, action: a.cornerAngle },
            { label: 'Set Material…', disabled: !faces || !selected, action: a.material }
        ] },
        { label: 'Selection', submenu: [
            { label: 'Select All (A)', action: a.selectAll },
            { label: 'Select Linked (L)', disabled: !selected, action: a.selectLinked },
            { label: 'Invert Selection (Ctrl+I)', action: a.invert },
            { label: 'Grow Selection (Ctrl++)', disabled: !selected, action: a.grow },
            { label: 'Shrink Selection (Ctrl+-)', disabled: !selected, action: a.shrink },
            { label: 'Focus Selection (Shift+F)', disabled: !selected, action: a.focus },
            { separator: true },
            { label: 'Show Occluded Edges / Vertices', checked: showOccluded, action: a.toggleOccluded }
        ] },
        { label: 'UV', submenu: [
            { label: 'Mark Seam', disabled: !edges || !selected, action: a.markSeam },
            { label: 'Clear Seam', disabled: !edges || !selected, action: a.clearSeam }
        ] }
    ]);
}
