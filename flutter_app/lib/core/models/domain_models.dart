class AuthSession {
  final String accessToken;
  final String refreshToken;
  final int expiresAt;
  final String userId;
  final String email;
  final String? fullName;

  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.expiresAt,
    required this.userId,
    required this.email,
    this.fullName,
  });

  bool get isExpired {
    final nowSeconds = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    return expiresAt <= nowSeconds + 30;
  }

  Map<String, dynamic> toJson() => {
        'access_token': accessToken,
        'refresh_token': refreshToken,
        'expires_at': expiresAt,
        'user_id': userId,
        'email': email,
        'full_name': fullName,
      };

  factory AuthSession.fromJson(Map<String, dynamic> json) => AuthSession(
        accessToken: json['access_token'] as String? ?? '',
        refreshToken: json['refresh_token'] as String? ?? '',
        expiresAt: (json['expires_at'] as num?)?.toInt() ?? 0,
        userId: json['user_id'] as String? ?? '',
        email: json['email'] as String? ?? '',
        fullName: json['full_name'] as String?,
      );
}

class SubscriptionPlanInfo {
  final String id;
  final String slug;
  final String name;
  final String description;
  final int priceCents;
  final String currency;
  final String billingPeriod;
  final int dailyLimit;
  final int monthlyLimit;
  final int maxMemories;
  final Map<String, bool> featurePermissions;

  const SubscriptionPlanInfo({
    required this.id,
    required this.slug,
    required this.name,
    required this.description,
    required this.priceCents,
    required this.currency,
    required this.billingPeriod,
    required this.dailyLimit,
    required this.monthlyLimit,
    required this.maxMemories,
    required this.featurePermissions,
  });

  factory SubscriptionPlanInfo.fromJson(Map<String, dynamic> json) {
    final rawFeatures = json['feature_permissions'] as Map<String, dynamic>? ?? {};
    return SubscriptionPlanInfo(
      id: json['id'] as String? ?? '',
      slug: json['slug'] as String? ?? 'free',
      name: json['name'] as String? ?? 'Free',
      description: json['description'] as String? ?? '',
      priceCents: (json['price_cents'] as num?)?.toInt() ?? 0,
      currency: json['currency'] as String? ?? 'USD',
      billingPeriod: json['billing_period'] as String? ?? 'free',
      dailyLimit: (json['daily_ai_requests_limit'] as num?)?.toInt() ?? 0,
      monthlyLimit: (json['monthly_ai_requests_limit'] as num?)?.toInt() ?? 0,
      maxMemories: (json['max_memories'] as num?)?.toInt() ?? 0,
      featurePermissions: rawFeatures.map((k, v) => MapEntry(k, v == true)),
    );
  }
}

class Entitlements {
  final String userId;
  final String email;
  final String role;
  final String accountStatus;
  final String planSlug;
  final String planName;
  final String subscriptionStatus;
  final bool isTrial;
  final bool isDowngradedToFree;
  final String? expiresAt;
  final int trialSecondsRemaining;
  final int dailyUsed;
  final int dailyLimit;
  final int monthlyUsed;
  final int monthlyLimit;
  final int maxMemories;
  final Map<String, bool> effectiveFeatures;
  final bool maintenanceMode;
  final bool emergencyAiStop;
  final String? maintenanceMessage;
  final String? announcementTitle;
  final String? announcementBody;
  final bool announcementActive;

  const Entitlements({
    required this.userId,
    required this.email,
    required this.role,
    required this.accountStatus,
    required this.planSlug,
    required this.planName,
    required this.subscriptionStatus,
    required this.isTrial,
    required this.isDowngradedToFree,
    this.expiresAt,
    required this.trialSecondsRemaining,
    required this.dailyUsed,
    required this.dailyLimit,
    required this.monthlyUsed,
    required this.monthlyLimit,
    required this.maxMemories,
    required this.effectiveFeatures,
    required this.maintenanceMode,
    required this.emergencyAiStop,
    this.maintenanceMessage,
    this.announcementTitle,
    this.announcementBody,
    required this.announcementActive,
  });

