# Action Editor

The Action Editor edits both baked `.action` clips and non-destructive `.actionsrc` animation documents. Both formats can animate a scene object, an armature, or a GUI widget when the selected target exposes compatible channels. Individual bones and external rig controls such as IK Handlers can be edited alongside object animation.

The editor opens as a tab beside the Asset Browser by default. Double-click any `.action` or `.actionsrc` asset to open it.

## Action Sources and Layers

Use **New Action Source** in the `actions` category to create an `.actionsrc` document. An action source keeps editable animation layers instead of flattening the result into one runtime clip.

| Format | Best used for |
| --- | --- |
| `.actionsrc` | Editable authoring, multiple layers, blend settings, and non-destructive revisions |
| `.action` | A single baked result for reuse and runtime playback |

The layer stack remains visible above the Dope Sheet or Graph Editor:

- Click a layer to edit its channels and keyframes in the timeline.
- Choose **Override**, **Combine**, or **Additive** blending.
- Adjust layer weight, mute or solo layers, and lock a layer against keyframe edits.
- Duplicate and reorder layers to build a more complex animation without modifying the original keys.
- Each layer owns an NLA keyframe block. Blocks store their own start, end, source offset, time scale, and future constraint associations in the `.actionsrc` document.
- Creating, selecting, duplicating, removing, or editing layers preserves the current playhead frame. The playhead resets only when another animation is opened.

The viewport preview evaluates all enabled layers together, including object and armature bone transforms. The active layer only determines which keys are shown and edited in the detailed timeline.

When you insert a key on a lower layer, the editor accounts for the layers above it before storing the key. This keeps an unchanged visible pose stable and lets you edit a lower layer while the full stack remains in the viewport preview. An upper Override layer at full weight still masks the lower layer in the final pose.

### Layer Blend Modes

- **Override** blends the layer pose over the accumulated pose below it. Use it when a layer should replace part or all of the earlier result.
- **Combine** applies the layer as a correction over the layers below. It is useful for adjusting an arm, posture, or other part of a base animation without rebuilding it.
- **Additive** adds transform deltas to the accumulated result. It is useful for offsets, secondary motion, breathing, recoil, and similar effects.

Layer weight controls the strength of the contribution. Mute temporarily removes a layer from evaluation, Solo isolates it, and Lock prevents accidental keyframe edits.

### Merge a Layer Down

Select a layer and click **Merge** to bake its evaluated result into the layer immediately below it. The Merge popup provides:

- **Smart Bake**, which removes redundant samples while keeping the evaluated motion within the selected threshold.
- **Available Keys** (on by default), which keeps the lower layer's original keys on channels the upper layer does not animate. Turn it off to bake every channel as before. Channels with incompatible block timing or blending are baked to preserve the evaluated motion.
- **Threshold**, which controls how much deviation is allowed before a key must be kept.
- **Bake Every**, which samples every frame or at a larger interval.

Disable **Smart Bake** when a key is intentionally required on every sampled frame. A merge is recorded as one Undo/Redo operation.

Use layers while exploring variations, then merge or save a baked `.action` when you need a simpler curve set. Keep the original `.actionsrc` when you may need to return to the editable layer structure.

`.actionsrc` is an authoring format and is not played directly by the runtime. **Save As Action** bakes an armature source into bone tracks or a widget source into widget property tracks in a playable `.action` asset.

## Create an Action

1. Open the `actions` category in the Asset Browser.
2. Click `New Action` in the category header.
3. Enter a name.
4. Open the new `.action` file.
5. Set a target before inserting the first keyframe.

A new action has no tracks and can accept any supported target. After tracks exist, another target is accepted only when it provides every channel already stored in the action. This prevents an incompatible object or widget from silently replacing the animation structure.

## Select the Target and Action

The EDGE Action Editor follows the selected scene object or GUI widget. The `Action` dropdown lists the project's `.action` and `.actionsrc` assets and changes the selected target's active editor Action.

1. Select an object in the 3D View or Outliner, or a widget in the GUI Editor.
2. Choose an animation from the `Action` dropdown.
3. Selecting that target again automatically restores its associated animation in the timeline.

Choose `None` to clear the association. Associations are editor-only conveniences stored in `.edge-editor/action-bindings.json`; they are not added to the object, widget, scene runtime data, or exported game. Selecting a GameObject that contains a skeleton exposes its bones as animation channels.

::: tip
Keep the 3D View open while editing objects or armatures, and keep the GUI Editor open while editing widgets. Moving the playhead then updates the corresponding editor immediately.
:::

## Supported Targets and Channels

### Scene Objects

Simple GameObjects expose:

- Position
- Rotation
- Scale
- Visible

Object rotation is stored as a quaternion internally. The editor handles the channel values and preview automatically.

### Armatures and Bones

An object containing bones exposes transform channels for each named bone:

- Position
- Rotation
- Scale

Imported actions can be edited by selecting the object that owns the matching `.model`. Existing bone and channel names must match the names stored in the action. Bone key creation, timeline preview, interpolation, multi-selection, and normal key editing are available.

