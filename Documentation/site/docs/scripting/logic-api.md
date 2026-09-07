# JavaScript Scripting Overview

`logic` is the runtime JavaScript API available inside game scripts.

## Runtime Context

Inside script execution (`start()`, `update()`, `fixedUpdate()`), the engine provides:

- `logic`
- `self` (current script owner/host)
- `input`
- `Time`
- `State`
- `deltaTime`

## Script Style (Important)

Use plain function declarations in project scripts:

```js
function start() {}
function update() {}
function fixedUpdate() {}
```

Do not rely on module syntax like `export function ...` in regular project scripts.

## Script Attachments

An object or widget attachment can run either:

- the **Entire script**, using its normal lifecycle hooks; or
- one **isolated top-level function**, selected in the Inspector.

Objects support `Start` and `Update`. Widgets support `Start`, `Update`, and `On Click`.
See [Script Attachments and Isolated Functions](/scripting/script-attachments) for the complete workflow.

## Widget-Attached Script Context

When a `.js` script is attached directly to a GUI widget:

- It still receives normal script globals (`logic`, `self`, `input`, etc.).
- `self` is an internal widget logic host object.
- For widget operations, prefer GUI API by widget id/logicName or widget-local logic nodes.

## Recent API Additions

| Feature | JavaScript entry point |
| --- | --- |
| Current script owner | `self` |
| Active camera | `logic.getActiveCamera()` |
| Atmospheric time | `logic.TimeOfDay` |
| 3D and planar aiming | `self.lookAt(...)`, `self.lookAt2D(...)` |
| Global/object variables | `logic.globalvar[name]`, `logic.getGlobalVariable(...)`, `self.getVariable(...)` and setters |
| Model mesh inspection | `self.getMeshes()`, `self.getMeshNames()`, `self.getMeshVertices()` |
| Individual mesh properties | `self.meshes[meshReference].visible`, `.castShadow`, `.position`, etc. |
| GUI event states | `gui.widgetClicked(ref, 'click' | 'hold' | 'released' | 'over')` |
| Animation interruption | fourth `playAction()` argument: `Smooth`, `Responsive`, or `Instant` |

The JavaScript and Python stubs include accepted string literals, option shapes, return types, and hover descriptions.

## Atmospheric Time

`logic.TimeOfDay` reads or changes the current atmospheric scene time in hours. Values are clamped to the `0`–`24` range, and decimal values provide minute-level control. The scene's **Ambient Method** must be set to **Atmospheric** for the change to affect the rendered sky and lighting.

```js
function start() {
  logic.TimeOfDay = 18.5; // 18:30
}

function update() {
  logic.TimeOfDay = (logic.TimeOfDay + Time.deltaTime * 0.1) % 24;
}
```

```python
from edge import Time, logic

def start():
    logic.TimeOfDay = 18.5  # 18:30

def update():
    logic.TimeOfDay = (logic.TimeOfDay + Time.deltaTime * 0.1) % 24
```

## API Pages

The API reference is split by category so each page stays readable and practical.

Current category:

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Audio API Reference](/scripting/api-audio)
- [Camera API Reference](/scripting/api-camera)
- [Character API Reference](/scripting/api-character)
- [System API Reference](/scripting/api-system)
- [Input, Time and Script Context](/scripting/api-input-time-context)
- [GUI API Reference](/scripting/api-gui)

Copy-paste script examples:

- [Practical Recipes](/scripting/practical-recipes)

## Minimal Example

```js
function update() {
  const target = logic.getObject('Enemy');
  if (!target) return;

  self.lookAt(target, '-Z Axis', 'All Axis', 1, 360);
}
```

## See Also

- [Lifecycle and Events](/scripting/events-lifecycle)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
- [Python Documentation](/python/index)
- [Editor: Logic Editor Concepts](/editor/logic-editor)
