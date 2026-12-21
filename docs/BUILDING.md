# Building for iPad (and optionally Android)

Both presets live in `export_presets.cfg`. Signing keys and passwords are never
committed (see `.gitignore`); Godot keeps them in `.godot/export_credentials.cfg`.

Before your first store build, change the placeholder package ID
`com.engineersconquest.game` (Android `package/unique_name`, iOS
`application/bundle_identifier`) to one you own, such as `com.yourname.engineersconquest`.

## One-time setup

In Godot: **Editor > Manage Export Templates > Download and Install** (for 4.8).

## iPad (main target)

The iOS preset is set to **iPad only** with a minimum of **iPadOS 16**.
iPad builds need a Mac with Xcode.

1. To run on your own iPad, a free Apple ID works (the app expires after 7 days).
   For TestFlight or the App Store, join the Apple Developer Program.
2. In **Project > Export > iOS**, set your Team ID and bundle identifier.
3. Export, then open the generated Xcode project, plug in the iPad, pick it as
   the run target, and press Run.
4. On the iPad, trust the developer under **Settings > General > VPN & Device Management**.

## Android (optional, not the main target)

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

