# Gesture Pad

The Gesture Pad is an invisible touch area for camera controls and other mobile
gestures. It supports a simple one-finger drag and multi-touch pan, pinch, and
rotation.

Every gesture output follows the same rule:

- The value is always between `-1` and `1`.
- `0` means no new movement during the current frame.
- The value automatically returns to `0` on the next frame unless more movement
  is received.
- You can multiply the value directly by the sensitivity required by your game.

The widget deliberately ignores a normal mouse. Test it with a touch screen,
Android device, or mobile-device touch emulation.

## Add and Configure the Widget

1. Open the GUI Editor.
2. Add a **Gesture Pad**.
3. Resize its rectangle over the screen area that should accept gestures.
4. Give it a useful name such as `camera_gestures`.
5. Enable **Xray** if touches must also reach gameplay objects behind it.

The rectangle is visible in the editor but invisible in the running game. It
does not draw visual feedback.

## Outputs

| Fingers | Property | Meaning |
| --- | --- | --- |
| One | `dragX` | Left `-1`, right `1` |
| One | `dragY` | Up `-1`, down `1` |
| Two or more | `panX` | Group movement left `-1`, right `1` |
| Two or more | `panY` | Group movement up `-1`, down `1` |
| Two or more | `zoom` | Fingers together `-1`, fingers apart `1` |
| Two or more | `rotation` | Counter-clockwise `-1`, clockwise `1` |

`active` and `pressed` become `True` as soon as the first finger touches the
area. `touchCount` contains the current number of fingers.

When a second finger is added, the one-finger drag values return to zero and the
pad switches to multi-touch outputs. If only one finger remains, multi-touch
outputs return to zero and that finger can continue producing `dragX` and
`dragY`.

## Python: Rotate and Zoom a Camera

The shortest way to apply the Gesture Pad directly is:

```python
cameraRoot.rotate(pad.dragY * 3, pad.dragX * 3, 0)
gameCamera.applyMovement(0, 0, pad.zoom * 5)
```

The first line uses the one-finger vertical and horizontal drag axes to rotate
the camera root. The second line uses the two-finger pinch axis to move the
camera forward or backward on its local Z axis, producing zoom. Change `3` and
`5` to adjust the rotation and zoom sensitivity.

This example assumes `gameCamera` is a child of `mouseLookRoot` and its local Z
position controls the distance from the target:

```python
from edge import gui

pad = None

look_sensitivity = 0.08
zoom_sensitivity = 0.25
minimum_pitch = -1.2
maximum_pitch = 1.2
minimum_distance = 0.3
maximum_distance = 2.0


def start():
    global pad
    pad = gui.getWidget("camera_gestures")


def update():
    if pad is None or not pad.active:
        return

    # One-finger camera look.
    mouseLookRoot.rotation.y -= pad.dragX * look_sensitivity
    mouseLookRoot.rotation.x -= pad.dragY * look_sensitivity
    mouseLookRoot.rotation.x = max(
        minimum_pitch,
        min(maximum_pitch, mouseLookRoot.rotation.x)
    )

    # Two-finger pinch zoom.
    gameCamera.position.z -= pad.zoom * zoom_sensitivity
    gameCamera.position.z = max(
        minimum_distance,
        min(maximum_distance, gameCamera.position.z)
    )
```

Do not multiply these gesture values by `time.deltaTime`. They already represent
input received during the current frame. Reverse `-=` to `+=` if an axis is
opposite to the direction wanted by your camera rig.

## JavaScript Example

```js
const pad = gui.getWidget('camera_gestures');

function update() {
  if (!pad?.active) return;

  cameraRoot.rotation.y -= pad.dragX * 0.08;
  cameraRoot.rotation.x -= pad.dragY * 0.08;
  camera.position.z -= pad.zoom * 0.25;
}
```

## Reading the Complete State

The widget properties are normally the simplest option:

```python
x = pad.dragX
y = pad.dragY
zoom_input = pad.zoom
rotation_input = pad.rotation
```

You can also request a snapshot:

```python
state = gui.getGesturePadState("camera_gestures")

drag_x = state["dragX"]
drag_y = state["dragY"]
pan_x = state["panX"]
pan_y = state["panY"]
zoom_input = state["zoom"]
rotation_input = state["rotation"]
touches = state["touchCount"]
```

Individual helper methods are also available:

```python
drag_x = gui.getGesturePadDragX("camera_gestures")
drag_y = gui.getGesturePadDragY("camera_gestures")
pan_x = gui.getGesturePadPanX("camera_gestures")
pan_y = gui.getGesturePadPanY("camera_gestures")
zoom_input = gui.getGesturePadZoom("camera_gestures")
rotation_input = gui.getGesturePadRotation("camera_gestures")
```

## Events

The Gesture Pad uses the normal widget events:

- `pressed`: the first finger touched the area.
- `change`: the touch count or a gesture value changed.
- `hold`: emitted every frame while at least one finger remains.
- `released`: the final finger left the screen.
- `cancel`: Android or the browser cancelled the active touch stream.

Polling the live values in `update()` is usually simpler for camera controls.

## Xray

With **Xray** disabled, the Gesture Pad consumes touches inside its rectangle.
With **Xray** enabled, it still detects gestures while allowing the original
pointer event to continue through the gameplay input path.

Xray does not make the pad inactive or visual. It only changes whether the GUI
area blocks interaction behind it.

## Normalization

Movement is converted to a normalized input instead of returning pixels or
degrees:

- One-finger drag and multi-touch pan reach full strength at 64 local GUI pixels
  of movement during one frame.
- Rotation reaches full strength at 45 degrees during one frame.
- Pinch uses relative scale change: spreading toward twice the distance reaches
  `1`, while moving together approaches `-1`.

Multiple browser pointer events received in the same frame are accumulated and
then clamped to `-1..1`.

## Android Notes

The runtime disables native WebView scrolling over the game surface and tracks
touch pointers globally. A gesture therefore remains active while fingers move
inside or outside the original widget rectangle and ends only when the relevant
touch is released or cancelled.

After changing engine runtime code, rebuild the APK so the new Gesture Pad
implementation is included.

## Troubleshooting

### Values are always zero

- Confirm the widget is visible, enabled, and interactive.
- Confirm the finger starts inside the Gesture Pad rectangle.
- Use one finger for `dragX`/`dragY`.
- Use two or more fingers for `panX`/`panY`, `zoom`, and `rotation`.
- Test on touch hardware or with touch emulation; a normal mouse is ignored.

### Rotation or zoom is reversed

Reverse the sign where the value is applied:

```python
mouseLookRoot.rotation.y += pad.dragX * look_sensitivity
gameCamera.position.z += pad.zoom * zoom_sensitivity
```

### Movement is too fast or too slow

Change only the multiplier used by the game:

```python
mouseLookRoot.rotation.y -= pad.dragX * 0.04
gameCamera.position.z -= pad.zoom * 0.12
```
