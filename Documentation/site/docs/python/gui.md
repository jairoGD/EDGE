# Python GUI and Widgets

Import and use the dedicated `gui` namespace for runtime interface work:

```python
from edge import gui
```

Widget references may be an id, `logicName`, name, or a widget object returned by `gui.getWidget()`.

## Click, Hold, and Release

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
```

Related helpers:

- `gui.widgetReleased(ref)`
- `gui.widgetHeld(ref)`
- `gui.isWidgetPressed(ref)`
- `gui.isWidgetHovered(ref)`
- `gui.isWidgetFocused(ref)`

## Generic Widget Events

`gui.widgetEvent(ref, state)` accepts:

- `click`, `hold`, `released`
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

Event polling returns `True` only for the relevant script frame. It does not repeatedly report one click across multiple frames.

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

## Widget Inspector Variables

When the script is attached to the widget itself, `object` and `getSelf()` read that widget's Inspector variables:

```python
from edge import object


def setAction():
    value = object.getVariable("newVar", 0)
    print(value)

    object.setVariable("newVar", value + 1)
```

The following owner methods are available:

- `object.getVariable(name, fallback)`
- `object.setVariable(name, value)`
- `object.hasVariable(name)`
- `object.getVariableNames()`

To access variables from a different widget, use its id, `logicName`, name, or widget reference:

```python
value = gui.getWidgetVariable("Button 1", "newVar", 0)
gui.setWidgetVariable("Button 1", "newVar", value + 1)

if gui.hasWidgetVariable("Button 1", "newVar"):
    print(gui.getWidgetVariableNames("Button 1"))
```

`setVariable()` and `setWidgetVariable()` return `False` when the variable was not previously created in the widget Inspector.

## Interfaces and Cursor

```python
def open_pause_menu():
    gui.addInterface("PauseMenu")
    gui.setCursorVisible(True)


def close_pause_menu():
    gui.removeInterface("PauseMenu")
    gui.setCursorVisible(False)
```

Use `gui.setInterface(ref)` when only one interface should remain visible, and `addInterface`/`removeInterface` for overlays.

## Widget-Local Messages

```python
gui.sendWidgetMessage("inventory_slot_1", "refresh", {"itemId": "potion"})
```

## See Also

- [GUI API Reference](/scripting/api-gui)
- [Dynamic GUI Widgets](/scripting/api-gui-dynamic-widgets)
- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