IK Handlers appear beside bones in the Action Editor and expose animatable transform channels. They are deliberately handled like bones during editing and manipulation, but internally they are separate control objects rather than members of the skeleton. Hierarchy-aware tools therefore account for both skeletal children and externally parented controls.

When an IK constraint is enabled or disabled, EDGE synchronizes the IK and FK poses at the transition. Enabling IK moves the controls to the current FK result; disabling IK preserves the IK-evaluated pose on the affected bones. This avoids the usual pose pop when switching between IK and FK.

### GUI Widgets

Widgets expose the properties that can be animated safely in the GUI Editor:

- Position X and Position Y
- Width and Height
- Rotation
- Scale X and Scale Y
- Opacity
- Visible
- Enabled
- Value, when the widget has a numeric value
- Checked, when the widget has a checked state

Timeline preview writes these values into the live widget data. Selecting the widget again does not discard the animated value.

Layout-managed widgets can still be constrained by their parent layout. For example, a Grid Layout may control a child's position or size after the action applies it.

## Insert Keyframes

1. Select the object and choose its Action.
2. Expand the target and its channels in the left panel.
3. Click the toggle beside every channel you want to key.
4. Move the playhead to the desired frame.
5. Transform the object, bone, or widget in its normal editor.
6. Press `I` or click `Insert Key`.

A normal click on a channel toggle selects that channel exclusively. Hold `Shift`, `Ctrl`, or `Cmd` while clicking to add or remove channels from the current keying set.

Inserting a key at a frame that already has one replaces that channel's value at the frame.

## Pose Breakdowner

Select one or more bones or IK Handlers, then place the playhead between two keyed poses. Press `Shift + E` with the pointer over the Action Editor or 3D View, or choose **Action > Pose Breakdowner**. Move the mouse horizontally to blend from the preceding keyed pose (0%) toward the following one (100%). The initial blend is 50%.

While the tool is active, press `G`, `R`, or `S` to limit it to position, rotation, or scale. Press `X`, `Y`, or `Z` to limit the affected axis; press the same key again to remove that limit. Click or press `Enter` to insert the breakdown pose at the playhead. Press `Esc` or right-click to cancel and restore the pose shown before starting. Confirming creates one undoable edit. In an `.actionsrc`, the neighboring poses are evaluated from the visible layer stack and the new key is written to the active layer.

## Timeline Navigation

- Click and drag on the ruler or an empty timeline area to scrub.
- Press `Left Arrow` or `Right Arrow` to move one frame.
- Enable `Snap` to quantize the playhead and moved keyframes. During playback, `Snap Step` controls how many reference frames the animation advances per sample. Lowering the playback `FPS` slows how quickly it moves through those samples.
- Enter an exact value in `Frame` to jump directly to it.
- Press `Up Arrow` or `Down Arrow` to jump to the next or previous keyframe in the channels currently shown by the selected-channel filter.
- Negative frames are available as editable pre-roll space for organizing keys. Playback still starts at frame `0`.
- The playhead can move beyond the final keyframe, allowing new keys to extend the action.
- Use the channel search field to filter bones and channels. Search results preserve the hierarchy's manual collapsed or expanded state.
- Hold `Ctrl` or `Cmd` and use the mouse wheel over the timeline to zoom around the cursor.
- Hold the middle mouse button and drag to pan freely toward positive or negative time.
- Regular timeline zoom keeps the time beneath the mouse cursor fixed instead of anchoring the left edge.
- Change **FPS** once for the shared editor timeline. The value is global rather than stored separately for each selected object.

The playhead is also global in editor mode. Scrubbing from the Action Editor of one object updates every scene object that has an animation associated with the timeline, even when those objects are not selected. This keeps multi-character and multi-object scenes synchronized.

### Selected-Channel Filter

Click the cursor toggle beside **Keying** to show only the channels of the selected bones and IK Handlers. The filter follows the current selection. It affects keyframe selection, including `A`, box selection, and clicks, and the `Up Arrow` / `Down Arrow` keyframe jumps. Hidden channels are excluded from those operations; turning the filter off shows all channels again.

The filter also controls which channels **Rec** captures. Recording takes a snapshot of the visible channels when playback starts, so a selection change during playback does not change that recording. The filter does not change which targets **Bake Action** processes; that command uses the selected object or bones.

### Preview Range

Enable the preview-range toggle and enter **Start** and **End** in frames to limit Action Editor playback to that interval. With the pointer over the timeline, press `P` and drag to set the range. The range also supplies the initial Start and End values in the **Bake Action** popup; you can change those values before baking.

### Anim Offset

Click **Anim Offset** beside the Preview Range toggle, then directly edit a selected bone or IK Handler. Gizmo moves, pose paste, position/rotation/scale reset, Inspector transform values, and Outliner Paste Transform all recalculate the target's existing keys in the open Action. Constraint and Bone Physics evaluation do not trigger Anim Offset. It does not create a new animation layer or new keys. One edit creates one undo step. Click the toggle again to return to ordinary pose editing.

