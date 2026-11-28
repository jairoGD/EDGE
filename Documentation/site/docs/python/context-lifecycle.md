# Python Context, Lifecycle and Functions

Every Python gameplay script receives the EDGE runtime context automatically.

## Typed Imports

Use `from edge import ...` for autocomplete and hover documentation:

```python
from edge import (
    logic,
    gui,
    input,
    Time,
    State,
    self,
)
```

The compiler removes this import before Transcrypt runs. These names are supplied by the engine at runtime.

## Getting Self / Script Owner

`self` is the direct reference to the object or widget that owns the current script:

```python
from edge import self


def start():
    print(self.name)
```

Use this same reference in complete scripts and isolated functions.

For widget attachments, `self` exposes the widget identity directly:

```python
def choose_language():
    print(self.name)       # Exact Inspector Name, for example: 日本語
    print(self.type)       # Widget type, for example: button
    print(self.logicName)  # Optional scripting name
    print(self.id)         # Stable widget id
```

`self.name` never adds a debug prefix such as `[GUI Widget]`. Use `gui.getWidget(self)` when you need the complete live widget reference and its visual properties.

## Entire Script Lifecycle

Leave the attachment function picker on **Entire script** to use lifecycle hooks:

```python
from edge import input, State, self


def start():
    State["speed"] = 4.0


def update():
    horizontal = input.axis("Horizontal")
    vertical = input.axis("Vertical")
    self.applyMovement(horizontal * State["speed"], 0, -vertical * State["speed"], True)


def fixedUpdate():
    # Physics-step work belongs here.
    pass
```

Entire scripts may also define `onMessage`, `onGUIClick`, collision hooks, and trigger hooks.

## Running One Isolated Function

The attachment can execute one top-level `def` instead of the complete script:

```python
from edge import logic, self


def initialize_enemy():
    self.setVariable("Health", 100)
    self.playAction("enemy_idle", 1.0, True, "Instant")


def update_enemy_aim():
    player = logic.getObject("Player")
    if player:
        self.lookAt2D(player, front="-Z Axis", turnSpeed=240)
```

In the Inspector:

- select `initialize_enemy` + `Start`; or
- select `update_enemy_aim` + `Update`.

Widget attachments additionally support `On Click`.

The selected function receives no positional arguments. Use `self`, `logic`, `gui`, `input`, `Time`, and `State` directly.

Selecting a function disables full lifecycle/event dispatch for that attachment. Clear the function picker to return to **Entire script**.

## Persistent State

`State` belongs to the script attachment and survives between frames:

```python
from edge import State, Time


def update_timer():
    elapsed = State.get("elapsed", 0.0)
    State["elapsed"] = elapsed + Time.deltaTime
```

## Native State Machine

Functions named `state_<NAME>` can be executed through the native per-script state machine:

```python
from edge import input, state


def state_MENU():
    if state.entered():
        print("Menu opened once")

    if input.pressed("Play"):
        state.change("GAME")


def state_GAME():
    if state.entered():
        print("Game started once")


def start():
    state.start("MENU")


def update():
    state.run()
```

`state.entered()` is true only on the first execution after entering a state. A transition requested with `state.change()` starts on the next `state.run()`. Each object, widget, or Global Script attachment keeps an independent machine.

See [Native Script State Machine](../scripting/state-machine.md) for the complete API reference and equivalent JavaScript/Python examples.

## Utility Functions

These helpers are injected globally and may also be imported for autocomplete:

- `doOnce`, `resetDoOnce`
- `wait`, `resetWait`
- `setLogicState`, `getLogicState`
- `setGlobalLogicState`, `getGlobalLogicState`

```python
def update():
    if input.down("Interact") and doOnce("interact"):
        print("Runs once while the key is held")
```

`doOnce()` works per continuous pulse. Calling the same key every frame keeps it closed.
If the condition becomes false for at least one engine frame, the next pulse returns `True`
again. It uses logical frames rather than elapsed milliseconds, so changes in FPS do not
make the pulse unstable. Use `resetDoOnce("interact")` only when you need to rearm it manually.

### Delays with `wait()` and `resetWait()`

`wait(milliseconds, key)` is a non-blocking condition. In `update()` and `fixedUpdate()`, it returns `False` until the time has elapsed, then returns `True` on every later call. `resetWait(key)` clears that countdown; the next call to `wait()` with the same key starts it again.

```python
from edge import wait, resetWait


def update():
    if wait(500, "enemy_spawn"):
        print("Spawn enemy")
        resetWait("enemy_spawn")  # The next update starts another 500 ms countdown.
```

Use the same key in both calls. Give separate timers distinct keys; omitting the key uses `"default"`. Call `resetWait()` after the timed action, since resetting it before every `wait()` call prevents the countdown from finishing. `wait()` is a condition, so it does not need `await`.

In a one-shot event such as `start()` or On Click, `wait()` schedules one delayed restart of that function. The function runs again from its first line; put side effects after the condition:

```python
from edge import wait


def start():
    if not wait(300, "intro"):
        return
    print("Intro ready")
```

For an immediate pulse with a cooldown between pulses, use `wait(500, "enemy_spawn", {"repeat": True})`:

```python
def update():
    if wait(500, "enemy_spawn", {"repeat": True}):
        print("Spawn enemy")  # Runs now, then no sooner than 500 ms after the last spawn.
```

The cooldown continues while `wait()` is not called. This also works in one-shot events such as On Click: the first click passes immediately, and a later click passes as soon as the cooldown has elapsed. Repeat mode never schedules an automatic event restart. `resetWait("enemy_spawn")` rearms the timer, so its next call passes immediately again.

## See Also

- [Python Overview and Setup](index.md)
- [Python Gameplay API Examples](gameplay-api.md)
- [Script Attachments and Isolated Functions](../scripting/script-attachments.md)
- [Native Script State Machine](../scripting/state-machine.md)
- [Lifecycle and Events](../scripting/events-lifecycle.md)
- [Collision and Trigger API](../scripting/api-collisions.md)
