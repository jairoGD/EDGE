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

## Automatic Water Ripples

For a complete explanation of the graph, including the movement-driven `Map Range` setup, see [Water Ripple Shader Node](/shader-nodes/water-ripple).

Water interaction can be configured entirely in the Shader Graph:

1. Add `Get Object Data` and select one object by name/UUID or a list by tag.
2. Connect `Get Object Data > Objects` to `Water Ripple > Objects`.
3. Connect an optional normal map to `Water Ripple > Normal`.
4. Connect `Water Ripple > Normal` to the surface shader's `Normal` input.
5. For a stylized color layer, connect `Water Ripple > Color` to `Base Color`, `Emission`, or a color-compositing node.

`Radius Mode` can derive a separate contact radius from each object's cached bounds, world scale, or a fixed value. `Contact Distance`, `Surface Axis`, `Move Threshold`, and `Emission Frequency` control automatic surface detection and how many wakes a moving object emits per second. `Wave Frequency` controls the ring density inside each procedural ripple. `Size Influence` transfers the detected object size to the visual ripple radius. `Fade In` smooths the beginning and `Fade Out` smooths the end after the wave reaches its radius.

Every numeric Water Ripple control is also available as an input socket: `Total Limit`, `Radius`, `Strength`, `Wave Frequency`, `Speed`, `Falloff`, `Fade In`, `Fade Out`, `Size Influence`, `Contact Distance`, `Move Threshold`, and `Emission Frequency`. The `Linear Velocity` Vector2 also has an input socket. A disconnected socket uses the value shown in the node and has no added runtime cost. Connected chains are evaluated according to the parameter: detection and per-emission scalar values use the runtime evaluator, while Linear Velocity remains a lightweight shader value. Visual ripple properties are captured when a ripple is emitted instead of being recalculated per fragment. `Get Object Data > Speed` exposes the magnitude of the tracked object's velocity, making it suitable for a `Map Range` that drives ripple `Speed` or `Emission Frequency`. Connecting `Velocity` directly to `Map Range > Value` also uses the vector magnitude. An `Emission Frequency` result of zero disables new automatic ripples, including entry and surface-crossing impacts; already-active ripples finish their normal Fade Out.

`Linear Velocity` moves active ripple centers across the surface independently from radial `Speed`. With `Follow UV Map` disabled, its Vector2 components use the global plane axes selected by `Surface Axis`. With the option enabled, they follow the mesh U/V orientation, with adaptive correction that preserves approximate world-space speed across differently scaled UV regions. This uses one `vec2` uniform and does not enlarge the per-ripple DataTexture record.

When `Total Limit` is connected, its runtime value is clamped to 1–256. The backing data texture reserves the maximum capacity so the limit can change without recompiling the shader, while the fragment loop still stops at the live ripple count.

`Total Limit` is one shared cap for all impacts created by the Water Ripple node, not a cap per interacting object. It defaults to 100 and can be configured from 1 to 256. Ripples remain alive until their Fade Out ends. If the total limit is exceeded, the runtime retains the ripples nearest to the active camera and removes the farthest ones. Ripple records are stored in one compact floating-point data texture, avoiding large uniform arrays and the old 4/8-slot replacement pop. This path is also used in exported builds.

For the lower-instruction texture path, connect `Image Texture > Color` directly to `Water Ripple > Ripple Texture`. Use a tangent-space ripple normal texture (neutral normal color `#8080ff`) with flat edges when using the `Normal` output. Each active ripple then needs one profile sample in addition to its compact state reads and removes the procedural `sin`, `pow`, and radial-distance operations. `Frequency` and `Falloff` are authored into the texture; `Radius`, `Speed`, `Strength`, `Fade In`, and `Fade Out` still apply. If the input is left disconnected, the procedural normal version is used.

The `Color` output uses the original RGB and alpha from `Ripple Texture` with the same world-space stamp, propagation, Fade In, Fade Out, and ripple history. Pixels outside active ripple stamps are white, so the output is convenient as a multiply layer. Transparent texture pixels also remain white. If `Ripple Texture` is disconnected, `Color` is constant white. Color sampling is converted to linear space while the `Normal` path keeps the source as non-color data, allowing the same texture input to support either workflow.

## Performance Guidance

- Reuse materials whenever possible.
- Keep `Total Limit` proportional to the target hardware and the screen coverage of the water. The generated loop stops at the live ripple count, so the default 100 is a capacity, not a constant 100-ripple cost.
- Keep layer stacks small on frequently spawned objects.
- Use complex layered/shrinkwrap effects only where they are visible and valuable.
- Validate transparency and sorting from real gameplay camera angles.

## Best Practices

1. Start simple, then add layers only when needed.
2. Keep naming consistent (`mat_*`) so slot assignment is easy to manage.
3. Test lit and unlit scenes before finalizing material tuning.

## See Also

- [Shader Nodes Overview](/shader-nodes/index)
- [Map Range Shader Node](/shader-nodes/map-range)
- [Water Ripple Shader Node](/shader-nodes/water-ripple)
- [Engine: Textures](/engine/textures)
- [Engine: Animation](/engine/animation)
- [Engine: Prefabs](/engine/prefabs)
- [Engine: Architecture](/engine/architecture)