When Preview Range is enabled, only keys within its Start and End frames are affected. Hold `Ctrl` and drag inside the preview interval on the timeline ruler; the nearest edge gains a smooth fade. You can also Ctrl-drag near either edge on the timeline canvas. Drag toward the middle to increase the fade or back toward the edge to remove it. Colored bands and `IN`/`OUT` frame labels show the fade widths while dragging. Without Preview Range, Anim Offset applies to all existing keys on the moved channels.

Turning **Anim Offset** off clears both fade widths and removes their bands and labels. The Preview Range remains available for ordinary playback.

In an Action Source, Anim Offset edits only the active layer and accounts for its blend mode and weight and the visible layers above it. Locked, muted, or visually masked layers cannot receive the offset. Save the Action or Action Source to keep the changed keys.

### Animator

Create an **Animator** asset in the Actions library or open **Window > Animator**. Every graph has a permanent **Start** node pointing to its default animation state. Each animation state references one `.action` clip. Right-click a state and choose **Make Transition**, then click the destination state. You can also Shift-drag between states. A state can have multiple incoming and outgoing transitions, including multiple transitions to the same destination. Right-click a state to make it the default, or select **Start** to choose its destination. Select a transition arrow to edit its blend overlap, duration, destination offset, exit time, and conditions in the right sidebar. Conditions use the object's local variables or existing Game Controller global variables. Local references accept a name and bool, int, float, or string type; global references are selected from the project's matching variables. String conditions compare text exactly with `=` or `≠`. Save the graph as `.anmtr`.

The **Layers** bar on the left shows **Base** and any additional graphs. Click **+** to add a layer; click its name to edit that graph. Each new layer starts at an **Empty** state, which has no Action and lets earlier layers show through. Use the arrow buttons to change the order of additional layers. Right-click a layer to open its settings, duplicate it, or delete it. Base stays first and controls locomotion and root motion. The right sidebar continues to show state or transition settings when one is selected; click **Layer: …** there to return to the layer settings. Variables are shared across all layers in the Animator.

Use **Undo** and **Redo** in the Animator toolbar, or press `Ctrl+Z` and `Ctrl+Shift+Z` (`Ctrl+Y` also redoes), to reverse edits to states, transitions, variables, layers, and masks. During gameplay, the open layer highlights its active state. While two states blend, the source state is marked and the transition connection fills with the blend weight.

In a layer's settings, choose **Override** to replace earlier animation or **Additive** to apply the difference from **Reference (s)** in each Action. Set **Weight Source** to a fixed value between `0` and `1`, or bind it to an Animator Float variable; **Smooth Time (s)** controls how quickly variable changes affect the weight. With no **Bone Mask**, a layer affects every property keyed in its current Action. A bone keyed in that Action is affected throughout playback, including between keyframes. Click **Edit Masks** to select bones from a rigged model in the scene, optionally including descendants. Save the mask and select it on the layer to restrict which bones its Actions can affect. For example, mask the spine and arms on a “Sheath Sword” layer to keep the Base running animation on the legs. To stop the upper-body action, transition back to **Empty**.

#### How layers combine

Think of each layer as a separate state graph running at the same time. **Base** plays the main full-body Action. Each later layer evaluates its own Start, states, transitions, and playback time, then contributes its pose on top of the result so far. Changing Base from Idle to Run does not automatically change the state of another layer. All layers can read the same Animator variables, so you can use those variables to coordinate their graphs.

An **Empty** state has no Action and contributes no pose. In **Override** mode, a layer blends the properties keyed by its current Action toward that Action's pose; **Weight: 1** gives it full influence. A mask narrows this to the chosen bones. Without a mask, a clip containing only right-arm tracks still leaves the legs to Base, but an accidental leg track would affect the legs too. **Additive** instead applies the difference from the Action's **Reference (s)** pose. A static holding pose whose reference is the same pose would add no visible difference, so use **Override** for that case.

For a transition, **Has Exit Time** waits until the source Action reaches the chosen point. Turn it off when a variable change should act immediately. Conditions in *one* transition must **all** be true (AND). To accept *any* of several values (OR), create several transitions between the same two states, each with its own condition. The first eligible transition is chosen if several are true. **Duration** blends the source and destination contributions; a transition to **Empty** fades the layer out. Duration `0` removes it immediately. **Smooth Time (s)** affects changes to the *layer weight*, not the duration of a state transition.

The Animator reads local variables from the animated object and global variables from the Game Controller. It does not automatically write the Base state name into a variable. If an upper layer follows a variable such as `anim_state`, your gameplay logic must keep that variable in sync with the intended Base state. String comparisons are exact and case-sensitive.

#### Example: hold a sword during movement, but not attacks

