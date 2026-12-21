class_name BattleHud
extends CanvasLayer
## On-screen controls sized for thumbs.

signal select_army_pressed
signal menu_pressed

@onready var selection_label: Label = %SelectionLabel
@onready var result_label: Label = %ResultLabel


func _ready() -> void:
	%SelectArmyButton.pressed.connect(select_army_pressed.emit)
	%MenuButton.pressed.connect(menu_pressed.emit)
	EventBus.selection_changed.connect(_on_selection_changed)
	result_label.hide()


func show_result(won: bool) -> void:
	result_label.text = "Victory" if won else "Defeat"
	result_label.show()


func _on_selection_changed(units: Array) -> void:
	selection_label.text = "%d selected" % units.size() if not units.is_empty() else "Tap a unit to select"
