
async function verifyPrefabVisuals() {
    console.log("Starting Prefab Visuals Verification...");
    const engine = window.engineRef;
    if (!engine) {
        console.error("Engine not found!");
        return;
    }

    // 1. Create a dummy prefab file content (using a procedural cube)
    const prefabData = {
        metadata: { type: "EDGEPrefab", version: "1.0" },
        name: "TestPrefab",
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
        meshPath: "engine/editor/basicGeometry/Cube.model",
        children: []
    };

    const prefabPath = "prefabs/VerificationTest.prefab";
    const absolutePrefabPath = window.absolutizePath(prefabPath);

    console.log(`Creating test prefab at: ${absolutePrefabPath}`);

    // Use the backend to write the file
    try {
        const writeRes = await fetch('/fs/write?path=' + encodeURIComponent(absolutePrefabPath), {
            method: 'POST',
            body: JSON.stringify(prefabData)
        });

        if (!writeRes.ok) throw new Error("Failed to write test prefab file");

        console.log("Test prefab file created. Creating PrefabActor...");

        // 2. Create PrefabActor with relative path (simulating drag and drop)
        const actor = engine.createPrefabActor("TestActor", prefabPath);

        // 3. Trigger visual update
        console.log("Triggering updatePrefabProxyVisuals...");
        await engine.updatePrefabProxyVisuals(actor);

        // 4. Verify results
        const visuals = actor.visuals;
        if (visuals.children.length > 0) {
            console.log("笨・Visuals loaded successfully.");
            const mesh = visuals.children[0].children[0]; // buildVisuals hierarchy
            if (mesh && mesh.geometry && mesh.geometry.type === "BoxGeometry") {
                console.log("笨・Procedural BoxGeometry inside prefab verified.");
            } else {
                console.warn("笞・・Visuals found but geometry type check failed or structure changed.", mesh?.geometry?.type);
            }
        } else {
            console.error("笶・Failed to load visuals for PrefabActor.");
        }

    } catch (e) {
        console.error("Verification failed:", e);
    }

    console.log("Verification Complete.");
}

verifyPrefabVisuals();

