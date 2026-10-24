export function conciseEditorConsoleText(value, maxLength = 600) {
    const lines = String(value || '').split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !/^at\s+\S/.test(line));
    const text = lines.join(' | ');
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}
