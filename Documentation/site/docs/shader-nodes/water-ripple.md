# Water Ripple Shader Node

`Water Ripple` creates water interaction without particles, physics simulation, extra geometry, or a RenderTarget. The engine detects tracked objects near the water surface, stores compact impact records, and reconstructs the visible circular ripples in the material shader.

## Conceptual Pipeline

```text
Tracked object
      ↓
Surface contact and movement detection
      ↓
Ripple record created once
      ↓
Position, start time, radius, strength, speed, and fades stored
      ↓
Current offsets the ripple center over time
      ↓
Normal and optional color reconstructed for visible water pixels
```

The effect has two distinct parts:

- The CPU decides **whether and when** a ripple should be created.
- The fragment shader decides **how active ripples look** on the visible water surface.

This separation keeps object queries and emission logic out of the per-pixel shader loop.

## Complete Movement-Driven Setup

The graph shown in this guide uses three nodes:

```text
Get Object Data > Objects ─────────────────→ Water Ripple > Objects

Get Object Data > Speed or Velocity
                 ↓
             Map Range
                 ↓
                          Water Ripple > Emission Frequency

Water Ripple > Normal ─────────────────────→ Surface Shader > Normal
```

### 1. Configure Get Object Data

Example configuration:

| Control | Example | Why it is used |
| --- | --- | --- |
| `Find By` | `Tag` | Allows one setup to track one or several water-interacting objects. |
| `Tag` | `Player` | Only objects with this tag participate. |
| `Max Objects` | `4` | Limits the number of objects returned by this query. |
| `Radius Mode` | `Bounds` | Derives contact size from each object's cached bounds. |
| `Base Radius` | `0.5` | Fallback when bounds are unavailable. It is the exact radius in `Fixed` mode and is multiplied by the largest world-scale component in `Object Scale` mode. |

Connect `Objects` to `Water Ripple > Objects`. This connection tells the Water Ripple node which objects it must monitor.

The relevant data outputs are:

| Output | Meaning |
| --- | --- |
| `Objects` | The selected object collection used for automatic interaction. |
| `Position` | World-space position of the first selected object. |
| `Velocity` | XYZ world-space velocity vector. |
| `Speed` | Magnitude of velocity: `sqrt(x² + y² + z²)`. |
| `Scale` | World-space scale of the first object. |
| `Radius` | Radius calculated according to `Radius Mode`. |
| `Count` | Number of objects returned by the query. |

The pictured configuration connects `Velocity` to `Map Range > Value`. EDGE converts this XYZ vector to its magnitude, so direction does not affect the result. Connecting `Speed` instead produces the same scalar value and usually makes the graph easier to read.

### 2. Configure Map Range

Example configuration matching the graph:

| Control | Value |
| --- | ---: |
| `Clamp` | enabled |
| `Mode` | `Linear` |
| `From Min` | `0` |
| `From Max` | `1` |
| `To Min` | `1` |
| `To Max` | `8` |

Connect `Get Object Data > Velocity` (as pictured) or `Speed` to `Map Range > Value`, then connect `Map Range > Result` to `Water Ripple > Emission Frequency`.

This mapping expresses the following rule:

```text
At speed 0:       allow 1 ripple per second
At speed 0.5:     allow 4.5 ripples per second
At speed 1+:      allow 8 ripples per second
```

Because `Clamp` is enabled, speeds above `1` remain at `8` instead of producing increasingly large emission rates.

`Emission Frequency` is a maximum rate, not an unconditional spawn command. A new wake ripple is created only when the object is near the surface, has moved far enough, and the frequency interval is ready. Surface entry and crossing can also create impacts while emission is enabled.

Read [Map Range](/shader-nodes/map-range) for the formula, response modes, reversed ranges, and debugging advice.

### 3. Configure Water Ripple

The pictured node uses these values:

