# Native Script State Machine

EDGE provides a lightweight state machine directly inside every JavaScript and Python script attachment. It is useful for menus, enemy behavior, character modes, interaction sequences, mission phases, and any system that should execute only one named behavior at a time.

The machine is available through the lowercase global `state` API. No state table, class, registration call, or special filename is required.

## Core Convention

Create ordinary top-level functions whose names start with `state_`:

```text
state_<STATE_NAME>
```

For example:

- `state_IDLE()` defines the `IDLE` state.
- `state_ATTACK()` defines the `ATTACK` state.
- `state_GAME_OVER()` defines the `GAME_OVER` state.

Only the **function name** uses this convention. The script file can have any valid name, such as `player.js`, `enemy_ai.py`, or `main_menu.py`.

State names are case-sensitive. `state.start('IDLE')` finds `state_IDLE()`, not `state_idle()`.

## Minimal JavaScript Example

```js
function state_MENU() {
  if (state.entered()) {
    console.log('Entered MENU');
  }

  if (Input.pressed('Play')) {
    state.change('GAME');
  }
}

function state_GAME() {
  if (state.entered()) {
    console.log('Entered GAME');
  }

  console.log('GAME is running');
}

function start() {
  state.start('MENU');
}

function update() {
  state.run();
}
```

## Minimal Python Example

Import `state` from `edge` for autocomplete and type information:

```python
from edge import Input, state


def state_MENU():
    if state.entered():
        print('Entered MENU')

    if Input.pressed('Play'):
        state.change('GAME')


def state_GAME():
    if state.entered():
        print('Entered GAME')

    print('GAME is running')


def start():
    state.start('MENU')


def update():
    state.run()
```

## How Execution Works

The usual flow is:

1. EDGE loads the attached script.
2. The script's `start()` calls `state.start('MENU')` once.
3. The script's `update()` calls `state.run()` once per frame.
4. `state.run()` finds and executes the current `state_<NAME>()` function.
5. `state.entered()` is `true` only on the first execution of that state.
6. `state.change('GAME')` requests a transition.
7. The current state function finishes before EDGE commits the transition.
8. `state_GAME()` begins on the next `state.run()` call.

This deferred transition prevents one state from being interrupted halfway through its own function and prevents two state handlers from running in the same update pulse.

::: tip Recommended attachment mode
Attach the script as **Entire script** so EDGE automatically calls `start()` and `update()`. If the Inspector is configured to run one isolated function, the complete lifecycle is disabled for that attachment.
:::

## One-Time and Continuous State Code

Use `state.entered()` for setup that should run once after entering a state. Put continuous behavior outside that condition.

```js
function state_CHASE() {
  if (state.entered()) {
    console.log('Start chasing');
    self.playAction('run', 1, true, 'Instant');
  }

  // Runs on every state.run() pulse while CHASE is active.
  self.move(0, 0, -4 * Time.deltaTime, true);
}
```

```python
def state_CHASE():
    if state.entered():
        print('Start chasing')
        self.playAction('run', 1, True, 'Instant')

    # Runs on every state.run() pulse while CHASE is active.
    self.move(0, 0, -4 * Time.deltaTime, True)
```

`state.entered()` is the state-machine equivalent of a small `start()` hook for the current state.

## Changing State

Call `state.change(nextState)` to move to another state:

```js
if (Input.pressed('Pause')) {
  state.change('PAUSED');
}
```

```python
if Input.pressed('Pause'):
    state.change('PAUSED')
```

When `change()` is called inside the current state handler, the transition is queued until that handler returns. When it is called outside a running state handler, the transition is applied immediately.

Calling `change()` with the current state, the already queued state, an empty name, or a missing state returns `false` and does not restart the current state.

## Complete JavaScript Example

This example implements an `IDLE -> MOVING -> PAUSED` flow:

