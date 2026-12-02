# EDGE

**EDGE (Easy Design Game Engine)** is a 3D game engine and editor in active development. It uses [Three.js](https://threejs.org/) for rendering and [Rapier](https://rapier.rs/) for physics. The editor supports scene creation, asset management, scripting, play testing, and game export.
<img width="1900" height="904" alt="image" src="https://github.com/user-attachments/assets/7882a671-c32a-426d-97d7-9371d739f9c4" />

## Features

- The editor provides a 3D viewport, scene hierarchy, Inspector, Asset Browser, and project-wide game settings.
- Assets include imported GLB/glTF and FBX models, materials, textures, and other project files.
- Mesh Edit Mode supports vertex, edge, and face editing for level blockouts and simple assets, with tools including extrusion and beveling.
- Materials support layered textures, lighting, shadows, and a node-based Shader Editor. The shader graph includes effects such as flipbook animation and water ripples.
- Gameplay behavior can be defined with visual node and state graphs, input mappings, and global variables.
- The Script Editor supports JavaScript and Python, with engine API autocomplete and type information.
- Rapier physics provides rigid bodies, colliders, triggers, collision layers, and character movement.
- The Action Editor creates animations for objects, skeletons, and GUI widgets, with runtime playback and blending.
- The GUI Editor creates HUDs, menus, and interactive widgets; the runtime also supports audio.
- Prefabs provide reusable object hierarchies, runtime instancing, and preloading.
- Games can be tested inside the editor viewport or in a separate game window.

## JavaScript and Python scripting

Scripts can be attached to scene objects or interface widgets. JavaScript and Python use the same EDGE gameplay API and support lifecycle functions such as `start()` and `update()`. The editor provides API autocomplete for both languages; Python also has parameter hints.

Python gameplay files (`.py`) are compiled to JavaScript with Transcrypt when saved and before export. Games run the generated JavaScript and do not include a Python interpreter. Python scripts can import other files from the project's `scripts/` folder, but cannot use native CPython packages at runtime. See the [Python guide](Documentation/site/docs/python/index.md) and [JavaScript guide](Documentation/site/docs/scripting/logic-api.md).

## Build targets

| Target | Output |
| --- | --- |
| Web | Browser-ready game files that can be hosted on a web server. |
| Windows | A standalone desktop game built with the bundled Electron runtime. |
| Android | An installable APK using a native Kotlin player; debug and release builds are supported. |

The **editor** is currently packaged for Windows. Exported games include their required runtime code and assets, so they do not depend on a CDN or other online resources while running. Android builds require a local Android SDK/JDK, and the first build may need internet access to download Gradle and Maven dependencies.

## Performance considerations

EDGE includes several ways to manage runtime cost:

- Adjustable render resolution scale, FPS limit, anti-aliasing, VSync, and texture mipmaps.
- Cached prefab definitions, preloading, warmup, and pooling paths for frequently spawned objects.
- Shadow settings for resolution and cascade count, with static shadow-map caching and caster culling.
- Shared rendering for 3D viewer widgets in game interfaces, rather than a separate WebGL context for each widget.

Performance still depends on the game you build. Profile representative scenes, keep collider shapes and material stacks as simple as practical, and test first-use loading and repeated spawning separately. See the [performance guidelines](Documentation/site/docs/troubleshooting/performance.md).

## Run the editor

On Windows, double-click `start_editor.bat`. If Electron is missing, the launcher downloads it automatically. A fresh copy uses the version in `package-lock.json`. Once Electron is available locally, the editor can start offline. For development with npm, run `npm ci` and then `npm start`.

## Build the Windows editor

Run `build_editor.bat` to produce `build/win-unpacked/EDGE.exe`. Keep the `win-unpacked` folder together when moving the editor. The script uses an available Windows x64 Node.js installation with npm or downloads a portable copy. It prepares the versions from `package-lock.json` in `.edge-build-tools`, so the first build may need internet access. After a successful build, enter `y` to remove those local build tools and caches, or press Enter to keep them for the next build.

## Documentation

Editor and engine documentation is available in [Documentation/site/docs](Documentation/site/docs/index.md), including the [editor workflow](Documentation/site/docs/editor/overview.md), [shader nodes](Documentation/site/docs/shader-nodes/index.md), and [Android export guide](Documentation/site/docs/editor/android-build.md).

> EDGE is under active development. Features and workflows may change.
