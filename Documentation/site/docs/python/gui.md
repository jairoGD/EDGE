# Python GUI and Widgets

Import and use the dedicated `gui` namespace for runtime interface work:

```python
from edge import gui
```

Widget references may be an id, `logicName`, name, or a widget object returned by `gui.getWidget()`.

## Click, Hold, Release, and Hover

`widgetClicked()` accepts an optional event state and is intended for polling in `update()`:

```python
from edge import gui


def update():
    status = gui.getWidget("status_text")
    if gui.widgetClicked("btn_confirm", "click"):
        status.text = "Clicked"

    if gui.widgetClicked("btn_confirm", "hold"):
        status.text = "Holding"

    if gui.widgetClicked("btn_confirm", "released"):
        status.text = "Released"

    if gui.widgetClicked("btn_confirm", "over"):
        status.text = "Cursor over button"
```

`click` and `released` are one-frame events. `hold` is emitted continuously while pressed. `over` remains `True` every frame while the cursor is over the enabled widget, and is equivalent to `gui.isWidgetHovered(ref)`.

Related helpers:

- `gui.widgetReleased(ref)`
- `gui.widgetHeld(ref)`
- `gui.isWidgetPressed(ref)`
- `gui.isWidgetHovered(ref)`
- `gui.isWidgetFocused(ref)`

## Generic Widget Events

`gui.widgetEvent(ref, state)` accepts:

- `click`, `hold`, `released`, `over`
- `focus`, `blur`, `input`, `change`
- `submit`, `cancel`
- `focus-changed`, `navigate`
- `widget-created`, `widget-destroyed`

```python
def update():
    if gui.widgetEvent("name_input", "change"):
        value = gui.getWidget("name_input").text
        gui.getWidget("name_preview").text = value
```

Event polling returns `True` only for the relevant script frame, except `over`, which represents the current hover state. It does not repeatedly report one click across multiple frames.

## Entire-Script GUI Callback

A widget-attached Python script in **Entire script** mode can define:

```python
from edge import gui


def onGUIClick(gui_event):
    widget = gui_event.widget
    widget.text = "Clicked!"
```

The callback receives the GUI event. This differs from an isolated function, which receives no arguments.

## Isolated Widget Function

Attach the script to a widget, select `confirm_purchase`, and choose `On Click`:

```python
from edge import gui, logic


def confirm_purchase():
    coins = logic.getGlobalVariable("Coins", 0)
    status = gui.getWidget("status_text")
    if coins < 10:
        status.text = "Not enough coins"
        return

    logic.globalvar["Coins"] = coins - 10
    status.text = "Purchased"
```

The function runs only when the widget that owns the attachment is clicked.

## Common Widget Operations

```python
gui.getWidget("title").text = "Inventory"
gui.getWidget("inventory_panel").visible = True
gui.getWidget("btn_use").enabled = False
gui.getWidget("overlay").opacity = 0.75
gui.setProgressBarWidgetPercent("health_bar", 0.8)
gui.getWidget("music_toggle").checked = True
gui.setSliderWidgetPercent("volume_slider", 0.5)
move = gui.getDirectionalPadState("move_pad")
gestures = gui.getGesturePadState("camera_gestures")
```

Setting `widget.visible = False` hides the widget and prevents it from receiving
pointer interaction. Set it back to `True` to show it and make it eligible for
interaction again. Its interface and parent hierarchy must also be visible, and
the widget must still be enabled and interactive.

```python
use_button = gui.getWidget("btn_use")
use_button.visible = False  # Hidden; cannot receive pointer interaction.
use_button.visible = True   # Visible and eligible for interaction again.
```

## Simple Inventory from a Widget Prefab

Design one generic inventory slot in the GUI Editor and save it as a Widget Prefab named `item_test`. Create a Grid Layout with the Logic Name `inventory_widget`, then configure these fields on the prefab root:

- A Number variable named `item_ID`, bound to **Appearance > Background > Texture Layer > Sprite Frame**.
- A Number variable named `quantity`.
- Optional Label children named `item_name` and `item_quantity`.

The script below creates three independent widgets from that prefab and changes the variables on each new widget:

```python
from edge import gui


# name, texture-layer frame, quantity
ITEMS = [
    ("Health Potion", 1, 3),
    ("Iron Key", 4, 1),
    ("Wood", 7, 12),
]


def start():
    inventory = gui.getWidget("inventory_widget")
    if inventory is None:
        return

    for index, (name, icon_frame, quantity) in enumerate(ITEMS):
        slot = gui.createWidgetFromPrefab(
            "item_test",
            inventory,
            "inventory_slot_" + str(index),
        )
        if slot is None:
            continue

        slot["item_ID"] = icon_frame
        slot["quantity"] = quantity

        name_label = gui.getWidgetChildByName(slot, "item_name")
        if name_label is not None:
            name_label.text = name

        quantity_label = gui.getWidgetChildByName(slot, "item_quantity")
        if quantity_label is not None:
            quantity_label.text = str(quantity)
```

