extends Control
## Title screen.

@onready var record_label: Label = %RecordLabel


func _ready() -> void:
	%SkirmishButton.pressed.connect(_on_skirmish)
	%QuitButton.pressed.connect(get_tree().quit)
	# iOS apps must not quit themselves; hide the button there.
	%QuitButton.visible = OS.get_name() != "iOS"
	record_label.text = "Skirmish record: %d wins, %d losses" % [
		SaveSystem.data.get("skirmish_wins", 0),
		SaveSystem.data.get("skirmish_losses", 0),
	]


func _on_skirmish() -> void:
	get_tree().change_scene_to_file("res://scenes/battle.tscn")
