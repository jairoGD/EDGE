# EDGE Engine - Indice de Classes e Funcoes (v1)

> Documento gerado automaticamente para consulta rapida durante programacao.
> Gerado em: 2026-04-24 13:08 UTC.

## Observacoes

- Este indice cobre os arquivos `.js` dentro de `engine/`.
- Em `API JavaScript (Scripts)`, alem das classes, os metodos de cada classe tambem foram listados.
- Nas demais categorias, o foco e indice por arquivo com classes e funcoes de modulo.

## Resumo por Categoria

- **Bootstrap e Infra**: 4 arquivos, 0 classes, 16 funcoes de modulo.
- **Runtime Core**: 19 arquivos, 18 classes, 27 funcoes de modulo.
- **Runtime Core (bridge)**: 18 arquivos, 27 classes, 3 funcoes de modulo.
- **API JavaScript (Scripts)**: 8 arquivos, 8 classes, 0 funcoes de modulo.
- **Servicos de Logic Nodes**: 24 arquivos, 24 classes, 0 funcoes de modulo.
- **Editor**: 120 arquivos, 26 classes, 271 funcoes de modulo.
- **Postprocess e Shaders**: 15 arquivos, 10 classes, 4 funcoes de modulo.
- **Base 3D (modulos locais)**: 366 arquivos, 202 classes, 298 funcoes de modulo.
- **Vendor e Compat**: 7 arquivos, 0 classes, 0 funcoes de modulo.

## Bootstrap e Infra

### `Utils.js`

- Funcoes de modulo: `arrayMax()`, `arrayMin()`, `arrayNeedsUint32()`, `createCanvasElement()`, `createElementNS()`, `error()`, `getConsoleFunction()`, `getTypedArray()`, `isTypedArray()`, `log()`, `probeAsync()`, `setConsoleFunction()`, `toNormalizedProjectionMatrix()`, `toReversedProjectionMatrix()`, `warn()`, `warnOnce()`

## Runtime Core

### `core/AssetPreloader.js`

- Classes: `AssetPreloader`

### `core/Camera.js`

- Classes: `Camera`

### `core/DirectionalLight.js`

- Classes: `DirectionalLight`

### `core/DirectionalShadowOptimizer.js`

- Classes: `DirectionalShadowOptimizer`

### `core/Empty.js`

- Classes: `Empty`

### `core/Engine.js`

- Classes: `Engine`

### `core/GameObject.js`

- Classes: `GameObject`

### `core/GUIManager.js`

- Classes: `GUIManager`
- Funcoes de modulo: `applyElementTextColor()`, `clamp()`, `clampInt()`, `createElement()`, `drawNineSliceToCanvas()`, `encodeBuildAssetPathSegments()`, `getScrollbarArrowClipPath()`, `isScrollableGUIWidgetType()`, `normalizeButtonAppearanceMode()`, `normalizeProjectRoot()`, `normalizeWidgetRange()`, `normalizeWidgetStep()`, `normalizeWidgetValueInRange()`, `normalizeWidgetValueType()`, `resolveColorLayerTargetMetrics()`, `resolveInsetConstrainedDimension()`, `resolveRelativeStyleDimension()`, `resolveStaticBuildAssetUrl()`

### `core/Input.js`

- Classes: `Input`

### `core/InputSystem.js`

- Classes: `InputSystem`

### `core/LogicDiagnostics.js`

- Funcoes de modulo: `cloneMessages()`, `createLogicDiagnosticMessage()`, `createLogicDiagnosticSignature()`, `formatLogicDiagnosticTemplate()`, `normalizeLocale()`, `registerLogicDiagnosticMessages()`, `resolveLogicDiagnosticLocale()`, `stableStringify()`, `stringifyDiagnosticParam()`

### `core/LogicRunner.js`

- Classes: `LogicRunner`

### `core/Loop.js`

- Classes: `Loop`

### `core/PointLight.js`

- Classes: `PointLight`

### `core/PrefabActor.js`

- Classes: `PrefabActor`

### `core/RapierDebugDrawer.js`

- Classes: `RapierDebugDrawer`

### `core/Speaker.js`

- Classes: `Speaker`

### `core/SpotLight.js`

- Classes: `SpotLight`

### `core/Time.js`

- Classes: `Time`

## Runtime Core (bridge)

### `runtime_core/BufferAttribute.js`

- Classes: `BufferAttribute`, `Int8BufferAttribute`, `Uint8BufferAttribute`, `Uint8ClampedBufferAttribute`, `Int16BufferAttribute`, `Uint16BufferAttribute`, `Int32BufferAttribute`, `Uint32BufferAttribute`, `Float16BufferAttribute`, `Float32BufferAttribute`

### `runtime_core/BufferGeometry.js`

- Classes: `BufferGeometry`

### `runtime_core/Clock.js`

- Classes: `Clock`

### `runtime_core/EventDispatcher.js`

- Classes: `EventDispatcher`

### `runtime_core/GLBufferAttribute.js`

- Classes: `GLBufferAttribute`

### `runtime_core/InstancedBufferAttribute.js`

- Classes: `InstancedBufferAttribute`

### `runtime_core/InstancedBufferGeometry.js`

- Classes: `InstancedBufferGeometry`

### `runtime_core/InstancedInterleavedBuffer.js`

- Classes: `InstancedInterleavedBuffer`

### `runtime_core/InterleavedBuffer.js`

- Classes: `InterleavedBuffer`

### `runtime_core/InterleavedBufferAttribute.js`

- Classes: `InterleavedBufferAttribute`

### `runtime_core/Layers.js`

- Classes: `Layers`

### `runtime_core/Object3D.js`

- Classes: `Object3D`

### `runtime_core/Raycaster.js`

- Classes: `Raycaster`
- Funcoes de modulo: `ascSort()`, `intersect()`

### `runtime_core/RenderTarget.js`

- Classes: `RenderTarget`

### `runtime_core/RenderTarget3D.js`

- Classes: `RenderTarget3D`

### `runtime_core/Timer.js`

- Classes: `Timer`
- Funcoes de modulo: `handleVisibilityChange()`

### `runtime_core/Uniform.js`

- Classes: `Uniform`

### `runtime_core/UniformsGroup.js`

- Classes: `UniformsGroup`

## API JavaScript (Scripts)

### `core/api/AnimationAPI.js`

- Classes e metodos:
  - `AnimationAPI`: `_resolveGameObject()`, `constructor()`, `getCurrentAction()`, `setActionLoop()`, `setActionPlayback()`, `setActionSpeed()`, `stopAction()`

### `core/api/AudioAPI.js`

- Classes e metodos:
  - `AudioAPI`: `_resolveTarget()`, `constructor()`, `play()`, `stop()`, `stopAll()`

### `core/api/CameraAPI.js`

- Classes e metodos:
  - `CameraAPI`: `_resolveTarget()`, `constructor()`, `getActive()`, `setActive()`

### `core/api/CharacterAPI.js`

- Classes e metodos:
  - `CharacterAPI`: `_readAxisValue()`, `_resolveTarget()`, `characterController()`, `constructor()`, `controller()`, `isGround()`, `jump()`, `thirdPerson()`, `thirdPersonCamera()`

### `core/api/EDGEAPI.js`

