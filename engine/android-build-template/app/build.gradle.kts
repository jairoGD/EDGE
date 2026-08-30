import java.util.Properties

plugins {
    id("com.android.application")
}

val edgeBuildProperties = Properties().apply {
    val propertiesFile = rootProject.file("edge-build.properties")
    if (propertiesFile.isFile) propertiesFile.inputStream().use(::load)
}

fun edgeProperty(name: String, fallback: String): String =
    edgeBuildProperties.getProperty("edge.$name")
        ?: providers.gradleProperty("edge.$name").orElse(fallback).get()

val edgeApplicationId = edgeProperty("applicationId", "com.edge.exportedgame")
val edgeCompileSdk = edgeProperty("compileSdk", "35").toInt()
val edgeTargetSdk = edgeProperty("targetSdk", edgeCompileSdk.toString()).toInt()
val edgeMinSdk = edgeProperty("minSdk", "24").toInt()
val edgeVersionCode = edgeProperty("versionCode", "1").toInt()
val edgeVersionName = edgeProperty("versionName", "1.0.0")
val edgeOrientation = edgeProperty("orientation", "unspecified")

val releaseKeystorePath = System.getenv("EDGE_ANDROID_KEYSTORE_PATH")?.trim().orEmpty()
val releaseKeystorePassword = System.getenv("EDGE_ANDROID_KEYSTORE_PASSWORD").orEmpty()
val releaseKeyAlias = System.getenv("EDGE_ANDROID_KEY_ALIAS").orEmpty()
val releaseKeyPassword = System.getenv("EDGE_ANDROID_KEY_PASSWORD").orEmpty()

android {
    namespace = "com.edge.player"
    compileSdk = edgeCompileSdk

    defaultConfig {
        applicationId = edgeApplicationId
        minSdk = edgeMinSdk
        targetSdk = edgeTargetSdk
        versionCode = edgeVersionCode
        versionName = edgeVersionName
        manifestPlaceholders["edgeScreenOrientation"] = edgeOrientation
    }

    signingConfigs {
        if (releaseKeystorePath.isNotEmpty()) {
            create("edgeRelease") {
                storeFile = file(releaseKeystorePath)
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
                enableV4Signing = true
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            isDebuggable = true
        }
        release {
            isDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (releaseKeystorePath.isNotEmpty()) {
                signingConfig = signingConfigs.getByName("edgeRelease")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        buildConfig = true
    }

    androidResources {
        // AAPT's default pattern contains `.*`, which silently drops EDGE's
        // `.project.gui` file and `.edge/` compiled-script directory.
        ignoreAssetsPattern = "!.svn:!.git:!.ds_store:!*.scc:<dir>_*:!CVS:!thumbs.db:!picasa.ini:!*~"
        noCompress += listOf("edgepack", "wasm", "glb", "gltf", "fbx", "ogg", "mp3")
    }

    packaging {
        resources.excludes += setOf(
            "META-INF/AL2.0",
            "META-INF/LGPL2.1",
            "META-INF/LICENSE*",
            "META-INF/NOTICE*"
        )
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.webkit:webkit:1.14.0")
}
