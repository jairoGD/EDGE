# Import Pipeline

This page describes the real import flow used by the current editor.

## Supported Import Commands

Current built-in import commands focus on:

- model import (`.fbx`, `.glb`, `.gltf`)
- image/texture import (`.png`, `.jpg`, `.jpeg`, `.tga`, `.bmp`, `.webp`, `.gif`, `.svg`, `.avif`)

`*.model` files are already engine-native assets and are usually managed inside the project structure.

## EDGE Native Formats (Basic)

These are the main native asset formats you will see in EDGE projects:

- `.model`: EDGE model asset used by scene objects (`meshPath`), usually generated from FBX/GLB/GLTF import.
- `.mat`: EDGE material asset (surface/shader/layer configuration) assigned to model material slots.
- `.action`: EDGE animation action asset used to play imported animation clips.

In practice:

- `models/` stores `.model`
- `materials/` stores `.mat`
- `actions/` stores `.action`

## Model Import (FBX / GLB / GLTF)

Model import runs as a queue and supports multi-select.

For each file, the import settings dialog lets you choose:

- `Generate .model`
- `Materials`
- `Textures` (GLB/GLTF flow when embedded textures exist)
- `Animations`
- `Armature`
- `Vertex Groups`
- `Scale`

### Option Behavior You Should Know

- If `Generate .model` is disabled:
  - `Armature` and `Vertex Groups` are forced off.
- If `Armature` is enabled:
  - `Vertex Groups` is forced on.
- At least one asset type must be checked or import is blocked.
- `Scale` must be greater than `0`.

### What Gets Written

Depending on your options, files are saved into project asset folders:

- `models/`
- `materials/`
- `actions/`
- `textures/` (when texture extraction/export is enabled)

## Texture Handling During GLB/GLTF Import

When texture import is enabled:

- embedded textures can be extracted and saved as real project files
- exported material references are sanitized to match saved texture paths
- if embedded texture export fails, import can continue with model/material data

This is useful for fast iteration when artists deliver packed GLB files.

## Image Import

Image import copies selected files into the project texture area and refreshes the asset browser.

Use this for standalone textures not bundled inside model files.

## Loader Availability

If an import loader is unavailable:

- FBX files are skipped when FBX loader is missing
- GLB/GLTF files are skipped when GLTF loader is missing

The editor shows warnings and continues with supported files.

## Recommended Import Workflow

1. Import model with `Scale = 1` first.
2. Validate model orientation, size, and material slots.
3. Re-import with adjusted scale only if required.
4. Enable animations/armature only when gameplay needs them.
5. Keep imported materials, then refine with EDGE material/textures workflow.

## Validation Checklist

1. Imported assets appear in browser categories.
2. Model opens with expected mesh hierarchy.
3. Material slots are correctly assigned.
4. Animation clips (if imported) play and loop correctly.
5. Prefab spawn test runs without missing references.

## See Also

- [Engine: Materials](../engine/materials.md)
- [Engine: Textures](../engine/textures.md)
- [Assets: Hot Reload (Editor Only)](hot-reload.md)
- [Assets: Prefab Spawn and Pooling](prefab-spawn-pooling.md)
