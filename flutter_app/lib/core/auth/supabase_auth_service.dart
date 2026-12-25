import 'dart:convert';
import 'dart:io';

import '../config/app_config.dart';
import 'auth_session.dart';
import '../network/api_exception.dart';

/// Supabase password authentication using the project's Auth REST endpoint.
/// The resulting access token is then sent to FastAPI as a Bearer token.
class SupabaseAuthService {
  Future<void> signIn({
    required String email,
    required String password,
  }) =>
      _authenticate(
        endpoint: 'token?grant_type=password',
        payload: {'email': email.trim(), 'password': password},
        email: email.trim(),
      );

  Future<void> signUp({
    required String email,
    required String password,
  }) =>
      _authenticate(
        endpoint: 'signup',
        payload: {'email': email.trim(), 'password': password},
        email: email.trim(),
      );

  Future<void> _authenticate({
    required String endpoint,
    required Map<String, Object> payload,
    required String email,
  }) async {
    final anonKey = AppConfig.supabaseAnonKey;
    if (anonKey.isEmpty) {
      throw const ApiException(
        'Supabase client key is not configured. Supply SUPABASE_ANON_KEY at build time.',
        code: 'AUTH_NOT_CONFIGURED',
      );
    }

    final client = HttpClient();
    try {
      final uri = Uri.parse('${AppConfig.supabaseUrl}/auth/v1/$endpoint');
      final request = await client.postUrl(uri).timeout(AppConfig.requestTimeout);
      request.headers.set(HttpHeaders.contentTypeHeader, 'application/json');
      request.headers.set('apikey', anonKey);
      request.write(jsonEncode(payload));

      final response = await request.close().timeout(AppConfig.requestTimeout);
      final raw = await response.transform(utf8.decoder).join();
      final data = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        final message = data is Map
            ? (data['msg'] ?? data['message'] ?? data['error_description'] ?? data['error'])
            : null;
        throw ApiException(
          message?.toString() ?? 'Authentication failed (${response.statusCode}).',
          statusCode: response.statusCode,
        );
      }

      if (data is! Map || data['access_token'] is! String) {
        throw const ApiException(
          'Account response received. Email confirmation may be required before sign-in.',
          code: 'CONFIRMATION_REQUIRED',
        );
      }

      await AuthSession.instance.setTokens(
        accessToken: data['access_token'] as String,
        refreshToken: data['refresh_token'] as String?,
        email: email,
      );
    } on ApiException {
      rethrow;
    } on SocketException {
      throw const ApiException('Cannot connect to Supabase authentication.');
    } catch (_) {
      throw const ApiException('Could not complete authentication. Please try again.');
    } finally {
      client.close(force: true);
    }
  }

  void signOut() => AuthSession.instance.clear();
}
