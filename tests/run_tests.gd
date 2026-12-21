extends SceneTree
## Headless test runner:
##   godot --headless --path . -s res://tests/run_tests.gd
## Exits with code 1 if any test fails, so CI can gate on it.

const TEST_DIR := "res://tests/unit"


func _initialize() -> void:
	var total := 0
	var failed := 0
	for file in DirAccess.get_files_at(TEST_DIR):
		if not file.ends_with(".gd"):
			continue
		var script: GDScript = load(TEST_DIR.path_join(file))
		for method in script.get_script_method_list():
			var name: String = method["name"]
			if not name.begins_with("test_"):
				continue
			total += 1
			var suite: TestCase = script.new()
			suite.call(name)
			if suite.errors.is_empty():
				print("  ok    %s::%s" % [file, name])
			else:
				failed += 1
				print("  FAIL  %s::%s\n        %s" % [file, name, "\n        ".join(suite.errors)])
	print("%d tests, %d failed" % [total, failed])
	quit(1 if failed > 0 or total == 0 else 0)
