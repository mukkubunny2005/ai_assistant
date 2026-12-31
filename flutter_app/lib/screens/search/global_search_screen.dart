import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';

/// Screen 20: Global Search (user's own chats and public FAQ only — never exposed to Admin).
class GlobalSearchScreen extends StatefulWidget {
  const GlobalSearchScreen({super.key});

  @override
  State<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchScreenState extends State<GlobalSearchScreen> {
  final _ctrl = TextEditingController();
  bool _loading = false;
  List<Map<String, dynamic>> _convs = [];
  List<Map<String, dynamic>> _msgs = [];
  List<Map<String, dynamic>> _faqs = [];

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    final trimmed = q.trim();
    if (trimmed.isEmpty) return;
    final app = context.read<AppStateProvider>();
    setState(() => _loading = true);
    try {
      final res = await app.apiClient.get(
        '/chat/search?q=${Uri.encodeQueryComponent(trimmed)}',
        token: app.accessToken,
      ) as Map<String, dynamic>;
      final f = await app.apiClient.get('/faq?q=${Uri.encodeQueryComponent(trimmed)}');
      setState(() {
        _convs = (res['conversations'] as List<dynamic>? ?? []).whereType<Map<String, dynamic>>().toList();
        _msgs = (res['messages'] as List<dynamic>? ?? []).whereType<Map<String, dynamic>>().toList();
        _faqs = (f as List<dynamic>? ?? []).whereType<Map<String, dynamic>>().toList();
      });
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final hasAny = _convs.isNotEmpty || _msgs.isNotEmpty || _faqs.isNotEmpty;
    return Scaffold(
      appBar: AppBar(title: const Text('Global Search')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            TextField(
              controller: _ctrl,
              textInputAction: TextInputAction.search,
              onSubmitted: _search,
              decoration: InputDecoration(
                hintText: 'Search your private chats or help FAQs...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward_rounded, color: AppColors.accent),
                  onPressed: () => _search(_ctrl.text),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Expanded(
              child: _loading
                  ? const NeonSkeletonList(count: 3)
                  : !hasAny
                      ? const NeonEmptyState(
                          title: 'Search privately',
                          message: 'Matches stay strictly inside your account and are never visible to Admin.',
                        )
                      : ListView(
                          children: [
                            if (_convs.isNotEmpty) ...[
                              const Text('Conversations', style: TextStyle(fontWeight: FontWeight.w800)),
                              const SizedBox(height: 6),
                              for (final c in _convs)
                                Card(
                                  child: ListTile(
                                    leading: const Icon(Icons.chat_bubble_outline_rounded, color: AppColors.accent),
                                    title: Text(c['title']?.toString() ?? 'Chat'),
                                  ),
                                ),
                              const SizedBox(height: 12),
                            ],
                            if (_msgs.isNotEmpty) ...[
                              const Text('Matching Messages', style: TextStyle(fontWeight: FontWeight.w800)),
                              const SizedBox(height: 6),
                              for (final m in _msgs)
                                Card(
                                  child: ListTile(
                                    leading: const Icon(Icons.message_outlined, color: AppColors.info),
                                    title: Text(m['snippet']?.toString() ?? '', maxLines: 2, overflow: TextOverflow.ellipsis),
                                    subtitle: Text(m['role']?.toString() ?? ''),
                                  ),
                                ),
                              const SizedBox(height: 12),
                            ],
                            if (_faqs.isNotEmpty) ...[
                              const Text('Help & FAQs', style: TextStyle(fontWeight: FontWeight.w800)),
                              const SizedBox(height: 6),
                              for (final f in _faqs)
                                Card(
                                  child: ListTile(
                                    leading: const Icon(Icons.help_outline_rounded, color: AppColors.success),
                                    title: Text(f['title']?.toString() ?? ''),
                                    subtitle: Text(f['content_markdown']?.toString() ?? '', maxLines: 2, overflow: TextOverflow.ellipsis),
                                  ),
                                ),
                            ],
                          ],
                        ),
            ),
          ],
        ),
      ),
    );
  }
}
