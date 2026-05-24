# Lifecycle and Events

Gameplay behavior is driven by lifecycle hooks and event-like execution points.

## Core Lifecycle Moments

- Initialization/startup.
- Per-frame update.
- State enter/exit transitions.
- Action complete signals.
- Collision/trigger interactions.

## Recommended Event Flow

1. Initialize state on enter/start.
2. Poll or react in update.
3. Gate transitions with explicit conditions.
4. Handle completion events (for example animation `finished`) before switching state.

## Re-Entry Considerations

When returning to a previously used state:

- Reinitialize state-local variables as needed.
- Ensure one-shot actions have fresh start conditions.
- Prevent stale completion flags from instantly skipping behavior.

## Debugging Lifecycle Issues

- Log transition reasons, not only transition results.
- Track which node/hook triggered each important action.
- Validate event order under rapid state changes.

## See Also

- [Scripting: EDGE API Basics](/scripting/edge-api)
- [Animation Nodes](/nodes/animation)
- [Flow and State Nodes](/nodes/flow)

