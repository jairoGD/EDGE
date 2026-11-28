# Logic Editor Concepts

The Logic Editor is where you build gameplay behavior visually with nodes, links, and states.

Think of it like this:

- A **State** is a behavior mode (Idle, Attack, Dialogue, Dead).
- A **Node** does one task (check input, play animation, move, spawn, set variable, etc.).
- A **Link** connects one node to another so logic can continue.

## States: The Core Workflow

Most game behaviors should be state-based.

Examples:

- `Idle`: waiting / patrol.
- `Chase`: follow player.
- `Attack`: attack pattern.
- `Stunned`: temporary disable.
- `Dead`: cleanup and end behavior.

Good practice:

1. Keep each state focused on one behavior.
2. Create clear transition conditions between states.
3. Avoid giant "do everything" states.

## Startup State vs Active State

- **Startup State**: the state where this logic starts when gameplay begins.
- **Active State**: the state currently running right now.

If your behavior starts in the wrong place, the first thing to check is the Startup State.

## Node Flow (How Logic Moves)

- `EDGE-start` and `EDGE-update` are core event-entry nodes.
- Execution links (`exec`) decide **when** something runs.
- Data links (`float`, `boolean`, `vec3`, etc.) provide **what values** nodes use.

Simple pattern:

1. Event node starts flow (`START`, `UPDATE`, input/event trigger).
2. Condition node checks if action should happen.
3. Action node executes (move, animate, spawn, set state, etc.).

## Building Clean Graphs

To keep graphs readable as your game grows:

1. Build behavior in small chunks, not one long chain.
2. Name states clearly (`Idle`, `Jump`, `AttackHeavy`).
3. Keep related nodes physically grouped in the canvas.
4. Use comments/frames to separate sections by purpose.
5. Reuse patterns with custom group nodes when they repeat often.

## Custom Group Nodes (Reusable Logic)

Use group nodes when you repeat the same logic in many places.

- A group is a reusable node with internal graph logic.
- You can enter group editing mode, change internals, and return to the main graph.
- This is ideal for reusable gameplay blocks (cooldowns, target filtering, damage calculation, UI pulses).

## Debugging While Playing

The Logic Editor can show runtime activity:

- Active links can be highlighted while the game is running.
- State Debug can follow runtime state switches automatically.

This helps answer practical questions quickly:

- "Why didn't this action fire?"
- "Which branch is being used?"
- "Did the character actually switch to Attack state?"

## Common Mistakes to Avoid

- Leaving everything in one state.
- Triggering one-shot actions every frame without guards.
- Forgetting to define a startup state.
- Creating unclear transitions with no obvious condition.
- Duplicating large node blocks instead of turning them into reusable groups.

## See Also

- [Nodes Overview](../nodes/index.md)
- [Animation Nodes](../nodes/animation.md)
- [Sprite object Nodes](../nodes/sprite-object.md)
- [Scripting: Lifecycle and Events](../scripting/events-lifecycle.md)
