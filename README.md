# EDGE

**EDGE (Easy Design Game Engine)** is a 3D game engine and visual editor in active development. It uses [Three.js](https://threejs.org/) for rendering and [Rapier](https://rapier.rs/) for physics. The goal is to build and test games in one editor, then export them as self-contained projects.

## Features

- **Visual scene editing:** a 3D viewport, scene hierarchy, inspector, asset browser, and project-wide game settings.
- **Gameplay logic:** visual node and state graphs, JavaScript and Python scripts, input mappings, and global variables.
- **Physics:** rigid bodies, colliders, triggers, collision layers, and character movement powered by Rapier.
- **Animation:** an Action Editor for object, skeletal, and interface animations, with runtime playback and blending.
- **Rendering and assets:** materials, layered textures, lights, shadows, shaders, and model import from GLB/glTF and FBX.
- **Interfaces and audio:** a GUI editor for HUDs, menus, and interactive widgets, plus runtime audio support.
- **Reusable content:** prefabs, runtime instancing, and asset preloading.
- **Play testing:** run a game inside the editor viewport or in a separate game window.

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
