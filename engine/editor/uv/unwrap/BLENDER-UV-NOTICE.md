# Blender UV algorithm adaptations

`UVAngleOptimization.js`, the angle-based equations in `UVAngleBased.js`, and
the normal clustering/assignment in `UVSmartProject.js` adapt Blender code:

- Blender Authors, `source/blender/geometry/intern/uv_parametrizer.cc`:
  `p_chart_abf_solve`, `p_abf_compute_gradient`, `p_abf_matrix_invert`,
  `p_chart_lscm_solve`.
  https://github.com/blender/blender/blob/cfd13518c6b76ed6251e25428a1c1f1b4e16f896/source/blender/geometry/intern/uv_parametrizer.cc
- Blender Authors, `source/blender/editors/uvedit/uvedit_unwrap_ops.cc`:
  `smart_uv_project_calculate_project_normals`, `smart_project_exec`.
  https://github.com/blender/blender/blob/cfd13518c6b76ed6251e25428a1c1f1b4e16f896/source/blender/editors/uvedit/uvedit_unwrap_ops.cc

Copyright 2023 Blender Authors. These adaptations are licensed under
**GPL-2.0-or-later**. The full GPL v2 text is included in `BLENDER-UV-LICENSE.txt`.

The ABF weighted-angle objective, triangle sums, interior angle sums,
sine-product constraints, Schur elimination, and angle-based LSCM equations
follow Blender. JavaScript sparse matrix-free conjugate gradient replaces
Eigen. Local polygon-corner chart construction, boundary pin selection,
triangulation and packing integrate with EDGE. This is not the entire Blender
unwrap operator: UV pins, virtual hole filling, subdivision-surface input,
Blender's island packing and its operator settings are not ported.

Angle Based requires a boundary (natural, selected-face boundary, or marked
seam); a closed chart is rejected without changing UVs. Smart UV Project uses
Blender's default 66-degree angle limit and zero area weighting, with independent
packing of disconnected and seam-separated components. Existing geometry,
material assignments and seam metadata are never changed by UV unwrapping.

All implementation code and its triangulator ship locally with the editor.
