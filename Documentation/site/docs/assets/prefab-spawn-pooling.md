# Prefab Spawn and Pooling

Spawn performance depends on how prefab assets are warmed, instantiated, reused, and revealed.

## Spawn Lifecycle

1. Resolve prefab definition.
2. Ensure runtime dependencies are ready (models/materials/textures/scripts).
3. Instantiate or reuse instance from pool.
4. Reveal only when render-ready to avoid flicker.

## Why Pooling Matters

- Reduces allocation churn and repeated setup cost.
- Stabilizes frame time for frequently spawned gameplay objects.
- Helps avoid spikes during combat-heavy or VFX-heavy moments.

## Recommended Strategy

- Prewarm high-frequency prefabs before gameplay peak.
- Reuse instances instead of always creating/destroying.
- Reset state on checkout/checkin (logic flags, transforms, visual state).
- Keep optional expensive parts configurable (for example dynamic lights).

## Reveal-When-Ready Pattern

- Keep spawned instance hidden until required textures/materials are ready.
- Reveal in a controlled step after readiness checks.
- Prevent “mesh appears first, texture appears later” flicker.

## Profiling Focus

- First spawn vs repeated spawn timing.
- CPU spikes from object creation and hierarchy setup.
- GPU spikes from first light/shader/texture uploads.

## See Also

- [Engine: Prefabs](../engine/prefabs.md)
- [Assets: Import Pipeline](import-pipeline.md)
- [Troubleshooting: Performance Guidelines](../troubleshooting/performance.md)

