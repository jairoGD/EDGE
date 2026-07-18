# Python Gameplay Scripts

EDGE accepts `.py` files as optional project script assets. The editor compiles them with Transcrypt before play or export. The game runtime executes only the generated JavaScript bundle; it does not include Python, CPython, Pyodide, or a Python-to-JavaScript bridge.

## Editor Setup

The editor backend needs Transcrypt on Python 3.8-3.12:

```bash
python -m pip install -r requirements-editor.txt
```

If `uv` is installed, EDGE can automatically use a managed Python 3.12 Transcrypt environment. `EDGE_TRANSCRYPT_PYTHON` can point to a specific compatible Python executable.

## Workflow

1. In the Scripts library, choose **New Python Script**.
2. Edit the `.py` source in Script Editor.
3. Save to compile automatically, or use **Recompile Python**.
4. Attach it from the object Inspector with **+ Python**.
5. Check compilation status, compiler output, and the stable asset UUID in the file Inspector.

Generated files live under the hidden project folder `.edge/python/`. Web and Windows builds compile every Python asset, omit all `.py` sources, and package only JavaScript output.

When the first Python asset is compiled, EDGE creates `types/edge.pyi`, `types/builtins.pyi`, `types/edge.d.ts`, `.vscode/settings.json`, and `pyrightconfig.json` in the project. `edge.pyi` describes the optional `edge` imports, while `builtins.pyi` extends the standard Pylance builtins with EDGE's global utility functions. Pylance remains enabled for API autocomplete and syntax diagnostics, but CPython semantic type checking is disabled because EDGE executes Transcrypt-generated JavaScript rather than CPython. The compiler removes `from edge import ...` before invoking Transcrypt, so this import exists only for Pylance and never enters the generated JavaScript.

## Gameplay Example

```python
from edge import logic, Input, Time, State, object


def start():
    print("Python script started on", object.name)


def playAction(action_name="player_idle", loop=True):
    return object.playAction(action_name, 1.0, loop)


def applyMovement(x, y, z, speed=1.0):
    object.move(x * speed, y * speed, z * speed, True)


def setVelocity(x, y, z, is_global=True):
    object.setVelocity(x, y, z, is_global)


def update():
    horizontal = Input.axis("Horizontal")
    vertical = Input.axis("Vertical")
    applyMovement(horizontal, 0, -vertical, 4.0)
```

Game Controller and object variables use the same runtime API as JavaScript:

```python
from edge import logic, object


def update():
    score = logic.getGlobalVariable("Score", 0)
    logic.setGlobalVariable("Score", score + 1)

    health = object.getVariable("Health", 100)
    object.setVariable("Health", health - 1)
```

`setGlobalVariable()` and `setVariable()` return `False` if the named variable was not previously defined in the Game Controller or object Inspector.

## Global Utility Functions

Script utility functions are injected directly into every Python gameplay script. They do not need to be imported from `edge`:

```python
from edge import object


def update():
    if object.position.x > 100 and doOnce():
        print("Passed position 100")
```

The global utilities are `sendMessage`, `receiveMessage`, `DoOnce`, `doOnce`, `resetDoOnce`, `wait`, `resetWait`, `setLogicState`, `getLogicState`, `setGlobalLogicState`, and `getGlobalLogicState`.

When `doOnce()` is called without a key, EDGE creates a high-entropy random float for that callsite and reuses it on later frames. Different keyless calls therefore do not conflict, while each individual call still returns `True` only once. Calling `resetDoOnce()` without a key clears every Do Once state in the current script.

`object` is the object that owns the script and is available as a typed global.
Lifecycle functions do not need to receive it as a parameter. Avoid `def start(object):`,
because an untyped parameter shadows the typed global and Pylance treats it as `Any`.

Python scripts receive the engine API as `logic`, plus `Input`, `Time`, `State`, and the attached object through the typed global `object`.

Transcrypt supports a practical Python subset, not every CPython package or language feature. Gameplay code must remain browser-compatible and cannot import native Python modules.
