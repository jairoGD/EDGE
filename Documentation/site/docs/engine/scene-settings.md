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

### Ambient Method

- `Default`: uses the existing `Ambient Color` and `Ambient Intensity` controls.
- `Atmospheric`: derives ambient color and brightness from the time of day with the analytic Preetham daylight model used by the official Three.js sky shader.

Atmospheric controls:

- `Time of Day` and `Azimuth`: position the sun along a lightweight day/night path; the moon stays opposite it.
- `Horizon Height`: raises or lowers the visual world horizon and the point where sun and moon are clipped.
- `Intensity`, `Haze`, and `Rayleigh`: control the analytical atmosphere. `Subtle Tint` is a limited 20% global color correction, so it no longer overpowers the explicit sunrise, sunset, day, and night palettes.
- `Sunrise`, `Sunset`, `Day Sky`, and `Night Sky`: provide artistic palette control on top of the analytical atmosphere.
- `Directional Light`: optionally assigns a scene Directional Light to follow the sun. Its authored `Intensity` remains the base value and the atmosphere applies a daylight multiplier from `0` to `1`.
- `Sun` and `Moon`: independently show or hide each procedural sky disc and customize its color and angular size. `Moon Glow` adds a soft visual halo without creating a real light.
- Sun and moon use a size-aware fade plus a softly feathered world-horizon clip. The same alpha transition applies to procedural discs and custom textures, and antipodal rejection prevents an astro from being mirrored onto the opposite side of the sky.
- Optional sun and moon textures replace the procedural disc artwork. Texture files must be inside the project `textures` folder.

Atmospheric lighting still uses one `AmbientLight` and does not create lights automatically, ray march, or precompute lookup textures. The CPU evaluates the analytical ambient only when a setting changes; the sun and moon share one inexpensive sky-layer draw call. If a Directional Light is assigned, its normal shadow settings continue to apply.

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
- `Atmospheric`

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

### Atmospheric

- Renders the analytical Preetham sky color behind the scene.
- Uses `Time of Day`, `Azimuth`, `Haze`, `Rayleigh`, the four sky palette colors, `Tint`, sun, and moon settings from `Ambient Method: Atmospheric` in General.
- Selecting this background mode also selects the Atmospheric ambient method.
- Clouds remain an independent layer and render in front of the atmospheric sky.

This mode adds one analytical full-screen sky pass. Solid, Gradient, and Panorama remain the cheaper choices when atmospheric color changes are unnecessary.

## Procedural Clouds

`Clouds` adds an animated procedural-noise layer independently of the selected background mode. It is a visual sky effect and does not light the scene, cast shadows, or use volumetric ray marching.

Controls:

- `Appearance Profile`: `Custom` uses the authored cloud colors and opacity. `Atmospheric` exposes compact `Rise / Set / Day / Night` rows for both the primary cloud colors and their shadows; the atmosphere blends between those palettes and controls opacity. Night clouds become less opaque and slightly more visible while the moon is above the horizon.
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
