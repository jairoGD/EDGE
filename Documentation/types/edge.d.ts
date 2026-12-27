/**
 * EDGE scripting API types.
 *
 * This file exists only for VS Code autocomplete, hover documentation,
 * and basic JavaScript IntelliSense. It does not change runtime behavior.
 */

/** Animation transition policy. `Instant` cuts the previous Replace action and ignores incoming blend-in. */
type EdgeActionInterruptMode = 'Smooth' | 'Responsive' | 'Instant';

/** Animation layer policy: `Replace`, `Overlay`, or `Additive`. */
type EdgeActionPlaybackMode = 'Replace' | 'Overlay' | 'Additive';

/** Sound pulse behavior accepted by `logic.playSound()`. */
type EdgeSoundPlaybackMode = 'play' | 'loop' | 'loop end';

/** Camera projection accepted by camera.projection. Numeric aliases: 0 perspective, 1 orthographic, 2 fisheye. */
type EdgeCameraProjection = 'perspective' | 'orthographic' | 'fisheye' | 0 | 1 | 2;

/** Common case-insensitive names accepted by the raw keyboard helpers. Custom `KeyboardEvent.key` values are also accepted. */
type EdgeKeyboardKey =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M'
  | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T' | 'U' | 'V' | 'W' | 'X' | 'Y' | 'Z'
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'Space' | 'Enter' | 'Tab' | 'Escape' | 'Backspace' | 'Delete' | 'Insert'
  | 'Home' | 'End' | 'PageUp' | 'PageDown'
  | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
  | 'Shift' | 'Control' | 'Alt' | 'AltGraph' | 'Meta'
  | 'CapsLock' | 'NumLock' | 'ScrollLock' | 'Pause' | 'PrintScreen' | 'ContextMenu'
  | 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F10' | 'F11' | 'F12'
  | 'F13' | 'F14' | 'F15' | 'F16' | 'F17' | 'F18' | 'F19' | 'F20' | 'F21' | 'F22' | 'F23' | 'F24';

/** States emitted by GUI widgets and accepted by GUI event polling methods. */
type EdgeGUIEventState =
  | 'click' | 'pressed' | 'hold' | 'released' | 'over' | 'focus' | 'blur' | 'input' | 'change'
  | 'submit' | 'cancel' | 'focus-changed' | 'navigate' | 'widget-created' | 'widget-destroyed';

/** Standard visual state names accepted by `gui.setWidgetStyleState()`. */
type EdgeWidgetStyleState = 'normal' | 'over' | 'click' | 'idle' | 'on' | 'off';

/** Widget kinds created by the GUI Editor and returned by GUI enumeration methods. */
type EdgeWidgetType =
  | 'button' | 'label' | 'panel' | 'sprite' | '3d-viewer' | 'mask'
  | 'grid-layout' | 'directional-pad' | 'gesture-pad' | 'ui-selector'
  | 'slider' | 'progress-bar' | 'switch' | 'tabs' | 'text-input' | 'popover' | 'dropdown';

/** Animation source used by a scene-backed 3D Viewer. */
type Edge3DViewerAnimationMode = 'scene' | 'action';

/** Optional playback changes applied together with a 3D Viewer animation selection. */
interface Edge3DViewerAnimationOptions {
  /** `scene` mirrors the live scene pose; `action` plays actionPath on the viewer clone. */
  mode?: Edge3DViewerAnimationMode;
  play?: boolean;
  loop?: boolean;
  /** Playback multiplier clamped to 0..100. */
  speed?: number;
}

type EdgeTextInputMode = 'disabled' | 'focused' | 'always';

/** Exact field names shared by the Get/Set Widget Value Logic Nodes and the scripting API. */
type EdgeWidgetValueType =
  | 'Position X' | 'Position Y' | 'Width' | 'Height' | 'Rotation'
  | 'Scale X' | 'Scale Y' | 'Opacity' | 'Pivot X' | 'Pivot Y'
  | 'Text' | 'Value' | 'Checked' | 'Active Tab' | 'Active Option';

/** Stable color fields accepted by `gui.setWidgetColor()`. Colors use CSS strings such as `#ff8800` or `rgba(...)`. */
type EdgeWidgetColorField =
  | 'backgroundColor' | 'background'
  | 'color' | 'text'
  | 'borderColor' | 'fillColor'
  | 'checkedColor' | 'uncheckedColor'
  | 'thumbColor' | 'trackColor';

/** Stable destination fields accepted by `gui.bindWidgetField()`. */
type EdgeWidgetDataTargetField =
  | 'text' | 'value' | 'checked' | 'visible' | 'enabled' | 'opacity'
  | 'color' | 'textColor' | 'background' | 'backgroundColor'
  | 'texture' | 'texturePath' | 'sprite'
  | 'minValue' | 'maxValue';

/** Window presentation mode accepted by `logic.System.setDisplayMode()`. */
type EdgeDisplayMode = 'windowed' | 'borderless' | 'fullscreen';

/** Runtime host reported by `logic.System.exitGame()`. */
type EdgeGameEnvironment = 'editor' | 'desktop' | 'browser' | 'unavailable';

interface EdgeExitGameResult {
  success: boolean;
  environment: EdgeGameEnvironment;
  reason?: string;
}

/** Object-local axis accepted by axis, look-at, and angle helpers. */
type EdgeAxisName =
  | '+X Axis' | '-X Axis' | '+Y Axis' | '-Y Axis' | '+Z Axis' | '-Z Axis'
  | '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

/** World-space velocity component tested by `isMoving()`. */
type EdgeMovementAxis = 'All' | 'All Axis' | 'X' | 'Y' | 'Z' | EdgeAxisName;

/** Axes that a look-at operation can rotate. */
type EdgeLookAtRotationAxis = 'All Axis' | 'X Axis' | 'Y Axis' | 'Z Axis';

/** Look-at behavior: full 3D rotation or horizontal-plane-only 2D rotation. */
type EdgeLookAtMode = '3D' | '2D';

/** Front axes supported by horizontal 2D look-at. */
type EdgeLookAt2DFrontAxis = '+X Axis' | '-X Axis' | '+Z Axis' | '-Z Axis' | '+X' | '-X' | '+Z' | '-Z';

/** Variable types supported by runtime and Inspector variables. */
type EdgeVariableType =
  | 'String' | 'Text' | 'Int' | 'Float' | 'Boolean'
  | 'Texture' | 'Sound' | 'Prefab' | 'Model' | 'Material' | 'Scene' | 'Logic' | 'Action'
  | 'Func' | 'Script' | 'Color' | 'URL' | 'Date' | 'Time' | 'DateTime'
  | 'Vector2' | 'Vector3' | 'Database' | 'Font' | 'Video' | 'File'
  | 'Array' | 'Dictionary' | 'Object' | 'JSON' | 'Any';

/** Where save-game data is stored. `auto` chooses the appropriate backend for the current build. */
type EdgeSaveLocation = 'auto' | 'user' | 'executable' | 'project' | 'browser' | 'custom';

interface EdgeSaveGameResult {
  ok: true;
  path: string;
  backend: 'native' | 'file-server' | 'browser';
  location: Exclude<EdgeSaveLocation, 'auto'>;
  slot: number;
  fileName: string;
  savedGlobals: number;
  savedObjects: number;
  savedWidgets: number;
}

interface EdgeLoadGameResult {
  ok: true;
  path: string;
  backend: 'native' | 'file-server' | 'browser';
  location: Exclude<EdgeSaveLocation, 'auto'>;
  slot: number;
  fileName: string;
  appliedGlobals: number;
  appliedObjects: number;
  appliedWidgets: number;
  /** GUI properties refreshed from restored Variable Bindings. */
  appliedBindings: number;
}

/** Euler rotation orders supported by bone transform methods. */
type EdgeRotationOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

/** Transform channels accepted by `setValue()` and `getValue()`. */
type EdgeTransformValueType =
  | 'Local Position' | 'World Position' | 'Local Angle' | 'World Angle'
  | 'Scale' | 'Local Transform' | 'World Transform';

/** Axis masks accepted by position and rotation transform operations. */
type EdgeTransformAxisMode = 'XYZ' | 'X' | 'Y' | 'Z';

/**
 * Selects one renderable model mesh.
 * Use the exact `name` or `uuid` returned by `getMeshes()` / `getMeshNames()`,
 * or a zero-based numeric index. Scene-object names and parent Group names are not valid.
 */
type EdgeMeshReference = string | number | EdgeMeshView;

/** Coordinate space used when reading or writing mesh vertices. */
type EdgeMeshSpace = 'local' | 'world';

interface EdgeMeshAttributeInfo {
  name: string;
  itemSize: number;
  count: number;
  normalized: boolean;
}

interface EdgeMeshMaterialInfo {
  readonly index: number;
  readonly name: string;
  readonly uuid: string;
  readonly type: string;
  readonly visible: boolean;
  readonly transparent: boolean;
  readonly opacity: number;
  readonly alphaTest: number;
  readonly side: number;
  readonly sideName: 'front' | 'back' | 'double';
  readonly depthTest: boolean;
  readonly depthWrite: boolean;
  readonly blending: number;
  readonly wireframe: boolean;
  readonly vertexColors: boolean;
  readonly textureName: string;
}

interface EdgeBoundingBox {
  readonly min: EdgeVector3;
  readonly max: EdgeVector3;
}

interface EdgeBoundingSphere {
  readonly center: EdgeVector3;
  readonly radius: number;
}

interface EdgeMeshVertexInfo {
  readonly index: number;
  readonly position: EdgeVector3;
  readonly normal: EdgeVector3 | null;
  readonly tangent: EdgeQuaternion | null;
  readonly uv: EdgeVector2 | null;
  readonly uv2: EdgeVector2 | null;
  readonly color: EdgeColor | null;
  readonly skinIndex: number[] | null;
  readonly skinWeight: number[] | null;
}

interface EdgeMeshPolygonInfo {
  readonly index: number;
  readonly vertexIndices: number[];
  readonly materialIndex: number;
  readonly materialName: string;
  readonly visible: boolean;
}

/** Safe description of one renderable mesh in a `.model` object. */
interface EdgeMeshInfo {
  index: number;
  name: string;
  uuid: string;
  type: 'mesh' | 'skinned-mesh';
  visible: boolean;
  visibleInHierarchy: boolean;
  vertexCount: number;
  triangleCount: number;
  indexed: boolean;
  attributes: EdgeMeshAttributeInfo[];
  attributeNames: string[];
  materials: EdgeMeshMaterialInfo[];
  materialNames: string[];
  materialCount: number;
  parentName: string;
  isSkinned: boolean;
  hasNormals: boolean;
  hasTangents: boolean;
  hasUV: boolean;
  hasUV2: boolean;
  hasVertexColors: boolean;
  hasSkinning: boolean;
  hasMorphTargets: boolean;
  morphTargetCount: number;
  castShadow: boolean;
  receiveShadow: boolean;
  frustumCulled: boolean;
  renderOrder: number;
  boundingBox: EdgeBoundingBox | null;
  boundingSphere: EdgeBoundingSphere | null;
}

interface EdgeWaterRippleOptions {
  /** Ripple start in engine elapsed seconds. Defaults to the current frame time. */
  startTime?: number;
  /** Maximum world-space radius reached by the ripple. */
  radius?: number;
  /** Strength of the normal perturbation. */
  strength?: number;
  /** Wave cycles per world unit. */
  frequency?: number;
  /** Propagation speed in world units per second. */
  speed?: number;
  /** Radial attenuation exponent. */
  falloff?: number;
  /** Seconds used to fade the ripple in after it starts. */
  fadeInDuration?: number;
  /** Seconds used to fade the ripple out after it reaches its maximum radius. */
  fadeOutDuration?: number;
  /** Optional material slot filter. */
  materialIndex?: number;
  /** Optional Water Ripple node id when a graph contains more than one. */
  nodeId?: string;
}

/** Live view of one renderable mesh. Runtime properties can be read and assigned directly. */
interface EdgeMeshView {
  readonly invalid: boolean;
  readonly index: number;
  readonly name: string;
  readonly uuid: string;
  readonly type: 'mesh' | 'skinned-mesh';
  /** Local visibility flag. Assign directly: `mesh.visible = false`. */
  visible: boolean;
  readonly visibleInHierarchy: boolean;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly numPolygons: number;
  readonly indexed: boolean;
  readonly attributes: EdgeMeshAttributeInfo[];
  readonly attributeNames: string[];
  readonly materials: EdgeMeshMaterialInfo[];
  readonly materialNames: string[];
  readonly materialCount: number;
  readonly numMaterials: number;
  readonly parentName: string;
  readonly isSkinned: boolean;
  readonly hasNormals: boolean;
  readonly hasTangents: boolean;
  readonly hasUV: boolean;
  readonly hasUV2: boolean;
  readonly hasVertexColors: boolean;
  readonly hasSkinning: boolean;
  readonly hasMorphTargets: boolean;
  readonly morphTargetCount: number;
  castShadow: boolean;
  receiveShadow: boolean;
  frustumCulled: boolean;
  renderOrder: number;
  /** Transform relative to the mesh parent inside the model. Components are live and writable. */
  position: EdgeVector3;
  rotation: EdgeVector3;
  scale: EdgeVector3;
  readonly boundingBox: EdgeBoundingBox | null;
  readonly boundingSphere: EdgeBoundingSphere | null;
  hasAttribute(attributeName: string): boolean;
  getMaterialName(materialIndex?: number): string;
  getTextureName(materialIndex?: number): string;
  /** Applies one `.mat` asset from Materials to this exact mesh. Example: `mesh.setMaterial('armor.mat')`. */
  setMaterial(materialRef: string): Promise<boolean>;
  /** Emits a world-space procedural ripple on Water Ripple shader nodes used by this mesh. */
  addWaterRipple(position: Partial<EdgeVector3>, options?: EdgeWaterRippleOptions): number;
  /** Clears active Water Ripple shader impacts used by this mesh. */
  clearWaterRipples(options?: Pick<EdgeWaterRippleOptions, 'materialIndex' | 'nodeId'>): number;
  getVertex(vertexIndex: number, options?: EdgeMeshVertexReadOptions): EdgeMeshVertexInfo | null;
  getVertices(options?: EdgeMeshVertexReadOptions): EdgeVector3[];
  getIndices(): number[];
  getPolygon(polygonIndex: number): EdgeMeshPolygonInfo | null;
  toJSON(): EdgeMeshInfo | null;
}

/** Name/index-addressable collection returned by `self.meshes`. */
interface EdgeMeshCollection extends Iterable<EdgeMeshView> {
  readonly length: number;
  readonly names: string[];
  readonly [index: number]: EdgeMeshView | null;
  [meshName: string]: any;
  get(meshReference: EdgeMeshReference): EdgeMeshView | null;
  has(meshReference: EdgeMeshReference): boolean;
  toArray(): EdgeMeshView[];
}

