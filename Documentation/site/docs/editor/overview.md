# Editor Overview and Workflow

This page explains the editor as a practical workflow for solo and small-team indie development.
The goal is simple: understand what each panel controls, which settings affect runtime, and which project rules you should follow from day one.

## How the Editor Is Organized

Think of the editor in 3 layers:

1. Project assets (files on disk)
2. Scene assembly (objects in your current level)
3. Game runtime settings (project-wide behavior)

Main panels:

- **Asset Browser**: your project files and libraries (`models`, `materials`, `scenes`, etc.).
- **Viewport (3D View)**: where you place and transform objects.
- **Outliner**: scene hierarchy (what exists in the current scene, including parent/child relationships).
- **Inspector**: settings for the selected object, scene, or asset.
- **Logic Editor**: node/state logic for behaviors.
- **Action Editor**: creates and edits `.action` animation clips for objects, armatures, and GUI widgets.
- **Game Controller**: project-wide runtime setup (start scene, input mappings, resolution, rendering toggles, global variables).

## Run and Stop the Game While Editing

You can test gameplay in two ways:

- **Inside the editor viewport**: click `Play` or press `P` (with cursor over 3D View).
- **In a separate game window**: use `Alt + Play` or `Alt + P` (with cursor over 3D View).

To stop in-editor gameplay:

- Press `Esc` (works from any panel while the editor window is focused).

## Asset Browser: Categories, Folders, and Rules

Every EDGE project is created with fixed top-level asset libraries:

- `logics`
- `actions`
- `materials`
- `models`
- `others`
- `prefabs`
- `scenes`
- `scripts`
- `sounds`
- `textures`

Important behavior:

- You can create subfolders inside these libraries to organize content.
- You cannot remove the default top-level libraries (they are required by the engine).
- Assets are library-bound: moving assets across unrelated libraries is blocked by design.
- Search can work in the current category only, or across all project assets.

Practical organization tip:

- Keep each gameplay system in its own subfolder set (for example: `models/enemies`, `materials/enemies`, `prefabs/enemies`, `logics/enemies`).

## Importing Assets (Basic)

From **File > Import**, you can import:

- GLB/GLTF models
- FBX models
- Images

At import time, EDGE routes/generated files to the correct libraries (for example models to `models`, textures to `textures`, materials to `materials` when generated).
For a full pipeline explanation, see [Assets: Import Pipeline](/assets/import-pipeline).

## Game Controller: Basic Setup Every Project Needs

Open **Window > Game Controller** and configure these tabs.

### General Settings

- **Initial Scene**: selects which `.scene` file starts when you run the game.
- **Global Logic**: optional project-level logic file (`.logic`) that runs independently of scene/object logic and keeps running across scene changes.

### Rendering

- **Window Size**: game window width/height.
- **Resolution Scale**: internal render scale (lower = faster, higher = sharper).
- **FPS Limit**: `Unlimited`, `30`, `60`, `120`, `144`.
- **Anti-aliasing**: smooths jagged edges.
- **Enable Mipmaps**: texture mipmaps for 3D assets.
- **Interface Mipmaps**: mipmaps specifically for UI textures.
- **VSync**: frame sync to display refresh.

### Input Mappings

You define named controls used by scripts and logic:

- **Actions**: digital inputs (pressed/released/down), like `Jump` or `Fire`.
- **Axes**: continuous inputs (from `-1` to `1`), like `MoveX` or `LookY`.
- **Axis2**: vector input built from two axes, like `Move` = (`MoveX`, `MoveY`).

Bindings can be captured directly from keyboard, mouse buttons, mouse wheel up/down, or gamepad.

### Global Variables

Project-wide variables accessible across systems.
Supported types include `Float`, `Int`, `String`, `Boolean`, `Array`, `Object`, `Vector2`, `Vector3`, and `Prefab`.
You can also mark variables for save/load and debug visibility.

## Database Editor

The Database Editor creates typed `.db` assets for items, enemies, abilities,
statistics, and other structured gameplay data. It supports per-field fallbacks,
project asset references, Python or JavaScript function references, and reusable
nested structures through the `Format` field type.

See [Database Editor](/editor/database-editor) for the complete creation workflow,
all supported field types, detailed Format behavior, and Python access examples.

### Function Fields

The `Func` field type stores a project script path together with one top-level
function name. Its picker supports JavaScript (`.js`, `.mjs`, `.cjs`) and Python
(`.py`) files from the project's `scripts` folder. For Python, both `def` and
`async def` functions appear in the function list; class methods are not listed.

At runtime, the stored `script` and `functionName` values can be passed directly
to `logic.callScriptFunction(...)`, which executes either language through the
same API.

`Func` and `Prefab` fields store paths relative to their fixed categories. For
example, a Func stores `item_actions.py` and a Prefab stores
`drops/potion.prefab`; the engine resolves `scripts` and `prefabs` internally.

### Apply Settings

Use **Apply Settings** to persist changes to `gameController.json` and sync runtime config.
Some visual toggles can react immediately in editor, but **Apply Settings** is what saves project-wide data.

## Start Scene and Initial Camera: Exact Runtime Behavior

There are 2 separate concepts:

1. **Start Scene** (project-level): set in Game Controller (`initialScene`).
2. **Initial Camera** (scene-level): set in Scene Inspector for each `.scene`.

When the engine loads a scene for runtime:

1. If the scene has an `initialCamera` and that camera exists, EDGE activates it.
2. If not, EDGE tries to use the first camera found in the scene.
3. If the scene has no camera, EDGE keeps the current fallback engine camera.

This is why you should always define at least one scene camera and set the scene initial camera explicitly for predictable startup.

## Basic Workflow (Recommended for New Projects)

1. Create/open project.
2. Import core assets (models, textures, sounds).
3. Build scene structure in Outliner + Viewport.
4. Configure objects in Inspector (render, physics, scripts, tags).
5. Set **scene initial camera** in Scene Inspector.
6. Set **project initial scene** in Game Controller.
7. Configure **input mappings** in Game Controller.
8. Click **Apply Settings**.
9. Test quickly in editor (`Play` or `P`), then iterate.
10. Validate windowed runtime too (`Alt + Play` or `Alt + P`) before shipping.

## Quick Rules to Avoid Common Problems

- Keep assets in their proper libraries (`textures` for textures, `scenes` for scenes, etc.).
- Use subfolders to organize; do not fight the top-level structure.
- Always configure both: project start scene and scene initial camera.
- Keep global logic for cross-scene systems only (loading flow, persistent systems, global state).
- Re-test after changing resolution scale, mipmaps, or input mappings.

## See Also

- [3D View Navigation and UI](/editor/3d-view-navigation)
- [Logic Editor Concepts](/editor/logic-editor)
- [Action Editor](/editor/action-editor)
- [GUI Editor Overview](/editor/gui-editor-overview)
- [Assets: Import Pipeline](/assets/import-pipeline)
