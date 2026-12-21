extends TestCase

const UNIT_DIR := "res://data/units/"


func test_every_unit_def_is_valid() -> void:
	var files := DirAccess.get_files_at(UNIT_DIR)
	assert_true(files.size() > 0, "no unit definitions found")
	for file in files:
		if not file.ends_with(".tres"):
			continue
		var def := load(UNIT_DIR + file) as UnitDef
		assert_true(def != null, "%s is not a UnitDef" % file)
		if def == null:
			continue
		assert_eq(def.id + ".tres", file, "id must match file name:")
		assert_true(def.max_health > 0, "%s needs health" % file)
		assert_true(def.cost >= 0, "%s has negative cost" % file)
		assert_true(def.move_speed > 0.0, "%s cannot move" % file)


func test_damage_per_second() -> void:
	var def := UnitDef.new()
	def.attack_damage = 10
	def.attack_cooldown = 0.5
	assert_eq(def.damage_per_second(), 20.0)
	def.attack_damage = 0
	assert_eq(def.damage_per_second(), 0.0)
