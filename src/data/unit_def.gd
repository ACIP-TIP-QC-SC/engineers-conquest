class_name UnitDef
extends Resource
## Static stats for one unit type. Each unit type is a .tres file in res://data/units/,
## so balance changes never need code changes.

enum Role { BUILDER, INFANTRY, VEHICLE, HARVESTER }

@export var id: String = ""
@export var display_name: String = ""
@export_multiline var description: String = ""
@export var role: Role = Role.INFANTRY
@export var cost: int = 100
@export var build_time: float = 5.0
@export var max_health: int = 100
@export var move_speed: float = 80.0 ## pixels per second
@export var attack_damage: int = 10
@export var attack_range: float = 120.0
@export var attack_cooldown: float = 1.0
@export var radius: float = 14.0 ## placeholder body size until real art exists


func can_attack() -> bool:
	return attack_damage > 0 and attack_range > 0.0


func damage_per_second() -> float:
	if not can_attack() or attack_cooldown <= 0.0:
		return 0.0
	return attack_damage / attack_cooldown
