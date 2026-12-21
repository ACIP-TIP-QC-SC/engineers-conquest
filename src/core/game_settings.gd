extends Node
## Player settings stored on the device (autoload "GameSettings").
## Everything lives in user://, so the game never needs a network connection.

const SETTINGS_PATH := "user://settings.cfg"

var music_volume: float = 0.8
var sfx_volume: float = 1.0
var edge_scroll: bool = false
var show_fps: bool = false


func _ready() -> void:
	load_settings()


func load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SETTINGS_PATH) != OK:
		return
	music_volume = cfg.get_value("audio", "music_volume", music_volume)
	sfx_volume = cfg.get_value("audio", "sfx_volume", sfx_volume)
	edge_scroll = cfg.get_value("controls", "edge_scroll", edge_scroll)
	show_fps = cfg.get_value("debug", "show_fps", show_fps)


func save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("audio", "music_volume", music_volume)
	cfg.set_value("audio", "sfx_volume", sfx_volume)
	cfg.set_value("controls", "edge_scroll", edge_scroll)
	cfg.set_value("debug", "show_fps", show_fps)
	cfg.save(SETTINGS_PATH)