interface EdgeMeshVertexReadOptions {
  /** Defaults to `local`. World uses the current object transform. */
  space?: EdgeMeshSpace;
  /** Zero-based first vertex. Defaults to `0`. */
  start?: number;
  /** Maximum vertices to return. Defaults to all remaining vertices. */
  count?: number;
}

interface EdgeMeshVertexWriteOptions {
  /** Defaults to `local`. World values are converted back to local geometry space. */
  space?: EdgeMeshSpace;
  /** Zero-based first vertex to replace. Defaults to `0`. */
  start?: number;
  /** Defaults to `true`; set false when doing several edits before recalculating normals yourself. */
  recomputeNormals?: boolean;
}

declare global {
  /** Main scripting API available inside game scripts. */
  const logic: LogicAPI;

  /** Alias for the gameplay scripting API. */
  const edge: LogicAPI;

  /**
   * GUI and widget API. Prefer this namespace for all runtime interface work.
   * Python equivalent: `from edge import gui`.
   */
  const gui: GuiAPI;

  /**
   * The object or widget that owns the current script.
   * Widget scripts expose the exact Inspector `name` and their real widget `type`.
   */
  const self: EdgeScriptOwner;

  /** Input manager exposed to scripts. Use mapped actions or the documented raw keyboard/mouse state. */
  const input: EdgeInputAPI;

  /** Time manager exposed to scripts. */
  const Time: EdgeTimeAPI;

  /** Persistent per-script state object. Use it for values that should survive between frames. */
  const State: Record<string, any>;

  /** Native state machine isolated to the current script attachment. */
  const state: EdgeStateMachineAPI;

  /** Delta time for the current frame, in seconds. */
  const deltaTime: number;

  /**
   * Loads another project script into the current script scope.
   * Useful for shared helpers, similar to a lightweight import.
   */
  function call(scriptPath: string): void;

  /** Linearly interpolates numbers. Values outside the 0-1 amount range extrapolate. */
  function lerp(start: number, end: number, amount: number): number;

  /** Linearly interpolates two Vector2 values and returns a new vector. */
  function lerp(start: EdgeVector2, end: EdgeVector2, amount: number): EdgeVector2;

  /**
   * Linearly interpolates two Vector3 values and returns a new vector without changing either input.
   *
   * @example
   * const target = player.getBone("head").getWorldPosition();
   * cameraRoot.setPosition(lerp(cameraRoot.position, target, 0.1));
   */
  function lerp(start: EdgeVector3, end: EdgeVector3, amount: number): EdgeVector3;

  /**
   * Returns true once at the beginning of each continuous pulse.
   * Calling it every frame keeps the key closed. If one or more engine frames pass
   * without that key being called, the next call starts a new pulse and returns true.
   * This is based on logical frames, not elapsed time, so FPS changes do not affect it.
   *
   * @example
   * if (input.down("Interact") && doOnce("interact")) {
   *   console.log("Runs once per key hold");
   * }
   */
  function doOnce(key?: string | number, options?: EdgeDoOnceOptions): boolean;

  /** Immediately rearms one key, or every key when omitted. */
  function resetDoOnce(key?: string | number): boolean;

  /**
   * Delays the current script event without requiring manual timer updates.
   *
   * In start(), On Click, and other one-shot events without repeat, the function containing wait() receives one delayed pulse.
   * That function resumes from the beginning, so place its side effects after the wait() condition.
   * In update() or fixedUpdate(), it returns false during the delay and true on every later call.
   * With { repeat: true } in any event, the first call returns true immediately. Each successful call starts
   * a cooldown that continues even while wait() is not called. Repeat does not restart one-shot events.
   * Use a unique key when the same script contains multiple waits.
   *
   * @example
   * function start() { if (wait(200, "intro")) console.log("once after 200 ms"); }
   * function update() { if (wait(200, "ready")) movePlayer(); }
   */
  function wait(timeMs?: number, key?: string, options?: EdgeWaitOptions): boolean;

  /** Options overload. Repeat passes immediately, then enforces a cooldown between successful calls. */
  function wait(timeMs?: number, options?: EdgeWaitOptions): boolean;

  /** Clears a wait key; the next wait() call with that key starts a fresh countdown. */
  function resetWait(key?: string): boolean;

  /** Changes the active state of a .logic attached to a target object. */
  function setLogicState(stateName: string, target?: EdgeTargetRef, logicPath?: string): boolean;

  /** Gets the active state display name of a .logic attached to a target object. */
  function getLogicState(target?: EdgeTargetRef, logicPath?: string): string;

  /** Changes the active state of the global .logic. */
  function setGlobalLogicState(stateName: string): boolean;

  /** Gets the active state display name of the global .logic. */
  function getGlobalLogicState(): string;

  /** Called once when the script starts. */
  function start(self?: EdgeGameObject, context?: EdgeScriptContext): void;

  /** Called every frame while the script is active. */
  function update(self?: EdgeGameObject, context?: EdgeScriptContext): void;

  /** Called every physics step while the script is active. */
  function fixedUpdate(self?: EdgeGameObject, context?: EdgeScriptContext): void;

  /** Called when a GUI widget is clicked. */
  function onGUIClick(event: EdgeGUIEvent): void;

  /** Called every physics step while this object is colliding with another object. */
  function onCollision(other: EdgeGameObject): void;

  /** Called once when a collision begins. */
  function onCollisionEnter(other: EdgeGameObject): void;

  /** Called once when a collision ends. */
  function onCollisionExit(other: EdgeGameObject): void;

  /** Called every physics step while this trigger overlaps another object. */
  function onTrigger(other: EdgeGameObject): void;

  /** Called once when another object enters this trigger. */
  function onTriggerEnter(other: EdgeGameObject): void;

  /** Called once when another object exits this trigger. */
  function onTriggerExit(other: EdgeGameObject): void;

  /**
   * Receives messages sent with logic.sendMessage().
   *
   * Example:
   * function onMessage(message) {
   *   if (message.name === "OpenDoor") { ... }
   * }
   */
  function onMessage(message: EdgeLogicMessage): void;
}

/** Direct indexed access to typed Game Controller global variables. */
interface EdgeGlobalVariableMap {
  [variableName: string]: any;
}

interface EdgeBackgroundGradientAPI {
  ColorA: string | number;
  ColorB: string | number;
  mode: 'dynamic' | 'fixed';
  sharpness: number;
}

interface EdgeBackgroundSettings {
  mode?: 'solid' | 'gradient' | 'texture' | 'panorama';
  solidColor?: string | number;
  gradientTopColor?: string | number;
  gradientBottomColor?: string | number;
  gradientMode?: 'dynamic' | 'fixed';
  gradientSharpness?: number;
  texturePath?: string;
  panoramicTexturePath?: string;
  textureLayout?: 'expand' | 'repeat';
}

interface EdgeBackgroundAPI {
  mode: 'solid' | 'gradient' | 'texture' | 'panorama';
  texture: string;
  Ptexture: string;
  textureLayout: 'expand' | 'repeat';
  solidColor: string | number;
  readonly gradient: EdgeBackgroundGradientAPI;
  set(settings: EdgeBackgroundSettings): void;
  clear(): void;
}

interface LogicAPIInternal {
  /** GUI namespace. Prefer `gui` in scripts; this property exists for code that needs an explicit reference. */
  readonly gui: GuiAPI;
  /** Input API. Same object as the global `input`. */
  readonly input: EdgeInputAPI;
  /** Atmospheric scene time in hours, clamped to 0-24. Requires the Atmospheric scene method for visible changes. */
  TimeOfDay: number;
  /**
   * Fast indexed access to Game Controller global variables. Assignments preserve existing types;
   * assigning a missing name creates an Auto-typed runtime variable.
   * @example logic.globalvar['score'] += 1;
   */
  readonly globalvar: EdgeGlobalVariableMap;

  /** Audio API. */
  Audio: EdgeAudioAPI;

  /** Camera API. */
  Camera: EdgeCameraAPI;
  background: EdgeBackgroundAPI;

  /** Sprite object animation and layer controls. */
  Sprite: EdgeSpriteAPI;

  /** Four-wheel vehicle API used by the Car logic node. */
  Car: EdgeCarAPI;

  /** System API, including scenes, display, time scale, and messages. */
  System: EdgeSystemAPI;

  /** Returns an object's world position. */
  getPosition(obj: EdgeGameObject | string): EdgeVector3;

  /** Returns an object's rotation. */
  getRotation(obj: EdgeGameObject | string): EdgeVector3;

  /** Returns an object's scale. */
  getScale(obj: EdgeGameObject | string): EdgeVector3;

  /** Returns a local/world axis vector from an object or axis name. */
  getAxisVector(targetOrAxis: EdgeTargetRef | string, axisName?: EdgeAxisName): EdgeVector3;

  /** Casts a ray and returns hit information. */
  raycast(targetOrOptions: EdgeTargetRef | EdgeRaycastOptions, options?: EdgeRaycastOptions): EdgeRaycastResult | null;

  /**
   * Checks physics velocity or transform movement.
   * @param target Object reference, such as `logic.getObject('Player')`.
   * @param threshold Minimum speed in world units/second. Default: `0.1`.
   * @param axis World-space axis/direction. Default: `'All'`. Examples: `'X'`, `'+X'`, `'-Z'`.
   * @example
   * const player = logic.getObject('Player');
   * if (logic.isMoving(player, 0.5, '+X')) console.log('Moving right');
   */
  isMoving(target: EdgeTargetRef, threshold?: number, axis?: EdgeMovementAxis): boolean;

  /** Returns the screen position of an object. */
  getScreenPosition(target: EdgeTargetRef): EdgeVector2 | null;

  /** Returns normalized canvas coordinates; (0, 0) is top-left and (1, 1) is bottom-right. Values may exceed 0..1 off-screen. */
  getNormalizedScreenPosition(target: EdgeTargetRef): EdgeVector2 | null;
  /** Moves an object to normalized canvas coordinates at its current camera depth. Recalculate after a resize to keep its screen position fixed. */
  setNormalizedScreenPosition(target: EdgeTargetRef, x: number, y: number): boolean;

  /** Returns true when a target is visible on screen. */
  isOnScreen(targetOrOptions: EdgeTargetRef | EdgeOnScreenOptions, options?: EdgeOnScreenOptions): boolean;

  // Object lookup and hierarchy

  /**
   * Returns the currently active scene camera object, or null.
   * @example
   * const camera = logic.getActiveCamera();
   */
  getActiveCamera(): EdgeCamera | null;
  /** Switch the active gameplay camera by object, name, UUID, or tag. */
  setCamera(target: EdgeTargetRef): boolean;

  /** Finds one object by name, uuid, or object reference. */
  getObject(reference: EdgeTargetRef): EdgeGameObject | null;

  /** Returns all game objects in the current scene. */
  getObjects(): EdgeGameObject[];

  /**
   * Returns the first object with the given tag.
   * @example
   * const player = logic.getObjectByTag('player');
   */
  getObjectByTag(tag: string): EdgeGameObject | null;

  /** Returns all objects with the given tag. */
  getObjectsByTag(tag: string): EdgeGameObject[];

  /**
   * Returns a Game Controller variable value, or fallback when it does not exist.
   * @example
   * const score = logic.getGlobalVariable('score', 0);
   */
  getGlobalVariable(variableName: string, fallback?: any): any;

  /** Creates a runtime global variable. Set saveEnabled to include it in saveGame(). */
  createGlobalVariable(variableName: string, initialValue?: any, variableType?: EdgeVariableType | 'Auto', saveEnabled?: boolean, debugEnabled?: boolean): boolean;

  /** Enables or disables save-game persistence for an existing global variable. */
  setGlobalVariableSaveEnabled(variableName: string, saveEnabled?: boolean): boolean;

  /** Returns true when the Game Controller defines the variable. */
  hasGlobalVariable(variableName: string): boolean;

  /** Returns the names of all Game Controller variables. */
  getGlobalVariableNames(): string[];

  /** Returns an object variable value, or fallback when it does not exist. */
  getObjectVariable(target: EdgeTargetRef, variableName: string, fallback?: any): any;

  /** Updates an existing object variable, preserving its configured type. */
  setObjectVariable(target: EdgeTargetRef, variableName: string, value: any): boolean;

  /** Returns true when the target object defines the variable. */
  hasObjectVariable(target: EdgeTargetRef, variableName: string): boolean;

  /** Returns the names of all variables defined by the target object. */
  getObjectVariableNames(target: EdgeTargetRef): string[];

  /** Returns safe metadata for every renderable mesh in a model object. */
  getMeshes(target: EdgeTargetRef): EdgeMeshInfo[];

  /** Returns safe metadata for one mesh selected by name, UUID, or index. */
  getMesh(target: EdgeTargetRef, meshReference?: EdgeMeshReference): EdgeMeshInfo | null;

  /** Returns mesh names in render traversal order. */
  getMeshNames(target: EdgeTargetRef): string[];

  /** Returns true when the target contains the requested render mesh. */
  hasMesh(target: EdgeTargetRef, meshReference?: EdgeMeshReference): boolean;

  /** Returns a live read-only mesh view. */
  getMeshView(target: EdgeTargetRef, meshReference?: EdgeMeshReference): EdgeMeshView | null;

  /** Returns geometry vertices in local space by default. */
  getMeshVertices(target: EdgeTargetRef, meshReference?: EdgeMeshReference, options?: EdgeMeshVertexReadOptions): EdgeVector3[];

  /** Returns position, normal, UV, color, tangent, and skin data for one vertex. */
  getMeshVertex(target: EdgeTargetRef, meshReference?: EdgeMeshReference, vertexIndex?: number, options?: EdgeMeshVertexReadOptions): EdgeMeshVertexInfo | null;

  /** Returns the geometry index buffer, or an empty array for non-indexed meshes. */
  getMeshIndices(target: EdgeTargetRef, meshReference?: EdgeMeshReference): number[];

  /** Returns one triangle and its material/vertex indices. */
  getMeshPolygon(target: EdgeTargetRef, meshReference?: EdgeMeshReference, polygonIndex?: number): EdgeMeshPolygonInfo | null;

  /**
   * Sends a logic message.
   *
   * Parameters are message name, optional content, then optional target.
   * Omitting the target broadcasts across scripts and Logic Nodes.
   */
  sendMessage(
    messageName: string,
    content?: any,
    target?: EdgeTargetRef | EdgeTargetRef[] | null
  ): EdgeMessageResult;

  /**
   * Consume one matching message queued for the currently running script.
   * Content and sender are optional filters.
   * @example if (logic.receiveMessage('startDialog')) { state.change('WAIT'); }
   */
  receiveMessage(
    messageName: string,
    content?: any,
    sender?: EdgeTargetRef | null
  ): boolean;

  /** Content of the last message consumed by receiveMessage() in this script. */
  getReceivedMessageContent(): any;

  /** Returns whether an object reference is still valid. */
  isValid(target: EdgeTargetRef): boolean;

