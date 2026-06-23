# GUI API Reference

This page documents runtime GUI scripting through `EDGE` APIs.

## Quick Start

```js
function updateHUD(hp, maxHp) {
  const percent = maxHp > 0 ? hp / maxHp : 0;
  EDGE.setProgressBarWidgetPercent('hud_health_bar', percent);
  EDGE.setWidgetText('hud_health_text', `${Math.max(0, Math.floor(hp))}`);
}
```

## Widget References

Most GUI methods accept `ref` as:

- widget `id`
- widget `logicName`
- widget `name`
- widget ref object returned by `EDGE.getWidget(...)`

Resolution is flexible and supports common runtime lookup patterns.

## 1. Generic Widget Access

### `EDGE.getWidget(ref)`

Returns a normalized widget reference object (or `null`).

Useful fields include:

- `id`, `logicName`, `type`, `name`
- `text`, `value`, `checked`
- `activeTabIndex`, `activeTabName`
- `activeOptionIndex`, `activeOptionName`

### `EDGE.setWidgetText(ref, text)`

Sets widget text.

### `EDGE.getWidgetText(ref)`

Gets widget text (`string`).

## 2. Generic Value API

### `EDGE.getWidgetValue(ref, valueType)`
### `EDGE.setWidgetValue(ref, valueType, value)`

Supported `valueType` tokens:

- `position x`
- `position y`
- `width`
- `height`
- `rotation`
- `scale x`
- `scale y`
- `opacity`
- `pivot x`
- `pivot y`
- `text`
- `value`
- `checked`
- `active tab`
- `active option`

Notes:

- Tokens are normalized internally, so case/spacing variations are tolerated.
- Some setters are queued when widget is not ready yet, so they may return `true` before visual application.

## 3. Visibility and Interaction

### `EDGE.setWidgetVisible(ref, visible)`

Shows/hides a widget.

### `EDGE.setWidgetEnabled(ref, enabled)`

Enables/disables interaction.

## 4. Switch Widgets

### `EDGE.getSwitchWidgetValue(ref)`

Returns `boolean`.

### `EDGE.setSwitchWidgetValue(ref, checked)`

Sets switch checked state.

## 5. Slider Widgets

### `EDGE.getSliderWidgetPercent(ref)`

Returns normalized percent `0..1`.

### `EDGE.setSliderWidgetPercent(ref, percent)`

Sets slider by percent `0..1` (clamped and snapped by slider step when configured).

## 6. Grid Layout Widgets

### `EDGE.getGridLayoutWidgetChildCount(ref)`

Returns visible child count.

### `EDGE.getGridLayoutWidgetChildByIndex(ref, index)`

Returns child widget ref or `null`.

### `EDGE.getGridLayoutWidgetChildByName(ref, name)`

Returns child widget ref by `id/logicName/name` match or `null`.

## 7. Progress Bar Widgets

### `EDGE.getProgressBarWidgetPercent(ref)`

Returns normalized percent `0..1`.

### `EDGE.setProgressBarWidgetPercent(ref, percent)`

Sets progress by percent `0..1` (clamped, step-aware).

### `EDGE.getProgressBarWidgetFillEnd(ref)`

Returns fill endpoint in GUI container coordinates:

```js
{ x: number, y: number }
```

### `EDGE.setProgressBarWidgetMin(ref, minValue)`
### `EDGE.setProgressBarWidgetMax(ref, maxValue)`

Adjust range safely (engine auto-fixes invalid min/max ordering).

## 8. Sprite Widgets (GUI Sprite Animations)

### `EDGE.setSpriteWidgetTexture(ref, texturePath)`

Swaps the sprite widget texture at runtime (uses your `textures/` assets).

### `EDGE.setSpriteWidgetAnimation(ref, animationName)`

Sets active animation and starts playback.

### `EDGE.setSpriteWidgetFrameRange(ref, animationName, startFrame, endFrame)`

Sets animation frame range.

### `EDGE.setSpriteWidgetAnimationFps(ref, animationName, fps)`

Sets animation FPS (`>= 0.1` effective minimum).

### `EDGE.setSpriteWidgetLoop(ref, animationName, loop)`

Sets animation loop mode.

### `EDGE.setSpriteWidgetFlip(ref, flipX, flipY)`

Flips sprite widget rendering.

### `EDGE.getSpriteWidgetCurrentFrame(ref, animationName)`

Returns current frame (`number`).

### `EDGE.setSpriteWidgetFrame(ref, frame, options = {})`

Sets explicit frame (manual frame control).

Useful options:

- `animationRef`
- `pause`
- `resetElapsed`

### `EDGE.stopSpriteWidgetAnimation(ref, animationName)`

Stops animation and resets to start frame.

### `EDGE.setSpriteWidgetPlayback(ref, isPlaying, options = {})`

Pauses/resumes sprite widget animation.

Useful options:

- `animationRef`
- `restart`
- `resetToStart`

## 9. Interface-Level Control

### `EDGE.setInterface(ref)`

Shows only this interface (hides others).

### `EDGE.addInterface(ref)`

Shows interface without hiding others.

### `EDGE.removeInterface(ref)`

Hides interface.

## 10. Cursor and Mouse Helpers

### `EDGE.setCursorVisible(visible)`

Shows/hides runtime cursor.

### `EDGE.setCursor(texturePath)`

Sets cursor texture path. Empty path resets to default cursor image.

### `EDGE.setMousePosition(x, y)`

Sets cursor/mouse position (clamped to canvas bounds when GUI manager is active).

### `EDGE.getMousePosition()`

Returns:

```js
{ x: number, y: number }
```

## 11. Practical Tips

- Prefer stable `logicName` for runtime-controlled widgets.
- Use one logic flow per important widget to avoid conflicting writes.
- For sliders/progress bars, work in `0..1` percent space for simple gameplay math.
- Use `setInterface` for full screen changes (HUD -> Pause), and `add/removeInterface` for overlays.
- If you attach logic directly to a widget, GUI nodes can use that widget as context when no explicit target is provided.
- In `.js` scripts, `onGUIClick(guiEvent)` handles click callbacks; for extended GUI event states (`hold`, `focus`, `input`, `change`, etc.), use logic-node event flow (`ON GUI CLICK` node).

## See Also

- [GUI Runtime Integration](/editor/gui-runtime-integration)
- [Sprite / 2D Animation API](/scripting/api-sprite)
- [Practical Recipes](/scripting/practical-recipes)
