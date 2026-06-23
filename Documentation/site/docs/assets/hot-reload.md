# Hot Reload (Editor Only)

Hot reload updates changed assets in editor without reloading the scene.

## Scope

- Active in editor workflow.
- Not intended as a runtime gameplay system.

## Asset Types Covered

- Materials (`.mat`)
- Textures (common image formats)
- Models (`.model`, `.fbx`, `.glb`, `.gltf`, `.obj`)
- Audio assets used by speaker objects
- Prefab definitions (`.prefab`)

## Behavior Summary

- File changes are detected.
- Matching caches are invalidated.
- Affected scene objects are refreshed automatically.
- Texture changes use cache-busting versioning to force fresh reload.

## Runtime Consideration

- Editor hot reload exists for iteration speed.
- Runtime should avoid unnecessary file-watch/reload overhead.

## Troubleshooting

If a change does not appear:

1. Confirm file was saved to project path.
2. Confirm asset type is within supported hot-reload list.
3. Check that object actually references the changed asset.
4. Re-open asset inspector once to force UI refresh if needed.

## See Also

- [Assets: Import Pipeline](/assets/import-pipeline)
- [Assets: Prefab Spawn and Pooling](/assets/prefab-spawn-pooling)