- Classes e metodos:
  - `EDGEAPI`: `_syncPhysics()`, `addInterface()`, `applyForce()`, `applyImpulse()`, `characterController()`, `checkTag()`, `clearParent()`, `constructor()`, `destroyObject()`, `faceTarget()`, `get2DCurrentFrame()`, `getAngleBy()`, `getAxisVector()`, `getBone()`, `getChild()`, `getChildAt()`, `getChildCount()`, `getChildList()`, `getColor()`, `getCurrentAction()`, `getDistance()`, `getGridLayoutWidgetChildByIndex()`, `getGridLayoutWidgetChildByName()`, `getGridLayoutWidgetChildCount()`, `getMaterialColor()`, `getMousePosition()`, `getName()`, `getObject()`, `getObjectByTag()`, `getObjects()`, `getObjectsByTag()`, `getOwner()`, `getParent()`, `getPosition()`, `getProgressBarWidgetFillEnd()`, `getProgressBarWidgetPercent()`, `getRotation()`, `getScale()`, `getScreenPosition()`, `getSliderWidgetPercent()`, `getSpriteWidgetCurrentFrame()`, `getSwitchWidgetValue()`, `getValue()`, `getVisibility()`, `getWidget()`, `getWidgetText()`, `getWidgetValue()`, `isGround()`, `isGrounded()`, `isOnScreen()`, `isValid()`, `jump()`, `loadGame()`, `lookAt()`, `motionSensor()`, `move()`, `moveTo()`, `onScreen()`, `playAction()`, `playSound()`, `raycast()`, `removeInterface()`, `replaceMesh()`, `rotate()`, `saveGame()`, `set2DAnimation()`, `set2DAnimationPlayback()`, `set2DFlip()`, `set2DFps()`, `set2DFrame()`, `set2DFrameRange()`, `set2DLoop()`, `setActionLoop()`, `setActionPlayback()`, `setActionSpeed()`, `setActive()`, `setAngularVelocity()`, `setColor()`, `setCursor()`, `setCursorVisible()`, `setDynamics()`, `setInterface()`, `setMaterial()`, `setMaterialColor()`, `setMaterialSlot()`, `setMousePosition()`, `setParent()`, `setPosition()`, `setProgressBarWidgetMax()`, `setProgressBarWidgetMin()`, `setProgressBarWidgetPercent()`, `setRotation()`, `setScale()`, `setSliderWidgetPercent()`, `setSpriteWidgetAnimation()`, `setSpriteWidgetAnimationFps()`, `setSpriteWidgetFlip()`, `setSpriteWidgetFrame()`, `setSpriteWidgetFrameRange()`, `setSpriteWidgetLoop()`, `setSpriteWidgetPlayback()`, `setSwitchWidgetValue()`, `setValue()`, `setVelocity()`, `setVisibility()`, `setWidgetEnabled()`, `setWidgetText()`, `setWidgetValue()`, `setWidgetVisible()`, `spawnPrefab()`, `stop2DAnimation()`, `stopAction()`, `stopSpriteWidgetAnimation()`, `thirdPersonCamera()`

### `core/api/ObjectAPI.js`

- Classes e metodos:
  - `ObjectAPI`: `_applyVisibility()`, `_getCanvasViewportSize()`, `_getChildren()`, `_getLogicRunner()`, `_getObject3D()`, `_getWorldPositionVector()`, `_isRuntimeVisibleGameObject()`, `_resolveAxisVector()`, `_resolveFocusPosition()`, `_resolveGameObject()`, `_resolveHitGameObjectFromObject3D()`, `_resolvePlanarFrontAxis()`, `_setWorldPositionVector()`, `_setWorldQuaternion()`, `_toVector3()`, `checkTag()`, `clearParent()`, `constructor()`, `destroy()`, `faceTarget()`, `getAngleBy()`, `getAxisVector()`, `getBone()`, `getChild()`, `getChildAt()`, `getChildCount()`, `getChildList()`, `getColor()`, `getDistance()`, `getName()`, `getObject()`, `getObjectByTag()`, `getObjects()`, `getObjectsByTag()`, `getOwner()`, `getParent()`, `getScreenPosition()`, `getValue()`, `getVisibility()`, `isOnScreen()`, `isValid()`, `lookAt()`, `motionSensor()`, `moveTo()`, `onScreen()`, `raycast()`, `replaceMesh()`, `setActive()`, `setColor()`, `setDynamics()`, `setEnabled()`, `setMaterial()`, `setParent()`, `setPosition()`, `setRotation()`, `setValue()`, `setVisibility()`, `spawnPrefab()`

### `core/api/SpriteAPI.js`

- Classes e metodos:
  - `SpriteAPI`: `_applyMutation()`, `_collectTargets()`, `_readCurrentFrame()`, `_readValue()`, `_resolveGameObject()`, `_resolveOwnerFromOptions()`, `_setPlaybackState()`, `constructor()`, `get2DCurrentFrame()`, `set2DAnimation()`, `set2DAnimationPlayback()`, `set2DFlip()`, `set2DFps()`, `set2DFrame()`, `set2DFrameRange()`, `set2DLoop()`, `stop2DAnimation()`

### `core/api/SystemAPI.js`

- Classes e metodos:
  - `SystemAPI`: `_resolveTarget()`, `constructor()`, `getCurrentScenePath()`, `getDeltaTime()`, `getTimeScale()`, `reloadScene()`, `sendMessage()`, `setDisplayMode()`, `setScene()`, `setTimeScale()`

## Servicos de Logic Nodes

### `core/services/ActionNodeExecutionService.js`

- Classes: `ActionNodeExecutionService`

### `core/services/ActionPlaybackService.js`

- Classes: `ActionPlaybackService`

### `core/services/AudioNodeExecutionService.js`

- Classes: `AudioNodeExecutionService`

### `core/services/ControllerCameraNodeExecutionService.js`

- Classes: `ControllerCameraNodeExecutionService`

### `core/services/DataNodeExecutionService.js`

- Classes: `DataNodeExecutionService`

### `core/services/EventNodeExecutionService.js`

- Classes: `EventNodeExecutionService`

### `core/services/FlowNodeExecutionService.js`

- Classes: `FlowNodeExecutionService`

### `core/services/GuiNodeExecutionService.js`

- Classes: `GuiNodeExecutionService`

### `core/services/GuiWidgetService.js`

- Classes: `GuiWidgetService`

### `core/services/InputNodeExecutionService.js`

- Classes: `InputNodeExecutionService`

### `core/services/LogicDiagnosticsService.js`

- Classes: `LogicDiagnosticsService`

### `core/services/LookAtNodeExecutionService.js`

- Classes: `LookAtNodeExecutionService`

### `core/services/MovementNodeExecutionService.js`

- Classes: `MovementNodeExecutionService`

### `core/services/ObjectQueryNodeExecutionService.js`

- Classes: `ObjectQueryNodeExecutionService`

### `core/services/ObjectStateNodeExecutionService.js`

- Classes: `ObjectStateNodeExecutionService`

### `core/services/RaycastNodeExecutionService.js`

- Classes: `RaycastNodeExecutionService`

### `core/services/RuntimeInteractionNodeExecutionService.js`

- Classes: `RuntimeInteractionNodeExecutionService`

### `core/services/SceneQueryService.js`

- Classes: `SceneQueryService`

### `core/services/SpawnStateNodeExecutionService.js`

- Classes: `SpawnStateNodeExecutionService`

### `core/services/SpriteLayerService.js`

- Classes: `SpriteLayerService`

### `core/services/SystemControlNodeExecutionService.js`

- Classes: `SystemControlNodeExecutionService`

### `core/services/TargetResolverService.js`

- Classes: `TargetResolverService`

### `core/services/Transform2DNodeExecutionService.js`

- Classes: `Transform2DNodeExecutionService`

### `core/services/TransformOpsService.js`

- Classes: `TransformOpsService`

## Editor

### `editor/app/EditorBootstrap.js`

- Funcoes de modulo: `loadSavedLayout()`, `runOptional()`, `startEditorBootstrap()`

### `editor/app/EditorContext.js`

- Funcoes de modulo: `getEditorContext()`, `getEditorContextValue()`, `initializeEditorContext()`, `setEditorContextValue()`, `setEditorContextValues()`

### `editor/app/EditorCoreBootstrapController.js`

- Funcoes de modulo: `createEditorCoreBootstrapController()`

### `editor/app/EditorCoreBootstrapDependencies.js`

- Funcoes de modulo: `getEditorCoreBootstrapDependencies()`

### `editor/app/EditorInspectorWiringController.js`

- Funcoes de modulo: `wireEditorInspectorFacade()`

### `editor/app/EditorInteractionBootstrapController.js`

- Funcoes de modulo: `createEditorInteractionBootstrapController()`

