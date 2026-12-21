class_name SkirmishAI
extends Node
## Very simple opponent: every few seconds, sends idle units at the nearest enemy.
## Grows into build orders, harvesting and attack waves later.

@export var team: int = 1
@export var think_interval: float = 3.0

var battle: Node # the Battle node; used for pathfinding
var _timer: float = 0.0


func _process(delta: float) -> void:
	_timer -= delta
	if _timer > 0.0:
		return
	_timer = think_interval
	_think()


func _think() -> void:
	var enemies: Array[Unit] = []
	for node in get_tree().get_nodes_in_group("units"):
		var unit := node as Unit
		if unit != null and unit.team != team and unit.is_alive():
			enemies.append(unit)
	if enemies.is_empty():
		return
	for node in get_tree().get_nodes_in_group("team_%d" % team):
		var unit := node as Unit
		if unit == null or not unit.is_idle() or not unit.def.can_attack():
			continue
		var target := _nearest(unit.position, enemies)
		battle.order_move([unit], target.position)


func _nearest(from: Vector2, units: Array[Unit]) -> Unit:
	var best: Unit = units[0]
	for unit in units:
		if from.distance_squared_to(unit.position) < from.distance_squared_to(best.position):
			best = unit
	return best
