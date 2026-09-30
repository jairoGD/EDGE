const LUMA = [0.2126, 0.7152, 0.0722];

function blurAxis(source, target, resolution, axis, weights) {
    const [nx, ny, nz] = resolution;
    const radius = weights.length - 1;
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const targetOffset = (x + y * nx + z * nx * ny) * 27;
        let totalWeight = 0;
        for (let step = -radius; step <= radius; step++) {
            const sx = x + (axis === 0 ? step : 0);
            const sy = y + (axis === 1 ? step : 0);
            const sz = z + (axis === 2 ? step : 0);
            if (sx < 0 || sx >= nx || sy < 0 || sy >= ny || sz < 0 || sz >= nz) continue;
            const weight = weights[Math.abs(step)];
            const sourceOffset = (sx + sy * nx + sz * nx * ny) * 27;
            totalWeight += weight;
            for (let channel = 0; channel < 27; channel++) {
                target[targetOffset + channel] += source[sourceOffset + channel] * weight;
            }
        }
        for (let channel = 0; channel < 27; channel++) target[targetOffset + channel] /= totalWeight;
    }
}

export function applyProbeGridColorBleed(coefficients, resolution, amount = 1, reach = 0) {
    const strength = Math.max(0, Math.min(12, Number(amount) || 0));
    const spread = Math.max(0, Math.min(6, Number(reach) || 0));
    if (strength === 1 && spread === 0) return coefficients;

    const chroma = new Float32Array(coefficients.length);
    const neutral = new Float32Array(coefficients.length);
    for (let index = 0; index < coefficients.length; index += 3) {
        const luminance = coefficients[index] * LUMA[0]
            + coefficients[index + 1] * LUMA[1]
            + coefficients[index + 2] * LUMA[2];
        for (let channel = 0; channel < 3; channel++) {
            neutral[index + channel] = luminance;
            chroma[index + channel] = coefficients[index + channel] - luminance;
        }
    }

    let propagated = null;
    if (spread > 0.01 && strength > 0) {
        const radius = Math.ceil(spread * 2);
        const weights = Array.from({ length: radius + 1 }, (_, step) => Math.exp(-0.5 * (step / spread) ** 2));
        const passX = new Float32Array(chroma.length);
        const passY = new Float32Array(chroma.length);
        propagated = new Float32Array(chroma.length);
        blurAxis(chroma, passX, resolution, 0, weights);
        blurAxis(passX, passY, resolution, 1, weights);
        blurAxis(passY, propagated, resolution, 2, weights);
    }

    const output = new Float32Array(coefficients.length);
    const spreadGain = 1 - Math.exp(-spread);
    for (let index = 0; index < output.length; index++) {
        output[index] = neutral[index] + strength * (chroma[index] + spreadGain * (propagated?.[index] || 0));
    }
    return output;
}