Imagine a character in your own game with Idle, Run, Jump, Fall, and three attack states in Base. Suppose your gameplay logic sets a local Int variable named `anim_state` to `0`, `1`, `2`, or `3` for movement, and `4`, `5`, or `6` for attacks. You have also made a holding-pose Action named `hold_sword.action` that keys only the right shoulder, arm, hand, and fingers. These names and values are examples; use the ones in your project. The goal is to show the holding pose during movement without covering the attack poses.

1. Set up the movement and attack states in **Base** with their usual transitions. Add a layer called **Sword Hold**. Set **Blend Mode: Override**, **Weight Source: Fixed**, and **Weight: 1**.
2. Keep **Empty** as the new layer's Start state. Add **Hold Sword**, assign your holding-pose Action (called `hold_sword.action` in this example), and enable **Loop**. Optionally create a right-arm-and-hand **Bone Mask** so future tracks added to the Action cannot affect other bones.
3. Connect **Empty → Hold Sword**. Turn **Has Exit Time** off and add the condition `anim_state < 4`. A short **Duration**, such as `0.1` seconds, eases the holding pose in.
4. Connect **Hold Sword → Empty**. Turn **Has Exit Time** off and add `anim_state > 3`. Set **Duration: 0** if the attack must take control of the arm immediately. A nonzero duration deliberately lets the holding pose fade over the start of an attack.
5. Save the Animator and test a sequence that enters each movement state, attacks, then returns to movement. During gameplay, select the layer to see its active state and blend on the graph.

The numeric comparisons work here because the desired values happen to be consecutive. They are a convenience, not a requirement.

If `anim_state` were a **String** variable with values such as `"idle"`, `"run"`, `"jump"`, `"fall"`, and `"attack_hit1"`, use this arrangement instead:

| Connection | Conditions | Meaning |
| --- | --- | --- |
| Four parallel **Empty → Hold Sword** connections | One equality per connection: `anim_state = "idle"`, `= "run"`, `= "jump"`, or `= "fall"` | Any allowed state starts the hold. |
| One **Hold Sword → Empty** connection | Four conditions on that *one* connection: `anim_state ≠ "idle"` **and** `≠ "run"` **and** `≠ "jump"` **and** `≠ "fall"` | Any value outside the allowed set stops the hold. |

Leave **Has Exit Time** off on these connections. This works even when the desired states are scattered among attack states or use names instead of numbers. Alternatively, if you know every attack value, create separate **Hold Sword → Empty** connections with one attack equality each. The four inequalities cover additional or newly added non-holding states without adding another connection.

#### Example: a one-shot upper-body reaction

Keep Idle/Run in Base, then add a **Reaction** layer with an upper-body mask, **Override**, and **Weight: 1**. Keep **Empty** as Start. Add a non-looping **Hit Reaction** state using a reaction Action. Connect **Empty → Hit Reaction** with **Has Exit Time** off and a local Bool condition such as `was_hit = True`. Connect **Hit Reaction → Empty** with **Has Exit Time** on, **Exit Time: 1**, and no condition. A short duration such as `0.12` seconds blends the reaction in and out while Base keeps animating the legs. Clear `was_hit` after the reaction starts so the layer does not immediately trigger it again.

#### Example: subtle breathing on top of movement

Add a **Breathing** layer with a spine mask and a looping breathing Action. Choose **Additive**, set **Reference (s)** to a neutral pose in that Action (often `0`), and use a fixed weight such as `0.3`. The breathing difference is added to the Base pose rather than replacing the whole torso. If breathing should stop during a cinematic, use **Weight Source: Variable** with a Float value from `0` to `1`; **Smooth Time (s)** can ease changes in that weight.

#### Example: sheathe a sword while running

1. In **Base**, keep the existing locomotion states, such as **Idle** and **Run**, with their usual transitions. Assign the Animator to the character in the Geometry inspector.
2. Click **+** in the left **Layers** bar. Name the new layer **Upper Body**. Keep **Blend Mode: Override**, **Weight Source: Fixed**, and **Weight: 1**.
3. In the layer settings, click **Edit Masks**. Choose the character's rigged model as the reference, create a mask named **Arms and Spine**, and check the spine and both arms (use **Include descendants** if appropriate). Apply the mask and select it in **Bone Mask** on **Upper Body**. Leave the root and legs unchecked.
4. Keep the initial **Empty** state. Add a state named **Sheathe Sword**, select the sheathing `.action`, and turn **Loop** off. Make a transition **Empty → Sheathe Sword**; turn **Has Exit Time** off and add the condition **GuardarEspada is true**. Create **GuardarEspada** as a local Bool variable in the Animator's **Variables** section.
5. Make a transition **Sheathe Sword → Empty** with **Has Exit Time** on, **Exit Time: 1**, and no condition. Give both transitions a short **Duration**, such as `0.15` seconds, to fade the upper body in and out. Save the Animator.

When gameplay requests the action, set the character's local variable to true: `self.setVariable('GuardarEspada', true)`. Set it back to false after the action starts, so **Empty** does not start it again on the next cycle. You can detect that moment with `self.animator.justStarted('Sheathe Sword', 'Upper Body')`. The **Base** state can remain **Run** throughout; the mask lets its leg animation continue.

