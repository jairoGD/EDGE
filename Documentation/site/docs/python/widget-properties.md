# Python Widget Property Reference

This page shows how GUI Editor fields are exposed to Python at runtime. The
main rule is simple: call `gui.getWidget()` once, then read or assign the live
property on the returned widget.

## Quick Answer: Slider Value

The Slider Inspector field named **Value** is the live `value` property:

```python
from edge import gui


def update():
    slider = gui.getWidget("volume_slider")
    if slider is None:
        return

    slider_value = slider.value       # Read the Inspector Value field
    slider.value = slider_value + 1   # Write it; the configured range clamps it
```

Use the Slider percent helpers only when you want a normalized `0.0..1.0`
position independent of the Slider's configured Min and Max:

```python
slider_value = gui.getWidget("volume_slider").value       # Actual range value
slider_percent = gui.getSliderWidgetPercent("volume_slider")  # Always 0.0..1.0
gui.setSliderWidgetPercent("volume_slider", 0.5)          # Move to 50%
```

## Reading and Writing a Property

`gui.getWidget(ref)` accepts a widget `id`, `logicName`, name, or an existing
widget reference. It returns `None` when the widget cannot be found.

```python
widget = gui.getWidget("widget_logic_name")
if widget is not None:
    current_value = widget.value
    widget.value = 75
```

Properties on this page are live. Assigning them updates the rendered widget;
you do not need to call a separate refresh method.

## Properties Shared by Widgets

| GUI Editor field | Python property | Type / units |
| --- | --- | --- |
| Position X / Y | `widget.x`, `widget.y` or `widget.position.x`, `.y` | GUI pixels |
| Width / Height | `widget.width`, `widget.height` or `widget.size.x`, `.y` | GUI pixels |
| Rotation | `widget.rotation` | Clockwise degrees |
| Scale X / Y | `widget.scaleX`, `widget.scaleY` or `widget.scale.x`, `.y` | Scale factor |
| Opacity | `widget.opacity` | `0.0..1.0` |
| Pivot X / Y | `widget.pivotX`, `widget.pivotY` or `widget.pivot.x`, `.y` | `0.0..1.0` |
| Visible | `widget.visible` | `bool` |
| Enabled | `widget.enabled` | `bool` |
| Interactive | `widget.interactive` | `bool` |
| Text | `widget.text` | `str` |
| Type | `widget.type` | Widget type string, read-only identity |
| Name / Logic Name | `widget.name`, `widget.logicName` | Identity strings |

```python
panel = gui.getWidget("inventory_panel")
if panel is not None:
    panel.position = {"x": 120, "y": 48}
    panel.size = {"x": 420, "y": 260}
    panel.opacity = 0.9
    panel.visible = True
```

`widget.visible = False` hides the widget and prevents pointer interaction with
it. Setting it to `True` shows it and restores interaction eligibility, provided
its interface and parent hierarchy are visible and the widget remains enabled
and interactive.

## Slider

| What you need | Python |
| --- | --- |
| Read the actual **Value** field | `value = slider.value` |
| Set the actual **Value** field | `slider.value = 35` |
| Read normalized position | `gui.getSliderWidgetPercent(ref)` |
| Set normalized position | `gui.setSliderWidgetPercent(ref, percent)` |
| Detect a user edit | `gui.widgetEvent(ref, "change")` or `"input"` |

```python
def update():
    slider = gui.getWidget("volume_slider")
    if slider is None:
        return

    if gui.widgetEvent(slider, "change"):
        print("Slider Value:", slider.value)
```

`slider.value` uses the Min/Max range configured in the Inspector. The percent
helpers always use `0.0..1.0`; they are not the same value unless the Slider
range itself is `0..1`.

Read range configuration fields through the widget's Inspector-property
accessor:

```python
slider_min = slider.getAppearance("minValue", 0)
slider_max = slider.getAppearance("maxValue", 1)
slider_step = slider.getAppearance("step", 0)
```

## Progress Bar

