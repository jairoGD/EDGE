# Performance Guidelines

Use these guidelines to keep editor and runtime responsive as project complexity grows.

## General Rules

- Measure first, optimize second.
- Profile first-spawn and repeated-spawn behavior separately.
- Validate performance in representative gameplay scenarios.

## Spawn and Prefab Performance

- Prewarm frequently used prefabs.
- Use pooling for high-frequency spawn systems.
- Keep prefab hierarchies focused and avoid unnecessary deep nesting.
- Gate expensive optional effects (for example point lights) when possible.

## Render and Material Performance

- Reuse materials instead of creating many near-identical variants.
- Keep texture layer stacks as lean as possible on frequently visible assets.
- Reduce transparent-overdraw heavy setups when not required.
- Validate first-use shader/texture upload spikes.

## Animation and Logic Performance

- Avoid unguarded one-shot action triggers in per-frame update paths.
- Keep state graphs modular and avoid giant catch-all states.
- Debounce noisy transitions and event loops.

## Physics Performance

- Prefer simpler collider shapes where practical.
- Keep dynamic body count under control in active gameplay zones.
- Use trigger volumes intentionally to avoid unnecessary collision workload.

## Practical Debug Checklist

1. Identify whether bottleneck is CPU, GPU, loading, or logic loop.
2. Reproduce with minimal test scene.
3. Isolate one subsystem at a time (spawn, lighting, animation, physics).
4. Apply targeted fix and re-measure.

## See Also

- [Assets: Prefab Spawn and Pooling](../assets/prefab-spawn-pooling.md)
- [Assets: Hot Reload (Editor Only)](../assets/hot-reload.md)
- [Engine: Physics](../engine/physics.md)

