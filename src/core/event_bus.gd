extends Node
## Global signal hub (autoload "EventBus").
## Systems emit and listen here so they never need hard references to each other.

signal unit_spawned(unit: Node)
signal unit_died(unit: Node)
signal selection_changed(units: Array)
signal credits_changed(team: int, amount: int)
signal match_ended(winning_team: int)
