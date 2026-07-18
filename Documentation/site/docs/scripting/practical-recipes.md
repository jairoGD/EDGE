# Practical Recipes

These recipes are real script files you can copy-paste directly into the EDGE editor script asset.

## Recipe 1: Third-Person Player Controller + Camera + Jump

Attach this script to the player object.

```js
// PlayerController.logic (script)
const CAMERA_NAME = 'Main Camera';

function update() {
  gameObject.characterController({
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    moveSpeed: 6.0,
    turnSpeed: 12.0,
    forwardAxis: '+Z',
    relativeBy: '@camera'
  });

  logic.thirdPersonCamera(CAMERA_NAME, gameObject, {
    axisX: 'Mouse X',
    axisY: 'Mouse Y',
    sensX: 1.0,
    sensY: 1.0,
    yOffset: 1.6,
    baseDist: 4.5,
    minDist: 2.0,
    maxDist: 8.0,
    invY: true,
    colTag: 'WorldCollision',
    collisionDistance: 0.2
  });

  if (Input.pressed('Jump')) {
    logic.Character.jump(gameObject, 6.5, 1);
  }
}
```

## Recipe 2: Enemy Follow and Attack Range

Attach this script to the enemy object.

```js
// EnemyFollow.logic (script)
const TARGET_NAME = 'Player';
const MOVE_SPEED = 3.2;
const ATTACK_DISTANCE = 1.8;
const STOP_DISTANCE = 1.2;

function update() {
  const player = logic.getObject(TARGET_NAME);
  if (!player || !logic.isValid(player)) return;

  gameObject.lookAt(player, { turnSpeed: 360, front: '-Z Axis' });

  const distance = logic.getDistance(gameObject, player, false);
  if (distance > ATTACK_DISTANCE) {
    gameObject.moveTo(logic.getValue(player, 'World Position'), {
      speed: MOVE_SPEED,
      stopDistance: STOP_DISTANCE
    });
    gameObject.playAction('enemy_run', 1.0, true, 'Smooth', 0.1, 0.15);
  } else {
    gameObject.playAction('enemy_attack', 1.0, false, 'Smooth', 0.08, 0.12);
  }
}
```

## Recipe 3: HUD Health Update (Progress Bar + Text)

Attach this script to the player object.  
Requires widgets with logic names `hud_health_bar` and `hud_health_text`.

```js
// PlayerHud.logic (script)
if (State.maxHp == null) State.maxHp = 100;
if (State.hp == null) State.hp = 100;

function update() {
  // Demo damage over time
  State.hp = Math.max(0, State.hp - (5 * Time.deltaTime));

  const percent = State.maxHp > 0 ? (State.hp / State.maxHp) : 0;
  gui.setProgressBarWidgetPercent('hud_health_bar', percent);
  gui.setWidgetText('hud_health_text', `${Math.ceil(State.hp)} / ${State.maxHp}`);
}
```

## Recipe 4: Pause Menu Toggle (Time + Interface + Cursor)

Attach this script to any always-active object (for example GameController).  
Requires an interface named `PauseMenu`.

```js
// PauseMenu.logic (script)
if (State.isPaused == null) State.isPaused = false;

function update() {
  // Raw keyboard fallback (no action mapping needed)
  if (!Input.keysPressed || !Input.keysPressed.has('escape')) return;

  State.isPaused = !State.isPaused;
  logic.System.setTimeScale(State.isPaused ? 0 : 1);
  gui.setCursorVisible(State.isPaused);

  if (State.isPaused) {
    gui.addInterface('PauseMenu');
  } else {
    gui.removeInterface('PauseMenu');
  }
}
```

## Recipe 5: Save/Load with F5/F9

Attach this script to any always-active object.