| Control | Pictured value | Practical meaning |
| --- | ---: | --- |
| `Surface Axis` | `World Y` | Treats a horizontal XZ plane as the water surface. |
| `Total Limit` | `100` | Keeps at most 100 live ripple records for this node. |
| `Radius` | `1` | Gives each new ripple a base radius of one world unit before object-size influence. |
| `Strength` | approximately `1.77` | Controls how strongly the ripple bends the final normal. |
| `Wave Frequency` | `2` | Produces the procedural ring density inside each ripple. |
| `Speed` | `1` | Expands the ripple at one world unit per second. |
| `Linear Velocity` | `[0, 0]` | Keeps the ripple center stationary. Nonzero values advect it across the surface. |
| `Follow UV Map` | disabled | Interprets Linear Velocity in the global axes of the selected surface plane. |
| `Falloff` | `1` | Applies the base procedural attenuation toward the edge. |
| `Fade In` | `0.5` | Takes half a second to reach full visibility. |
| `Fade Out` | `0.2` | Disappears over 0.2 seconds after reaching maximum radius. |
| `Size Influence` | `1` | Adds the full detected object radius to the base ripple radius. |
| `Contact Distance` | `1` | Adds one world unit of tolerance around the object's radius for contact detection. |
| `Move Threshold` | `0` | Allows every detected position change to qualify for a movement wake. |
| `Emission Frequency` | linked | Uses `Map Range > Result`; the displayed fallback value `1` is ignored while linked. |

`Normal` and `Ripple Texture` are disconnected in the pictured setup, so the node starts from a flat normal and generates its rings procedurally. Connect an existing water normal map to `Normal` if the material already has surface detail.

The following controls determine detection, lifetime, and appearance:

| Control | Logical role | Evaluation time |
| --- | --- | --- |
| `Surface Axis` | Defines which axis is treated as the water surface normal. | Runtime detection |
| `Total Limit` | Maximum active records for this Water Ripple node across all tracked objects. | Runtime management |
| `Radius` | Base maximum radius of a new ripple. | Captured per emission |
| `Strength` | Intensity of normal displacement. | Captured per emission |
| `Wave Frequency` | Number/density of circular rings inside a procedural ripple. | Captured per emission |
| `Speed` | World-space propagation speed of the ripple itself. | Captured per emission |
| `Linear Velocity` | Two-dimensional velocity that moves the center of every active ripple along the water surface. | Live shader uniform |
| `Follow UV Map` | When enabled, interprets Linear Velocity along the mesh U/V directions instead of the global surface-plane axes. | Shader compile option |
| `Falloff` | How quickly procedural intensity weakens toward the outer radius. | Captured per emission |
| `Fade In` | Time used to appear gradually after creation. | Captured per emission |
| `Fade Out` | Time used to disappear after reaching maximum radius. | Captured per emission |
| `Size Influence` | Amount of the interacting object's radius added to ripple radius. | Runtime detection/per emission |
| `Contact Distance` | Extra tolerance around the object's radius for surface contact. | Runtime detection |
| `Move Threshold` | Minimum distance from the previous impact position before another wake is eligible. | Runtime detection |
| `Emission Frequency` | Maximum number of automatic emissions per second. `0` disables new automatic ripples. | Runtime detection |

Every numeric control and `Linear Velocity` also has an input socket. A connected value overrides the field shown inside the Water Ripple node.

### Wave Frequency Is Not Emission Frequency

These similarly named controls affect different things:

| Control | What changes |
| --- | --- |
| `Wave Frequency` | The visual density of rings inside one procedural ripple. |
| `Emission Frequency` | How often the engine is allowed to create separate ripple records. |

Increasing `Wave Frequency` produces more rings in each ripple. Increasing `Emission Frequency` produces a denser trail of separate ripples behind a moving object.

### Ripple Speed Is Not Object Speed

`Get Object Data > Speed` describes how fast the tracked object moves. `Water Ripple > Speed` describes how fast a created wave expands across the water.

They can be related with another `Map Range`:

```text
Get Object Data > Speed
          ↓
Map Range: object speed 0–4 → ripple speed 1–3
          ↓
Water Ripple > Speed
```

The mapped value is captured when the ripple is born. If the player stops afterward, the existing ripple continues expanding at its stored speed; only future ripples receive the new value.

