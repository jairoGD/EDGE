# System API Reference

Use `edge.System` in JavaScript. In Python, use `import edge` to access `edge.System`, or `from edge import System` to access `System` directly. Existing scripts can also use `logic.System`.

## Quick Start

```js
function start() {
  // Slow motion example
  edge.System.setTimeScale(0.5);
}
```

## API Surface

Main namespace:

- `logic.sendMessage(...)`
- `logic.loadDialogue(...)`
- `logic.loadDatabase(...)`
- `logic.loadPrefab(...)`
- `logic.callScriptFunction(...)`
- `logic.System.getCurrentScenePath()`
- `logic.System.setScene(...)`
- `logic.System.reloadScene(...)`
- `logic.System.setPostProcessFilterEnabled(...)`
- `logic.System.enablePostProcessFilter(...)`
- `logic.System.disablePostProcessFilter(...)`
- `logic.System.setTimeScale(...)`
- `logic.System.getTimeScale()`
- `logic.System.getDeltaTime()`
- `logic.System.exitGame()`
- `logic.System.setDisplayMode(...)`
- `edge.System.zoom(factor)`
- `edge.System.centerOn(x, y)`

## 2D Gameplay Framing

The viewport frames the scene and its background together. The zoom and center carry over when the active camera changes and reset when loading a scene or starting a new Play session.

- `zoom(1)` shows the original frame. Values above `1` crop into it. Values below `1` show the full frame centered with black padding. Positive factors are clamped to `0.01` through `100`.
- `centerOn(x, y)` takes a normalized point in the original camera frame. `(0, 0)` is the top-left corner and `(1, 1)` is the bottom-right. The viewport stops panning at the original frame boundary.

Use an object's normalized position to follow it.

```js
function start() {
  edge.System.zoom(1.5);
}

function update() {
  const point = logic.getNormalizedScreenPosition('Player');
  if (point) edge.System.centerOn(point.x, point.y);
}
```

```python
from edge import System, logic

def start():
    System.zoom(1.5)

def update():
    point = logic.getNormalizedScreenPosition("Player")
    if point is not None:
        System.centerOn(point.x, point.y)
```

In a Logic graph, use **Game > Set Viewport Framing** to set zoom and center or follow a scene object automatically.

## 1. Runtime Messaging

### `logic.sendMessage(messageName, content?, target?)`

Sends a message through the shared script and Logic Node bus.

Parameters:

- `messageName`: message identifier string.
- `content`: optional payload data (any type).
- `target`: optional target object reference, name, UUID, or list. Omit it to broadcast.
Return:

- `success`: whether the message entered the bus.
- `count` and `payloads`: delivery information.
- `broadcast`: whether the target was omitted.

Example:

```js
logic.sendMessage('open', { source: 'switch_01' }, 'Door_A');
```

Broadcast example:

```js
logic.sendMessage('alarm', { level: 2 });
```

### `logic.receiveMessage(messageName, content?, sender?)`

Polls the message queue of the currently running Python or JavaScript script.
It consumes one matching message and returns `true`; otherwise it returns `false`.
The content and sender filters are optional, so omitting the sender accepts the
message regardless of which object sent it.

```python
def update():
    if logic.receiveMessage("startDialog"):
        state.change("WAIT")

    if logic.receiveMessage("damage", 10, "Enemy"):
        print("Enemy dealt exactly 10 damage")
```

JavaScript uses the same positional call:

```js
function update() {
  if (logic.receiveMessage('startDialog')) {
    state.change('WAIT');
  }
}
```

After a successful `receiveMessage()`, call `logic.getReceivedMessageContent()`
to read that message's payload. The value belongs to the currently running
script and changes when that script consumes another message.

```python
if logic.receiveMessage("notification"):
    text = logic.getReceivedMessageContent()
```

Send Message and Receive Message Logic Nodes use this same bus. A message sent
by either scripting language can activate a Logic Node, and a message sent by a
Logic Node can be polled from Python or JavaScript.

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

