# Flipbook Shader Node

Flipbook samples a spritesheet with `Columns × Rows` frames. Frames are read left to right, then top to bottom. Connect `Color` and, for transparent sprites, `Alpha` to the material surface.

## Animate by time

With **Angle Based** off, `Speed` is frames per second. `Frame` sets the starting frame. **Loop** wraps at the end; with Loop off, an unconnected Frame stays fixed. A connected Frame selects a frame directly.

## Animate by object rotation

Enable **Angle Based**, then connect `Get Object Data > Objects` to `Flipbook > Angle`. Get Object Data can find a scene object by name/UUID or tag. In this connection, Flipbook reads the first matching object's **world rotation**. You can connect `Get Object Data > Rotation` instead for an explicit vector connection.

Select **Axis** X, Y, or Z. **Relative** appears only when Angle Based is enabled and is checked by default. When the angle comes from `Get Object Data > Rotation` (directly or through nodes such as Separate XYZ and Math), Flipbook converts the target's full world rotation into the shader owner's coordinate system before evaluating those nodes. Rotating either object can change any of the resulting X, Y, or Z angles. This also works when **Local** is checked on Get Object Data: Relative uses the target's world orientation for this Flipbook input. Uncheck Relative to use the incoming angle directly.

### Use another reference with Self Angle

**Self Angle** is an optional input shown when Angle Based is enabled. Connect a second `Get Object Data > Rotation` to Self Angle to use that object's orientation as the reference instead of the shader owner. If that Get Object Data node selects a bone, the bone's world orientation is used as the reference; animated bone rotation updates the Flipbook. You can also route the angle through Separate XYZ or Math. When both Angle and Self Angle originate from Get Object Data rotations, Flipbook computes their full relative 3D rotation, then applies the downstream angle calculations and offsets. Rotating the shader owner no longer changes the result unless that rotation also moves the selected reference object or bone.

You can connect a plain numeric angle or another vector to Self Angle as well. In that case, Flipbook subtracts the selected reference angle from the incoming Angle. A single numeric angle cannot represent a full 3D orientation. A connected Self Angle takes precedence even when Relative is unchecked; with Self Angle disconnected, Relative selects whether the shader owner is used as the reference.

For example, `Get Object Data > Rotation → Separate XYZ > Z → Math > Add → Flipbook > Angle` keeps the Math offset while using the light's Z angle as seen from the shader owner. Turning the owner around Y can change this relative Z angle when the light also has rotations on other axes.

One full revolution (2π radians) covers the entire spritesheet, and the frame wraps back to the first frame. `Frame` offsets the starting frame. `Speed` and `Loop` do not affect angle based playback. If Angle is disconnected, its numeric value is interpreted in radians. A numeric node connected to Angle also supplies radians. `Get Object Data > Rotation` already returns radians, so it can feed `Separate XYZ` and then `Flipbook > Angle` without conversion. Axis selects the incoming component when Angle receives a rotation vector. After Separate XYZ, select the same Axis in Flipbook to keep the graph clear. For an unrelated numeric angle that does not originate from Get Object Data rotation, Relative can only subtract the shader owner's rotation on the selected Axis; a single number does not contain enough information to reconstruct a full 3D orientation. With Relative disabled, Axis does not change a numeric angle.

For a billboard sprite that changes as the camera turns, select the camera in Get Object Data and normally use the Y axis. For a stylized directional light effect, select the light object and choose the relevant axis.

## Fade between frames

Enable **Fade** to blend the current frame into the next. **Threshold** controls how much of each frame interval is used for the transition: `0` snaps, `0.25` blends during the final quarter, and `1` blends throughout the interval. The blend applies to both color and alpha. The UV output still points to the current frame; use Color and Alpha to see the fade.
