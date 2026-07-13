# Documentation Website Roadmap

## Objective
- Build a documentation system that opens in the browser, is easy to edit, and stays modular.
- Avoid a giant single file; use many focused pages with clear navigation.
- Keep the authoring flow simple so updates can happen fast during engine development.

## Core Requirements
- Multi-page structure (no monolith).
- Human-readable source files (`.md`) for fast editing.
- Browser-friendly output with search and sidebar navigation.
- Versionable in Git with predictable folder organization.
- Easy local preview and easy publish/deploy later.

## Recommended Stack
- Use **VitePress** as the documentation framework.
- Why:
  - Markdown-first.
  - Automatic sidebar/nav support.
  - Fast local dev server.
  - Static output that can be hosted anywhere.

## Proposed Structure
```text
Documentation/
  site/
    docs/
      index.md
      getting-started/
        installation.md
        project-structure.md
        first-scene.md
      editor/
        overview.md
        logic-editor.md
        inspector.md
      engine/
        architecture.md
        game-objects.md
        materials.md
        animation.md
        physics.md
        prefabs.md
      scripting/
        logic-api.md
        events-lifecycle.md
      nodes/
        index.md
        motion-sensor.md
        play-action.md
      assets/
        import-pipeline.md
        hot-reload.md
      troubleshooting/
        common-issues.md
        performance.md
      changelog/
        release-notes.md
    .vitepress/
      config.mjs
  roadmap/
    DOCUMENTATION_WEBSITE_ROADMAP.md
```

## Information Architecture Rules
- One topic per page.
- Keep page titles action-oriented and searchable.
- Add “See also” links between related pages.
- Keep examples close to the feature page (no giant global examples page).
- Put unstable/internal notes in dedicated “WIP/Internal” pages, not mixed with user docs.

## Writing Standards
- Language: English only.
- Use a consistent template per page:
  - What it is
  - When to use
  - How to use
  - Parameters/Options
  - Example
  - Common pitfalls
- Keep short paragraphs and task-oriented headings.
- Prefer real engine terms used in UI and code.

## Phase Plan

### Phase 1: Foundation
- [x] Create `Documentation/site` workspace.
- [x] Initialize VitePress.
- [x] Configure top navigation and sidebar groups.
- [x] Add homepage and “Getting Started” skeleton pages.
- [x] Add docs build and preview commands to `package.json`.

### Phase 2: Core Engine Coverage
- [x] Document Editor overview and workflow.
- [x] Document GameObject/component model.
- [x] Document Materials system.
- [x] Document Animation system.
- [x] Document Physics system.
- [x] Document Prefab system.

### Phase 3: Logic and API Coverage
- [x] Document Logic Editor concepts.
- [x] Create one page per important node category.
- [x] Document `EDGE` scripting API basics.
- [x] Add lifecycle/events reference.

### Phase 4: Asset Pipeline + Runtime Behavior
- [x] Document importers (`.model`, `.fbx`, `.glb`, textures, audio).
- [x] Document prefab spawn behavior and pooling.
- [x] Document hot-reload behavior (editor-only).
- [x] Document performance guidelines.

### Phase 5: Quality and Maintenance
- [x] Add search validation pass (terms users actually type).
- [x] Add broken-link checks in CI.
- [x] Add “last updated” and ownership per section.
- [x] Create release-notes update process.
- [x] Establish a lightweight docs review checklist for each engine feature PR.

## Update Workflow (Suggested)
- Every feature PR includes:
  - Code change.
  - Docs update or explicit “no docs impact” note.
- Every bugfix PR touching user-visible behavior includes:
  - Troubleshooting or behavior note update.
- Monthly cleanup:
  - Remove stale pages.
  - Merge duplicated content.
  - Improve internal linking.

## Definition of Done (for Documentation v1)
- New user can install and open the editor following only docs.
- New user can create scene, add logic, and run game following docs.
- Core systems pages exist and are cross-linked.
- Search can find key topics in <= 2 clicks.
- Docs site builds without warnings and opens locally in browser.
