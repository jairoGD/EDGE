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

`Shadow Distance` limits coverage from the active camera. In `Single Map` mode,
increasing this distance spreads the map over more world space and reduces nearby detail.
New directional lights default to `Cascaded` mode, which uses separate maps for near and
distant camera ranges. Enable `Cast Shadows` on the sun to use them.

The Inspector exposes these cascaded shadow controls:

| Control | Effect |
| --- | --- |
| Shadow Mode | Switch between Cascaded and Single Map for comparison. |
| Resolution | Resolution of the nearest cascade. Includes 8192 and Custom; Custom accepts an integer from 256 to 16384. Custom sizes are used exactly, without rounding to a power of two. The GPU texture limit can reduce the rendered size. |
| Cascades | 1–4 camera ranges. More ranges require more shadow passes. |
| Resolution Scale | Successive map sizes: 0.5 gives 2048 / 1024 / 512 with a 2048 base and three cascades. Maps have a 256 minimum and respect the GPU texture limit. |
| Near Detail | Split distribution: 0 is uniform, 1 concentrates detail near the camera. Orthographic cameras use uniform splits. |
| Cascade Blend | Fraction of each range that overlaps and blends into the next. 0 disables blending. |
| Distance Fade | Fraction of the total shadow distance over which shadows fade out. 0 disables fading. |
| Far Softness | Additional filtering on distant cascades. Requires PCF and nonzero Smoothness. |
| PCF Samples | 3, 5 or 9 filtered samples per shaded pixel. Basic ignores this setting. |
| Stabilize | Align projections to the shadow texel grid and keep extents stable when rotating the camera. |
| Caster Margin | Extra coverage toward the light, for off-screen objects casting shadows into view. |
| Static Cache | Reuse individual maps until the projection or a relevant caster changes. Animated casters continue updating their maps. |
| Caster Culling | Skip objects outside each shadow camera's frustum. |

Start with three cascades, Resolution 2048, Resolution Scale 0.5, Near Detail 0.65,
Cascade Blend 0.1, Distance Fade 0.1, Smoothness 1 and 5 PCF samples. Keep
Stabilize, Static Cache and Caster Culling enabled. For lower cost, try two cascades
and 3 PCF samples. For more distant detail, increase Resolution Scale before increasing
all map sizes. Bias and Normal Bias scale automatically with cascade texel size.

CSM uses the primary shadow-casting directional light. Other directional lights keep
ordinary shadow maps. Scene files and prefabs retain the Inspector settings, and
exported games use the same local rendering code without online dependencies.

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
