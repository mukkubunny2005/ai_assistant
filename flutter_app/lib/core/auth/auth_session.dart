import 'package:material_ui/material_ui.dart';

/// Holds the short-lived access token in memory for the current app process.
///
/// A platform secure-storage adapter should replace this before production
/// release. No password or API key is persisted by this class.
class AuthSession extends ChangeNotifier {
  AuthSession._();

  static final AuthSession instance = AuthSession._();

  String? _accessToken;
  String? _refreshToken;
  String? _userEmail;

  String? get accessToken => _accessToken;
  String? get refreshToken => _refreshToken;
  String? get userEmail => _userEmail;
  bool get isAuthenticated => _accessToken?.isNotEmpty == true;

  void setTokens({
    required String accessToken,
    String? refreshToken,
    String? email,
  }) {
    _accessToken = accessToken;
    _refreshToken = refreshToken;
    _userEmail = email;
    notifyListeners();
  }

  void clear() {
    _accessToken = null;
    _refreshToken = null;
    _userEmail = null;
    notifyListeners();
  }
}
