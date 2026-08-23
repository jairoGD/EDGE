# Lifecycle and Events

This page shows which script hooks are actually called at runtime and when to use each one.

## Main Script Hooks

These hooks apply when the attachment's function picker is set to **Entire script**.

### `start()`

Runs once when the script starts in play mode.

Use for:

- initial `State` setup
- cached references
- one-time init

### `update()`

Runs every frame.

Use for:

- gameplay polling
- movement decisions
- per-frame UI updates

### `fixedUpdate()`

Runs in the physics step.

Use for:

- physics-driven behavior
- force/impulse-related logic
- stable physics cadence work

## Runtime Event Hooks (JavaScript and Python)

### GUI

- `onGUIClick(guiEvent)`

Important:

- For `.js` scripts, this hook is dispatched for `click` events.
- Extended GUI states (`hold`, `released`, `focus`, `blur`, `input`, `change`, `submit`) are available in logic-node event flows (`ON GUI CLICK` in `.logic`), not as separate JS callbacks.

### Messaging

- `onMessage(payload)`

Useful payload fields:

- `message`
- `content`
- `sender`, `senderUuid`, `senderName`
- `broadcast`

### Physics/Trigger

- `onCollision(other)`
- `onCollisionEnter(other)`
- `onCollisionExit(other)`
- `onTrigger(other)`
- `onTriggerEnter(other)`
- `onTriggerExit(other)`

`other` is the other runtime object involved in the event.

Scripts can also poll the same indexed physics state through `self.collisionEnter()`, `self.collisionStay()`, `self.checkCollision()`, `self.collisionExit()`, `self.triggerEnter()`, `self.triggerStay()`, and `self.triggerExit()`. See [Collision and Trigger API](/scripting/api-collisions) for parameters, return values, Python examples, and timing details.

## Isolated Function Execution

The Inspector can execute one top-level function instead of the complete script:

- Object attachment: `Start` or `Update`.
- Widget attachment: `Start`, `Update`, or `On Click`.

The selected function is called without arguments. It still receives `logic`, `gui`, `self`, `input`, `Time`, and `State` through script scope.

```js
function initializeWeapon() {
  self.setVariable('Ammo', 30);
}

function updateEnemyAim() {
  const player = logic.getObject('Player');
  if (player) self.lookAt(player, '-Z Axis', 'All Axis', 1, 240);
}
```

Select `initializeWeapon + Start` or `updateEnemyAim + Update` in the attachment. Leave the function picker on **Entire script** to restore normal lifecycle dispatch.

## Native State Machine

Every script attachment receives an isolated `state` API. State functions use the `state_<NAME>` naming convention:

```js
function state_MENU() {
  if (state.entered()) console.log('Menu opened once');
  if (input.pressed('Play')) state.change('GAME');
}

function state_GAME() {
  if (state.entered()) console.log('Game started once');
}

function start() {
  state.start('MENU');
}

function update() {
  state.run();
}
```

Python uses the same API with `from edge import state`. `change()` applies after the current state function finishes, so the next state begins on the next `run()`. Useful read-only values include `current`, `previous`, `elapsed`, and `frames`; use `available()` to list detected state functions.

See [Native Script State Machine](/scripting/state-machine) for the complete JavaScript and Python guide, API reference, timed states, attachment isolation, and common mistakes.

## Practical Pattern

1. Initialize in `start()`.
2. Keep continuous logic in `update()`/`fixedUpdate()`.
3. React to one-shot events in hooks (`onGUIClick`, collision/trigger, `onMessage`).
4. Store local persistent values in `State`.

## Minimal Example

```js
function start() {
  if (State.hp == null) State.hp = 100;
}

function update() {
  if (input.pressed('Jump')) {
    self.jump(6.5, 1);
  }
}

function onGUIClick(guiEvent) {
  if (!guiEvent || guiEvent.logicName !== 'btn_pause') return;
  logic.addInterface('PauseMenu');
}
```

## See Also

- [JavaScript Scripting Overview](/scripting/logic-api)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
- [Native Script State Machine](/scripting/state-machine)
- [GUI API Reference](/scripting/api-gui)
- [Flow and State Nodes](/nodes/flow)

