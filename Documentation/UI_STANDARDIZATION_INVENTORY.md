# UI Standardization Inventory (Item 2)

Date: 2026-04-26  
Scope: Editor windows and shared UI shell

## Summary
- The editor has a strong visual direction, but style ownership is fragmented across `index.html`, `Panels.js`, and per-feature controllers.
- Main risk today is not only visual inconsistency, but also duplicated template IDs and duplicated style blocks that can produce non-deterministic UI behavior.
- The biggest blockers for modularity are:
1. duplicated templates/IDs,
2. high inline-style density,
3. mixed component families in the same panel.

## Item 3 Progress (In Flight)
- Introduced shared panel primitives for multiple surfaces (`editor-panel-*`, `logic-*`, `ui-*`) and migrated key panel builders in `Panels.js` to class-driven styling.
- Migrated Game Controller tab shell/layout into a single canonical template and wired tab activation to controller lifecycle.
- Reduced inline style usage in `GameControllerUIController.js` for:
1. global variable rows,
2. input binding rows/cards,
3. capture overlay,
4. object picker modal.
- Added reusable CSS classes in `index.html` for those dynamic UI blocks (`gc-global-var-*`, `gc-binding-*`, `gc-capture-*`, `gc-asset-picker-*`).
- Continued migration in `Panels.js:createPanelContent`:
1. panel root/layout structure now uses utility classes (`editor-panel-root`, `editor-panel-row`, `editor-panel-main-col`, `editor-panel-fill`),
2. viewport/files/script/preferences/gamecontroller mounts no longer depend on ad-hoc inline styles,
3. logic editor delete action visibility now uses `hidden` state instead of direct `style.display` toggles.

## Evidence Snapshot

### 1) Duplicated IDs in `index.html` (high risk)
The following IDs appear twice:
- `tpl-gamecontroller`
- `gc-initial-scene`
- `gc-global-logic-path`
- `gc-window-width`
- `gc-window-height`
- `gc-internal-res`
- `gc-fps-limit`
- `gc-antialias`
- `gc-mipmaps`
- `gc-interface-mipmaps`
- `gc-vsync`
- `gc-vars-list`
- `gc-actions-list`
- `gc-axes-list`
- `gc-axis2-list`

Reference:
- [index.html](C:/Users/Jairo/Desktop/game engine/index.html:2787)
- [index.html](C:/Users/Jairo/Desktop/game engine/index.html:3182)

### 2) Duplicate style definitions for same GC classes (high risk)
Core classes are declared multiple times:
- `.gc-section`
- `.gc-label`
- `.gc-input`
- `.gc-btn-small`

References:
- [index.html](C:/Users/Jairo/Desktop/game engine/index.html:749)
- [index.html](C:/Users/Jairo/Desktop/game engine/index.html:1648)
- [index.html](C:/Users/Jairo/Desktop/game engine/index.html:2168)

### 3) Inline-style density (modularity risk)
Count of `style="..."` and `.style.*` occurrences:
- `engine/editor/ui/GUIEditorPanel.js`: 446
- `engine/editor/ui/Panels.js`: 338
- `engine/editor/logic/LogicSystem.js`: 229
- `engine/editor/ui/PanelManager.js`: 224
- `engine/editor/project/GameControllerUIController.js`: 81

Implication:
- Hard to enforce consistent spacing/typography/states.
- Hard to theme globally.

## Findings by Severity

## P0 - Must fix first
1. Duplicate template ownership for Game Controller
- Same template ID appears twice in `index.html`.
- This can cause wrong node selection with `getElementById` and undefined behavior across runtime/session order.

2. Duplicate IDs inside duplicated Game Controller templates
- Repeated form IDs can break selectors, event handling, and data sync assumptions.

3. Shared class collision due repeated declarations
- `.gc-*` definitions are declared in multiple places with different values.
- Final look depends on CSS order, which is brittle.

## P1 - High visual inconsistency
1. Mixed component families in same UX surface
- Buttons from `pm-*`, `gc-*`, and custom inline styles are mixed.
- Different radius, border weight, font size, and hover language.

2. Panel layout standards vary by feature
- Some panels are template-driven, others are JS string HTML, others imperative DOM with inline styles.
- No single "panel section/card/field row/action bar" primitive.

3. Duplicate headers and hierarchy mismatch
- Panel shell already provides title/header via `PanelManager`.
- Some panels add a second top-level title (`h2`) with custom divider/padding.

4. Naming semantics leak across modules
- Preferences content still reuses `gc-*` class family in several places.
- Makes design intent unclear and slows future refactors.

## P2 - Medium priority
1. Hardcoded color values remain widespread
- Especially in `index.html`, `LogicSystem.js`, and some UI controllers.
- Limits theme consistency and future skinning.

2. State styles not fully standardized
- Focus, disabled, selected, active states are not always driven by shared classes/tokens.

## Panel-by-Panel Inventory

### Game Controller
Status:
- Recently improved with sidebar tabs and better grouping.

Gaps:
- Still affected by duplicate template/ID issue in `index.html`.
- Depends on legacy `gc-*` classes that are globally overloaded.

### Preferences
Status:
- Good direction with section grouping.

Gaps:
- Reuses Game Controller class family in parts of the template.
- Mixed class + inline composition.

### Inspector
Status:
- More structured and closer to reusable primitives (`ins-*` family).

Gaps:
- Some inspector subcontrollers still inject inline style blocks directly.

### Asset Browser
Status:
- Functional and feature-rich.

Gaps:
- Header and controls built with large inline HTML string in `Panels.js`.
- Hard to align with shared "field row + button + filter chip" primitives.

### Logic Editor
Status:
- Strong custom UX, many advanced interactions.

Gaps:
- High `.style.*` usage in runtime-created UI blocks.
- Should keep custom behavior but move visual tokens to shared vars/classes.

### GUI Editor
Status:
- Powerful, dedicated feature surface.

Gaps:
- Highest style density in repo.
- Needs gradual extraction of reusable micro-components.

### Script Editor / Outliner / Console
Status:
- Operational and readable.

Gaps:
- Different toolbar/header paddings and spacing language.
- Should converge to shared panel toolbar primitives.

## Recommended Baseline for Item 3
1. Resolve duplicate `tpl-gamecontroller` and duplicated GC IDs in `index.html`.
2. Create one canonical CSS layer for:
- `panel-shell`, `panel-toolbar`, `section-card`, `field-row`,
- `btn` variants, `input/select` baseline, `sidebar-tab` baseline.
3. Freeze new inline style usage for common controls (except true edge cases).
4. Migrate panel-by-panel starting with:
- Game Controller
- Preferences
- Inspector
- Asset Browser

## Acceptance Criteria for this inventory
- Risk map exists with severity levels.
- Evidence points to concrete files/locations.
- Next step (modularization) has clear entry points and order.