## Linear Velocity and River Current

`Linear Velocity` moves the center of an already-created ripple without moving its source object. It is independent from the radial `Speed` that expands the rings:

```text
moving center = impact position + world flow velocity × ripple age
```

For example, with `Linear Velocity = [2, 0]`, a two-second-old ripple has moved four world units along the first flow axis. The ripple continues expanding and fading normally while its center travels.

This works even after the interacting object stops because movement is evaluated from the ripple's age in the shader. It does not continuously create new ripples around a stationary object; new emission still follows the contact, `Move Threshold`, and `Emission Frequency` rules.

### Global Flow

With `Follow UV Map` disabled, the vector uses stable axes from `Surface Axis`:

| Surface Axis | Linear Velocity X | Linear Velocity Y |
| --- | --- | --- |
| `World Y` | World X | World Z |
| `World X` | World Y | World Z |
| `World Z` | World X | World Y |
| `Local X/Y/Z` | Surface tangent | Surface bitangent |

Use global flow for a flat river, lake, ocean, conveyor-like surface, or any mesh whose current has one consistent world direction.

### UV Flow

With `Follow UV Map` enabled:

- Linear Velocity X follows increasing U.
- Linear Velocity Y follows increasing V.
- Rotated or curved UV sections rotate the flow locally.
- Mirrored UV orientation is detected and corrected.
- Degenerate UV regions fall back safely to the surface tangent instead of producing invalid values.

EDGE reconstructs the local U and V directions from the mesh position and UV derivatives. It then normalizes the resulting direction and reapplies the original Vector2 magnitude. This adaptive correction means `[1, 0]` remains approximately one world unit per second even where the UV map is stretched or compressed.

UV flow is useful for a winding river: unwrap the mesh so U or V consistently points downstream, then set the corresponding Linear Velocity component. The visual current follows bends represented by the UV orientation without requiring a flow texture or a simulation RenderTarget.

`Linear Velocity` is a single lightweight `vec2` uniform shared by active ripples. It does not add another texel to each ripple record or another DataTexture lookup inside the ripple loop. UV mode adds one derivative-based orientation calculation per shaded pixel; global mode avoids that calculation.

## Contact and Movement Logic

For each tracked object, EDGE projects the object position onto the configured water plane and evaluates three possible events:

1. The object entered the contact region.
2. The object crossed from one side of the water plane to the other.
3. The object remained near the surface and moved at least `Move Threshold` from its previous impact.

An impact is created when one of those events is true and automatic emission is enabled. Repeated movement wakes also respect the interval derived from `Emission Frequency`:

```text
minimum interval = 1 / Emission Frequency
```

Examples:

| Emission Frequency | Minimum interval |
| ---: | ---: |
| `1` | `1.000 s` |
| `4` | `0.250 s` |
| `8` | `0.125 s` |
| `20` | `0.050 s` |
| `0` | disabled |

`Move Threshold = 0` makes any detected positional change eligible. This is responsive but may amplify tiny transform or physics jitter. Start around `0.02–0.1` world units if the object produces unwanted ripples while nearly stationary.

`Contact Distance` is added to the object's calculated radius. A large value makes interaction easier to trigger but may create ripples while the object still appears visibly above or below the surface.

## Radius and Object Size

The effective automatic ripple radius is:

```text
effective radius = Radius + object radius × Size Influence
```

Examples with `Radius = 1`:

| Object radius | Size Influence | Effective ripple radius |
| ---: | ---: | ---: |
| `0.5` | `0` | `1.0` |
| `0.5` | `1` | `1.5` |
| `2.0` | `1` | `3.0` |
| `2.0` | `0.5` | `2.0` |

Use `Size Influence = 0` when every object should create the same-sized ripple.

## Fade and Lifetime

`Fade In` controls the beginning of the ripple. `Fade Out` starts after the wave reaches its maximum radius.

Approximate lifetime is:

```text
lifetime = Radius / Speed + Fade Out
```

