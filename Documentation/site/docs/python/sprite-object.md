# Sprite object: Python API

A **Sprite object** (`SpriteObj`) is a plane that displays one 2D animation at a time. Attach a Python script to it in the **Logic** tab. In that script, `self` refers to the Sprite object directly.

Create the object from the editor's Add menu. In **Render → Sprite animations**, add animations such as `idle` and `walk`. Each animation has its own sprite sheet layers, Rows, Columns, Directions, Frames / sec, Speed, Loop, Flip, and frame ranges. Choose sprite sheets from the **Textures** category. All layers in an animation share its grid and frame ranges. Frames are numbered **from 1**, left to right and top to bottom; layers are indexed **from 0**.

Enable **Flip** on an animation to mirror its visible layers when the object moves left along world X. Moving right restores the original orientation; moving only vertically leaves the last facing unchanged. The original sheet should face right. Flip changes the visual planes only, so physics and object rotation are unaffected.

The object starts with the built-in Standard material. You can assign a `.mat` asset in Render to use its lighting and shader settings. The sprite sheet supplies each layer's color map. Transparent pixels are excluded from the projected shadow.

The following examples use a whole script attached to a Sprite object. EDGE supplies `self` at runtime; the `from edge import self` line provides editor autocomplete and is removed during compilation.

## Select and restart an animation

```python
from edge import self


def start():
    self.play("idle")


def begin_walking():
    self.play("walk", True)  # Restart at the first frame, or last if Speed is negative.
```

`self.play(name, restart=False)` returns `True` if the animation exists. Selecting a different animation starts it from its first frame when Speed is positive, or its last frame when Speed is negative. Calling `play` on the active animation keeps its current frame unless `restart=True`. Only one animation is displayed at a time.

You can also select an animation through its `visible` property:

```python
self.animation["walk"].visible = True   # Select walk.
self.animation["walk"].visible = False  # Hide it if walk is active.
```

Setting `visible` on an inactive animation to `False` leaves the current animation alone. For a deliberate restart, use `play(name, True)`.

## Set the direction

```python
self.play("walk")
self.setDirection(0)
self.setDirection(1)
```

`setDirection(index)` selects a direction using a **zero-based** index. The available indexes depend on the animation's Directions value: `0` for one direction, `0–1` for two, `0–3` for four, and `0–7` for eight. Index `0` corresponds to the first Frame ranges row in the Inspector, index `1` to the second, and so on. Changing direction starts at that direction's first frame, or its last frame when Speed is negative. The method returns `False` when there is no active animation.

## Control playback speed and reverse playback

Speed belongs to each animation. The effective frame rate is **Frames / sec × absolute Speed**. Positive values advance through the range, `0` pauses, and negative values run backward.

```python
self.animation["walk"].speed = 1.0   # Normal speed.
self.animation["walk"].speed = 2.0   # Twice as fast.
self.animation["walk"].speed = 0.0   # Pause on the current frame.
self.animation["walk"].speed = -1.0  # Play backward at normal speed.
self.animation["walk"].speed = -0.5  # Play backward at half speed.
```

The equivalent method returns `True` if the animation exists and the speed is a finite number:

```python
self.setAnimationSpeed("walk", -2.0)
self.play("walk", True)  # Restart at the last frame and move backward.
```

Changing the sign while a middle frame is showing continues from that frame in the new direction. When a stopped animation is at its first frame and Speed changes to negative, it moves to the last frame so reverse playback can begin. Changing back to positive at the last frame moves to the first. With **Loop** enabled, playback wraps at either end; otherwise, it stops on the boundary frame. The Inspector's **Preview** plays the chosen direction in the 3D View without running gameplay scripts.

## Show and hide sprite sheet layers

Layers are specific to an animation. Address them by their Inspector name or zero-based index:

```python
from edge import self


def start():
    self.play("idle")
    self.animation["idle"].layer["Sword"] = False


def equip_sword():
    self.animation["idle"].layer["Sword"] = True
    self.animation["walk"].layer["Sword"] = True


def unequip_sword():
    self.animation["idle"].layer["Sword"] = False
    self.animation["walk"].layer["Sword"] = False
```

`self.animation["walk"].layer[1] = True` addresses the second layer. To check whether a layer is visible, read the same property:

```python
sword_is_visible = self.animation["walk"].layer["Sword"]
```

The method form returns `False` if the animation or layer does not exist:

```python
changed = self.setLayerVisible("walk", "Sword", False)
changed = self.setLayerVisible("walk", 1, True)
```

Changing a layer on an inactive animation takes effect when that animation is selected. Hide a layer to remove it from both the visible sprite and its shadow.

## Reference

| API | Effect |
| --- | --- |
| `self.animation[name].visible` | Read whether the animation is active; set `True` to select it or `False` to hide it when active. |
| `self.animation[name].speed` | Read or set that animation's signed playback multiplier. |
| `self.animation[name].layer[name_or_index]` | Read or set a layer's visibility. Indexes start at 0. |
| `self.play(name, restart=False)` | Select an animation; optionally restart. Returns `bool`. |
| `self.setDirection(index)` | Select the active animation's direction row. Returns `bool`. |
| `self.setAnimationSpeed(name, speed)` | Set a signed playback multiplier. Returns `bool`. |
| `self.setSpriteLoop(name, loop)` | Enable or disable looping for an animation. Returns `bool`. |
| `self.setSpriteFrame(frame)` | Select a one-based frame in the active direction's range. Returns `bool`. |
| `self.getSpriteCompletion()` | Return `finished` and `atLastFrame` for the active animation. `finished` requires Loop to be off. |
| `self.setLayerVisible(animationName, layer, visible)` | Set layer visibility by name or index. Returns `bool`. |

Animation names and layer names are case sensitive. Configure animations, frame ranges, and layer sprite sheets in the Inspector; the script API controls which configured assets play and which layers are shown.

See [Sprite object nodes](../nodes/sprite-object.md) for visual logic, [Python context and lifecycle](context-lifecycle.md) for script attachment rules, and [GameObjects and Components](../engine/game-objects.md) for the editor setup.
