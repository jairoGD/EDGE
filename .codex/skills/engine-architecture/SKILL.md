---
name: engine-architecture
description: Develop EDGE engine and editor features with the project's architecture and offline runtime requirements.
---

# EDGE Engine Architecture Skill

## Core Rules

1. Avoid monoliths.
- Do not add large blocks to `LogicRunner.js`, `Engine.js`, or any single giant file.
- Prefer creating small modules by domain (example: `engine/core/api/*`, `engine/core/logic/nodes/*`).

2. Keep files focused.
- One module should have one clear responsibility.
- If a file starts growing too much, split it before adding new features.

3. Keep scripting simple and direct.
- Engine features should favor straightforward usage from scripts.
- Avoid over-engineered APIs and unnecessary abstraction for common tasks.

4. Logic nodes must call API, not raw engine internals.
- New node behavior should be implemented through `EDGEAPI` (or sub-APIs) and reused by interpreter/JIT.

5. No `Scene` namespace in API.
- EDGE runtime works with a single active scene.
- Use namespaces like `EDGE.Object`, `EDGE.Audio`, `EDGE.Camera`, etc.
- Do not introduce `EDGE.Scene`.

6. Stabilization first.
- Do not keep legacy compatibility paths unless explicitly requested.
- Prefer one clear runtime path over multiple fallbacks.

7. Keep the engine fully offline at runtime.
- No engine, editor, or exported game feature may depend on fetching code, fonts, media, shaders, or other required resources from an online service or CDN.
- Vendor third-party runtime assets under `engine/` at a pinned version and load them through local paths. Include their licenses and transitive imports.
- When adding or changing a runtime dependency, check editor and game import maps plus generated export templates, then verify that the required files ship with the app and exports.
- Normal project assets chosen by users can have their own paths; do not add implicit network fallbacks for missing built-in resources.