The ripple is deleted only after this lifetime completes, unless the configurable total limit is exceeded. When over the limit, EDGE retains the records nearest to the active camera and removes the farthest ones first.

Changing `Fade In`, `Fade Out`, `Radius`, or `Speed` does not rewrite existing records. Test these controls by creating new impacts after changing them.

## Normal Output

With `Ripple Texture` disconnected, the node creates procedural circular waves using distance, sine, and falloff calculations.

With a texture connected, the texture is interpreted as a tangent-space normal profile for the `Normal` output. This replaces the procedural ring calculation with a texture sample per active ripple.

Connect the result to the surface shader's `Normal` input. An existing water normal map can be connected to `Water Ripple > Normal`; ripple displacement is added on top of it.

## Color Output

When `Ripple Texture` is connected, `Color` reproduces its RGB and alpha using the same world-space stamps and ripple history. Outside active stamps, the output is white.

This makes it useful as a stylized multiply layer:

```text
Water base color ───────────────┐
                                ├→ Mix/Multiply → Surface Base Color
Water Ripple > Color ───────────┘
```

The `Color` output is constant white when `Ripple Texture` is disconnected.

## Performance Model

- Disconnected numeric input sockets add no cost.
- `Linear Velocity` uses one `vec2` uniform and does not enlarge the ripple history.
- Global flow only adds a small center offset calculation. UV flow additionally reconstructs the local UV orientation once per shaded pixel.
- Connected `Map Range` chains used by Water Ripple are evaluated on the CPU once per tracked object during detection.
- Visual properties are stored once when an impact is emitted.
- The fragment loop stops at the number of live ripples; `Total Limit = 100` is capacity, not a constant 100-ripple cost.
- A connected dynamic `Total Limit` reserves capacity for up to 256 records so its value can change without recompiling.
- Connecting both `Normal` and `Color` processes both outputs. Connect only the outputs the material needs.

## Practical Presets

### No ripple while stationary

```text
Map Range:
From Min = 0
From Max = expected movement speed
To Min   = 0
To Max   = desired maximum emission rate
Clamp    = enabled
```

At zero speed, automatic emission is disabled. This includes the initial entry/crossing impact while the mapped result remains zero.

### One contact ripple, then movement wakes

Use a small nonzero `To Min`, such as `0.5–1`, and a nonzero `Move Threshold`. The first contact remains enabled, while repeated wake density grows with speed.

### Stable low-cost setup

```text
Total Limit       = 32
Move Threshold    = 0.1
Emission range    = 0–6
Fade Out          = 0.5–1.0
```

Shorter lifetimes and a moderate total limit reduce the number of simultaneously active ripples.

## Troubleshooting Checklist

If no ripples appear:

1. Verify that `Get Object Data > Objects` is connected to `Water Ripple > Objects`.
2. Verify the selected object name, UUID, or tag.
3. Confirm the object is within `object radius + Contact Distance` of the configured surface plane.
4. Confirm that the mapped `Emission Frequency` is above zero.
5. Check that `Surface Axis` matches the water mesh orientation.
6. Increase `Contact Distance` temporarily to test detection.

If `Map Range` appears ineffective:

1. Remember that `Result` overrides the displayed Water Ripple control.
2. Check whether `Clamp` is holding the result at `To Min` or `To Max`.
3. Choose `From Max` based on the object's real movement speed.
4. Use `Get Object Data > Speed` for the clearest scalar input.
5. Create new impacts when testing captured visual parameters.
6. Wait for existing ripples to finish `Fade Out` when testing zero emission.

If too many ripples appear while nearly stationary:

1. Raise `Move Threshold` above zero.
2. Reduce `Contact Distance` if the contact region is too broad.
3. Use `Smooth Step` or `Smoother Step` in `Map Range`.
4. Increase the source range so small speeds stay closer to `To Min`.

## See Also

- [Shader Nodes Overview](/shader-nodes/index)
- [Map Range](/shader-nodes/map-range)
- [Materials System](/engine/materials)
- [Performance Guidelines](/troubleshooting/performance)
