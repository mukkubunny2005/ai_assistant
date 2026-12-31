import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/domain_models.dart';
import 'api_client.dart';

/// Bridges Flutter to the allowlisted Kotlin Android Phone Controller MethodChannel.
/// Every action first checks backend `phone_control` authorization before invoking Android.
class PhoneControlService {
  static const MethodChannel _channel = MethodChannel('com.aicontroller.app/phone_control');
  static const String _historyKey = 'ai_controller_phone_history_v1';

  final ApiClient apiClient;

  PhoneControlService({required this.apiClient});

  bool get isAndroidSupported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Future<Map<String, dynamic>> getDeviceStatus() async {
    if (!isAndroidSupported) {
      return {
        'success': false,
        'verified': false,
        'message': 'Native Android control is only available on Android devices.',
      };
    }
    try {
      final raw = await _channel.invokeMethod<Map<dynamic, dynamic>>('getDeviceStatus');
      return Map<String, dynamic>.from(raw ?? {});
    } catch (e) {
      return {'success': false, 'verified': false, 'message': e.toString()};
    }
  }

  Future<List<Map<String, String>>> listLaunchableApps() async {
    if (!isAndroidSupported) return [];
    try {
      final raw = await _channel.invokeMethod<List<dynamic>>('listLaunchableApps');
      return (raw ?? [])
          .whereType<Map<dynamic, dynamic>>()
          .map((item) => {
                'label': item['label']?.toString() ?? '',
                'packageName': item['packageName']?.toString() ?? '',
              })
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<PhoneActionResult> executeAuthorizedAction({
    required String token,
    required String actionType,
    required Map<String, dynamic> args,
    required String targetLabel,
  }) async {
    // 1. Always validate subscription/feature permission server-side first.
    try {
      await apiClient.post(
        '/phone-control/authorize',
        {'action_type': actionType, 'target': targetLabel},
        token: token,
      );
    } on ApiException catch (e) {
      final blocked = PhoneActionResult(
        success: false,
        verified: false,
        target: targetLabel,
        message: 'Blocked by server policy: ${e.message}',
      );
      await _recordHistory(actionType, targetLabel, blocked);
      return blocked;
    }

    if (!isAndroidSupported) {
      final unsupported = PhoneActionResult(
        success: false,
        verified: false,
        target: targetLabel,
        message: 'Android native bridge unavailable on this platform.',
      );
      await _recordHistory(actionType, targetLabel, unsupported);
      return unsupported;
    }

    // 2. Execute allowlisted Kotlin intent/API and report only Android-verified outcome.
    PhoneActionResult result;
    try {
      final raw = await _channel.invokeMethod<Map<dynamic, dynamic>>(actionType, args);
      result = PhoneActionResult.fromMap(raw ?? {});
    } catch (e) {
      result = PhoneActionResult(
        success: false,
        verified: false,
        target: targetLabel,
        message: 'Android execution failed: $e',
      );
    }

    await _recordHistory(actionType, targetLabel, result);
    return result;
  }

  Future<List<ExecutionLogEntry>> loadHistory() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_historyKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .whereType<Map<String, dynamic>>()
          .map(ExecutionLogEntry.fromJson)
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> clearHistory() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_historyKey);
  }

  Future<void> _recordHistory(
    String actionType,
    String target,
    PhoneActionResult result,
  ) async {
    final existing = await loadHistory();
    final entry = ExecutionLogEntry(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      actionType: actionType,
      target: target,
      success: result.success,
      verified: result.verified,
      message: result.message,
      timestamp: DateTime.now(),
    );
    final updated = [entry, ...existing].take(50).toList();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_historyKey, jsonEncode(updated.map((e) => e.toJson()).toList()));
  }

  /// Parses simple natural-language Android commands into a confirmable action plan.
  /// Never executes anything automatically — the UI always requires explicit user confirmation.
  static Map<String, dynamic>? parseCommandIntent(String input) {
    final text = input.trim();
    final lower = text.toLowerCase();
    if (lower.isEmpty) return null;

    if (lower.contains('flashlight on') || lower.contains('torch on')) {
      return {
        'actionType': 'setFlashlight',
        'targetLabel': 'Flashlight ON',
        'args': {'enabled': true},
        'permissionNote': 'Uses Android Camera Torch API (no photo capture).',
      };
    }
    if (lower.contains('flashlight off') || lower.contains('torch off')) {
      return {
        'actionType': 'setFlashlight',
        'targetLabel': 'Flashlight OFF',
        'args': {'enabled': false},
        'permissionNote': 'Uses Android Camera Torch API (no photo capture).',
      };
    }
    if (lower.contains('wifi setting') || lower.contains('open wifi')) {
      return {
        'actionType': 'openSettings',
        'targetLabel': 'Wi-Fi Settings',
        'args': {'settingKey': 'wifi'},
        'permissionNote': 'Opens Android Wi-Fi Settings screen.',
      };
    }
    if (lower.contains('bluetooth')) {
      return {
        'actionType': 'openSettings',
        'targetLabel': 'Bluetooth Settings',
        'args': {'settingKey': 'bluetooth'},
        'permissionNote': 'Opens Android Bluetooth Settings screen.',
      };
    }
    if (lower.contains('battery')) {
      return {
        'actionType': 'openSettings',
        'targetLabel': 'Battery Settings',
        'args': {'settingKey': 'battery'},
        'permissionNote': 'Opens Android Battery Usage screen.',
      };
    }
    if (lower.contains('display setting') || lower.contains('brightness')) {
      return {
        'actionType': 'openSettings',
        'targetLabel': 'Display Settings',
        'args': {'settingKey': 'display'},
        'permissionNote': 'Opens Android Display Settings screen.',
      };
    }
    if (lower.contains('sound setting') || lower.contains('volume setting')) {
      return {
        'actionType': 'openSettings',
        'targetLabel': 'Sound Settings',
        'args': {'settingKey': 'sound'},
        'permissionNote': 'Opens Android Sound Settings screen.',
      };
    }
    if (lower.startsWith('dial ') || lower.startsWith('call ')) {
      final num = text.replaceFirst(RegExp(r'^(dial|call)\s+', caseSensitive: false), '').trim();
      if (num.isNotEmpty) {
        return {
          'actionType': 'dialNumber',
          'targetLabel': num,
          'args': {'phoneNumber': num},
          'permissionNote': 'Opens Android Dialer only. You must confirm placing the call.',
        };
      }
    }
    if (lower.startsWith('open ')) {
      final target = text.substring(5).trim();
      if (target.isNotEmpty) {
        if (target.toLowerCase() == 'settings') {
          return {
            'actionType': 'openSettings',
            'targetLabel': 'Settings',
            'args': {'settingKey': 'main'},
            'permissionNote': 'Opens Android Settings screen.',
          };
        }
        return {
          'actionType': 'openApp',
          'targetLabel': target,
          'args': {'target': target},
          'permissionNote': 'Sends an Android launch intent for "$target".',
        };
      }
    }
    return null;
  }
}