  /** Checks whether a target has a tag. */
  checkTag(target: EdgeTargetRef, tag: string): boolean;

  /** Returns the name of a target. */
  getName(target: EdgeTargetRef): string;

  /** Returns the visibility state of a target. */
  getVisibility(target: EdgeTargetRef): boolean;

  /** Returns the parent of a target. */
  getParent(target: EdgeTargetRef): EdgeGameObject | null;

  /** Returns the first child of a target. */
  getChild(target: EdgeTargetRef): EdgeGameObject | null;

  /** Returns a child by index. */
  getChildAt(target: EdgeTargetRef, index?: number): EdgeGameObject | null;

  /** Returns the number of children. */
  getChildCount(target: EdgeTargetRef): number;

  /** Returns all children. */
  getChildList(target: EdgeTargetRef): EdgeGameObject[];

  /**
   * Returns the distance between two objects or positions. Set is2D to true to ignore height.
   * @example
   * const distance = logic.getDistance(player, enemy);
   */
  getDistance(a: EdgeTargetRef | EdgeVector3, b: EdgeTargetRef | EdgeVector3, is2D?: boolean): number;

  /** Returns an angle from one target to another. */
  getAngleBy(reference: EdgeTargetRef, target: EdgeTargetRef, options?: Record<string, any>): number;

  // Logic and messages

  /**
   * Executes a .logic graph from script.
   *
   * Use "global" or no target for the global logic graph.
   * Use an object as target to execute logic attached to that object.
   */
  runLogic(targetOrScope?: 'global' | EdgeTargetRef | null, logicName?: string, options?: Record<string, any>): boolean;

  /** Loads a .dialogue asset using a path relative to the project others folder. */
  loadDialogue(dialoguePath: string): Promise<Record<string, any>>;

  /**
   * Loads mutable rows from an EDGE .db asset. Format fields are nested objects.
   * The path is relative to others and .db is optional. Mutations are runtime-only.
   */
  loadDatabase(databasePath: string, forceReload?: boolean): Promise<Record<string, any>[]>;

  /** Preloads a prefab and its runtime assets. The path is relative to prefabs and .prefab is optional. */
  loadPrefab(prefabPath: string, forceReload?: boolean): Promise<boolean>;

  /** Calls a JavaScript or Python script function; trailing arguments are forwarded positionally. */
  callScriptFunction(scriptPath: string, functionName: string, target?: EdgeTargetRef | null, ...args: any[]): Promise<any>;

  /** Changes the active state of a .logic attached to a target object. */
  setLogicState(target: EdgeTargetRef | 'global' | null, stateName: string, logicPath?: string): boolean;

  /** Gets the active state display name of a .logic attached to a target object. */
  getLogicState(target: EdgeTargetRef, logicPath?: string): string;

  /** Changes the active state of the global .logic. */
  setGlobalLogicState(stateName: string): boolean;

  /** Gets the active state display name of the global .logic. */
  getGlobalLogicState(): string;

  /** Reads a named value such as World Position, Rotation, Scale, or custom supported values. */
  getValue(target: EdgeTargetRef, valueType?: EdgeTransformValueType): any;

  // Materials and colors

  /** Gets a material slot color. */
  getColor(target: EdgeTargetRef, slotIndex?: number): EdgeColor | null;

  // Audio, prefabs, save/load

  /**
   * Plays a sound from the project's `sounds` folder.
   * Do not include `sounds/` in the recommended asset path.
   * Arguments after soundPath are positional. `play` plays once, `loop` restarts
   * on every call, and `loop end` keeps the current loop running while applying
   * the latest mutable arguments without restarting it.
   * @example
   * logic.playSound('ambience/wind.mp3', 'loop end', null, false, 0.8);
   */
  playSound(
    soundPath: string,
    mode?: EdgeSoundPlaybackMode,
    origin?: EdgeTargetRef | EdgeVector3 | null,
    spatial?: boolean,
    volume?: number,
    playbackRate?: number,
    refDistance?: number,
    maxDistance?: number,
    rolloffFactor?: number,
    distanceModel?: 'linear' | 'inverse' | 'exponential',
    coneInner?: number,
    coneOuter?: number,
    coneOuterGain?: number,
    offset?: EdgeVector3 | null,
    ignoreMissing?: boolean
  ): any;

  /**
   * Spawns a prefab from the project.
   * @example
   * const enemy = await logic.spawnPrefab('prefabs/enemy.prefab', { position: { x: 0, y: 0, z: 5 } });
   */
  spawnPrefab(prefabPath: string, options?: EdgeSpawnPrefabOptions): EdgeGameObject | Promise<EdgeGameObject | null> | null;

  /** Saves every variable marked for Save/Load. Use `custom` with directory for an explicit folder. */
  saveGame(fileName?: string, slot?: number, location?: EdgeSaveLocation, directory?: string): Promise<EdgeSaveGameResult>;

  /** Loads variables from the same file name, slot, location, and directory used by saveGame(). */
  loadGame(fileName?: string, slot?: number, location?: EdgeSaveLocation, directory?: string): Promise<EdgeLoadGameResult>;

  // Physics and character

  /** Checks whether an object is grounded. */
  isGrounded(obj: EdgeGameObject, distance?: number): boolean;

  /** Character ground check. */
  isGround(target: EdgeTargetRef, distance?: number): boolean;

  /**
   * Runs the configurable player camera controller.
   * `startAngle` uses degrees and is applied when the controller initializes or this value changes.
   * @example logic.playerCamera('Main Camera', self, { startAngle: [-15, 180, 0] });
   */
  playerCamera(camera: EdgeTargetRef, player: EdgeTargetRef, options?: EdgePlayerCameraOptions): any;

  /**
   * Applies Mouse Look continuously to the root target. Only the root's local rotation is
   * modified; a parented camera merely inherits the resulting world transform.
   * @example logic.mouseLook(self, { startAngle: [-15, 180, 0], mouseSensitivity: 0.002 });
   */
  mouseLook(root: EdgeTargetRef, options?: EdgeMouseLookOptions): EdgeMouseLookResult | null;

  /**
   * Sets one Mouse Look controller angle in degrees as `[pitch, yaw, roll]`.
   * Omit `angle` to clear the controller so its next call reapplies `startAngle`.
   */
  setMouseLookAngle(root: EdgeTargetRef, angle?: [number, number, number] | EdgeVector3 | null, controlId?: string): boolean;

  // GUI widgets and interfaces

