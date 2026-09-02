# Versioned EDGE Python Runtime

`edge-python-runtime-win-x64.zip` contains the complete Windows x64 Python 3.12.10 and Transcrypt 3.9.5 runtime used by EDGE.

The ZIP is intentionally tracked by Git. `win-x64/` is its generated, locally extracted copy and is intentionally ignored. On a fresh clone, the launchers and `npm install` run `scripts/prepare-python-runtime.ps1`, which verifies and extracts this archive without downloading or globally installing Python, pip, uv, or Transcrypt.
