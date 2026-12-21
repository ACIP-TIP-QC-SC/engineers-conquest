class_name MapGrid
extends RefCounted
## Tile grid for one battlefield: walkability and pathfinding.
## Pure logic (no nodes), so it can be unit-tested headless and later driven
## by a fixed-step lockstep simulation.

var size: Vector2i
var cell_size: int
var _astar := AStarGrid2D.new()


func _init(grid_size: Vector2i, tile_size: int = 64) -> void:
	size = grid_size
	cell_size = tile_size
	_astar.region = Rect2i(Vector2i.ZERO, grid_size)
	_astar.cell_size = Vector2(tile_size, tile_size)
	_astar.offset = Vector2(tile_size, tile_size) * 0.5
	_astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	_astar.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_astar.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_astar.update()


func world_size() -> Vector2:
	return Vector2(size * cell_size)


func world_to_cell(world: Vector2) -> Vector2i:
	return Vector2i((world / cell_size).floor())


func cell_to_world(cell: Vector2i) -> Vector2:
	return Vector2(cell) * cell_size + Vector2(cell_size, cell_size) * 0.5


func is_in_bounds(cell: Vector2i) -> bool:
	return _astar.is_in_boundsv(cell)


func set_blocked(cell: Vector2i, blocked: bool = true) -> void:
	if is_in_bounds(cell):
		_astar.set_point_solid(cell, blocked)


func is_blocked(cell: Vector2i) -> bool:
	return not is_in_bounds(cell) or _astar.is_point_solid(cell)


## Returns world-space waypoints from start to goal (both included).
## Empty when the goal is unreachable or outside the map.
func find_path(from_world: Vector2, to_world: Vector2) -> PackedVector2Array:
	var from_cell := world_to_cell(from_world)
	var to_cell := world_to_cell(to_world)
	if is_blocked(from_cell) or is_blocked(to_cell):
		return PackedVector2Array()
	return _astar.get_point_path(from_cell, to_cell)