Assign a saved `.anmtr` to a GameObject through **Inspector > Render > Geometry > Animator**. During gameplay, **Start** selects the first state. The Animator plays each state's `.action` and chooses transitions from Exit Time and conditions. Local conditions read variables on that GameObject; global conditions read Game Controller variables. Transition duration, offset, and blend curve control the change between clips. A Character Controller with Root Motion Bone set extracts movement from that bone while the Animator plays or blends its actions.

## Playback

Set `FPS`, choose a starting frame, and click `Play`.

- `Loop` is enabled by default and restarts the preview at the beginning.
- Disable `Loop` to stop playback on the final keyframe.
- Scrubbing or editing the action stops playback.
- Playback previews every animation associated with the global editor timeline; it does not start the game runtime.
- `Alt + A` starts or stops Action playback from any panel while the Action Editor is open.

Global editor playback does not change gameplay animation behavior. Runtime animation players, state machines, and scripts continue to control gameplay independently.

### Record Evaluated Motion (Rec)

**Rec** captures the transform values observed during Action Editor playback, including the live result of Bone Physics. It is useful when a physics loop looks correct during Play but an offline bake starts from a different simulation state.

1. Select an Action or Action Source and set the desired preview range and **Loop** setting.
2. To record particular bones, select them and turn on the selected-channel filter. Leave the filter off to record all available transform channels.
3. Click **Rec** to arm it, then click **Play** or press `Alt + A`.
4. Let playback finish at least one complete pass through the range. Stop playback, or let a non-looping playback stop automatically.
5. Review the captured keys and save the Action or Action Source.

Rec writes the last complete pass into the current Action or active layer, replacing keys in the recorded time range on the captured channels. An unfinished pass is discarded. In an Action Source, unlock the active layer before recording. The captured channels are fixed when Play begins, even if the scene selection changes during playback. Rec edits the animation asset in memory; save it to keep the keys.

Recording does not disable Bone Physics. If you want to inspect the baked keys without the live simulation contributing again, disable **Enable Simulation** on those constraints manually.

## Dope Sheet and Graph Editor

The two tabs show the same action data in different forms:

- `Dope Sheet` is best for timing, selecting, and moving keyframes.
- `Graph Editor` displays animated values as curves, making interpolation and value changes easier to inspect.
- The `Summary` channel at the top of the Dope Sheet combines keyframes from every channel. Selecting a summary key selects every keyframe stored at that time.

In the Graph Editor, each transform channel and its X/Y/Z or quaternion components have two compact controls at the right of the channel row. Click the **star** to isolate that curve; click more stars to show several curves together. Clearing the last star restores the usual channel selection. Click the **eye** to hide or show a curve independently. The controls on a parent channel apply to all its components. Hidden curves cannot be selected or dragged on the graph. These display filters do not change the animation data.

Double-click a keyframe in the Graph Editor to show only its component curve. Double-click empty graph space to restore the curves that were visible before. This quick view preserves the star, eye, and hierarchy filters.

Channel groups for objects and bones start collapsed and remain in their manually chosen state when keys are inserted or the Keying set changes. Keyframe selection is shared between both views.

Armature animations start as one collapsed hierarchy row named after the armature. Expanding it reveals the individual bone transform channels, while `Summary` always combines keys from every bone. Selecting multiple bones from the same armature keeps that armature's animation visible.

Press `B` to arm box selection. Two dotted guide lines follow the cursor as feedback; click and drag to draw the selection rectangle. Repeated boxes add keyframes to the current selection, including with `Shift+B`. Clicking empty timeline space moves the playhead without clearing selected keyframes.

### Graph Editor Navigation

- Select one or more channel rows, then right-click a selected row and choose **Focus** to frame those curves in time and value. Double-click a channel row to focus it directly. Clicking a row selects it without changing its checkbox; click the checkbox itself to change the keying set.
- Clicking a frame, scrubbing the playhead, or selecting another channel in the Graph Editor keeps the current canvas position. Use **Focus** to recenter curves.
- Press `G` to move selected keyframes in time and value with the mouse; a vertical-only movement changes their values without changing their frame positions.
- Press `S` to scale selected keyframes in time and value. Press `X` after `S` for time only, or `Y` for value only. Both constrained axes respond to horizontal mouse movement. Type a factor such as `2`, `0.5`, or `-1` for an exact scale, then press `Enter` to confirm or `Esc` to cancel. The horizontal pivot is the playhead; the vertical pivot is the average value of the selected keys.
- Scroll the mouse wheel over the graph to zoom the timeline horizontally around the mouse cursor.
- Hold the middle mouse button and drag left or right to pan through time.
- Hold the middle mouse button and drag up or down to move the value view freely and inspect curves outside the automatic framing.
- Hold `Ctrl/Cmd` and scroll to expand or compress the timeline vertically. In the Dope Sheet this changes channel height; in the Graph Editor it changes the vertical curve scale.

