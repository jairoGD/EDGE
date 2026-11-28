# Sprite object nodes

The **Sprite object** category in the Logic Editor controls `SpriteObj` animations. Every node has a **Sprite** object input. Leave it empty to use the object that owns the Logic graph, or connect another Sprite object. A non-Sprite target has no effect. Animation and layer names are case sensitive.

| Node | Inputs | Outputs and behavior |
| --- | --- | --- |
| **SET ANIMATION** | Animation | Makes the named animation the only active animation. Repeated calls with the same name keep its current frame. Switching names starts at the first frame, or the last frame when Speed is negative. |
| **SET SPRITE DIRECTION** | Direction | Selects a zero-based Frame ranges row. The frame resets to that direction's start or end, according to Speed. |
| **SET SPRITE SPEED** | Animation, Speed | Sets the signed speed multiplier. Negative plays backward, zero pauses. Leave Animation empty for the active animation. |
| **SET SPRITE LOOP** | Animation, Loop | Enables or disables wrapping at the frame range boundaries. Leave Animation empty for the active animation. |
| **SET SPRITE FRAME** | Frame | Chooses a one-based sheet frame, clamped to the active direction's range. |
| **SHOW / HIDE SPRITE LAYER** | Animation, Layer, Visible | Shows or hides a layer. Use its name or a zero-based index such as `0`. Leave Animation empty for the active animation. |
| **GET SPRITE STATE** | Animation | Outputs the active animation name, whether the requested animation is selected, current direction and frame, and the requested animation's Speed and Loop. Leave Animation empty to inspect the active animation. |
| **CHECK ANIMATION END** | Sprite | Outputs the active animation name, **Finished**, and **At Last Frame**. |
| **GET SPRITE LAYER** | Animation, Layer | Outputs the layer's visibility. Leave Animation empty for the active animation. |

Action nodes have an execution input and output. Their **Found** output is true when the target and requested animation or layer were found and the change was applied. Query nodes provide data outputs without execution ports, so they can be connected directly to other inputs.

**Finished** becomes true when a non-looping animation reaches its playback end and remains true until the animation is restarted or its playback settings change. With negative Speed, playback ends at the *first* numbered frame. Looping animations do not finish. **At Last Frame** is true while the highest-numbered frame in the active direction is displayed, whether Loop is enabled or not. It can be true immediately when reverse playback starts; use **Finished** to detect completion in reverse. Both outputs are false when the target has no active animation.

For example, connect **START → SET ANIMATION** with Animation `idle`. Connect an input event to **SET ANIMATION** with Animation `walk`; connect another event to **SHOW / HIDE SPRITE LAYER** with Animation `walk`, Layer `Sword`, and Visible enabled. To reverse walking, set **SET SPRITE SPEED** to `-1`, then set `walk` with Restart enabled.

Configure sprite sheets, directions, frame ranges, and layers in the object's Render tab. See [Sprite object: Python API](../python/sprite-object.md) for the equivalent script operations.
