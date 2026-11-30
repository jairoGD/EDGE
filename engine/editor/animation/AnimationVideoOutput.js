export async function createAnimationVideoOutput({ canvas, format, fps }) {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeVideo } =
        await import('../../vendor/mediabunny/mediabunny-1.25.0.min.mjs');
    const mp4 = format === 'mp4';
    const bitrate = 12_000_000;
    const dimensions = { width: canvas.width, height: canvas.height, bitrate };
    let codec;
    for (const candidate of mp4 ? ['avc'] : ['vp9', 'vp8']) {
        if (await canEncodeVideo(candidate, dimensions)) {
            codec = candidate;
            break;
        }
    }
    if (!codec) throw new Error(`Video encoding is unavailable for ${format.toUpperCase()} at this resolution.`);

    const target = new BufferTarget();
    const output = new Output({ target, format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat() });
    const source = new CanvasSource(canvas, { codec, bitrate });
    output.addVideoTrack(source, { frameRate: fps });
    try {
        await output.start();
    } catch (error) {
        await output.cancel();
        throw error;
    }
    return {
        addFrame(timestamp, duration) {
            return source.add(timestamp, duration);
        },
        async finish() {
            await output.finalize();
            return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
        },
        async dispose() {
            if (output.state !== 'finalized') await output.cancel();
        }
    };
}
