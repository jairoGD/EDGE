export function getFbxUvAttributeNames(geometry) {
    return Object.keys(geometry?.attributes || {})
        .filter((name) => /^uv(?:[1-9]\d*)?$/.test(name));
}

export function invertFbxUvYAxis(geometry) {
    if (!geometry?.getAttribute) return 0;
    let inverted = 0;
    getFbxUvAttributeNames(geometry).forEach((name) => {
        const attribute = geometry.getAttribute(name);
        if (!attribute?.getX || !attribute?.getY || !attribute?.setXY) return;
        for (let index = 0; index < attribute.count; index += 1) {
            attribute.setXY(index, attribute.getX(index), 1 - attribute.getY(index));
        }
        attribute.needsUpdate = true;
        inverted += 1;
    });
    return inverted;
}
