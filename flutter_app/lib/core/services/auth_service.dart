import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../models/domain_models.dart';
import 'api_client.dart';

class AuthService {
  final ApiClient apiClient;
  final http.Client _httpClient;
  String supabaseUrl;
  String supabaseAnonKey;

  AuthService({
    required this.apiClient,
    required this.supabaseUrl,
    required this.supabaseAnonKey,
    http.Client? httpClient,
  }) : _httpClient = httpClient ?? http.Client();

  bool get isSupabaseConfigured =>
      supabaseUrl.trim().isNotEmpty && supabaseAnonKey.trim().isNotEmpty;

  Future<AuthSession> signInWithPassword({
    required String email,
    required String password,
  }) async {
    if (!isSupabaseConfigured) {
      throw const ApiException(
        code: 'SUPABASE_NOT_CONFIGURED',
        message: 'Configure Supabase URL & public Anon Key in Server Settings or via --dart-define.',
        statusCode: 400,
      );
    }

    final url = Uri.parse('${AppConfig.normalizeBaseUrl(supabaseUrl)}/auth/v1/token?grant_type=password');
    final res = await _httpClient.post(
      url,
      headers: {
        'apikey': supabaseAnonKey.trim(),
        'Content-Type': 'application/json',
      },
      body: jsonEncode({'email': email.trim(), 'password': password}),
    ).timeout(const Duration(seconds: 25));

    final payload = jsonDecode(res.body.isNotEmpty ? res.body : '{}') as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw ApiException(
        code: 'AUTH_LOGIN_FAILED',
        message: (payload['error_description'] ?? payload['msg'] ?? payload['message'] ?? 'Login failed').toString(),
        statusCode: res.statusCode,
      );
    }
    return _sessionFromPayload(payload, fallbackEmail: email.trim());
  }

  Future<AuthSession> register({
    required String email,
    required String password,
    required String fullName,
  }) async {
    final payload = await apiClient.post(
      '/auth/register',
      {
        'email': email.trim(),
        'password': password,
        'full_name': fullName.trim(),
      },
    ) as Map<String, dynamic>;
    return _sessionFromPayload(payload, fallbackEmail: email.trim(), fallbackName: fullName.trim());
  }

  Future<AuthSession> refreshSession(String refreshToken) async {
    if (!isSupabaseConfigured || refreshToken.isEmpty) {
      throw const ApiException(
        code: 'SESSION_REFRESH_UNAVAILABLE',
        message: 'Please sign in again.',
        statusCode: 401,
      );
    }
    final url = Uri.parse('${AppConfig.normalizeBaseUrl(supabaseUrl)}/auth/v1/token?grant_type=refresh_token');
    final res = await _httpClient.post(
      url,
      headers: {
        'apikey': supabaseAnonKey.trim(),
        'Content-Type': 'application/json',
      },
      body: jsonEncode({'refresh_token': refreshToken}),
    ).timeout(const Duration(seconds: 25));
    final payload = jsonDecode(res.body.isNotEmpty ? res.body : '{}') as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw const ApiException(
        code: 'SESSION_EXPIRED',
        message: 'Session expired. Please sign in again.',
        statusCode: 401,
      );
    }
    return _sessionFromPayload(payload);
  }

  Future<void> signOut(String accessToken) async {
    if (!isSupabaseConfigured || accessToken.isEmpty) return;
    final url = Uri.parse('${AppConfig.normalizeBaseUrl(supabaseUrl)}/auth/v1/logout');
    await _httpClient.post(
      url,
      headers: {
        'apikey': supabaseAnonKey.trim(),
        'Authorization': 'Bearer $accessToken',
      },
    ).timeout(const Duration(seconds: 10)).catchError((_) => http.Response('', 200));
  }

  AuthSession _sessionFromPayload(
    Map<String, dynamic> payload, {
    String fallbackEmail = '',
    String? fallbackName,
  }) {
    final user = payload['user'] as Map<String, dynamic>? ?? {};
    final meta = user['user_metadata'] as Map<String, dynamic>? ?? {};
    final expiresIn = (payload['expires_in'] as num?)?.toInt() ?? 3600;
    final nowSeconds = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    return AuthSession(
      accessToken: payload['access_token'] as String? ?? '',
      refreshToken: payload['refresh_token'] as String? ?? '',
      expiresAt: (payload['expires_at'] as num?)?.toInt() ?? (nowSeconds + expiresIn),
      userId: user['id'] as String? ?? '',
      email: user['email'] as String? ?? fallbackEmail,
      fullName: meta['full_name'] as String? ?? fallbackName,
    );
  }
}
