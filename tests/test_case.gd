class_name TestCase
extends RefCounted
## Minimal base class for headless tests. Any method named test_* is run.

var errors: PackedStringArray = []


func assert_true(condition: bool, message: String = "expected true") -> void:
	if not condition:
		errors.append(message)


func assert_eq(actual: Variant, expected: Variant, message: String = "") -> void:
	if actual != expected:
		errors.append("%s expected %s, got %s" % [message, str(expected), str(actual)])
