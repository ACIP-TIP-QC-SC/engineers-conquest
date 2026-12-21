class_name TouchCamera
extends Camera2D
## Mobile RTS camera.
##  - one-finger drag: pan
##  - two-finger pinch: zoom
##  - quick tap: emits `tapped` with the world position (select / command)
## Trackpad (iPad Magic Keyboard Folio, Mac): two-finger scroll pans, pinch zooms.
## Mouse works too in the editor: emulate_touch_from_mouse is on, wheel zooms.

signal tapped(world_position: Vector2)

@export var min_zoom: float = 0.5
@export var max_zoom: float = 2.5
@export var tap_move_threshold: float = 14.0
@export var trackpad_pan_speed: float = 12.0
@export var map_bounds: Rect2 = Rect2(0, 0, 2048, 2048)

var _touches: Dictionary = {} # finger index -> current screen position
var _touch_start: Dictionary = {} # finger index -> screen position at press
var _dragged: bool = false
var _pinch_start_distance: float = 0.0
var _pinch_start_zoom: float = 1.0


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		_handle_touch(event)
	elif event is InputEventScreenDrag:
		_handle_drag(event)
	elif event is InputEventMagnifyGesture:
		set_zoom_level(zoom.x * event.factor)
	elif event is InputEventPanGesture:
		position += event.delta * trackpad_pan_speed / zoom
		_clamp_to_bounds()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			set_zoom_level(zoom.x * 1.1)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			set_zoom_level(zoom.x / 1.1)


func set_zoom_level(level: float) -> void:
	zoom = Vector2.ONE * clampf(level, min_zoom, max_zoom)
	_clamp_to_bounds()


func screen_to_world(screen_position: Vector2) -> Vector2:
	return get_canvas_transform().affine_inverse() * screen_position


func _handle_touch(event: InputEventScreenTouch) -> void:
	if event.pressed:
		_touches[event.index] = event.position
		_touch_start[event.index] = event.position
		if _touches.size() == 1:
			_dragged = false
		elif _touches.size() == 2:
			_dragged = true # a pinch is never a tap
			_pinch_start_distance = _pinch_distance()
			_pinch_start_zoom = zoom.x
	else:
		var was_single := _touches.size() == 1
		_touches.erase(event.index)
		_touch_start.erase(event.index)
		if was_single and not _dragged:
			tapped.emit(screen_to_world(event.position))


func _handle_drag(event: InputEventScreenDrag) -> void:
	_touches[event.index] = event.position
	if _touches.size() == 1:
		var start: Vector2 = _touch_start.get(event.index, event.position)
		if not _dragged and event.position.distance_to(start) > tap_move_threshold:
			_dragged = true
		if _dragged:
			position -= event.relative / zoom
			_clamp_to_bounds()
	elif _touches.size() == 2 and _pinch_start_distance > 0.0:
		set_zoom_level(_pinch_start_zoom * _pinch_distance() / _pinch_start_distance)


func _pinch_distance() -> float:
	var points: Array = _touches.values()
	return (points[0] as Vector2).distance_to(points[1])


func _clamp_to_bounds() -> void:
	position = position.clamp(map_bounds.position, map_bounds.end)
