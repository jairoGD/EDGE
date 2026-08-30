# EDGE Android Build Template

This is the lightweight native Android player used by `Build > For Android`.

The template intentionally contains no Android SDK, JDK, Gradle distribution, game
assets, generated icons, or signing secrets. The editor copies it to a temporary
project, injects the exported web player into `app/src/main/assets/www`, and builds
an installable APK.

The shell uses AGP 9.3.0 with its built-in Kotlin support and Gradle 9.5.0, so the
JDK 25 bundled by current Android Studio releases works without another JDK install.
Its AAPT asset filter explicitly retains `.project.gui` and `.edge/`, which contain
the exported interface and compiled Python runtime respectively.

Required local tools:

- Android Studio with Android SDK Platform 35 or 36 and Build Tools installed.
- JDK 17 through 26 (the Android Studio bundled JBR is supported).
- Internet access on the first build so Gradle and Maven dependencies can be cached.

`gradlew.bat` is a small verified bootstrapper. It downloads the official Gradle
9.5.0 binary distribution into `%LOCALAPPDATA%\EDGE\android-toolchain` and verifies
the SHA-256 checksum published by Gradle before extracting it.
