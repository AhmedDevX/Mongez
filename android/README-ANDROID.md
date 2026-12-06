# Android wrapper (WebView shell)

The APK is a thin WebView shell around the built web client.

- `app/src/main/java/com/ahmeddevx/mongez/MainActivity.java` — WebView activity.
  It exposes a JavaScript bridge as `window.Android` with
  `saveFile(base64, filename)`, which the web client uses to save downloads
  into the phone's Downloads folder (MediaStore on API 29+, legacy path
  below that). Without this bridge the client falls back to anchor downloads.
- `app/src/main/AndroidManifest.xml` — package `com.ahmeddevx.mongez`.

Build outline: build the client (`bun run build:client`), place `client/dist`
as `assets/www/` in the app, compile with aapt2, add the compiled dex,
zipalign, and sign. Launcher icons are generated from the project icon
asset and are not stored in this folder.
