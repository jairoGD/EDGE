export class RaycastNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _distanceToPoint(startPos, point) {
        return startPos.distanceTo(new this._THREE.Vector3(point.x, point.y, point.z));
    }

    handleNode(node, runtime = {}) {
        if (!node || node.type !== 'EDGE-raycast') return { handled: false, stop: false };

        const THREERef = runtime.three;
        const RAPIERRef = runtime.rapier;
        this._THREE = THREERef;
        if (!THREERef || !RAPIERRef || !this.engine || !this.engine.physicsWorld) {
            const data = this._ensureNodeData(node);
            data.hit = false;
            data.hitObject = null;
            data.hitPoint = { x: 0, y: 0, z: 0 };
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const targetName = runtime.resolveData(node, 'target');
        const dx = runtime.resolveData(node, 'direction', 'x');
        const dy = runtime.resolveData(node, 'direction', 'y');
        const dz = runtime.resolveData(node, 'direction', 'z');
        const dist = parseFloat(runtime.resolveData(node, 'distance')) || 10.0;
        const tag = runtime.resolveData(node, 'tag');
        const shape = runtime.resolveData(node, 'shape') || 'Line';
        const angle = parseFloat(runtime.resolveData(node, 'angle')) || 45.0;
        const showDebug = runtime.resolveData(node, 'showDebug');
        const xRay = runtime.resolveData(node, 'xRay');

        const originObj = runtime.resolveTargetFromInput(node, 'target', targetName, true);

        let hit = false;
        let hitObject = null;
        let hitPoint = { x: 0, y: 0, z: 0 };

        if (originObj && originObj.mesh) {
            const startPos = new THREERef.Vector3();
            originObj.mesh.getWorldPosition(startPos);

            const rawDir = new THREERef.Vector3(parseFloat(dx) || 0, parseFloat(dy) || 0, parseFloat(dz) || 0);
            if (rawDir.lengthSq() < 0.00001) rawDir.set(0, 0, 1);
            const worldDir = rawDir.clone().applyQuaternion(originObj.mesh.quaternion).normalize();

            if (shape === 'Line') {
                const endPos = startPos.clone().add(worldDir.clone().multiplyScalar(dist));
                const ray = new RAPIERRef.Ray(startPos, worldDir);

                if (xRay) {
                    let bestDist = Infinity;
                    this.engine.physicsWorld.intersectionsWithRay(ray, dist, true, (hitInfo) => {
                        const collider = hitInfo.collider;
                        const body = collider.parent();
                        const hitGo = this.engine.gameObjects.find((go) => go.body === body);

                        if (hitGo && hitGo !== originObj && (!tag || (hitGo.tags && hitGo.tags.includes(tag)))) {
                            if (hitInfo.toi < bestDist) {
                                bestDist = hitInfo.toi;
                                hit = true;
                                hitObject = hitGo;
                                const hPos = ray.pointAt(hitInfo.toi);
                                hitPoint = { x: hPos.x, y: hPos.y, z: hPos.z };
                            }
                        }
                        return true;
                    });
                } else {
                    const hitInfo = this.engine.physicsWorld.castRay(ray, dist, true, null, null, null, originObj.body);
                    if (hitInfo) {
                        const collider = hitInfo.collider;
                        const body = collider.parent();
                        const hitGo = this.engine.gameObjects.find((go) => go.body === body);
                        if (hitGo && hitGo !== originObj && (!tag || (hitGo.tags && hitGo.tags.includes(tag)))) {
                            hit = true;
                            hitObject = hitGo;
                            const hPos = ray.pointAt(hitInfo.toi);
                            hitPoint = { x: hPos.x, y: hPos.y, z: hPos.z };
                        }
                    }
                }

                if (showDebug && this.engine.debugDrawLine) this.engine.debugDrawLine(startPos.clone(), endPos.clone(), hit ? 0x00ff00 : 0xff0000);
            } else {
                const sampleRays = [worldDir.clone()];

                if (shape === 'Cone') {
                    const angleRad = (angle * Math.PI) / 180;
                    const axis = worldDir.clone();
                    const tangent = (Math.abs(axis.y) > 0.9) ? new THREERef.Vector3(1, 0, 0) : new THREERef.Vector3(0, 1, 0);
                    tangent.cross(axis).normalize();
                    const bitangent = axis.clone().cross(tangent).normalize();
                    for (let i = 0; i < 4; i++) {
                        const theta = (i / 4) * Math.PI * 2;
                        const edgeDir = axis.clone()
                            .add(tangent.clone().multiplyScalar(Math.cos(theta) * Math.tan(angleRad)))
                            .add(bitangent.clone().multiplyScalar(Math.sin(theta) * Math.tan(angleRad)))
                            .normalize();
                        sampleRays.push(edgeDir);
                    }
                } else if (shape === 'Disk') {
                    const forward = worldDir.clone();
                    forward.y = 0;
                    forward.normalize();
                    const angleRad = (angle * Math.PI) / 180;
                    sampleRays.push(forward.clone().applyAxisAngle(new THREERef.Vector3(0, 1, 0), angleRad));
                    sampleRays.push(forward.clone().applyAxisAngle(new THREERef.Vector3(0, 1, 0), -angleRad));
                }

                for (const sDir of sampleRays) {
                    const ray = new RAPIERRef.Ray(startPos, sDir);
                    const hitInfo = this.engine.physicsWorld.castRay(ray, dist, true, null, null, null, originObj.body);

                    if (hitInfo) {
                        const collider = hitInfo.collider;
                        const body = collider.parent();
                        const hitGo = this.engine.gameObjects.find((go) => go.body === body);
                        if (hitGo && hitGo !== originObj && (!tag || (hitGo.tags && hitGo.tags.includes(tag)))) {
                            const hPos = ray.pointAt(hitInfo.toi);
                            const d = startPos.distanceTo({ x: hPos.x, y: hPos.y, z: hPos.z });
                            if (!hit || d < this._distanceToPoint(startPos, hitPoint)) {
                                hit = true;
                                hitObject = hitGo;
                                hitPoint = { x: hPos.x, y: hPos.y, z: hPos.z };
                            }
                        }
                    }
                    if (hit && !xRay) break;
                }

                if (!hit || xRay) {
                    const candidates = this.engine.gameObjects.filter((go) => {
                        if (go === originObj) return false;
                        if (tag && !(go.tags && go.tags.includes(tag))) return false;
                        const goPos = new THREERef.Vector3();
                        go.mesh.getWorldPosition(goPos);
                        const d = startPos.distanceTo(goPos);
                        if (d > dist) return false;
                        const toObj = goPos.clone().sub(startPos).normalize();
                        if (shape === 'Cone') {
                            return (worldDir.angleTo(toObj) * 180 / Math.PI) <= angle;
                        }
                        if (shape === 'Disk') {
                            const flatStart = new THREERef.Vector3(startPos.x, 0, startPos.z);
                            const flatGo = new THREERef.Vector3(goPos.x, 0, goPos.z);
                            const flatWorldDir = new THREERef.Vector3(worldDir.x, 0, worldDir.z).normalize();
                            const flatToObj = flatGo.clone().sub(flatStart).normalize();
                            return (flatWorldDir.angleTo(flatToObj) * 180 / Math.PI) <= angle && Math.abs(goPos.y - startPos.y) < 1.0;
                        }
                        return false;
                    });

                    candidates.sort((a, b) => {
                        const pa = new THREERef.Vector3();
                        a.mesh.getWorldPosition(pa);
                        const pb = new THREERef.Vector3();
                        b.mesh.getWorldPosition(pb);
                        return startPos.distanceTo(pa) - startPos.distanceTo(pb);
                    });

                    for (const cand of candidates) {
                        const tPos = new THREERef.Vector3();
                        cand.mesh.getWorldPosition(tPos);
                        const d = startPos.distanceTo(tPos);

                        if (hit && d >= this._distanceToPoint(startPos, hitPoint)) continue;

                        const dirToCand = tPos.clone().sub(startPos).normalize();
                        const ray = new RAPIERRef.Ray(startPos, dirToCand);
                        const hitInfo = this.engine.physicsWorld.castRay(ray, d, true, null, null, null, originObj.body);

                        let isObstructed = false;
                        if (hitInfo && !xRay) {
                            const collider = hitInfo.collider;
                            const body = collider.parent();
                            const hGo = this.engine.gameObjects.find((go) => go.body === body);
                            if (hGo && hGo !== cand && hGo !== originObj) isObstructed = true;
                        }
                        if (!isObstructed) {
                            hit = true;
                            hitObject = cand;
                            hitPoint = { x: tPos.x, y: tPos.y, z: tPos.z };
                            if (!xRay) break;
                        }
                    }
                }

                if (showDebug && hit && this.engine.debugDrawLine) {
                    this.engine.debugDrawLine(startPos.clone(), new THREERef.Vector3(hitPoint.x, hitPoint.y, hitPoint.z), 0x00ff00);
                }

                if (showDebug && this.engine.debugDrawLine) {
                    const color = 0x555555;
                    const segments = 12;

                    if (shape === 'Cone') {
                        const angleRad = (angle * Math.PI) / 180;
                        const axis = worldDir.clone();
                        const tangent = (Math.abs(axis.y) > 0.9) ? new THREERef.Vector3(1, 0, 0) : new THREERef.Vector3(0, 1, 0);
                        tangent.cross(axis).normalize();
                        const bitangent = axis.clone().cross(tangent).normalize();
                        const radius = Math.tan(angleRad) * dist;
                        const points = [];

                        for (let i = 0; i < segments; i++) {
                            const theta = (i / segments) * Math.PI * 2;
                            const p = startPos.clone()
                                .add(axis.clone().multiplyScalar(dist))
                                .add(tangent.clone().multiplyScalar(Math.cos(theta) * radius))
                                .add(bitangent.clone().multiplyScalar(Math.sin(theta) * radius));
                            points.push(p);
                        }
                        for (let i = 0; i < segments; i++) {
                            const pCurrent = points[i];
                            const pNext = points[(i + 1) % segments];
                            this.engine.debugDrawLine(startPos.clone(), pCurrent, color);
                            this.engine.debugDrawLine(pCurrent, pNext, color);
                        }
                    } else if (shape === 'Disk') {
                        const forward = worldDir.clone();
                        forward.y = 0;
                        forward.normalize();
                        const right = new THREERef.Vector3(0, 1, 0).cross(forward).normalize();
                        const points = [];
                        const isFullCircle = angle >= 180;
                        const sweepAngle = isFullCircle ? 360 : angle * 2;
                        const halfSweep = isFullCircle ? 180 : angle;

                        for (let i = 0; i <= segments; i++) {
                            const theta = ((-halfSweep + (i / segments) * sweepAngle) * Math.PI) / 180;
                            const p = startPos.clone()
                                .add(forward.clone().multiplyScalar(Math.cos(theta) * dist))
                                .add(right.clone().multiplyScalar(Math.sin(theta) * dist));
                            points.push(p);
                        }

                        for (let i = 0; i < points.length - 1; i++) {
                            this.engine.debugDrawLine(points[i], points[i + 1], color);
                        }
                        if (!isFullCircle) {
                            this.engine.debugDrawLine(startPos.clone(), points[0], color);
                            this.engine.debugDrawLine(startPos.clone(), points[points.length - 1], color);
                        }
                    }
                }
            }
        }

        const data = this._ensureNodeData(node);
        data.hit = hit;
        data.hitObject = hitObject;
        data.hitPoint = hitPoint;

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }
}
