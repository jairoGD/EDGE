# GameObjects and Components

A GameObject is the main building block of your scene.

Each GameObject can contain transform, visuals, scripts, physics, tags, variables, and children.

## Object Types Available in EDGE

- `GameObject` (generic scene object)
- `SpriteObj` (layered 2D sprite on a plane)
- `Empty` (transform/organization helper)
- `Camera`
- `DirectionalLight`
- `PointLight`
- `SpotLight`
- `ParticleEmitter`
- `Speaker`
- `PrefabActor` (prefab proxy/instance root)

## Transform and Hierarchy

- Position, rotation, and scale are local to parent.
- Child objects inherit parent transforms.
- Use parent/child structure to move groups together and keep scenes organized.

## Visual Setup

- `meshPath` defines which model is used.
- `materialSlots[]` defines per-slot materials for the model.
- You can use multiple material slots on one object.

### Sprite object

Create a **Sprite object** from the Add menu. It starts as a plane with the built-in lit Standard material. Its **Render** tab contains an unlimited animation list. Select an animation to add sprite sheet layers, set the shared row and column count, choose 1, 2, 4, or 8 directions, and enter a start and end frame for each direction. Frames are numbered from 1, left to right and then top to bottom. Every layer in one animation uses the same grid and frame ranges. Use **Frames / sec**, **Speed**, and **Loop** to control playback. Speed multiplies the frame rate: 1 is normal, 2 is twice as fast, 0 pauses, and negative values play backward. The first layer is at the back; later layers appear in front.

The optional **Material** field accepts an existing `.mat` asset. Each visible layer gets a copy of that material with its own sprite sheet as the color map, so standard lit materials can react to scene lighting. Sprite sheets should have transparency where the layer is empty.
Sprite shadows use the sheet's alpha channel to cut the shadow to the visible silhouette, including the current animation frame.

Sprite sheets are selected from the **Textures** category. In the editor, select an animation to show it in the 3D View, click the direction button beside a **Frame ranges** row, and use **Preview** to play or pause it. This preview does not run gameplay scripts or physics simulation.

Each animation also has a **Flip** checkbox. When enabled, horizontal movement toward negative world X mirrors every visible sprite layer; movement toward positive world X restores its original orientation. Vertical movement leaves the facing unchanged, and stopping keeps the last facing. The object and its collider do not rotate. The sprite sheet should face right in its original orientation. Flip is stored separately for each animation.

JavaScript:

```js
self.play('walk');
self.setDirection(1); // zero-based direction index
self.animation['walk'].speed = 1.5;
self.animation['walk'].layer['Sword'] = false;
self.animation['walk'].layer[1] = true;
self.animation['walk'].visible = false; // hide the current animation
```

Python:

```python
self.play('walk')
self.setDirection(1)
self.animation['walk'].speed = 1.5
self.animation['walk'].speed = -1.0  # Reverse playback.
self.animation['walk'].layer['Sword'] = False
self.animation['walk'].layer[1] = True
```

Only one animation is displayed at a time. Setting an animation's `visible` property to `True` selects it; setting the active animation to `False` hides it. `play(name, restart=True)` restarts playback. Layer indexes start at 0.

For the complete Python API and more examples, see [Sprite object: Python API](/python/sprite-object).

## Scripts, Tags, and Variables

- Scripts: attach gameplay behavior files.
- Tags: simple labels for filtering/targeting logic.
- Variables (`vars`): per-object runtime data (including save/debug flags).

## Variables in EDGE (Important)

Variables are one of the core systems in EDGE.
They are used by logic graphs, scripts, save/load, and debug output.

### Variable Scopes

EDGE has 2 variable scopes:

- **Object Variables**: live inside each GameObject (`vars` in that object).
- **Global Variables**: configured in **Game Controller > Global Variables** and shared project-wide.

Use object variables for per-entity state (for example enemy HP).
Use global variables for cross-scene state (for example coins, unlocked level, difficulty).

### Where You Edit Object Variables

1. Select a GameObject in the scene.
2. Open the Inspector.
3. Go to **Variables**.
4. Add/edit entries using `name`, `type`, `value`, `saveEnabled`, and `debugEnabled`.

