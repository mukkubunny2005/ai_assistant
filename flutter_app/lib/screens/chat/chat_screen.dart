import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/models/domain_models.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Luxury Obsidian Atelier Chat Screen with inline model selector beside composer.
class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _promptCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  ConversationItem? _activeConversation;
  AIModelItem? _selectedModel;
  List<ChatMessageItem> _messages = [];
  List<UploadedFileItem> _pendingAttachments = [];
  bool _loadingMessages = false;
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _promptCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _selectConversation(ConversationItem conv) async {
    setState(() {
      _activeConversation = conv;
      _loadingMessages = true;
      _error = null;
    });
    try {
      final msgs = await context.read<AppStateProvider>().fetchMessages(conv.id);
      if (!mounted) return;
      setState(() {
        _messages = msgs;
        _loadingMessages = false;
      });
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loadingMessages = false;
      });
    }
  }

  Future<void> _startNewConversation() async {
    final app = context.read<AppStateProvider>();
    final model = _selectedModel ?? app.availableModelsForPlan.firstOrNull;
    try {
      final conv = await app.createConversation(
        title: 'AI Chat ${DateTime.now().hour}:${DateTime.now().minute.toString().padLeft(2, '0')}',
        providerId: model?.providerId,
        modelId: model?.id,
      );
      await _selectConversation(conv);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _attachFile() async {
    final result = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: [
        'pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'xlsx', 'json', 'png', 'jpg', 'jpeg', 'webp'
      ],
    );
    if (result.isEmpty) return;
    final file = result.first;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    final app = context.read<AppStateProvider>();
    try {
      final uploaded = await app.uploadFile(filename: file.name, bytes: bytes);
      if (!mounted) return;
      setState(() {
        _pendingAttachments = [..._pendingAttachments, uploaded];
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Attachment upload failed: $e');
    }
  }

  Future<void> _send() async {
    final text = _promptCtrl.text.trim();
    if (text.isEmpty || _sending) return;

    final app = context.read<AppStateProvider>();
    setState(() {
      _sending = true;
      _error = null;
    });

    try {
      var conv = _activeConversation;
      final model = _selectedModel ?? app.availableModelsForPlan.firstOrNull;
      conv ??= await app.createConversation(
        title: text.length > 36 ? '${text.substring(0, 36)}...' : text,
        providerId: model?.providerId,
        modelId: model?.id,
      );
      final attachmentIds = _pendingAttachments.map((f) => f.id).toList();
      _promptCtrl.clear();
      final res = await app.sendChatMessage(
        conversationId: conv.id,
        prompt: text,
        providerId: model?.providerId,
        modelId: model?.id,
        attachmentIds: attachmentIds,
      );
      if (!mounted) return;
      setState(() {
        _activeConversation = conv;
        _messages = [..._messages, res['user']!, res['assistant']!];
        _pendingAttachments = [];
        _sending = false;
      });
      await app.refreshConversations();
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _sending = false;
      });
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 240),
          curve: Curves.easeOutCubic,
        );
      }
    });
  }

  void _showConversationsSheet() {
    final app = context.read<AppStateProvider>();
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Private Sessions', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              LuxuryGradientButton(
                label: 'New',
                icon: Icons.add_rounded,
                gold: true,
                onPressed: () {
                  Navigator.pop(ctx);
                  _startNewConversation();
                },
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (app.conversations.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 28),
              child: Center(child: Text('No conversations yet.')),
            ),
          ...app.conversations.map(
            (c) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: LuxuryGlassCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                onTap: () {
                  Navigator.pop(ctx);
                  _selectConversation(c);
                },
                child: Row(
                  children: [
                    const Icon(Icons.forum_outlined, color: AppColors.champagne, size: 19),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(c.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_outline_rounded, color: AppColors.error, size: 20),
                      onPressed: () async {
                        await app.deleteConversation(c.id);
                        if (_activeConversation?.id == c.id && mounted) {
                          setState(() {
                            _activeConversation = null;
                            _messages = [];
                          });
                        }
                        if (ctx.mounted) Navigator.pop(ctx);
                      },
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final availableModels = app.availableModelsForPlan;
    final effectiveModel = _selectedModel != null &&
            availableModels.any((m) => m.id == _selectedModel!.id)
        ? _selectedModel
        : availableModels.firstOrNull;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 12, 10),
          child: Row(
            children: [
              IconButton(
                tooltip: 'Conversations',
                onPressed: _showConversationsSheet,
                icon: const Icon(Icons.history_rounded, color: AppColors.accent),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _activeConversation?.title ?? 'AI Concierge',
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16.5),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      effectiveModel != null
                          ? effectiveModel.displayName
                          : 'No model assigned for ${app.entitlements?.planName ?? 'plan'}',
                      style: theme.textTheme.bodySmall?.copyWith(color: AppColors.champagne),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'New Chat',
                onPressed: _startNewConversation,
                icon: const Icon(Icons.add_comment_outlined, color: AppColors.champagne),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: AppColors.accent.withValues(alpha: 0.14)),
        if (_error != null)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(14, 10, 14, 0),
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: AppColors.error.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.error.withValues(alpha: 0.38)),
            ),
            child: Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 12)),
          ),
        Expanded(
          child: _loadingMessages
              ? const Center(child: CircularProgressIndicator(color: AppColors.champagne))
              : _messages.isEmpty
                  ? Center(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              width: 112,
                              height: 112,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: AppColors.champagne.withValues(alpha: 0.45),
                                  width: 1.3,
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: AppColors.primary.withValues(alpha: 0.34),
                                    blurRadius: 30,
                                  ),
                                ],
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: Image.asset(
                                'assets/images/luxury_splash_orb.jpg',
                                fit: BoxFit.cover,
                                errorBuilder: (_, _, _) => const LuxuryOrbVisualizer(
                                  progress: 0.18,
                                  size: 112,
                                ),
                              ),
                            ),
                            const SizedBox(height: 14),
                            const LuxuryBadge(label: 'End-to-End Private'),
                            const SizedBox(height: 12),
                            Text(
                              'Ask anything in English, తెలుగు, or Hindi',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Responses stream securely from Admin-enabled AI models.',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                    )
                  : ListView.builder(
                      controller: _scrollCtrl,
                      padding: const EdgeInsets.all(16),
                      itemCount: _messages.length,
                      itemBuilder: (context, idx) {
                        final msg = _messages[idx];
                        final isUser = msg.role == 'user';
                        return Align(
                          alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            constraints: BoxConstraints(
                              maxWidth: MediaQuery.sizeOf(context).width * 0.82,
                            ),
                            padding: const EdgeInsets.all(15),
                            decoration: BoxDecoration(
                              gradient: isUser ? AppColors.brandGradient : null,
                              color: isUser
                                  ? null
                                  : (isDark ? AppColors.surfaceElevated : AppColors.lightSurface),
                              borderRadius: BorderRadius.only(
                                topLeft: const Radius.circular(20),
                                topRight: const Radius.circular(20),
                                bottomLeft: Radius.circular(isUser ? 20 : 6),
                                bottomRight: Radius.circular(isUser ? 6 : 20),
                              ),
                              border: isUser
                                  ? Border.all(color: AppColors.champagne.withValues(alpha: 0.3))
                                  : Border.all(color: AppColors.accent.withValues(alpha: 0.2)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                SelectableText(
                                  msg.content.isNotEmpty
                                      ? msg.content
                                      : (msg.errorMessage ?? 'No response text.'),
                                  style: TextStyle(
                                    color: isUser ? Colors.white : null,
                                    height: 1.48,
                                    fontSize: 14,
                                  ),
                                ),
                                if (!isUser) ...[
                                  const SizedBox(height: 8),
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      if (msg.modelIdentifier != null)
                                        Text(
                                          '${msg.modelIdentifier}${msg.latencyMs != null ? ' • ${msg.latencyMs}ms' : ''}',
                                          style: theme.textTheme.labelSmall?.copyWith(
                                            color: AppColors.champagne,
                                          ),
                                        ),
                                      const SizedBox(width: 8),
                                      InkWell(
                                        onTap: () {
                                          Clipboard.setData(ClipboardData(text: msg.content));
                                          ScaffoldMessenger.of(context).showSnackBar(
                                            const SnackBar(content: Text('Copied response')),
                                          );
                                        },
                                        child: const Icon(Icons.copy_rounded,
                                            size: 14, color: AppColors.accent),
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          ),
                        );
                      },
                    ),
        ),
        if (_pendingAttachments.isNotEmpty)
          SizedBox(
            height: 40,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              children: _pendingAttachments
                  .map(
                    (f) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Chip(
                        label: Text(f.filename, overflow: TextOverflow.ellipsis),
                        onDeleted: () => setState(() {
                          _pendingAttachments.removeWhere((item) => item.id == f.id);
                        }),
                      ),
                    ),
                  )
                  .toList(),
            ),
          ),
        // Luxury composer with inline model selector beside the message textbox
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 8, 14, 14),
          child: LuxuryGlassCard(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
            radius: 24,
            goldAccent: effectiveModel != null,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (availableModels.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(left: 6, bottom: 6),
                    child: PopupMenuButton<AIModelItem>(
                      tooltip: 'Select AI Model',
                      onSelected: (m) => setState(() => _selectedModel = m),
                      itemBuilder: (_) => availableModels
                          .map((m) => PopupMenuItem(value: m, child: Text(m.displayName)))
                          .toList(),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: AppColors.champagne.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: AppColors.champagne.withValues(alpha: 0.4)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.auto_awesome_rounded, size: 13, color: AppColors.champagne),
                            const SizedBox(width: 6),
                            Text(
                              effectiveModel?.displayName ?? 'Model',
                              style: const TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: AppColors.champagne,
                              ),
                            ),
                            const SizedBox(width: 2),
                            const Icon(Icons.expand_more_rounded, size: 15, color: AppColors.champagne),
                          ],
                        ),
                      ),
                    ),
                  ),
                Row(
                  children: [
                    IconButton(
                      tooltip: 'Attach File',
                      onPressed: _attachFile,
                      icon: const Icon(Icons.attach_file_rounded, color: AppColors.accent),
                    ),
                    Expanded(
                      child: TextField(
                        controller: _promptCtrl,
                        minLines: 1,
                        maxLines: 4,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: const InputDecoration(
                          hintText: 'Message AI Controller...',
                          filled: false,
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    InkWell(
                      borderRadius: BorderRadius.circular(18),
                      onTap: _sending ? null : _send,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          gradient: AppColors.goldGradient,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Center(
                          child: _sending
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Color(0xFF1A1205),
                                  ),
                                )
                              : const Icon(Icons.arrow_upward_rounded, color: Color(0xFF1A1205)),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
