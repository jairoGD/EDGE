# Lights

EDGE currently exposes three gameplay light types:

- `DirectionalLight`
- `PointLight`
- `SpotLight`

Use light objects from the scene hierarchy and tune them in the Inspector.

## Quick Light Selection Guide

- `DirectionalLight`: global sun/moon style lighting.
- `PointLight`: omni light from one point (lamps, torches, bulbs).
- `SpotLight`: cone light (flashlights, stage spots, focused beams).

## Shared Light Controls

All three types include:

- `Color`
- `Intensity`
- `Cast Shadows`
- `Enabled`
- Shadow quality controls:
  - `Bias`
  - `Smoothness` (shadow radius)
  - `Resolution` (`512`, `1024`, `2048`, `4096`)

### Shadow Controls in Practice

- `Bias`: fixes acne/peter-panning artifacts.
- `Smoothness`: softens edges (too high can blur too much).
- `Resolution`: higher quality, higher GPU cost.

## Directional Light

Directional light affects the whole scene directionally.

Directional-specific control:

- `Shadow Distance`

Extra runtime shadow optimization flags exist for directional lights:

- static shadow caching
- caster culling

These help large scenes keep stable frame time.

Best use:

- One primary sun light for the scene.
- Add other lights only when needed.

## Point Light

Point light radiates in all directions from one point.

Point-specific controls:

- `Distance`
- `Decay`

Best use:

- Local lamps, magic or VFX accents, indoor bulbs.

## Spot Light

Spot light emits inside a cone.

Spot-specific controls:

- `Distance`
- `Decay`
- `Angle`
- `Penumbra`

Best use:

- Flashlights, stage beams, enemy search lights.

## Performance Rules (Important)

- Start with shadows off for secondary lights.
- Keep one main shadow caster where possible.
- Raise shadow resolution only for lights the player notices.
- Reduce point/spot count in action-heavy scenes.

## Practical Setup Patterns

### Outdoor

- 1 directional as sun
- low ambient fill
- optional small point lights for emissive props

### Indoor

- 1 directional very soft or none
- a few local point/spot lights with controlled distance
- shadows only on hero lights

## Troubleshooting

- Hard jagged shadows: increase resolution or smoothness.
- Floating shadows: adjust bias carefully.
- Scene too flat: lower ambient intensity and add directional contrast.
- FPS drops: disable shadows on non-critical lights first.

## See Also

- [Engine: Scene Settings](/engine/scene-settings)
- [Engine: Materials](/engine/materials)
- [Troubleshooting: Performance Guidelines](/troubleshooting/performance)
