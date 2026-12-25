import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:material_ui/material_ui.dart';

/// Securely persists the Supabase session using platform encrypted storage.
class AuthSession extends ChangeNotifier {
  AuthSession._();

  static final AuthSession instance = AuthSession._();
  static const FlutterSecureStorage _storage = FlutterSecureStorage();

  static const _accessKey = 'supabase_access_token';
  static const _refreshKey = 'supabase_refresh_token';
  static const _emailKey = 'supabase_user_email';

  String? _accessToken;
  String? _refreshToken;
  String? _userEmail;
  bool _restored = false;

  String? get accessToken => _accessToken;
  String? get refreshToken => _refreshToken;
  String? get userEmail => _userEmail;
  bool get isAuthenticated => _accessToken?.isNotEmpty == true;
  bool get isRestored => _restored;

  Future<void> restore() async {
    try {
      _accessToken = await _storage.read(key: _accessKey);
      _refreshToken = await _storage.read(key: _refreshKey);
      _userEmail = await _storage.read(key: _emailKey);
    } catch (_) {
      _accessToken = null;
      _refreshToken = null;
      _userEmail = null;
    } finally {
      _restored = true;
      notifyListeners();
    }
  }

  Future<void> setTokens({
    required String accessToken,
    String? refreshToken,
    String? email,
  }) async {
    _accessToken = accessToken;
    _refreshToken = refreshToken;
    _userEmail = email;
    await _storage.write(key: _accessKey, value: accessToken);
    if (refreshToken != null) {
      await _storage.write(key: _refreshKey, value: refreshToken);
    } else {
      await _storage.delete(key: _refreshKey);
    }
    if (email != null) {
      await _storage.write(key: _emailKey, value: email);
    }
    notifyListeners();
  }

  Future<void> clear() async {
    _accessToken = null;
    _refreshToken = null;
    _userEmail = null;
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _emailKey);
    notifyListeners();
  }
}
