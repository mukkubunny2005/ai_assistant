import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config/app_config.dart';
import '../models/domain_models.dart';
import '../services/api_client.dart';
import '../services/auth_service.dart';
import '../services/phone_control_service.dart';
import '../services/secure_storage_service.dart';

class AppStateProvider extends ChangeNotifier {
  static const _prefOnboardingKey = 'ai_controller_onboarding_done';
  static const _prefConsentKey = 'ai_controller_consent_v1_done';
  static const _prefAnalyticsOptInKey = 'ai_controller_analytics_opt_in';
  static const _prefThemeKey = 'ai_controller_theme_mode';
  static const _prefApiUrlKey = 'ai_controller_api_url';
  static const _prefSupabaseUrlKey = 'ai_controller_supabase_url';
  static const _prefSupabaseAnonKey = 'ai_controller_supabase_anon';
  static const _prefLocaleKey = 'ai_controller_voice_locale';

  final SecureStorageService _secureStorage;
  final ApiClient apiClient;
  late final AuthService authService;
  late final PhoneControlService phoneControlService;

  bool initialized = false;
  bool onboardingCompleted = false;
  bool consentCompleted = false;
  bool analyticsOptIn = false;
  ThemeMode themeMode = ThemeMode.dark;
  String apiBaseUrl = AppConfig.defaultApiBaseUrl;
  String supabaseUrl = AppConfig.defaultSupabaseUrl;
  String supabaseAnonKey = AppConfig.defaultSupabaseAnonKey;
  String preferredLocale = 'en-US';

  AuthSession? session;
  Entitlements? entitlements;
  List<AIProviderItem> providers = [];
  List<AIModelItem> models = [];
  List<ConversationItem> conversations = [];
  List<UploadedFileItem> files = [];
  List<UserMemoryItem> memories = [];
  List<TaskRecord> tasks = [];
  List<AutomationRuleItem> automations = [];
  List<SubscriptionPlanInfo> plans = [];
  List<ExecutionLogEntry> phoneHistory = [];

  bool isBusy = false;
  String? lastError;
  bool backendOnline = false;

  AppStateProvider({
    SecureStorageService? secureStorage,
    ApiClient? client,
  })  : _secureStorage = secureStorage ?? SecureStorageService(),
        apiClient = client ?? ApiClient(baseUrl: AppConfig.defaultApiBaseUrl) {
    authService = AuthService(
      apiClient: apiClient,
      supabaseUrl: supabaseUrl,
      supabaseAnonKey: supabaseAnonKey,
    );
    phoneControlService = PhoneControlService(apiClient: apiClient);
  }

  bool get isAuthenticated => session != null && session!.accessToken.isNotEmpty;

  String? get accessToken => session?.accessToken;

  List<AIModelItem> get availableModelsForPlan {
    final slug = entitlements?.planSlug ?? 'free';
    final isAdmin = entitlements?.role == 'admin';
    return models.where((m) {
      if (!m.isEnabled) return false;
      final provider = providers.where((p) => p.id == m.providerId).firstOrNull;
      if (provider != null && !provider.isEnabled) return false;
      if (isAdmin) return true;
      return m.allowedPlanSlugs.contains(slug);
    }).toList();
  }

