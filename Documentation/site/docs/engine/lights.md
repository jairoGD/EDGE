# Lights

EDGE currently exposes three gameplay light types:

- `DirectionalLight`
- `PointLight`
- `SpotLight`

Use light objects from the scene hierarchy and tune them in the Inspector.

## Scene Ambient Lighting

In the Scene Inspector, `Ambient Mode` offers `Solid Color` and `Hemisphere Light`.
Solid Color keeps the uniform ambient color. Hemisphere Light blends `Sky Color`
and `Ground Color` according to each surface's orientation, using the shared
`Ambient Intensity` control. `Tilt X` and `Tilt Z` rotate its sky-to-ground axis
away from vertical. It does not cast shadows. When the procedural sky
is enabled, its atmospheric ambient lighting takes precedence; the selected
ambient mode returns when the sky is disabled.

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

### Extending the highest-resolution shadow range

In `Cascaded` mode, the first cascade uses the `Resolution` value and covers the area
nearest the active camera. The following cascades cover farther ranges. For example,
with Resolution `4096`, three cascades, and Resolution Scale `0.5`, their maps are
`4096 / 2048 / 1024` pixels. The `Resolution` setting determines map size; it does
not determine how far the first cascade reaches.

To make the **first cascade reach farther**, lower `Near Detail`. For a perspective
camera, try changing `0.65` to `0.35`, then adjust while looking at shadow detail
near the camera and at the cascade transition. `0` divides the total shadow distance
evenly; `1` concentrates the splits near the camera. Moving the first split farther
spreads its fixed number of shadow pixels over more world space, so nearby edges may
look less sharp. `Near Detail` has no effect with an orthographic camera, which always
uses even splits.

To keep the **highest resolution over farther cascades**, raise `Resolution Scale`.
At `1.0`, every cascade uses the same map size (for example, `4096 / 4096 / 4096`).
This does not move the cascade boundaries; it increases the resolution of the farther
maps and costs more shadow rendering time and GPU memory. Reducing `Cascades` also
makes each remaining range longer, with fewer separate maps to preserve near detail.

Increase `Shadow Distance` only when shadows need to reach farther overall. It can
also move the cascade splits outward, but the distance is capped by the active camera's
far clipping plane and a larger range reduces shadow detail at a fixed resolution.
`Cascade Blend` changes the overlap at a transition; `Caster Margin` covers casters
outside the visible slice. Neither is a control for the first cascade's range.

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
