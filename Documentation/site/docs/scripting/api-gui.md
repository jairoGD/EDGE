# GUI API Reference

Use the `gui` namespace for all runtime interface and widget work. Widget references can be an `id`, `logicName`, `name`, or the object returned by `gui.getWidget()`.

```js
function update() {
  if (gui.widgetClicked('btn_pause')) {
    gui.addInterface('PauseMenu');
  }
}
```

## Widget Events

The event methods are polling helpers, intended for `update()`. They are true only in the script frame where the event occurred, matching `Input.pressed()` behavior. Use a stable `logicName` for widgets controlled by code.

### `gui.widgetClicked(ref, state = 'click')`

Returns `true` when the widget emits `state`. The default is `click`, so this remains the usual button/switch/slider activation check.

```js
if (gui.widgetClicked('btn_confirm')) console.log('clicked');
if (gui.widgetClicked('btn_confirm', 'hold')) console.log('holding');
if (gui.widgetClicked('btn_confirm', 'released')) console.log('released');
```

### `gui.widgetReleased(ref)`

Returns `true` in the frame where an active pointer press is released.

### `gui.widgetHeld(ref)`

Returns `true` while a held widget emits its continuous hold event.

### `gui.isWidgetPressed(ref)` / `gui.isWidgetHovered(ref)` / `gui.isWidgetFocused(ref)`

Return the current state of the widget. `isWidgetPressed()` is available for button widgets; hover and focus are useful for visual/state-driven interface behavior.

### `gui.widgetEvent(ref, state)`

Generic version for the same event states accepted by `widgetClicked`:

- `click`, `hold`, `released`
- `focus`, `blur`, `input`, `change`
- `submit`, `cancel`
- `focus-changed`, `navigate`
- `widget-created`, `widget-destroyed`

```js
if (gui.widgetEvent('btn_confirm', 'submit')) {
  gui.setWidgetText('status', 'Confirmed');
}
```

### `gui.getLastWidgetEvent(ref?)`

Returns the latest event in the current script frame, including `state`, `logicName`, `action`, and `widget`; returns `null` when there is no event.

For immediate callback handling, an entire JavaScript script can implement `onGUIClick(guiEvent)`. A widget attachment can also select one isolated function with execution mode `On Click`. Polling with `gui.widgetClicked()` is preferable when the decision belongs in `update()`.

## Core Widget Methods

- `gui.getWidget(ref)`, `gui.getWidgetParent(ref)`, `gui.getWidgetChildList(ref)` and the child/index helpers inspect the hierarchy.
- `gui.getWidgetVariable(ref, name, fallback)`, `setWidgetVariable(...)`, `hasWidgetVariable(...)`, and `getWidgetVariableNames(...)` access variables configured in the widget Inspector.
- `gui.setWidgetText(ref, text)` / `gui.getWidgetText(ref)` manage text.
- `gui.setWidgetValue(ref, valueType, value)` / `gui.getWidgetValue(ref, valueType)` manage generic values such as `position x`, `width`, `opacity`, `value`, `checked`, `active tab`, and `active option`.
- `gui.setWidgetStyleState(ref, state)` provides visual-state suggestions: `normal`, `over`, `click`, `idle`, `on`, and `off`.
- `gui.setWidgetVisible(ref, visible)`, `gui.setWidgetEnabled(ref, enabled)`, and `gui.setWidgetInteractive(ref, interactive)` control interaction.
- `gui.setWidgetData(ref, key, value)`, `gui.getWidgetData(...)`, and `gui.clearWidgetData(...)` keep widget-local runtime data.
- `gui.setWidgetColor(ref, field, color)`, `gui.setWidgetOpacity(ref, opacity)`, `gui.setWidgetClass(ref, className)`, and `gui.animateWidget(ref, options)` control presentation.

## Specific Widgets

- Switch: `gui.getSwitchWidgetValue(ref)` / `gui.setSwitchWidgetValue(ref, checked)`.
- Slider: `gui.getSliderWidgetPercent(ref)` / `gui.setSliderWidgetPercent(ref, percent)` using `0..1`.
- Progress bar: `gui.getProgressBarWidgetPercent(ref)`, `gui.setProgressBarWidgetPercent(ref, percent)`, `gui.setProgressBarWidgetMin(...)`, and `gui.setProgressBarWidgetMax(...)`.
- Sprite: `gui.setSpriteWidgetTexture(ref, texturePath)`, `gui.setSpriteWidgetAnimation(...)`, frame/FPS/loop/flip controls, and playback controls.
- Grid and virtual grid: child helpers, `gui.setGridLayoutSettings(...)`, `gui.setVirtualGridItemCount(...)`, `gui.scrollVirtualGrid(...)`, and visible-range/rect queries.

## Creation, Layout, and Focus

- Create/destroy: `gui.createWidget(options)`, `gui.createWidgetFromTemplate(...)`, `gui.cloneWidget(...)`, `gui.destroyWidget(ref)`, and `gui.clearWidgetChildren(ref)`.
- Hierarchy/layout: `gui.setWidgetParent(...)`, sibling-index methods, `gui.refreshWidgetLayout(...)`, rectangle helpers, and scrolling methods.
- Focus/navigation: `gui.setFocusedWidget(...)`, `gui.moveGuiFocus(...)`, `gui.setFocusNavigation(...)`, `gui.activateFocusedWidget(...)`, and input/UI context methods.

## Interfaces and Cursor

- `gui.setInterface(ref)` shows only one interface.
- `gui.addInterface(ref)` and `gui.removeInterface(ref)` manage overlays.
- `gui.setCursorVisible(visible)`, `gui.setCursor(texturePath)`, `gui.setMousePosition(x, y)`, and `gui.getMousePosition()` control the runtime cursor.
- `gui.sendWidgetMessage(widget, messageName, content?, options?)` sends a message only to scripts attached to a widget.

`logic` still contains the underlying methods, but new scripts should use `gui` so UI code remains grouped and easy to discover.

## Widget Inspector Variables

Inside a script attached to the widget itself, the script owner exposes the same variable helpers as a GameObject:

```js
function showPrice() {
  const price = getSelf().getVariable('Price', 0);
  getSelf().setVariable('Price', price + 1);
}
```

From another object or widget, use the explicit GUI API:

```js
const price = gui.getWidgetVariable('shop_button', 'Price', 0);
gui.setWidgetVariable('shop_button', 'Price', price + 1);
```

Setters only update variables already defined in the widget Inspector and preserve the configured variable type.

For Python syntax and widget examples, see [Python: GUI and Widgets](/python/gui).
