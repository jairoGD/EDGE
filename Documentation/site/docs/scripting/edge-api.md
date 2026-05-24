# EDGE API Basics

`EDGE` is the runtime JavaScript API available inside game scripts.

## Runtime Context

Inside script execution (`start()`, `update()`), the engine provides:

- `EDGE`
- `edge` (alias)
- `gameObject` (current script owner)
- `Input`
- `Time`
- `State`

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
