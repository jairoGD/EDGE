package com.edge.player

import android.app.Activity
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.io.File

class EdgeAndroidBridge(
    private val activity: Activity,
    private val applyImmersiveMode: () -> Unit
) {
    private fun success(path: String = ""): String = JSONObject()
        .put("ok", true)
        .put("success", true)
        .put("path", path)
        .toString()

    private fun failure(message: String): String = JSONObject()
        .put("ok", false)
        .put("success", false)
        .put("error", message)
        .toString()

    private fun safeSegment(value: String, fallback: String): String {
        val cleaned = value.trim()
            .replace(Regex("[^A-Za-z0-9._-]+"), "_")
            .trim('.', '_', '-')
            .take(100)
        return cleaned.ifEmpty { fallback }
    }

    private fun resolveSaveFile(requestJson: String): Pair<File, String> {
        val request = JSONObject(requestJson.ifBlank { "{}" })
        val namespace = safeSegment(request.optString("namespace"), "edge-game")
        val baseName = safeSegment(request.optString("fileName"), "save")
        val slot = safeSegment(request.optString("slot"), "default")
        val saveRoot = File(activity.filesDir, "saves/$namespace")
        val saveFile = File(saveRoot, "${baseName}_$slot.save")

        val canonicalRoot = saveRoot.canonicalFile
        val canonicalFile = saveFile.canonicalFile
        if (!canonicalFile.toPath().startsWith(canonicalRoot.toPath())) {
            throw SecurityException("Invalid save path.")
        }
        return canonicalFile to "android-private://saves/$namespace/${canonicalFile.name}"
    }

    @JavascriptInterface
    fun exitGame(): String {
        activity.runOnUiThread {
            activity.finishAndRemoveTask()
        }
        return success()
    }

    @JavascriptInterface
    fun setDisplayMode(@Suppress("UNUSED_PARAMETER") mode: String): String {
        activity.runOnUiThread { applyImmersiveMode() }
        return JSONObject()
            .put("ok", true)
            .put("success", true)
            .put("mode", "fullscreen")
            .toString()
    }

    @JavascriptInterface
    fun writeSaveFile(requestJson: String): String = try {
        val request = JSONObject(requestJson.ifBlank { "{}" })
        val (saveFile, publicPath) = resolveSaveFile(requestJson)
        saveFile.parentFile?.mkdirs()
        saveFile.writeText(request.optString("content"), Charsets.UTF_8)
        success(publicPath)
    } catch (error: Exception) {
        failure(error.message ?: "Failed to write save data.")
    }

    @JavascriptInterface
    fun readSaveFile(requestJson: String): String = try {
        val (saveFile, publicPath) = resolveSaveFile(requestJson)
        if (!saveFile.isFile) {
            failure("Save file was not found.")
        } else {
            JSONObject()
                .put("ok", true)
                .put("success", true)
                .put("path", publicPath)
                .put("content", saveFile.readText(Charsets.UTF_8))
                .toString()
        }
    } catch (error: Exception) {
        failure(error.message ?: "Failed to read save data.")
    }
}
