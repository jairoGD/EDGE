# Materials System

Materials define how object surfaces look in-game.

## How Materials Are Assigned

- Materials are usually assigned through `materialSlots`.
- One model can use multiple slots (per mesh/material index).
- Reusing the same material across many objects is supported and recommended.

## Shader Types Available

- PBR (Standard)
- Phong
- Lambert
- Unlit (Basic)
- Toon

## Texture Layers and Transparency

- Materials support standard texture channels.
- Materials also support layered texture stacks (`textureLayers`) for more advanced surface composition.
- Layer transparency mode options:
  - `classic` (blend)
  - `hash` (dithered)
  - `auto`

## Face Orientation Modes

Supported modes:

- `normal`
- `billboard`
- `halo`
- `shadow`
- `shrinkwrap`

`shrinkwrap` has additional controls (distance, offset, tag filter) and is a specialized effect.

## Runtime Controls That Matter

- `renderPriority`: helps control draw ordering conflicts.
- `materialCastShadow` / `materialReceiveShadow`: per-material shadow behavior.

## Performance Guidance

- Reuse materials whenever possible.
- Keep layer stacks small on frequently spawned objects.
- Use complex layered/shrinkwrap effects only where they are visible and valuable.
- Validate transparency and sorting from real gameplay camera angles.

## Best Practices

1. Start simple, then add layers only when needed.
2. Keep naming consistent (`mat_*`) so slot assignment is easy to manage.
3. Test lit and unlit scenes before finalizing material tuning.

## See Also

- [Engine: Textures](/engine/textures)
- [Engine: Animation](/engine/animation)
- [Engine: Prefabs](/engine/prefabs)
- [Engine: Architecture](/engine/architecture)