### Supported Types and How EDGE Stores Them

| Type | Stored as | Typical use |
| --- | --- | --- |
| `Float` | Number | Speeds, timers, blend values |
| `Int` | Number | Counters, score, ammo |
| `String` | Text | IDs, labels, state names |
| `Boolean` | true/false | Flags like `isDead`, `canShoot` |
| `Vector2` | `{ x, y }` | 2D directions, UI offsets |
| `Vector3` | `{ x, y, z }` | 3D directions, cached positions |
| `Object` | `{ uuid, name }` | Reference to another GameObject |
| `Prefab` | Relative prefab path string | Prefab references for spawning |
| `Array` | Array | Lists/batches of values |

EDGE-specific notes:

- `Object` type is stored as reference data (`uuid`, `name`), not the full object.
- `Prefab` expects a prefab asset path (normally from the `prefabs` folder).
- `Int` is treated as numeric data by runtime normalization (not strict integer-only math).

### Save and Load Behavior

Only variables with **`saveEnabled = true`** are included in Save Game payload.

What gets saved:

- Global variables with `saveEnabled = true`.
- Object variables with `saveEnabled = true`.
- GUI widget variables with `saveEnabled = true`.
- Global variables created in scripts and marked through `createGlobalVariable(..., saveEnabled=True)` or `setGlobalVariableSaveEnabled(...)`.

How load works:

- Global saved vars are applied back to global variable storage.
- Object saved vars are matched by object `uuid` first, then by object name fallback.
- Widget variables are matched by interface/widget ids first, then by their names and indexes.
- If a saved variable does not exist anymore on target, EDGE can recreate it when loading.
- `Prefab` variable entries are preloaded on load to avoid missing prefab references at restore time.

Practical rule:

- Enable `saveEnabled` only for state you truly want to persist between sessions.

### Debug Behavior

If **`debugEnabled = true`**, the variable appears in in-game Debug Info.

Debug view includes:

- Owner (`Global` or object name)
- Variable name
- Formatted value

This is useful for validating gameplay state live without opening scene files.

### Runtime Normalization Rules

When scenes and game data are loaded, EDGE normalizes variable values by type:

- `Vector2` / `Vector3`: missing fields become `0`.
- `Boolean`: coerced to boolean.
- `Array`: guaranteed to be an array.
- `Object`: coerced to `{ uuid, name }` or `null`.
- `Prefab`: normalized to path string.
- Numeric types: coerced to number.

This helps recover from partial or older data formats.

### Recommended Naming Convention

- Use clear names: `health`, `maxHealth`, `patrolSpeed`, `spawnPrefabPath`.
- Keep names consistent across prefabs of the same family.
- Avoid duplicate variable names on the same object.
- Prefix globals when helpful: `g_playerCoins`, `g_currentLevel`.

### Common Mistakes to Avoid

- Using global variables for per-object state.
- Forgetting `saveEnabled` and expecting persistence.
- Forgetting `debugEnabled` and wondering why variable is missing in debug panel.
- Treating `Object` variable as a hard pointer forever (target can be renamed/deleted).
- Using absolute filesystem paths in `Prefab` variables instead of project-relative references.

## Physics on GameObjects

Physics type options:

- `NONE`
- `STATIC`
- `DYNAMIC`
- `CHARACTER`
- `TRIGGER`

Collider types:

- `BOX`
- `SPHERE`
- `CAPSULE`
- `CYLINDER`
- `CONVEX`
- `MESH` (concave, usually static use)

## Best Practices

1. Give objects stable, clear names.
2. Keep hierarchy clean (containers for structure, children for details).
3. Use `Empty` for pivots and grouping.
4. Use Prefabs for repeated structures.
5. Keep one gameplay responsibility per object whenever possible.

## See Also

- [Engine: Scene Settings](/engine/scene-settings)
- [Engine: Lights](/engine/lights)
- [Engine: Prefabs](/engine/prefabs)
- [Engine: Physics](/engine/physics)
- [Editor: Overview and Workflow](/editor/overview)
