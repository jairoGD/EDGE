function splitAssetName(fileName, isDirectory = false) {
    const safeName = String(fileName || '');
    if (isDirectory) return { stem: safeName, extension: '' };
    const dotIndex = safeName.lastIndexOf('.');
    if (dotIndex <= 0) return { stem: safeName, extension: '' };
    return {
        stem: safeName.slice(0, dotIndex),
        extension: safeName.slice(dotIndex)
    };
}

function parseNumberedStem(stem) {
    const separated = String(stem || '').match(/^(.*?)([ _-])(\d{2,})$/);
    if (separated) {
        return {
            prefix: `${separated[1]}${separated[2]}`,
            counter: Number(separated[3]) + 1,
            width: separated[3].length
        };
    }

    const attached = String(stem || '').match(/^(.*?)(\d{2,})$/);
    if (attached) {
        return {
            prefix: attached[1],
            counter: Number(attached[2]) + 1,
            width: attached[2].length
        };
    }

    return {
        prefix: String(stem || ''),
        counter: 1,
        width: 2
    };
}

export function allocateAssetDuplicateName(fileName, existingNames = [], isDirectory = false) {
    const { stem, extension } = splitAssetName(fileName, isDirectory);
    const numbered = parseNumberedStem(stem);
    const occupied = new Set(
        Array.from(existingNames || [], (name) => String(name || '').toLowerCase())
    );

    for (let counter = numbered.counter; counter < Number.MAX_SAFE_INTEGER; counter += 1) {
        const suffix = String(counter).padStart(Math.max(2, numbered.width), '0');
        const candidate = `${numbered.prefix}${suffix}${extension}`;
        if (!occupied.has(candidate.toLowerCase())) return candidate;
    }

    throw new Error(`Could not allocate a duplicate name for "${fileName}".`);
}
