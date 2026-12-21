class_name Unit
extends Node2D
## One unit on the battlefield. Drawn with placeholder shapes until real art
## lands in res://assets/art/.

const TEAM_COLORS: Array[Color] = [Color("e0a43a"), Color("4fa3c7"), Color("8bc34a"), Color("c75a4f")]
const ARRIVE_DISTANCE := 4.0

var def: UnitDef
var team: int = 0
var health: int = 0
var selected: bool = false:
	set(value):
		selected = value
		queue_redraw()

var _path: PackedVector2Array = PackedVector2Array()
var _attack_target: Unit = null
var _cooldown: float = 0.0


func setup(unit_def: UnitDef, unit_team: int) -> void:
	def = unit_def
	team = unit_team
	health = def.max_health


func _ready() -> void:
	add_to_group("units")
	add_to_group("team_%d" % team)
	EventBus.unit_spawned.emit(self)


func is_alive() -> bool:
	return health > 0


func move_along(path: PackedVector2Array) -> void:
	_path = path
	_attack_target = null


func attack(target: Unit) -> void:
	_attack_target = target
	_path = PackedVector2Array()


func is_idle() -> bool:
	return _path.is_empty() and _attack_target == null


func take_damage(amount: int) -> void:
	if not is_alive():
		return
	health = maxi(health - amount, 0)
	queue_redraw()
	if health == 0:
		EventBus.unit_died.emit(self)
		queue_free()


func _physics_process(delta: float) -> void:
	_cooldown = maxf(_cooldown - delta, 0.0)
	if _attack_target != null and not is_instance_valid(_attack_target):
		_attack_target = null
	if _attack_target == null and _path.is_empty():
		_attack_target = _find_enemy_in_range()

	if _attack_target != null:
		_update_attack(delta)
	elif not _path.is_empty():
		_step_toward(_path[0], delta)
		if position.distance_to(_path[0]) <= ARRIVE_DISTANCE:
			_path.remove_at(0)


func _update_attack(delta: float) -> void:
	if not def.can_attack():
		_attack_target = null
		return
	var distance := position.distance_to(_attack_target.position)
	if distance > def.attack_range:
		_step_toward(_attack_target.position, delta)
	elif _cooldown == 0.0:
		_attack_target.take_damage(def.attack_damage)
		_cooldown = def.attack_cooldown


func _step_toward(target: Vector2, delta: float) -> void:
	position = position.move_toward(target, def.move_speed * delta)


func _find_enemy_in_range() -> Unit:
	if not def.can_attack():
		return null
	var best: Unit = null
	var best_distance := def.attack_range
	for node in get_tree().get_nodes_in_group("units"):
		var other := node as Unit
		if other == null or other.team == team or not other.is_alive():
			continue
		var d := position.distance_to(other.position)
		if d <= best_distance:
			best = other
			best_distance = d
	return best


func _draw() -> void:
	var color := TEAM_COLORS[team % TEAM_COLORS.size()]
	var r := def.radius
	match def.role:
		UnitDef.Role.VEHICLE, UnitDef.Role.HARVESTER:
			draw_rect(Rect2(-r, -r * 0.75, r * 2.0, r * 1.5), color)
		UnitDef.Role.BUILDER:
			draw_colored_polygon(PackedVector2Array([Vector2(0, -r), Vector2(r, r), Vector2(-r, r)]), color)
		_:
			draw_circle(Vector2.ZERO, r, color)
	if selected:
		draw_arc(Vector2.ZERO, r + 6.0, 0.0, TAU, 32, Color.WHITE, 2.0)
	var ratio := float(health) / def.max_health
	var bar := Rect2(-r, -r - 10.0, r * 2.0, 4.0)
	draw_rect(bar, Color(0, 0, 0, 0.6))
	draw_rect(Rect2(bar.position, Vector2(bar.size.x * ratio, bar.size.y)), Color.LIME_GREEN.lerp(Color.RED, 1.0 - ratio))