## Bake Motion to Children

Right-click a bone channel in the Dope Sheet and choose **Bake Motion to Children...** to freeze that bone and transfer its animated motion to all directly parented transform children while preserving their original world-space result.

The command supports both kinds of direct rig child:

- Child bones in the skeleton hierarchy.
- IK Handler objects whose logical parent is the selected bone.

It is a generic hierarchy operation. The tool follows the real parenting relationships and does not search for specially named hand or foot bones. Descendants below each direct child are not keyed directly because they inherit the transferred motion from that child.

### Bake Options

- **Start Frame** and **End Frame** default to the current Action range.
- **Location**, **Rotation**, and **Scale** choose which source components are frozen and transferred.
- **Source Pose: Start Frame** freezes the source at its pose on the first frame of the range.
- **Source Pose: Current Frame** freezes it at its pose on the current playhead frame.
- **Smart Bake** simplifies the generated keys using the same curve-reduction system used by layer merging.
- **Threshold** controls the maximum simplification error.

EDGE first samples every frame and stores the final world transform of every target. Only after sampling is complete does it modify any curves. For every child and frame, it calculates the replacement local transform using matrices:

```text
new child local = inverse(new parent world) * original child world
```

The matrix is then decomposed into position, rotation, and scale keys. This works with rotated and scaled hierarchies and does not rely on simply adding transform values. The complete bake is recorded as one Undo/Redo operation.

### Root-Motion and Walk-Cycle Workflow

A common use is converting a moving character animation into a structure that is easier to edit and loop:

1. Animate the walking trajectory on the root bone.
2. Finish the broad body motion and IK control placement.
3. Right-click the root channel and choose **Bake Motion to Children...**.
4. Choose the required range and use **Start Frame** as the source pose.
5. Bake. The root remains fixed while direct children such as the pelvis and root-parented IK Handlers absorb the equivalent motion.
6. Edit the foot IK Handler curves to reduce visible foot sliding and prepare a clean loop.

The visual pose and world position remain the same on every baked frame. This command does not automatically lock or correct feet; it reorganizes the motion so those corrections are much easier to make. The same operation can remove root motion, prepare loops, or move animation responsibility away from any parent bone—not only the root.

::: warning Layers and transfer baking
For predictable results, merge the relevant animation layers before using **Bake Motion to Children**, or perform the operation in a copy of the Action Source. Separate layers can continue contributing transforms after the bake and may produce a result different from what you intended. Keep the original `.actionsrc` as a non-destructive backup.
:::

## Edit Keys

The `Edit` menu provides:

- `Undo` and `Redo`
- `Copy` and `Paste`
- `Paste Flipped`
- `Delete`
- `Frame`, which centers the selected keys

Common shortcuts are also supported:

| Action | Shortcut |
| --- | --- |
| Insert key | `I` |
| Box-select keys | `B`, then click and drag |
| Move selected keys in time | `G`, move the pointer, then click or press `Enter` |
| Scale selected keys | `S`, move the pointer or type a factor, then click or press `Enter` (`X`/`Y` constrain the Graph Editor axis) |
| Duplicate selected keys | `Shift + D`, move the pointer, then click or press `Enter` |
| Select/deselect keys in the current layer (visible channels when filtered) | `A` |
| Jump to next/previous visible keyframe | `Up Arrow` / `Down Arrow` |
| Delete selected keys | `X`, `Delete`, or `Backspace` |
| Play or pause (with Action Editor open, from any panel) | `Alt + A` |
| Copy | `Ctrl/Cmd + C` |
| Paste at playhead | `Ctrl/Cmd + V` |
| Paste flipped at playhead | `Ctrl/Cmd + Shift + V` |
| Undo | `Ctrl/Cmd + Z` |
| Redo | `Ctrl/Cmd + Y` or `Ctrl/Cmd + Shift + Z` |
| Frame selection | `F` |
| Save | `Ctrl/Cmd + S` |

The `G`, `S`, and `Shift+D` operations are modal, following Blender's timing workflow. Press `Esc` or right-click to cancel without changing the action. Scaling uses the midpoint of the selected time range as its pivot and preserves custom Bezier handle timing proportionally.

Paste at the playhead mixes copied keys into each channel. When a pasted key lands on an existing frame, it replaces that key, including its value, interpolation, and free Bezier handles. To repeat a cycle, paste its first key on the cycle's final key; the shared frame remains a single key.

Copied keys remain available when you switch to another `.action` or `.actionsrc` in the Action Editor. Paste uses the same channel names in the destination animation and preserves the copied keys' spacing relative to the playhead. In an Action Source, the keys are pasted into the active layer; the animation you copied from is unchanged.

