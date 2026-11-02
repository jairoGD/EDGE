# Kokraf Bevel port

Source: https://github.com/sengchor/kokraf/tree/2f5b8ea1068627af4a4750397115c9890360e1a3

Copyright 2026 Jourverse. Business Source License 1.1. The full upstream license
is in `../KOKRAF-LICENSE.txt`.

`BevelBuilder.js` contains the complete BevelBuilder from `js/operations/BevelOps.js`.
EDGE owns preview, history and rendering, so upstream session/command code,
region snapshots and the two renderer notifications were omitted. Topology
construction, bridge chains, vertex movement, scale harmonization and inset
corner patches execute here rather than through the former EDGE approximation.

`MeshData.js` and `AlignedNormalUtils.js` retain the upstream implementations.
`VertexTopology.js` contains the upstream grouping and graph methods used by
BevelBuilder. `VertexSubdivide.js` contains the upstream create/update/connect
inset methods and their mathematical helpers.

The EDGE adapter converts polygon arrays to MeshData, preserves UV islands,
converts the output back and propagates face winding. IDs start at one because
upstream loop walkers use truthy ID checks. Like upstream, bevel accepts edges
shared by exactly two faces. The sole geometric correction in BevelBuilder is
the local inward guide for concave polygon corners, whose centroid may lie
outside the face. All dependencies are local and ship under `engine/**/*`.
