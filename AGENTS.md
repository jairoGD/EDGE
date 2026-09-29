# EDGE development

The engine uses Three.js and Rapier. It has no users yet, so new features do not need backward compatibility unless requested.

Runtime features in the engine, editor, and exported games must work without online resources. Do not add CDN imports or required network fetches for built-in code or assets. See [.codex/skills/engine-architecture/SKILL.md](.codex/skills/engine-architecture/SKILL.md) when changing architecture or runtime dependencies.
