# Collision and Trigger API

EDGE exposes the same collision state used by the Collision and Trigger logic nodes to JavaScript and Python scripts. No additional raycast or physics-world scan is performed when a script reads these methods.

## Polling from `self`

Every physics-capable GameObject provides:

- `self.collisionEnter(target, tag)` — first matching collision that began in the latest physics step.
- `self.collisionStay(target, tag)` — first matching collision active in the latest physics step.
- `self.checkCollision(target, tag)` — alias of `collisionStay()`.
- `self.collisionExit(target, tag)` — first matching collision that ended in the latest physics step.
- `self.triggerEnter(target, tag)` — first matching trigger overlap that began.
- `self.triggerStay(target, tag)` — first matching trigger overlap that remains active.
- `self.triggerExit(target, tag)` — first matching trigger overlap that ended.

Each method returns a contact object when matched, otherwise `null` in JavaScript or `None` in Python. Contact reads are non-consuming, so several scripts can inspect the same event.

```js
function update() {
  const hit = self.collisionEnter('Enemy');
  if (hit) {
    console.log('Hit enemy:', hit.other.name);
  }

  if (self.checkCollision('Floor')) {
    // The object is currently touching Floor.
  }
}
```

```python
from edge import self


def update():
    hit = self.collisionEnter("Enemy")
    if hit:
        print("Hit enemy:", hit.other.name)

    if self.checkCollision("Floor"):
        # The object is currently touching Floor.
        pass
```

## Contact Result

```js
{
  kind: 'collision' | 'trigger',
  phase: 'enter' | 'stay' | 'exit',
  self: EdgeGameObject,
  other: EdgeGameObject
}
```

The returned object is read-only for that physics frame. `enter` and `exit` are available for one processed physics step; `stay` remains available while contact continues.

## Parameters

Both parameters are optional. With no parameters, the first contact for that object and phase is returned.

The normal positional forms are:

- GameObject reference: `self.collisionEnter(enemy)`
- Name, UUID, or tag: `self.collisionEnter('Enemy_01')`
- Target plus required tag: `self.collisionEnter(enemy, 'Damageable')`

A string in the first parameter matches the object's name, UUID, or one of its tags. When `target` and `tag` are both supplied, both must match. These methods do not require a dictionary/options object.

Python callers can also select either parameter by name. For example, `self.triggerEnter(tag="Player")` filters only by tag without supplying `target`.

## Event Callbacks

For event-driven code, complete JavaScript and Python script attachments already support:

- `onCollision(other)` — runs every physics step while colliding.
- `onCollisionEnter(other)` — runs once when collision begins.
- `onCollisionExit(other)` — runs once when collision ends.
- `onTrigger(other)` — runs every physics step while overlapping.
- `onTriggerEnter(other)` — runs once when an overlap begins.
- `onTriggerExit(other)` — runs once when an overlap ends.

JavaScript:

```js
function onCollisionEnter(other) {
  if (other.tags?.includes('Enemy')) {
    console.log('Enemy entered collision');
  }
}

function onTriggerExit(other) {
  console.log(other.name, 'left the trigger');
}
```

Python:

```python
def onCollisionEnter(other):
    if "Enemy" in other.tags:
        print("Enemy entered collision")


def onTriggerExit(other):
    print(other.name, "left the trigger")
```

Callbacks require the attachment function picker to remain on **Entire script**. Polling methods can also be used inside an isolated function configured for Update.

## Physics Requirements

Collision methods require real non-trigger physics contacts and colliders. Trigger methods mirror the engine's trigger-node rules:

- `self` must use Physics Type `Trigger`.
- Character objects are detected by triggers automatically.
- Dynamic objects must enable `Can Trigger` to be detected.
- The level geometry that should block objects normally uses Static physics.

Read polling methods from `update()` for the contact state produced by the latest physics step. `fixedUpdate()` runs before that step and therefore sees the previously processed state. Event callbacks are dispatched immediately when the physics step is processed.

## Performance

The physics step records contacts once into per-object maps. Script queries only inspect the contacts already indexed for `self`; they do not rerun collision detection, calculate bounds, or cast rays. Prefer callbacks for pure one-shot reactions and polling when gameplay logic needs conditions inside `update()`.

## See Also

- [Lifecycle and Events](/scripting/events-lifecycle)
- [GameObject API Reference](/scripting/api-gameobject)
- [Engine Physics](/engine/physics)
- [Physics and Collision Nodes](/nodes/physics)
