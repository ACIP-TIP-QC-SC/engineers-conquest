# Building for Android and iOS

Both presets live in `export_presets.cfg`. Signing keys and passwords are never
committed (see `.gitignore`); Godot keeps them in `.godot/export_credentials.cfg`.

Before your first store build, change the placeholder package ID
`com.engineersconquest.game` (Android `package/unique_name`, iOS
`application/bundle_identifier`) to one you own, such as `com.yourname.engineersconquest`.

## One-time setup (both platforms)

In Godot: **Editor > Manage Export Templates > Download and Install** (for 4.8).

## Android

1. Install Android Studio, or just the Android SDK command-line tools, plus
   OpenJDK 17.
2. In Godot: **Editor > Editor Settings > Export > Android**, set the Java SDK
   and Android SDK paths.
3. Create a release keystore (keep it safe and out of git):
   `keytool -genkeypair -v -keystore release.keystore -alias ec -keyalg RSA -keysize 2048 -validity 10000`
4. **Project > Export > Android**, fill in the release keystore fields, then
   **Export Project** to get an `.apk` (or an `.aab` for Google Play with Gradle build on).

To try it on your phone, enable USB debugging and use the Android "Remote Debug"
button in the editor toolbar.

## iOS

iOS builds need a Mac with Xcode.

1. Join the Apple Developer Program (needed for devices and the App Store).
2. In **Project > Export > iOS**, set your Team ID and bundle identifier.
3. Export, then open the generated Xcode project, pick your device, and press Run.
