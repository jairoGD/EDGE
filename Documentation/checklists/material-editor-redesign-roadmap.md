# Material Shader Graph Roadmap

## Goal

Use one material system only: a node-based shader graph. The inspector keeps a simple texture-map UI, but every picker edits the graph internally.

## Current Direction

- [x] Remove the separate `Texture` render subtab.
- [x] Keep the simple material inspector UI.
- [x] Remove the old `Basic / Advanced` material mode.
- [x] Keep `Edit Shader Nodes` as direct access to the node graph.
- [x] Use a `Material Output` node with PBR-style inputs:
  - [x] Base Color
  - [x] Normal
  - [x] AO
  - [x] Roughness
  - [x] Metalness
  - [x] Emissive
  - [x] Alpha
- [x] Make texture map pickers create/remove `Image Texture` nodes internally.
- [x] Connect each generated `Image Texture` node to the correct `Material Output` input.

## Texture Picker Mapping

- [x] `Albedo` picker creates `Image Texture -> Base Color`.
- [x] `Normal` picker creates `Image Texture -> Normal`.
- [x] `AO` picker creates `Image Texture -> AO`.
- [x] `Roughness` picker creates `Image Texture -> Roughness`.
- [x] `Metalness` picker creates `Image Texture -> Metalness`.
- [x] `Emissive` picker creates `Image Texture -> Emissive`.
- [x] `Alpha` picker creates `Image Texture Alpha -> Alpha`.
- [x] `Bump` picker cria `Image Texture -> Bump -> Normal`.

## Next Steps

- [x] Add a dedicated `Bump` node so bump maps do not compete with normal maps.
- [x] Add proper node socket dragging/link editing in the shader editor.
- [x] Add texture picker inside `Image Texture` nodes.
- [x] Add graph validation warnings.
- [x] Compile graph output beyond simple standard texture slots.
- [x] Add live material preview refresh from node graph edits.

## Node Coverage Backlog

- [x] Add CPU/GPU support for core converter nodes: `Math`, `Map Range`, `Clamp`, `RGB to BW`, `Separate Color`, `Combine Color`.
- [x] Add GPU support for procedural texture nodes: `Gradient`, `Checker`.
- [x] Add GPU support for procedural texture nodes: `Noise`, `Voronoi`, `Brick`.
- [x] Add GPU sampler fallback for `Environment Texture`.
- [ ] Add CPU/GPU support for vector/UV nodes: `Texture Coordinate`, `UV Map`, `Mapping`, `Vector Math`, `Vector Rotate`.
- [ ] Add GPU support for normal/vector output chains beyond native `normalMap`/`bumpMap`.
- [ ] Add game shader nodes: `Time`, `Panner`, `Fresnel`, `Dissolve`, `Alpha Clip`.
