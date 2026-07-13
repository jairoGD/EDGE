
function start() {
    console.log("Starting Physics Verification...");

    // 1. Setup Test Hierarchy
const parent = logic.createObject("Parent", "box");
    parent.physicsType = 'DYNAMIC';
    parent.colliderType = 'CONVEX'; // Test case 2: aggregation
    parent.setPosition(0, 5, 0);

const child = logic.createObject("Child", "box");
    child.physicsType = 'NONE'; // Should NOT be in parent's collider
    child.setPosition(2, 5, 0); // Offset to the side
    child.setParent(parent);

    // Re-init physics to trigger hull generation
    parent.initPhysicsBody(window.engineRef);

    this.testTimer = 0;
    this.verified = false;
}

function update() {
    this.testTimer += Time.deltaTime;

    if (this.testTimer > 1.0 && !this.verified) {
        this.verified = true;

        // 2. Verify Case 2: Aggregation
        // We can't easily check the number of points in Ammo via JS without more bindings,
        // but we can check if the physics offset is correctly calculated.
        // If the child was aggregated, the physics offset would be skewed towards the child.

const parentGO = logic.find("Parent");
        if (parentGO) {
            console.log("Parent Physics Offset:", parentGO.physicsOffset);

            // Expected offset for a centered box should be (0,0,0) or very close
            if (Math.abs(parentGO.physicsOffset.x) > 0.5) {
                console.error("❌ Case 2 FAILED: Parent collider seems to include child mesh!");
            } else {
                console.log("✅ Case 2 SUCCESS: Parent collider does not seem to include child mesh.");
            }

            // 3. Verify Case 1: Offset/Sync
            const meshPos = new THREE.Vector3();
            parentGO.mesh.getWorldPosition(meshPos);

            const physicsPos = new THREE.Vector3();
            const transform = new Ammo.btTransform();
            parentGO.body.getMotionState().getWorldTransform(transform);
            const origin = transform.getOrigin();
            physicsPos.set(origin.x(), origin.y(), origin.z());

            // Account for physicsOffset
            const expectedPhysicsPos = meshPos.clone();
            if (parentGO.physicsOffset) {
                const q = new THREE.Quaternion();
                parentGO.mesh.getWorldQuaternion(q);
                const offset = parentGO.physicsOffset.clone().applyQuaternion(q);
                expectedPhysicsPos.add(offset);
            }

            const dist = physicsPos.distanceTo(expectedPhysicsPos);
            console.log("Mesh-Physics Sync Distance:", dist);

            if (dist < 0.05) {
                console.log("✅ Case 1 SUCCESS: Visual mesh and physics body are synced.");
            } else {
                console.error("❌ Case 1 FAILED: Visual mesh and physics body are desynced!");
            }
        }
    }
}

