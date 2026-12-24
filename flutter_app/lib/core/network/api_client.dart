import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import '../auth/auth_session.dart';
import '../config/app_config.dart';
import 'api_exception.dart';

/// Small dependency-free REST client for the existing FastAPI backend.
class ApiClient {
  ApiClient({HttpClient? client}) : _client = client ?? HttpClient();

  final HttpClient _client;

  Future<dynamic> get(String path, {bool authenticated = true}) =>
      _send('GET', path, authenticated: authenticated);

  Future<dynamic> post(
    String path, {
    Object? body,
    bool authenticated = true,
  }) =>
      _send('POST', path, body: body, authenticated: authenticated);

  Future<dynamic> patch(String path, {Object? body}) =>
      _send('PATCH', path, body: body);

  Future<dynamic> delete(String path) => _send('DELETE', path);

  Future<dynamic> _send(
    String method,
    String path, {
    Object? body,
    bool authenticated = true,
  }) async {
    final uri = Uri.parse('${AppConfig.apiV1}/${path.replaceFirst(RegExp(r'^/+'), '')}');
    HttpClientRequest request;
    try {
      request = await _client.openUrl(method, uri).timeout(AppConfig.requestTimeout);
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      request.headers.set(HttpHeaders.contentTypeHeader, 'application/json');
      if (authenticated) {
        final token = AuthSession.instance.accessToken;
        if (token == null || token.isEmpty) {
          throw const ApiException('Please sign in to continue.', code: 'NO_SESSION');
        }
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      if (body != null) request.write(jsonEncode(body));

      final response = await request.close().timeout(AppConfig.requestTimeout);
      final text = await response.transform(utf8.decoder).join();
      dynamic decoded;
      if (text.isNotEmpty) {
        try {
          decoded = jsonDecode(text);
        } catch (_) {
          decoded = text;
        }
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        final map = decoded is Map ? decoded : const {};
        final detail = map['detail'];
        final message = detail is String
            ? detail
            : (detail is Map && detail['message'] is String
                ? detail['message'] as String
                : 'Request failed (${response.statusCode}).');
        throw ApiException(
          message,
          statusCode: response.statusCode,
          code: map['code']?.toString(),
        );
      }
      return decoded;
    } on ApiException {
      rethrow;
    } on TimeoutException {
      throw const ApiException('The server took too long to respond. Please try again.');
    } on SocketException {
      throw const ApiException('Cannot reach the server. Check the API URL and network connection.');
    } on FormatException {
      throw const ApiException('The server returned an invalid response.');
    } catch (error) {
      throw ApiException('Network request failed: $error');
    }
  }


  Future<dynamic> uploadFile({
    required String path,
    required String filename,
    required Uint8List bytes,
    required String mimeType,
  }) async {
    final token = AuthSession.instance.accessToken;
    if (token == null || token.isEmpty) {
      throw const ApiException('Please sign in to continue.', code: 'NO_SESSION');
    }
    final boundary = 'AiAssistant${DateTime.now().microsecondsSinceEpoch}';
    final uri = Uri.parse('${AppConfig.apiV1}/${path.replaceFirst(RegExp(r'^/+'), '')}');
    try {
      final request = await _client.postUrl(uri).timeout(AppConfig.requestTimeout);
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      request.headers.set(
        HttpHeaders.contentTypeHeader,
        'multipart/form-data; boundary=$boundary',
      );
      final safeName = filename.replaceAll('"', '_').replaceAll('\\r', '').replaceAll('\\n', '');
      request.add(utf8.encode('--$boundary\\r\\n'));
      request.add(utf8.encode('Content-Disposition: form-data; name="file"; filename="$safeName"\\r\\n'));
      request.add(utf8.encode('Content-Type: $mimeType\\r\\n\\r\\n'));
      request.add(bytes);
      request.add(utf8.encode('\\r\\n--$boundary--\\r\\n'));

      final response = await request.close().timeout(AppConfig.requestTimeout);
      final responseText = await response.transform(utf8.decoder).join();
      dynamic decoded;
      if (responseText.isNotEmpty) {
        try { decoded = jsonDecode(responseText); } catch (_) { decoded = responseText; }
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        final map = decoded is Map ? decoded : const {};
        final detail = map['detail'];
        final message = detail is String ? detail : 'File upload failed (${response.statusCode}).';
        throw ApiException(message, statusCode: response.statusCode, code: map['code']?.toString());
      }
      return decoded;
    } on ApiException {
      rethrow;
    } on TimeoutException {
      throw const ApiException('File upload timed out. Please try again.');
    } on SocketException {
      throw const ApiException('Cannot reach the server while uploading this file.');
    } catch (error) {
      throw ApiException('File upload failed: $error');
    }
  }

  void close() => _client.close(force: true);
}