`createWidgetFromPrefab()` returns the new root widget directly. It does not return a prefab descriptor or a result dictionary. Each call creates an independent copy, while retaining the prefab's property bindings. Therefore, assigning `slot["item_ID"]` updates the bound Texture Layer frame immediately and does not affect the saved prefab or another slot.

Use a unique third argument (`idPrefix`) for every copy. Child lookups use the returned root as their scope, so `gui.getWidgetChildByName(slot, "item_name")` finds the label inside that specific slot.

## Scrolling Panels and Grid Layouts

### Selection indicator

`gui.selectionIndicator(indicator, selected)` centers a decorative GUI widget
on the selected widget. It handles their different parents, anchors, and pivots.
Your menu script still owns the selected index, directional input, and confirm
action. The indicator becomes non-interactive so it does not intercept clicks.

```python
grid = gui.getWidget("inventory_grid")
indicator = gui.getWidget("inventory_item_cursor")
selected_slot = gui.getGridLayoutWidgetChildByIndex(grid, selected_index)
gui.selectionIndicator(indicator, selected_slot, reveal=True, scrollParent=grid)

# Hide when no item is selected.
gui.selectionIndicator(indicator, None)
```

`reveal` defaults to `False`; if enabled, the selected direct child is scrolled
into view first. `scrollParent` defaults to the selected widget's immediate
parent. Call the function again after selection or layout/scroll changes.
It returns `True` when positioned, or `False` and hides the indicator when the
selection is absent, hidden, invalid, or in another interface.

Scrollable Panels and Grid Layouts share the same runtime scrolling API. The
most useful method for keyboard or controller selection is
`scrollWidgetToChild()`:

```python
grid = gui.getWidget("inventory_grid")
selected_slot = gui.getGridLayoutWidgetChildByIndex(grid, selected_index)

if selected_slot is not None:
    # Default "nearest" behavior: move only enough to reveal the whole slot.
    gui.scrollWidgetToChild(grid, selected_slot)
```

Pass `{"align": "center"}` as the third argument only when the selected child
should be centered instead of using the smallest necessary movement:

```python
gui.scrollWidgetToChild(grid, selected_slot, {"align": "center"})
```

The complete scrolling API is:

| Method | Behavior | Return value |
| --- | --- | --- |
| `gui.scrollWidgetToChild(parent, child)` | Reveals a direct child. The default `nearest` alignment does nothing when it is already fully visible. | `True` when both widgets are valid and the parent is scrollable. |
| `gui.scrollWidgetBy(ref, dx, dy)` | Adds pixel amounts to the current horizontal and vertical scroll. | `True` on success. |
| `gui.setWidgetScroll(ref, {"x": x, "y": y})` | Sets an absolute scroll position in GUI pixels. Values are limited to the available range. | `True` on success. |
| `gui.getWidgetScroll(ref)` | Reads `x`, `y`, `maxX`, `maxY`, `percentX`, and `percentY`. | A scroll-state dictionary. |
| `gui.getVisibleChildRange(ref)` | Finds children overlapping the visible viewport. | `start`, `end`, `count`, and `visible` widget references. |

Normalized and page-based movement are available when needed:

```python
# Scroll to 75% of the vertical range.
gui.setWidgetScroll(grid, {"y": 0.75, "percent": True})

# Move down by one viewport page.
gui.scrollWidgetBy(grid, 0, 1, {"page": True})

state = gui.getWidgetScroll(grid)
print(state["y"], state["maxY"], state["percentY"])
```

`refreshWidgetLayout()`, widget creation, destruction, and visibility changes
preserve the current scroll during a runtime hierarchy rebuild. If the final
content becomes shorter, the position is limited only to the new valid maximum.

## Reading Inspector Fields

`gui.getWidget()` returns a live widget object. Read an Inspector content/state
field directly from that object. For example, the Slider and Progress Bar field
named **Value** is `.value`, and the Switch field named **Checked** is
`.checked`:

```python
slider = gui.getWidget("volume_slider")
progress = gui.getWidget("health_bar")
switch_widget = gui.getWidget("music_switch")

if slider is not None:
    slider_value = slider.value       # Actual Slider Value field
    slider.value = 75

if progress is not None:
    progress_value = progress.value   # Actual Progress Bar Value field
    progress.value = 80

if switch_widget is not None:
    switch_enabled = switch_widget.checked  # True = on; False = off
    switch_widget.checked = False
```

