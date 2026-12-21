extends TestCase


func test_world_and_cell_round_trip() -> void:
	var grid := MapGrid.new(Vector2i(10, 10), 64)
	assert_eq(grid.world_to_cell(Vector2(70, 130)), Vector2i(1, 2))
	assert_eq(grid.cell_to_world(Vector2i(1, 2)), Vector2(96, 160))
	assert_eq(grid.world_size(), Vector2(640, 640))


func test_path_goes_around_wall() -> void:
	var grid := MapGrid.new(Vector2i(10, 10), 64)
	for y in range(0, 9):
		grid.set_blocked(Vector2i(5, y))
	var path := grid.find_path(grid.cell_to_world(Vector2i(2, 2)), grid.cell_to_world(Vector2i(8, 2)))
	assert_true(path.size() > 7, "path should detour through the gap")
	assert_eq(path[path.size() - 1], grid.cell_to_world(Vector2i(8, 2)), "path ends at goal:")
	for point in path:
		assert_true(not grid.is_blocked(grid.world_to_cell(point)), "path crosses a blocked cell")


func test_unreachable_goal_returns_empty_path() -> void:
	var grid := MapGrid.new(Vector2i(5, 5), 64)
	grid.set_blocked(Vector2i(4, 4))
	assert_true(grid.find_path(Vector2(10, 10), grid.cell_to_world(Vector2i(4, 4))).is_empty())
	assert_true(grid.find_path(Vector2(10, 10), Vector2(-50, 10)).is_empty(), "off-map goal")
