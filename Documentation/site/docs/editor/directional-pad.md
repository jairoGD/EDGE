# Directional Pad

The **Directional Pad** is a floating analog control for touch screens. Its
rectangle is the activation area: the player can touch anywhere inside it,
then drag from that point to produce a normalized X/Y direction. It works in
Android exports and can also be tested with the primary mouse button in Play
mode.

## Add and Configure the Widget

1. Open the GUI Editor and select the interface that should receive the pad.
2. Add **Directional Pad** from the widget menu.
3. Resize and anchor its rectangle over the part of the screen that should
   accept movement input. The whole rectangle is touchable; it does not need
   to match the visible circle.
4. Give it a unique **Logic Name**, such as `move_pad`.
5. In the **Directional Pad** Inspector tab, tune the radius, knob, and dead
   zone. Under **Appearance**, configure the separate **Inactive** and
   **Active (Touch / Drag)** styles.
6. Test the interaction in Play mode or in an Android APK. The editor design
   surface uses pointer input for selection and layout, so it is not the final
   interaction test.

For a left-side movement control, anchor a large activation rectangle to the
bottom-left corner. A larger rectangle is easier to find without looking and
does not make the visible pad larger.

## Inspector Settings

| Setting | Meaning |
| --- | --- |
| Width / Height | Size of the invisible activation area. A touch can start anywhere inside it. |
| Max Radius | Drag distance, in GUI pixels, required to reach full magnitude (`1`). |
| Knob Size | Visual diameter of the movable knob. It does not change the activation area. |
| Dead Zone | Normalized inner range (`0..0.95`) that returns zero, useful for filtering small accidental movement. |
| Show Pad When Idle | Shows the base at the center of the activation area before a touch. When disabled, the pad appears only while it is being used. |
| Inactive: Base / Knob | Fill colors used while no pointer controls the pad. |
| Inactive: Base Border / Knob Border | Border colors and widths used while the pad is idle. |
| Active (Touch / Drag): Base / Knob | Fill colors applied immediately after the player touches the pad. |
| Active (Touch / Drag): Base Border / Knob Border | Border colors and widths kept active until the pointer is released or cancelled. |
| Knob Shadow Color | Shadow color and opacity for the knob in the corresponding inactive or active state. Set its alpha to zero to disable the shadow. |
| Knob Shadow Offset X / Y | Horizontal and vertical displacement of the shadow in GUI pixels. Negative values move it left or up. |
| Knob Shadow Blur | Softness of the shadow. `0` produces a sharp shadow. |
| Knob Shadow Spread | Expands or contracts the shadow before blur; negative values are supported. |
| Xray | Keeps the pad fully operational while allowing the same touch or mouse event to pass through to the game/canvas underneath it. |

The defaults are a `320 x 240` activation area, `64` maximum radius, `52`
knob size, and `0.08` dead zone.

## Touch Behavior and Axes

The pad uses a floating origin:

1. The first touch inside the activation area becomes the center.
2. Dragging away from that center moves the knob and updates the direction.
3. Values are clamped to a circle, so the vector magnitude never exceeds `1`.
4. Releasing or cancelling the touch immediately resets X and Y to zero.

| Gesture | X | Y |
| --- | ---: | ---: |
| Left | `-1` | `0` |
| Right | `1` | `0` |
| Up | `0` | `-1` |
| Down | `0` | `1` |
| Center / released | `0` | `0` |

Diagonal movement returns both components. For example, a full upper-right
drag is approximately `{ x: 0.707, y: -0.707 }`, keeping the total magnitude
at `1`.

Once a touch starts, pointer capture keeps the pad active even if the finger
leaves its rectangle. Each Directional Pad tracks its own pointer, so two pads
can be used at the same time for movement and aiming on multitouch devices.

While the pointer owns the pad, its visual automatically switches from the
**Inactive** appearance to **Active (Touch / Drag)**. Releasing or cancelling
the pointer restores the inactive appearance together with the zeroed vector.

When **Xray** is enabled, the Directional Pad is tracked through the global
pointer path instead of intercepting the DOM event. The pad still emits all of
its normal events and updates X/Y, but controls or gameplay input underneath
also receive the original pointer event.

