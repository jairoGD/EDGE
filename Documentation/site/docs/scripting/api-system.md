# System API Reference

This page documents runtime system-level scripting functions available through `EDGE.System`.

## Quick Start

```js
function start() {
  // Slow motion example
  EDGE.System.setTimeScale(0.5);
}
```

## API Surface

Main namespace:

- `EDGE.System.sendMessage(...)`
- `EDGE.System.getCurrentScenePath()`
- `EDGE.System.setScene(...)`
- `EDGE.System.reloadScene(...)`
- `EDGE.System.setTimeScale(...)`
- `EDGE.System.getTimeScale()`
- `EDGE.System.getDeltaTime()`
- `EDGE.System.setDisplayMode(...)`

## 1. Runtime Messaging

### `EDGE.System.sendMessage(targetReference, messageName, content, options = {})`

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
EDGE.System.sendMessage('Door_A', 'open', { source: 'switch_01' });
```

Broadcast example:

```js
EDGE.System.sendMessage(null, 'alarm', { level: 2 }, { broadcast: true });
```

## 2. Scene Control

### `EDGE.System.getCurrentScenePath()`

Returns current scene path string (normalized with `/` slashes) or empty string when unavailable.

### `EDGE.System.setScene(scenePath, options = {})`

Loads a scene by path.

Options:

- `activateInitialCamera` (default `true`)

Return:

- Promise resolved by engine scene loading result.
- Throws error when scene path is missing or scene API is unavailable.

Example:

```js
async function goToGameOver() {
  await EDGE.System.setScene('scenes/game_over.scene', { activateInitialCamera: true });
}
```

### `EDGE.System.reloadScene(options = {})`

Reloads current scene path.

Return:

- Promise from `setScene(...)`.
- Throws error when current scene path cannot be resolved.

## 3. Time Scale and Delta Time

### `EDGE.System.setTimeScale(scale)`

Sets global runtime time scale.

Rules:

- Must be finite and `>= 0`.
- `0` freezes time-based updates.

Return:

- `true` on success.
- `false` when invalid or unavailable.

### `EDGE.System.getTimeScale()`

Returns current time scale (`number`).

### `EDGE.System.getDeltaTime()`

Returns current frame delta time in seconds (`number`).

Example:

```js
const dt = EDGE.System.getDeltaTime();
const speed = 3.0;
EDGE.move(gameObject, speed, 0, 0, false);
```

## 4. Display Mode

### `EDGE.System.setDisplayMode(mode)`

Requests runtime display mode change.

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

Example:

```js
const result = await EDGE.System.setDisplayMode('fullscreen');
if (!result.success) {
  console.warn('Display mode change failed:', result.reason);
}
```

## 5. Related Top-Level APIs (Save/Load)

These are available on `EDGE` (not inside `EDGE.System`):

- `EDGE.saveGame(fileName, slot = 0)`
- `EDGE.loadGame(fileName, slot = 0)`

Both return Promises.

### `EDGE.saveGame(...)` result shape

```js
{
  ok: true,
  path: string,
  slot: number,
  fileName: string
}
```

### `EDGE.loadGame(...)` result shape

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

## 6. Practical Tips

- Use `try/catch` around `setScene`, `reloadScene`, `saveGame`, and `loadGame`.
- Use `broadcast` messages for global events (alarm, pause, mission phase).
- Keep `messageName` stable and explicit (`enemy_alert`, `door_open`, `ui_show`).
- Prefer `getDeltaTime()` when writing fully custom time-driven logic.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Character API Reference](/scripting/api-character)
- [Practical Recipes](/scripting/practical-recipes)
