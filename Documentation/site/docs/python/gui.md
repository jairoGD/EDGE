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
    if gui.widgetClicked("btn_confirm", "click"):
        gui.setWidgetText("status_text", "Clicked")

    if gui.widgetClicked("btn_confirm", "hold"):
        gui.setWidgetText("status_text", "Holding")

    if gui.widgetClicked("btn_confirm", "released"):
        gui.setWidgetText("status_text", "Released")

    if gui.widgetClicked("btn_confirm", "over"):
        gui.setWidgetText("status_text", "Cursor over button")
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
        value = gui.getWidgetText("name_input")
        gui.setWidgetText("name_preview", value)
```

Event polling returns `True` only for the relevant script frame, except `over`, which represents the current hover state. It does not repeatedly report one click across multiple frames.

## Entire-Script GUI Callback

A widget-attached Python script in **Entire script** mode can define:

```python
from edge import gui


def onGUIClick(gui_event):
    widget = gui_event.widget
    gui.setWidgetText(widget, "Clicked!")
```

The callback receives the GUI event. This differs from an isolated function, which receives no arguments.

## Isolated Widget Function

Attach the script to a widget, select `confirm_purchase`, and choose `On Click`:

```python
from edge import gui, logic


def confirm_purchase():
    coins = logic.getGlobalVariable("Coins", 0)
    if coins < 10:
        gui.setWidgetText("status_text", "Not enough coins")
        return

    logic.setGlobalVariable("Coins", coins - 10)
    gui.setWidgetText("status_text", "Purchased")
```

The function runs only when the widget that owns the attachment is clicked.

## Common Widget Operations

```python
gui.setWidgetText("title", "Inventory")
gui.setWidgetVisible("inventory_panel", True)
gui.setWidgetEnabled("btn_use", False)
gui.setWidgetOpacity("overlay", 0.75)
gui.setProgressBarWidgetPercent("health_bar", 0.8)
gui.setSwitchWidgetValue("music_toggle", True)
gui.setSliderWidgetPercent("volume_slider", 0.5)
```

## Position, Size, and Generic Values

Use `setWidgetValue(ref, value_type, value)` for supported layout, transform, text, range, and selection channels. The `value_type` argument is autocomplete-enabled:

- `"position x"`, `"position y"`: local GUI-pixel offsets relative to the anchor and parent.
- `"width"`, `"height"`: local GUI-pixel size.
- `"rotation"`: clockwise degrees.
- `"scale x"`, `"scale y"`: local scale.
- `"opacity"`: normalized `0..1`.
- `"pivot x"`, `"pivot y"`: normalized `0..1`.
- `"text"`: widget text.
- `"value"`: slider/progress value.
- `"checked"`: switch state.
- `"active tab"`: zero-based tab index.
- `"active option"`: zero-based dropdown option; `-1` clears it.

```python
from edge import gui


def start():
    gui.setWidgetValue("inventory_panel", "position x", 120)
    gui.setWidgetValue("inventory_panel", "position y", 48)
    gui.setWidgetValue("inventory_panel", "width", 420)
    gui.setWidgetValue("inventory_panel", "height", 260)
    gui.setWidgetValue("inventory_panel", "rotation", 8)

    x = gui.getWidgetValue("inventory_panel", "position x")
    rect = gui.getWidgetRect("inventory_panel")
    print(x, rect.width)
```

`getWidgetRect()` uses GUI reference-viewport coordinates. `getWidgetScreenRect()` uses actual browser/window pixels.

`setWidgetValue()` does not accept arbitrary names such as `"backgroundColor"`, `"minValue"`, or `"maxValue"`. Use `setWidgetColor()`, specific range methods, or `applyDataToWidget()`.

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

When the script is attached to the widget itself, `self` and `getSelf()` read that widget's Inspector variables:

```python
from edge import self


def setAction():
    value = self.getVariable("newVar", 0)
    print(value)

    self.setVariable("newVar", value + 1)
```

The following owner methods are available:

- `self.getVariable(name, fallback)`
- `self.setVariable(name, value)`
- `self.hasVariable(name)`
- `self.getVariableNames()`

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
            gui.setWidgetEnabled(widget, False)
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

- [GUI API Reference](/scripting/api-gui)
- [Dynamic GUI Widgets](/scripting/api-gui-dynamic-widgets)
- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
