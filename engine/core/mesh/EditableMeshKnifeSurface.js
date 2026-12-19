import * as THREE from 'three';

// The screen is the stroke's parameter space. In perspective a midpoint on
// screen is generally not the midpoint of the corresponding segment in 3D.
export function createKnifeStrokeProjection(start, end, camera) {
    const a = start.clone().project(camera), b = end.clone().project(camera);
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-18) return null;

    function parameter(point) {
        const ndc = point.clone().project(camera);
        return ((ndc.x - a.x) * dx + (ndc.y - a.y) * dy) / lengthSq;
    }

    function clip(p, q, matrixWorld) {
        const worldP = p.clone().applyMatrix4(matrixWorld), worldQ = q.clone().applyMatrix4(matrixWorld);
        const w0 = -worldP.clone().applyMatrix4(camera.matrixWorldInverse).z;
        const w1 = -worldQ.clone().applyMatrix4(camera.matrixWorldInverse).z;
        if (w0 < camera.near && w1 < camera.near) return null;
        if (w0 > camera.far && w1 > camera.far) return null;
        const f0 = w0 < camera.near || w0 > camera.far
            ? (THREE.MathUtils.clamp(w0, camera.near, camera.far) - w0) / (w1 - w0) : 0;
        const f1 = w1 < camera.near || w1 > camera.far
            ? (THREE.MathUtils.clamp(w1, camera.near, camera.far) - w0) / (w1 - w0) : 1;
        const t0 = parameter(worldP.clone().lerp(worldQ, f0));
        const t1 = parameter(worldP.clone().lerp(worldQ, f1));
        const start = Math.max(0, Math.min(t0, t1));
        const end = Math.min(1, Math.max(t0, t1));
        if (end - start < 1e-10) return null;

        function at(t) {
            const alpha = (t - t0) / (t1 - t0);
            const wa = THREE.MathUtils.lerp(w0, w1, f0), wb = THREE.MathUtils.lerp(w0, w1, f1);
            const fraction = camera.isPerspectiveCamera ? alpha * wa / (wb * (1 - alpha) + alpha * wa) : alpha;
            return p.clone().lerp(q, THREE.MathUtils.lerp(f0, f1, fraction));
        }

        return { start, end, at };
    }

    return { clip };
}

export function intersectKnifeTriangle(triangle, plane, epsilon) {
    const distances = triangle.map(point => {
        const distance = plane.distanceToPoint(point);
        return Math.abs(distance) <= epsilon ? 0 : distance;
    });
    if (distances.every(distance => distance === 0)) return null;

    const points = [];
    for (let i = 0; i < 3; i++) {
        const next = (i + 1) % 3;
        const a = distances[i], b = distances[next];
        if (a === 0) points.push(triangle[i]);
        if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
            points.push(triangle[i].clone().lerp(triangle[next], a / (a - b)));
        }
    }
    return points.length === 2 ? points : null;
}