### `editor/app/EditorOperationsBootstrapController.js`

- Funcoes de modulo: `createEditorOperationsBootstrapController()`

### `editor/app/EditorOperationsWiringController.js`

- Funcoes de modulo: `wireEditorOperations()`

### `editor/app/EditorOrchestratorController.js`

- Funcoes de modulo: `createStartupProgressReporter()`, `startEditorOrchestrator()`

### `editor/app/EditorRuntimeWiringController.js`

- Funcoes de modulo: `wireEditorRuntimeStartup()`

### `editor/app/EditorStartupBootstrapController.js`

- Funcoes de modulo: `createEditorStartupBootstrapController()`

### `editor/app/EditorStartupInteractionBootstrapController.js`

- Funcoes de modulo: `createEditorStartupInteractionBootstrapController()`

### `editor/app/EditorStartupInteractionBootstrapDependencies.js`

- Funcoes de modulo: `getEditorStartupInteractionBootstrapDependencies()`

### `editor/app/EditorWorkspaceBootstrapController.js`

- Funcoes de modulo: `createEditorWorkspaceBootstrapController()`

### `editor/app/EditorWorkspaceBootstrapWiringController.js`

- Funcoes de modulo: `wireEditorWorkspaceBootstrapController()`

### `editor/app/EditorWorkspaceInspectorOperationsBridgeController.js`

- Funcoes de modulo: `createEditorWorkspaceInspectorOperationsBridgeController()`

### `editor/app/EditorWorkspaceInspectorOperationsBridgeDependencies.js`

- Funcoes de modulo: `getEditorWorkspaceInspectorOperationsBridgeDependencies()`

### `editor/app/EditorWorkspaceSelectionStateController.js`

- Funcoes de modulo: `createEditorWorkspaceSelectionStateController()`

### `editor/assets/AssetBrowserController.js`

- Funcoes de modulo: `createAssetBrowserController()`

### `editor/assets/AssetContextMenuController.js`

- Funcoes de modulo: `createAssetContextMenuController()`

### `editor/assets/AssetDirectoryController.js`

- Funcoes de modulo: `createAssetDirectoryController()`

### `editor/assets/AssetFileOperationsController.js`

- Funcoes de modulo: `createAssetFileOperationsController()`

### `editor/assets/AssetPanelsBootstrapController.js`

- Funcoes de modulo: `createAssetPanelsBootstrapController()`

### `editor/assets/AssetProtectedFolders.js`

- Funcoes de modulo: `canTransferAssetPathToCategory()`, `filterRequiredProjectRootFolders()`, `getAssetProjectRoot()`, `getContainingProjectAssetCategory()`, `getProjectAssetCategoryLabel()`, `getProjectAssetCategoryPath()`, `getProjectAssetCategoryRoots()`, `isInsideProjectAssetCategory()`, `isRequiredProjectRootFolder()`, `normalizeAssetPath()`, `splitCompatibleAssetPaths()`

### `editor/assets/AssetSidebarController.js`

- Funcoes de modulo: `createAssetSidebarController()`

### `editor/assets/AssetWorkspaceController.js`

- Funcoes de modulo: `createAssetWorkspaceController()`

### `editor/assets/MarqueeSelectionController.js`

- Funcoes de modulo: `createMarqueeSelectionController()`

### `editor/camera/EditorCamera.js`

- Classes: `EditorCamera`
- Funcoes de modulo: `createNormalizedNavigationSettings()`, `getEventBindingTokens()`, `isTypingInInput()`, `normalizeBindingList()`

### `editor/camera/PilotCameraController.js`

- Funcoes de modulo: `createPilotCameraController()`

### `editor/gizmos/PositionGizmo.js`

- Classes: `PositionGizmo`

### `editor/gizmos/RotationGizmo.js`

- Classes: `RotationGizmo`

### `editor/gizmos/ScaleGizmo.js`

- Classes: `ScaleGizmo`

### `editor/gizmos/TransformGizmoController.js`

- Funcoes de modulo: `createTransformGizmoController()`, `ensureWindowStateProxies()`, `ensureWindowStateProxy()`

### `editor/gizmos/ViewportInteractionController.js`

- Funcoes de modulo: `createViewportInteractionController()`

### `editor/gui/GUIEditor.js`

- Classes: `ProjectGUIEditor`
- Funcoes de modulo: `cloneValue()`, `createTemplateId()`, `getProjectGUIEditorSingleton()`, `normalizeProjectRoot()`

### `editor/history/ActionHistory.js`

- Classes: `ActionHistory`

### `editor/history/Commands.js`

- Classes: `CreateObjectCommand`, `TransformCommand`, `SetTransformCommand`, `DeleteObjectCommand`, `SelectionCommand`, `DuplicateObjectCommand`, `CompositeCommand`, `ReparentCommand`, `PropertyChangeCommand`, `AddScriptCommand`, `RemoveScriptCommand`, `ToggleScriptCommand`, `SnapshotCommand`
- Funcoes de modulo: `cloneHistorySnapshotValue()`, `findObject()`

### `editor/input/EditorHotkeysController.js`

- Funcoes de modulo: `createEditorHotkeysController()`

### `editor/inspector/CameraRenderInspectorController.js`

- Funcoes de modulo: `createCameraRenderInspectorController()`

### `editor/inspector/ColorRampUI.js`

- Funcoes de modulo: `buildRampGradient()`, `createColorRampUIController()`, `normalizeColorHex()`, `normalizeRampColors()`, `normalizeRampStops()`

### `editor/inspector/DataInspectorBindingController.js`

- Funcoes de modulo: `createDataInspectorBindingController()`

### `editor/inspector/DataInspectorController.js`

- Funcoes de modulo: `createDataInspectorController()`

### `editor/inspector/EditorInspectorBootstrapFacadeController.js`

- Funcoes de modulo: `createEditorInspectorBootstrapFacadeController()`

### `editor/inspector/FileInspectorController.js`

- Funcoes de modulo: `createFileInspectorController()`

### `editor/inspector/InspectorBootstrapController.js`

- Funcoes de modulo: `createInspectorBootstrapController()`

### `editor/inspector/InspectorRebuildController.js`

- Funcoes de modulo: `createInspectorRebuildController()`

### `editor/inspector/InspectorRefreshController.js`

- Funcoes de modulo: `createInspectorRefreshController()`

### `editor/inspector/InspectorShellController.js`

- Funcoes de modulo: `createInspectorShellController()`, `getAvailableInspectorTabsForObject()`, `getProjectTagsStorageKey()`, `loadProjectTags()`, `normalizeInspectorRenderSubTab()`, `normalizeProjectTagsStorageId()`, `saveProjectTags()`

### `editor/inspector/InspectorToolsBootstrapController.js`

- Funcoes de modulo: `createInspectorToolsBootstrapController()`

### `editor/inspector/InspectorValueSyncController.js`

- Funcoes de modulo: `createInspectorValueSyncController()`

### `editor/inspector/LightRenderInspectorController.js`

- Funcoes de modulo: `createLightRenderInspectorController()`

### `editor/inspector/LogicInspectorBindingController.js`

- Funcoes de modulo: `createLogicInspectorBindingController()`

### `editor/inspector/LogicInspectorController.js`

- Funcoes de modulo: `createLogicInspectorController()`

### `editor/inspector/LogicScriptAttachmentController.js`

- Funcoes de modulo: `createLogicScriptAttachmentController()`

### `editor/inspector/MaterialAssignmentController.js`

- Funcoes de modulo: `createMaterialAssignmentController()`

### `editor/inspector/MaterialDropZoneController.js`

- Funcoes de modulo: `createMaterialDropZoneController()`

### `editor/inspector/MaterialInspectorUIController.js`

- Funcoes de modulo: `createMaterialInspectorUIController()`

### `editor/inspector/MaterialPersistenceController.js`

- Funcoes de modulo: `createMaterialPersistenceController()`

### `editor/inspector/MaterialPickerController.js`

- Funcoes de modulo: `createMaterialPickerController()`

### `editor/inspector/MaterialRefreshController.js`

