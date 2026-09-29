# Flipbook Shader Node

Flipbook samples a spritesheet with `Columns × Rows` frames. Frames are read left to right, then top to bottom. Connect `Color` and, for transparent sprites, `Alpha` to the material surface.

## Animate by time

With **Angle Based** off, `Speed` is frames per second. `Frame` sets the starting frame. **Loop** wraps at the end; with Loop off, an unconnected Frame stays fixed. A connected Frame selects a frame directly.

## Animate by object rotation

Enable **Angle Based**, then connect `Get Object Data > Objects` to `Flipbook > Angle`. Get Object Data can find a scene object by name/UUID or tag. In this connection, Flipbook reads the first matching object's **world rotation**. You can connect `Get Object Data > Rotation` instead for an explicit vector connection.

Select **Axis** X, Y, or Z. One full revolution (2π radians) covers the entire spritesheet, and the frame wraps back to the first frame. `Frame` offsets the starting frame. `Speed` and `Loop` do not affect angle based playback. If Angle is disconnected, its numeric value is interpreted in radians. A numeric node connected to Angle also supplies radians; Axis applies when the linked value is a rotation vector.

For a billboard sprite that changes as the camera turns, select the camera in Get Object Data and normally use the Y axis. For a stylized directional light effect, select the light object and choose the relevant axis.

## Fade between frames

Enable **Fade** to blend the current frame into the next. **Threshold** controls how much of each frame interval is used for the transition: `0` snaps, `0.25` blends during the final quarter, and `1` blends throughout the interval. The blend applies to both color and alpha. The UV output still points to the current frame; use Color and Alpha to see the fade.