```js
// SaveLoad.logic (script)
const SAVE_FILE = 'slot_main';
const SAVE_SLOT = 0;

async function update() {
  // F5 = save, F9 = load (raw keyboard fallback)
  if (Input.keysPressed && Input.keysPressed.has('f5')) {
    try {
      const result = await logic.saveGame(SAVE_FILE, SAVE_SLOT);
      console.log('Saved:', result);
    } catch (err) {
      console.error('Save failed:', err);
    }
  }

  if (Input.keysPressed && Input.keysPressed.has('f9')) {
    try {
      const result = await logic.loadGame(SAVE_FILE, SAVE_SLOT);
      console.log('Loaded:', result);
    } catch (err) {
      console.error('Load failed:', err);
    }
  }
}
```

## Recipe 6: Prefab Spawn Shot with Cooldown

Attach this script to the weapon holder object.  
Set a valid prefab path in `PROJECTILE_PREFAB`.

```js
// WeaponShoot.logic (script)
const PROJECTILE_PREFAB = 'assets/prefabs/bullet.json';
const FIRE_INTERVAL = 0.12;
const BULLET_SPEED = 26.0;

if (State.cooldown == null) State.cooldown = 0;

function update() {
  State.cooldown = Math.max(0, State.cooldown - Time.deltaTime);

  const firePressed = Input.pressed('Fire') || (Input.keysPressed && Input.keysPressed.has('j'));
  if (!firePressed || State.cooldown > 0) return;

  const bullet = logic.spawnPrefab(PROJECTILE_PREFAB, {
    atObject: gameObject,
    position: { x: 0, y: 0, z: 1.1 },
    local: true,
    lifeTimeMs: 5000
  });

  if (bullet) {
    bullet.setVelocity(0, 0, BULLET_SPEED, false);
    logic.playSound('weapons/shot.wav', gameObject, {
      spatial: true,
      volume: 0.9,
      stopPrevious: false
    });
  }

  State.cooldown = FIRE_INTERVAL;
}
```

## Recipe 7: GUI Button Script (Widget-Attached `.js`)

Attach this script directly to a GUI `button` widget in the widget `Logic` tab.

```js
// ButtonWidget.js
function onGUIClick(guiEvent) {
  if (!guiEvent || !guiEvent.widget) return;
  gui.setWidgetText(guiEvent.widget, 'Clicked!');
}
```

Use this for simple widget-local click behavior.

## Recipe 8: Isolated Inspector Function

Attach this script to an enemy, select `updateAim` in the function picker, then select `Update`. The other functions remain available for different attachments without running automatically.

```js
function initializeHealth() {
  getSelf().setVariable('Health', 100);
}

function updateAim() {
  const player = logic.getObject('Player');
  if (player) getSelf().lookAt2D(player, { front: '-Z Axis', turnSpeed: 180 });
}

function hideHair() {
  getSelf().setMeshVisible('Hair', false);
}
```

## Recipe 9: Message Receiver (`onMessage`)

Attach this script to any runtime object that should react to messages.

```js
// MessageReceiver.js
function onMessage(payload) {
  if (!payload || payload.message !== 'alarm') return;
  logic.playSound('ui/alarm.wav', gameObject, { spatial: false, volume: 0.8 });
}
```

## Notes

- Recipes use existing runtime APIs exactly as implemented in the engine.
- When a recipe uses object/interface/widget names, create those names exactly in your scene/project.
- For input, recipes intentionally use both mapped actions (`Input.axis`, `Input.pressed`) and raw key fallback (`Input.keysPressed`) so they work in clean projects too.
- For non-click GUI event states (`hold`, `focus`, `blur`, `input`, `change`, `submit`), use `.logic` event nodes (`ON GUI CLICK`) instead of JS callback hooks.

## See Also

- [Input, Time and Script Context](/scripting/api-input-time-context)
- [GUI API Reference](/scripting/api-gui)
- [System API Reference](/scripting/api-system)
- [Script Attachments and Isolated Functions](/scripting/script-attachments)
- [Python Examples](/python/gameplay-api)
