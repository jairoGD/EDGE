# Lifecycle and Events

This page shows which script hooks are actually called at runtime and when to use each one.

## Main Script Hooks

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

## Runtime Event Hooks (`.js` scripts)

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
  if (Input.pressed('Jump')) {
    EDGE.jump(gameObject, 6.5, 1);
  }
}

function onGUIClick(guiEvent) {
  if (!guiEvent || guiEvent.logicName !== 'btn_pause') return;
  EDGE.addInterface('PauseMenu');
}
```

## See Also

- [Scripting: EDGE API Basics](/scripting/edge-api)
- [GUI API Reference](/scripting/api-gui)
- [Flow and State Nodes](/nodes/flow)