- Funcoes de modulo: `createMaterialRefreshController()`

### `editor/inspector/MaterialSlotController.js`

- Funcoes de modulo: `createMaterialSlotController()`

### `editor/inspector/MaterialTextureController.js`

- Funcoes de modulo: `createMaterialTextureController()`

### `editor/inspector/ModelDeformationController.js`

- Funcoes de modulo: `clamp()`, `createModelDeformationController()`, `sanitizePreset()`, `sanitizeVertexAttribute()`

### `editor/inspector/ModelHierarchyRendererController.js`

- Funcoes de modulo: `createModelHierarchyRendererController()`

### `editor/inspector/ModelMaterialRenderInspectorController.js`

- Funcoes de modulo: `createModelMaterialRenderInspectorController()`

### `editor/inspector/ModelPickerController.js`

- Funcoes de modulo: `createModelPickerController()`

### `editor/inspector/PhysicsInspectorBindingController.js`

- Funcoes de modulo: `createPhysicsInspectorBindingController()`

### `editor/inspector/PhysicsInspectorController.js`

- Funcoes de modulo: `createPhysicsInspectorController()`

### `editor/inspector/RenderInspectorBindingController.js`

- Funcoes de modulo: `createRenderInspectorBindingController()`

### `editor/inspector/RenderMeshController.js`

- Funcoes de modulo: `createRenderMeshController()`

### `editor/inspector/SceneInspectorController.js`

- Funcoes de modulo: `createSceneInspectorController()`

### `editor/inspector/SpeakerAudioInspectorBindingController.js`

- Funcoes de modulo: `createSpeakerAudioInspectorBindingController()`

### `editor/inspector/SpeakerAudioInspectorController.js`

- Funcoes de modulo: `createSpeakerAudioInspectorController()`

### `editor/inspector/TagController.js`

- Funcoes de modulo: `createTagController()`

### `editor/inspector/TextureLayerAnimationActionsController.js`

- Funcoes de modulo: `createTextureLayerAnimationActionsController()`

### `editor/inspector/TextureLayerAnimationController.js`

- Funcoes de modulo: `createTextureLayerAnimationController()`

### `editor/inspector/TextureLayerController.js`

- Funcoes de modulo: `createTextureLayerController()`

### `editor/inspector/TextureLayerPickerController.js`

- Funcoes de modulo: `createTextureLayerPickerController()`

### `editor/inspector/TextureLayerPropertyController.js`

- Funcoes de modulo: `createTextureLayerPropertyController()`

### `editor/inspector/TexturePickerController.js`

- Funcoes de modulo: `createTexturePickerController()`

### `editor/logic/LogicSystem.js`

- Classes: `LogicSystem`

### `editor/logic/NodeRegistry.js`

- Classes: `NodeRegistry`

### `editor/outliner/OutlinerController.js`

- Funcoes de modulo: `createOutlinerController()`

### `editor/outliner/OutlinerRenameController.js`

- Funcoes de modulo: `createOutlinerRenameController()`

### `editor/prefabs/PrefabActionsController.js`

- Funcoes de modulo: `createPrefabActionsController()`

### `editor/prefabs/PrefabEditModeController.js`

- Funcoes de modulo: `createPrefabEditModeController()`

### `editor/prefabs/PrefabViewportDropController.js`

- Funcoes de modulo: `createPrefabViewportDropController()`

### `editor/project/GameControllerDataController.js`

- Funcoes de modulo: `buildDefaultGCData()`, `createGameControllerDataController()`, `normalizeGlobalVariable()`

### `editor/project/GameControllerUIController.js`

- Funcoes de modulo: `createGameControllerUIController()`

### `editor/project/ProjectAssetCreationController.js`

- Funcoes de modulo: `createProjectAssetCreationController()`

### `editor/project/ProjectImportController.js`

- Funcoes de modulo: `createProjectImportController()`

### `editor/project/ProjectLifecycleController.js`

- Funcoes de modulo: `createProjectLifecycleController()`

### `editor/project/ProjectManagerController.js`

- Funcoes de modulo: `createProjectManagerController()`

### `editor/project/ProjectPlayController.js`

- Funcoes de modulo: `createProjectPlayController()`

### `editor/project/ProjectSaveController.js`

- Funcoes de modulo: `createProjectSaveController()`

### `editor/project/ProjectSceneController.js`

- Funcoes de modulo: `createProjectSceneController()`

### `editor/project/ProjectTitleController.js`

- Funcoes de modulo: `createProjectTitleController()`

### `editor/project/ProjectWorkflowBootstrapController.js`

- Funcoes de modulo: `createProjectWorkflowBootstrapController()`

### `editor/selection/RaycastController.js`

- Funcoes de modulo: `createRaycastController()`

### `editor/selection/SelectionController.js`

- Funcoes de modulo: `createSelectionController()`, `isScaleRestrictedType()`

### `editor/selection/SelectionHelpersController.js`

- Funcoes de modulo: `createSelectionHelpersController()`

### `editor/state/PreferencesStore.js`

- Funcoes de modulo: `createDefaultViewportNavigationPreferences()`, `ensurePreferenceSectionCollapse()`, `ensureViewportNavigationPreferences()`, `loadEditorPreferences()`, `normalizeBindingList()`, `safeStorageGet()`, `safeStorageRemove()`, `safeStorageSet()`, `saveEditorPreferences()`

### `editor/state/SelectionStore.js`

- Funcoes de modulo: `addSelectedObjectUUID()`, `clearSelectedObjectUUIDs()`, `getSelectedObjectUUIDs()`, `getSingleSelectedObjectUUID()`, `hasSelectedObjectUUIDs()`, `isSelectedObjectUUID()`, `normalizeSelectionUUIDs()`, `removeSelectedObjectUUID()`, `replaceSelectedObjectUUIDs()`, `toggleSelectedObjectUUID()`

### `editor/theme/ThemeController.js`

- Funcoes de modulo: `applyEditorTheme()`, `applyThemeVariableMap()`, `buildDerivedThemeVariables()`, `clampByte()`, `clearEditorThemeColorOverride()`, `getContrastTextColor()`, `getEditorThemeFields()`, `getEditorThemePresets()`, `hexToRgb()`, `mixHexColors()`, `normalizeEditorTheme()`, `normalizeHexColor()`, `persistThemeSnapshot()`, `resetEditorThemeOverrides()`, `resolveEditorThemeState()`, `rgbToHex()`, `setEditorThemeColor()`, `setEditorThemePreset()`, `withHexAlpha()`

### `editor/theme/ThemePreferencesBootstrapController.js`

- Funcoes de modulo: `createThemePreferencesBootstrapController()`

### `editor/ui/AnchoredPanelController.js`

- Funcoes de modulo: `createAnchoredPanelController()`

### `editor/ui/ContextMenuController.js`

- Funcoes de modulo: `createContextMenuController()`

### `editor/ui/DatabaseEditorPanel.js`

- Funcoes de modulo: `bringPanelToFront()`, `cloneValue()`, `createDatabasePanelContent()`, `createDefaultFieldName()`, `createMainEditorState()`, `createToolbarButton()`, `defaultValueForType()`, `ensureSequentialIds()`, `findPanelByType()`, `focusPanelByType()`, `getDatabaseRuntime()`, `getEditorModal()`, `getItemDisplayName()`, `getWindowRef()`, `inferFieldType()`, `inferSchema()`, `isPlainObject()`, `matchesSearch()`, `mergeFieldType()`, `normalizeFieldType()`, `normalizeItemsToSchema()`, `normalizePath()`, `normalizeSchema()`, `normalizeValueForType()`, `parseDatabaseContent()`, `renderDatabaseEditorPanel()`, `renderDatabaseFieldsPanel()`, `saveDatabaseState()`, `serializeDatabaseItems()`, `showToast()`, `validateFieldRename()`

### `editor/ui/DebugDisplayController.js`

- Funcoes de modulo: `createDebugDisplayController()`

### `editor/ui/EditorFeedbackController.js`