Use a unique **Logic Name** in the GUI Inspector as the `getWidget()` reference.
If no widget matches the Logic Name, Name, or ID, `getWidget()` returns `None`.
For actions that should run once when a Switch is toggled, poll its `"change"`
event instead of repeating the action on every `update()` frame:

```python
from edge import gui, logic


def update():
    fullscreen_switch = gui.getWidget("fullscreen_switch")
    if fullscreen_switch is None:
        return

    if gui.widgetEvent(fullscreen_switch, "change"):
        mode = "fullscreen" if fullscreen_switch.checked else "windowed"
        logic.System.setDisplayMode(mode)
```

`getSliderWidgetPercent()` and `getProgressBarWidgetPercent()` return a
normalized `0.0..1.0` position. They are different from `.value` when the
Inspector range is not `0..1`.

See the dedicated [Python Widget Property Reference](widget-properties.md)
for common properties and a per-widget table covering Slider, Progress Bar,
Switch, Directional Pad, Gesture Pad, Button, Label, Text Input, Tabs, Dropdown,
layouts, Sprite, 3D Viewer, Mask, and their type-specific appearance fields.

Text Input exposes its entered text and focus controls directly:

```python
name_input = gui.getWidget("player_name")
if name_input is not None:
    name_input.text = "Player"
    name_input.inputMode = "focused"  # "disabled", "focused", or "always"
    name_input.autoFocus = True
    name_input.focus(True)             # True selects all text

    if gui.widgetEvent(name_input, "submit"):
        print(name_input.text)
```

Use `name_input.clear()`, `name_input.blur()`, and `name_input.focused` for the
common operations. Namespace equivalents such as
`gui.focusTextInput("player_name")` are available when you do not want to keep
a widget reference.

## Position, Size, and Generic Values

Python exposes the same generic operations as the **GET WIDGET VALUE** and
**SET WIDGET VALUE** Logic Nodes. Pass exactly the field name shown by the node:

```python
from edge import gui


def start():
    gui.setWidgetValue("inventory_panel", "Position X", 120)
    gui.setWidgetValue("inventory_panel", "Scale X", 1.2)
    gui.setWidgetValue("inventory_panel", "Opacity", 0.9)

    x = gui.getWidgetValue("inventory_panel", "Position X")
    opacity = gui.getWidgetValue("inventory_panel", "Opacity")
```

Accepted names and their direct-property equivalents:

| Logic Node field | Live widget property | Value |
| --- | --- | --- |
| `Position X`, `Position Y` | `x`, `y` or `position.x`, `position.y` | Local GUI pixels |
| `Width`, `Height` | `width`, `height` or `size.x`, `size.y` | Local GUI pixels, minimum `1` |
| `Rotation` | `rotation` | Clockwise degrees |
| `Scale X`, `Scale Y` | `scaleX`, `scaleY` or `scale.x`, `scale.y` | Local scale, minimum `0.01` |
| `Opacity` | `opacity` | Normalized `0..1` |
| `Pivot X`, `Pivot Y` | `pivotX`, `pivotY` or `pivot.x`, `pivot.y` | Normalized `0..1` |
| `Text` | `text` | Text string |
| `Value` | `value` | Slider/Progress Bar value, clamped to its range |
| `Checked` | `checked` | Switch state; the generic getter returns `0` or `1` |
| `Active Tab` | `activeTabIndex` | Zero-based tab index |
| `Active Option` | `activeOptionIndex` | Zero-based dropdown option; `-1` clears it |

`getWidget()` is the shorter alternative and returns a live reference. Assign its fields directly:

- `position.x`, `position.y` or `x`, `y`: local GUI-pixel offsets.
- `size.x`, `size.y` or `width`, `height`: local size.
- `rotation`: clockwise degrees.
- `scale.x`, `scale.y`: local scale.
- `opacity`: normalized `0..1`.
- `pivot.x`, `pivot.y`: normalized `0..1`.
- `text`, `value`, `checked`, `activeTabIndex`, and `activeOptionIndex`: live content/state.

```python
from edge import gui


def start():
    panel = gui.getWidget("inventory_panel")
    panel.position = {"x": 120, "y": 48}
    panel.size = {"x": 420, "y": 260}
    panel.rotation = 8

    x = panel.position.x
    rect = gui.getWidgetRect("inventory_panel")
    print(x, rect.width)
```

Both forms use the same runtime behavior. Prefer `setWidgetValue()` when
translating the Logic Node directly or choosing a field dynamically; prefer
live properties for ordinary scripts.

