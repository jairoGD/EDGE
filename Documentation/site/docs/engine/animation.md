# Animation System

EDGE 3D animation is action-based and runs per object using `THREE.AnimationMixer`.

## Authoring and Evaluation

The [Action Editor](/editor/action-editor) edits `.action` clips and layered `.actionsrc` documents. An Action Source can combine Override, Combine, and Additive layers; **Save Action** produces a baked `.action` for runtime playback. `.actionsrc` is an editor authoring format, while the runtime loads `.action` assets.

The editor previews animated transforms together with rig constraints such as IK and Bone Physics. **Action > Bake Action** samples selected objects or bones across a frame range. **Rec** captures their evaluated transforms during actual Action Editor playback, including Bone Physics, and writes the last complete playback pass as keys. Use Rec when the live simulation's phase matters to a loop; an offline bake advances a fresh physics simulation frame by frame and can produce a different result.

For Bone Physics, **While run anim** is available when **Enable Simulation** is on and is off by default. When enabled, it advances physics only during animation playback and holds the current simulated pose while paused. Recording keys does not automatically disable the live constraint; disable simulation manually when you need to view the keyed result by itself.

## Core Terms

- Action: one named clip on an object.
- Loop action: repeats continuously (`LoopRepeat`).
- One-shot action: plays once (`LoopOnce`).
- Blend In: fade time to reach full weight.
- Blend Out: fade time to leave the pose.
- Influence: action weight (`0..1`).

## What Happens When You Play an Action

When `playAction` is requested:

1. The action is loaded (if needed) from `actions/<name>.action`.
2. Runtime settings are applied: speed, loop, blend, influence, mode, interrupt mode.
3. The action becomes a playback request for the current frame.
4. Replace actions are resolved so the most recent replace request stays as the main action.
5. Other replace actions fade out or are cut, depending on interrupt mode.

## Blend In and Blend Out (Practical Meaning)

- Higher `Blend In` gives smoother entry but slower reaction.
- Higher `Blend Out` gives softer exit but slower transition.
- `Blend Out = 0` cuts immediately.
- One-shots clamp on last frame when finished (they do not snap back to bind pose).

## Playback Modes and Mixing

### Replace

- Main full-body flow.
- Use for locomotion and primary state actions (`idle`, `run`, `jump_loop`).
- Only one replace request is kept as main winner in the frame.

### Overlay

- Layered behavior on top of replace.
- Good for attack/cast/reaction layers while locomotion continues.

### Additive

- Additive is supported as a variant of overlay.
- Use for subtle extra motion (recoil, breathing, camera-reactive offsets).

## Interrupt Modes (Transition Policy)

- `Smooth`: previous replace action exits using its own `Blend Out`.
- `Responsive`: previous replace action exits using incoming `Blend In`.
- `Instant`: previous replace action is cut immediately.

Use `Instant` for hard gameplay priority (parry, hit-stop recovery). Use `Smooth` for normal character flow.

## By Node vs By Script

- In nodes (`PLAY ACTION`), interrupt is exposed as `Instant Interrupt` checkbox (on/off behavior).
- In script (`self.playAction`), interrupt accepts `Smooth`, `Responsive`, or `Instant`.

## Recommended Setup Patterns

1. Locomotion base:
- Keep `idle/walk/run` in `Replace` mode.

2. Combat layer:
- Play attack/reaction as `Overlay` or `Additive`.

3. One-shot transition:
- Use `loop = false`.
- React on finish event (`ON ACTION FINISHED`) to move state forward.

## Common Mistakes

- Using `Replace` for everything (kills layered behavior).
- Very large blends on fast combat actions.
- Triggering many conflicting replace actions every frame without clear state conditions.
- Forgetting that one-shot finish should drive transition logic.

## See Also

- [Action Editor](/editor/action-editor)
- [Animation Nodes](/nodes/animation)
- [Animation API Reference](/scripting/api-animation)
