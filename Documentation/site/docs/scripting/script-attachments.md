# Script Attachments and Isolated Functions

Objects and GUI widgets can attach `.js`, `.py`, and `.logic` assets from their Logic tab. JavaScript and Python attachments can run the complete script or one selected top-level function.

## Entire Script

Leave the function picker on **Entire script** to use the normal lifecycle and event hooks:

```js
function start() {
  State.health = 100;
}

function update() {
  // Runs every frame.
}

function onMessage(payload) {
  // Runs when this script receives a message.
}
```

This mode preserves `start`, `update`, `fixedUpdate`, GUI callbacks, messages, collisions, and triggers.

## Isolated Function

Choose a function in the second picker and then choose when it runs:

| Attachment | Execution modes |
| --- | --- |
| Scene object | `Start`, `Update` |
| GUI widget | `Start`, `Update`, `On Click` |

Only top-level function declarations and top-level function/arrow assignments appear in the JavaScript picker. Python supports top-level `def` and `async def` declarations.

```js
function initializeEnemy() {
  const self = getSelf();
  self.setVariable('Health', 100);
  self.playAction('enemy_idle', 1, true, 'Instant');
}

function followPlayer() {
  const self = getSelf();
  const player = logic.getObject('Player');
  if (!player) return;
  self.lookAt2D(player, { front: '-Z Axis', turnSpeed: 240 });
}
```

The selected function is called without arguments. Use the injected script context instead of expecting callback parameters.

## Getting the Attachment Owner

JavaScript provides three practical forms:

```js
const a = gameObject;
const b = owner;
const c = getSelf();
```

`getSelf()` is recommended in reusable isolated functions because it clearly means “the object or widget host that owns this attachment.” `logic.getSelf()` is also available.

Python normally uses `object` or `getSelf()`; see [Python Context, Lifecycle and Functions](/python/context-lifecycle).

## Widget On Click

For a widget attachment, select a function and choose `On Click`:

```js
function confirmPurchase() {
  gui.setWidgetText('status_text', 'Purchased');
  logic.setGlobalVariable('Coins', logic.getGlobalVariable('Coins', 0) - 10);
}
```

The function runs only for the widget that owns that attachment. For click/hold/release polling in `update()`, use `gui.widgetClicked(...)` instead.

## Important Behavior

- Selecting a function disables full-script lifecycle dispatch for that attachment.
- `Start` runs once; `Update` runs every frame; widget `On Click` runs on that widget's click.
- The selected function receives no positional arguments.
- `State` remains persistent for the attachment.
- The owner context is restored correctly when different objects execute the same script asset.
- Clear the function picker to return to **Entire script** mode.

## See Also

- [Lifecycle and Events](/scripting/events-lifecycle)
- [JavaScript Scripting Overview](/scripting/logic-api)
- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
- [GUI API Reference](/scripting/api-gui)
