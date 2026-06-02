# Inventory / Data Logic Nodes Roadmap

## Goal

Reduce common inventory, shop, quest log, and menu graphs by adding reusable core nodes that replace manual loops and repeated dictionary plumbing.

## Phase 1 — Core Data Nodes

- `GET ARRAY ITEM IF EXISTS`: reads an array index without clamping out-of-range indexes; returns `item`, `found`, and `index`.
- `ARRAY FIND BY KEY`: searches an array of dictionaries by `key == value`; returns `item`, `index`, and `found`.
- `ADD OR UPDATE ARRAY ITEM`: updates an existing dictionary in an array by field/value or pushes a new one; returns `arrayOut`, `item`, `index`, `updated`, `created`, and `length`.
- `DICT INCREMENT`: increments a numeric dictionary field and returns `dictOut`, `value`, and `success`.

## Phase 2 — Targeted GUI Messaging

- `SEND WIDGET MESSAGE`: sends a logic message directly to a widget logic host by widget ID when available.
- Fallback behavior should be explicit: return `success: false` when no matching widget logic exists, instead of silently broadcasting.

## Phase 3 — Compact GUI Updates

- `SET MANY WIDGET FIELDS`: updates multiple widget fields in one call from a dictionary.
- Optional GUI batching can be added later if profiling shows multiple direct GUI mutations still cause frame spikes.

## Phase 4 — Inventory Sample Upgrade

- Refactor the sample inventory to use `ARRAY FIND BY KEY` + `DICT INCREMENT` instead of a manual stack search loop.
- Keep the renderer loop-based and compact.
- Optionally move slot rendering into widget logic once `SEND WIDGET MESSAGE` is available.