| What you need | Python |
| --- | --- |
| Read the actual **Value** field | `value = progress.value` |
| Set the actual **Value** field | `progress.value = 75` |
| Read normalized fill | `gui.getProgressBarWidgetPercent(ref)` |
| Set normalized fill | `gui.setProgressBarWidgetPercent(ref, percent)` |
| Change configured minimum | `gui.setProgressBarWidgetMin(ref, min_value)` |
| Change configured maximum | `gui.setProgressBarWidgetMax(ref, max_value)` |
| Read fill endpoint | `gui.getProgressBarWidgetFillEnd(ref)` |

```python
progress = gui.getWidget("health_bar")
if progress is not None:
    progress_value = progress.value
    progress.value = 80

percent = gui.getProgressBarWidgetPercent("health_bar")
```

As with Slider, `progress.value` is the actual ranged value and the percent
helper returns a normalized `0.0..1.0` fill.

```python
progress_min = progress.getAppearance("minValue", 0)
progress_max = progress.getAppearance("maxValue", 1)
fill_mode = progress.getAppearance("progressFillMode", "linear")
direction = progress.getAppearance("progressDirection", "clockwise")
```

## Switch

The Switch Inspector field **Checked** is the live boolean `checked` property.
It is `True` while the Switch is activated/on and `False` while it is
deactivated/off.

```python
switch_widget = gui.getWidget("fullscreen_switch")
if switch_widget is not None:
    switch_enabled = switch_widget.checked
    switch_widget.checked = not switch_enabled
```

The string passed to `getWidget()` must match the widget's **Logic Name**, Name,
or ID. Prefer assigning a unique Logic Name in the Inspector. A missing widget
returns `None`, so do not chain `.checked` without checking the result.

Use `gui.widgetEvent(ref, "change")` when code should perform an action only
after the user toggles the Switch. Reading `checked` is safe on every
`update()` frame, but repeatedly calling an action such as
`logic.System.setDisplayMode()` every frame is not:

```python
from edge import gui, logic


def update():
    fullscreen_switch = gui.getWidget("fullscreen_switch")
    if fullscreen_switch is None:
        return

    if gui.widgetEvent(fullscreen_switch, "change"):
        display_mode = "fullscreen" if fullscreen_switch.checked else "windowed"
        logic.System.setDisplayMode(display_mode)
```

A pointer activation, including the locked game cursor, that toggles a Switch
emits both `"click"` and `"change"`. Assigning `.checked` from Python updates
the state and appearance directly; it does not pretend to be a user input
event.

## Button, Label, and Text Input

| Widget | Main content/state properties | Related methods/events |
| --- | --- | --- |
| Button | `text`, `enabled`, `interactive`, `visible` | `widgetClicked`, `widgetHeld`, `widgetReleased`, `isWidgetHovered` |
| Label | `text`, `parentScale`, `visible`, `opacity` | Direct property access |
| Text Input | `text`, `inputMode`, `autoFocus`, `consumeKeyboardInput`, `focused`, `enabled`, `interactive` | `focus()`, `blur()`, `clear()`, plus `"input"`, `"change"`, `"submit"`, `"cancel"`, `"focus"`, and `"blur"` events |

```python
name_input = gui.getWidget("player_name")
if name_input is not None:
    name_input.text = "Jairo"       # Edit the current content
    typed_text = name_input.text     # Read the current content
    name_input.focus(True)           # Focus and select all current text

    if gui.widgetEvent(name_input, "submit"):
        submitted_name = name_input.text

gui.getWidget("status_label").text = "Ready"
gui.getWidget("confirm_button").enabled = True
```

For Text Input, the entered content is `widget.text`, not `widget.value`.

The **Input Mode** dropdown controls keyboard capture:

| Inspector value | Python value | Behavior |
| --- | --- | --- |
| Disabled | `"disabled"` | Visible, but cannot receive keyboard input or focus |
| When Focused | `"focused"` | Receives input after a click, Auto Focus, or `focus()` |
| Always | `"always"` | Receives characters while the game window is active, even without HTML focus |

```python
name_input = gui.getWidget("player_name")
if name_input is not None:
    name_input.inputMode = "focused"
    name_input.autoFocus = True
    name_input.consumeKeyboardInput = False  # Text Input and gameplay both receive keys

    has_focus = name_input.focused
    name_input.clear()       # Sets text to "" and emits the input event
    name_input.focus()       # Give keyboard focus
    name_input.blur()        # Release keyboard focus
```