  /** Gets one GUI interface by id, name, or interface reference. */
  getInterface(ref: EdgeInterfaceRef): EdgeGUIInterface | null;
  /** Lists GUI interfaces. Returned references can be passed directly to interface methods. */
  getInterfaceList(options?: EdgeInterfaceListOptions): EdgeGUIInterface[];
  /** Counts GUI interfaces, optionally filtering by visibility. */
  getInterfaceCount(options?: EdgeInterfaceListOptions): number;
  /** Returns whether an interface currently participates in rendering. */
  isInterfaceVisible(ref: EdgeInterfaceRef): boolean;
  /** Shows or hides one interface without changing the visibility of the others. */
  setInterfaceVisible(ref: EdgeInterfaceRef, visible: boolean): boolean;
  /**
   * Gets a live GUI widget by id, logicName, name, or widget reference.
   * Read Inspector fields directly: Slider/Progress Bar `widget.value`, Switch
   * `widget.checked`, Text Input `widget.text`, Tabs `widget.activeTabIndex`,
   * and Dropdown `widget.activeOptionIndex`.
   * @example
   * const sliderValue = gui.getWidget('volume_slider')?.value;
   */
  getWidget(ref: EdgeWidgetRef): EdgeWidget | null;
  /** Lists widgets in one interface, or every interface when interfaceRef is omitted. */
  getWidgetList(interfaceRef?: EdgeInterfaceRef | null, options?: EdgeWidgetListOptions): EdgeWidget[];
  /** Counts widgets using the same filters as getWidgetList(). */
  getWidgetCount(interfaceRef?: EdgeInterfaceRef | null, options?: EdgeWidgetListOptions): number;
  /** Gets a zero-based widget from one interface. */
  getWidgetByIndex(interfaceRef: EdgeInterfaceRef, index: number, options?: EdgeWidgetListOptions): EdgeWidget | null;
  /** Gets a widget by id, logicName, or name within one interface. */
  getWidgetByName(interfaceRef: EdgeInterfaceRef, name: string, options?: EdgeWidgetListOptions): EdgeWidget | null;
  /** Lists widgets of an exact GUI Editor type. */
  getWidgetsByType(type: EdgeWidgetType, interfaceRef?: EdgeInterfaceRef | null, options?: EdgeWidgetListOptions): EdgeWidget[];
  /** Returns the exact GUI Editor widget type, or an empty string when missing. */
  getWidgetType(ref: EdgeWidgetRef): EdgeWidgetType | '';
  /** Tests the exact GUI Editor widget type. */
  isWidgetType(ref: EdgeWidgetRef, type: EdgeWidgetType): boolean;
  /**
   * Reads a field using the same names and behavior as the Get Widget Value Logic Node.
   * For example: `gui.getWidgetValue('volume_slider', 'Value')`.
   */
  getWidgetValue(ref: EdgeWidgetRef, valueType: EdgeWidgetValueType): any;
  /**
   * Updates a field using the same names and behavior as the Set Widget Value Logic Node.
   * For example: `gui.setWidgetValue('panel', 'Position X', 120)`.
   */
  setWidgetValue(ref: EdgeWidgetRef, valueType: EdgeWidgetValueType, value: any): boolean;
  /** Returns an Inspector variable from a widget, or fallback when it does not exist. */
  getWidgetVariable(ref: EdgeWidgetRef, variableName: string, fallback?: any): any;
  /** Updates an existing widget Inspector variable while preserving its configured type. */
  setWidgetVariable(ref: EdgeWidgetRef, variableName: string, value: any): boolean;
  /** Returns true when the widget defines the Inspector variable. */
  hasWidgetVariable(ref: EdgeWidgetRef, variableName: string): boolean;
  /** Returns all Inspector variable names defined by the widget. */
  getWidgetVariableNames(ref: EdgeWidgetRef): string[];
  getWidgetParent(ref: EdgeWidgetRef): EdgeWidget | null;
  getWidgetChildCount(ref: EdgeWidgetRef): number;
  getWidgetChildByIndex(ref: EdgeWidgetRef, index: number): EdgeWidget | null;
  getWidgetChildByName(ref: EdgeWidgetRef, name: string): EdgeWidget | null;
  getWidgetChildList(ref: EdgeWidgetRef): EdgeWidget[];
  /** Returns the widget rectangle in GUI reference-viewport coordinates. */
  getWidgetRect(ref: EdgeWidgetRef): EdgeRect | null;
  /** Returns the widget rectangle in actual browser/window screen pixels. */
  getWidgetScreenRect(ref: EdgeWidgetRef): EdgeRect | null;
  getWidgetChildRect(ref: EdgeWidgetRef, childRefOrIndex?: EdgeWidgetRef | number | string, relativeToRef?: EdgeWidgetRef | null, options?: Record<string, any>): EdgeRect | null;
  getWidgetChildRects(ref: EdgeWidgetRef, relativeToRef?: EdgeWidgetRef | null, options?: Record<string, any>): EdgeWidgetChildRect[];
  getPanelChildRect(ref: EdgeWidgetRef, childRefOrIndex?: EdgeWidgetRef | number | string, relativeToRef?: EdgeWidgetRef | null): EdgeRect | null;
  getGridLayoutChildRect(ref: EdgeWidgetRef, childRefOrIndex?: EdgeWidgetRef | number | string, relativeToRef?: EdgeWidgetRef | null): EdgeRect | null;
  /** Centers a decorative widget on the selected widget. Pass null to hide it. Does not change GUI focus or selection. */
  selectionIndicator(indicatorRef: EdgeWidgetRef, selectedRef?: EdgeWidgetRef | null, reveal?: boolean, scrollParent?: EdgeWidgetRef | null): boolean;
  getTabsPageRect(ref: EdgeWidgetRef, childRefOrIndex?: EdgeWidgetRef | number | string, relativeToRef?: EdgeWidgetRef | null): EdgeRect | null;
  getDropdownOptionRect(ref: EdgeWidgetRef, childRefOrIndex?: EdgeWidgetRef | number | string, relativeToRef?: EdgeWidgetRef | null): EdgeRect | null;
  guiScreenToLocalPoint(x?: number, y?: number): EdgeVector2;
  guiLocalToScreenPoint(x?: number, y?: number): EdgeVector2;
  /** Reveals a direct child using the smallest required scroll. Example: `gui.scrollWidgetToChild(grid, selectedSlot)`. */
  scrollWidgetToChild(ref: EdgeWidgetRef, childRef: EdgeWidgetRef, options?: EdgeScrollToChildOptions): boolean;
  /** Moves a Panel or Grid Layout scroll position by pixel amounts. */
  scrollWidgetBy(ref: EdgeWidgetRef, dx?: number, dy?: number, options?: EdgeScrollByOptions): boolean;
  /** Returns pixel, maximum, and normalized scroll positions. */
  getWidgetScroll(ref: EdgeWidgetRef): EdgeWidgetScrollState;
  /** Sets an absolute pixel scroll position, or normalized values when `percent` is true. */
  setWidgetScroll(ref: EdgeWidgetRef, options: EdgeSetWidgetScrollOptions): boolean;
  /** Returns the visible child range and live references to its visible children. */
  getVisibleChildRange(ref: EdgeWidgetRef): EdgeVisibleChildRange;
  createWidget(options: EdgeCreateWidgetOptions): EdgeWidget | null;
  /** Deep-clones a saved Widget Prefab and returns the live root widget of the independent runtime copy. */
  createWidgetFromPrefab(prefabRef: string, parentRef?: EdgeWidgetRef | null, idPrefix?: string, interfaceRef?: EdgeInterfaceRef | null): EdgeWidget | null;
  cloneWidget(ref: EdgeWidgetRef, options?: EdgeCreateWidgetOptions): EdgeWidget | null;
  destroyWidget(ref: EdgeWidgetRef): boolean;
  clearWidgetChildren(ref: EdgeWidgetRef, options?: Record<string, any>): any;
  setWidgetParent(ref: EdgeWidgetRef, parentRef: EdgeWidgetRef): any;
  getWidgetSiblingIndex(ref: EdgeWidgetRef): number;
  setWidgetSiblingIndex(ref: EdgeWidgetRef, index: number): any;
  setGridLayoutSettings(ref: EdgeWidgetRef, options: EdgeGridLayoutOptions): any;
  refreshWidgetLayout(ref?: EdgeWidgetRef | null): any;
  /**
   * Stores cloned runtime metadata on a widget.
   * This does not change position, size, text, colors, or any visual property.
   * Assign properties on `gui.getWidget(ref)` or use `setWidgetColor()` for visible changes.
   */
  setWidgetData(ref: EdgeWidgetRef, key: string, value: any): boolean;
  /** Reads metadata previously stored by `setWidgetData()`. */
  getWidgetData(ref: EdgeWidgetRef, key: string, fallback?: any): any;
  /** Removes one metadata key, or all widget metadata when `key` is omitted. */
  clearWidgetData(ref: EdgeWidgetRef, key?: string): boolean;
  /**
   * Maps a dotted source path, such as `player.health`, to a widget destination field.
   * Call `applyDataToWidget()` afterward with the source object.
   */
  bindWidgetField(ref: EdgeWidgetRef, sourceKey: string, targetField: EdgeWidgetDataTargetField): boolean;
  /**
   * Applies fields immediately, or follows bindings created with `bindWidgetField()`.
   * This is intended for content/state data; assign `widget.position` or `widget.size` for layout.
   */
  applyDataToWidget(ref: EdgeWidgetRef, data: EdgeWidgetDataPatch): boolean;
  /** Reads any appearance value. Dotted paths such as `buttonStates.over.backgroundColor` are supported. */
  getWidgetAppearance(ref: EdgeWidgetRef, propertyPath: string, fallback?: any): any;
  /** Updates any appearance value and refreshes the rendered widget immediately. */
  setWidgetAppearance(ref: EdgeWidgetRef, propertyPath: string, value: any): boolean;
  /** Returns a live, indexable Texture Layer collection for one color/appearance field. */
  getWidgetTextureLayers(ref: EdgeWidgetRef, propertyPath?: string): EdgeWidgetTextureLayerCollection;
  setWidgetTextureLayers(ref: EdgeWidgetRef, propertyPath: string, layers: Record<string, any>[]): boolean;
  getWidgetTextureLayerProperty(ref: EdgeWidgetRef, propertyPath: string, layerIndex: number, propertyName: string, fallback?: any): any;
  setWidgetTextureLayerProperty(ref: EdgeWidgetRef, propertyPath: string, layerIndex: number, propertyName: string, value: any): boolean;
  addWidgetTextureLayer(ref: EdgeWidgetRef, propertyPath: string, layer?: Record<string, any>): EdgeWidgetTextureLayer | null;
  removeWidgetTextureLayer(ref: EdgeWidgetRef, propertyPath: string, layerIndex?: number): boolean;
  /** Selects a runtime visual state: `normal`, `over`, `click`, `idle`, `on`, or `off`. */
  setWidgetStyleState(ref: EdgeWidgetRef, state: EdgeWidgetStyleState): boolean;
  /** Changes a supported color field using a CSS color string. */
  setWidgetColor(ref: EdgeWidgetRef, field: EdgeWidgetColorField, color: string): boolean;
  setSpriteWidgetTint(ref: EdgeWidgetRef, color: EdgeColor): any;
  setWidgetClass(ref: EdgeWidgetRef, className: string): any;
  /** Animates position, opacity, and/or scale from their current values. */
  animateWidget(ref: EdgeWidgetRef, options: EdgeWidgetAnimationOptions): boolean;
  setFocusedWidget(ref: EdgeWidgetRef, options?: Record<string, any>): any;
  /** Focuses the real Text Input element. Set selectAll to select its current text. */
  focusTextInput(ref: EdgeWidgetRef, selectAll?: boolean): boolean;
  /** Removes keyboard focus from a Text Input. */
  blurTextInput(ref: EdgeWidgetRef): boolean;
  /** Clears Text Input text and emits its input event. */
  clearTextInput(ref: EdgeWidgetRef): boolean;
  /** Returns true only while the real Text Input element owns keyboard focus. */
  isTextInputFocused(ref: EdgeWidgetRef): boolean;
  getFocusedWidget(): EdgeWidget | null;
  clearGuiFocus(): any;
  setDefaultFocus(ref: EdgeWidgetRef): any;
  setFocusNavigation(ref: EdgeWidgetRef, options: Record<string, any>): any;
  setFocusScope(ref?: EdgeWidgetRef | null): any;
  getFocusScope(): EdgeWidget | null;
  isWidgetFocused(ref: EdgeWidgetRef): boolean;
  /** Returns true during the requested event frame. The `over` state remains true while the cursor is over the widget. */
  widgetEvent(ref: EdgeWidgetRef, state?: EdgeGUIEventState): boolean;
  /**
   * Polls `click`, `hold`, `released`, or `over` (default: `click`). `over` is continuous while hovered.
   * @example
   * if (gui.widgetClicked('btn_attack', 'click')) self.playAction('Player/attack', 1, false, 'Instant');
   */
  widgetClicked(ref: EdgeWidgetRef, state?: EdgeGUIEventState): boolean;
  /** Returns true during the script frame in which the widget was released. */
  widgetReleased(ref: EdgeWidgetRef): boolean;
  /** Returns true during frames while a widget is held. */
  widgetHeld(ref: EdgeWidgetRef): boolean;
  /** Returns true while a Button, Directional Pad, or Gesture Pad has an active pointer press. */
  isWidgetPressed(ref: EdgeWidgetRef): boolean;
  /** Returns true while the pointer is over an enabled widget. */
  isWidgetHovered(ref: EdgeWidgetRef): boolean;
  /** Returns the latest event for a widget in the current script frame. */
  getLastWidgetEvent(ref?: EdgeWidgetRef | null): EdgeGUIEvent | null;
  getFocusNeighbor(direction: EdgeFocusDirection, options?: Record<string, any>): EdgeWidget | null;
  moveGuiFocus(direction: EdgeFocusDirection, options?: Record<string, any>): any;
  activateFocusedWidget(state?: EdgeGUIEventState): any;
  setInputContext(name?: string): any;
  getInputContext(): string;
  pushUiContext(name: string): any;
  popUiContext(expectedName?: string): any;
  getActiveUiContext(): string;
  lockWidgetGroup(ref?: EdgeWidgetRef | null): any;
  /**
   * Returns Slider position normalized to `0..1`, independent of its configured range.
   * To read the actual Inspector Value field, use `gui.getWidget(ref).value`.
   */
  getSliderWidgetPercent(ref: EdgeWidgetRef): number;
  /** Sets slider position from normalized `0..1`. */
  setSliderWidgetPercent(ref: EdgeWidgetRef, percent: number): boolean;
  /** Returns a Directional Pad snapshot. X/Y and magnitude are normalized; up is negative Y. */
  getDirectionalPadState(ref: EdgeWidgetRef): EdgeDirectionalPadState;
  /** Returns the live horizontal Directional Pad axis from -1 (left) to 1 (right). */
  getDirectionalPadX(ref: EdgeWidgetRef): number;
  /** Returns the live vertical Directional Pad axis from -1 (up) to 1 (down). */
  getDirectionalPadY(ref: EdgeWidgetRef): number;
  /**
   * Returns all normalized live Gesture Pad inputs. One finger drives drag; two or more drive pan, zoom, and rotation.
   * @example Python camera rotation and zoom using the live widget properties:
   * ```python
   * cameraRoot.rotate(pad.dragY * 3, pad.dragX * 3, 0)
   * gameCamera.applyMovement(0, 0, pad.zoom * 5)
   * ```
   * The first line rotates the camera root from one-finger drag. The second moves the camera on local Z from pinch zoom.
   */
  getGesturePadState(ref: EdgeWidgetRef): EdgeGesturePadState;
  /** Returns the one-finger horizontal/vertical drag input from -1 to 1. */
  getGesturePadDragX(ref: EdgeWidgetRef): number;
  getGesturePadDragY(ref: EdgeWidgetRef): number;
  /** Returns the two-or-more-finger pan input from -1 to 1. */
  getGesturePadPanX(ref: EdgeWidgetRef): number;
  getGesturePadPanY(ref: EdgeWidgetRef): number;
  /** Returns the current signed zoom axis from -1 to 1; 0 is neutral. */
  getGesturePadZoom(ref: EdgeWidgetRef): number;
  /** Returns the signed rotation input from -1 to 1. */
  getGesturePadRotation(ref: EdgeWidgetRef): number;
  getGridLayoutWidgetChildCount(ref: EdgeWidgetRef): number;
  getGridLayoutWidgetChildByIndex(ref: EdgeWidgetRef, index: number): EdgeWidget | null;
  getGridLayoutWidgetChildByName(ref: EdgeWidgetRef, name: string): EdgeWidget | null;
  /** Selects a project-relative .model asset and switches the 3D Viewer to Model Asset mode. */
  set3DViewerWidgetModel(ref: EdgeWidgetRef, modelPath: string): boolean;
  /** Selects a live scene object by object reference, name, or UUID and switches to Scene Object mode. */
  set3DViewerWidgetSceneObject(ref: EdgeWidgetRef, objectReference: EdgeTargetRef | null): boolean;
  /** Selects a .action. In Scene Object mode, omit the path or use mode: 'scene' to mirror the scene animation. */
  set3DViewerWidgetAnimation(ref: EdgeWidgetRef, actionPath?: string, options?: Edge3DViewerAnimationOptions): boolean;
  set3DViewerWidgetAnimationSpeed(ref: EdgeWidgetRef, speed: number): boolean;
  set3DViewerWidgetLoop(ref: EdgeWidgetRef, loop: boolean): boolean;
  set3DViewerWidgetPlayback(ref: EdgeWidgetRef, isPlaying: boolean): boolean;
  setSpriteWidgetAnimation(ref: EdgeWidgetRef, animationName: string): any;
  setSpriteWidgetTexture(ref: EdgeWidgetRef, texturePath: string): any;
  /** Sets the simple texture override. Pass an empty path to render the Sprite's Composite layers again. */
  setSpriteWidgetSimpleTexture(ref: EdgeWidgetRef, texturePath: string): any;
  setSpriteWidgetFrameRange(ref: EdgeWidgetRef, animationName: string, startFrame: number, endFrame: number): any;
  setSpriteWidgetAnimationFps(ref: EdgeWidgetRef, animationName: string, fps: number): any;
  setSpriteWidgetLoop(ref: EdgeWidgetRef, animationName: string, loop: boolean): any;
  setSpriteWidgetFlip(ref: EdgeWidgetRef, flipX: boolean, flipY: boolean): any;
  getSpriteWidgetCurrentFrame(ref: EdgeWidgetRef, animationName: string): number;
  setSpriteWidgetFrame(ref: EdgeWidgetRef, frame: number, options?: Record<string, any>): any;
  stopSpriteWidgetAnimation(ref: EdgeWidgetRef, animationName: string): any;
  setSpriteWidgetPlayback(ref: EdgeWidgetRef, isPlaying: boolean, options?: Record<string, any>): any;
  /**
   * Returns Progress Bar fill normalized to `0..1`, independent of its range.
   * To read the actual Inspector Value field, use `gui.getWidget(ref).value`.
   */
  getProgressBarWidgetPercent(ref: EdgeWidgetRef): number;
  /** Sets progress from normalized `0..1`. */
  setProgressBarWidgetPercent(ref: EdgeWidgetRef, percent: number): boolean;
  /** Returns the current fill endpoint in GUI reference-viewport coordinates. */
  getProgressBarWidgetFillEnd(ref: EdgeWidgetRef): EdgeVector2;
  setProgressBarWidgetMin(ref: EdgeWidgetRef, minValue: number): boolean;
  setProgressBarWidgetMax(ref: EdgeWidgetRef, maxValue: number): boolean;

  /** Replaces the active GUI interface. */
  setInterface(ref: EdgeInterfaceRef): any;

  /** Adds an interface on top of the current GUI stack. */
  addInterface(ref: EdgeInterfaceRef): any;

  /** Removes an interface from the GUI stack. */
  removeInterface(ref: EdgeInterfaceRef): any;

  /** Sets the cursor texture. */
  setCursor(texturePath: string): any;

  /** Sets mouse position when supported by the runtime. */
  setMousePosition(x: number, y: number): boolean;

  /** Gets current mouse position. */
  getMousePosition(): EdgeVector2;
}

/**
 * Dedicated runtime GUI namespace. It contains all widget, layout, focus,
 * interface, cursor, and widget-event methods; it deliberately excludes world
 * object APIs from `logic`.
 */
type GuiAPI = Pick<LogicAPIInternal,
  | 'getInterface' | 'getInterfaceList' | 'getInterfaceCount' | 'isInterfaceVisible' | 'setInterfaceVisible'
  | 'getWidget' | 'getWidgetList' | 'getWidgetCount' | 'getWidgetByIndex' | 'getWidgetByName' | 'getWidgetsByType' | 'getWidgetType' | 'isWidgetType'
  | 'getWidgetValue' | 'setWidgetValue'
  | 'getWidgetVariable' | 'setWidgetVariable' | 'hasWidgetVariable' | 'getWidgetVariableNames'
  | 'getWidgetParent' | 'getWidgetChildCount' | 'getWidgetChildByIndex' | 'getWidgetChildByName' | 'getWidgetChildList'
  | 'getWidgetRect' | 'getWidgetScreenRect' | 'getWidgetChildRect' | 'getWidgetChildRects' | 'getPanelChildRect' | 'getGridLayoutChildRect' | 'selectionIndicator' | 'getTabsPageRect' | 'getDropdownOptionRect'
  | 'guiScreenToLocalPoint' | 'guiLocalToScreenPoint' | 'scrollWidgetToChild' | 'scrollWidgetBy' | 'getWidgetScroll' | 'setWidgetScroll' | 'getVisibleChildRange'
  | 'createWidget' | 'createWidgetFromPrefab' | 'cloneWidget' | 'destroyWidget' | 'clearWidgetChildren' | 'setWidgetParent' | 'getWidgetSiblingIndex' | 'setWidgetSiblingIndex' | 'setGridLayoutSettings'
  | 'refreshWidgetLayout'
  | 'setWidgetData' | 'getWidgetData' | 'clearWidgetData' | 'bindWidgetField' | 'applyDataToWidget'
  | 'getWidgetAppearance' | 'setWidgetAppearance' | 'getWidgetTextureLayers' | 'setWidgetTextureLayers' | 'getWidgetTextureLayerProperty' | 'setWidgetTextureLayerProperty' | 'addWidgetTextureLayer' | 'removeWidgetTextureLayer'
  | 'setWidgetStyleState' | 'setWidgetColor' | 'setSpriteWidgetTint' | 'setWidgetClass' | 'animateWidget'
  | 'setFocusedWidget' | 'getFocusedWidget' | 'clearGuiFocus' | 'setDefaultFocus' | 'setFocusNavigation' | 'setFocusScope' | 'getFocusScope' | 'isWidgetFocused' | 'getFocusNeighbor' | 'moveGuiFocus' | 'activateFocusedWidget'
  | 'focusTextInput' | 'blurTextInput' | 'clearTextInput' | 'isTextInputFocused'
  | 'setInputContext' | 'getInputContext' | 'pushUiContext' | 'popUiContext' | 'getActiveUiContext' | 'lockWidgetGroup'
  | 'widgetEvent' | 'widgetClicked' | 'widgetReleased' | 'widgetHeld' | 'isWidgetPressed' | 'isWidgetHovered' | 'getLastWidgetEvent'
  | 'getSliderWidgetPercent' | 'setSliderWidgetPercent' | 'getDirectionalPadState' | 'getDirectionalPadX' | 'getDirectionalPadY' | 'getGesturePadState' | 'getGesturePadDragX' | 'getGesturePadDragY' | 'getGesturePadPanX' | 'getGesturePadPanY' | 'getGesturePadZoom' | 'getGesturePadRotation' | 'getGridLayoutWidgetChildCount' | 'getGridLayoutWidgetChildByIndex' | 'getGridLayoutWidgetChildByName'
  | 'set3DViewerWidgetModel' | 'set3DViewerWidgetSceneObject' | 'set3DViewerWidgetAnimation' | 'set3DViewerWidgetAnimationSpeed' | 'set3DViewerWidgetLoop' | 'set3DViewerWidgetPlayback'
  | 'setSpriteWidgetAnimation' | 'setSpriteWidgetTexture' | 'setSpriteWidgetSimpleTexture' | 'setSpriteWidgetFrameRange' | 'setSpriteWidgetAnimationFps' | 'setSpriteWidgetLoop' | 'setSpriteWidgetFlip' | 'getSpriteWidgetCurrentFrame' | 'setSpriteWidgetFrame' | 'stopSpriteWidgetAnimation' | 'setSpriteWidgetPlayback'
  | 'getProgressBarWidgetPercent' | 'setProgressBarWidgetPercent' | 'getProgressBarWidgetFillEnd' | 'setProgressBarWidgetMin' | 'setProgressBarWidgetMax'
  | 'setInterface' | 'addInterface' | 'removeInterface' | 'setCursor' | 'setMousePosition' | 'getMousePosition'
