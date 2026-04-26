# EDGE JS API Coverage (Node Parity)

Date: 2026-04-24

## Summary
- Total node types in registry: 165
- Fully covered for gameplay scripting: `Object`, `Character`, `Audio`, `Game`, `Scene`, `Transform`, `Animation`, `2D Animation`
- Exposure model:
- `edge` and `EDGE` expose the full API surface for scripts.
- Shared service layer introduced for organization:
- `engine/core/services/SceneQueryService.js`
- `engine/core/services/TransformOpsService.js`
- `engine/core/services/SpriteLayerService.js`
- `engine/core/services/TargetResolverService.js` (shared target resolution for nodes/runtime wrappers)
- `engine/core/services/ActionPlaybackService.js` (shared playAction frame/status helpers)
- `engine/core/services/LogicDiagnosticsService.js` (shared diagnostics formatting and editor console bridge)
- `engine/core/services/GuiWidgetService.js` (shared GUI widget reference resolution helpers)
- `engine/core/services/GuiNodeExecutionService.js` (shared execution handlers for GUI logic nodes)
- `engine/core/services/InputNodeExecutionService.js` (shared execution handlers for input/cursor/screen nodes)
- `engine/core/services/EventNodeExecutionService.js` (shared execution handlers for timer/message/action-finished event nodes)
- `engine/core/services/FlowNodeExecutionService.js` (shared execution handlers for flow-control nodes)
- `engine/core/services/DataNodeExecutionService.js` (shared execution handlers for data/math/type/value nodes)
- `engine/core/services/ObjectQueryNodeExecutionService.js` (shared execution handlers for object/query/info nodes)
- `engine/core/services/ObjectStateNodeExecutionService.js` (shared execution handlers for object state/mutation nodes)
- `engine/core/services/LookAtNodeExecutionService.js` (shared execution handlers for look/facing nodes)
- `engine/core/services/RuntimeInteractionNodeExecutionService.js` (shared execution handlers for replace-mesh, collision/trigger, and save/load nodes)
- `engine/core/services/MovementNodeExecutionService.js` (shared execution handlers for movement and physics nodes)
- `engine/core/services/ActionNodeExecutionService.js` (shared execution handlers for action playback control nodes)
- `engine/core/services/AudioNodeExecutionService.js` (shared execution handlers for audio play/stop nodes)
- `engine/core/services/SystemControlNodeExecutionService.js` (shared execution handlers for camera/system/scene control nodes)
- `engine/core/services/ControllerCameraNodeExecutionService.js` (shared execution handlers for character-controller and 3rd-person-camera nodes)
- `engine/core/services/Transform2DNodeExecutionService.js` (shared execution handlers for transform and 2D animation control nodes)
- `engine/core/services/SpawnStateNodeExecutionService.js` (shared execution handlers for spawn and state transition nodes)
- `engine/core/services/RaycastNodeExecutionService.js` (shared execution handler for raycast node behavior)
- Out of scope for JS API parity (already native in JS or event-only): `Events`, `Flow`, `Logic`, `Math`, `Variables`, `Groups`, most of `Utils`

## Covered Categories (Ready)
- `Object` (28/28): complete in `edge.Object` (and wrappers in `edge.*`)
- `Character` (4/4): complete in `edge.Character`
- `Audio` (2/2): complete in `edge.Audio`
- `Game` (7/7): complete in `edge.System` + `edge.saveGame/loadGame`
- `Scene` (9/9): complete in `edge.Object` + wrappers in `edge.*`
- `Transform` (3/3): complete in `edge.Object` + wrappers in `edge.*`
- `Animation` (6/6): complete in `edge.Animation` + wrappers in `edge.*`
- `2D Animation` (9/9): complete in `edge.Sprite` + wrappers in `edge.*`

## Implemented in This Pass
- Scene query/sensing:
- `edge.getObject`, `edge.getObjects`, `edge.getObjectByTag`, `edge.getObjectsByTag`
- `edge.getAxisVector`, `edge.raycast`, `edge.motionSensor`, `edge.getScreenPosition`, `edge.isOnScreen`, `edge.onScreen`
- Transform convenience:
- `edge.setPosition`, `edge.setRotation`, `edge.moveTo`
- Animation control:
- `edge.getCurrentAction`, `edge.stopAction`, `edge.setActionSpeed`, `edge.setActionLoop`, `edge.setActionPlayback`
- 2D animation material:
- `edge.set2DAnimation`, `edge.set2DFrameRange`, `edge.set2DFps`, `edge.set2DLoop`, `edge.set2DFlip`
- `edge.set2DFrame`, `edge.stop2DAnimation`, `edge.set2DAnimationPlayback`, `edge.get2DCurrentFrame`
- `SpriteAPI` now consumes `SpriteLayerService` directly; `LogicRunner` uses wrappers to the same service.
- `LogicRunner` now delegates data/math/type/value nodes to `DataNodeExecutionService`.
- `LogicRunner` now delegates object/query/info nodes to `ObjectQueryNodeExecutionService`.
- `LogicRunner` now delegates object state/mutation nodes to `ObjectStateNodeExecutionService`.
- `LogicRunner` now delegates look/facing nodes to `LookAtNodeExecutionService`.
- `LogicRunner` now delegates replace-mesh/collision/trigger/save-load nodes to `RuntimeInteractionNodeExecutionService`.
- `LogicRunner` now delegates movement/physics nodes to `MovementNodeExecutionService`.
- `LogicRunner` now delegates action control nodes to `ActionNodeExecutionService`.
- `LogicRunner` now delegates audio nodes to `AudioNodeExecutionService`.
- `LogicRunner` now delegates camera/system/scene control nodes to `SystemControlNodeExecutionService`.
- `LogicRunner` now delegates character/camera gameplay nodes to `ControllerCameraNodeExecutionService`.
- `LogicRunner` now delegates transform/2D animation nodes to `Transform2DNodeExecutionService`.
- `LogicRunner` now delegates spawn/state nodes to `SpawnStateNodeExecutionService`.
- `LogicRunner` now delegates raycast node behavior to `RaycastNodeExecutionService`.
- Namespaces introduced to keep API modular (avoid monolith):
- `edge.Animation` (`engine/core/api/AnimationAPI.js`)
- `edge.Sprite` (`engine/core/api/SpriteAPI.js`)

## Organization Note
- Compatibility helpers for nodes can remain organized in separate files/namespaces.
- This organization should not hide useful script functions from `edge`.

## Not Target for JS API Parity (for now)
- Event-only nodes (`start/update/on-*`) are runtime triggers, not API calls.
- Flow nodes (`branch`, `wait`, `sequence`, etc.) are control structures already native to JS.
- Math/Logic/Type conversion nodes are redundant in JS.
- Variable nodes are script-language primitives (local/global object state), not required as API methods.
- `EDGE-on-gui-click` and `EDGE-key` are event/input node semantics, not direct API method parity targets.

## Recommended Next Step
1. Add small in-engine sample scripts that exercise:
- scene query (`getObjectByTag`, `raycast`)
- transform (`moveTo`)
- animation (`setActionPlayback`)
- 2D sprite animation (`set2DAnimation`, `set2DFrame`)
