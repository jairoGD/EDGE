# Python Overview and Setup

EDGE accepts `.py` assets for gameplay code. Python is compiled to JavaScript with Transcrypt before play and before export; the browser/Electron runtime executes only the generated JavaScript bundle.

The final game does not embed CPython, Pyodide, or a Python interpreter.

## Editor Runtime

The Windows editor ships with its own Python 3.12 and Transcrypt runtime. Players and editor users do not need to install Python, Transcrypt, `pip`, or `uv`, and EDGE does not use a Python installation from `PATH`.

The repository contains a versioned runtime archive. When running the engine from its source tree, the launchers, `npm install`, `npm start`, and the editor build commands extract the private runtime automatically. It can also be prepared explicitly:

```bash
npm run prepare:python
```

Cloning or downloading the complete repository is enough: runtime preparation works offline and does not install anything globally. Packaged editor builds also contain the prepared runtime.

## Creating and Attaching a Script

1. Create a **Python Script** in the Scripts asset category.
2. Edit and save the `.py` file in the Script Editor.
3. Confirm that the file Inspector reports a successful compilation.
4. Attach the script in an object's or widget's Logic tab.
5. Choose **Entire script** or select one top-level function.
6. For an isolated function, choose `Start`, `Update`, or widget-only `On Click`.

Saving recompiles the asset automatically. **Recompile Python** forces a fresh compilation when needed.

## Generated Files and Builds

Compiled assets are stored in the project's hidden `.edge/python/` directory and indexed by `.edge/python-assets.json`.

Web and Windows builds:

- compile every Python asset;
- omit the original `.py` sources; and
- package the generated JavaScript output.

## Autocomplete and Type Stubs

EDGE creates editor support files in the project:

- `types/edge.pyi`: Python API types and accepted string literals;
- `types/builtins.pyi`: injected global utility functions;
- `types/edge.d.ts`: JavaScript API types;
- `.vscode/settings.json` and `pyrightconfig.json`: Pylance configuration.

Imports such as `from edge import logic, self` exist for autocomplete only. EDGE removes them before Transcrypt runs, then injects those names into the runtime script scope.

```python
from edge import logic, input, self


def update():
    if input.pressed("Jump"):
        self.jump(6.5, 1)
```

## Importing Another Project Script

Python scripts in the project's `scripts/` folder can import sibling modules normally. EDGE bundles the imported module together with the entry script and also removes its autocomplete-only `from edge import ...` line before Transcrypt runs.

```python
# language.py
from edge import gui

def apply(table):
    for widget_name in table.keys():
        widget = gui.getWidget(widget_name)
        if widget is not None:
            widget.text = table[widget_name]
```

```python
# mainLogic.py
import language

def start():
    language.apply({"playButton": "Play", "exitButton": "Exit"})
```

The imported file must be part of the local `scripts/` tree. Native CPython packages still cannot be imported into the browser runtime.

## Python Runtime Rules

- API method names stay in `camelCase`, exactly like JavaScript.
- Documented API parameters can be passed by position, by name, or with both styles in the same call. For example, `self.triggerEnter(tag="Player")` and `gui.createWidgetFromPrefab(prefabRef="item_test", parentRef=inventoryWidget)` are valid.
- Named parameters are checked at runtime. An unknown name or a value supplied both positionally and by name raises `TypeError`.
- Use `True`, `False`, `None`, and Python dictionaries for API options.
- Keep gameplay code browser-compatible.
- Native CPython modules and packages are not available in the game runtime.
- The API is the same engine API used by JavaScript; only the language syntax changes.

## Next Steps

- [Context, Lifecycle and Isolated Functions](/python/context-lifecycle)
- [Native Script State Machine](/scripting/state-machine)
- [Gameplay API Examples](/python/gameplay-api)
- [GUI and Widgets](/python/gui)
- [Widget Property Reference](/python/widget-properties)
- [JavaScript API Reference](/scripting/logic-api)