`Paste Flipped` keeps the copied timing and pastes bone keys into the matching bone on the other side (`.L`/`.R`, `_L`/`_R`, and Blender-style `Left`/`Right` names). The opposite bone must exist in the bound armature. Position X and rotation Y/Z are mirrored across the armature's X axis; scale, interpolation, and keyframe spacing are retained. Custom Bezier handle values are mirrored with their channels. A center bone without a side marker is flipped on its own track. The same command works with Action Source layers.

Action Editor shortcuts are consumed by the panel, so deleting keyframes does not delete widgets or scene objects in another editor.

Shortcuts follow the panel under the cursor. Moving the pointer from the Action Editor to the 3D View makes the viewport shortcuts active immediately, without requiring an extra click. In the 3D View, `A` selects all bones and IK handles of the active armature (or all selectable objects); pressing `A` again deselects them. `Alt + A` controls Action playback from any panel while the Action Editor is open.

## Keying Sets

The `Keying` dropdown beside `Insert Key` controls which transform channels are recorded by both the button and the `I` shortcut. `Location, Rotation & Scale` is selected by default. Location, Rotation, Scale, and their useful combinations are available; choose `Available` to use only the channels manually enabled in the channel tree.

For an armature, the keying set applies to the active bone or object represented by the enabled channel, rather than inserting keys for every bone at once.

## Interpolation

Select one or more channels and use `Interpolation`:

- `Constant / Step`: holds the previous value until the next keyframe.
- `Linear`: changes at a constant rate between keys.
- `Bezier`: uses a smooth editable curve between numeric or vector keys and is the default for newly created tracks.

Automatic Bezier handles use the adjacent key values and flatten at peaks and troughs, following Blender's Auto Clamped behavior with the default adjacent-key smoothing. The first and last keys of a non-cyclic curve ease at the ends. Once a cycle is pasted after its last key, the shared key is inside the curve and its handles follow the keys on both sides.

Boolean and string channels use constant interpolation. Quaternion rotation supports constant, linear, and smooth interpolation. EDGE also corrects quaternion continuity between keys so equivalent quaternion signs do not cause an unwanted reverse spin when a rotation crosses the 0/360-degree boundary.

If an animation intentionally turns more than 180 degrees between two keys, add intermediate rotation keys so the intended direction remains unambiguous.

### Free Bezier Handles

In the `Graph Editor`, select a keyframe on a channel using `Bezier` interpolation. The key displays independent incoming and outgoing handles:

- Click a visible handle to select it; hold `Shift` or `Ctrl/Cmd` while clicking to add or remove handles. Drag a selected handle to move all selected handles together. `G` moves the selected handles as a group.
- A `B` selection rectangle can include visible handles as well as keyframes. Repeated rectangles add to the current selection. Selected handles are filled so they can be distinguished from unselected handles.
- Drag either handle horizontally to control how quickly the curve approaches or leaves the key.
- Drag it vertically to control the tangent value and curve shape.
- Incoming and outgoing handles are free and do not force each other to remain aligned.
- End keys display only the handle that affects an existing segment.

Custom handles are stored inside the `.action` track, support Undo/Redo, follow their key when it is moved, and are used by both editor preview and runtime playback. Tracks without custom handles keep their normal Bezier behavior.

When a GLB provides interpolation metadata, imported `.action` tracks preserve it, including Blender `Constant` animation exported as glTF `STEP`. A source animation that was baked with a key on every frame remains dense after import; use cleanup only when those consecutive values are actually repeated.

## Clear Repeated Keys

Select the channels to process and click `Clear Repeated`. The operation removes consecutive keyframes that repeat the previous value while preserving the meaningful changes in the channel.

This is useful for imported or baked animation, but review constant animations before saving because deliberately repeated hold keys may be part of the intended timing.

## Range Baking and Smart Bake

Baking samples an evaluated animation over a frame range and writes the result as editable keys. It is used when flattening layers, preserving constrained motion, or converting an evaluated result into a regular Action.

When **Smart Bake** is enabled, EDGE preserves meaningful extrema and changes while removing samples that can be reconstructed within the threshold. This keeps curves much easier to edit than a key on every frame. Lower thresholds preserve more detail; higher thresholds produce fewer keys. Disable Smart Bake when exact per-sample keys are required.

Where **Bake Every** is available, increase it to sample at a coarser frame interval. Be careful with fast motion, contacts, and sharp direction changes: a large interval may skip important poses even when Smart Bake is enabled.

### Action > Bake Action

Select the object or bones in the 3D View, then choose **Action > Bake Action** in the Action Editor header. The popup samples the selected targets' evaluated **Location**, **Rotation**, and/or **Scale** over **Start** to **End** using **Frame Step**. These fields initially use the active preview range when one is enabled. **Global Transform** is on by default, as is **Overwrite Current Action**. Turn off overwrite to create a separate `.action` asset. When overwriting an Action Source, the active layer must be unlocked.

