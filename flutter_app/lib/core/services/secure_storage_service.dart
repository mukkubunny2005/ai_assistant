import 'dart:async';
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../models/domain_models.dart';

/// Encrypted local storage for user session tokens only.
/// Provider API keys are NEVER stored on the mobile device.
class SecureStorageService {
  static const _sessionKey = 'ai_controller_auth_session_v1';
  final FlutterSecureStorage _storage;

  SecureStorageService({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(),
            );

  Future<void> saveSession(AuthSession session) async {
    try {
      await _storage
          .write(key: _sessionKey, value: jsonEncode(session.toJson()))
          .timeout(const Duration(seconds: 3));
    } catch (_) {
      // Never crash or hang startup if platform keystore is unavailable.
    }
  }

  Future<AuthSession?> readSession() async {
    try {
      final raw = await _storage
          .read(key: _sessionKey)
          .timeout(const Duration(seconds: 2));
      if (raw == null || raw.isEmpty) return null;
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      return AuthSession.fromJson(decoded);
    } catch (_) {
      return null;
    }
  }

  Future<void> clearSession() async {
    try {
      await _storage
          .delete(key: _sessionKey)
          .timeout(const Duration(seconds: 2));
    } catch (_) {}
  }
}