- Funcoes de modulo: `createEditorFeedbackController()`

### `editor/ui/EditorModalController.js`

- Funcoes de modulo: `createEditorModalController()`

### `editor/ui/EditorRuntimeHooksController.js`

- Funcoes de modulo: `createEditorRuntimeHooksController()`

### `editor/ui/FilePickerController.js`

- Funcoes de modulo: `createFilePickerController()`

### `editor/ui/GUIEditorPanel.js`

- Classes: `GUIEditorPanelController`
- Funcoes de modulo: `applyPreviewTextColor()`, `bindViewportInputsOnce()`, `clamp()`, `clampInt()`, `composeColorValue()`, `createColorTextureLayerId()`, `createElement()`, `createGUIEditorPanel()`, `createMaskedIcon()`, `drawNineSliceToCanvas()`, `formatAlphaNumber()`, `formatWidgetTypeLabel()`, `getColorTextureLayerDisplayName()`, `getGameControllerViewportSize()`, `getOpenGUIControllers()`, `getScrollbarArrowClipPath()`, `getWidgetTypeIconPath()`, `isScrollableGUIWidgetType()`, `isTextEditingTarget()`, `normalizeButtonAppearanceMode()`, `normalizeColorTextureBlendMode()`, `normalizeColorTextureLayerPath()`, `normalizeGUISidePaneLayout()`, `normalizeGUISnapSettings()`, `normalizeProjectRoot()`, `parseAlphaChannel()`, `parseColorWithAlpha()`, `parseHexColorValue()`, `parseRgbChannel()`, `parseRgbColorValue()`, `resolveColorLayerTargetMetrics()`, `resolveInsetConstrainedDimension()`, `resolveRelativeStyleDimension()`, `sanitizeColorTextureLayerForEditor()`, `sanitizeColorTextureLayerListForEditor()`, `toHexByte()`

### `editor/ui/ObjectCreationController.js`

- Funcoes de modulo: `createObjectCreationController()`

### `editor/ui/PanelManager.js`

- Classes: `Panel`, `TabGroup`, `Split`, `LayoutManager`
- Funcoes de modulo: `createPanelIconElement()`, `getPanelDisplayName()`, `getPanelIconPath()`

### `editor/ui/Panels.js`

- Funcoes de modulo: `clearEditorConsoleEntries()`, `createConsolePanel()`, `createPanelContent()`, `ensureEditorConsoleBridge()`, `ensureEditorConsoleStore()`, `formatEditorConsoleValue()`, `formatPreferenceScale()`, `getEditorConsoleChannelName()`, `getEditorConsoleEntryKey()`, `initializePreferenceSections()`, `normalizeEditorConsoleMessage()`, `normalizeEditorConsoleSource()`, `pushEditorConsoleEntry()`, `refreshDebugPanel()`, `renderThemePreferenceControls()`, `upsertEditorConsoleEntry()`

### `editor/ui/WorkspaceLayoutController.js`

- Funcoes de modulo: `createWorkspaceLayoutController()`

## Postprocess e Shaders

### `core/postprocess/math/SimplexNoise.js`

- Classes: `SimplexNoise`

### `core/postprocess/passes/GTAOPass.js`

- Classes: `GTAOPass`

### `core/postprocess/passes/N8AO.js`

- Classes: `$e4ca8dcb0218f846$var$FullScreenTriangleGeometry`, `$e4ca8dcb0218f846$export$dcd670d73db751f5`, `$87431ee93b037844$export$2489f9981ab0fa82`, `$05f6997e4b65da14$export$2d57db20b5eb5e0a`

### `core/postprocess/passes/OutlinePass.js`

- Classes: `OutlinePass`

### `core/postprocess/passes/Pass.js`

- Classes: `Pass`, `FullscreenTriangleGeometry`, `FullScreenQuad`

### `core/postprocess/shaders/GTAOShader.js`

- Funcoes de modulo: `generateMagicSquare()`, `generateMagicSquareNoise()`

### `core/postprocess/shaders/PoissonDenoiseShader.js`

- Funcoes de modulo: `generateDenoiseSamples()`, `generatePdSamplePointInitializer()`

## Base 3D (modulos locais)

### `animation/AnimationAction.js`

- Classes: `AnimationAction`

### `animation/AnimationClip.js`

- Classes: `AnimationClip`
- Funcoes de modulo: `getTrackTypeForValueTypeName()`, `parseKeyframeTrack()`

### `animation/AnimationMixer.js`

- Classes: `AnimationMixer`

### `animation/AnimationObjectGroup.js`

- Classes: `AnimationObjectGroup`

### `animation/AnimationUtils.js`

- Classes: `AnimationUtils`
- Funcoes de modulo: `convertArray()`, `flattenJSON()`, `getKeyframeOrder()`, `makeClipAdditive()`, `sortedArray()`, `subclip()`

### `animation/KeyframeTrack.js`

- Classes: `KeyframeTrack`

### `animation/PropertyBinding.js`

- Classes: `Composite`, `PropertyBinding`

### `animation/PropertyMixer.js`

- Classes: `PropertyMixer`

### `animation/tracks/BooleanKeyframeTrack.js`

- Classes: `BooleanKeyframeTrack`

### `animation/tracks/ColorKeyframeTrack.js`

- Classes: `ColorKeyframeTrack`

### `animation/tracks/NumberKeyframeTrack.js`

- Classes: `NumberKeyframeTrack`

### `animation/tracks/QuaternionKeyframeTrack.js`

- Classes: `QuaternionKeyframeTrack`

### `animation/tracks/StringKeyframeTrack.js`

- Classes: `StringKeyframeTrack`

### `animation/tracks/VectorKeyframeTrack.js`

- Classes: `VectorKeyframeTrack`

### `audio/Audio.js`

- Classes: `Audio`

### `audio/AudioAnalyser.js`

- Classes: `AudioAnalyser`

### `audio/AudioContext.js`

- Classes: `AudioContext`

### `audio/AudioListener.js`

- Classes: `AudioListener`

### `audio/PositionalAudio.js`

- Classes: `PositionalAudio`

### `cameras/ArrayCamera.js`

- Classes: `ArrayCamera`

### `cameras/Camera.js`

- Classes: `Camera`

### `cameras/CubeCamera.js`

- Classes: `CubeCamera`

### `cameras/OrthographicCamera.js`

- Classes: `OrthographicCamera`

### `cameras/PerspectiveCamera.js`

- Classes: `PerspectiveCamera`

### `cameras/StereoCamera.js`

- Classes: `StereoCamera`

### `extras/Controls.js`

- Classes: `Controls`

### `extras/core/Curve.js`

- Classes: `Curve`

### `extras/core/CurvePath.js`

- Classes: `CurvePath`

### `extras/core/Interpolations.js`

- Funcoes de modulo: `CatmullRom()`, `CubicBezier()`, `CubicBezierP0()`, `CubicBezierP1()`, `CubicBezierP2()`, `CubicBezierP3()`, `QuadraticBezier()`, `QuadraticBezierP0()`, `QuadraticBezierP1()`, `QuadraticBezierP2()`

### `extras/core/Path.js`

- Classes: `Path`

### `extras/core/Shape.js`

- Classes: `Shape`

### `extras/core/ShapePath.js`

- Classes: `ShapePath`

### `extras/curves/ArcCurve.js`

- Classes: `ArcCurve`

### `extras/curves/CatmullRomCurve3.js`

- Classes: `CatmullRomCurve3`
- Funcoes de modulo: `CubicPoly()`

### `extras/curves/CubicBezierCurve.js`

- Classes: `CubicBezierCurve`

### `extras/curves/CubicBezierCurve3.js`

- Classes: `CubicBezierCurve3`

### `extras/curves/EllipseCurve.js`

- Classes: `EllipseCurve`

### `extras/curves/LineCurve.js`

- Classes: `LineCurve`

### `extras/curves/LineCurve3.js`

- Classes: `LineCurve3`

### `extras/curves/QuadraticBezierCurve.js`

- Classes: `QuadraticBezierCurve`

