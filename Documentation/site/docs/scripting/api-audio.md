# Audio API Reference

This page documents runtime audio playback and control in `logic`.

## Quick Start

```js
function start() {
  // Simple non-spatial UI sound
  logic.playSound('ui/click.wav', null, { spatial: false, volume: 0.8 });
}
```

## API Surface

You can use audio through:

- `logic.playSound(...)` (shortcut)
- `logic.Audio.play(...)`
- `logic.Audio.stop(...)`
- `logic.Audio.stopAll()`

## 1. Play Sound

### `logic.playSound(soundPath, origin = null, options = {})`

Alias to `logic.Audio.play(...)`.

### `logic.Audio.play(soundPath, origin = null, options = {})`

Plays a sound and returns a sound handle when successful.

Parameters:

- `soundPath`: sound file path.
- `origin`: optional object reference (GameObject, mesh, object name, or UUID).
- `options`: playback/spatial options.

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

## 3. Playback Options (`play`)

Main options:

- `spatial` (`true` by default): positional 3D audio.
- `volume` (`1.0` default): minimum `0`.
- `loop` (`false` default): loop playback.
- `playbackRate` (`1.0` default): minimum `0.01`.
- `stopPrevious` (`false` default): stop previous same sound on same origin before playing.

Spatial-only options (`spatial: true`):

- `refDistance` (default `2.0`)
- `maxDistance` (default `30.0`)
- `rolloffFactor` (default `1.0`)
- `distanceModel`: `linear`, `inverse` (default), or `exponential`
- `coneInner` (`0..360`, default `360`)
- `coneOuter` (`0..360`, default `360`)
- `coneOuterGain` (`0..1`, default `0`)
- `offset`: local sound offset from origin `{ x, y, z }`

Notes:

- When `spatial` is true and `origin` is omitted, sound can attach to camera/scene fallback.
- Non-loop sounds are auto-disposed when they end.
- Paths are normalized internally to the project `sounds` folder when needed.

## 4. Common Examples

### UI click (2D sound)

```js
logic.playSound('ui/click.wav', null, {
  spatial: false,
  volume: 0.7
});
```

### Weapon shot from player (3D positional)

```js
logic.playSound('weapons/shot.wav', 'Player', {
  spatial: true,
  volume: 1.0,
  maxDistance: 45,
  refDistance: 2.5,
  rolloffFactor: 1.2
});
```

### Looping engine sound, replacing previous loop

```js
logic.Audio.play('vehicles/engine_loop.wav', 'Car', {
  spatial: true,
  loop: true,
  stopPrevious: true,
  volume: 0.9
});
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

## 5. Practical Tips

- Use `spatial: false` for UI and menu sounds.
- Use `stopPrevious: true` for rapid one-shot sounds that should not stack.
- For ambient loops, keep `loop: true` and stop explicitly on state exit.
- Keep volume conservative when many sounds can play at once.

## See Also

- [GameObject API Reference](/scripting/api-gameobject)
- [Animation API Reference](/scripting/api-animation)
- [Practical Recipes](/scripting/practical-recipes)
