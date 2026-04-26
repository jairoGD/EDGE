
function start() {
    console.log("Starting Prefab Duplication Verification...");

    // 1. Setup: Create a PrefabActor
    const prefabPath = "prefabs/test_prefab.prefab";
    const original = window.engineRef.createPrefabActor("OriginalPrefab", prefabPath);
    console.log("Created original PrefabActor:", original.name, "Type:", original.type, "Path:", original.prefabPath);

    this.testTimer = 0;
    this.verified = false;
    this.originalUUID = original.uuid;
}

function update() {
    this.testTimer += Time.deltaTime;

    if (this.testTimer > 0.5 && !this.verified) {
        this.verified = true;

        // 2. Trigger Duplication
        const ImportCommands = import('./engine/editor/history/Commands.js?v=' + Date.now());
        ImportCommands.then(module => {
            const DuplicateObjectCommand = module.DuplicateObjectCommand;
            const cmd = new DuplicateObjectCommand(window.engineRef, this.originalUUID);
            cmd.execute();

            // 3. Verify
            const gameObjects = window.engineRef.gameObjects;
            const duplicated = gameObjects.find(go => go.name.startsWith("OriginalPrefab") && go.uuid !== this.originalUUID);

            if (duplicated) {
                console.log("Found duplicated object:", duplicated.name);
                console.log("Type:", duplicated.type);
                console.log("Prefab Path:", duplicated.prefabPath);

                if (duplicated.type === 'PrefabActor' && duplicated.prefabPath === "prefabs/test_prefab.prefab") {
                    console.log("✅ SUCCESS: Prefab duplicated correctly as PrefabActor with preserved path.");
                } else {
                    console.error("❌ FAILED: Duplicated object has wrong type or path.", {
                        expectedType: 'PrefabActor',
                        actualType: duplicated.type,
                        expectedPath: "prefabs/test_prefab.prefab",
                        actualPath: duplicated.prefabPath
                    });
                }
            } else {
                console.error("❌ FAILED: Could not find duplicated object.");
            }
        });
    }
}
