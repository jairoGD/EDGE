# Shader Editor Node Coverage Roadmap

## Goal

Leave the shader editor modular, predictable, and fast by finishing the missing node infrastructure in the right order, without adding parallel systems or temporary compatibility layers.

## Rules

- [x] Keep one runtime path only: graph -> GPU material compilation.
- [x] Fix structural gaps before adding more nodes.
- [x] Prefer reusable vector/scalar/color utilities over per-node hacks.
- [x] Validate every new node with focused graph compilation tests.

## Phase 1 - Vector / UV Foundation

- [x] Generalize shader-graph attribute/varying declarations so they support `vec2`, `vec3`, and `vec4`.
- [x] Implement `UV Map` with real UV channel selection (`UV0` to `UV3`).
- [ ] Make texture nodes consume arbitrary vector inputs consistently.
- [x] Add focused tests for `UV Map` direct output and `UV Map -> Image Texture`.

## Phase 2 - Core Vector Nodes

- [x] Implement `Mapping` with translation, rotation, and scale applied on GPU.
- [ ] Implement `Vector Math` with the most useful operations first.
- [ ] Implement `Vector Rotate` with stable axis handling.
- [ ] Add tests covering vector chaining into texture samplers and color nodes.

## Phase 3 - Time / Mask Building Blocks

- [ ] Implement `Time` as a runtime uniform source for animated graphs.
- [ ] Implement `Fresnel` with engine-friendly inputs and defaults.
- [ ] Implement `Alpha Clip` as a graph-controlled alpha discard path.
- [ ] Add tests for animated and mask-based shader chains.

## Phase 4 - Object / World Utility Nodes

- [ ] Implement `Object Color`.
- [ ] Implement `Object Random`.
- [ ] Implement `World Position Mask`.
- [ ] Implement `Slope Mask`.
- [ ] Add tests for object/world-driven material variation.

## Phase 5 - Higher-Level Shader Nodes

- [ ] Implement `Toon Shader`.
- [ ] Implement `Mix Shader`.
- [ ] Implement `Add Shader`.
- [ ] Revisit `Displacement` only after the surface/shader path is stable.

## Delivery Order

- [ ] Finish Phase 1 fully before starting Phase 2.
- [ ] Finish Phase 2 core compilation before adding new effect nodes.
- [ ] Keep every step shippable: no node enters the UI without runtime support.
