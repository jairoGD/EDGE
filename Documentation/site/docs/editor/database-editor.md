# Database Editor

The Database Editor creates structured `.db` assets for gameplay data such as items, enemies, abilities, quests, drop tables, and character statistics. A database contains:

- a schema, which defines the fields, their types, and their fallback values; and
- an ordered list of items containing the values for those fields.

Database assets live in the project's `others` folder. At runtime, `logic.loadDatabase()` returns the item list as normal dictionaries and lists. Editor-only schema metadata is not included in the returned value.

## Create and Open a Database

1. Select the `others` category or one of its subfolders in the Asset Browser.
2. Choose **New Database**.
3. Enter the asset name. The editor adds the `.db` extension when necessary.
4. Double-click the new asset to open it in the Database Editor.

Subfolders are supported. For example, the asset `others/items/weapons.db` is loaded from Python with either `"items/weapons"` or `"items/weapons.db"`.

The main toolbar contains:

- **Add Item**: creates a row with an automatically assigned numeric `id` and a default `name`.
- **Edit Fields**: opens the schema editor.
- **Save**: writes the schema and items to the `.db` asset.

The left side lists items by ID and name and includes a search box. Right-click an item to delete it or move it up or down. Selecting an item opens all of its editable values on the right.

::: warning
Remember to click **Save** after changing fields, fallbacks, item order, or item values. The asterisk on the Save button indicates unsaved changes.
:::

## IDs, Names, and Custom Fields

Every item has two reserved fields:

- `id`: a non-negative integer assigned and kept unique by the editor.
- `name`: the required display name used by the item list.

The names `id`, `name`, `itemId`, and `itemid` cannot be used for custom fields.

Open **Edit Fields** to manage the custom schema. Each field definition contains:

- **Type**: controls validation and the value editor.
- **Name**: becomes the dictionary key available at runtime.
- **Format**: shown only for the `Format` type; selects the database that supplies the nested schema.
- **Fallback**: the typed initial value used when an item or field has no value.

Right-click a field definition to delete it or move it up or down. Deleting a field removes that value from every item.

## Fallback Values

Every custom field has a fallback appropriate for its type. The fallback is used:

- when a new item is created;
- when a new field is added to existing items;
- when a loaded item does not contain the field; and
- when a `Format` source adds a new nested field.

Changing a fallback also updates item values that still equal the previous fallback. Values already customized on an item are preserved.

Examples:

| Field | Type | Fallback | New item value |
| --- | --- | --- | --- |
| `price` | `Int` | `10` | `10` |
| `weight` | `Float` | `0.5` | `0.5` |
| `stackable` | `Boolean` | enabled | `True` |
| `icon` | `Texture` | `textures/items/unknown.png` | that asset path |

Fallback editors are type-aware. Asset fallbacks have a project picker, vectors expose numeric components, JSON-like values use a JSON editor, and `Format` fallbacks expose the nested fields from their source database.

## Supported Field Types

### Basic and Structured Values