  Future<void> initialize() async {
    try {
      final prefs = await SharedPreferences.getInstance()
          .timeout(const Duration(seconds: 2));
      onboardingCompleted = prefs.getBool(_prefOnboardingKey) ?? false;
      consentCompleted = prefs.getBool(_prefConsentKey) ?? false;
      analyticsOptIn = prefs.getBool(_prefAnalyticsOptInKey) ?? false;
      final savedTheme = prefs.getString(_prefThemeKey) ?? 'dark';
      themeMode = savedTheme == 'light' ? ThemeMode.light : ThemeMode.dark;
      preferredLocale = prefs.getString(_prefLocaleKey) ?? 'en-US';

      final savedApi = prefs.getString(_prefApiUrlKey);
      final savedSbUrl = prefs.getString(_prefSupabaseUrlKey);
      final savedSbAnon = prefs.getString(_prefSupabaseAnonKey);

      apiBaseUrl = AppConfig.normalizeBaseUrl(
        savedApi != null && savedApi.trim().isNotEmpty ? savedApi : AppConfig.defaultApiBaseUrl,
      );
      supabaseUrl = AppConfig.normalizeBaseUrl(
        savedSbUrl != null && savedSbUrl.trim().isNotEmpty ? savedSbUrl : AppConfig.defaultSupabaseUrl,
      );
      supabaseAnonKey = (savedSbAnon != null && savedSbAnon.trim().isNotEmpty)
          ? savedSbAnon.trim()
          : AppConfig.defaultSupabaseAnonKey;
    } catch (_) {
      // Fall back cleanly to compiled defaults if preferences are unavailable.
      apiBaseUrl = AppConfig.defaultApiBaseUrl;
      supabaseUrl = AppConfig.defaultSupabaseUrl;
      supabaseAnonKey = AppConfig.defaultSupabaseAnonKey;
    }

    apiClient.baseUrl = apiBaseUrl;
    authService.supabaseUrl = supabaseUrl;
    authService.supabaseAnonKey = supabaseAnonKey;

    try {
      phoneHistory = await phoneControlService
          .loadHistory()
          .timeout(const Duration(seconds: 2));
    } catch (_) {
      phoneHistory = [];
    }

    final savedSession = await _secureStorage.readSession();
    if (savedSession != null) {
      if (!savedSession.isExpired) {
        session = savedSession;
      } else if (savedSession.refreshToken.isNotEmpty && authService.isSupabaseConfigured) {
        try {
          session = await authService
              .refreshSession(savedSession.refreshToken)
              .timeout(const Duration(seconds: 4));
          await _secureStorage.saveSession(session!);
        } catch (_) {
          await _secureStorage.clearSession();
          session = null;
        }
      } else {
        await _secureStorage.clearSession();
      }
    }

    initialized = true;
    notifyListeners();

    // Non-blocking background sync so SplashScreen NEVER hangs waiting on network.
    checkHealth();
    if (isAuthenticated) {
      hydrateWorkspace();
    }
  }