```js
function state_IDLE() {
  if (state.entered()) {
    console.log('Idle started');
    self.playAction('idle', 1, true, 'Instant');
  }

  const move = Input.axis2('Move');
  if (Math.abs(move.x) > 0.01 || Math.abs(move.y) > 0.01) {
    state.change('MOVING');
    return;
  }

  if (Input.pressed('Pause')) {
    state.change('PAUSED');
  }
}

function state_MOVING() {
  if (state.entered()) {
    console.log('Movement started');
    self.playAction('run', 1, true, 'Instant');
  }

  const move = Input.axis2('Move');
  self.move(move.x * 4 * Time.deltaTime, 0, -move.y * 4 * Time.deltaTime, true);

  if (Math.abs(move.x) <= 0.01 && Math.abs(move.y) <= 0.01) {
    state.change('IDLE');
    return;
  }

  if (Input.pressed('Pause')) {
    state.change('PAUSED');
  }
}

function state_PAUSED() {
  if (state.entered()) {
    console.log(`Paused after ${state.previous}`);
  }

  if (Input.pressed('Pause')) {
    state.change(state.previous || 'IDLE');
  }
}

function start() {
  if (!state.start('IDLE')) {
    console.warn('Could not start the state machine');
  }
}

function update() {
  state.run();
}
```

## Complete Python Example

The same flow in Python:

```python
from edge import Input, Time, self, state


def state_IDLE():
    if state.entered():
        print('Idle started')
        self.playAction('idle', 1, True, 'Instant')

    move = Input.axis2('Move')
    if abs(move.x) > 0.01 or abs(move.y) > 0.01:
        state.change('MOVING')
        return

    if Input.pressed('Pause'):
        state.change('PAUSED')


def state_MOVING():
    if state.entered():
        print('Movement started')
        self.playAction('run', 1, True, 'Instant')

    move = Input.axis2('Move')
    self.move(
        move.x * 4 * Time.deltaTime,
        0,
        -move.y * 4 * Time.deltaTime,
        True,
    )

    if abs(move.x) <= 0.01 and abs(move.y) <= 0.01:
        state.change('IDLE')
        return

    if Input.pressed('Pause'):
        state.change('PAUSED')


def state_PAUSED():
    if state.entered():
        print('Paused after ' + str(state.previous))

    if Input.pressed('Pause'):
        state.change(state.previous or 'IDLE')


def start():
    if not state.start('IDLE'):
        print('Could not start the state machine')


def update():
    state.run()
```

## API Reference

### Methods

| Method | Returns | Description |
| --- | --- | --- |
| `state.start(initialState)` | `boolean` | Activates the machine at `state_<initialState>()`. Resets `previous`, `elapsed`, and `frames`. |
| `state.stop()` | `boolean` | Stops future `run()` calls from executing a state. Returns whether the machine was active. |
| `state.change(nextState)` | `boolean` | Requests a valid state transition. Inside a handler, the transition commits after that handler finishes. |
| `state.run()` | `boolean` | Executes the current state function once. Returns `false` if the machine is stopped, invalid, or already running. |
| `state.entered()` | `boolean` | Returns `true` only during the first execution after entering the current state. |
| `state.isCurrent(name)` | `boolean` | Tests whether `name` is the active state. The `state_` prefix is optional. |
| `state.has(name)` | `boolean` | Tests whether the current script defines `state_<name>()`. |
| `state.available()` | `string[]` | Returns the detected state names in alphabetical order, without the `state_` prefix. |

`start()`, `change()`, `isCurrent()`, and `has()` accept either `'IDLE'` or `'state_IDLE'`. Using names without the prefix is recommended.

### Read-Only Properties

| Property | Type | Description |
| --- | --- | --- |
| `state.active` | `boolean` | `true` after `start()` and before `stop()`. |
| `state.current` | `string \| null` | Current state name without the `state_` prefix. |
| `state.previous` | `string \| null` | State active before the latest transition. |
| `state.elapsed` | `number` | Seconds accumulated in the current state. Resets to `0` on entry. |
| `state.frames` | `number` | Completed executions of the current state. Resets to `0` on entry. |

During the first state execution, `elapsed` and `frames` are both `0`. EDGE updates them after the state function returns.

## Timed States

