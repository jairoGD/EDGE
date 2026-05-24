# Engine Architecture

This page explains how EDGE runs your game in practice, so you can make better decisions while building.

## What Runs Every Frame

When Play Mode is active, the runtime loop follows this order:

1. Time and input update.
2. Script lifecycle check (load/start scripts that are ready).
3. Physics step (Rapier), including character movement.
4. Physics -> visual sync (rigid body transforms applied to objects).
5. Animation update (`AnimationMixer`).
6. Script/logic update (`update`, logic events, GUI events, input events).
7. Particles and audio update.
8. Render.

## Runtime Systems You Use Directly

- Scene and GameObject hierarchy.
- Materials and texture layers.
- Physics (Rapier).
- Animation actions.
- Logic scripts and node graphs.
- GUI runtime.
- Prefab loading/instancing.

## Editor Mode vs Play Mode

- Editor Mode:
For authoring. Includes helpers, gizmos, inspector tools, proxy visuals, and debug rendering.

- Play Mode:
For real runtime behavior. Physics simulation, script callbacks, logic events, GUI interaction, animation blending, and audio happen continuously.

## Why This Matters for You

1. If movement/collision feels wrong, check Physics settings first, not rendering.
2. If visuals look wrong, check material slots/shader settings, not logic.
3. If actions fire late, check script/logic wiring and event flow.
4. If repeated spawns hitch, check prefab/material prewarm and asset weight.

## See Also

- [Engine: GameObjects](/engine/game-objects)
- [Engine: Scene Settings](/engine/scene-settings)
- [Engine: Lights](/engine/lights)
- [Engine: Materials](/engine/materials)
- [Engine: Physics](/engine/physics)