`getWidgetRect()` uses GUI reference-viewport coordinates. `getWidgetScreenRect()` uses actual browser/window pixels.

Appearance remains available through `widget.appearance`, color fields, and Texture Layers. Specialized helpers remain for operations with extra logic such as normalized slider/progress values, animation, focus, scrolling, and hierarchy changes.

## 3D Viewer

The 3D Viewer API uses the same methods in Python and JavaScript. Source and
animation changes reload the preview automatically:

```python
from edge import gui, logic


def start():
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

    # Mirror the animation currently playing on the scene object again.
    gui.set3DViewerWidgetAnimation(preview, "", {"mode": "scene"})
```

Use `set3DViewerWidgetAnimationSpeed()`, `set3DViewerWidgetLoop()`, and
`set3DViewerWidgetPlayback()` for independent playback changes. Camera and
appearance properties remain available on the live widget reference.

| Method | Result |
| --- | --- |
| `set3DViewerWidgetModel(ref, modelPath)` | Loads a `.model` and selects Model Asset mode. |
| `set3DViewerWidgetSceneObject(ref, objectReference)` | Selects Scene Object mode using an object, name, UUID, or `None`. |
| `set3DViewerWidgetAnimation(ref, actionPath="", options=None)` | Selects a `.action`; options accept `mode`, `play`, `loop`, and `speed`. |
| `set3DViewerWidgetAnimationSpeed(ref, speed)` | Sets speed from `0` to `100`. |
| `set3DViewerWidgetLoop(ref, loop)` | Changes looping. |
| `set3DViewerWidgetPlayback(ref, isPlaying)` | Plays or pauses the selected `.action`. |

In Scene Object mode, `{"mode": "scene"}` mirrors the source object's live
pose. `{"mode": "action"}` keeps its materials, visibility, and
`replaceMesh()` changes but animates the preview with the selected `.action`.
See [3D Viewer Widget](../editor/3d-viewer.md) for every Inspector setting and the
performance behavior.

## Appearance and Texture Layers

`getWidget()` returns a live widget reference. Appearance and Texture Layer properties can be changed directly:

```python
from edge import gui


def start():
    button = gui.getWidget("btn_inventory")

    # First Texture Layer shortcuts. Frame values are zero-based.
    button.background.textureLayers.frameIndex = 20
    button.background.textureLayers.startFrame = 8
    button.background.textureLayers.endFrame = 23
    button.background.textureLayers.fps = 12

    # Access another layer or another color-picker field.
    button.hoverColor.textureLayers[0].frameIndex = 3
    button.clickColor.textureLayers[0].texturePath = "textures/gui/click.png"

    # Change the picker color itself.
    button.background.value = "#263449"
    button.hoverColor.value = "#38577c"
```

`textureLayers.frameIndex` targets the first layer. For multiple layers, use `[index]`, `get(index)`, `add(layer)`, `remove(index)`, `clear()`, and `toArray()`.

Generic appearance paths are also supported:

```python
button.appearance.set("buttonStates.over.backgroundColor", "#4d93ff")
hover = button.appearance.get("buttonStates.over.backgroundColor")
hover_layers = button.appearance.textureLayers("buttonStates.over.backgroundColor")

gui.setWidgetAppearance("btn_inventory", "hoverColor", "#4d93ff")
gui.setWidgetTextureLayerProperty(
    "btn_inventory", "hoverColor", 0, "frameIndex", 5
)
```

Common aliases are `"background"`, `"hoverColor"`, `"clickColor"`, `"textColor"`, and `"border"`. Exact dotted paths can access the remaining Inspector appearance fields.

## Runtime Data Is Not Appearance

`setWidgetData()` stores widget-local runtime metadata. It does not alter position, text, colors, size, or any other visible property.

```python
gui.setWidgetData("item_slot", "itemId", "potion")
gui.setWidgetData("item_slot", "amount", 3)

item_id = gui.getWidgetData("item_slot", "itemId", "")
gui.clearWidgetData("item_slot", "amount")
gui.clearWidgetData("item_slot")
```

Use `applyDataToWidget()` to update content or state fields:

```python
gui.applyDataToWidget("health_bar", {
    "value": 75,
    "minValue": 0,
    "maxValue": 100,
    "visible": True,
})
```

Stable fields are `"text"`, `"value"`, `"checked"`, `"visible"`, `"enabled"`, `"opacity"`, `"color"`, `"textColor"`, `"background"`, `"backgroundColor"`, `"texture"`, `"texturePath"`, `"sprite"`, `"minValue"`, and `"maxValue"`.

