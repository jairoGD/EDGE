# Practical Recipes

These recipes are real script files you can copy-paste directly into the EDGE editor script asset.

## Recipe 1: Third-Person Player Controller + Camera + Jump

Attach this script to the player object.

```js
// PlayerController.logic (script)
const CAMERA_NAME = 'Main Camera';

function update() {
  EDGE.characterController(gameObject, {
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    moveSpeed: 6.0,
    turnSpeed: 12.0,
    forwardAxis: '+Z',
    relativeBy: '@camera'
  });

  EDGE.thirdPersonCamera(CAMERA_NAME, gameObject, {
    axisX: 'Mouse X',
    axisY: 'Mouse Y',
    sensX: 1.0,
    sensY: 1.0,
    yOffset: 1.6,
    baseDist: 4.5,
    minDist: 2.0,
    maxDist: 8.0,
    invY: true,
    colTag: 'WorldCollision'
  });

  if (Input.pressed('Jump')) {
    EDGE.Character.jump(gameObject, 6.5, 1);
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
  const player = EDGE.getObject(TARGET_NAME);
  if (!player || !EDGE.isValid(player)) return;

  EDGE.lookAt(gameObject, { atObject: player, turnSpeed: 360, front: '-Z Axis' });

  const distance = EDGE.getDistance(gameObject, player, false);
  if (distance > ATTACK_DISTANCE) {
    EDGE.moveTo(gameObject, EDGE.getValue(player, 'World Position'), {
      speed: MOVE_SPEED,
      stopDistance: STOP_DISTANCE
    });
    EDGE.playAction(gameObject, 'enemy_run', 1.0, true, 0.1, 0.15);
  } else {
    EDGE.playAction(gameObject, 'enemy_attack', 1.0, false, 0.08, 0.12);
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
  EDGE.setProgressBarWidgetPercent('hud_health_bar', percent);
  EDGE.setWidgetText('hud_health_text', `${Math.ceil(State.hp)} / ${State.maxHp}`);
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
  EDGE.System.setTimeScale(State.isPaused ? 0 : 1);
  EDGE.setCursorVisible(State.isPaused);

  if (State.isPaused) {
    EDGE.addInterface('PauseMenu');
  } else {
    EDGE.removeInterface('PauseMenu');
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
      const result = await EDGE.saveGame(SAVE_FILE, SAVE_SLOT);
      console.log('Saved:', result);
    } catch (err) {
      console.error('Save failed:', err);
    }
  }

  if (Input.keysPressed && Input.keysPressed.has('f9')) {
    try {
      const result = await EDGE.loadGame(SAVE_FILE, SAVE_SLOT);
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

  const bullet = EDGE.spawnPrefab(PROJECTILE_PREFAB, {
    atObject: gameObject,
    position: { x: 0, y: 0, z: 1.1 },
    local: true,
    lifeTimeMs: 5000
  });

  if (bullet) {
    EDGE.setVelocity(bullet, 0, 0, BULLET_SPEED, false);
    EDGE.playSound('weapons/shot.wav', gameObject, {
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
  EDGE.setWidgetText(guiEvent.widget, 'Clicked!');
}
```

Use this for simple widget-local click behavior.

## Recipe 8: Message Receiver (`onMessage`)

Attach this script to any runtime object that should react to messages.

```js
// MessageReceiver.js
function onMessage(payload) {
  if (!payload || payload.message !== 'alarm') return;
  EDGE.playSound('ui/alarm.wav', gameObject, { spatial: false, volume: 0.8 });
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