## Read the Pad in JavaScript

The shortest form is to keep the live widget reference and read its output in
`update()`:

```js
let movePad;

function start() {
  movePad = gui.getWidget('move_pad');
}

function update() {
  if (!movePad) return;

  const x = movePad.directionX;
  const y = movePad.directionY;

  if (movePad.pressed) {
    // A common 3D mapping is screen X -> world X and screen Y -> world Z.
    self.applyMovement(x * 5, 0, y * 5, true);
  }
}
```

`direction` returns the same two values as one live `{ x, y }` object:

```js
const pad = gui.getWidget('move_pad');
const { x, y } = pad?.direction ?? { x: 0, y: 0 };
```

The namespace helpers are useful when you only have a widget name or ID:

```js
const state = gui.getDirectionalPadState('move_pad');

console.log(state.x);         // -1..1
console.log(state.y);         // -1..1; up is negative
console.log(state.magnitude); // 0..1
console.log(state.pressed);   // true while a pointer owns the pad

const x = gui.getDirectionalPadX('move_pad');
const y = gui.getDirectionalPadY('move_pad');
```

An invalid reference or a non-Directional Pad reference safely returns a
zeroed state.

## Read the Pad in Python

Python exposes the same live properties and helpers:

```python
from edge import gui

move_pad = None


def start():
    global move_pad
    move_pad = gui.getWidget("move_pad")


def update():
    if move_pad is None:
        return

    x = move_pad.directionX
    y = move_pad.directionY

    if move_pad.pressed:
        self.applyMovement(x * 5, 0, y * 5, True)
```

Or read a snapshot:

```python
state = gui.getDirectionalPadState("move_pad")
x = state["x"]
y = state["y"]
magnitude = state["magnitude"]
is_pressed = state["pressed"]
```

## Events

Use `gui.widgetEvent()` when code should react to a transition instead of
reading the vector every frame:

| Event | When it is emitted |
| --- | --- |
| `pressed` | Once when a pointer starts controlling the pad. |
| `change` | On press, whenever the vector changes, and when release resets it to zero. |
| `hold` | Every frame while the pad is controlled. |
| `released` | When the pointer is released normally. |
| `cancel` | When the platform cancels the pointer interaction. |

```js
if (gui.widgetEvent('move_pad', 'pressed')) {
  console.log('Movement touch started');
}

if (gui.widgetEvent('move_pad', 'released')) {
  // The direction is already { x: 0, y: 0 } here.
  console.log('Movement touch ended');
}
```

The Directional Pad does not emit `click`; use `pressed`, `hold`, `change`,
`released`, or `cancel`.

## Android Layout Tips

- Keep the activation area away from important buttons so one touch does not
  target overlapping controls.
- Use anchors so the pad stays near the same screen corner on different aspect
  ratios.
- Leave enough margin for rounded screen corners and system gesture areas.
- Keep **Show Pad When Idle** disabled for a floating, unobtrusive control; turn
  it on when players need a permanent visual hint.
- Test with at least two fingers if the game combines movement with buttons or
  a second aiming pad.

## Troubleshooting

- **The vector is always zero:** confirm the widget is visible, enabled,
  interactive, and that the script uses its unique Logic Name.
- **Small drags do nothing:** reduce **Dead Zone**.
- **Full speed is reached too quickly:** increase **Max Radius**.
- **The touch only works over the visible circle:** resize the widget rectangle;
  the rectangle, not the circle, defines the activation area.
- **The pad stopped reacting after enabling Xray:** ensure the widget is still
  visible, enabled, and interactive. Xray passes the event through; it does not
  disable the Directional Pad itself.
- **Up moves the object backward:** the pad uses screen coordinates, where up
  is negative Y. Invert Y when the target movement convention requires it.

## See Also

- [GUI Editor Overview](gui-editor-overview.md)
- [GUI Runtime Integration](gui-runtime-integration.md)
- [GUI API Reference](../scripting/api-gui.md)
- [Python Widget Property Reference](../python/widget-properties.md)
