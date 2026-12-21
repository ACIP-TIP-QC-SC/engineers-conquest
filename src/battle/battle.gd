class_name Battle
extends Node2D
## Runs one skirmish: builds the map, spawns starting forces, turns player taps
## into orders, and decides when the match is over.

const PLAYER_TEAM := 0
const ENEMY_TEAM := 1
# Same shape as the iPad screen (about 1.44:1), so the map frames well when zoomed out.
const MAP_SIZE := Vector2i(36, 25)
const TILE := 64
const UNIT_DIR := "res://data/units/"

var grid: MapGrid
var selection: Array[Unit] = []
var _match_over := false

@onready var map_view: MapView = $MapView
@onready var units_root: Node2D = $Units
@onready var camera: TouchCamera = $TouchCamera
@onready var hud: BattleHud = $HUD
@onready var ai: SkirmishAI = $SkirmishAI


func _ready() -> void:
	grid = MapGrid.new(MAP_SIZE, TILE)
	_place_rocks()
	map_view.show_grid(grid)

	camera.map_bounds = Rect2(Vector2.ZERO, grid.world_size())
	camera.position = grid.cell_to_world(Vector2i(6, 18))
	camera.tapped.connect(_on_tapped)

	ai.team = ENEMY_TEAM
	ai.battle = self

	hud.select_army_pressed.connect(_select_army)
	hud.menu_pressed.connect(_back_to_menu)
	EventBus.unit_died.connect(_on_unit_died)

	_spawn_group(PLAYER_TEAM, Vector2i(4, 18), {"rivetman": 4, "bulwark": 1, "surveyor": 1})
	_spawn_group(ENEMY_TEAM, Vector2i(30, 5), {"rivetman": 5, "bulwark": 1})


## Sends units to a world position, each along its own A* path.
func order_move(units: Array, world_target: Vector2) -> void:
	for unit: Unit in units:
		if is_instance_valid(unit):
			unit.move_along(grid.find_path(unit.position, world_target))


func spawn_unit(unit_id: String, team: int, cell: Vector2i) -> Unit:
	var unit := Unit.new()
	unit.setup(load(UNIT_DIR + unit_id + ".tres") as UnitDef, team)
	unit.position = grid.cell_to_world(cell)
	units_root.add_child(unit)
	return unit


func _spawn_group(team: int, origin: Vector2i, counts: Dictionary) -> void:
	var i := 0
	for unit_id: String in counts:
		for n in int(counts[unit_id]):
			spawn_unit(unit_id, team, origin + Vector2i(i % 3, i / 3))
			i += 1


func _place_rocks() -> void:
	# A hand-placed ridge with two passes; real maps will come from map files.
	for y in range(4, 21):
		if y in [8, 9, 16, 17]:
			continue
		grid.set_blocked(Vector2i(18, y))


func _on_tapped(world_position: Vector2) -> void:
	if _match_over:
		return
	var tapped_unit := _unit_at(world_position)
	if tapped_unit != null and tapped_unit.team == PLAYER_TEAM:
		_toggle_selected(tapped_unit)
	elif tapped_unit != null and not selection.is_empty():
		for unit in selection:
			unit.attack(tapped_unit)
	elif not selection.is_empty():
		order_move(selection, world_position)


func _unit_at(world_position: Vector2) -> Unit:
	for node in get_tree().get_nodes_in_group("units"):
		var unit := node as Unit
		# Generous touch radius: fingers are less precise than a mouse.
		if unit != null and unit.position.distance_to(world_position) <= unit.def.radius + 16.0:
			return unit
	return null


func _toggle_selected(unit: Unit) -> void:
	unit.selected = not unit.selected
	if unit.selected:
		selection.append(unit)
	else:
		selection.erase(unit)
	EventBus.selection_changed.emit(selection)


func _select_army() -> void:
	for unit in selection:
		unit.selected = false
	selection.clear()
	for node in get_tree().get_nodes_in_group("team_%d" % PLAYER_TEAM):
		var unit := node as Unit
		if unit != null and unit.def.can_attack():
			unit.selected = true
			selection.append(unit)
	EventBus.selection_changed.emit(selection)


func _on_unit_died(unit: Node) -> void:
	selection.erase(unit)
	EventBus.selection_changed.emit(selection)
	_check_victory()


func _check_victory() -> void:
	if _match_over:
		return
	var player_alive := _has_living_units(PLAYER_TEAM)
	var enemy_alive := _has_living_units(ENEMY_TEAM)
	if player_alive and enemy_alive:
		return
	_match_over = true
	var winner := PLAYER_TEAM if player_alive else ENEMY_TEAM
	SaveSystem.record_skirmish_result(winner == PLAYER_TEAM)
	EventBus.match_ended.emit(winner)
	hud.show_result(winner == PLAYER_TEAM)


func _has_living_units(team: int) -> bool:
	# Dying units stay in the tree until the end of the frame, so check health.
	for node in get_tree().get_nodes_in_group("team_%d" % team):
		var unit := node as Unit
		if unit != null and unit.is_alive():
			return true
	return false


func _back_to_menu() -> void:
	get_tree().change_scene_to_file("res://scenes/main_menu.tscn")
