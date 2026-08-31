# Android APK Export

EDGE exports Android games through a small native Kotlin player. The game runtime,
project assets, Three.js addons, and Rapier files are embedded in the APK; the game
does not need a web server or CDN after installation.

## One-time setup

Install Android Studio, then use its SDK Manager to install:

- Android SDK Platform API 35 or API 36;
- Android SDK Build-Tools;
- the Android Studio bundled JBR/JDK 17 through 26.

EDGE detects the usual Android Studio and SDK locations automatically. The first
build needs internet access to download the pinned Gradle distribution and Maven
dependencies. Later builds use the local caches.

## Generate an installable APK

1. Open the project and choose **Build > For Android**.
2. Enter the app name, version, and package ID.
3. Optionally choose a square PNG, JPG, or WebP icon and customize the icon and
   splash-screen background colors. Source images such as 128×128, 512×512, or
   larger are scaled into Android's central 66×66dp adaptive-icon safe zone so
   circular and rounded launcher masks do not crop important artwork.
4. Choose the orientation.
5. Leave **Debug APK** selected for direct testing without managing a signing key.
6. Choose an output folder and select **Generate APK**.

The result folder contains the APK, build metadata, and an installation README.
Copy the APK to the device and open it, or install it with `adb install file.apk`.
Android may ask you to allow installation from the file manager used to open it.

Loose project exports retain the runtime-only hidden assets `.project.gui` and
`.edge/`. They contain the interface layout and compiled Python bundles required
for game UI and scripts to start.

## Debug and release builds

- **Debug APK** is automatically signed with the Android debug key and uses the
  package ID with a `.debug` suffix. It is the simplest option for local sharing
  and device testing.
- **Release APK** enables code/resource shrinking and requires an existing JKS or
  keystore file, alias, and passwords. EDGE passes the secrets to Gradle only for
  that build and does not write them to build metadata.

Keep the same release keystore and package ID if a future APK must update an
already installed release build.

## Runtime behavior

- The player uses Android `WebViewAssetLoader` with a private HTTPS origin instead
  of unrestricted `file://` access.
- Fullscreen immersive mode and Android pause/resume events are handled natively.
- `System.exitGame()` closes the Android task.
- Save-game data handled by the native bridge is stored in the app's private data
  directory.
- A primary finger is mapped to mouse button 0 and mouse movement so existing
  pointer-based controls have a basic touch fallback.

## Troubleshooting

If the dialog reports missing tools, open Android Studio once, install the SDK
components above, restart EDGE, and use **Refresh Tools**. If Gradle fails, EDGE
keeps `.edge-android-project` in the output folder so its error can be inspected;
successful builds remove this staging directory automatically.
