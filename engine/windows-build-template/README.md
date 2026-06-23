# EDGE Windows Build Template

This folder is reserved for the offline Windows desktop export runtime used by `File > Build > For Windows`.

The editor can regenerate the `win-unpacked/` runtime here from the local Electron installation in `node_modules/electron/dist`. If that local runtime is also missing, the repair endpoint may run `npm install` from the engine root to restore it.

Deleting this folder should only break Windows desktop export. The rest of the engine/editor should continue working.
