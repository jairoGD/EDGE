# Audio API Reference

This page documents runtime audio playback and control in `logic`.

## Quick Start

```js
function start() {
  // Simple non-spatial UI sound
  logic.playSound('ui/click.wav', 'play', null, false, 0.8);
}
```

```python
def start():
    logic.playSound("ambience/wind.mp3", "loop end", None, False, 0.8)
```

Sound paths are relative to the project's `sounds` folder. For example, the
asset `sounds/ambience/wind.mp3` is played with:

```js
logic.playSound('ambience/wind.mp3');
```

## API Surface

You can use audio through:

- `logic.playSound(...)`
- `logic.Audio.stop(...)`
- `logic.Audio.stopAll()`

## 1. Play Sound

### `logic.playSound(soundPath, mode, origin, spatial, volume, ...)`

Plays a sound and returns a sound handle when successful.

Parameters:

- `soundPath`: path relative to the project's `sounds` folder, such as `ambience/wind.mp3`.
- `mode`: `play`, `loop`, or `loop end`.
- `origin`: optional object reference (GameObject, mesh, object name, or UUID).
- All remaining settings are positional arguments; no options object is used.

Return:

- Sound object handle when playback starts.
- `null` when path is invalid, loading fails, or host is unavailable.

## 2. Stop Sounds

### `logic.Audio.stop(options = {})`

Stops currently playing sounds with optional filters.

Supported filters:

- `origin`: stop sounds attached to a specific origin object.
- `path` or `soundPath`: stop sounds matching that sound file.

You can combine filters:

```js
logic.Audio.stop({ origin: 'Player', path: 'sfx/step.wav' });
```

Return:

- `true` when stop call was executed.
- `false` only when engine audio stop function is unavailable.

### `logic.Audio.stopAll()`

Stops all managed runtime sounds.

## 3. Playback Modes

Set the second argument, `mode`, to control what a new execution pulse does:

| Mode | First pulse | Later pulse while playing | Continuous calls from `update()` |
| --- | --- | --- | --- |
| `play` | Plays the sound once to the end | Starts another one-shot | Starts a new one-shot on every call |
| `loop` | Starts a loop | Restarts the loop from the beginning | Restarts on every call |
| `loop end` | Starts a loop | Keeps the current loop running | Safe: reuses the current loop without restarting |

The default is `play`. Mode names are case-insensitive, so the visual node's
`Play`, `Loop`, and `Loop End` values have the same behavior.

Use `loop end` for a loop triggered by code that can run every frame:

```js
function update() {
  logic.playSound('ambience/rain.wav', 'loop end', self, true, 0.6);
}
```

Calls using `loop end` reuse a managed loop with the same sound path, origin,
and spatial mode. Every call also reapplies the latest mutable arguments without
restarting the audio: `volume`, `playbackRate`, distance settings, directional
cone, and `offset`. This makes expressions backed by variables safe inside
`update()`:

```py
def update():
    logic.playSound(
        "BGM.mp3", "loop end", None, False,
        volume=logic.globalvar["musicVolume"]
    )
```

The sound path, origin, and spatial mode identify which managed loop is reused;
changing one of those selects a different loop. Stop the current loop with
`logic.Audio.stop(...)` when leaving the state.

## 4. Positional Arguments

Arguments, in order:

1. `soundPath`
2. `mode` (default `play`): `play`, `loop`, or `loop end`
3. `origin` (default `null`)
4. `spatial` (default `true`)
5. `volume` (default `1.0`)
6. `playbackRate` (default `1.0`)
7. `refDistance` (default `2.0`)
8. `maxDistance` (default `30.0`)
9. `rolloffFactor` (default `1.0`)
10. `distanceModel` (default `inverse`): `linear`, `inverse`, or `exponential`
11. `coneInner` (default `360`)
12. `coneOuter` (default `360`)
13. `coneOuterGain` (default `0`)
14. `offset` (default `null`): local `{ x, y, z }` offset
15. `ignoreMissing` (default `false`)

Notes:

- When `spatial` is true and `origin` is omitted, sound can attach to camera/scene fallback.
- Non-loop sounds are auto-disposed when they end.
- Do not include the leading `sounds/` in normal code. It is accepted for convenience and normalized without duplication.

## 5. Common Examples

### UI click (2D sound)

```js
logic.playSound('ui/click.wav', 'play', null, false, 0.7);
```

### Weapon shot from player (3D positional)

```js
logic.playSound(
  'weapons/shot.wav', 'play', 'Player', true, 1.0,
  1.0, 2.5, 45, 1.2
);
```

### Looping engine sound that restarts on a new pulse

```js
logic.playSound('vehicles/engine_loop.wav', 'loop', 'Car', true, 0.9);
```

### Stop all footstep sounds from one actor

```js
logic.Audio.stop({
  origin: 'Player',
  path: 'sfx/footstep.wav'
});
```

### Stop everything

```js
logic.Audio.stopAll();
```

## 6. Practical Tips

- Pass `false` as the fourth argument for UI and menu sounds.
- Use `loop` when a new event should restart the current loop.
- Use `loop end` for ambient sounds or calls made from `update()`, then stop explicitly on state exit.
- In `loop end`, changing a mutable argument updates the existing sound without restarting it.
- Keep volume conservative when many sounds can play at once.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Practical Recipes](/scripting/practical-recipes)
