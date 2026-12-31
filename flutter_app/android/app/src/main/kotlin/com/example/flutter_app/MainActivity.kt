package com.example.flutter_app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.aicontroller.app/phone_control"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Prevent screenshots, app-switcher previews, and PC screen-mirroring/capture.
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE,
        )
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                try {
                    handleCall(call, result)
                } catch (e: Exception) {
                    result.success(
                        mapOf(
                            "success" to false,
                            "verified" to false,
                            "message" to (e.message ?: "Android operation failed"),
                        )
                    )
                }
            }
    }

    private fun handleCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "getDeviceStatus" -> result.success(getDeviceStatus())
            "listLaunchableApps" -> result.success(listLaunchableApps())
            "openApp" -> {
                val target = call.argument<String>("target")?.trim().orEmpty()
                result.success(openApp(target))
            }
            "openSettings" -> {
                val key = call.argument<String>("settingKey")?.trim()?.lowercase().orEmpty()
                result.success(openSettings(key))
            }
            "dialNumber" -> {
                val number = call.argument<String>("phoneNumber")?.trim().orEmpty()
                result.success(dialNumber(number))
            }
            "openUrl" -> {
                val url = call.argument<String>("url")?.trim().orEmpty()
                result.success(openUrl(url))
            }
            "shareText" -> {
                val text = call.argument<String>("text")?.trim().orEmpty()
                result.success(shareText(text))
            }
            "setFlashlight" -> {
                val enabled = call.argument<Boolean>("enabled") ?: false
                result.success(setFlashlight(enabled))
            }
            "checkPermission" -> {
                val permission = call.argument<String>("permission")?.trim()?.lowercase().orEmpty()
                result.success(checkPermissionStatus(permission))
            }
            else -> result.notImplemented()
        }
    }

    private fun getDeviceStatus(): Map<String, Any> {
        val batteryManager = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val batteryPct = batteryManager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        val hasFlash = packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)
        val micGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val cameraGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        return mapOf(
            "success" to true,
            "verified" to true,
            "batteryPercent" to batteryPct,
            "hasFlashlight" to hasFlash,
            "microphoneGranted" to micGranted,
            "cameraGranted" to cameraGranted,
            "androidSdk" to Build.VERSION.SDK_INT,
            "deviceModel" to "${Build.MANUFACTURER} ${Build.MODEL}",
        )
    }

    private fun checkPermissionStatus(permission: String): Map<String, Any> {
        val androidPerm = when (permission) {
            "microphone" -> Manifest.permission.RECORD_AUDIO
            "camera" -> Manifest.permission.CAMERA
            else -> return mapOf("granted" to false, "verified" to false, "message" to "Unknown permission key")
        }
        val granted = ContextCompat.checkSelfPermission(this, androidPerm) == PackageManager.PERMISSION_GRANTED
        return mapOf("granted" to granted, "verified" to true, "permission" to permission)
    }

    private fun listLaunchableApps(): List<Map<String, String>> {
        val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            packageManager.queryIntentActivities(mainIntent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            packageManager.queryIntentActivities(mainIntent, 0)
        }
        return resolved
            .mapNotNull { info ->
                val pkg = info.activityInfo?.packageName ?: return@mapNotNull null
                val label = info.loadLabel(packageManager)?.toString() ?: pkg
                mapOf("label" to label, "packageName" to pkg)
            }
            .distinctBy { it["packageName"] }
            .sortedBy { it["label"]?.lowercase() }
    }

    private fun openApp(target: String): Map<String, Any> {
        if (target.isEmpty()) {
            return mapOf("success" to false, "verified" to false, "message" to "App target is required.")
        }
        val normalized = target.lowercase()
        if (normalized == "settings") {
            return openSettings("main")
        }

        val aliasMap = mapOf(
            "chrome" to listOf("com.android.chrome"),
            "youtube" to listOf("com.google.android.youtube"),
            "whatsapp" to listOf("com.whatsapp"),
            "maps" to listOf("com.google.android.apps.maps"),
            "gmail" to listOf("com.google.android.gm"),
            "calendar" to listOf("com.google.android.calendar", "com.android.calendar"),
            "clock" to listOf("com.google.android.deskclock", "com.android.deskclock"),
            "calculator" to listOf("com.google.android.calculator", "com.android.calculator2"),
            "camera" to listOf("com.android.camera", "com.android.camera2", "com.google.android.GoogleCamera"),
            "photos" to listOf("com.google.android.apps.photos"),
            "contacts" to listOf("com.google.android.contacts", "com.android.contacts"),
            "messages" to listOf("com.google.android.apps.messaging", "com.android.mms"),
            "phone" to listOf("com.google.android.dialer", "com.android.dialer"),
        )

        val candidatePackages = mutableListOf<String>()
        if (target.contains('.')) {
            candidatePackages.add(target)
        }
        aliasMap[normalized]?.let { candidatePackages.addAll(it) }

        for (pkg in candidatePackages) {
            val launchIntent = packageManager.getLaunchIntentForPackage(pkg)
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(launchIntent)
                return mapOf(
                    "success" to true,
                    "verified" to true,
                    "target" to pkg,
                    "message" to "Android confirmed launch intent sent for $pkg.",
                )
            }
        }

        val byLabel = listLaunchableApps().firstOrNull {
            it["label"]?.lowercase() == normalized || it["label"]?.lowercase()?.contains(normalized) == true
        }
        if (byLabel != null) {
            val pkg = byLabel["packageName"].orEmpty()
            val launchIntent = packageManager.getLaunchIntentForPackage(pkg)
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(launchIntent)
                return mapOf(
                    "success" to true,
                    "verified" to true,
                    "target" to pkg,
                    "message" to "Android confirmed launch intent sent for ${byLabel["label"]}.",
                )
            }
        }

        return mapOf(
            "success" to false,
            "verified" to false,
            "message" to "App '$target' is not installed or blocked by Android package visibility.",
        )
    }

    private fun openSettings(key: String): Map<String, Any> {
        val action = when (key) {
            "wifi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display" -> Settings.ACTION_DISPLAY_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            "battery" -> Intent.ACTION_POWER_USAGE_SUMMARY
            "notifications" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Settings.ACTION_APP_NOTIFICATION_SETTINGS
            } else {
                Settings.ACTION_SETTINGS
            }
            "apps" -> Settings.ACTION_APPLICATION_SETTINGS
            "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
            "security" -> Settings.ACTION_SECURITY_SETTINGS
            "accessibility" -> Settings.ACTION_ACCESSIBILITY_SETTINGS
            "main", "" -> Settings.ACTION_SETTINGS
            else -> return mapOf(
                "success" to false,
                "verified" to false,
                "message" to "Settings page '$key' is not in the approved allowlist.",
            )
        }

        val intent = Intent(action).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (key == "notifications" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
        }
        return if (intent.resolveActivity(packageManager) != null) {
            startActivity(intent)
            mapOf(
                "success" to true,
                "verified" to true,
                "target" to action,
                "message" to "Opened Android Settings ($key).",
            )
        } else {
            mapOf(
                "success" to false,
                "verified" to false,
                "message" to "This Android device does not expose the requested settings screen ($key).",
            )
        }
    }

    private fun dialNumber(number: String): Map<String, Any> {
        val sanitized = number.filter { it.isDigit() || it == '+' }
        if (sanitized.length < 3 || sanitized.length > 20) {
            return mapOf(
                "success" to false,
                "verified" to false,
                "message" to "Provide a valid phone number (digits and optional +).",
            )
        }
        val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$sanitized")).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return if (intent.resolveActivity(packageManager) != null) {
            startActivity(intent)
            mapOf(
                "success" to true,
                "verified" to true,
                "target" to sanitized,
                "message" to "Opened phone dialer with $sanitized (user must confirm calling).",
            )
        } else {
            mapOf(
                "success" to false,
                "verified" to false,
                "message" to "No dialer app available on this device.",
            )
        }
    }

    private fun openUrl(url: String): Map<String, Any> {
        val uri = Uri.parse(url)
        if (uri.scheme?.lowercase() != "https" || uri.host.isNullOrBlank()) {
            return mapOf(
                "success" to false,
                "verified" to false,
                "message" to "Only valid https:// URLs are permitted.",
            )
        }
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return if (intent.resolveActivity(packageManager) != null) {
            startActivity(intent)
            mapOf(
                "success" to true,
                "verified" to true,
                "target" to url,
                "message" to "Opened URL in browser.",
            )
        } else {
            mapOf(
                "success" to false,
                "verified" to false,
                "message" to "No browser available to open this URL.",
            )
        }
    }

    private fun shareText(text: String): Map<String, Any> {
        if (text.isEmpty()) {
            return mapOf("success" to false, "verified" to false, "message" to "Text to share cannot be empty.")
        }
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        val chooser = Intent.createChooser(sendIntent, "Share via AI Controller").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(chooser)
        return mapOf(
            "success" to true,
            "verified" to true,
            "message" to "Opened Android share sheet.",
        )
    }

    private fun setFlashlight(enabled: Boolean): Map<String, Any> {
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) {
            return mapOf(
                "success" to false,
                "verified" to false,
                "message" to "This device does not have a camera flash.",
            )
        }
        val cameraManager = getSystemService(Context.CAMERA_SERVICE) as? CameraManager
            ?: return mapOf("success" to false, "verified" to false, "message" to "Camera service unavailable.")

        val torchCameraId = cameraManager.cameraIdList.firstOrNull { id ->
            val chars = cameraManager.getCameraCharacteristics(id)
            chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true &&
                chars.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
        } ?: cameraManager.cameraIdList.firstOrNull { id ->
            cameraManager.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        }

        if (torchCameraId == null) {
            return mapOf("success" to false, "verified" to false, "message" to "No torch-capable camera found.")
        }

        return try {
            cameraManager.setTorchMode(torchCameraId, enabled)
            mapOf(
                "success" to true,
                "verified" to true,
                "enabled" to enabled,
                "message" to if (enabled) "Flashlight turned ON." else "Flashlight turned OFF.",
            )
        } catch (e: Exception) {
            mapOf(
                "success" to false,
                "verified" to false,
                "message" to "Flashlight control failed: ${e.message ?: "unknown error"}",
            )
        }
    }
}
