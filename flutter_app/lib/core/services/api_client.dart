import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String code;
  final String message;
  final int statusCode;

  const ApiException({
    required this.code,
    required this.message,
    required this.statusCode,
  });

  @override
  String toString() => message;
}

class ApiClient {
  String baseUrl;
  final http.Client _client;

  ApiClient({required this.baseUrl, http.Client? client})
      : _client = client ?? http.Client();

  Uri _uri(String path) => Uri.parse('$baseUrl$path');

  Map<String, String> _headers(String? token, {bool json = true}) => {
        if (json) 'Content-Type': 'application/json',
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  dynamic _decodeResponse(http.Response response) {
    if (response.statusCode == 204) return null;
    dynamic body;
    try {
      body = response.body.isNotEmpty ? jsonDecode(response.body) : null;
    } catch (_) {
      body = null;
    }
    if (response.statusCode >= 400) {
      final errObj = body is Map<String, dynamic> ? body['error'] : null;
      final code = errObj is Map<String, dynamic>
          ? (errObj['code']?.toString() ?? 'HTTP_${response.statusCode}')
          : 'HTTP_${response.statusCode}';
      final message = errObj is Map<String, dynamic>
          ? (errObj['message']?.toString() ?? 'Request failed (${response.statusCode})')
          : 'Request failed (${response.statusCode})';
      throw ApiException(
        code: code,
        message: message,
        statusCode: response.statusCode,
      );
    }
    return body;
  }

  Future<dynamic> get(String path, {String? token}) async {
    final res = await _client
        .get(_uri(path), headers: _headers(token))
        .timeout(const Duration(seconds: 25));
    return _decodeResponse(res);
  }

  Future<dynamic> post(String path, Object? body, {String? token}) async {
    final res = await _client
        .post(
          _uri(path),
          headers: _headers(token),
          body: body == null ? null : jsonEncode(body),
        )
        .timeout(const Duration(seconds: 60));
    return _decodeResponse(res);
  }

  Future<dynamic> patch(String path, Object? body, {String? token}) async {
    final res = await _client
        .patch(
          _uri(path),
          headers: _headers(token),
          body: body == null ? null : jsonEncode(body),
        )
        .timeout(const Duration(seconds: 25));
    return _decodeResponse(res);
  }

  Future<void> delete(String path, {String? token}) async {
    final res = await _client
        .delete(_uri(path), headers: _headers(token))
        .timeout(const Duration(seconds: 25));
    _decodeResponse(res);
  }

  Future<dynamic> uploadMultipartFile(
    String path, {
    required String fieldName,
    required String filename,
    required Uint8List bytes,
    required String token,
    Map<String, String> fields = const {},
  }) async {
    final req = http.MultipartRequest('POST', _uri(path));
    req.headers['Authorization'] = 'Bearer $token';
    req.fields.addAll(fields);
    req.files.add(http.MultipartFile.fromBytes(fieldName, bytes, filename: filename));
    final streamed = await _client.send(req).timeout(const Duration(seconds: 60));
    final res = await http.Response.fromStream(streamed);
    return _decodeResponse(res);
  }

  Stream<String> streamChatDeltas({
    required String token,
    required Map<String, dynamic> body,
  }) async* {
    final request = http.Request('POST', _uri('/chat/stream'));
    request.headers.addAll(_headers(token));
    request.body = jsonEncode(body);

    final streamedResponse = await _client.send(request);
    if (streamedResponse.statusCode >= 400) {
      final errText = await streamedResponse.stream.bytesToString();
      String message = 'Streaming failed (${streamedResponse.statusCode})';
      String code = 'HTTP_${streamedResponse.statusCode}';
      try {
        final decoded = jsonDecode(errText) as Map<String, dynamic>;
        final errObj = decoded['error'] as Map<String, dynamic>?;
        if (errObj != null) {
          code = errObj['code']?.toString() ?? code;
          message = errObj['message']?.toString() ?? message;
        }
      } catch (_) {}
      throw ApiException(code: code, message: message, statusCode: streamedResponse.statusCode);
    }

    String buffer = '';
    await for (final chunk in streamedResponse.stream.transform(utf8.decoder)) {
      buffer += chunk;
      final lines = buffer.split('\n');
      buffer = lines.removeLast();
      for (final line in lines) {
        if (!line.startsWith('data:')) continue;
        final raw = line.substring(5).trim();
        if (raw.isEmpty) continue;
        final evt = jsonDecode(raw) as Map<String, dynamic>;
        if (evt['error'] != null) {
          throw ApiException(
            code: 'STREAM_ERROR',
            message: evt['error'].toString(),
            statusCode: 500,
          );
        }
        final delta = evt['delta']?.toString();
        if (delta != null && delta.isNotEmpty) {
          yield delta;
        }
      }
    }
  }
}
