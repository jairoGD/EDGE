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
    if (!this || !logic) return;

    const world = logic.getValue(this, 'World Position');
    pointA = { x: world.x - 2, y: world.y, z: world.z };
    pointB = { x: world.x + 2, y: world.y, z: world.z };

    const localRot = logic.getValue(this, 'Local Angle');
    localYaw = Number(localRot.y) || 0;

    console.log('[Smoke][Transform] started', { pointA, pointB });
}

function update() {
    if (!this || !logic || !logic.Input || !pointA || !pointB) return;

    const destination = targetPoint === 0 ? pointA : pointB;
    const reached = this.moveTo(destination, {
        speed: 2.5,
        stopDistance: 0.05
    });
    if (reached) targetPoint = targetPoint === 0 ? 1 : 0;

    if (logic.Input.down('right')) {
        const dt = logic.System ? logic.System.getDeltaTime() : 0.016;
        localYaw += 1.8 * dt;
        this.setRotation(null, {
            axisMode: 'Y',
            singleValue: localYaw,
            influence: 1
        });
    }

    if (logic.Input.pressed('down')) {
        const localPos = logic.getValue(this, 'Local Position');
        this.setPosition(null, {
            axisMode: 'Y',
            singleValue: (Number(localPos.y) || 0) + 0.2,
            influence: 1
        });
    }

    if (logic.Input.pressed('left')) {
        this.setPosition({ x: 0, y: 0, z: 0 }, {
            axisMode: 'XYZ',
            influence: 1
        });
        console.log('[Smoke][Transform] local position reset');
    }
}
