# Physics System

EDGE uses Rapier for collisions, rigid bodies, triggers, and character movement.

## Physics Types

- `STATIC`
Does not move from simulation; used for level geometry and obstacles.

- `DYNAMIC`
Fully simulated body (mass, damping, restitution, friction, locks).

- `CHARACTER`
Kinematic character controller behavior (step height, slope limits, fall speed, friction scale).

- `TRIGGER`
Sensor-style interaction volume (detects overlap events without blocking movement).

## Collider Types

- Box
- Sphere
- Capsule
- Cylinder
- Convex Hull
- Mesh (Concave)

## Collision Groups and Masks

Physics objects, sprites, and terrain have 16 numbered collision layers. `Collision Group` selects the layers an object belongs to; `Collision Mask` selects the layers it accepts. Both objects must accept each other for a collision or trigger overlap:

`(A.group & B.mask) != 0 && (B.group & A.mask) != 0`

By default, only group 1 is selected and all 16 mask layers are selected. Click a square to toggle its layer. The settings are saved with the object and apply to character movement and ground detection too.

Scripts can read and change individual layers while the game runs. Indices are zero-based (`0` to `15`); writes update the live colliders immediately:

```js
self.collisionGroup[0] = true;
self.collisionMask[0] = false;
const acceptsLayer2 = self.collisionMask[1];
```

```python
self.collisionGroup[0] = True
self.collisionMask[0] = False
accepts_layer_2 = self.collisionMask[1]
```

Use `.bits` to read the current 16-bit integer, for example `self.collisionMask.bits`.

Important editor rules:

- `CHARACTER` uses capsule behavior as default.
- Concave `MESH` collider is for static-style usage, not normal dynamic simulation.

## Frame Integration (What Happens in Play Mode)

1. Fixed update callbacks run.
2. Physics world steps.
3. Collisions/triggers are processed.
4. Physics transforms are applied back to visual objects.

## Events You Can Use in Gameplay

- Collision: `onCollision`, `onCollisionEnter`, `onCollisionExit`
- Trigger: `onTrigger`, `onTriggerEnter`, `onTriggerExit`

These can be handled in scripts and in logic flows.

For callbacks, polling methods such as `self.collisionEnter()` and `self.triggerStay()`, parameters, return values, and JavaScript/Python examples, see [Collision and Trigger API](/scripting/api-collisions).

## Authoring Guidelines

1. Prefer simple colliders first (Box/Capsule/Sphere), then move to complex only if needed.
2. Keep dynamic body count under control in active gameplay areas.
3. Separate trigger zones from physical blockers.
4. Tune friction/restitution with gameplay feel, not only visual expectation.
5. For characters, tune `Step Height` and `Max Slope` early.

## Debugging Tips

1. Check collider offset and scale after parenting changes.
2. Confirm object physics type matches expected behavior.
3. Test collisions with both slow and fast movement.
4. Verify lock axes if object rotates/translates unexpectedly.

## See Also

- [Engine: GameObjects](/engine/game-objects)
- [Engine: Architecture](/engine/architecture)