### Post-process filter control

Post-process filters use the zero-based `#` index shown beside each filter in the Scene Inspector. The first filter is `#0`, the second is `#1`, and so on.

- `logic.System.enablePostProcessFilter(index)` enables a filter.
- `logic.System.disablePostProcessFilter(index)` disables a filter.
- `logic.System.setPostProcessFilterEnabled(index, enabled)` sets either state from a boolean.

All three methods return `true` when the filter exists. If the index is invalid or no filter was created at that position, they safely do nothing and return `false`. Removing a filter shifts the indexes of every filter below it.

```js
// Enable the first filter and disable the second.
logic.System.enablePostProcessFilter(0);
logic.System.disablePostProcessFilter(1);

// Equivalent dynamic form.
logic.System.setPostProcessFilterEnabled(1, shouldUseMosaic);
```

```python
# Python uses the same indexes shown in the Inspector.
logic.System.enablePostProcessFilter(0)
logic.System.disablePostProcessFilter(1)
```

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

- `logic.saveGame(fileName = 'savegame', slot = 0, location = 'auto', directory = '')`
- `logic.loadGame(fileName = 'savegame', slot = 0, location = 'auto', directory = '')`

Both return Promises. `loadGame()` must receive the same file name, slot, location, and custom directory used by `saveGame()`.

### What is saved

Only variables marked with the Inspector's diskette toggle (`saveEnabled`) are written:

- Game Controller global variables.
- Object variables.
- GUI widget variables.
- Runtime globals created by scripts and explicitly marked as savable.

```js
// Create an explicitly typed savable variable in a script.
logic.createGlobalVariable('PlayerData', { level: 1 }, 'Dictionary', true);

// Or mark a variable that was created through globalvar assignment.
logic.globalvar['Checkpoint'] = 2;
logic.setGlobalVariableSaveEnabled('Checkpoint', true);
```

Ordinary JavaScript/Python module variables and attachment `State` are not serialized automatically. Put data that must survive a restart in a savable global or Inspector variable.

### Save locations

| `location` | Destination |
| --- | --- |
| `'auto'` | Project `saves` folder in editor Play mode, user data in a Windows build, and browser storage in a web build. |
| `'user'` | Per-user game folder on desktop. Falls back to browser storage on web. Recommended for released games. |
| `'executable'` | The exact folder containing the exported executable on desktop. In a web export, it automatically uses browser storage because web pages cannot access an executable folder. |
| `'project'` | `<project>/saves`. Useful while developing and inspecting save files. |
| `'browser'` | Browser `localStorage`, isolated by game, file name, and slot. |
| `'custom'` | The `directory` supplied as the fourth argument. Desktop/editor filesystem only. |

The generated name is `<fileName>_<slot>.save`. For example, `saveGame('profile', 2)` writes `profile_2.save` when using a file backend.

```js
// Recommended default: automatic destination for the current runtime.
await logic.saveGame('profile', 0);
await logic.loadGame('profile', 0);

// Save directly beside the exported .exe.
await logic.saveGame('profile', 0, 'executable');
await logic.loadGame('profile', 0, 'executable');

// Choose an explicit directory.
await logic.saveGame('profile', 0, 'custom', 'D:/My Game Saves');
await logic.loadGame('profile', 0, 'custom', 'D:/My Game Saves');
```

Saving beside an executable may fail when the game is installed in a protected directory such as `Program Files`. Use `'user'` for normal releases.

The same `'executable'` calls also work in a web export. Since a web page has no executable folder and browsers do not permit arbitrary filesystem access, EDGE transparently stores that save in the current website's persistent `localStorage`. The matching `loadGame(..., 'executable')` resolves to the same browser save.

After loading, EDGE reapplies all GUI Variable Bindings once. Restored widget, object, and global variables therefore immediately update bound values such as Texture Layer opacity, sprite frame, widget visibility, text, and other appearance properties.