Use `state.elapsed` for time-based transitions. It uses engine delta time and is not tied to a fixed frame rate.

```js
function state_HIT() {
  if (state.entered()) {
    self.playAction('hit', 1, false, 'Instant');
  }

  if (state.elapsed >= 0.35) {
    state.change('IDLE');
  }
}
```

```python
def state_HIT():
    if state.entered():
        self.playAction('hit', 1, False, 'Instant')

    if state.elapsed >= 0.35:
        state.change('IDLE')
```

Use `state.frames` only when the behavior intentionally depends on completed update pulses:

```js
if (state.frames >= 10) {
  state.change('READY');
}
```

## Checking and Listing States

You can validate optional states or inspect the script:

```js
console.log(state.available()); // ['ATTACK', 'IDLE', 'MOVING']

if (state.has('ATTACK')) {
  state.change('ATTACK');
}
```

```python
print(state.available())

if state.has('ATTACK'):
    state.change('ATTACK')
```

Trying to start or change to a missing state returns `false` and writes an EDGE warning to the Console. The warning includes the expected function name.

## Objects, Widgets, and Global Scripts

The state machine belongs to the **script attachment**, not to the source file globally.

- A script attached to an object has its own machine and uses that object as `self`.
- A script attached to a widget has its own machine and uses that widget's script owner as `self`.
- A script configured as a **Global Script** has one machine for that global attachment.
- The same source script attached to two different owners receives two independent machines.
- Changing one attachment's state does not affect another attachment using the same source file.

This isolation allows several enemies to use the same `enemy_ai.js` or `enemy_ai.py` file without sharing `current`, `elapsed`, or `frames`.

## `state` Versus `State`

These names serve different purposes:

| Name | Purpose |
| --- | --- |
| `state` | Native state-machine controller: `start`, `change`, `run`, `entered`, and state information. |
| `State` | Persistent dictionary/object for arbitrary values owned by the current script attachment. |

They can be used together:

```python
from edge import State, state


def state_ATTACK():
    if state.entered():
        State['attackCount'] = State.get('attackCount', 0) + 1
```

## Stopping and Restarting

`state.stop()` prevents `state.run()` from executing handlers. It does not delete the last current state name.

```js
state.stop();

// Later, starts again and resets entry timing.
state.start('IDLE');
```

Calling `state.start()` again always starts a fresh machine session at the requested state and resets state timing.

## Common Mistakes

### Calling `start()` every frame

Do not restart the machine inside `update()`:

```js
function update() {
  state.start('IDLE'); // Wrong: resets the state every frame.
  state.run();
}
```

Call `state.start()` once from the script lifecycle `start()` instead.

### Forgetting `state.run()`

Starting selects the initial state, but state handlers execute only when `state.run()` receives a pulse. Normally, call it once in `update()`.

### Calling `state.run()` more than once per frame

Each successful call executes the current state and advances `elapsed` and `frames`. Calling it multiple times in one frame can duplicate gameplay work.

### Using the wrong function name

`state.start('ATTACK')` requires a top-level function named exactly `state_ATTACK()`.

### Naming files instead of functions

A file named `state_attack.py` does not automatically become a state. Detection is based only on top-level `state_<NAME>()` functions inside the attached script.

### Selecting an isolated attachment function

If the script attachment is set to one isolated function, EDGE does not automatically dispatch the full `start()` and `update()` lifecycle. Use **Entire script** for the standard pattern shown on this page.

## Recommended Structure

For readable scripts:

1. Put reusable helper functions first.
2. Group all `state_<NAME>()` functions together.
3. Keep `start()` responsible for selecting the initial state.
4. Keep `update()` responsible for one `state.run()` call.
5. Use `state.entered()` for one-time setup and normal state code for continuous behavior.
6. Use `state.elapsed` instead of counting frames for time-based gameplay.

## See Also

- [Lifecycle and Events](/scripting/events-lifecycle)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
- [Python Context, Lifecycle and Functions](/python/context-lifecycle)
- [Input, Time and Script Context](/scripting/api-input-time-context)
- [Flow and State Nodes](/nodes/flow)