  bool hasFeature(String key) => effectiveFeatures[key] == true || role == 'admin';

  bool get canUsePhoneControl => hasFeature('phone_control');

  factory Entitlements.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>? ?? {};
    final plan = json['plan'] as Map<String, dynamic>? ?? {};
    final limits = json['limits'] as Map<String, dynamic>? ?? {};
    final usage = json['usage'] as Map<String, dynamic>? ?? {};
    final features = json['effective_features'] as Map<String, dynamic>? ?? {};
    final controls = json['app_controls'] as Map<String, dynamic>? ?? {};
    return Entitlements(
      userId: user['id'] as String? ?? '',
      email: user['email'] as String? ?? '',
      role: user['role'] as String? ?? 'user',
      accountStatus: user['account_status'] as String? ?? 'active',
      planSlug: plan['slug'] as String? ?? 'free',
      planName: plan['name'] as String? ?? 'Free',
      subscriptionStatus: json['subscription_status'] as String? ?? 'active',
      isTrial: json['is_trial'] == true,
      isDowngradedToFree: json['is_downgraded_to_free'] == true,
      expiresAt: json['expires_at'] as String?,
      trialSecondsRemaining: (json['trial_seconds_remaining'] as num?)?.toInt() ?? 0,
      dailyUsed: (usage['daily_ai_used'] as num?)?.toInt() ?? 0,
      dailyLimit: (limits['daily_ai_requests_limit'] as num?)?.toInt() ?? 0,
      monthlyUsed: (usage['monthly_ai_used'] as num?)?.toInt() ?? 0,
      monthlyLimit: (limits['monthly_ai_requests_limit'] as num?)?.toInt() ?? 0,
      maxMemories: (limits['max_memories'] as num?)?.toInt() ?? 25,
      effectiveFeatures: features.map((k, v) => MapEntry(k, v == true)),
      maintenanceMode: controls['maintenance_mode'] == true,
      emergencyAiStop: controls['emergency_ai_stop'] == true,
      maintenanceMessage: controls['maintenance_message'] as String?,
      announcementTitle: controls['announcement_title'] as String?,
      announcementBody: controls['announcement_body'] as String?,
      announcementActive: controls['announcement_active'] == true,
    );
  }
}

class AIProviderItem {
  final String id;
  final String providerType;
  final String displayName;
  final bool isEnabled;
  final bool isDefault;
  final bool isGlobalAdminManaged;
  final List<String> allowedPlanSlugs;
  final String connectionStatus;

  const AIProviderItem({
    required this.id,
    required this.providerType,
    required this.displayName,
    required this.isEnabled,
    required this.isDefault,
    required this.isGlobalAdminManaged,
    required this.allowedPlanSlugs,
    required this.connectionStatus,
  });

  factory AIProviderItem.fromJson(Map<String, dynamic> json) => AIProviderItem(
        id: json['id'] as String? ?? '',
        providerType: json['provider_type'] as String? ?? 'custom',
        displayName: json['display_name'] as String? ?? 'Provider',
        isEnabled: json['is_enabled'] == true,
        isDefault: json['is_default'] == true,
        isGlobalAdminManaged: json['is_global_admin_managed'] == true,
        allowedPlanSlugs: (json['allowed_plan_slugs'] as List<dynamic>? ?? ['free', 'pro', 'premium'])
            .map((e) => e.toString())
            .toList(),
        connectionStatus: json['connection_status'] as String? ?? 'untested',
      );
}

class AIModelItem {
  final String id;
  final String providerId;
  final String modelIdentifier;
  final String displayName;
  final List<String> capabilities;
  final List<String> allowedPlanSlugs;
  final bool isEnabled;
  final bool isDefault;

  const AIModelItem({
    required this.id,
    required this.providerId,
    required this.modelIdentifier,
    required this.displayName,
    required this.capabilities,
    required this.allowedPlanSlugs,
    required this.isEnabled,
    required this.isDefault,
  });

