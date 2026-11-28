# EDGE

**EDGE (Easy Design Game Engine)** is a 3D game engine and visual editor in active development. It brings scene building, asset creation, visual logic, scripting, and play testing into one workspace. [Three.js](https://threejs.org/) handles rendering, while [Rapier](https://rapier.rs/) powers physics.

Block out a level, shape a material with nodes, add behavior in code or a logic graph, and press Play to see it work. When the project is ready, export it for Web, Windows, or Android.

## Features

- **Build scenes visually.** Place and organize objects in a 3D viewport with an Outliner, Inspector, Asset Browser, and project-wide game settings. Import GLB/glTF and FBX models to bring existing assets into a project.
- **Block out levels and make simple assets.** Mesh Edit Mode lets you work with vertices, edges, and faces directly in the editor, including tools such as extrusion and beveling.
- **Create materials with nodes.** Combine materials and layered textures, then connect values and effects in the Shader Editor. Its graph includes nodes for flipbook animation and water ripples. See the [shader node guide](Documentation/site/docs/shader-nodes/index.md).
- **Choose how to program.** Build behaviors with visual node and state graphs, or write JavaScript or Python in the Script Editor. API autocomplete and type information help you discover engine functions as you work.
- **Make interactive worlds.** Rapier provides rigid bodies, colliders, triggers, collision layers, and character movement. Input mappings connect keyboard, mouse, and gamepad controls to gameplay.
- **Animate objects and interfaces.** The Action Editor creates clips for objects, skeletons, and GUI widgets, with playback and blending at runtime.
- **Build the full game UI.** Create HUDs, menus, and interactive widgets in the GUI Editor; add audio and reusable prefabs to complete a scene.
- **Test immediately.** Run a game inside the viewport or in a separate game window, then export it when you are ready.

## JavaScript and Python scripting

Scripts can be attached to scene objects or interface widgets. Both languages use the same EDGE gameplay API and support lifecycle functions such as `start()` and `update()`. The editor provides API-aware completion; Python also has type stubs and parameter hints.

Python gameplay files (`.py`) are compiled to JavaScript with **Transcrypt** when saved and before a build. EDGE runs the generated JavaScript in the game and packages it with exports, so the finished game does not need a Python interpreter. You can import other scripts from the project's `scripts/` folder, but native CPython packages are not available in the game runtime. See the [Python guide](Documentation/site/docs/python/index.md) and [JavaScript guide](Documentation/site/docs/scripting/logic-api.md).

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

On Windows, install dependencies with `npm install`, then run `npm start`. You can also launch `start_editor.bat` after installing the dependencies.

## Documentation

Editor and engine documentation is available in [Documentation/site/docs](Documentation/site/docs/index.md), including the [editor workflow](Documentation/site/docs/editor/overview.md) and [Android export guide](Documentation/site/docs/editor/android-build.md).

> EDGE is under active development. Features and workflows may change.
