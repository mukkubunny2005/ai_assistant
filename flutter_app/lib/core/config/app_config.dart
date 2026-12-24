/// Runtime configuration for the Flutter client.
///
/// For a physical Android phone, replace the emulator URL with your computer's
/// LAN IP (for example, http://192.168.x.x:8000) or your deployed HTTPS API.
/// Pass secrets at build time; never commit Supabase anon keys or user API keys.
class AppConfig {
  AppConfig._();

  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8000',
  );

  static const String supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://zhqbyriokafxtbpyvway.supabase.co',
  );

  static const String supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: '',
  );

  static const Duration requestTimeout = Duration(seconds: 25);

  static String get apiV1 => '${apiBaseUrl.replaceFirst(RegExp(r'/+$'), '')}/api/v1';
}