### `extras/curves/QuadraticBezierCurve3.js`

- Classes: `QuadraticBezierCurve3`

### `extras/curves/SplineCurve.js`

- Classes: `SplineCurve`

### `extras/DataUtils.js`

- Classes: `DataUtils`
- Funcoes de modulo: `_generateTables()`, `fromHalfFloat()`, `toHalfFloat()`

### `extras/Earcut.js`

- Classes: `Earcut`

### `extras/ImageUtils.js`

- Classes: `ImageUtils`

### `extras/lib/earcut.js`

- Funcoes de modulo: `area()`, `compareXYSlope()`, `createNode()`, `cureLocalIntersections()`, `deviation()`, `earcut()`, `earcutLinked()`, `eliminateHole()`, `eliminateHoles()`, `equals()`, `filterPoints()`, `findHoleBridge()`, `flatten()`, `getLeftmost()`, `indexCurve()`, `insertNode()`, `intersects()`, `intersectsPolygon()`, `isEar()`, `isEarHashed()`, `isValidDiagonal()`, `linkedList()`, `locallyInside()`, `middleInside()`, `onSegment()`, `pointInTriangle()`, `pointInTriangleExceptFirst()`, `removeNode()`, `sectorContainsSector()`, `sign()`, `signedArea()`, `sortLinked()`, `splitEarcut()`, `splitPolygon()`, `zOrder()`

### `extras/PMREMGenerator.js`

- Classes: `PMREMGenerator`
- Funcoes de modulo: `_createPlanes()`, `_createRenderTarget()`, `_getBlurShader()`, `_getCommonVertexShader()`, `_getCubemapMaterial()`, `_getEquirectMaterial()`, `_getGGXShader()`, `_setViewport()`

### `extras/ShapeUtils.js`

- Classes: `ShapeUtils`
- Funcoes de modulo: `addContour()`, `removeDupEndPts()`

### `extras/TextureUtils.js`

- Classes: `TextureUtils`
- Funcoes de modulo: `contain()`, `cover()`, `fill()`, `getByteLength()`, `getTextureTypeByteLength()`

### `geometries/BoxGeometry.js`

- Classes: `BoxGeometry`

### `geometries/CapsuleGeometry.js`

- Classes: `CapsuleGeometry`

### `geometries/CircleGeometry.js`

- Classes: `CircleGeometry`

### `geometries/ConeGeometry.js`

- Classes: `ConeGeometry`

### `geometries/CylinderGeometry.js`

- Classes: `CylinderGeometry`

### `geometries/DodecahedronGeometry.js`

- Classes: `DodecahedronGeometry`

### `geometries/EdgesGeometry.js`

- Classes: `EdgesGeometry`

### `geometries/ExtrudeGeometry.js`

- Classes: `ExtrudeGeometry`
- Funcoes de modulo: `toJSON()`

### `geometries/IcosahedronGeometry.js`

- Classes: `IcosahedronGeometry`

### `geometries/LatheGeometry.js`

- Classes: `LatheGeometry`

### `geometries/OctahedronGeometry.js`

- Classes: `OctahedronGeometry`

### `geometries/PlaneGeometry.js`

- Classes: `PlaneGeometry`

### `geometries/PolyhedronGeometry.js`

- Classes: `PolyhedronGeometry`

### `geometries/RingGeometry.js`

- Classes: `RingGeometry`

### `geometries/ShapeGeometry.js`

- Classes: `ShapeGeometry`
- Funcoes de modulo: `toJSON()`

### `geometries/SphereGeometry.js`

- Classes: `SphereGeometry`

### `geometries/TetrahedronGeometry.js`

- Classes: `TetrahedronGeometry`

### `geometries/TorusGeometry.js`

- Classes: `TorusGeometry`

### `geometries/TorusKnotGeometry.js`

- Classes: `TorusKnotGeometry`

### `geometries/TubeGeometry.js`

- Classes: `TubeGeometry`

### `geometries/WireframeGeometry.js`

- Classes: `WireframeGeometry`
- Funcoes de modulo: `isUniqueEdge()`

### `helpers/ArrowHelper.js`

- Classes: `ArrowHelper`

### `helpers/AxesHelper.js`

- Classes: `AxesHelper`

### `helpers/Box3Helper.js`

- Classes: `Box3Helper`

### `helpers/BoxHelper.js`

- Classes: `BoxHelper`

### `helpers/CameraHelper.js`

- Classes: `CameraHelper`
- Funcoes de modulo: `setPoint()`

### `helpers/DirectionalLightHelper.js`

- Classes: `DirectionalLightHelper`

### `helpers/GridHelper.js`

- Classes: `GridHelper`

### `helpers/HemisphereLightHelper.js`

- Classes: `HemisphereLightHelper`

### `helpers/PlaneHelper.js`

- Classes: `PlaneHelper`

### `helpers/PointLightHelper.js`

- Classes: `PointLightHelper`

### `helpers/PolarGridHelper.js`

- Classes: `PolarGridHelper`

### `helpers/SkeletonHelper.js`

- Classes: `SkeletonHelper`
- Funcoes de modulo: `getBoneList()`

### `helpers/SpeakerHelper.js`

- Classes: `SpeakerHelper`

### `helpers/SpotLightHelper.js`

- Classes: `SpotLightHelper`

### `lights/AmbientLight.js`

- Classes: `AmbientLight`

### `lights/DirectionalLight.js`

- Classes: `DirectionalLight`

### `lights/DirectionalLightShadow.js`

- Classes: `DirectionalLightShadow`

### `lights/HemisphereLight.js`

- Classes: `HemisphereLight`

### `lights/Light.js`

- Classes: `Light`

### `lights/LightProbe.js`

- Classes: `LightProbe`

### `lights/LightShadow.js`

- Classes: `LightShadow`

### `lights/PointLight.js`

- Classes: `PointLight`

### `lights/PointLightShadow.js`

- Classes: `PointLightShadow`

### `lights/RectAreaLight.js`

- Classes: `RectAreaLight`

### `lights/SpotLight.js`

- Classes: `SpotLight`

### `lights/SpotLightShadow.js`

- Classes: `SpotLightShadow`

### `loaders/AnimationLoader.js`

- Classes: `AnimationLoader`

### `loaders/AudioLoader.js`

- Classes: `AudioLoader`

### `loaders/BufferGeometryLoader.js`

- Classes: `BufferGeometryLoader`

### `loaders/CompressedTextureLoader.js`

- Classes: `CompressedTextureLoader`

### `loaders/CubeTextureLoader.js`

- Classes: `CubeTextureLoader`

### `loaders/DataTextureLoader.js`

- Classes: `DataTextureLoader`

### `loaders/FileLoader.js`

- Classes: `HttpError`, `FileLoader`

### `loaders/ImageBitmapLoader.js`

- Classes: `ImageBitmapLoader`

### `loaders/ImageLoader.js`

- Classes: `ImageLoader`

### `loaders/Loader.js`

- Classes: `Loader`

### `loaders/LoaderUtils.js`

- Classes: `LoaderUtils`

### `loaders/LoadingManager.js`

- Classes: `LoadingManager`

### `loaders/MaterialLoader.js`

- Classes: `MaterialLoader`

### `loaders/ObjectLoader.js`

- Classes: `ObjectLoader`

### `loaders/TextureLoader.js`

- Classes: `TextureLoader`

### `materials/LineBasicMaterial.js`

- Classes: `LineBasicMaterial`

### `materials/LineDashedMaterial.js`

- Classes: `LineDashedMaterial`

### `materials/Material.js`

- Classes: `Material`

### `materials/MeshBasicMaterial.js`

- Classes: `MeshBasicMaterial`

### `materials/MeshDepthMaterial.js`

- Classes: `MeshDepthMaterial`

### `materials/MeshDistanceMaterial.js`

- Classes: `MeshDistanceMaterial`

### `materials/MeshLambertMaterial.js`

- Classes: `MeshLambertMaterial`

### `materials/MeshMatcapMaterial.js`

- Classes: `MeshMatcapMaterial`

