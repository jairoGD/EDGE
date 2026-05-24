# Animation System

EDGE animation is action-based and runs per object through `THREE.AnimationMixer`.

## Core Concepts You Actually Use

- Action: a named animation clip on an object.
- Loop: repeats continuously (`LoopRepeat`).
- One-shot: plays once (`LoopOnce`).
- Blend In / Blend Out: smooth transition timing.
- Influence: action weight.
- Playback mode:
  - `replace` (main action flow)
  - `overlay` (layered/additive style behavior)

## Practical Playback Behavior

- One-shot actions are clamped on finish and keep the final pose (instead of snapping to bind pose).
- Finished and loop events are tracked internally and can be used by logic flow.
- You can control speed, loop, playback state, and stop/fade behavior at runtime.

## Typical Gameplay Flow

1. Trigger action from Logic Editor or script.
2. Use blend values to avoid hard cuts.
3. React to finish/loop events for transitions (for example Attack -> Idle).
4. Keep locomotion loops separate from one-shot actions (hit, attack, cast, reload).

## Controls You Can Drive from Logic/API

- Play action (with loop, blend, influence, mode).
- Set action speed.
- Set action loop.
- Pause/resume playback.
- Stop action with fade.

## Best Practices

1. Use loop for idle/move, one-shot for impact actions.
2. Keep transitions explicit in your logic states.
3. Test spam/rapid-trigger cases to avoid blend conflicts.
4. Keep clip names clean and consistent.

## See Also

- [Engine: Prefabs](/engine/prefabs)
- [Editor: Overview and Workflow](/editor/overview)
