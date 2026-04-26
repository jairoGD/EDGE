# EDGE API Organization Plan

Date: 2026-04-24

## Goal
- Keep JavaScript programming simple and direct (`edge.*`).
- Avoid monoliths and mixed responsibilities in API files.
- Reuse the same runtime logic for scripts and logic nodes.
- Preserve compatibility (no breaking change in existing scripts/nodes).

## Current Layer Model
1. Runtime Domain (source of truth):
- `engine/core/Engine.js`
- `engine/core/GameObject.js`

2. Shared Services (runtime reusable logic):
- `engine/core/services/SceneQueryService.js`
- `engine/core/services/TransformOpsService.js`
- `engine/core/services/SpriteLayerService.js`
- `engine/core/services/TargetResolverService.js`
- `engine/core/services/ActionPlaybackService.js`
- `engine/core/services/LogicDiagnosticsService.js`
- `engine/core/services/GuiWidgetService.js`
- `engine/core/services/GuiNodeExecutionService.js`
- `engine/core/services/InputNodeExecutionService.js`
- `engine/core/services/EventNodeExecutionService.js`
- `engine/core/services/FlowNodeExecutionService.js`
- `engine/core/services/DataNodeExecutionService.js`
- `engine/core/services/ObjectQueryNodeExecutionService.js`
- `engine/core/services/ObjectStateNodeExecutionService.js`
- `engine/core/services/LookAtNodeExecutionService.js`
- `engine/core/services/RuntimeInteractionNodeExecutionService.js`
- `engine/core/services/MovementNodeExecutionService.js`
- `engine/core/services/ActionNodeExecutionService.js`
- `engine/core/services/AudioNodeExecutionService.js`
- `engine/core/services/SystemControlNodeExecutionService.js`
- `engine/core/services/ControllerCameraNodeExecutionService.js`
- `engine/core/services/Transform2DNodeExecutionService.js`
- `engine/core/services/SpawnStateNodeExecutionService.js`
- `engine/core/services/RaycastNodeExecutionService.js`

3. Script/Node API Facades:
- `engine/core/api/*.js`
- These should resolve references, validate inputs, and delegate to services/domain.

4. Node Execution Layer:
- `engine/core/LogicRunner.js`
- Should orchestrate node flow and call API/services, not duplicate heavy behavior.

