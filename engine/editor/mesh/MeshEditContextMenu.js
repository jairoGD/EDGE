export function availableMeshMenuItems(items) {
    const visible = [];
    for (const item of items) {
        if (item.disabled) continue;
        if (item.separator && (!visible.length || visible.at(-1).separator)) continue;
        visible.push(item);
    }
    if (visible.at(-1)?.separator) visible.pop();
    return visible;
}
