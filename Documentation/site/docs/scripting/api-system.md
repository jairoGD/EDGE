# System API Reference

This page documents runtime system-level scripting functions available through `logic.System`.

## Quick Start

```js
function start() {
  // Slow motion example
  logic.System.setTimeScale(0.5);
}
```

## API Surface

Main namespace:

- `logic.sendMessage(...)`
- `logic.System.getCurrentScenePath()`
- `logic.System.setScene(...)`
- `logic.System.reloadScene(...)`
- `logic.System.setTimeScale(...)`
- `logic.System.getTimeScale()`
- `logic.System.getDeltaTime()`
- `logic.System.exitGame()`
- `logic.System.setDisplayMode(...)`

## 1. Runtime Messaging

### `logic.sendMessage(messageName, targetReference, content, options = {})`

Sends a logic message to scripts (`onMessage`) on target object or broadcast recipients.

Parameters:

- `targetReference`: target object reference (name, UUID, or object). Ignored when broadcasting.
- `messageName`: message identifier string.
- `content`: payload data (any type).
- `options`:
  - `broadcast`: when `true`, sends to all objects with scripts (and global logic host).
  - `sender`: optional sender object metadata for receivers.

Return:

- message payload object when API is available.
- `null` if messaging API is unavailable.

Example:

```js
logic.sendMessage('open', 'Door_A', { source: 'switch_01' });
```

Broadcast example:

```js
logic.sendMessage('alarm', null, { level: 2 }, { broadcast: true });
```

## 2. Scene Control

### `logic.System.getCurrentScenePath()`

Returns current scene path string (normalized with `/` slashes) or empty string when unavailable.

### `logic.System.setScene(scenePath, options = {})`

Loads a scene by path.

Options:

- `activateInitialCamera` (default `true`)

Return:

- Promise resolved by engine scene loading result.
- Throws error when scene path is missing or scene API is unavailable.

Example:

```js
async function goToGameOver() {
  await logic.System.setScene('scenes/game_over.scene', { activateInitialCamera: true });
}
```

### `logic.System.reloadScene(options = {})`

Reloads current scene path.

Return:

- Promise from `setScene(...)`.
- Throws error when current scene path cannot be resolved.

## 3. Time Scale and Delta Time

### `logic.System.setTimeScale(scale)`

Sets global runtime time scale.

Rules:

- Must be finite and `>= 0`.
- `0` freezes time-based updates.

Return:

- `true` on success.
- `false` when invalid or unavailable.

### `logic.System.getTimeScale()`

Returns current time scale (`number`).

### `logic.System.getDeltaTime()`

Returns current frame delta time in seconds (`number`).

Example:

```js
const dt = logic.System.getDeltaTime();
const speed = 3.0;
self.applyMovement(speed, 0, 0, false);
```

## 4. Display Mode

### `logic.System.setDisplayMode(mode)`

Requests runtime display mode change.

In the Electron preview and exported Windows player, `fullscreen` controls the
native game window. The complete canvas and GUI remain visible, and `Escape`
is still available to game input instead of closing fullscreen. Browser-only
builds use the browser Fullscreen API; browsers may reserve `Escape` for their
own fullscreen exit behavior.

Accepted modes:

- `windowed`
- `borderless`
- `fullscreen`

Invalid values are normalized to `windowed`.

Return:

- Promise resolving to object:

```js
{
  success: boolean,
  mode: 'windowed' | 'borderless' | 'fullscreen',
  reason?: string
}
```

Common failure reasons:

- `editor-mode`
- `window-unavailable`
- `fullscreen-unavailable`
- `api-unavailable`
- `display-mode-request-rejected`
- `display-mode-request-failed`

Example:

```js
const result = await logic.System.setDisplayMode('fullscreen');
if (!result.success) {
  console.warn('Display mode change failed:', result.reason);
}

// Return from fullscreen or borderless mode.
await logic.System.setDisplayMode('windowed');
```

## 5. Exit Game

### `logic.System.exitGame()`

Ends the current game session using the behavior appropriate for its runtime:

- In the editor, stops Play mode without closing the editor.
- In an exported Windows game, closes the game window.
- In a browser preview, requests that the browser close the game window.

Return:

- Promise resolving to object:

```js
{
  success: boolean,
  environment: 'editor' | 'desktop' | 'browser' | 'unavailable',
  reason?: string
}
```

Example:

```js
async function quitToDesktop() {
  const result = await logic.System.exitGame();
  if (!result.success) {
    console.warn('Could not exit the game:', result.reason);
  }
}
```

Browser security may refuse to close a regular tab that was not opened by script. The editor and exported Windows player do not have this restriction.

## 6. Related Top-Level APIs (Save/Load)

These are available on `logic` (not inside `logic.System`):

- `logic.saveGame(fileName, slot = 0)`
- `logic.loadGame(fileName, slot = 0)`

Both return Promises.

### `logic.saveGame(...)` result shape

```js
{
  ok: true,
  path: string,
  slot: number,
  fileName: string
}
```

### `logic.loadGame(...)` result shape

```js
{
  ok: true,
  path: string,
  slot: number,
  fileName: string,
  appliedGlobals: number,
  appliedObjects: number
}
```

## 7. Practical Tips

- Use `try/catch` around `setScene`, `reloadScene`, `saveGame`, and `loadGame`.
- Use `broadcast` messages for global events (alarm, pause, mission phase).
- Keep `messageName` stable and explicit (`enemy_alert`, `door_open`, `ui_show`).
- Prefer `getDeltaTime()` when writing fully custom time-driven logic.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Character API Reference](/scripting/api-character)
- [Practical Recipes](/scripting/practical-recipes)
