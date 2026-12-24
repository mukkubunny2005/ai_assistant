import 'dart:typed_data';

import '../core/network/api_client.dart';

/// Typed entry point for the backend features already exposed by FastAPI.
class AssistantRepository {
  AssistantRepository({ApiClient? client}) : _api = client ?? ApiClient();

  final ApiClient _api;

  Future<List<dynamic>> conversations() async =>
      _asList(await _api.get('conversations'));

  Future<Map<String, dynamic>> createConversation({
    String title = 'New Conversation',
    String? providerId,
    String? modelId,
  }) async =>
      _asMap(await _api.post('conversations', body: {
        'title': title,
        if (providerId != null) 'provider_id': providerId,
        if (modelId != null) 'model_id': modelId,
      }));

  Future<List<dynamic>> messages(String conversationId) async =>
      _asList(await _api.get('conversations/$conversationId/messages'));

  Future<Map<String, dynamic>> sendMessage({
    required String conversationId,
    required String prompt,
    String? providerId,
    String? modelId,
  }) async =>
      _asMap(await _api.post('chat/completions', body: {
        'conversation_id': conversationId,
        'prompt': prompt,
        if (providerId != null) 'provider_id': providerId,
        if (modelId != null) 'model_id': modelId,
      }));

  Future<List<dynamic>> providers() async =>
      _asList(await _api.get('providers'));

  Future<List<dynamic>> providerCatalog() async =>
      _asList(await _api.get('providers/catalog', authenticated: false));

  Future<List<dynamic>> models() async =>
      _asList(await _api.get('models'));

  Future<List<dynamic>> credentials() async =>
      _asList(await _api.get('credentials'));

  Future<List<dynamic>> plans() async =>
      _asList(await _api.get('plans', authenticated: false));

  Future<Map<String, dynamic>> entitlements() async =>
      _asMap(await _api.get('me/entitlements'));

  Future<Map<String, dynamic>> subscription() async =>
      _asMap(await _api.get('me/subscription'));

  Future<List<dynamic>> files() async =>
      _asList(await _api.get('files'));

  Future<Map<String, dynamic>> uploadFile({
    required String filename,
    required Uint8List bytes,
    required String mimeType,
  }) async =>
      _asMap(await _api.uploadFile(
        path: 'files/upload',
        filename: filename,
        bytes: bytes,
        mimeType: mimeType,
      ));

  Future<Map<String, dynamic>> analyzeFile({
    required String fileId,
    required String prompt,
  }) async =>
      _asMap(await _api.post('files/$fileId/analyze', body: {'prompt': prompt}));

  Future<void> deleteFile(String fileId) async {
    await _api.delete('files/$fileId');
  }

  Future<List<dynamic>> memories() async =>
      _asList(await _api.get('memory'));

  Future<Map<String, dynamic>> saveMemory({
    required String memoryKey,
    required String content,
    String category = 'general',
    int importance = 3,
  }) async =>
      _asMap(await _api.post('memory', body: {
        'memory_key': memoryKey,
        'content': content,
        'category': category,
        'importance': importance,
      }));

  List<dynamic> _asList(dynamic value) =>
      value is List ? value : const <dynamic>[];

  Map<String, dynamic> _asMap(dynamic value) =>
      value is Map<String, dynamic> ? value : <String, dynamic>{};
}