**Consume Keyboard Input** is enabled by default. When it is `True`, keys
accepted by the field do not reach `input.keyboardPressed()`,
`input.keyboardDown()`, or Input Mappings. Set it to `False` when typing and
gameplay should receive the same keyboard event.

The equivalent namespace functions are
`gui.focusTextInput("player_name", selectAll=False)`,
`gui.blurTextInput("player_name")`, `gui.clearTextInput("player_name")`, and
`gui.isTextInputFocused("player_name")`. Enter emits `"submit"`; Escape emits
`"cancel"`. Keyboard capture is event-driven, so these features do not require
placing text-processing code in `update()`.

Configuration-only fields can also be inspected:

```python
placeholder = name_input.getAppearance("placeholder", "")
max_length = name_input.getAppearance("maxLength", 0)
```

## Tabs, Dropdown, and Popover

| Widget | Property | Meaning |
| --- | --- | --- |
| Tabs | `activeTabIndex` | Selected tab, zero-based |
| Dropdown | `activeOptionIndex` | Selected option, zero-based; `-1` means none |
| Popover | `activeOptionIndex` | Active option when the widget uses selectable options |

```python
tabs = gui.getWidget("settings_tabs")
dropdown = gui.getWidget("resolution_dropdown")

if tabs is not None:
    current_tab = tabs.activeTabIndex
    tabs.activeTabIndex = 1

if dropdown is not None:
    selected_option = dropdown.activeOptionIndex
```

Use `gui.getTabsPageRect(...)` and `gui.getDropdownOptionRect(...)` when the
screen or GUI rectangle of a child page/option is needed.

Direct children of a Tabs widget are laid out inside its page area: the widget
border and tab bar are excluded on the configured side. An `Expand` page fills
that remaining area without extending behind the tab buttons. Tabs does not add
scrolling to oversized page content; place a Panel inside the page when scrolling
or scrollbar behavior is required.

## Panel and Grid Layout

These widgets primarily expose hierarchy, layout, and scrolling rather than a
single content value.

| Widget | Read operations | Write/control operations |
| --- | --- | --- |
| Panel | `getWidgetChildList`, `getWidgetScroll`, `getVisibleChildRange` | `setWidgetScroll`, `scrollWidgetBy`, `scrollWidgetToChild` |
| Grid Layout | `getGridLayoutWidgetChildCount`, `getGridLayoutWidgetChildByIndex`, `getGridLayoutWidgetChildByName`, `getWidgetScroll`, `getVisibleChildRange` | `setGridLayoutSettings`, `setWidgetScroll`, `scrollWidgetBy`, `scrollWidgetToChild` |

All of them still support the shared properties such as `position`, `size`,
`visible`, and `opacity`.

