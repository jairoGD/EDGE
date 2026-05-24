# Project Structure

This is the high-level repository structure used by EDGE.

## Main Folders

- `engine/`: Core runtime and editor systems.
- `Documentation/`: Documentation sources and site files.
- `tests/`: Automated tests.
- `electron/`: Desktop app bootstrap files.
- `game/`: Runtime game-side assets and entry data.

## Documentation Site Location

The modular docs site lives at:

`Documentation/site/docs`

It is separated from legacy/static docs files so the new system can evolve independently.
