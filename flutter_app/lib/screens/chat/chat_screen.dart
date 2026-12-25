import 'package:material_ui/material_ui.dart';

import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../data/assistant_repository.dart';

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _repo = AssistantRepository();
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<Map<String, String>> _messages = [];
  String? _conversationId;
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final prompt = _input.text.trim();
    if (prompt.isEmpty || _sending) return;
    setState(() {
      _sending = true;
      _error = null;
      _messages.add({'role': 'user', 'content': prompt});
      _input.clear();
    });
    try {
      _conversationId ??= (await _repo.createConversation())['id']?.toString();
      if (_conversationId == null) throw const ApiException('Could not create a conversation.');
      final result = await _repo.sendMessage(conversationId: _conversationId!, prompt: prompt);
      final answer = result['assistant_message'];
      final text = answer is Map ? answer['content']?.toString() : null;
      if (text == null || text.isEmpty) throw const ApiException('The AI service returned an empty response.');
      if (mounted) setState(() => _messages.add({'role': 'assistant', 'content': text}));
      _scrollToBottom();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.animateTo(
        _scroll.position.maxScrollExtent,
        duration: const Duration(milliseconds: 250), curve: Curves.easeOut,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('AI Chat', style: TextStyle(fontWeight: FontWeight.w800))),
      body: Column(children: [
        Expanded(
          child: _messages.isEmpty
              ? Center(child: Padding(
                  padding: const EdgeInsets.all(28),
                  child: Column(mainAxisSize: MainAxisSize.min, children: const [
                    Icon(Icons.auto_awesome, size: 48, color: AppColors.accent),
                    SizedBox(height: 16),
                    Text('What can I help you with?', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w700)),
                    SizedBox(height: 8),
                    Text('Your message will be sent securely through your AI Assistant backend.',
                      textAlign: TextAlign.center, style: TextStyle(color: AppColors.textSecondary)),
                  ]),
                ))
              : ListView.builder(
                  controller: _scroll,
                  padding: const EdgeInsets.all(16),
                  itemCount: _messages.length + (_sending ? 1 : 0),
                  itemBuilder: (context, index) {
                    if (index == _messages.length) {
                      return const Padding(padding: EdgeInsets.all(12),
                        child: Align(alignment: Alignment.centerLeft, child: CircularProgressIndicator()));
                    }
                    final message = _messages[index];
                    final user = message['role'] == 'user';
                    return Align(
                      alignment: user ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        constraints: const BoxConstraints(maxWidth: 320),
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 12),
                        decoration: BoxDecoration(
                          color: user ? AppColors.primary.withValues(alpha: .8) : const Color(0xFF211A3C),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: AppColors.glassBorder),
                        ),
                        child: Text(message['content'] ?? ''),
                      ),
                    );
                  },
                ),
        ),
        if (_error != null)
          Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text(_error!, style: const TextStyle(color: Color(0xFFFF8B9B)))),
        SafeArea(
          top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
            decoration: const BoxDecoration(
              color: Color(0xFF100C25),
              border: Border(top: BorderSide(color: AppColors.glassBorder)),
            ),
            child: Row(children: [
              Expanded(child: TextField(
                controller: _input,
                minLines: 1, maxLines: 5,
                onSubmitted: (_) => _send(),
                decoration: InputDecoration(
                  hintText: 'Message your assistant…',
                  filled: true, fillColor: const Color(0xFF211A3C),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide.none),
                ),
              )),
              const SizedBox(width: 9),
              IconButton.filled(
                onPressed: _sending ? null : _send,
                style: IconButton.styleFrom(backgroundColor: AppColors.primary, fixedSize: const Size(50, 50)),
                icon: const Icon(Icons.arrow_upward_rounded),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}
