# Engineer's Conquest

An original, free, fully offline real-time strategy game for iOS and Android.
Build a forward base, haul scrap, and push your engineers' war machines across
the map. No account, no ads, no network connection required.

**Status:** early prototype. A skirmish map runs with placeholder shapes:
select units, move them with A* pathfinding, fight a simple AI, win or lose.

## Tech stack

| Piece | Choice | Why |
| --- | --- | --- |
| Engine | [Godot 4.8](https://godotengine.org) (MIT licence) | Free, no royalties, one codebase exports to iOS and Android |
| Language | GDScript | Fast to iterate, first-class in Godot, no extra toolchain |
| Renderer | Godot "Mobile" renderer | Tuned for phone GPUs (Vulkan / Metal) |
| Save data | `user://` (ConfigFile + JSON) | On-device only, works offline |
| Tests | Headless runner in `tests/` | Runs in CI without a GPU |
| CI | GitHub Actions | Imports the project and runs tests on every push |

## Getting started

1. Install **Godot 4.8** (standard build, not .NET) from https://godotengine.org/download.
2. Clone this repo and open `project.godot` in Godot.
3. Press **F5** to play. On desktop, the mouse acts as a finger: click to tap,
   drag to pan, mouse wheel to zoom.

### Controls (touch)

- **Tap** your unit: select / deselect it
- **Tap** the ground: move selected units there
- **Tap** an enemy: attack it
- **One-finger drag:** pan the camera
- **Pinch:** zoom
- **Select army** button: select every combat unit

### Run the tests

```sh
godot --headless --path . --import
godot --headless --path . -s res://tests/run_tests.gd
```

## Project layout

```
project.godot        Engine settings (mobile renderer, landscape, touch)
export_presets.cfg   Android and iOS export settings (no secrets)
scenes/              Scenes: main menu, battle, HUD
src/
  core/              Autoloads: EventBus, GameSettings, SaveSystem
  data/              Resource classes for game data (UnitDef)
  sim/               Game rules: MapGrid (pathfinding), Unit
  battle/            Battle controller and map renderer
  input/             TouchCamera (pan, pinch, tap)
  ai/                Skirmish opponent
  ui/                Menus and HUD scripts
data/units/          One .tres file per unit type (stats and balance)
assets/              Art, audio, fonts (original work only)
tests/               Headless test runner and test suites
docs/                Game design and architecture notes
```

## Building for phones

Exporting needs a few one-time installs on your computer; see
[docs/BUILDING.md](docs/BUILDING.md).

## Originality

Engineer's Conquest is its own game, with its own setting, factions, units,
art, and audio. Do not add assets, names, or content from other games.
