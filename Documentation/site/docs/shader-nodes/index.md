# Shader Nodes

Shader Nodes describe how a material looks and reacts at runtime. They are separate from Logic Nodes: Logic Nodes control gameplay flow, while Shader Nodes build values such as color, normals, masks, and numeric material parameters.

## Reading a Shader Graph

Data flows from an output socket on the left node into an input socket on the right node:

```text
Source data → conversion or calculation → material effect
```

For example:

```text
Get Object Data > Speed
          ↓
Map Range > Result
          ↓
Water Ripple > Emission Frequency
```

This graph means: read the object's movement speed, convert that speed into a useful emission rate, and use the converted value to decide how often new water ripples may be created.

## Controls and Input Sockets

Many nodes show both a control and an input socket for the same parameter.

- If the socket is disconnected, the node uses the value displayed in its control.
- If the socket is connected, the connected result overrides the displayed control.
- Merely exposing or leaving a socket disconnected has no shader cost.
- Connected calculations have a cost according to where and how often they are evaluated.

The displayed control remains useful as a fallback. It is not combined with the linked value unless the node documentation explicitly says so.

## When Values Are Evaluated

Shader-node values do not all run at the same frequency. EDGE uses three relevant evaluation models:

| Model | When it runs | Typical examples | Performance meaning |
| --- | --- | --- | --- |
| Runtime detection | Once per tracked object during water interaction checks | `Emission Frequency`, `Contact Distance`, `Move Threshold` | Very small CPU cost |
| Per emission | Once when a new ripple is created | Ripple `Radius`, `Strength`, `Speed`, `Wave Frequency`, fades | Stored in ripple history; not recalculated per pixel |
| Per fragment | For visible pixels of the material | Final ripple normal and optional ripple color | Cost scales mainly with visible pixels and active ripples |

This distinction explains an important behavior: changing a per-emission value affects new ripples, but old ripples retain the values they had when they were created. This is the same model commonly used by particle systems.

## Scalar Values and Vectors

A scalar is one number. A vector contains multiple components, such as XYZ velocity.

`Get Object Data > Velocity` returns a vector. When connected to `Map Range > Value`, EDGE uses its magnitude:

```text
speed = sqrt(x² + y² + z²)
```

`Get Object Data > Speed` exposes that magnitude directly and is normally clearer to read in a graph.

## Get Object Data transforms

`Position` and `Rotation` use world coordinates by default. Check **Local** to read both values relative to their parent instead. Rotation components are in radians.

When **Find By** is **Object**, select an object in **Object**. If it has bones, an optional **Bone** dropdown appears. With a bone selected, `Position` and `Rotation` describe that bone. **Local** then uses the bone's parent coordinates; with Local unchecked, the values use world coordinates. The other outputs continue to describe the selected scene object.

## Guides

- [Flipbook](/shader-nodes/flipbook): animate a spritesheet by time or angle, with an optional Self Angle reference, and blend frames.
- [Map Range](/shader-nodes/map-range): convert one numeric range into another.
- [Water Ripple](/shader-nodes/water-ripple): configure automatic shader-only water interaction.

## See Also

- [Materials System](/engine/materials)
- [Logic Nodes Overview](/nodes/index)
- [Performance Guidelines](/troubleshooting/performance)
