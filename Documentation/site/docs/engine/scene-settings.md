# Scene Settings

Scene Settings control the global look and behavior of the current scene.

You usually set this once, then fine-tune while testing gameplay cameras.

## Where to Edit

- Select the scene root.
- Open the Inspector.
- Use the scene sections (`General`, `3D View Background`, `Post-Process`).

## General Settings

### Initial Camera

- Chooses which camera starts active when the scene begins.
- Use this to avoid spawning in the wrong camera during Play.

### Global Gravity (Y)

- Sets scene gravity used by physics.
- Default gameplay gravity is usually negative Y (for example `-9.8`).

### Ambient Color and Ambient Intensity

- `Ambient Color`: base fill color for the whole scene.
- `Ambient Intensity`: strength of that fill light.

Use low-to-medium ambient first, then shape contrast with scene lights.

### Enable Lighting

- Turns scene lighting calculations on/off.
- Useful for quick checks (lit look vs flat look).

## Mist (Distance Fade)

Mist is scene-wide distance fading.

Controls:

- `Enabled`
- `Falloff`: `Linear` or `Quadratic`
- `Start`
- `Depth`
- `Minimum Intensity`

Important behavior:

- Mist color follows your **Ambient Color**.

Practical use:

- Hide distant aliasing and hard horizon transitions.
- Add depth mood in outdoor scenes.

## 3D View Background

Background mode options:

- `Solid`
- `Gradient`
- `Panorama`

### Solid

- One color background.
- Best for neutral editing and performance.

### Gradient

- Top and bottom colors.
- `Fixed Gradient (Sky-like)`: keeps gradient stable like a sky backdrop.
- `Sharpness`: controls how soft or hard the transition is.

### Panorama

- Uses a panoramic texture path.
- You can `Browse` or type a path manually.

Use panorama when you need fast sky mood and reflection context.

## Procedural Clouds

`Clouds` adds an animated procedural-noise layer independently of the selected background mode. It is a visual sky effect and does not light the scene, cast shadows, or use volumetric ray marching.

Controls:

- `Cloud Color` and `Detail / Shadow`: define the bright and shaded internal noise details without casting scene shadows.
- `Height`: world-space height of the cloud plane.
- `Cloud Scale`: size of the noise formations.
- `Coverage`, `Opacity`, `Softness`, and `Detail`: shape the cloud field.
- `Noise Mode`: chooses faster 2D noise or evolving 3D noise. Both render as a flat distant cloud layer; 3D describes the procedural field sampled internally, not volumetric rendering.
- `Evolution Speed`: controls how quickly 3D noise changes shape over time. It is available only in 3D mode.
- `Wind Direction` and `Wind Speed`: animate the procedural pattern.
- `Horizon Fade`: hides stretching close to the horizon.
- `Seed`: produces a different deterministic pattern.

Simple clouds are intended as a distant visual layer. They do not have volume or physical collision.

## Post-Process Filter Stack

Filters are applied top to bottom in stack order.

Current built-in effects:

- `Ambient Occlusion`
- `Vinheta` (vignette)
- `Bloom`
- `Outline`
- `Toon Line`
- `Mosaic`
- `Monochrome`
- `Solid Color`
- `Invert Color`

Key notes for users:

- Keep stack small while building gameplay.
- Add expensive effects later, after mechanics are stable.
- `Toon Line`, `Mosaic`, and `Outline` can be selective by names. For `Mosaic`, type a material name directly, use the viewport eyedropper, or choose a `.mat` asset with the asset button. UUIDs are optional and only needed to distinguish materials that share the same name.

## Recommended Workflow

1. Set Initial Camera and gravity first.
2. Build base lighting with Ambient + scene lights.
3. Add Mist for depth.
4. Choose background mode.
5. Add post-process one effect at a time and test in Play mode.

## Common Mistakes

- Too much ambient: scene looks flat.
- Too many strong post-process effects at once.
- Tuning only in editor camera and not validating in gameplay camera.

## See Also

- [Engine: Lights](/engine/lights)
- [Engine: Materials](/engine/materials)
- [Troubleshooting: Performance Guidelines](/troubleshooting/performance)
