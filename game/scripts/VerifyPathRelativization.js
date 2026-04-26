
function start() {
    console.log("Starting Path Relativization Verification...");

    const root = window.projectRoot.replace(/\\/g, '/');
    const testPath = root + "/prefabs/test.prefab";

    // 1. Test Helpers
    const rel = window.relativizePath(testPath);
    const abs = window.absolutizePath(rel);

    console.log("Original:", testPath);
    console.log("Relativized:", rel);
    console.log("Absolutized:", abs);

    if (rel.startsWith('/') && !rel.toLowerCase().includes(root.toLowerCase())) {
        console.log("✅ SUCCESS: Helper relativized path correctly.");
    } else {
        console.error("❌ FAILED: Helper did not relativize correctly.", rel);
    }

    if (abs.toLowerCase() === testPath.toLowerCase()) {
        console.log("✅ SUCCESS: Helper absolutized path correctly.");
    } else {
        console.error("❌ FAILED: Helper did not absolutize correctly.", abs);
    }

    // 2. Test uiCreatePrefabProxy
    window.uiCreatePrefabProxy(testPath);
    const actor = window.engineRef.gameObjects.find(g => g.name === "test" && g.type === 'PrefabActor');
    if (actor) {
        console.log("Created actor prefabPath:", actor.prefabPath);
        if (actor.prefabPath === rel) {
            console.log("✅ SUCCESS: UI created actor with relative path.");
        } else {
            console.error("❌ FAILED: Actor has absolute path.", actor.prefabPath);
        }
    } else {
        console.error("❌ FAILED: Could not find created Pref_Actor.");
    }

    // 3. Test uiSetRenderMesh
    const go = window.engineRef.createObject("TestMeshObj");
    const meshPath = root + "/models/cube.model";
    window.uiSetRenderMesh(go.uuid, meshPath);
    console.log("GameObject meshPath:", go.meshPath);
    if (go.meshPath === window.relativizePath(meshPath)) {
        console.log("✅ SUCCESS: UI set mesh with relative path.");
    } else {
        console.error("❌ FAILED: Mesh path is absolute.", go.meshPath);
    }
}
