# Automated Tests

This folder contains the first automated test suite for core engine/editor behavior.

## Run locally

```bash
npm test
```

## Current scope

- `ActionHistory` command stack behavior (undo/redo/max size).
- `AssetProtectedFolders` path/category safety rules.
- `LogicDiagnostics` message formatting and locale fallback.
- `MaterialShaderGraph` graph evaluation and runtime synchronization.
- Material/editor persistence and save-flow stability.

## Why the helpers exist

The project currently uses browser-style ESM source files while `package.json` is not set to `"type": "module"`.
To avoid risky runtime changes, tests load those modules via a safe data-URL import helper.

`harness.cjs` is a lightweight custom runner so the suite can execute without subprocess spawning restrictions.
