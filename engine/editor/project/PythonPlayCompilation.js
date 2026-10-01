export async function compilePythonProjectForPlay(windowRef, projectRoot, onProgress = () => {}) {
    const response = await windowRef.fetch('/api/python/compile_project_stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectRoot })
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Python compilation request failed.');
    }
    if (!response.body?.getReader) {
        throw new Error('Python compilation progress stream is unavailable.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let result = null;

    function consumeLine(line) {
        if (!line.trim()) return;
        const event = JSON.parse(line);
        if (event.event === 'progress') {
            onProgress(event);
        } else if (event.event === 'done') {
            result = event.result;
        } else if (event.event === 'error') {
            throw new Error(event.error || 'Python compilation failed.');
        }
    }

    try {
        while (true) {
            const { value, done } = await reader.read();
            pending += decoder.decode(value || new Uint8Array(), { stream: !done });
            let newline = pending.indexOf('\n');
            while (newline !== -1) {
                consumeLine(pending.slice(0, newline));
                pending = pending.slice(newline + 1);
                newline = pending.indexOf('\n');
            }
            if (done) break;
        }
        consumeLine(pending);
    } finally {
        reader.releaseLock();
    }
    if (!result) throw new Error('Python compilation ended without a result.');
    return result;
}