For selection lists, call `gui.scrollWidgetToChild(grid, selected_child)` after
changing the selected index. It uses `nearest` alignment by default, so a child
that is already visible does not move. Runtime relayouts preserve the current
scroll across child creation, destruction, and visibility changes. See
[Scrolling Panels and Grid Layouts](gui.md#scrolling-panels-and-grid-layouts)
for every related method and return field.

## Directional Pad

The Directional Pad exposes read-only normalized output properties. X is
negative to the left and positive to the right; Y is negative upward and
positive downward.

| What you need | Python |
| --- | --- |
| Read both axes | `pad.direction.x`, `pad.direction.y` |
| Read one axis | `pad.directionX`, `pad.directionY` |
| Check active touch | `pad.pressed` |
| Read a snapshot | `gui.getDirectionalPadState(ref)` |

```python
pad = gui.getWidget("move_pad")
if pad is not None and pad.pressed:
    self.applyMovement(pad.directionX * 5, 0, pad.directionY * 5, True)
```

The snapshot contains `x`, `y`, `magnitude`, and `pressed`. All direction
values reset to zero when the touch ends. For activation-area setup, dead zone,
events, multitouch, and Android layout guidance, see the
[complete Directional Pad guide](../editor/directional-pad.md).

## Gesture Pad

The Gesture Pad is invisible at runtime and activates on the first touch. It
exposes one-finger drag plus multi-touch pan, pinch zoom, and rotation as
read-only live properties.

| What you need | Python |
| --- | --- |
| Check active gesture | `pad.active` or `pad.pressed` |
| Current touch count | `pad.touchCount` |
| One-finger drag | `pad.dragX`, `pad.dragY` |
| Multi-touch pan | `pad.panX`, `pad.panY` |
| Pinch zoom | `pad.zoom` |
| Multi-touch rotation | `pad.rotation` |
| Complete snapshot | `gui.getGesturePadState(ref)` |

```python
pad = gui.getWidget("camera_gestures")
if pad is not None and pad.active:
    camera_root.rotation.y -= pad.dragX * look_speed
    camera_root.rotation.x -= pad.dragY * look_speed
    camera.position.z -= pad.zoom * zoom_speed
```

Every gesture value is normalized to `-1..1`, uses `0` as neutral, and contains
only movement received during the current frame. One finger controls
`dragX`/`dragY`; two or more control `panX`/`panY`, `zoom`, and `rotation`.
See the [complete Gesture Pad guide](../editor/gesture-pad.md) for events, Xray
behavior, Android guidance, and a complete camera example.

```python
if pad is not None and pad.active:
    camera_yaw -= pad.dragX * look_sensitivity
    camera_pitch -= pad.dragY * look_sensitivity
    camera_pan_x += pad.panX * pan_sensitivity
    camera_pan_y += pad.panY * pan_sensitivity
    camera_zoom += pad.zoom * zoom_speed
    camera_angle += pad.rotation * rotation_speed
```

## 3D Viewer

Use dedicated methods when changing a model, scene object, or animation because
those operations may reload cached 3D resources:

```python
from edge import gui, logic

preview = gui.getWidget("item_preview")

gui.set3DViewerWidgetModel(preview, "models/sword.model")
gui.set3DViewerWidgetAnimation(
    preview,
    "actions/spin.action",
    {"play": True, "loop": True, "speed": 1.25},
)

player = logic.getObject("Player")
gui.set3DViewerWidgetSceneObject(preview, player)
gui.set3DViewerWidgetAnimation(
    preview, "actions/idle.action", {"mode": "action"}
)
```

The live properties exposed by `gui.getWidget()` are:

| Inspector field | Python property | Values |
| --- | --- | --- |
| Source | `sourceMode` | `"asset"` or `"scene"` |
| Model | `modelPath` | Project-relative `.model` path |
| Scene Object | `sceneObjectId` | Scene object UUID |
| Animation source | `sceneAnimationMode` | `"scene"` or `"action"` |
| Action | `actionPath` | Project-relative `.action` path |
| Play | `animationPlaying` | `bool` |
| Loop | `animationLoop` | `bool` |
| Speed | `animationSpeed` | `0.0..100.0` |
| Yaw / Pitch | `viewerYaw`, `viewerPitch` | Degrees; both default to `0` |
| Zoom | `viewerZoom` | Positive multiplier |
| Pan X / Pan Y | `viewerPanX`, `viewerPanY` | Framing offsets from `-10` to `10` |

Prefer `set3DViewerWidgetSceneObject()` over assigning `sceneObjectId` when an
object reference or name is already available. Use `getAppearance()` and
`setAppearance()` for other Inspector fields such as `viewerFov`,
`viewerPadding`, lighting, background, and performance settings.

In Scene Object mode, scene animation mirrors the current pose and morphs.
Specific `.action` mode keeps the source materials, visibility, and
`replaceMesh()` changes while the viewer clone plays its own animation. See the
[complete 3D Viewer guide](../editor/3d-viewer.md).

## Sprite and Mask

Sprite-specific runtime controls are methods because changing animation/frame
state requires more work than assigning a plain field:

```python
# Simple Texture is an override: while it has a path, it is drawn instead of
# the Base Color Composite layers configured in the Inspector.
gui.setSpriteWidgetSimpleTexture("portrait", "textures/gui/portrait.png")
gui.setSpriteWidgetAnimation("portrait", "idle")
frame = gui.getSpriteWidgetCurrentFrame("portrait", "idle")
gui.setSpriteWidgetFrame("portrait", 3)
gui.setSpriteWidgetPlayback("portrait", True)

# Remove the override and show the original Composite layers again.
gui.setSpriteWidgetSimpleTexture("portrait", "")
```

The Sprite Inspector exposes **Texture** above **Composite**. Use Texture for a
normal image or sprite sheet that scripts will replace frequently,
such as an inventory or equipment icon. Use Composite when the Sprite needs
multiple Texture Layers, colors, blend modes, or independent layer animation.
The layers are preserved while Texture is active and reappear as soon as
the simple path is cleared.

`gui.setSpriteWidgetTexture(...)` remains available and has the same behavior as
`gui.setSpriteWidgetSimpleTexture(...)`. The longer name makes the precedence
explicit in new code.

Sprite and Mask still expose common layout/visibility properties. Their image
and sprite-sheet Inspector fields can be read through appearance properties as
described below.

## Appearance Fields Specific to Each Widget

Use `widget.appearance.get(path, fallback)` to read an Inspector appearance
field and `widget.appearance.set(path, value)` to update it immediately.
The equivalent shortcuts are `widget.getAppearance(...)` and
`widget.setAppearance(...)`. These path accessors can also read Inspector
configuration fields without a direct live shortcut, such as `minValue`,
`maxValue`, `step`, `placeholder`, `progressFillMode`, or `switchAppearance`.

```python
slider = gui.getWidget("volume_slider")
fill_color = slider.appearance.get("fillColor", "#ffffff")
slider.appearance.set("handleColor", "#66ccff")

progress = gui.getWidget("health_bar")
progress.appearance.set("fillColor", "#e5484d")

switch_widget = gui.getWidget("fullscreen_switch")
switch_widget.appearance.set("onColor", "#45c46b")
switch_mode = switch_widget.getAppearance("switchAppearance", "toggle")
```

Common appearance paths for every widget are `color`, `backgroundColor`,
`borderColor`, `borderWidth`, and `radius`. Frequently used type-specific paths:

| Widget type | Type-specific appearance paths |
| --- | --- |
| Button | `buttonStates`, `appearanceMode`, `clickScale`, typography fields |
| Label | `fontSize`, `fontWeight`, `fontPath`, `textAlign`, text shadow/stroke fields |
| Panel / Grid layouts | `panelScrollbarTrackColor`, `panelScrollbarThumbColor`, scrollbar style fields |
| Sprite / Mask | `texturePath` (Sprite Simple Texture), `flipX`, `flipY`, `spriteSheetColumns`, `spriteSheetRows`, `spriteAnimations` |
| 3D Viewer | `viewerFov`, `viewerPadding`, `viewerAutoRotate`, lighting fields, `viewerRenderFps`, `viewerRenderScale`, `viewerMaxResolution` |
| Slider | `fillColor`, `handleColor`, `sliderHandleSize`, `sliderHandleRadius`, handle border/shadow fields |
| Progress Bar | `fillColor` |
| Switch | `switchAppearance`, `checkedBackgroundColor`, `onColor`, `offColor`, `thumbColor`, track/thumb/checkmark fields |
| Tabs | `tabBarPosition`, `tabBarThickness`, `tabTextUpright`, `tabTextFacingInward`, tab colors, typography and text effect fields |
| Text Input | `placeholderColor`, `maxLength`, typography and text effect fields |
| Dropdown | `dropdownArrowColor`, typography and text effect fields |

For color pickers with Texture Layers, use the field's `textureLayers`
collection or the `gui.getWidgetTextureLayerProperty(...)` helpers.

## Inspector Variables Are Different

Properties such as Slider `value` and Switch `checked` are built-in widget
fields. Variables created manually in the widget Inspector use brackets or the
widget-variable helpers instead:

```python
widget = gui.getWidget("inventory_slot")
rarity = widget["rarity"]
widget["rarity"] = "legendary"

amount = gui.getWidgetVariable("inventory_slot", "amount", 0)
gui.setWidgetVariable("inventory_slot", "amount", amount + 1)
```

Do not use `getWidgetData()` for visible Inspector properties. Widget Data is
separate runtime metadata and does not change `value`, `checked`, text, layout,
or appearance.