  factory AIModelItem.fromJson(Map<String, dynamic> json) => AIModelItem(
        id: json['id'] as String? ?? '',
        providerId: json['provider_id'] as String? ?? '',
        modelIdentifier: json['model_identifier'] as String? ?? '',
        displayName: json['display_name'] as String? ?? '',
        capabilities: (json['capabilities'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
        allowedPlanSlugs: (json['allowed_plan_slugs'] as List<dynamic>? ?? ['free', 'pro', 'premium'])
            .map((e) => e.toString())
            .toList(),
        isEnabled: json['is_enabled'] == true,
        isDefault: json['is_default'] == true,
      );
}

class ConversationItem {
  final String id;
  final String title;
  final String? providerId;
  final String? modelId;
  final bool isArchived;
  final DateTime lastMessageAt;

  const ConversationItem({
    required this.id,
    required this.title,
    this.providerId,
    this.modelId,
    required this.isArchived,
    required this.lastMessageAt,
  });

  factory ConversationItem.fromJson(Map<String, dynamic> json) => ConversationItem(
        id: json['id'] as String? ?? '',
        title: json['title'] as String? ?? 'New Conversation',
        providerId: json['provider_id'] as String?,
        modelId: json['model_id'] as String?,
        isArchived: json['is_archived'] == true,
        lastMessageAt: DateTime.tryParse(json['last_message_at'] as String? ?? '') ?? DateTime.now(),
      );
}

class ChatMessageItem {
  final String id;
  final String conversationId;
  final String role;
  final String content;
  final String? modelIdentifier;
  final String status;
  final int? latencyMs;
  final List<String> attachmentIds;
  final String? errorMessage;
  final DateTime createdAt;

  const ChatMessageItem({
    required this.id,
    required this.conversationId,
    required this.role,
    required this.content,
    this.modelIdentifier,
    required this.status,
    this.latencyMs,
    this.attachmentIds = const [],
    this.errorMessage,
    required this.createdAt,
  });

  factory ChatMessageItem.fromJson(Map<String, dynamic> json) => ChatMessageItem(
        id: json['id'] as String? ?? '',
        conversationId: json['conversation_id'] as String? ?? '',
        role: json['role'] as String? ?? 'assistant',
        content: json['content'] as String? ?? '',
        modelIdentifier: json['model_identifier'] as String?,
        status: json['status'] as String? ?? 'completed',
        latencyMs: (json['latency_ms'] as num?)?.toInt(),
        attachmentIds: (json['attachment_ids'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
        errorMessage: json['error_message'] as String?,
        createdAt: DateTime.tryParse(json['created_at'] as String? ?? '') ?? DateTime.now(),
      );
}

class UploadedFileItem {
  final String id;
  final String filename;
  final String fileExt;
  final String mimeType;
  final int sizeBytes;
  final String? summaryPreview;
  final int extractedCharCount;
  final bool hasImagePreview;
  final int retentionDays;
  final DateTime createdAt;

  const UploadedFileItem({
    required this.id,
    required this.filename,
    required this.fileExt,
    required this.mimeType,
    required this.sizeBytes,
    this.summaryPreview,
    required this.extractedCharCount,
    required this.hasImagePreview,
    required this.retentionDays,
    required this.createdAt,
  });

  factory UploadedFileItem.fromJson(Map<String, dynamic> json) => UploadedFileItem(
        id: json['id'] as String? ?? '',
        filename: json['filename'] as String? ?? 'file',
        fileExt: json['file_ext'] as String? ?? '',
        mimeType: json['mime_type'] as String? ?? '',
        sizeBytes: (json['size_bytes'] as num?)?.toInt() ?? 0,
        summaryPreview: json['summary_preview'] as String?,
        extractedCharCount: (json['extracted_char_count'] as num?)?.toInt() ?? 0,
        hasImagePreview: json['has_image_preview'] == true,
        retentionDays: (json['retention_days'] as num?)?.toInt() ?? 30,
        createdAt: DateTime.tryParse(json['created_at'] as String? ?? '') ?? DateTime.now(),
      );
}

class UserMemoryItem {
  final String id;
  final String memoryKey;
  final String content;
  final String category;
  final int importance;

  const UserMemoryItem({
    required this.id,
    required this.memoryKey,
    required this.content,
    required this.category,
    required this.importance,
  });

  factory UserMemoryItem.fromJson(Map<String, dynamic> json) => UserMemoryItem(
        id: json['id'] as String? ?? '',
        memoryKey: json['memory_key'] as String? ?? '',
        content: json['content'] as String? ?? '',
        category: json['category'] as String? ?? 'general',
        importance: (json['importance'] as num?)?.toInt() ?? 1,
      );
}

class TaskRecord {
  final String id;
  final String title;
  final String description;
  final String status;
  final String priority;

  const TaskRecord({
    required this.id,
    required this.title,
    required this.description,
    required this.status,
    required this.priority,
  });

  factory TaskRecord.fromJson(Map<String, dynamic> json) => TaskRecord(
        id: json['id'] as String? ?? '',
        title: json['title'] as String? ?? '',
        description: json['description'] as String? ?? '',
        status: json['status'] as String? ?? 'pending',
        priority: json['priority'] as String? ?? 'medium',
      );
}

class AutomationRuleItem {
  final String id;
  final String name;
  final String description;
  final String triggerType;
  final String actionType;
  final bool requiresAuthorization;
  final bool isAuthorized;
  final bool isEnabled;
  final DateTime? lastRunAt;

  const AutomationRuleItem({
    required this.id,
    required this.name,
    required this.description,
    required this.triggerType,
    required this.actionType,
    required this.requiresAuthorization,
    required this.isAuthorized,
    required this.isEnabled,
    this.lastRunAt,
  });

  factory AutomationRuleItem.fromJson(Map<String, dynamic> json) => AutomationRuleItem(
        id: json['id'] as String? ?? '',
        name: json['name'] as String? ?? '',
        description: json['description'] as String? ?? '',
        triggerType: json['trigger_type'] as String? ?? 'manual',
        actionType: json['action_type'] as String? ?? 'notify',
        requiresAuthorization: json['requires_authorization'] == true,
        isAuthorized: json['is_authorized'] == true,
        isEnabled: json['is_enabled'] == true,
        lastRunAt: DateTime.tryParse(json['last_run_at'] as String? ?? ''),
      );
}

class PhoneActionResult {
  final bool success;
  final bool verified;
  final String message;
  final String? target;

  const PhoneActionResult({
    required this.success,
    required this.verified,
    required this.message,
    this.target,
  });

  factory PhoneActionResult.fromMap(Map<dynamic, dynamic> map) => PhoneActionResult(
        success: map['success'] == true,
        verified: map['verified'] == true,
        message: map['message']?.toString() ?? 'Unknown result',
        target: map['target']?.toString(),
      );
}

class ExecutionLogEntry {
  final String id;
  final String actionType;
  final String target;
  final bool success;
  final bool verified;
  final String message;
  final DateTime timestamp;

  const ExecutionLogEntry({
    required this.id,
    required this.actionType,
    required this.target,
    required this.success,
    required this.verified,
    required this.message,
    required this.timestamp,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'actionType': actionType,
        'target': target,
        'success': success,
        'verified': verified,
        'message': message,
        'timestamp': timestamp.toIso8601String(),
      };

  factory ExecutionLogEntry.fromJson(Map<String, dynamic> json) => ExecutionLogEntry(
        id: json['id'] as String? ?? '',
        actionType: json['actionType'] as String? ?? '',
        target: json['target'] as String? ?? '',
        success: json['success'] == true,
        verified: json['verified'] == true,
        message: json['message'] as String? ?? '',
        timestamp: DateTime.tryParse(json['timestamp'] as String? ?? '') ?? DateTime.now(),
      );
}
