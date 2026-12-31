import 'package:flutter_tts/flutter_tts.dart';
import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';

class VoiceAssistantScreen extends StatefulWidget {
  const VoiceAssistantScreen({super.key});

  @override
  State<VoiceAssistantScreen> createState() => _VoiceAssistantScreenState();
}

class _VoiceAssistantScreenState extends State<VoiceAssistantScreen> {
  final SpeechToText _speech = SpeechToText();
  final FlutterTts _tts = FlutterTts();

  bool _speechReady = false;
  bool _isListening = false;
  bool _isThinking = false;
  bool _isSpeaking = false;
  String _transcript = '';
  String _reply = '';
  String? _statusError;
  String? _conversationId;

  @override
  void initState() {
    super.initState();
    _tts.setCompletionHandler(() {
      if (mounted) setState(() => _isSpeaking = false);
    });
    _tts.setCancelHandler(() {
      if (mounted) setState(() => _isSpeaking = false);
    });
  }

  @override
  void dispose() {
    _speech.stop();
    _tts.stop();
    super.dispose();
  }

  Future<bool> _ensureMicPermissionWithRationale() async {
    final status = await Permission.microphone.status;
    if (status.isGranted) return true;

    if (!mounted) return false;
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Microphone Permission'),
        content: const Text(
          'AI Controller only listens while you actively tap the microphone button. Audio is processed for speech-to-text and is not recorded in the background.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Not Now')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Allow Microphone')),
        ],
      ),
    );
    if (proceed != true) return false;
    final requested = await Permission.microphone.request();
    return requested.isGranted;
  }

  Future<void> _toggleListening() async {
    if (_isListening) {
      await _speech.stop();
      setState(() => _isListening = false);
      if (_transcript.trim().isNotEmpty) {
        await _sendToAI(_transcript.trim());
      }
      return;
    }

    final allowed = await _ensureMicPermissionWithRationale();
    if (!allowed) {
      setState(() => _statusError = 'Microphone permission denied.');
      return;
    }

    if (!_speechReady) {
      _speechReady = await _speech.initialize(
        onStatus: (status) {
          if (status == 'done' || status == 'notListening') {
            if (mounted && _isListening) {
              setState(() => _isListening = false);
              if (_transcript.trim().isNotEmpty && !_isThinking) {
                _sendToAI(_transcript.trim());
              }
            }
          }
        },
        onError: (err) {
          if (!mounted) return;
          setState(() {
            _isListening = false;
            _statusError = 'Speech recognition error: ${err.errorMsg}';
          });
        },
      );
    }

    if (!_speechReady) {
      setState(() => _statusError = 'Speech recognition unavailable on this device.');
      return;
    }

    if (!mounted) return;
    final locale = context.read<AppStateProvider>().preferredLocale.replaceAll('-', '_');
    setState(() {
      _statusError = null;
      _transcript = '';
      _isListening = true;
    });

    await _speech.listen(
      listenOptions: SpeechListenOptions(localeId: locale),
      onResult: (result) {
        if (!mounted) return;
        setState(() => _transcript = result.recognizedWords);
      },
    );
  }

  Future<void> _sendToAI(String prompt) async {
    final app = context.read<AppStateProvider>();
    setState(() {
      _isThinking = true;
      _statusError = null;
    });
    try {
      if (_conversationId == null) {
        final conv = await app.createConversation(title: 'Voice Session');
        _conversationId = conv.id;
      }
      final res = await app.sendChatMessage(
        conversationId: _conversationId!,
        prompt: prompt,
      );
      final text = res['assistant']?.content ?? '';
      if (!mounted) return;
      setState(() {
        _reply = text;
        _isThinking = false;
      });
      if (text.isNotEmpty) {
        await _tts.setLanguage(app.preferredLocale);
        setState(() => _isSpeaking = true);
        await _tts.speak(text);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _statusError = e.toString();
        _isThinking = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final locale = context.watch<AppStateProvider>().preferredLocale;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Voice Assistant'),
        actions: [
          if (_isSpeaking)
            IconButton(
              tooltip: 'Stop Speaking',
              onPressed: () => _tts.stop(),
              icon: const Icon(Icons.volume_off_rounded),
            ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            Chip(
              avatar: Icon(
                _isListening ? Icons.fiber_manual_record_rounded : Icons.mic_none_rounded,
                color: _isListening ? AppColors.error : AppColors.accent,
                size: 16,
              ),
              label: Text(
                _isListening
                    ? 'RECORDING ACTIVE ($locale)'
                    : _isThinking
                        ? 'THINKING...'
                        : _isSpeaking
                            ? 'SPEAKING...'
                            : 'MICROPHONE OFF • $locale',
              ),
            ),
            const SizedBox(height: 16),
            Container(
              width: 148,
              height: 148,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: (_isListening ? AppColors.error : AppColors.accent).withValues(alpha: 0.65),
                  width: 2,
                ),
                boxShadow: [
                  BoxShadow(
                    color: (_isListening ? AppColors.error : AppColors.primary).withValues(alpha: 0.35),
                    blurRadius: 28,
                    spreadRadius: 2,
                  ),
                ],
              ),
              clipBehavior: Clip.antiAlias,
              child: Image.asset('assets/images/voice_assistant.jpg', fit: BoxFit.cover),
            ),
            const SizedBox(height: 18),
            Expanded(
              child: ListView(
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('You said', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                          const SizedBox(height: 6),
                          Text(_transcript.isEmpty ? 'Tap the microphone to start speaking.' : _transcript),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('AI Controller', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                          const SizedBox(height: 6),
                          Text(_reply.isEmpty ? 'AI responses will appear and play aloud here.' : _reply),
                        ],
                      ),
                    ),
                  ),
                  if (_statusError != null) ...[
                    const SizedBox(height: 12),
                    Text(_statusError!, style: const TextStyle(color: AppColors.error)),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 20),
            GestureDetector(
              onTap: _isThinking ? null : _toggleListening,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                width: 96,
                height: 96,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: _isListening ? AppColors.error : AppColors.primary,
                  boxShadow: [
                    BoxShadow(
                      color: (_isListening ? AppColors.error : AppColors.primary).withValues(alpha: 0.45),
                      blurRadius: _isListening ? 36 : 22,
                      spreadRadius: _isListening ? 6 : 2,
                    ),
                  ],
                ),
                child: Icon(
                  _isListening ? Icons.stop_rounded : Icons.mic_rounded,
                  size: 44,
                  color: Colors.white,
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              _isListening ? 'Tap to stop & send' : 'Tap to speak',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}
