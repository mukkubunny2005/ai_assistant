import 'package:flutter/foundation.dart' show TargetPlatform, defaultTargetPlatform, kIsWeb;

/// Non-secret runtime configuration for AI Controller Mobile.
///
/// Values can be supplied at build/run time with `--dart-define`:
/// - `API_BASE_URL=http://10.0.2.2:8000/api/v1` (Android emulator)
/// - `API_BASE_URL=http://10.93.224.87:8000/api/v1` (Physical phone on Wi-Fi)
/// - `SUPABASE_URL=https://...supabase.co`
/// - `SUPABASE_ANON_KEY=<public-publishable-key>`
///
/// Never embed provider API keys or Supabase service_role keys in Flutter code.
class AppConfig {
  static const String _envApiBaseUrl = String.fromEnvironment('API_BASE_URL');

  static const String emulatorApiBaseUrl = 'http://10.0.2.2:8000/api/v1';
  static const String localhostApiBaseUrl = 'http://127.0.0.1:8000/api/v1';
  static const String lanApiBaseUrl = 'http://10.93.224.87:8000/api/v1';

  static String get defaultApiBaseUrl {
    if (_envApiBaseUrl.trim().isNotEmpty) {
      return normalizeBaseUrl(_envApiBaseUrl);
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return emulatorApiBaseUrl;
    }
    return localhostApiBaseUrl;
  }

  static const String defaultSupabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://zhqbyriokafxtbpyvway.supabase.co',
  );

  static const String defaultSupabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'sb_publishable_GwGm5bef3eZTLANko1P8OQ_MfHGjJYm',
  );

  static String normalizeBaseUrl(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return defaultApiBaseUrl;
    return trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
  }
}
