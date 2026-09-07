const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

test('Android build is exposed by the editor and server', () => {
    const indexSource = read('index.html');
    const workflowSource = read('engine/editor/project/ProjectWorkflowBootstrapController.js');
    const serverSource = read('server.py');
    const electronMainSource = read('electron/main.js');

    assert.match(indexSource, /uiBuildForAndroid/);
    assert.match(workflowSource, /async function uiBuildForAndroid\(\)/);
    assert.match(workflowSource, /\/api\/android_build_toolchain_status/);
    assert.match(workflowSource, /\/api\/build_android_apk/);
    assert.match(serverSource, /def get_android_build_toolchain_status\(\):/);
    assert.match(serverSource, /def build_android_apk\(/);
    assert.match(serverSource, /parsed_path == '\/api\/build_android_apk'/);
    assert.match(electronMainSource, /PACKAGED_RUNTIME_REVISION = 'android-kotlin-v1-embedded-python-v1-windows-electron-repair-v2-scene-profiles-v1'/);
});

test('Android Kotlin shell serves embedded assets through a secure local HTTPS origin', () => {
    const activitySource = read('engine/android-build-template/app/src/main/java/com/edge/player/MainActivity.kt');
    const bridgeSource = read('engine/android-build-template/app/src/main/java/com/edge/player/EdgeAndroidBridge.kt');
    const manifestSource = read('engine/android-build-template/app/src/main/AndroidManifest.xml');

    assert.match(activitySource, /WebViewAssetLoader/);
    assert.match(activitySource, /https:\/\/appassets\.androidplatform\.net\/assets\/www\/index\.html/);
    assert.match(activitySource, /allowFileAccess = false/);
    assert.match(activitySource, /setWebContentsDebuggingEnabled\(BuildConfig\.DEBUG\)/);
    assert.match(bridgeSource, /@JavascriptInterface[\s\S]*fun exitGame/);
    assert.match(bridgeSource, /fun writeSaveFile/);
    assert.match(manifestSource, /android:usesCleartextTraffic="false"/);
    assert.match(manifestSource, /android:screenOrientation="\$\{edgeScreenOrientation\}"/);
});

test('exported games bundle the required Three.js addons without a runtime CDN', () => {
    const workflowSource = read('engine/editor/project/ProjectWorkflowBootstrapController.js');
    const requiredFiles = [
        'engine/addons/loaders/FBXLoader.js',
        'engine/addons/loaders/RGBELoader.js',
        'engine/addons/loaders/FontLoader.js',
        'engine/addons/loaders/TTFLoader.js',
        'engine/addons/postprocessing/EffectComposer.js',
        'engine/addons/postprocessing/UnrealBloomPass.js',
        'engine/addons/utils/SkeletonUtils.js',
        'engine/addons/LICENSE'
    ];

    assert.doesNotMatch(workflowSource, /cdn\.jsdelivr\.net\/npm\/three/);
    assert.match(workflowSource, /"three\/addons\/": "\.\/engine\/addons\/"/);
    for (const relativePath of requiredFiles) {
        assert.equal(fs.existsSync(path.join(ROOT, relativePath)), true, `${relativePath} should be vendored`);
    }
    assert.match(workflowSource, /'engine\/addons'/);
});

test('Android Gradle bootstrap pins and verifies its distribution', () => {
    const bootstrapSource = read('engine/android-build-template/gradlew.bat');
    const rootGradleSource = read('engine/android-build-template/build.gradle.kts');
    const appGradleSource = read('engine/android-build-template/app/build.gradle.kts');

    assert.match(bootstrapSource, /EDGE_GRADLE_VERSION=9\.5\.0/);
    assert.match(bootstrapSource, /EDGE_GRADLE_SHA256=553c78f50dafcd54d65b9a444649057857469edf836431389695608536d6b746/);
    assert.match(bootstrapSource, /System\.Security\.Cryptography\.SHA256/);
    assert.match(bootstrapSource, /System\.IO\.Compression\.ZipFile/);
    assert.match(rootGradleSource, /com\.android\.application.*9\.3\.0/);
    assert.doesNotMatch(rootGradleSource, /org\.jetbrains\.kotlin\.android/);
    assert.doesNotMatch(appGradleSource, /org\.jetbrains\.kotlin\.android/);
    assert.match(appGradleSource, /ignoreAssetsPattern\s*=/);
    assert.doesNotMatch(appGradleSource.match(/ignoreAssetsPattern\s*=\s*"([^"]*)"/)?.[1] || '', /(^|:)\.\*(:|$)/);
    assert.match(appGradleSource, /isMinifyEnabled = true/);
    assert.match(appGradleSource, /isShrinkResources = true/);
    assert.match(appGradleSource, /buildConfig = true/);
});

test('Android custom launcher icons scale into the safe foreground area instead of being cropped', () => {
    const serverSource = read('server.py');

    assert.match(serverSource, /ANDROID_ADAPTIVE_ICON_CANVAS_DP = 108/);
    assert.match(serverSource, /ANDROID_ADAPTIVE_ICON_SAFE_DP = 66/);
    assert.match(serverSource, /ANDROID_LEGACY_ICON_CANVAS_DP = 48/);
    assert.match(serverSource, /edge_icon_foreground_legacy\.xml/);
    assert.match(serverSource, /<bitmap android:antialias="true" android:filter="true"/);
    assert.match(serverSource, /android:gravity="fill" android:src="@drawable\/edge_icon_source"/);
    assert.match(serverSource, /@drawable\/edge_icon_foreground_legacy/);
});

test('loose project exports retain only required hidden runtime assets', () => {
    const workflowSource = read('engine/editor/project/ProjectWorkflowBootstrapController.js');

    assert.match(workflowSource, /lowerItemName\.startsWith\('\.'\)\s*&&\s*lowerItemName !== '\.edge'/);
    assert.match(workflowSource, /lowerFileName\.startsWith\('\.'\)\s*&&\s*lowerFileName !== '\.project\.gui'/);
});