### `materials/MeshNormalMaterial.js`

- Classes: `MeshNormalMaterial`

### `materials/MeshPhongMaterial.js`

- Classes: `MeshPhongMaterial`

### `materials/MeshPhysicalMaterial.js`

- Classes: `MeshPhysicalMaterial`

### `materials/MeshStandardMaterial.js`

- Classes: `MeshStandardMaterial`

### `materials/MeshToonMaterial.js`

- Classes: `MeshToonMaterial`

### `materials/PointsMaterial.js`

- Classes: `PointsMaterial`

### `materials/RawShaderMaterial.js`

- Classes: `RawShaderMaterial`

### `materials/ShaderMaterial.js`

- Classes: `ShaderMaterial`

### `materials/ShadowMaterial.js`

- Classes: `ShadowMaterial`

### `materials/SpriteMaterial.js`

- Classes: `SpriteMaterial`

### `math/Box2.js`

- Classes: `Box2`

### `math/Box3.js`

- Classes: `Box3`
- Funcoes de modulo: `satForAxes()`

### `math/Color.js`

- Classes: `Color`
- Funcoes de modulo: `hue2rgb()`

### `math/ColorManagement.js`

- Funcoes de modulo: `createColorManagement()`, `LinearToSRGB()`, `SRGBToLinear()`

### `math/Cylindrical.js`

- Classes: `Cylindrical`

### `math/Euler.js`

- Classes: `Euler`

### `math/Frustum.js`

- Classes: `Frustum`

### `math/FrustumArray.js`

- Classes: `FrustumArray`

### `math/Interpolant.js`

- Classes: `Interpolant`

### `math/interpolants/CubicInterpolant.js`

- Classes: `CubicInterpolant`

### `math/interpolants/DiscreteInterpolant.js`

- Classes: `DiscreteInterpolant`

### `math/interpolants/LinearInterpolant.js`

- Classes: `LinearInterpolant`

### `math/interpolants/QuaternionLinearInterpolant.js`

- Classes: `QuaternionLinearInterpolant`

### `math/Line3.js`

- Classes: `Line3`

### `math/MathUtils.js`

- Funcoes de modulo: `ceilPowerOfTwo()`, `clamp()`, `damp()`, `degToRad()`, `denormalize()`, `euclideanModulo()`, `floorPowerOfTwo()`, `generateUUID()`, `inverseLerp()`, `isPowerOfTwo()`, `lerp()`, `mapLinear()`, `normalize()`, `pingpong()`, `radToDeg()`, `randFloat()`, `randFloatSpread()`, `randInt()`, `seededRandom()`, `setQuaternionFromProperEuler()`, `smootherstep()`, `smoothstep()`

### `math/Matrix2.js`

- Classes: `Matrix2`

### `math/Matrix3.js`

- Classes: `Matrix3`

### `math/Matrix4.js`

- Classes: `Matrix4`

### `math/Plane.js`

- Classes: `Plane`

### `math/Quaternion.js`

- Classes: `Quaternion`

### `math/Ray.js`

- Classes: `Ray`

### `math/Sphere.js`

- Classes: `Sphere`

### `math/Spherical.js`

- Classes: `Spherical`

### `math/SphericalHarmonics3.js`

- Classes: `SphericalHarmonics3`

### `math/Triangle.js`

- Classes: `Triangle`

### `math/Vector2.js`

- Classes: `Vector2`

### `math/Vector3.js`

- Classes: `Vector3`

### `math/Vector4.js`

- Classes: `Vector4`

### `objects/BatchedMesh.js`

- Classes: `MultiDrawRenderList`, `BatchedMesh`
- Funcoes de modulo: `ascIdSort()`, `copyArrayContents()`, `copyAttributeData()`, `sortOpaque()`, `sortTransparent()`

### `objects/Bone.js`

- Classes: `Bone`

### `objects/Group.js`

- Classes: `Group`

### `objects/InstancedMesh.js`

- Classes: `InstancedMesh`

### `objects/Line.js`

- Classes: `Line`
- Funcoes de modulo: `checkIntersection()`

### `objects/LineLoop.js`

- Classes: `LineLoop`

### `objects/LineSegments.js`

- Classes: `LineSegments`

### `objects/LOD.js`

- Classes: `LOD`

### `objects/Mesh.js`

- Classes: `Mesh`
- Funcoes de modulo: `checkGeometryIntersection()`, `checkIntersection()`

### `objects/Points.js`

- Classes: `Points`
- Funcoes de modulo: `testPoint()`

### `objects/Skeleton.js`

- Classes: `Skeleton`

### `objects/SkinnedMesh.js`

- Classes: `SkinnedMesh`

### `objects/Sprite.js`

- Classes: `Sprite`
- Funcoes de modulo: `transformVertex()`

### `renderers/shaders/DFGLUTData.js`

- Funcoes de modulo: `getDFGLUT()`

### `renderers/shaders/UniformsUtils.js`

- Funcoes de modulo: `cloneUniforms()`, `cloneUniformsGroups()`, `getUnlitUniformColorSpace()`, `mergeUniforms()`

### `renderers/webgl/WebGLAnimation.js`

- Funcoes de modulo: `WebGLAnimation()`

### `renderers/webgl/WebGLAttributes.js`

- Funcoes de modulo: `WebGLAttributes()`

### `renderers/webgl/WebGLBackground.js`

- Funcoes de modulo: `WebGLBackground()`

### `renderers/webgl/WebGLBindingStates.js`

- Funcoes de modulo: `WebGLBindingStates()`

### `renderers/webgl/WebGLBufferRenderer.js`

- Funcoes de modulo: `WebGLBufferRenderer()`

### `renderers/webgl/WebGLCapabilities.js`

- Funcoes de modulo: `WebGLCapabilities()`

### `renderers/webgl/WebGLClipping.js`

- Funcoes de modulo: `WebGLClipping()`

### `renderers/webgl/WebGLCubeMaps.js`

- Funcoes de modulo: `WebGLCubeMaps()`

### `renderers/webgl/WebGLCubeUVMaps.js`

- Funcoes de modulo: `WebGLCubeUVMaps()`

### `renderers/webgl/WebGLExtensions.js`

- Funcoes de modulo: `WebGLExtensions()`

### `renderers/webgl/WebGLGeometries.js`

- Funcoes de modulo: `WebGLGeometries()`

### `renderers/webgl/WebGLIndexedBufferRenderer.js`

- Funcoes de modulo: `WebGLIndexedBufferRenderer()`

### `renderers/webgl/WebGLInfo.js`

- Funcoes de modulo: `WebGLInfo()`

### `renderers/webgl/WebGLLights.js`

- Funcoes de modulo: `shadowCastingAndTexturingLightsFirst()`, `ShadowUniformsCache()`, `UniformsCache()`, `WebGLLights()`

### `renderers/webgl/WebGLMaterials.js`

- Funcoes de modulo: `WebGLMaterials()`

### `renderers/webgl/WebGLMorphtargets.js`

- Funcoes de modulo: `WebGLMorphtargets()`

### `renderers/webgl/WebGLObjects.js`

- Funcoes de modulo: `WebGLObjects()`

### `renderers/webgl/WebGLOutput.js`

- Funcoes de modulo: `WebGLOutput()`

### `renderers/webgl/WebGLProgram.js`

- Funcoes de modulo: `fetchAttributeLocations()`, `filterEmptyLine()`, `generateCubeUVSize()`, `generateDefines()`, `generateEnvMapBlendingDefine()`, `generateEnvMapModeDefine()`, `generateEnvMapTypeDefine()`, `generatePrecision()`, `generateShadowMapTypeDefine()`, `generateVertexExtensions()`, `getEncodingComponents()`, `getLuminanceFunction()`, `getShaderErrors()`, `getTexelEncodingFunction()`, `getToneMappingFunction()`, `handleSource()`, `includeReplacer()`, `loopReplacer()`, `replaceClippingPlaneNums()`, `replaceLightNums()`, `resolveIncludes()`, `unrollLoops()`, `WebGLProgram()`