### `logic.saveGame(...)` result shape

```js
{
  ok: true,
  path: string,
  backend: 'native' | 'file-server' | 'browser',
  location: string,
  slot: number,
  fileName: string,
  savedGlobals: number,
  savedObjects: number,
  savedWidgets: number
}
```

### `logic.loadGame(...)` result shape

```js
{
  ok: true,
  path: string,
  backend: 'native' | 'file-server' | 'browser',
  location: string,
  slot: number,
  fileName: string,
  appliedGlobals: number,
  appliedObjects: number,
  appliedWidgets: number,
  appliedBindings: number
}
```

Python uses the same ordered parameters:

```python
await logic.saveGame("profile", 0, "executable")
await logic.loadGame("profile", 0, "executable")

await logic.saveGame("profile", 0, "custom", r"D:\My Game Saves")
await logic.loadGame("profile", 0, "custom", r"D:\My Game Saves")
```

## 7. Database, Dialogue and Script Functions

### `logic.loadDatabase(databasePath, forceReload=False)`

Loads an EDGE `.db` asset and returns its rows as normal dictionaries and lists.
The path is relative to the project's `others` folder, so neither `others/` nor
the `.db` extension is required. Subfolders are supported. The optional second
positional argument bypasses the asset cache when set to `True`.

Rows are mutable in memory. Fields created with the Database Editor's `Format`
type are returned as ordinary nested dictionaries; they need no internal getter
or additional load call. Runtime mutations do not rewrite the `.db` asset.

```python
async def load_items():
    items = await logic.loadDatabase("item_db")
    first_item = items[0]

    fresh_items = await logic.loadDatabase("databases/item_db", True)
```

See [Database Editor](../editor/database-editor.md) for every supported field type,
fallback behavior, the complete `Format` workflow, and Python read/write examples.

### `logic.loadDialogue(dialoguePath)`

Loads and validates an EDGE `.dialogue` asset. The path is always relative to
the project's `others` folder, including its subfolders. In Python, the result
is already converted to normal dictionaries and lists; scripts do not need to
read files, parse JSON, or access browser internals.

```python
async def open_intro():
    dialogue = await logic.loadDialogue("intro.dialogue")
    first_sheet = dialogue["sheets"][0]
```

For `others/npcs/merchant.dialogue`, use `"npcs/merchant.dialogue"`.

### `logic.loadPrefab(prefabPath, forceReload=False)`

Preloads a `.prefab` and its runtime dependencies before it is spawned. The
path is relative to the project's `prefabs` folder, so both the folder prefix
and `.prefab` extension are optional. It returns `True` when loading succeeds.

```python
async def drop_item():
    if await logic.loadPrefab("physical_item"):
        item = logic.spawnPrefab("physical_item", {"atObject": self})
```

### `logic.callScriptFunction(scriptPath, functionName, target=None, *arguments)`

Calls a top-level function from a project JavaScript or Python script. Parameters
are positional. Pass `None` as the target for a global script, or pass an object
when calling a script in that object's context.

```python
# quests.py: def start_quest(quest_id, reward): ...
await logic.callScriptFunction(
    "quests.py",
    "start_quest",
    None,
    "intro",
    100,
)
```

```js
await logic.callScriptFunction('quests.js', 'startQuest', null, 'intro', 100);
```

The engine reuses a loaded script instance. If the script is not attached or
global, it is initialized once and cached for subsequent calls.

## 8. Practical Tips

- Use `try/catch` around `setScene`, `reloadScene`, `saveGame`, and `loadGame`.
- Use `broadcast` messages for global events (alarm, pause, mission phase).
- Keep `messageName` stable and explicit (`enemy_alert`, `door_open`, `ui_show`).
- Prefer `getDeltaTime()` when writing fully custom time-driven logic.

## See Also

- [GameObject API Reference](api-gameobject.md)
- [Character API Reference](api-character.md)
- [Practical Recipes](practical-recipes.md)