> & {
  /** Shows or hides the mouse cursor. */
  setCursorVisible(visible: boolean): any;

  /** Sends a message only to scripts attached to the target widget. */
  sendWidgetMessage(widget: EdgeWidgetRef, messageName: string, content?: any, options?: EdgeMessageOptions): EdgeWidgetMessageResult;
};

type LogicAPI = Omit<LogicAPIInternal, keyof GuiAPI | 'gui'>;

interface EdgeSystemAPI {
  /** Sets the 2D zoom factor of the gameplay viewport. */
  zoom(factor: number): boolean;
  /** Pans towards a normalized point of the original game frame. */
  centerOn(x: number, y: number): boolean;

  /** Returns the current scene path. */
  getCurrentScenePath(): string;

  /** Loads another scene. */
  setScene(scenePath: string, options?: { activateInitialCamera?: boolean }): Promise<EdgeSceneLoadResult>;

  /** Reloads the current scene. */
  reloadScene(options?: { activateInitialCamera?: boolean }): Promise<EdgeSceneLoadResult>;

  /** Sets a zero-based post-process filter index enabled or disabled. Returns false when the index does not exist. */
  setPostProcessFilterEnabled(index: number, enabled: boolean): boolean;

  /** Enables a zero-based post-process filter index. Returns false when the index does not exist. */
  enablePostProcessFilter(index: number): boolean;

  /** Disables a zero-based post-process filter index. Returns false when the index does not exist. */
  disablePostProcessFilter(index: number): boolean;

  /** Sets global time scale. */
  setTimeScale(scale: number): boolean;

  /** Gets global time scale. */
  getTimeScale(): number;

  /** Gets current delta time. */
  getDeltaTime(): number;

  /** Stops play mode in the editor or closes the standalone game window. */
  exitGame(): Promise<EdgeExitGameResult>;

  /** Changes display mode, such as windowed/fullscreen when supported. */
  setDisplayMode(mode: EdgeDisplayMode): Promise<{ success: boolean; mode: EdgeDisplayMode; reason?: string }>;
}

interface EdgeObjectAPI {
  /** Enable or disable one collision mask layer (index 0..15). */
  setCollisionMask(target: EdgeTargetRef, layer: number, enabled: boolean): boolean;
  /** Enable or disable one collision group layer (index 0..15). */
  setCollisionGroup(target: EdgeTargetRef, layer: number, enabled: boolean): boolean;
  spawnPrefab(prefabPath: string, options?: EdgeSpawnPrefabOptions): EdgeGameObject | Promise<EdgeGameObject | null> | null;
  getObject(reference: EdgeTargetRef): EdgeGameObject | null;
  getObjects(): EdgeGameObject[];
  getObjectByTag(tag: string): EdgeGameObject | null;
  getObjectsByTag(tag: string): EdgeGameObject[];
  getVariable(target: EdgeTargetRef, variableName: string, fallback?: any): any;
  setVariable(target: EdgeTargetRef, variableName: string, value: any): boolean;
  hasVariable(target: EdgeTargetRef, variableName: string): boolean;
  getVariableNames(target: EdgeTargetRef): string[];
  getMeshes(target: EdgeTargetRef): EdgeMeshInfo[];
  getMesh(target: EdgeTargetRef, meshReference?: EdgeMeshReference): EdgeMeshInfo | null;
  getMeshNames(target: EdgeTargetRef): string[];
  hasMesh(target: EdgeTargetRef, meshReference?: EdgeMeshReference): boolean;
  getMeshView(target: EdgeTargetRef, meshReference?: EdgeMeshReference): EdgeMeshView | null;
  getMeshVertices(target: EdgeTargetRef, meshReference?: EdgeMeshReference, options?: EdgeMeshVertexReadOptions): EdgeVector3[];
  getMeshVertex(target: EdgeTargetRef, meshReference?: EdgeMeshReference, vertexIndex?: number, options?: EdgeMeshVertexReadOptions): EdgeMeshVertexInfo | null;
  getMeshIndices(target: EdgeTargetRef, meshReference?: EdgeMeshReference): number[];
  getMeshPolygon(target: EdgeTargetRef, meshReference?: EdgeMeshReference, polygonIndex?: number): EdgeMeshPolygonInfo | null;
  getAxisVector(targetOrAxis: EdgeTargetRef | string, axisName?: EdgeAxisName): EdgeVector3;
  setPosition(target: EdgeTargetRef, value: Partial<EdgeVector3>, options?: EdgeSetTransformOptions): any;
  setRotation(target: EdgeTargetRef, value: Partial<EdgeVector3>, options?: EdgeSetTransformOptions): any;
  moveTo(target: EdgeTargetRef, destination: Partial<EdgeVector3>, options?: EdgeMoveToOptions): any;
  /** Example: `api.isMoving(player, 0.5, '+X')`. Threshold is measured in world units/second. */
  isMoving(target: EdgeTargetRef, threshold?: number, axis?: EdgeMovementAxis): boolean;
  raycast(targetOrOptions: EdgeTargetRef | EdgeRaycastOptions, options?: EdgeRaycastOptions): EdgeRaycastResult | null;
  getScreenPosition(target: EdgeTargetRef): EdgeVector2 | null;
  getNormalizedScreenPosition(target: EdgeTargetRef): EdgeVector2 | null;
  setNormalizedScreenPosition(target: EdgeTargetRef, x: number, y: number): boolean;
  isOnScreen(targetOrOptions: EdgeTargetRef | EdgeOnScreenOptions, options?: EdgeOnScreenOptions): boolean;
  setVisibility(target: EdgeTargetRef, invisible?: boolean, includeChildren?: boolean): any;
  setActive(target: EdgeTargetRef, active?: boolean, options?: Record<string, any>): any;
  setEnabled(target: EdgeTargetRef, enabled: boolean, options?: Record<string, any>): any;
  destroy(target: EdgeTargetRef, options?: Record<string, any>): any;
  setDynamics(target: EdgeTargetRef, options?: Record<string, any>): any;
  setValue(target: EdgeTargetRef, valueType: EdgeTransformValueType, value: any, influence?: number): any;
  getValue(target: EdgeTargetRef, valueType?: EdgeTransformValueType): any;
  setColor(target: EdgeTargetRef, slotIndex: number, color: EdgeColor, influence?: number): any;
  getColor(target: EdgeTargetRef, slotIndex?: number): EdgeColor | null;
  getOwner(): EdgeGameObject | null;
  getBone(target: EdgeTargetRef, boneName: string): EdgeBone | null;
  getBoneByIndex(target: EdgeTargetRef, index?: number): EdgeBone | null;
  getBones(target: EdgeTargetRef, recursive?: boolean): EdgeBone[];
  getRootBones(target: EdgeTargetRef): EdgeBone[];
  getBoneCount(target: EdgeTargetRef): number;
  hasBone(target: EdgeTargetRef, boneName: string): boolean;
  resetBonePose(target: EdgeTargetRef): boolean;
  isValid(target: EdgeTargetRef): boolean;
  checkTag(target: EdgeTargetRef, tag: string): boolean;
  getName(target: EdgeTargetRef): string;
  getVisibility(target: EdgeTargetRef): boolean;
  getParent(target: EdgeTargetRef): EdgeGameObject | null;
  getChild(target: EdgeTargetRef): EdgeGameObject | null;
  getChildAt(target: EdgeTargetRef, childIndex?: number): EdgeGameObject | null;
  getChildCount(target: EdgeTargetRef): number;
  getChildList(target: EdgeTargetRef): EdgeGameObject[];
  getDistance(a: EdgeTargetRef | EdgeVector3, b: EdgeTargetRef | EdgeVector3, is2D?: boolean): number;
  getAngleBy(reference: EdgeTargetRef, target: EdgeTargetRef, options?: Record<string, any>): number;
  /** Rotates target toward an object/name/world position using regular ordered parameters. */
  lookAt(target: EdgeTargetRef, focus: EdgeLookAtTarget, front?: EdgeAxisName, rotationAxis?: EdgeLookAtRotationAxis, influence?: number, turnSpeed?: number, mode?: EdgeLookAtMode): boolean;
  /** Horizontal-plane-only look-at, equivalent to the 2D LOOK AT node. */
  lookAt2D(target: EdgeTargetRef, focus: EdgeLookAtTarget, front?: EdgeLookAt2DFrontAxis, influence?: number, turnSpeed?: number): boolean;
  /** Alias for lookAt2D(). */
  faceTarget(target: EdgeTargetRef, focus: EdgeLookAtTarget, front?: EdgeLookAt2DFrontAxis, influence?: number, turnSpeed?: number): boolean;
  /** Replaces one mesh or every mesh inside a group. targetModelRef defaults to the target object's model. */
  replaceMesh(target: EdgeTargetRef, srcModelRef: string, srcMeshName: string, targetMeshName: string, targetModelRef?: string): any;
  setParent(target: EdgeTargetRef, parent?: EdgeTargetRef | null, options?: EdgeParentOptions): any;
  clearParent(target: EdgeTargetRef, options?: EdgeParentOptions): any;
}

interface EdgeAudioAPI {
  /** Stops sounds matching the provided options. */
  stop(options?: Record<string, any>): any;

  /** Stops all sounds. */
  stopAll(): any;
}

interface EdgeSpriteAPI {
  play(target: EdgeTargetRef, name: string, restart?: boolean): boolean;
  setDirection(target: EdgeTargetRef, index: number): boolean;
  setSpeed(target: EdgeTargetRef, name: string, speed: number): boolean;
  setLoop(target: EdgeTargetRef, name: string, loop: boolean): boolean;
  setFrame(target: EdgeTargetRef, frame: number): boolean;
  setLayerVisible(target: EdgeTargetRef, animationName: string, layer: string | number, visible: boolean): boolean;
  getLayerVisible(target: EdgeTargetRef, animationName: string, layer: string | number): boolean;
  getState(target: EdgeTargetRef, animationName?: string): { animation: string; visible: boolean; direction: number; frame: number; speed: number; loop: boolean };
  getCompletion(target: EdgeTargetRef): { animation: string; finished: boolean; atLastFrame: boolean };
}

interface EdgeCameraAPI {
  /** Sets the active camera. */
  setActive(target: EdgeTargetRef, source?: string, controlId?: string, explicit?: boolean): boolean;
  /** Projection of the active camera. Accepts names or 0/1/2. */
  projection: EdgeCameraProjection;
  projectionType: EdgeCameraProjection;
  fov: number;
  near: number;
  far: number;
  aspect: number;
  zoom: number;
  focalLength: number;
  orthographicSize: number;
  fisheyeFov: number;
  fisheyeZoom: number;
  fisheyeEdgeFeather: number;
  fisheyeResolution: number;
  fixedAspect: boolean;
  resolutionWidth: number;
  resolutionHeight: number;
  showFOV: boolean;
}

interface EdgeCarAPI {
  /** Configure a four-wheel car. Call once or each frame; omitted wheels are placed automatically. */
  drive(
    chassis: EdgeTargetRef,
    frontLeft?: EdgeTargetRef | null, frontRight?: EdgeTargetRef | null,
    rearLeft?: EdgeTargetRef | null, rearRight?: EdgeTargetRef | null,
    horizontal?: string | number, vertical?: string | number,
    handbrake?: string | boolean | number, automatic?: boolean,
    shiftUp?: string | boolean | number, shiftDown?: string | boolean | number,
    forwardAxis?: '+Z' | '-Z', wheelRadius?: number, suspensionLength?: number,
    suspensionStiffness?: number, suspensionDamping?: number,
    rollStrength?: number, grip?: number, maxSpeed?: number, acceleration?: number,
    brakeForce?: number, handbrakeForce?: number, maxSteering?: number, steerSpeed?: number
  ): boolean;
}

interface EdgeCharacterAPI {
  isGround(target: EdgeTargetRef, distance?: number): boolean;
  jump(target: EdgeTargetRef, jumpForce?: number, maxJumps?: number): any;
  controller(target: EdgeTargetRef, options?: EdgeCharacterControllerOptions): any;
  characterController(target: EdgeTargetRef, options?: EdgeCharacterControllerOptions): any;
  playerCamera(camera: EdgeTargetRef, player: EdgeTargetRef, options?: EdgePlayerCameraOptions): any;
}

interface EdgeInputAPI {
  /**
   * True while an Input Mapping action is held. This expects an action name, not a physical key.
   * @example if (input.down('Fire')) { ... }
   */
  down(actionName: string): boolean;

  /**
   * True only during the frame an Input Mapping action starts. This expects an action name.
   * @example if (input.pressed('Jump')) self.jump();
   */
  pressed(actionName: string): boolean;

  /** True only during the frame an Input Mapping action is released. This expects an action name. */
  released(actionName: string): boolean;

  /** True while any keyboard key, mouse button, or gamepad button is held, including typing in a Text Input. */
  anyDown(): boolean;

  /** True for one frame when any key/button is pressed, including GUI clicks and typing in a Text Input. */
  anyPressed(): boolean;

  /** True for one frame when any keyboard key, mouse button, or gamepad button is released. */
  anyReleased(): boolean;

  /** Reads a named axis from Input Mapping and returns a value from -1 to 1. */
  axis(name: string): number;

