// Smoke test for Transform APIs
// Movement is automatic between two points.
// LEFT: reset local position to (0,0,0)
// RIGHT: rotate on Y
// DOWN: nudge local Y up

let pointA = null;
let pointB = null;
let targetPoint = 0;
let localYaw = 0;

function start() {
    if (!this || !edge) return;

    const world = edge.getValue(this, 'World Position');
    pointA = { x: world.x - 2, y: world.y, z: world.z };
    pointB = { x: world.x + 2, y: world.y, z: world.z };

    const localRot = edge.getValue(this, 'Local Angle');
    localYaw = Number(localRot.y) || 0;

    console.log('[Smoke][Transform] started', { pointA, pointB });
}

function update() {
    if (!this || !edge || !edge.Input || !pointA || !pointB) return;

    const destination = targetPoint === 0 ? pointA : pointB;
    const reached = edge.moveTo(this, destination, {
        speed: 2.5,
        stopDistance: 0.05
    });
    if (reached) targetPoint = targetPoint === 0 ? 1 : 0;

    if (edge.Input.down('right')) {
        const dt = edge.System ? edge.System.getDeltaTime() : 0.016;
        localYaw += 1.8 * dt;
        edge.setRotation(this, null, {
            axisMode: 'Y',
            singleValue: localYaw,
            influence: 1
        });
    }

    if (edge.Input.pressed('down')) {
        const localPos = edge.getValue(this, 'Local Position');
        edge.setPosition(this, null, {
            axisMode: 'Y',
            singleValue: (Number(localPos.y) || 0) + 0.2,
            influence: 1
        });
    }

    if (edge.Input.pressed('left')) {
        edge.setPosition(this, { x: 0, y: 0, z: 0 }, {
            axisMode: 'XYZ',
            influence: 1
        });
        console.log('[Smoke][Transform] local position reset');
    }
}