### `renderers/webgl/WebGLPrograms.js`

- Funcoes de modulo: `WebGLPrograms()`

### `renderers/webgl/WebGLProperties.js`

- Funcoes de modulo: `WebGLProperties()`

### `renderers/webgl/WebGLRenderLists.js`

- Funcoes de modulo: `painterSortStable()`, `reversePainterSortStable()`, `WebGLRenderList()`, `WebGLRenderLists()`

### `renderers/webgl/WebGLRenderStates.js`

- Funcoes de modulo: `WebGLRenderState()`, `WebGLRenderStates()`

### `renderers/webgl/WebGLShader.js`

- Funcoes de modulo: `WebGLShader()`

### `renderers/webgl/WebGLShaderCache.js`

- Classes: `WebGLShaderCache`, `WebGLShaderStage`

### `renderers/webgl/WebGLShadowMap.js`

- Funcoes de modulo: `WebGLShadowMap()`

### `renderers/webgl/WebGLState.js`

- Funcoes de modulo: `WebGLState()`

### `renderers/webgl/WebGLTextures.js`

- Funcoes de modulo: `WebGLTextures()`

### `renderers/webgl/WebGLUniforms.js`

- Classes: `SingleUniform`, `PureArrayUniform`, `StructuredUniform`, `WebGLUniforms`
- Funcoes de modulo: `addUniform()`, `allocTexUnits()`, `arraysEqual()`, `copyArray()`, `flatten()`, `getPureArraySetter()`, `getSingularSetter()`, `parseUniform()`, `setValueM2()`, `setValueM2Array()`, `setValueM3()`, `setValueM3Array()`, `setValueM4()`, `setValueM4Array()`, `setValueT1()`, `setValueT1Array()`, `setValueT2DArray1()`, `setValueT2DArrayArray()`, `setValueT3D1()`, `setValueT3DArray()`, `setValueT6()`, `setValueT6Array()`, `setValueV1f()`, `setValueV1fArray()`, `setValueV1i()`, `setValueV1iArray()`, `setValueV1ui()`, `setValueV1uiArray()`, `setValueV2f()`, `setValueV2fArray()`, `setValueV2i()`, `setValueV2iArray()`, `setValueV2ui()`, `setValueV2uiArray()`, `setValueV3f()`, `setValueV3fArray()`, `setValueV3i()`, `setValueV3iArray()`, `setValueV3ui()`, `setValueV3uiArray()`, `setValueV4f()`, `setValueV4fArray()`, `setValueV4i()`, `setValueV4iArray()`, `setValueV4ui()`, `setValueV4uiArray()`

### `renderers/webgl/WebGLUniformsGroups.js`

- Funcoes de modulo: `WebGLUniformsGroups()`

### `renderers/webgl/WebGLUtils.js`

- Funcoes de modulo: `WebGLUtils()`

### `renderers/WebGL3DRenderTarget.js`

- Classes: `WebGL3DRenderTarget`

### `renderers/WebGLArrayRenderTarget.js`

- Classes: `WebGLArrayRenderTarget`

### `renderers/WebGLCubeRenderTarget.js`

- Classes: `WebGLCubeRenderTarget`

### `renderers/WebGLRenderer.js`

- Classes: `WebGLRenderer`

### `renderers/WebGLRenderTarget.js`

- Classes: `WebGLRenderTarget`

### `renderers/webxr/WebXRController.js`

- Classes: `WebXRController`

### `renderers/webxr/WebXRDepthSensing.js`

- Classes: `WebXRDepthSensing`

### `renderers/webxr/WebXRManager.js`

- Classes: `WebXRManager`

### `scenes/Fog.js`

- Classes: `Fog`

### `scenes/FogExp2.js`

- Classes: `FogExp2`

### `scenes/Scene.js`

- Classes: `Scene`

### `shared/GUIAsset.js`

- Funcoes de modulo: `buildLegacyMargin()`, `clampInteger()`, `clampNumber()`, `clampUnit()`, `getDefaultPivotForAnchor()`, `getGridLayoutChildLocalRects()`, `getPresetByAnchorPivot()`, `getWidgetAnchorEdges()`, `getWidgetAnchorOffsets()`, `getWidgetAnchorPreset()`, `getWidgetColorTextureLayers()`, `getWidgetColorTextureLayerStyle()`, `getWidgetLocalRect()`, `getWidgetLocalRectFromOffsetXY()`, `getWidgetOffsetXY()`, `nearlyEqual()`, `normalizeAssetRelativePath()`, `normalizeBoolean()`, `normalizeButtonAppearanceMode()`, `normalizeColor()`, `normalizeColorTextureBlendMode()`, `normalizeColorTextureLayer()`, `normalizeColorTextureLayersMap()`, `normalizeGridLayoutChildAlignment()`, `normalizeGridLayoutChildSizing()`, `normalizeGridLayoutConstraint()`, `normalizeGridLayoutPadding()`, `normalizeGridLayoutSettings()`, `normalizeGridLayoutSpacing()`, `normalizeGridLayoutStartAxis()`, `normalizeGridLayoutStartCorner()`, `normalizeMarginSource()`, `normalizePanelScrollbarColors()`, `normalizePanelScrollbarSide()`, `normalizeProgressBarDirection()`, `normalizeProgressBarFillMode()`, `normalizeString()`, `normalizeSwitchAppearance()`, `normalizeTextLayout()`, `normalizeVec()`, `normalizeWidgetAnchor()`, `normalizeWidgetMargin()`, `normalizeWidgetPivot()`, `normalizeWidgetType()`, `resolvePanelScrollbarBehavior()`, `resolveWidgetAnchorPreset()`

### `shared/TextureLayerTree.js`

- Funcoes de modulo: `clampInteger()`, `clampNumber()`, `collectTextureLayerLeafEntries()`, `createDefaultRampStops()`, `createDefaultTextureFolder()`, `createDefaultTextureLayer()`, `flattenTextureLayerTree()`, `getTextureLayerInsertionPoint()`, `getTextureLayerNodeByPath()`, `indentTextureLayerNodeByPath()`, `insertTextureLayerNode()`, `isTextureLayerFolder()`, `moveTextureLayerNodeByPath()`, `normalizeColorHex()`, `normalizeLayerName()`, `normalizeLayerOpticsSceneResolution()`, `normalizePath()`, `normalizeRampColors()`, `normalizeRampStops()`, `normalizeTextureLayerAnimation()`, `normalizeTextureLayerCommon()`, `normalizeTextureLayerNode()`, `normalizeTextureLayerTree()`, `normalizeVertexColorAttribute()`, `outdentTextureLayerNodeByPath()`, `parseTextureLayerPath()`, `removeTextureLayerNodeByPath()`, `textureLayerPathToString()`

### `textures/CanvasTexture.js`

- Classes: `CanvasTexture`

### `textures/CompressedArrayTexture.js`

- Classes: `CompressedArrayTexture`

### `textures/CompressedCubeTexture.js`

- Classes: `CompressedCubeTexture`

### `textures/CompressedTexture.js`

- Classes: `CompressedTexture`

### `textures/CubeDepthTexture.js`

- Classes: `CubeDepthTexture`

### `textures/CubeTexture.js`

- Classes: `CubeTexture`

### `textures/Data3DTexture.js`

- Classes: `Data3DTexture`

### `textures/DataArrayTexture.js`

- Classes: `DataArrayTexture`

### `textures/DataTexture.js`

- Classes: `DataTexture`

### `textures/DepthTexture.js`

- Classes: `DepthTexture`

### `textures/ExternalTexture.js`

- Classes: `ExternalTexture`

### `textures/FramebufferTexture.js`

- Classes: `FramebufferTexture`

### `textures/Source.js`

- Classes: `Source`
- Funcoes de modulo: `serializeImage()`

### `textures/Texture.js`

- Classes: `Texture`

### `textures/VideoFrameTexture.js`

- Classes: `VideoFrameTexture`

### `textures/VideoTexture.js`

- Classes: `VideoTexture`

## Vendor e Compat