  /** Reads a named 2D axis from Input Mapping. Example: `const move = input.axis2('Move');`. */
  axis2(name: string): EdgeVector2;

  /** True while one physical keyboard key is held. Unlike `down()`, this does not use Input Mapping. */
  keyboardDown(key: EdgeKeyboardKey | (string & {})): boolean;

  /** True only on the frame a physical key is pressed. Unlike `pressed()`, this does not use Input Mapping. */
  keyboardPressed(key: EdgeKeyboardKey | (string & {})): boolean;

  /** True only on the frame a physical key is released. Unlike `released()`, this does not use Input Mapping. */
  keyboardReleased(key: EdgeKeyboardKey | (string & {})): boolean;

  /** True while a raw mouse button is held: 0 left, 1 middle, 2 right. */
  mouseDown(button?: number): boolean;

  /** True only on the frame a raw mouse button is pressed: 0 left, 1 middle, 2 right. */
  mousePressed(button?: number): boolean;

  /** True only on the frame a raw mouse button is released: 0 left, 1 middle, 2 right. */
  mouseReleased(button?: number): boolean;

  /** Requests pointer lock when supported. */
  requestPointerLock?(): void;

  /** Raw key state. Prefer keyboardDown/keyboardPressed/keyboardReleased unless direct collection access is required. */
  readonly keys: ReadonlyMap<string, boolean>;
  readonly keysPressed: ReadonlySet<string>;
  readonly keysReleased: ReadonlySet<string>;

  /** Current raw mouse state. Frame-based fields reset after every engine update. */
  readonly mouse: EdgeMouseState;
}

interface EdgeMouseState {
  /** Canvas-relative cursor position in pixels. */
  x: number;
  y: number;
  /** Mouse movement accumulated during the current frame; resets to zero after the frame. */
  readonly dx: number;
  readonly dy: number;
  /** Native wheel delta accumulated during the current frame: negative is up, positive is down. */
  readonly wheel: number;
  /** True only during a frame that received upward/downward wheel movement. */
  readonly wheelUp: boolean;
  readonly wheelDown: boolean;
  /** True while the game canvas owns pointer lock. */
  readonly locked: boolean;
  /** Raw button state collections. Button numbers: 0 left, 1 middle, 2 right. */
  readonly buttons: ReadonlyMap<number, boolean>;
  readonly buttonsPressed: ReadonlySet<number>;
  readonly buttonsReleased: ReadonlySet<number>;
}

interface EdgeTimeAPI {
  /** Seconds since the previous frame. */
  deltaTime: number;

  /** Seconds since play started. */
  elapsedTime: number;

  /** Global time scale. */
  scale?: number;
}

interface EdgeStateMachineAPI {
  /** True after `start()` and before `stop()`. */
  readonly active: boolean;
  /** Current state name without the `state_` prefix. */
  readonly current: string | null;
  /** Previous state name, or null before the first transition. */
  readonly previous: string | null;
  /** Seconds spent in the current state. */
  readonly elapsed: number;
  /** Number of completed executions of the current state. */
  readonly frames: number;

  /** Activates the machine and selects `state_<initialState>`. */
  start(initialState: string): boolean;
  /** Stops execution without deleting the current state name. */
  stop(): boolean;
  /** Queues a transition after the current state function finishes. */
  change(nextState: string): boolean;
  /** Executes the current `state_<name>` function once. Call from `update()`. */
  run(): boolean;
  /** True only during the first execution after entering the current state. */
  entered(): boolean;
  /** Tests the current state name. */
  isCurrent(stateName: string): boolean;
  /** Tests whether `state_<stateName>` exists in this script. */
  has(stateName: string): boolean;
  /** Lists every detected `state_...` function in this script. */
  available(): string[];
}

interface EdgeBlendShapeMap {
  [name: string]: number | null;
}

interface EdgeAnimator {
  readonly state: string;
  readonly fromState: string;
  readonly normalizedTime: number;
  readonly isBlending: boolean;
  readonly speed: number;
  /** State and influence of a named layer. Omit the name for Base. */
  getLayerState(layer?: string): { state: string; fromState: string; normalizedTime: number; isBlending: boolean; speed: number; weight: number };
  isInState(name: string, layer?: string): boolean;
  justStarted(name?: string, layer?: string): boolean;
  justFinished(name?: string, layer?: string): boolean;
  justLooped(name?: string, layer?: string): boolean;
  justFinishedBlend(layer?: string): boolean;
  setSpeed(speed: number): boolean;
  setSpeed(stateName: string, speed: number, layer?: string): boolean;
}

/** Live 16-layer collision bitset. Index 0 is the first square in the inspector. */
interface EdgeCollisionLayers {
  /** Read or toggle one collision layer while the game is running. */
  [index: number]: boolean;
  readonly length: 16;
  /** Current layers packed into a 16-bit integer. */
  readonly bits: number;
}