| Type | Runtime value | Purpose and default shape |
| --- | --- | --- |
| `String` | `str` | Single-line text. |
| `Text` | `str` | Multi-line text. |
| `Int` | `int` | Whole number. Invalid or empty input normalizes to `0`. |
| `Float` | `float` | Decimal number. Invalid or empty input normalizes to `0`. |
| `Boolean` | `bool` | `True` or `False`. |
| `Color` | `str` | Hex color such as `"#ff8800"`. Three-digit colors are expanded to six digits. |
| `URL` | `str` | URL stored as text. |
| `Date` | `str` | Date from the date control, normally `YYYY-MM-DD`. |
| `Time` | `str` | Time from the time control. |
| `DateTime` | `str` | Local date and time from the datetime control. |
| `Vector2` | `dict` | `{ "x": number, "y": number }`. |
| `Vector3` | `dict` | `{ "x": number, "y": number, "z": number }`. |
| `Array` | `list` | A JSON array. |
| `Object` | `dict` | A JSON object. |
| `JSON` | JSON-compatible | A JSON object, array, scalar, or `None`. |
| `Any` | JSON-compatible | Any JSON-compatible value or `None`. |
| `Format` | `dict` | A typed nested object whose shape comes from another `.db` schema. See [Format fields](#format-fields). |

### Project Asset References

These types store a project path as a string. Their picker limits selection to compatible files.

| Type | Expected asset |
| --- | --- |
| `Texture` | Images such as `.png`, `.jpg`, `.webp`, `.gif`, `.svg`, and `.ktx2`. |
| `Sound` | Audio such as `.wav`, `.mp3`, `.ogg`, `.flac`, and `.opus`. |
| `Prefab` | `.prefab` from `prefabs`. The stored path omits the `prefabs/` prefix. |
| `Model` | `.model`, `.glb`, `.gltf`, `.fbx`, or `.obj`. |
| `Material` | `.mat`. |
| `Scene` | `.scene`. |
| `Logic` | `.logic`. |
| `Action` | `.action`. |
| `Script` | `.js`, `.mjs`, `.cjs`, or `.ts`. |
| `Database` | `.db`. This stores a reference path; it does not embed the referenced rows. |
| `Font` | `.ttf`, `.otf`, `.woff`, or `.woff2`. |
| `Video` | `.mp4`, `.webm`, `.mov`, or `.m4v`. |
| `File` | Any project file. |

### Function References

`Func` stores a script path and one top-level function name:

```json
{
  "script": "item_actions.py",
  "functionName": "use_item"
}
```

The picker accepts JavaScript and Python files from `scripts`. Python `def` and `async def` functions are listed; class methods are not. The stored script path omits the `scripts/` prefix.

## `Database` Versus `Format`

The two types both select a `.db` asset, but they serve different purposes.

| Behavior | `Database` | `Format` |
| --- | --- | --- |
| Stored item value | Path string | Nested dictionary |
| Uses the selected database's items | Yes, after calling `logic.loadDatabase()` | No |
| Uses the selected database's schema | No | Yes |
| Needs another runtime load | Yes | No |
| Typical use | Drop-table or related-database reference | Stats, damage profile, resistances, or other reusable value structure |

For a `Database` field named `lootTable`, an item may contain:

```json
{
  "lootTable": "others/loot/common.db"
}
```

Python must load that reference separately:

```python
loot_rows = await logic.loadDatabase(item["lootTable"])
```

A `Format` field already contains its values and is accessed directly:

```python
strength_bonus = item["status"]["str"]
```

## Format Fields

`Format` turns the schema of another database into a reusable nested value editor. It does not copy or load the source database's items. Only the source field definitions, types, and fallbacks define the shape.

This is useful when many databases need the same structured value. Examples include:

- item stat bonuses;
- physical and elemental damage;
- character attributes;
- resistances;
- resource costs;
- min/max ranges; and
- reusable configuration groups.

### Example: Reusable Item Status

Create `others/item_status.db` and define these custom fields:

| Name | Type | Fallback |
| --- | --- | --- |
| `str` | `Int` | `0` |
| `vit` | `Int` | `0` |
| `dex` | `Int` | `0` |
| `int` | `Int` | `0` |
| `hp` | `Int` | `0` |
| `mana` | `Int` | `0` |

The format database does not need an item. Its saved schema is enough.

Next, open `others/itemDB.db`:

1. Click **Edit Fields**.
2. Add a field named `status`.
3. Change its type to `Format`.
4. In the additional **Format** picker, select `item_status.db`.
5. Optionally customize the nested fallback for `status`.
6. Return to the main Database Editor.

Every item now displays editable `str`, `vit`, `dex`, `int`, `hp`, and `mana` values inside `status`. Use the arrow in the Format header to collapse or expand that block.

A sword could produce this runtime row:

```json
{
  "id": 0,
  "name": "Knight Sword",
  "status": {
    "str": 5,
    "vit": 2,
    "dex": 0,
    "int": 0,
    "hp": 25,
    "mana": 0
  }
}
```

The source path and schema metadata are editor information. They are not inserted into `item["status"]`.

### Format Fallbacks

When the format is selected, its nested field fallbacks initialize the Format fallback. The containing database can then override those values for its own field.

For example, `item_status.db` may define `hp = 0`, while the `status` field in a starter-equipment database can use `hp = 10` as its Format fallback. New starter items then begin with `10` without changing the shared source schema.

### Updating a Format Schema

When a database containing a `Format` field is opened, the editor refreshes the nested schema from the selected source database.

- New source fields are added and receive their typed fallback.
- Removed source fields are removed from the formatted values.
- Type changes normalize the existing nested values to the new type.
- When a refresh changes the target database, it is marked as modified and must be saved.

Avoid making a database use itself as a format. The picker blocks direct self-reference. Circular chains between multiple format databases should also be avoided.

Formats can contain another Format field, but shallow, purpose-specific formats are easier to maintain and use from scripts.

## Load a Database in Python

`logic.loadDatabase(databasePath, forceReload=False)` is asynchronous and returns `List[Dict[str, Any]]`.

The path is relative to `others`; both the `others/` prefix and `.db` extension are optional.

```python
from edge import logic


async def load_items():
    items = await logic.loadDatabase("itemDB")
    print("Loaded items:", len(items))
    return items
```

For `others/databases/items/itemDB.db`, use:

```python
items = await logic.loadDatabase("databases/items/itemDB")
```

Pass `True` only when the asset must be read again instead of using the runtime cache:

```python
items = await logic.loadDatabase("itemDB", True)
```

### Find an Item

```python
def find_item_by_id(items, item_id):
    for item in items:
        if item["id"] == item_id:
            return item
    return None


def find_item_by_name(items, item_name):
    for item in items:
        if item["name"] == item_name:
            return item
    return None
```

### Read Format Values

```python
async def inspect_sword():
    items = await logic.loadDatabase("itemDB")
    sword = find_item_by_name(items, "Knight Sword")

    if sword is None:
        return

    status = sword["status"]
    print("STR bonus:", status["str"])
    print("HP bonus:", status["hp"])
    print("Mana bonus:", status["mana"])
```

Because `Format` becomes a normal dictionary, it requires no special getter and no second database load.

### Change Loaded Values in Memory

Database rows and Format values are mutable:

```python
async def buff_sword():
    items = await logic.loadDatabase("itemDB")
    sword = find_item_by_name(items, "Knight Sword")

    if sword is None:
        return

    sword["status"]["str"] = sword["status"]["str"] + 2
    sword["status"]["hp"] = 50
    sword["price"] = sword["price"] + 100
```

These changes affect the loaded runtime data. They do not rewrite the `.db` asset on disk. Calling `loadDatabase("itemDB", True)` reloads the asset and discards unsaved in-memory changes.

Prefer changing keys already declared by the schema. Extra runtime keys are ordinary dictionary entries, but the Database Editor does not know about them and schema normalization can remove them when the asset is edited.

### Apply Item Stats

```python
def equip_item(character_stats, item):
    bonus = item["status"]

    character_stats["str"] = character_stats["str"] + bonus["str"]
    character_stats["vit"] = character_stats["vit"] + bonus["vit"]
    character_stats["dex"] = character_stats["dex"] + bonus["dex"]
    character_stats["int"] = character_stats["int"] + bonus["int"]
    character_stats["hp"] = character_stats["hp"] + bonus["hp"]
    character_stats["mana"] = character_stats["mana"] + bonus["mana"]


def unequip_item(character_stats, item):
    bonus = item["status"]

    character_stats["str"] = character_stats["str"] - bonus["str"]
    character_stats["vit"] = character_stats["vit"] - bonus["vit"]
    character_stats["dex"] = character_stats["dex"] - bonus["dex"]
    character_stats["int"] = character_stats["int"] - bonus["int"]
    character_stats["hp"] = character_stats["hp"] - bonus["hp"]
    character_stats["mana"] = character_stats["mana"] - bonus["mana"]
```

### Keep Modified Data in a Save Game

`.db` files are authored assets, not runtime save files. To preserve player-specific changes, place the modified data in a save-enabled global, object, or widget variable and use the save-game API.

```python
from edge import logic


async def create_runtime_item_state():
    items = await logic.loadDatabase("itemDB")

    logic.createGlobalVariable(
        "RuntimeItems",
        items,
        "JSON",
        True,
    )

    await logic.saveGame("profile", 0)
```

If `RuntimeItems` already exists in the Game Controller, enable its save option there and assign the loaded list to that variable instead of creating it again.

## Recommended Workflow

1. Use `.db` assets for authored base data.
2. Give every field an intentional fallback.
3. Use `Format` for reusable nested structures, not for relationships between row collections.
4. Use `Database` when an item needs to point to another collection that will be loaded separately.
5. Load databases once and keep the returned list when it is used frequently.
6. Store player-specific mutations in save-enabled variables.
7. Save databases that become modified after a Format schema refresh.

## See Also

- [Python Overview and Setup](../python/index.md)
- [Python Context and Lifecycle](../python/context-lifecycle.md)
- [System API: Database, Dialogue and Script Functions](../scripting/api-system.md#_7-database-dialogue-and-script-functions)
- [Editor Overview and Workflow](overview.md)
