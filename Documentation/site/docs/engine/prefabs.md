# Prefabs System

A prefab is a reusable saved object hierarchy (`.prefab`) that you can instantiate many times.

## Why Prefabs Matter

- Reuse complex setups (mesh + logic + particles + lights).
- Keep scenes clean and consistent.
- Update repeated content faster.

## How EDGE Handles Prefabs

- In editor, `PrefabActor` works as a proxy/reference to a prefab path.
- At runtime, prefab data is instantiated into real objects.
- Nested prefab references are supported, with cycle validation/protection.

## Typical Workflow

1. Build the hierarchy once.
2. Save as `.prefab`.
3. Place via PrefabActor in scene, or spawn via logic.
4. Test first spawn and repeated spawn behavior.
5. If needed, unpack/edit and resave.

## Runtime and Performance

- Prefab definitions are cached.
- Runtime preloading/warmup exists for spawn-heavy flows.
- Spawn systems support pool warmup paths.
- Prefab asset changes can invalidate cache and refresh dependents.

## Performance Guidelines

1. Prewarm frequently spawned prefabs.
2. Avoid expensive first-spawn in critical gameplay moments.
3. Keep optional heavy effects configurable for lower-end targets.
4. Reuse shared materials and meshes across prefab variants.

## Best Practices

1. Keep one gameplay purpose per prefab.
2. Use consistent naming (`prefab_enemy_*`, `prefab_ui_*`, etc.).
3. Avoid deep unnecessary nesting.
4. Validate prefab reference graph to avoid circular dependencies.

## See Also

- [Engine: Materials](/engine/materials)
- [Engine: Animation](/engine/animation)
- [Engine: Physics](/engine/physics)