  Future<void> completeOnboarding() async {
    onboardingCompleted = true;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefOnboardingKey, true);
    notifyListeners();
  }

  Future<void> completeConsent({required bool analyticsOptIn}) async {
    consentCompleted = true;
    this.analyticsOptIn = analyticsOptIn;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefConsentKey, true);
    await prefs.setBool(_prefAnalyticsOptInKey, analyticsOptIn);
    if (isAuthenticated && accessToken != null) {
      try {
        await apiClient.post(
          '/consents',
          {
            'policy_type': 'terms_privacy',
            'policy_version': '1.0',
            'accepted': true,
            'analytics_opt_in': analyticsOptIn,
          },
          token: accessToken,
        );
      } catch (_) {}
    }
    notifyListeners();
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    themeMode = mode;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefThemeKey, mode == ThemeMode.light ? 'light' : 'dark');
    notifyListeners();
  }

  Future<void> setPreferredLocale(String locale) async {
    preferredLocale = locale;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefLocaleKey, locale);
    notifyListeners();
  }

  Future<void> saveServerConfig({
    required String newApiBaseUrl,
    required String newSupabaseUrl,
    required String newSupabaseAnonKey,
  }) async {
    apiBaseUrl = AppConfig.normalizeBaseUrl(newApiBaseUrl);
    supabaseUrl = AppConfig.normalizeBaseUrl(newSupabaseUrl);
    supabaseAnonKey = newSupabaseAnonKey.trim();

    apiClient.baseUrl = apiBaseUrl;
    authService.supabaseUrl = supabaseUrl;
    authService.supabaseAnonKey = supabaseAnonKey;

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefApiUrlKey, apiBaseUrl);
    await prefs.setString(_prefSupabaseUrlKey, supabaseUrl);
    await prefs.setString(_prefSupabaseAnonKey, supabaseAnonKey);

    await checkHealth();
    notifyListeners();
  }

  Future<void> checkHealth() async {
    try {
      final res = await apiClient
          .get('/health/ready')
          .timeout(const Duration(seconds: 3)) as Map<String, dynamic>?;
      backendOnline = res?['ready'] == true;
    } catch (_) {
      backendOnline = false;
    }
    notifyListeners();
  }

  Future<void> login(String email, String password) async {
    _setBusy(true);
    try {
      final s = await authService.signInWithPassword(email: email, password: password);
      session = s;
      await _secureStorage.saveSession(s);
      await hydrateWorkspace();
      lastError = null;
    } catch (e) {
      lastError = e.toString();
      rethrow;
    } finally {
      _setBusy(false);
    }
  }

  Future<void> register(String email, String password, String fullName) async {
    _setBusy(true);
    try {
      final s = await authService.register(email: email, password: password, fullName: fullName);
      session = s;
      await _secureStorage.saveSession(s);
      await hydrateWorkspace();
      lastError = null;
    } catch (e) {
      lastError = e.toString();
      rethrow;
    } finally {
      _setBusy(false);
    }
  }

  Future<void> logout() async {
    final token = accessToken;
    if (token != null) {
      await authService.signOut(token);
    }
    await _secureStorage.clearSession();
    session = null;
    entitlements = null;
    providers = [];
    models = [];
    conversations = [];
    files = [];
    memories = [];
    tasks = [];
    automations = [];
    lastError = null;
    notifyListeners();
  }

  Future<void> hydrateWorkspace() async {
    final token = accessToken;
    if (token == null) return;
    try {
      final data = await apiClient.get('/bootstrap', token: token) as Map<String, dynamic>;
      backendOnline = (data['health'] as Map<String, dynamic>?)?['ready'] == true;
      if (data['entitlements'] is Map<String, dynamic>) {
        entitlements = Entitlements.fromJson(data['entitlements'] as Map<String, dynamic>);
      }
      providers = (data['providers'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(AIProviderItem.fromJson)
          .toList();
      models = (data['models'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(AIModelItem.fromJson)
          .toList();
      conversations = (data['conversations'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ConversationItem.fromJson)
          .toList();
      tasks = (data['tasks'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(TaskRecord.fromJson)
          .toList();
      automations = (data['automations'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(AutomationRuleItem.fromJson)
          .toList();

      await Future.wait([
        refreshFiles(),
        refreshMemories(),
        refreshPlans(),
      ]);
      lastError = null;
    } on ApiException catch (e) {
      lastError = e.message;
      if (e.statusCode == 401) {
        await logout();
      }
    } catch (e) {
      lastError = e.toString();
    }
    notifyListeners();
  }

  Future<void> refreshEntitlements() async {
    final token = accessToken;
    if (token == null) return;
    final data = await apiClient.get('/me/entitlements', token: token) as Map<String, dynamic>;
    entitlements = Entitlements.fromJson(data);
    notifyListeners();
  }

  Future<void> refreshPlans() async {
    try {
      final data = await apiClient.get('/plans') as List<dynamic>;
      plans = data
          .whereType<Map<String, dynamic>>()
          .map(SubscriptionPlanInfo.fromJson)
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshConversations() async {
    final token = accessToken;
    if (token == null) return;
    final data = await apiClient.get('/conversations', token: token) as List<dynamic>;
    conversations = data
        .whereType<Map<String, dynamic>>()
        .map(ConversationItem.fromJson)
        .toList();
    notifyListeners();
  }

  Future<ConversationItem> createConversation({
    String title = 'New Conversation',
    String? providerId,
    String? modelId,
  }) async {
    final token = accessToken!;
    final data = await apiClient.post(
      '/conversations',
      {
        'title': title,
        'provider_id': ?providerId,
        'model_id': ?modelId,
      },
      token: token,
    ) as Map<String, dynamic>;
    final conv = ConversationItem.fromJson(data);
    conversations = [conv, ...conversations];
    notifyListeners();
    return conv;
  }

  Future<void> deleteConversation(String id) async {
    final token = accessToken!;
    await apiClient.delete('/conversations/$id', token: token);
    conversations.removeWhere((c) => c.id == id);
    notifyListeners();
  }

  Future<List<ChatMessageItem>> fetchMessages(String conversationId) async {
    final token = accessToken!;
    final data = await apiClient.get('/conversations/$conversationId/messages', token: token)
        as List<dynamic>;
    return data
        .whereType<Map<String, dynamic>>()
        .map(ChatMessageItem.fromJson)
        .toList();
  }

  Future<Map<String, ChatMessageItem>> sendChatMessage({
    required String conversationId,
    required String prompt,
    String? providerId,
    String? modelId,
    List<String> attachmentIds = const [],
  }) async {
    final token = accessToken!;
    final data = await apiClient.post(
      '/chat/completions',
      {
        'conversation_id': conversationId,
        'prompt': prompt,
        'provider_id': ?providerId,
        'model_id': ?modelId,
        if (attachmentIds.isNotEmpty) 'attachment_ids': attachmentIds,
      },
      token: token,
    ) as Map<String, dynamic>;

    await refreshEntitlements().catchError((_) {});
    return {
      'user': ChatMessageItem.fromJson(data['user_message'] as Map<String, dynamic>),
      'assistant': ChatMessageItem.fromJson(data['assistant_message'] as Map<String, dynamic>),
    };
  }

  Future<void> refreshFiles() async {
    final token = accessToken;
    if (token == null) return;
    try {
      final data = await apiClient.get('/files', token: token) as List<dynamic>;
      files = data
          .whereType<Map<String, dynamic>>()
          .map(UploadedFileItem.fromJson)
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<UploadedFileItem> uploadFile({
    required String filename,
    required Uint8List bytes,
    int retentionDays = 30,
  }) async {
    final token = accessToken!;
    final data = await apiClient.uploadMultipartFile(
      '/files/upload',
      fieldName: 'file',
      filename: filename,
      bytes: bytes,
      token: token,
      fields: {'retention_days': retentionDays.toString()},
    ) as Map<String, dynamic>;
    final item = UploadedFileItem.fromJson(data);
    files = [item, ...files];
    notifyListeners();
    return item;
  }

  Future<String> analyzeFile({
    required String fileId,
    required String prompt,
    String? providerId,
    String? modelId,
  }) async {
    final token = accessToken!;
    final data = await apiClient.post(
      '/files/$fileId/analyze',
      {
        'prompt': prompt,
        'provider_id': ?providerId,
        'model_id': ?modelId,
      },
      token: token,
    ) as Map<String, dynamic>;
    return data['response']?.toString() ?? '';
  }

  Future<void> deleteFile(String fileId) async {
    final token = accessToken!;
    await apiClient.delete('/files/$fileId', token: token);
    files.removeWhere((f) => f.id == fileId);
    notifyListeners();
  }

  Future<void> refreshMemories() async {
    final token = accessToken;
    if (token == null) return;
    try {
      final data = await apiClient.get('/memory', token: token) as List<dynamic>;
      memories = data
          .whereType<Map<String, dynamic>>()
          .map(UserMemoryItem.fromJson)
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> upsertMemory({
    required String key,
    required String content,
    String category = 'general',
    int importance = 3,
  }) async {
    final token = accessToken!;
    await apiClient.post(
      '/memory',
      {
        'memory_key': key,
        'content': content,
        'category': category,
        'importance': importance,
      },
      token: token,
    );
    await refreshMemories();
  }

  Future<void> deleteMemory(String id) async {
    final token = accessToken!;
    await apiClient.delete('/memory/$id', token: token);
    memories.removeWhere((m) => m.id == id);
    notifyListeners();
  }

  Future<void> refreshTasks() async {
    final token = accessToken;
    if (token == null) return;
    final data = await apiClient.get('/tasks', token: token) as List<dynamic>;
    tasks = data
        .whereType<Map<String, dynamic>>()
        .map(TaskRecord.fromJson)
        .toList();
    notifyListeners();
  }

  Future<void> createTask(String title, {String description = ''}) async {
    final token = accessToken!;
    await apiClient.post(
      '/tasks',
      {'title': title, 'description': description, 'priority': 'medium'},
      token: token,
    );
    await refreshTasks();
  }

  Future<void> completeTask(String id) async {
    final token = accessToken!;
    await apiClient.post('/tasks/$id/complete', null, token: token);
    await refreshTasks();
  }

  Future<void> refreshAutomations() async {
    final token = accessToken;
    if (token == null) return;
    final data = await apiClient.get('/automations', token: token) as List<dynamic>;
    automations = data
        .whereType<Map<String, dynamic>>()
        .map(AutomationRuleItem.fromJson)
        .toList();
    notifyListeners();
  }

  Future<void> createAutomation({
    required String name,
    required String description,
    required String actionType,
  }) async {
    final token = accessToken!;
    await apiClient.post(
      '/automations',
      {
        'name': name,
        'description': description,
        'trigger_type': 'manual',
        'action_type': actionType,
        'requires_authorization': true,
      },
      token: token,
    );
    await refreshAutomations();
  }

  Future<void> authorizeAndRunAutomation(String id) async {
    final token = accessToken!;
    await apiClient.patch('/automations/$id', {'is_authorized': true, 'is_enabled': true}, token: token);
    await apiClient.post('/automations/$id/run', null, token: token);
    await refreshAutomations();
  }

  Future<PhoneActionResult> executePhoneAction({
    required String actionType,
    required Map<String, dynamic> args,
    required String targetLabel,
  }) async {
    final token = accessToken ?? '';
    final result = await phoneControlService.executeAuthorizedAction(
      token: token,
      actionType: actionType,
      args: args,
      targetLabel: targetLabel,
    );
    phoneHistory = await phoneControlService.loadHistory();
    notifyListeners();
    return result;
  }

  Future<void> clearPhoneHistory() async {
    await phoneControlService.clearHistory();
    phoneHistory = [];
    notifyListeners();
  }

  void _setBusy(bool value) {
    isBusy = value;
    notifyListeners();
  }
}