## Refactor Applied In This Pass
- Extracted scene query/sensing logic out of `ObjectAPI` into:
- `SceneQueryService`
- Extracted transform utility logic out of `ObjectAPI` into:
- `TransformOpsService`
- Refactored `ObjectAPI` to delegate:
- scene methods (`getObject*`, `raycast`, `motionSensor`, `getScreenPosition`, `isOnScreen`)
- transform methods (`setPosition`, `setRotation`, `moveTo`)
- Reduced `ObjectAPI.js` complexity significantly while keeping the same public signatures.
- Extracted 2D sprite/layer animation logic from `LogicRunner` into:
- `SpriteLayerService`
- Refactored `SpriteAPI` to use `SpriteLayerService` directly (no `LogicRunner` dependency).
- Refactored `LogicRunner` 2D helper methods to delegate to `SpriteLayerService` while preserving node diagnostics/flow.
- Extracted target-resolution helpers from `LogicRunner` into:
- `TargetResolverService`
- `LogicRunner` now keeps compatibility wrappers (`_resolveTarget*`) and local diagnostics only.
- Extracted `playAction` status/frame estimation helpers from `LogicRunner` into:
- `ActionPlaybackService`
- Extracted logic diagnostics helpers (`_emitLogicDiagnostic`, console bridge, locale/format) into:
- `LogicDiagnosticsService`
- Extracted GUI widget reference resolution (widget id fallback + legacy compatibility) into:
- `GuiWidgetService`
- Extracted GUI node execution flow (`EDGE-gui-*`, `set-widget-*`, `manage-interface`, `on-gui-click`) into:
- `GuiNodeExecutionService`
- Extracted input/cursor node execution flow (`EDGE-key`, `EDGE-mouse`, `on-input`, screen/cursor nodes) into:
- `InputNodeExecutionService`
- Extracted timer/message/action-finished event node flow (`EDGE-on-timer`, `EDGE-on-action-finished`, `EDGE-send-message`, `EDGE-receive-message`) into:
- `EventNodeExecutionService`
- Extracted flow-control node execution (`EDGE-branch`, `EDGE-wait`, `EDGE-do-once`, `EDGE-gate`, `EDGE-flip-flop`, `EDGE-sequence`, `EDGE-for-each`, `EDGE-*-flow`) into:
- `FlowNodeExecutionService`
- Extracted data/math/type/value node execution (`EDGE-compare`, `EDGE-type`, conversions/constants, `EDGE-reroute`, `EDGE-and/or/not`, arithmetic, vector math helpers) into:
- `DataNodeExecutionService`
- Extracted object/query/info node execution (`EDGE-get-objects*`, tag/name/visibility/child queries, camera/time queries, `EDGE-get-parent`, `EDGE-get-axis-vector`, `EDGE-motion-sensor`, `EDGE-get-owner`, `EDGE-get-bone`, `EDGE-is-valid`, `EDGE-get-distance`, `EDGE-get-var`, `EDGE-get-global-var`, `EDGE-get-2d-current-frame`) into:
- `ObjectQueryNodeExecutionService`
- Extracted object state/mutation node execution (`EDGE-set-var`, `EDGE-set-global-var`, `EDGE-set-visibility`, `EDGE-set-active`, `EDGE-destroy-object`, `EDGE-set-dynamics`, `EDGE-get-value`, `EDGE-get-color`, `EDGE-get-current-action`, `EDGE-get-angle-by`, `EDGE-set-value`, `EDGE-set-material`, `EDGE-set-color`, `EDGE-set-parent`, `EDGE-clear-parent`) into:
- `ObjectStateNodeExecutionService`
- Extracted look/facing node execution (`EDGE-look-at`, `EDGE-face-target`) into:
- `LookAtNodeExecutionService`
- Extracted special runtime interaction/event execution (`EDGE-replace-mesh`, `EDGE-on-collision*`, `EDGE-on-trigger*`, `EDGE-save-game`, `EDGE-load-game`) into:
- `RuntimeInteractionNodeExecutionService`
- Extracted movement/physics node execution (`EDGE-apply-movement`, `EDGE-move-to`, `EDGE-is-ground`, `EDGE-set-velocity`, `EDGE-jump`, `EDGE-set-angular-velocity`, `EDGE-apply-impulse`, `EDGE-add-force`, `EDGE-rotate`) into:
- `MovementNodeExecutionService`
- Extracted action node execution (`EDGE-play-action`, `EDGE-stop-action`, `EDGE-set-action-speed`, `EDGE-set-action-loop`, `EDGE-set-action-playback`) into:
- `ActionNodeExecutionService`
- Extracted audio node execution (`EDGE-play-sound`, `EDGE-stop-sound`) into:
- `AudioNodeExecutionService`
- Extracted system/scene control node execution (`EDGE-set-camera`, `EDGE-set-fullscreen`, `EDGE-set-time-scale`, `EDGE-set-scene`, `EDGE-reload-scene`) into:
- `SystemControlNodeExecutionService`
- Extracted controller/camera gameplay node execution (`EDGE-character-controller`, `EDGE-3rd-person-camera`) into:
- `ControllerCameraNodeExecutionService`
- Extracted transform/2D animation node execution (`EDGE-set-position`, `EDGE-set-rotation`, `EDGE-set-scale`, `EDGE-set-2d-*`) into:
- `Transform2DNodeExecutionService`
- Extracted spawn/state node execution (`EDGE-add-objects`, `EDGE-set-state`) into:
- `SpawnStateNodeExecutionService`
- Extracted raycast node execution (`EDGE-raycast`) into:
- `RaycastNodeExecutionService`

## Placement Rules (Going Forward)
1. Put logic in `Runtime Domain` when:
- It changes core runtime state/behavior owned by `Engine` or `GameObject`.

2. Put logic in `services/` when:
- It is reusable by both scripts and nodes.
- It is non-trivial behavior (raycast selection rules, transform ops, material-layer mutations).

3. Put logic in `api/` when:
- It is a thin facade: target resolution, defaults, parameter normalization, delegation.

4. Put logic in `LogicRunner` when:
- It is node flow control only (exec routing, state transitions, timer semantics).

## Non-Breaking Policy
- Keep existing `edge.*` and `EDGE.*` function names stable.
- Keep script signatures stable unless explicitly planned and documented.
- Prefer additive migration: move internals first, keep wrappers intact.

## Next Recommended Steps
1. Run in-engine play-mode regression (runtime behavior, not only syntax checks) for:
- input and flow nodes
- GUI nodes
- event/message nodes
- animation (3D + 2D)
- data/math/value and object query nodes
- object state/mutation nodes
- look/facing and runtime interaction nodes
- movement/physics nodes
- action/audio/system/camera/controller nodes
- transform/2D/spawn/state/raycast nodes
2. Remaining in `LogicRunner.executeNode`: orchestration, lifecycle entry nodes (`start/update`), and lightweight utility (`print`). Run runtime play-mode regression to confirm behavior parity.