For reusable mappings, bind dotted object paths:

```python
gui.bindWidgetField("health_bar", "player.health", "value")
gui.bindWidgetField("health_label", "player.healthText", "text")

data = {
    "player": {
        "health": 75,
        "healthText": "75 / 100",
    }
}

gui.applyDataToWidget("health_bar", data)
gui.applyDataToWidget("health_label", data)
```

## Colors and Animation

`setWidgetColor()` accepts CSS color strings. Its field autocomplete includes `"backgroundColor"`, `"background"`, `"color"`, `"text"`, `"borderColor"`, `"fillColor"`, `"checkedColor"`, `"uncheckedColor"`, `"thumbColor"`, and `"trackColor"`.

```python
gui.setWidgetColor("health_bar", "fillColor", "#e5484d")
gui.setWidgetColor("title", "color", "rgba(255, 255, 255, 0.9)")

gui.animateWidget("pause_panel", {
    "x": 80,
    "y": 40,
    "opacity": 1,
    "scaleX": 1,
    "scaleY": 1,
    "duration": 0.25,
    "easing": "smooth",
})
```

## Widget Inspector Variables

When the script is attached to the widget itself, `self` reads that widget's Inspector variables:

```python
from edge import self


def setAction():
    value = self["newVar"]
    print(value)

    self["newVar"] = value + 1
```

The following owner methods are available:

- `self.getVariable(name, fallback)`
- `self.setVariable(name, value)`
- `self.hasVariable(name)`
- `self.getVariableNames()`

Configured widget variables also support direct `self["variableName"]` reads and writes. The indexed form preserves the Inspector type and is the shortest option when the variable is guaranteed to exist.

To access variables from a different widget, use its id, `logicName`, name, or widget reference:

```python
value = gui.getWidgetVariable("Button 1", "newVar", 0)
gui.setWidgetVariable("Button 1", "newVar", value + 1)

left_bar = gui.getWidget("leftBar")
left_bar["percent"] += 0.1
left_bar["locked"] = True

if gui.hasWidgetVariable("Button 1", "newVar"):
    print(gui.getWidgetVariableNames("Button 1"))
```

Widget references returned by `gui.getWidget()` and widget list/hierarchy functions support bracket access to variables configured in the widget Inspector. Indexed writes preserve the configured type and use cached variable lookup. `setVariable()` and `setWidgetVariable()` return `False` when the variable was not previously created. If a variable name conflicts with a native widget property, use `getWidgetVariable()` and `setWidgetVariable()`.

## Interfaces and Cursor

List interfaces and activate or deactivate them in loops:

```python
from edge import gui


def hide_every_interface():
    for gui_interface in gui.getInterfaceList():
        print(gui_interface.name, gui_interface.visible)
        gui.setInterfaceVisible(gui_interface, False)


def show_hud_only():
    hud = gui.getInterface("HUD")
    if hud:
        gui.setInterfaceVisible(hud, True)
```

List widgets from one interface and inspect their exact GUI Editor type:

```python
def disable_inventory_buttons():
    for widget in gui.getWidgetList("Inventory"):
        print(widget.name, widget.type)

        if widget.type == "button":
            widget.enabled = False
```

Filters can be used without manually checking every item:

```python
buttons = gui.getWidgetList("Inventory", {
    "type": "button",
    "visibleOnly": True,
})

labels = gui.getWidgetsByType("label", "Inventory")
```

Available filters are `type`, `visibleOnly`, `enabledOnly`, `interactiveOnly`, and `rootOnly`. Omitting the interface in `getWidgetList()` returns widgets from every interface.

```python
def open_pause_menu():
    gui.addInterface("PauseMenu")
    gui.setCursorVisible(True)


def close_pause_menu():
    gui.removeInterface("PauseMenu")
    gui.setCursorVisible(False)
```

Use `gui.setInterface(ref)` when only one non-Keep interface should remain visible, and `addInterface`/`removeInterface` for overlays. Interfaces marked **Keep** in the GUI Editor are ignored by `setInterface()` and preserve their current visibility.

## Widget-Local Messages

```python
gui.sendWidgetMessage("inventory_slot_1", "refresh", {"itemId": "potion"})
```

## See Also

- [GUI API Reference](../scripting/api-gui.md)
- [Directional Pad](../editor/directional-pad.md)
- [Gesture Pad](../editor/gesture-pad.md)
- [Dynamic GUI Widgets](../scripting/api-gui-dynamic-widgets.md)
- [Python Context, Lifecycle and Functions](context-lifecycle.md)
- [Script Attachments and Isolated Functions](../scripting/script-attachments.md)
