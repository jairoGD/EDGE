
async function verifyPrimitives() {
    console.log("Starting Procedural Primitives Verification...");
    const engine = window.engineRef;
    if (!engine) {
        console.error("Engine not found!");
        return;
    }

    const testTypes = ['Cube', 'Sphere', 'Cylinder', 'Capsule', 'Plane'];

    for (const type of testTypes) {
        console.log(`Testing primitive: ${type}`);

        // 1. Create the primitive path as defined in index.html
        const path = `engine/editor/basicGeometry/${type}.model`;

        // 2. Create GameObject
        const go = engine.createGameObject(`Test_${type}`);
        go.meshPath = path;

        // 3. Trigger mesh load
        await engine.loadMeshForObject(go);

        // 4. Verify results
        const meshGroup = go.mesh;
        const actualMesh = meshGroup.children[0];

        if (!actualMesh) {
            console.error(`❌ Failed to create mesh for ${type}`);
            continue;
        }

        const geometryType = actualMesh.geometry.type;
        console.log(`   Geometry type: ${geometryType}`);

        let expectedGeometry;
        switch (type) {
            case 'Cube': expectedGeometry = 'BoxGeometry'; break;
            case 'Sphere': expectedGeometry = 'SphereGeometry'; break;
            case 'Cylinder': expectedGeometry = 'CylinderGeometry'; break;
            case 'Capsule': expectedGeometry = 'CapsuleGeometry'; break;
            case 'Plane': expectedGeometry = 'PlaneGeometry'; break;
        }

        if (geometryType === expectedGeometry) {
            console.log(`   ✅ ${type} geometry verified.`);
        } else {
            console.error(`   ❌ ${type} geometry mismatch! Expected ${expectedGeometry}, got ${geometryType}`);
        }

        if (meshGroup.userData.isPrimitive) {
            console.log(`   ✅ userData.isPrimitive flag set.`);
        } else {
            console.error(`   ❌ userData.isPrimitive flag NOT set.`);
        }
    }

    console.log("Verification Complete.");
}

verifyPrimitives();