Bake Action automatically enables **Enable Simulation** for selected bones that have Bone Physics constraints and marks the scene as changed. It evaluates Bone Physics and constraints as it samples, so their motion can become editable keys. Its physics evaluation starts with a fresh simulation and advances one frame at a time using fixed `1/FPS` steps. With **Seamless Loop** enabled, **Warmup Cycles** sets how many complete passes the physics runs before keys are sampled; the suggested value reflects the selected frame range and can be increased. Seamless Loop also adjusts the baked Bone Physics rotations so the first and last poses match. A loop whose appearance depends on the live simulation's current state may therefore differ from what you saw while playing. Use **Rec** to capture that exact playback pass.

## Constraints and Rig Controls

The current editor constraint workflow includes IK and Bone Physics. IK controls and handlers can be animated, baked, and included in hierarchy-aware editing operations.

**Enable Simulation** turns a Bone Physics constraint on or off. When it is enabled, the inspector also shows **While run anim**, which is off by default. With this option on, the simulation advances only while animation is playing; when playback pauses, the bone holds its exact simulated pose until playback resumes. With it off, enabled Bone Physics can continue updating in the editor viewport while animation is paused. Disabling the constraint restores the authored pose.

**Simulation Rate** controls how often each Bone Physics constraint advances. **Default (Every Frame)** keeps the existing behavior. Choose 30, 60, or 120 FPS, or **Custom** (15–240 FPS). Fixed rates use timed simulation steps and apply an interpolated rotation on intermediate render frames. A lower rate can reduce the cost of simulating affected bones, but may make fast motion less accurate; it does not reduce the cost of rendering or evaluating the rest of the scene.

New Bone Physics constraints start enabled. The preset menu includes Hair, Cloth, Spring, Silk, Weightless, Jelly, and Rubber. Silk and Weightless use zero weight, so they react to movement without a downward pull. With several bones selected, the Logic inspector shows the constraints of the last selected bone. Click a bone without Shift to select only that bone. Changing a setting with several bones selected applies that property to matching constraints on the other selected bones; bones without that constraint are left alone. For multiple Child Of or Damped Track constraints, EDGE matches the same instance where possible, then its position in the stack.

The constraint stack also includes **Child Of** and **Damped Track**. Adaptive transition blending intended to further reduce animation pops is a future direction rather than a current Action Editor control.

## File Operations

The `File` menu provides:

- `Save`: writes the current `.action` or `.actionsrc` document without flattening it.
- `Reload`: discards unsaved edits and reloads it from disk.
- `Revert`: restores the last saved state.

When editing an armature `.actionsrc`, **Save As Action** first lists the active IK, Child Of, Damped Track, and Bone Physics constraint types on its bones. Check the types whose solved poses should be baked into the `.action`, then choose the output path. Leave every box unchecked to save only the authored animation. Child Of constraints that drive IK targets also evaluate IK. The source `.actionsrc` and the scene's constraint settings are restored after sampling. A widget `.actionsrc` saves directly as an Action and associates the baked file with the selected widget.

For an armature `.action` or `.actionsrc`, **File > Save As FBX** opens a clip list. Add compatible `.action` and `.actionsrc` files from the project, remove clips, change their order with the arrow buttons, and edit each take name. Click **Export** to choose the FBX file. Each clip becomes a separate animation take in one binary FBX 7.4 file. Clip names must be unique. The editor checks track compatibility with the bound armature before adding a file. The save dialog then starts in the project's `actions` folder and can navigate elsewhere. Blender's FBX importer prefixes imported Action names with the armature name, so a take named `Idle` appears there as `Armature|Idle` when the armature is named `Armature`.

The export always includes the named armature object, complete bone hierarchy, and bind pose. **Include geometry and skin weights** also exports meshes beneath the bound armature, with normals, UVs, basic material colors, and skin weights. Texture images and editable Action Source layers are not embedded. Each clip is sampled at its own FPS with local translation, rotation, and scale keys; constant and linear samples are reduced. An `.actionsrc` take ends at its last effective source keyframe or property strip. Export requires a skinned skeleton with bind data for every bone. A clip with extra tracks for missing bones or controls can be exported if it animates at least one bone in the bound skeleton; unmatched tracks are ignored. IK controls are evaluated into bone motion; the controls themselves are not exported. Widget animations cannot be exported as FBX.

Reload and Revert use the engine confirmation dialog. Unsaved actions display an asterisk in the editor title and an `Unsaved changes` status.

## Reusing an Action

An action can be retargeted to another compatible object:

- Simple objects can share an action when their required channel names match.
- Armatures must provide every named bone/channel used by the action.
- Widgets can share an action when they expose every property channel stored in it.

If a target is incompatible, the editor keeps the previous target and reports the missing channels.

## Runtime Playback

The Action Editor edits the asset. Runtime playback is handled separately by animation nodes or the scripting API.

For a widget Action saved as `actions/notification_in.action`, a script can start it with `gui.getWidget("notification").playAction("notification_in", 1, False)` in Python. The editor association selects the Action for authoring and preview; gameplay starts it explicitly.

- [Animation System](../engine/animation.md)
- [Animation Nodes](../nodes/animation.md)
- [Animation API Reference](../scripting/api-animation.md)
