# EDGE API Basics

`EDGE` is the runtime JavaScript API available inside game scripts.

## Runtime Context

Inside script execution (`start()`, `update()`, `fixedUpdate()`), the engine provides:

- `EDGE`
- `edge` (alias)
- `gameObject` (current script owner/host)
- `Input`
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

## Widget-Attached Script Context

When a `.js` script is attached directly to a GUI widget:

- It still receives normal script globals (`EDGE`, `gameObject`, `Input`, etc.).
- `gameObject` is an internal widget logic host object.
- For widget operations, prefer GUI API by widget id/logicName or widget-local logic nodes.

## How API Pages Are Organized

The API reference is split by category so each page stays readable and practical.

Current category:

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Audio API Reference](/scripting/api-audio)
- [Camera API Reference](/scripting/api-camera)
- [Character API Reference](/scripting/api-character)
- [Sprite / 2D Animation API](/scripting/api-sprite)
- [System API Reference](/scripting/api-system)
- [Input, Time and Script Context](/scripting/api-input-time-context)
- [GUI API Reference](/scripting/api-gui)

Copy-paste script examples:

- [Practical Recipes](/scripting/practical-recipes)

## Minimal Example

```js
function update() {
  const target = EDGE.getObject('Enemy');
  if (!target) return;

  EDGE.lookAt(gameObject, { atObject: target, turnSpeed: 360 });
}
```

## See Also

- [Lifecycle and Events](/scripting/events-lifecycle)
- [Editor: Logic Editor Concepts](/editor/logic-editor)
