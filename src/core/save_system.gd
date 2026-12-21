extends Node
## Offline campaign/skirmish progress (autoload "SaveSystem").
## Saved as JSON in user:// so it survives app updates and needs no account.

const SAVE_PATH := "user://progress.json"
const SAVE_VERSION := 1

var data: Dictionary = {}


func _ready() -> void:
	load_progress()


func load_progress() -> void:
	data = _default_data()
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var text := FileAccess.get_file_as_string(SAVE_PATH)
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary:
		data.merge(parsed, true)


func save_progress() -> void:
	data["version"] = SAVE_VERSION
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file == null:
		push_error("Could not write save file: %s" % error_string(FileAccess.get_open_error()))
		return
	file.store_string(JSON.stringify(data, "\t"))


func record_skirmish_result(won: bool) -> void:
	var key := "skirmish_wins" if won else "skirmish_losses"
	data[key] = int(data.get(key, 0)) + 1
	save_progress()


func _default_data() -> Dictionary:
	return {
		"version": SAVE_VERSION,
		"campaign_mission": 0,
		"skirmish_wins": 0,
		"skirmish_losses": 0,
	}