interface EdgeGameObject {
  /** Inspector variables support direct indexed access: `self['Health'] += 1` or `logic.getObject('Player')['Health'] = 100`. */
  [variableName: string]: any;
  uuid?: string;
  name?: string;
  type?: string;
  /** Sprite object animations, accessed by name. Only one animation is shown at a time. */
  animation?: Record<string, { visible: boolean; speed: number; layer: Record<string | number, boolean> }>;
  /** Select a sprite animation and optionally restart it. */
  play?(name: string, restart?: boolean): boolean;
  /** Select a zero-based direction row (0 to directions - 1). */
  setDirection?(index: number): boolean;
  /** Set a sprite animation's signed playback multiplier (1 = normal, 0 = paused, negative = reverse). */
  setAnimationSpeed?(name: string, speed: number): boolean;
  /** Set looping for a sprite animation. */
  setSpriteLoop?(name: string, loop: boolean): boolean;
  /** Set the active direction's one-based sprite sheet frame. */
  setSpriteFrame?(frame: number): boolean;
  /** Read completion and highest-numbered-frame status for the active sprite animation. */
  getSpriteCompletion?(): { finished: boolean; atLastFrame: boolean };
  /** Show or hide a sprite layer by name or zero-based index. */
  setLayerVisible?(animationName: string, layer: string | number, visible: boolean): boolean;
  /** Runtime controller for the assigned .anmtr, when available. */
  readonly animator: EdgeAnimator | null;
  /** Enables or disables runtime processing, physics, scripts, and rendering. */
  enabled?: boolean;
  invisible?: boolean;
  runtimeInvisible?: boolean;
  tags?: string[];
  vars?: EdgeVariable[];
  scripts?: any[];
  parent?: EdgeGameObject | null;
  children?: EdgeGameObject[];
  body?: any;
  /** Internal Three.js root. Loaded mesh names are also exposed as read-only bracket shortcuts. */
  mesh?: any;
  /** Canonical live mesh collection: `self.meshes['Body']`. */
  readonly meshes: EdgeMeshCollection | null;
  readonly meshCount: number;
  readonly meshNames: string[];
  /** Live blend shape weights by name; assigning changes this model instance. */
  readonly blendShape: EdgeBlendShapeMap;
  /** Effective whole-object visibility. Assign directly to show or hide this object. */
  visible: boolean;
  /** True after the object has been removed from the engine. */
  readonly invalid: boolean;
  /** Flat read-only snapshot of all descendants. */
  readonly childrenRecursive: EdgeGameObject[];
  position?: EdgeVector3;
  rotation?: EdgeVector3;
  scale?: EdgeVector3;
  physicsType?: 'NONE' | 'STATIC' | 'DYNAMIC' | 'KINEMATIC' | 'CHARACTER' | string;
  /** Layers this object belongs to. Example: `self.collisionGroup[0] = true`. */
  collisionGroup: EdgeCollisionLayers;
  /** Layers this object accepts. Example: `self.collisionMask[0] = false`. */
  collisionMask: EdgeCollisionLayers;
  /** Returns the first matching collision that began during the latest physics step, or null. */
  collisionEnter(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Returns the first matching collision active during the latest physics step, or null. */
  collisionStay(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Alias of collisionStay(). */
  checkCollision(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Returns the first matching collision that ended during the latest physics step, or null. */
  collisionExit(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Returns the first matching trigger overlap that began during the latest physics step, or null. */
  triggerEnter(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Returns the first matching trigger overlap active during the latest physics step, or null. */
  triggerStay(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /** Returns the first matching trigger overlap that ended during the latest physics step, or null. */
  triggerExit(target?: EdgeTargetRef | null, tag?: string): EdgePhysicsContact | null;
  /**
   * Applies direct transform movement in units per second, multiplied by `Time.deltaTime`.
   * This does not apply force, velocity, or collision-resolved physics movement.
   * Use `setVelocity()` or `applyForce()` when physics should drive the object.
   * @param isGlobal `true` for world axes; `false` for the object's local axes.
   * @example
   * self.applyMovement(0, 0, -4, false);
   */
  applyMovement(x: number, y: number, z: number, isGlobal?: boolean): boolean;
  rotate(x: number, y: number, z: number, isGlobal?: boolean): boolean;
  setPosition(x: number, y: number, z: number): any;
  setPosition(value: Partial<EdgeVector3> | null, options?: EdgeSetTransformOptions): any;
  setRotation(x: number, y: number, z: number): any;
  setRotation(value: Partial<EdgeVector3> | null, options?: EdgeSetTransformOptions): any;
  setScale(x: number, y: number, z: number): any;
  moveTo(destination: Partial<EdgeVector3>, options?: EdgeMoveToOptions): any;
  /** Returns one of this object's axes in world space. */
  getAxisVector(axisName?: EdgeAxisName): EdgeVector3;
  /**
   * Checks this object's physics velocity or transform movement.
   * @param threshold Minimum speed in world units/second. Default: `0.1`.
   * @param axis World-space axis/direction. Default: `'All'`. Examples: `'X'`, `'+X'`, `'-Z'`.
   * @example
   * if (self.isMoving()) console.log('Object is moving');
   * const movingRight = self.isMoving(0.5, '+X');
   */
  isMoving(threshold?: number, axis?: EdgeMovementAxis): boolean;
  raycast(options?: EdgeRaycastOptions): EdgeRaycastResult | null;
  getScreenPosition(): EdgeVector2 | null;
  getNormalizedScreenPosition(): EdgeVector2 | null;
  setNormalizedScreenPosition(x: number, y: number): boolean;
  isOnScreen(options?: EdgeOnScreenOptions): boolean;
  /**
   * Distance from this object to another object or world position. In 2D mode Y is ignored.
   * @example
   * const distance = self.getDistance(enemy);
   */
  getDistance(targetOrPosition: EdgeTargetRef | EdgeVector3, is2D?: boolean): number;
  /** Facing angle in degrees from this object to another object. */
  getAngleBy(target: EdgeTargetRef, options?: Record<string, any>): number;
  /** Show or hide this object, optionally applying the change recursively to its children. */
  setVisibility(visible?: boolean, includeChildren?: boolean): boolean;
  setActive(active?: boolean, options?: Record<string, any>): boolean;
  destroy(options?: Record<string, any>): boolean;
  setDynamics(options?: Record<string, any>): boolean;
  setValue(valueType: EdgeTransformValueType, value: any, influence?: number): boolean;
  /** Returns this object's variable value, or fallback when it does not exist. */
  getVariable(variableName: string, fallback?: any): any;
  /** Updates an existing object variable, preserving its configured type. */
  setVariable(variableName: string, value: any): boolean;
  /** Returns true when this object defines the variable. */
  hasVariable(variableName: string): boolean;
  /** Returns the names of all variables defined by this object. */
  getVariableNames(): string[];
  setParent(parent: EdgeGameObject | null, options?: EdgeParentOptions): any;
  clearParent(options?: EdgeParentOptions): boolean;
  /**
   * Rotates this object toward another object/name/world position.
   * @example
   * self.lookAt(enemy, '-Z Axis', 'All Axis', 1, 180);
   */
  lookAt(target: EdgeLookAtTarget, front?: EdgeAxisName, rotationAxis?: EdgeLookAtRotationAxis, influence?: number, turnSpeed?: number, mode?: EdgeLookAtMode): boolean;
  /** Horizontal-plane-only look-at; changes yaw without pitching up/down. */
  lookAt2D(target: EdgeLookAtTarget, front?: EdgeLookAt2DFrontAxis, influence?: number, turnSpeed?: number): boolean;
  setColor(slotIndex: number, color: EdgeColor, influence?: number): boolean;
  setMaterialColor(slotIndex: number, color: EdgeColor, influence?: number): boolean;
  /**
   * Emits a world-space procedural ripple on this object's Water Ripple shader nodes.
   * Ripples remain alive through Fade Out; the node's configurable total cap removes the farthest from the camera.
   * @example
   * water.addWaterRipple(hit.position, { radius: 3, strength: 0.3, frequency: 2, speed: 2, falloff: 2 });
   */
  addWaterRipple(position: Partial<EdgeVector3>, options?: EdgeWaterRippleOptions): number;
  /** Clears active Water Ripple shader impacts on this object. */
  clearWaterRipples(options?: Pick<EdgeWaterRippleOptions, 'materialIndex' | 'nodeId'>): number;
  getMeshes(): EdgeMeshInfo[];
  getMesh(meshReference?: EdgeMeshReference): EdgeMeshInfo | null;
  getMeshNames(): string[];
  hasMesh(meshReference?: EdgeMeshReference): boolean;
  getMeshView(meshReference?: EdgeMeshReference): EdgeMeshView | null;
  getMeshVertices(meshReference?: EdgeMeshReference, options?: EdgeMeshVertexReadOptions): EdgeVector3[];
  getMeshVertex(meshReference?: EdgeMeshReference, vertexIndex?: number, options?: EdgeMeshVertexReadOptions): EdgeMeshVertexInfo | null;
  getMeshIndices(meshReference?: EdgeMeshReference): number[];
  getMeshPolygon(meshReference?: EdgeMeshReference, polygonIndex?: number): EdgeMeshPolygonInfo | null;
  setMeshVertex(meshReference: EdgeMeshReference, vertexIndex: number, value: Partial<EdgeVector3>, options?: Omit<EdgeMeshVertexWriteOptions, 'start'>): boolean;
  setMeshVertices(meshReference: EdgeMeshReference, vertices: Array<Partial<EdgeVector3>>, options?: EdgeMeshVertexWriteOptions): number;
  /** Replaces one mesh or every mesh inside a group. Child mesh counts must match. */
  replaceMesh(srcModelRef: string, srcMeshName: string, targetMeshName: string, targetModelRef?: string): any;
  /**
   * Plays an imported action. `Instant` cuts the previous Replace action, cancels active fades,
   * ignores `blendIn`, and samples the new pose in the same frame.
   * @example
   * self.playAction('Player/attack', 1, false, 'Instant');
   */
  playAction(actionName: string, speed?: number, loop?: boolean, interruptMode?: EdgeActionInterruptMode, blendIn?: number, blendOut?: number, influence?: number, mode?: EdgeActionPlaybackMode): any;
  stopAction(actionName?: string, fadeTime?: number): boolean;
  setActionSpeed(actionName?: string, speed?: number): boolean;
  setActionLoop(actionName?: string, loop?: boolean): boolean;
  setActionPlayback(actionName?: string, isPlaying?: boolean): boolean;
  characterController(options?: EdgeCharacterControllerOptions): any;
  applyImpulse(x: number, y: number, z: number): boolean;
  applyForce(x: number, y: number, z: number): boolean;
  jump(force?: number, maxJumps?: number): boolean;
  setVelocity(x: number, y: number, z: number, isGlobal?: boolean): boolean;
  setAngularVelocity(x: number, y: number, z: number, isGlobal?: boolean): boolean;
  getBone(name: string): EdgeBone | null;
  getBoneByIndex(index?: number): EdgeBone | null;
  getBones(recursive?: boolean): EdgeBone[];
  getRootBones(): EdgeBone[];
  getBoneCount(): number;
  hasBone(name: string): boolean;
  resetBonePose(): boolean;
  [key: string]: any;
}

/** Scene camera returned by logic.getActiveCamera() or a camera object lookup. */
interface EdgeCamera extends EdgeGameObject {
  /** Canonical value is a string; assignment also accepts 0, 1, or 2. */
  projection: EdgeCameraProjection;
  /** Lower-level alias of projection. */
  projectionType: EdgeCameraProjection;
  /** Perspective vertical field of view in degrees. */
  fov: number;
  near: number;
  far: number;
  aspect: number;
  zoom: number;
  focalLength: number;
  /** Vertical size used by orthographic projection. */
  orthographicSize: number;
  /** Fisheye field of view in degrees. */
  fisheyeFov: number;
  fisheyeZoom: number;
  fisheyeEdgeFeather: number;
  fisheyeResolution: number;
  fixedAspect: boolean;
  resolutionWidth: number;
  resolutionHeight: number;
  showFOV: boolean;
}

/** Widget identity exposed as `self` inside a widget-attached script. */
interface EdgeWidgetScriptOwner {
  /** Stable widget id. */
  id: string;
  /** Exact value of the Inspector Name field; no debug prefix is added. */
  name: string;
  /** Real widget type, such as `button`, `dropdown`, or `slider`. */
  type: EdgeWidgetType | '';
  logicName: string;
  interfaceId: string;
  vars: EdgeVariable[];
  getVariable(variableName: string, fallback?: any): any;
  setVariable(variableName: string, value: any): boolean;
  hasVariable(variableName: string): boolean;
  getVariableNames(): string[];
  [variableName: string]: any;
}

type EdgeScriptOwner = EdgeGameObject | EdgeWidgetScriptOwner;

interface EdgeQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

type EdgeBoneSpace = 'world' | 'armature' | 'local' | 'parent' | 'bone';

interface EdgeBone {
  readonly uuid: string;
  name: string;
  readonly type: 'Bone';
  readonly isBone: true;
  readonly isEdgeBone: true;
  readonly raw: any;
  readonly position: EdgeVector3;
  readonly rotation: EdgeVector3;
  readonly quaternion: EdgeQuaternion;
  readonly scale: EdgeVector3;
  length: number;
  readonly rootPosition: EdgeVector3;
  readonly headPosition: EdgeVector3;

  getOwner(): EdgeGameObject | null;
  getIndex(): number;
  getSkeletonIndex(): number;
  getSkinnedMeshes(): any[];

  getPosition(world?: boolean): EdgeVector3;
  setPosition(x: number, y: number, z: number, world?: boolean): boolean;
  setPosition(value: Partial<EdgeVector3>, options?: { world?: boolean; global?: boolean }): boolean;
  getLocalPosition(): EdgeVector3;
  setLocalPosition(x: number, y: number, z: number): boolean;
  setLocalPosition(value: Partial<EdgeVector3>): boolean;
  getWorldPosition(): EdgeVector3;
  setWorldPosition(x: number, y: number, z: number): boolean;
  setWorldPosition(value: Partial<EdgeVector3>): boolean;

  getRotation(world?: boolean, order?: EdgeRotationOrder): EdgeVector3;
  setRotation(x: number, y: number, z: number, world?: boolean, order?: EdgeRotationOrder): boolean;
  setRotation(value: Partial<EdgeVector3>, options?: { world?: boolean; global?: boolean; order?: EdgeRotationOrder }): boolean;
  getLocalRotation(order?: EdgeRotationOrder): EdgeVector3;
  setLocalRotation(x: number, y: number, z: number, order?: EdgeRotationOrder): boolean;
  setLocalRotation(value: Partial<EdgeVector3>, order?: EdgeRotationOrder): boolean;
  getWorldRotation(order?: EdgeRotationOrder): EdgeVector3;
  setWorldRotation(x: number, y: number, z: number, order?: EdgeRotationOrder): boolean;
  setWorldRotation(value: Partial<EdgeVector3>, order?: EdgeRotationOrder): boolean;
  getLocalQuaternion(): EdgeQuaternion;
  setLocalQuaternion(x: number, y: number, z: number, w: number): boolean;
  setLocalQuaternion(value: Partial<EdgeQuaternion>): boolean;
  getWorldQuaternion(): EdgeQuaternion;
  setWorldQuaternion(x: number, y: number, z: number, w: number): boolean;
  setWorldQuaternion(value: Partial<EdgeQuaternion>): boolean;

  getScale(world?: boolean): EdgeVector3;
  setScale(x: number, y: number, z: number, world?: boolean): boolean;
  setScale(value: Partial<EdgeVector3>, options?: { world?: boolean; global?: boolean }): boolean;
  getLocalScale(): EdgeVector3;
  setLocalScale(x: number, y: number, z: number): boolean;
  setLocalScale(value: Partial<EdgeVector3>): boolean;
  getWorldScale(): EdgeVector3;
  setWorldScale(x: number, y: number, z: number): boolean;
  setWorldScale(value: Partial<EdgeVector3>): boolean;

  getMatrix(world?: boolean): number[];
  getBindMatrix(): number[];
  getInverseBindMatrix(): number[];
  resetPose(): boolean;

  getLength(childName?: string): number;
  setLength(length: number, options?: { moveChildren?: boolean; childBone?: string; childName?: string }): boolean;
  getRootPosition(space?: EdgeBoneSpace): EdgeVector3;
  setRootPosition(position: Partial<EdgeVector3>, space?: EdgeBoneSpace): boolean;
  getHeadPosition(space?: EdgeBoneSpace, childName?: string): EdgeVector3;
  setHeadPosition(position: Partial<EdgeVector3>, space?: EdgeBoneSpace, options?: { childBone?: string; childName?: string; rotateBone?: boolean }): boolean;
  getDirection(space?: EdgeBoneSpace, childName?: string): EdgeVector3;

  getParentBone(): EdgeBone | null;
  getRootBone(): EdgeBone | null;
  getChildBone(nameOrIndex?: string | number): EdgeBone | null;
  getChildBones(recursive?: boolean): EdgeBone[];
  getChildBoneCount(recursive?: boolean): number;
  getDescendantBones(): EdgeBone[];
  getAncestorBones(): EdgeBone[];
  getSiblingBones(): EdgeBone[];

  getAttachedObjects(recursive?: boolean): EdgeGameObject[];
  getAttachedObjectCount(recursive?: boolean): number;
  attachObject(gameObject: EdgeGameObject, options?: EdgeParentOptions): boolean;
  detachObject(gameObject: EdgeGameObject, options?: EdgeParentOptions): boolean;
  getInfo(): Record<string, any>;
  [key: string]: any;
}

interface EdgeGUIInterface {
  readonly id: string;
  readonly name: string;
  readonly layer: number;
  readonly visible: boolean;
  /** When true, setInterface() preserves this interface's current visibility. */
  readonly keep: boolean;
  readonly interactive: boolean;
  readonly widgetCount: number;
  readonly rootWidgetCount: number;
}

interface EdgeInterfaceListOptions {
  /** Includes only currently visible interfaces. */
  visibleOnly?: boolean;
  /** Includes only currently hidden interfaces. */
  hiddenOnly?: boolean;
}

interface EdgeWidgetListOptions {
  /** Includes only this exact GUI Editor widget type. */
  type?: EdgeWidgetType;
  visibleOnly?: boolean;
  enabledOnly?: boolean;
  interactiveOnly?: boolean;
  /** Includes only widgets without a parent. */
  rootOnly?: boolean;
}

type EdgeWidgetTextureBlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten'
  | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light'
  | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';

interface EdgeWidgetTextureLayer {
  readonly index: number;
  readonly propertyPath: string;
  id: string;
  texturePath: string;
  path: string;
  blendMode: EdgeWidgetTextureBlendMode;
  scaleX: number;
  scaleY: number;
  opacity: number;
  animateTexture: boolean;
  spriteColumns: number;
  spriteRows: number;
  columns: number;
  rows: number;
  spritePlayback: 'loop' | 'fixed';
  loopPlayback: boolean;
  spriteFps: number;
  fps: number;
  spriteFrame: number;
  frameIndex: number;
  spriteStartFrame: number;
  startFrame: number;
  spriteEndFrame: number;
  endFrame: number;
  moveTexture: boolean;
  moveSpeedX: number;
  moveSpeedY: number;
  moveRotation: number;
  nineSliceEnabled: boolean;
  nineSliceBorders: number[];
  textureWidth: number;
  textureHeight: number;
  get(propertyName: string, fallback?: any): any;
  set(propertyName: string, value: any): boolean;
  toJSON(): Record<string, any> | null;
  [propertyName: string]: any;
}

interface EdgeWidgetTextureLayerCollection extends Iterable<EdgeWidgetTextureLayer> {
  readonly propertyPath: string;
  readonly length: number;
  readonly [index: number]: EdgeWidgetTextureLayer | null;
  /** All properties below are first-layer shortcuts, equivalent to `[0].property`. */
  id: string;
  texturePath: string;
  path: string;
  blendMode: EdgeWidgetTextureBlendMode;
  scaleX: number;
  scaleY: number;
  opacity: number;
  animateTexture: boolean;
  spriteColumns: number;
  spriteRows: number;
  columns: number;
  rows: number;
  spritePlayback: 'loop' | 'fixed';
  loopPlayback: boolean;
  spriteFps: number;
  fps: number;
  spriteFrame: number;
  frameIndex: number;
  spriteStartFrame: number;
  startFrame: number;
  spriteEndFrame: number;
  endFrame: number;
  moveTexture: boolean;
  moveSpeedX: number;
  moveSpeedY: number;
  moveRotation: number;
  nineSliceEnabled: boolean;
  nineSliceBorders: number[];
  textureWidth: number;
  textureHeight: number;
  get(index?: number): EdgeWidgetTextureLayer | null;
  set(index: number, layer: Record<string, any>): boolean;
  add(layer?: Record<string, any>): EdgeWidgetTextureLayer | null;
  remove(index?: number): boolean;
  clear(): boolean;
  toArray(): EdgeWidgetTextureLayer[];
  toJSON(): Record<string, any>[];
}

interface EdgeWidgetAppearanceField {
  readonly propertyPath: string;
  value: any;
  readonly textureLayers: EdgeWidgetTextureLayerCollection;
}

interface EdgeWidgetAppearance {
  get(propertyPath: string, fallback?: any): any;
  set(propertyPath: string, value: any): boolean;
  field(propertyPath: string): EdgeWidgetAppearanceField;
  textureLayers(propertyPath?: string): EdgeWidgetTextureLayerCollection;
}

interface EdgeWidget {
  /** Live widget reference returned by `gui.getWidget()` and widget-list methods. */
  id?: string;
  logicName?: string;
  name?: string;
  type?: EdgeWidgetType;
  /** Live containing-interface identity; updates if the widget is moved between interfaces. */
  readonly interfaceId?: string;
  readonly interfaceName?: string;
  /** Live direct-parent identity. */
  readonly parentId?: string;
  /** Live pointer/focus interaction state. Assign directly. */
  interactive?: boolean;
  /** Live number of direct children. */
  readonly childCount?: number;
  /** Live Text field. Also contains the entered content of a Text Input. */
  text?: string;
  /** Text Input only: disabled, focused-only, or always listening. */
  inputMode: EdgeTextInputMode;
  /** Text Input only: focus automatically when the widget becomes visible. */
  autoFocus: boolean;
  /** Text Input only: prevent typed keys from also reaching gameplay input. Defaults to true. */
  consumeKeyboardInput: boolean;
  /** Text Input only: true while its real input element owns keyboard focus. */
  readonly focused: boolean;
  /** Live visibility state. When false, the widget is hidden and cannot receive pointer interaction. */
  visible?: boolean;
  /** Live enabled state. */
  enabled?: boolean;
  /** Local GUI-pixel position relative to the anchor and parent. */
  position: EdgeVector2;
  x: number;
  y: number;
  /** Local size. Width and height are clamped to at least 1. */
  size: EdgeVector2;
  width: number;
  height: number;
  /** Clockwise layout rotation in degrees; on a Gesture Pad this is its signed current-frame rotation input (-1..1). */
  rotation: number;
  /** Local two-axis scale, clamped to at least 0.01. */
  scale: EdgeVector2;
  scaleX: number;
  scaleY: number;
  /** Label-only: scales the label when its parent widget is resized or animated. */
  parentScale: boolean;
  /** Normalized 0..1 opacity. */
  opacity: number;
  /** 3D Viewer source mode. */
  sourceMode: 'asset' | 'scene';
  /** 3D Viewer .model asset path. */
  modelPath: string;
  /** 3D Viewer live scene-object UUID. */
  sceneObjectId: string;
  /** Whether a scene-backed 3D Viewer mirrors scene animation or plays its own .action. */
  sceneAnimationMode: Edge3DViewerAnimationMode;
  /** 3D Viewer .action asset path. */
  actionPath: string;
  /** 3D Viewer animation playback controls. */
  animationPlaying: boolean;
  animationLoop: boolean;
  animationSpeed: number;
  /** 3D Viewer camera/orbit controls. */
  viewerYaw: number;
  viewerPitch: number;
  viewerZoom: number;
  viewerPanX: number;
  viewerPanY: number;
  /** Normalized 0..1 transform pivot. */
  pivot: EdgeVector2;
  pivotX: number;
  pivotY: number;
  /**
   * Live Slider or Progress Bar Inspector Value field, clamped to its configured range.
   * This is the actual ranged value, not the normalized percent helper result.
   * @example
   * const value = gui.getWidget('volume_slider')?.value;
   */
  value: number;
  /** Live Switch state: `true` when activated/on and `false` when deactivated/off. */
  checked: boolean;
  /** Directional Pad output. X/Y are normalized to -1..1; up is negative Y. */
  readonly direction?: EdgeVector2;
  readonly directionX?: number;
  readonly directionY?: number;
  /** Gesture Pad complete snapshot. */
  readonly gesture?: EdgeGesturePadState;
  /** Gesture Pad one-finger drag axes, normalized to -1..1. */
  readonly drag?: EdgeVector2;
  readonly dragX?: number;
  readonly dragY?: number;
  /** Gesture Pad two-or-more-finger pan axes, normalized to -1..1. */
  readonly pan?: EdgeVector2;
  readonly panX?: number;
  readonly panY?: number;
  /** Gesture Pad signed current-frame zoom axis (-1..1); 0 is neutral. */
  readonly zoom?: number;
  readonly active?: boolean;
  readonly touchCount?: number;
  /** True while a pointer controls a Directional Pad or at least one touch controls a Gesture Pad. */
  readonly pressed?: boolean;
  /** Live Tabs selected index, zero-based. */
  activeTabIndex: number;
  /** Live Dropdown/Popover selected index; `-1` means no selection. */
  activeOptionIndex: number;
  children?: EdgeWidget[];
  parent?: EdgeWidget | null;
  data?: Record<string, any>;
  /** Generic access to any Inspector appearance property, including dotted button-state paths. */
  readonly appearance: EdgeWidgetAppearance;
  /** Normal/background field. Buttons resolve this to `buttonStates.normal.backgroundColor`. */
  readonly background: EdgeWidgetAppearanceField;
  readonly hoverColor: EdgeWidgetAppearanceField;
  readonly clickColor: EdgeWidgetAppearanceField;
  readonly textColor: EdgeWidgetAppearanceField;
  readonly border: EdgeWidgetAppearanceField;
  /**
   * Reads an Inspector-backed property path not exposed by a direct live shortcut.
   * Examples: `minValue`, `maxValue`, `step`, `placeholder`, or `switchAppearance`.
   */
  getAppearance(propertyPath: string, fallback?: any): any;
  /** Updates an Inspector-backed property path and refreshes the widget. */
  setAppearance(propertyPath: string, value: any): boolean;
  getTextureLayers(propertyPath?: string): EdgeWidgetTextureLayerCollection;
  getTextureLayer(propertyPath?: string, layerIndex?: number): EdgeWidgetTextureLayer | null;
  /** Text Input only: gives keyboard focus and optionally selects all current text. */
  focus(selectAll?: boolean): boolean;
  /** Text Input only: removes keyboard focus. */
  blur(): boolean;
  /** Text Input only: clears text and emits an input event. */
  clear(): boolean;
  /**
   * Plays a .action on this widget using the same call shape as game objects.
   * @example
   * gui.getWidget('score3')?.playAction('scoreAction', 1, true, 'Instant');
   */
  playAction(actionName: string, speed?: number, loop?: boolean, interruptMode?: EdgeActionInterruptMode, blendIn?: number, blendOut?: number, influence?: number, mode?: EdgeActionPlaybackMode): boolean;
  /** Inspector variables support direct indexed access: `widget['percent'] = 0.5`. */
  [variableName: string]: any;
}

interface EdgeWidgetDataPatch {
  text?: string;
  value?: number;
  checked?: boolean;
  visible?: boolean;
  enabled?: boolean;
  opacity?: number;
  color?: string;
  textColor?: string;
  background?: string;
  backgroundColor?: string;
  texture?: string;
  texturePath?: string;
  sprite?: string;
  minValue?: number;
  maxValue?: number;
  [field: string]: any;
}

interface EdgeWidgetAnimationOptions {
  /** Target local X offset in GUI pixels. Omit to keep the current X. */
  x?: number;
  /** Target local Y offset in GUI pixels. Omit to keep the current Y. */
  y?: number;
  /** Target opacity in the `0..1` range. */
  opacity?: number;
  /** Target horizontal scale. */
  scaleX?: number;
  /** Target vertical scale. */
  scaleY?: number;
  /** Duration in seconds. Defaults to `0.25`. */
  duration?: number;
  /** `smooth` uses smoothstep; `linear` uses constant interpolation speed. */
  easing?: 'linear' | 'smooth';
}

interface EdgeVariable {
  name: string;
  type?: EdgeVariableType | string;
  value?: any;
  saveEnabled?: boolean;
  debugEnabled?: boolean;
}

interface EdgeVector2 {
  x: number;
  y: number;
}

interface EdgeVector3 {
  x: number;
  y: number;
  z: number;
}

interface EdgeRect {
  x: number;
  y: number;
  width: number;
  height: number;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

interface EdgeColorObject {
  r?: number;
  g?: number;
  b?: number;
  a?: number;
}

type EdgeColor = string | number | EdgeColorObject | [number, number, number] | [number, number, number, number];
type EdgeTargetRef = string | EdgeGameObject | EdgeBone;

type EdgePhysicsContactKind = 'collision' | 'trigger';
type EdgePhysicsContactPhase = 'enter' | 'stay' | 'exit';

interface EdgePhysicsContact {
  readonly kind: EdgePhysicsContactKind;
  readonly phase: EdgePhysicsContactPhase;
  readonly self: EdgeGameObject;
  readonly other: EdgeGameObject;
}
/** Object/name reference or explicit world-space position accepted as a look-at focus. */
type EdgeLookAtTarget = EdgeTargetRef | EdgeVector3;
type EdgeInterfaceRef = string | EdgeGUIInterface;
type EdgeWidgetRef = string | EdgeWidget;
type EdgeFocusDirection = 'up' | 'down' | 'left' | 'right' | 'next' | 'previous' | string;

interface EdgeScriptContext {
  deltaTime?: number;
  elapsedTime?: number;
  guiEvent?: EdgeGUIEvent;
  message?: EdgeLogicMessage;
  [key: string]: any;
}

interface EdgeGUIEvent {
  type?: EdgeGUIEventState;
  state?: EdgeGUIEventState;
  widget?: EdgeWidget | null;
  widgetId?: string;
  interfaceId?: string;
  button?: number;
  x?: number;
  y?: number;
  logicName?: string;
  action?: string;
  direction?: EdgeFocusDirection;
  logicOnly?: boolean;
  [key: string]: any;
}

interface EdgeMessageOptions {
  /**
   * If true, sends the message to every object/global/widget script host that can receive it.
   * This is already the default when no target is provided.
   */
  broadcast?: boolean;

  /** Object that sent the message. */
  sender?: EdgeGameObject | null;

  /** Extra custom message options. */
  [key: string]: any;
}

interface EdgeMessageResult {
  success: boolean;
  count: number;
  payloads: EdgeLogicMessage[];
  broadcast: boolean;
}

interface EdgeLogicMessage {
  id: number;
  name: string;
  content?: any;
  sender?: EdgeGameObject | null;
  senderUuid?: string | null;
  senderName?: string;
  target?: EdgeGameObject | null;
  targetUuid?: string | null;
  broadcast?: boolean;
  time?: number;
  widgetTarget?: string;
}

interface EdgeWidgetMessageResult {
  success: boolean;
  count: number;
  payloads: EdgeLogicMessage[];
}

interface EdgeDoOnceOptions {
  /** If true, immediately rearms the key and returns false. */
  reset?: boolean;

  /** If true, suppresses the first pulse. A later pulse can fire normally. */
  startClosed?: boolean;
}

interface EdgeWaitOptions {
  /** Returns true immediately, then enforces a cooldown between successful calls in any event. */
  repeat?: boolean;

  /** If true, resets the timer and returns false. */
  reset?: boolean;
}

interface EdgeSceneLoadResult {
  scenePath: string;
  sceneData?: any;
  activeCamera?: EdgeGameObject | null;
}

interface EdgeSetTransformOptions {
  local?: boolean;
  global?: boolean;
  axisMode?: EdgeTransformAxisMode;
  influence?: number;
  syncPhysics?: boolean;
  [key: string]: any;
}

interface EdgeMoveToOptions {
  speed?: number;
  deltaTime?: number;
  stopDistance?: number;
  usePhysics?: boolean;
  [key: string]: any;
}

interface EdgeParentOptions {
  keepWorldTransform?: boolean;
  [key: string]: any;
}

interface EdgeRaycastOptions {
  origin?: EdgeTargetRef | EdgeVector3;
  target?: EdgeTargetRef | EdgeVector3;
  direction?: EdgeVector3;
  distance?: number;
  maxDistance?: number;
  tag?: string;
  exclude?: EdgeTargetRef | EdgeTargetRef[];
  [key: string]: any;
}

interface EdgeRaycastResult {
  hit: boolean;
  object?: EdgeGameObject | null;
  point?: EdgeVector3;
  normal?: EdgeVector3;
  distance?: number;
  [key: string]: any;
}

interface EdgeOnScreenOptions {
  target?: EdgeTargetRef;
  margin?: number;
  camera?: EdgeTargetRef;
  [key: string]: any;
}

interface EdgeSpawnPrefabOptions {
  position?: Partial<EdgeVector3>;
  rotation?: Partial<EdgeVector3>;
  scale?: Partial<EdgeVector3>;
  parent?: EdgeTargetRef | null;
  name?: string;
  [key: string]: any;
}

interface EdgeCharacterControllerOptions {
  input?: string;
  moveSpeed?: number;
  /** Bone whose animated horizontal translation drives the character collider. */
  rootMotionBone?: string;
  speed?: number;
  jumpForce?: number;
  maxJumps?: number;
  camera?: EdgeTargetRef;
  [key: string]: any;
}

interface EdgePlayerCameraOptions {
  target?: EdgeTargetRef;
  distance?: number;
  /** Player-relative follow/focus height in world units. Default: `1.0`. */
  height?: number;
  sensitivity?: number;
  /** Player-position follow lag in seconds. 0 follows immediately; orbit rotation is never smoothed. */
  smooth?: number;
  axisX?: string | number;
  axisY?: string | number;
  /** Dynamic reads look axes; Fixed Angle follows without orbit input. Default: Dynamic. */
  mode?: 'Dynamic' | 'Fixed Angle';
  /** Keep facing the player while following. False preserves the camera's initial direction. Default: true. */
  lookAtPlayer?: boolean;
  baseDist?: number;
  sensX?: number;
  sensY?: number;
  /** Alias of `height`, kept for Game Camera nodes. `height` takes priority when both are present. */
  yOffset?: number;
  camOffset?: EdgeVec2;
  /** Dynamic X tilt limits in degrees relative to the horizon. x is Min, y is Max. Defaults to -90 and 90. */
  pitchLimits?: EdgeVec2;
  /** Dynamic Z orbit limits in degrees relative to the initial heading. x is Min, y is Max. Defaults to -180 and 180. */
  yawLimits?: EdgeVec2;
  invX?: boolean;
  invY?: boolean;
  colTag?: string;
  collisionDistance?: number;
  /** Initial orbit rotation in degrees: X = pitch, Y = yaw, Z = camera roll. Applied when controller state initializes or this value changes. */
  startAngle?: [number, number, number] | EdgeVector3;
  [key: string]: any;
}

interface EdgeMouseLookOptions {
  /** Input mapping name or numeric horizontal look value. */
  axisX?: string | number;
  /** Input mapping name or numeric vertical look value. */
  axisY?: string | number;
  /** Reads raw mouse movement. Default: true. */
  mouseEnabled?: boolean;
  /** Requires pointer lock before reading mouse movement. Default: true. */
  requireLock?: boolean;
  /** Reads axisX/axisY as controller or analog input. Default: true. */
  stickEnabled?: boolean;
  /** Mouse radians per pixel. Default: 0.002. */
  mouseSensitivity?: number;
  /** Analog radians per second. Default: 3.0. */
  stickSensitivity?: number;
  /** Analog deadzone from 0 to 0.99. Default: 0.05. */
  deadzone?: number;
  invertX?: boolean;
  invertY?: boolean;
  /** Minimum pitch in radians. Default: -1.2. */
  minPitch?: number;
  /** Maximum pitch in radians. Default: 1.2. */
  maxPitch?: number;
  /** Initial rotation in degrees: X = pitch, Y = yaw, Z = roll. Applied when controller state initializes, this value changes, or reset is true. */
  startAngle?: [number, number, number] | EdgeVector3;
  /** Reinitializes yaw and pitch from the current transforms. */
  reset?: boolean;
  /** Collision tag used by camera anti-clipping. */
  colTag?: string;
  /** Camera collision clearance. Default: 0.3. */
  collisionDistance?: number;
  /** Separates persistent state when the same targets use multiple controllers. */
  controlId?: string;
  [key: string]: any;
}

interface EdgeMouseLookResult {
  yaw: number;
  pitch: number;
  roll: number;
  deltaX: number;
  deltaY: number;
  active: boolean;
  collision: boolean;
}

interface EdgeCreateWidgetOptions {
  id?: string;
  name?: string;
  type?: EdgeWidgetType;
  parent?: EdgeWidgetRef | null;
  text?: string;
  prefab?: EdgeWidgetRef;
  [key: string]: any;
}

interface EdgeGridLayoutOptions {
  columns?: number;
  rows?: number;
  gap?: number;
  gapX?: number;
  gapY?: number;
  padding?: number;
  [key: string]: any;
}

interface EdgeScrollToChildOptions {
  /** `nearest` moves only when necessary; `center` centers the child. Default: `nearest`. */
  align?: 'nearest' | 'center';
}

interface EdgeScrollByOptions {
  /** Interpret dx/dy as viewport-page amounts instead of pixels. */
  page?: boolean;
  mode?: 'pixel' | 'page';
}

interface EdgeSetWidgetScrollOptions {
  x?: number;
  y?: number;
  /** Interpret x/y as normalized 0..1 positions. */
  percent?: boolean;
  mode?: 'pixel' | 'percent';
}

interface EdgeWidgetScrollState {
  x: number;
  y: number;
  maxX: number;
  maxY: number;
  percentX: number;
  percentY: number;
}

interface EdgeVisibleChildRange {
  start: number;
  end: number;
  count: number;
  visible: EdgeWidget[];
}

interface EdgeDirectionalPadState {
  /** Horizontal axis: -1 left, 1 right. */
  readonly x: number;
  /** Vertical screen axis: -1 up, 1 down. */
  readonly y: number;
  /** Clamped vector length from 0 to 1. */
  readonly magnitude: number;
  /** True while a pointer owns the pad. */
  readonly pressed: boolean;
}

interface EdgeGesturePadState {
  /** True while at least one touch pointer owns the pad. */
  readonly active: boolean;
  readonly touchCount: number;
  /** One-finger drag axes accumulated during the current frame, normalized to -1..1. */
  readonly dragX: number;
  readonly dragY: number;
  /** Two-or-more-finger pan axes accumulated during the current frame, normalized to -1..1. */
  readonly panX: number;
  readonly panY: number;
  /** Signed current-frame zoom axis (-1..1); 0 is neutral. */
  readonly zoom: number;
  /** Signed current-frame rotation axis (-1..1); clockwise is positive. */
  readonly rotation: number;
}

interface EdgeWidgetChildRect {
  index: number;
  widget: EdgeWidget | null;
  id: string;
  name: string;
  rect: EdgeRect;
}

export {};
