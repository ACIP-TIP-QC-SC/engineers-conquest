# Engineer's Conquest: notes for AI assistants

- Godot 4.8, GDScript, Mobile renderer. Landscape, touch-first.
- Target device: iPad 10th gen (A14, 2360x1640 = 1180x820 pt, 60 Hz, 4 GB RAM, iPadOS 16+). Tune for it first.
- Original game: never add names, art, audio, or content from other games.
- Fully offline: no network calls, no analytics, no ads. `permissions/internet=false`.
- Game data goes in `data/` as `.tres` Resources; logic in `src/`; scenes in `scenes/`.
- Keep pure logic (e.g. `MapGrid`) free of nodes so it can be tested headless.
- GDScript style: tabs, static typing everywhere, `snake_case`, `class_name` for reusable types.
- Run tests: `godot --headless --path . --import && godot --headless --path . -s res://tests/run_tests.gd`
