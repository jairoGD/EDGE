# UI Modular Style Guide (Item 3)

Date: 2026-04-27  
Scope: Editor UI standardization in `index.html` + panel-rendered surfaces

## Goal
Keep all editor windows visually consistent and theme-ready by using:
- shared tokens (`--editor-*`),
- shared panel primitives (`editor-panel-*`, `ui-*`, `gc-*`, `ins-*`, `logic-*`),
- predictable interaction states (hover, active, focus, disabled).

## Core Rules
1. Never introduce raw colors in panel UI blocks. Use `var(--editor-...)`.
2. Reuse existing primitives before creating new class families.
3. Prefer class-driven styles over inline styles.
4. Preserve structure/layout behavior while refactoring visuals.
5. Keep hover/active/focus semantics consistent:
- hover: `--editor-surface-hover` or `--editor-accent-bg`
- active/selected: `--editor-surface-active` (+ accent border when needed)
- focus: `--editor-accent`
- destructive: `--editor-danger` / `--editor-danger-strong`

## Canonical Tokens
Use these as the default palette vocabulary:
- Surfaces: `--editor-bg`, `--editor-surface-1`, `--editor-surface-2`, `--editor-surface-3`
- Borders: `--editor-border`, `--editor-border-strong`
- Text: `--editor-text`, `--editor-text-muted`, `--editor-text-soft`
- Accent: `--editor-accent`, `--editor-accent-strong`, `--editor-accent-bg`
- Inputs: `--editor-input-bg`, `--editor-input-bg-alt`
- Actions: `--editor-button-bg`, `--editor-button-hover`, `--editor-button-active`
- Feedback: `--editor-success`, `--editor-danger`, `--editor-danger-strong`
- Viewport: `--editor-viewport-bg`

## Shared UI Primitives
Use existing classes first:
- Panel shell/layout: `editor-panel-root`, `editor-panel-row`, `editor-panel-main-col`, `editor-panel-fill`
- Generic panel utilities: `editor-panel-scroll-y`, `editor-panel-pad-md`, `editor-panel-surface`
- Inspector family: `ins-*`
- Game Controller family: `gc-*`
- Logic editor family: `logic-*`
- Reusable cards/layout: `ui-panel-page`, `ui-card`

## Done in This Phase
The following surfaces were migrated to token-driven visuals without changing panel structure:
- Asset Browser
- Inspector (tabs/inputs/sliders/tags)
- Toolbar and top dropdown menus
- Modal/Dialog base surfaces
- Tag popover flows
- Context menu + toast styles
- Game Controller overlays/pickers
- Prefab edit overlay
- Logic context menu + selected-danger accents

## Safe Refactor Checklist
Before changing UI code:
1. Confirm whether change is visual-only or structural.
2. If visual-only, avoid touching DOM hierarchy and overflow containers.
3. Replace hardcoded colors with existing tokens.
4. Keep spacing/radius/font changes incremental.
5. Re-run tests and manually verify:
- Inspector scrolling
- Asset Browser category/sidebar alignment
- Logic editor rendering and interactions

## For New UI Panels
When adding a new panel:
1. Start from `editor-panel-*` layout classes.
2. Use tokenized input/button classes or extend existing families.
3. Add only minimal new classes with clear ownership.
4. Avoid duplicate template IDs and duplicated style definitions.
