class_name MapView
extends Node2D
## Placeholder terrain renderer: draws the grid and blocked cells.
## Replace with a TileMapLayer once terrain art exists.

const GROUND := Color("3d4a35")
const GROUND_ALT := Color("394531")
const ROCK := Color("6b6258")

var grid: MapGrid


func show_grid(map_grid: MapGrid) -> void:
	grid = map_grid
	queue_redraw()


func _draw() -> void:
	if grid == null:
		return
	var s := float(grid.cell_size)
	for x in grid.size.x:
		for y in grid.size.y:
			var cell := Vector2i(x, y)
			var color := ROCK if grid.is_blocked(cell) else (GROUND if (x + y) % 2 == 0 else GROUND_ALT)
			draw_rect(Rect2(Vector2(cell) * s, Vector2(s, s)), color)
