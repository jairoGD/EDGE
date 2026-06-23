# Textures

Textures in EDGE are managed inside each material through a **layer stack**.  
You can combine multiple layers to build final surface look without creating extra meshes.

## Texture Workflow (User View)

1. Open a material in the Inspector.
2. In the texture layer area, add one or more layers.
3. Set each layer source (usually Bitmap for image textures).
4. Choose blend mode and opacity.
5. Optionally add movement, sprite animation, or optics.
6. Test in the game camera, not only in editor view.

This is the fastest way to create stylized surfaces, decals, water/glass effects, animated signs, and UI-like surfaces on meshes.

## Layer Stack Basics

- The final result is built from the layer stack order.
- You can use regular layers and folder layers (folders group children and can also have blend/opacity behavior).
- Reordering layers changes the final look immediately.
- Keep stack size small on frequently spawned objects.

## Blend Modes (What They Mean)

Each layer has a **Blend Mode**:

- `Mix`: normal layering; best default.
- `Multiply`: darkens using layer color; useful for dirt/shadow tint.
- `Add`: brightens; useful for glow or energy details.
- `Overlay`: contrast-heavy mix between base and layer.
- `Cutout`: hard alpha cut using threshold (good for leaves/fences).
- `Normal Map`: uses the texture as normal detail (not color paint).
- `Mask`: uses texture as mask controller for other blending/visibility.

Important practical notes:

- `Normal Map` and `Mask` are control-oriented layers, not regular color paint layers.
- `Cutout` works best when your texture has a clean alpha shape.

## Transparency Mode (Material Level)

When a material uses texture layers, transparency can run in:

- `Classic (Blend)`: standard transparent blending.
- `Hash (Dithered)`: dithered transparency, often better for sorting-heavy scenes.
- `Auto`: engine chooses behavior automatically.

Use `Hash (Dithered)` when you see unstable sorting/flicker in overlapping transparent objects.

## Texture Movement (Move Texture)

For supported layers, enable **Move Texture** to scroll/rotate continuously:

- `Speed X` and `Speed Y`: UV scroll speed.
- `Rotation`: continuous UV rotation speed.

For **Procedural Texture** source, movement uses `X` and `Z` as continuous procedural-coordinate speeds.

Use cases:

- flowing water
- conveyor belts
- moving hologram/noise surfaces

Keep movement subtle for large surfaces to avoid visible tiling.

## Texture Animation (Sprite Sheets)

For bitmap layers (non-triplanar, non-normal-map mode), enable **Animate Texture**:

- set `Columns` and `Rows`
- choose `Synchronized` mode
- create one or more animation clips
- define `Start Frame`, `End Frame`, `FPS`, and `Loop`
- pick active animation

Practical guidance:

- Start with low FPS (6-12) for stylized effects.
- Use short frame ranges for loops (fire, monitor scanline, indicator lights).
- If animation looks broken, first verify columns/rows and frame range.

### `Synchronized` (What It Changes)

Inside `Animate Texture`, the `Synchronized` checkbox controls how animation time is shared:

- `ON`: all objects using this material share the same animation timing/state.
- `OFF`: each object using this material can play the animation independently.

When to use:

- Keep `ON` for globally synchronized effects (for example all identical screens blinking together).
- Set `OFF` for per-object variation (for example each NPC monitor or indicator animating at different moments).

## Optics (Reflection/Refraction)

Optics are layer-level controls for reflective/refractive appearance.

Main controls:

- `Optics` (enable/disable)
- `Reflection` strength
- `Refraction` strength
- `Source`:
  - `Background`
  - `Scene Capture`
- `IOR` (index of refraction style control)

When `Source = Scene Capture`, extra controls appear:

- `Reflection Mode`: `Local` or `Planar`
- `Resolution`: 64 / 128 / 256 / 512
- `Update`: `Realtime` or `Static`

Performance rules:

- Scene Capture is heavier than Background.
- Higher capture resolution costs more GPU time.
- `Realtime` updates every frame; `Static` is cheaper.

Recommended workflow:

1. Build look with low resolution first (64 or 128).
2. Switch to higher values only when clearly needed.
3. Prefer `Static` when the reflective context does not need constant updates.

## Quick Presets for Indie Work

- Stylized metal: `Mix` base + subtle `Add` detail + low Reflection.
- Water: moving layer + mild Refraction + medium IOR.
- Foliage/card cutout: `Cutout` with clean alpha and threshold tuning.
- Neon panel: base texture + additive detail + optional low-FPS sprite animation.

## Troubleshooting

- Texture not changing: verify layer source/path and blend mode.
- Transparency artifacts: try `Hash (Dithered)` or reduce overlapping transparents.
- Animation wrong frame order: check columns/rows and frame bounds.
- Optics too expensive: lower resolution, use `Static`, reduce optics usage count.

## See Also

- [Engine: Materials](/engine/materials)
- [Engine: Animation](/engine/animation)
- [Troubleshooting: Performance Guidelines](/troubleshooting/performance)
