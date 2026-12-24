import 'package:material_ui/material_ui.dart';

import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/glass_container.dart';
import '../../data/assistant_repository.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  final _repository = AssistantRepository();
  Map<String, dynamic>? _entitlements;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final result = await _repository.entitlements();
      if (mounted) setState(() => _entitlements = result);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = _entitlements?['plan'];
    final planName = plan is Map ? (plan['name']?.toString() ?? 'Your plan') : 'Your plan';
    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Assistant', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
          const SizedBox(width: 6),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 8, 18, 28),
          children: [
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(26),
                gradient: const LinearGradient(
                  begin: Alignment.topLeft, end: Alignment.bottomRight,
                  colors: [Color(0xFF6736D7), Color(0xFF29206A), Color(0xFF153A64)],
                ),
                boxShadow: [BoxShadow(color: AppColors.primary.withValues(alpha: .22), blurRadius: 28, offset: const Offset(0, 12))],
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Row(children: [
                  Icon(Icons.auto_awesome, color: Colors.white),
                  SizedBox(width: 8),
                  Text('YOUR AI WORKSPACE', style: TextStyle(letterSpacing: 1.5, fontSize: 11, fontWeight: FontWeight.w700)),
                ]),
                const SizedBox(height: 20),
                const Text('Think bigger.\nGet things done.', style: TextStyle(fontSize: 27, height: 1.12, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                const Text('One assistant for conversations, files and connected tools.',
                  style: TextStyle(color: Color(0xFFDCD5FF), height: 1.4)),
                const SizedBox(height: 20),
                Row(children: [
                  const Icon(Icons.workspace_premium_outlined, size: 17),
                  const SizedBox(width: 7),
                  Text(_loading ? 'Checking plan…' : planName, style: const TextStyle(fontWeight: FontWeight.w700)),
                ]),
              ]),
            ),
            const SizedBox(height: 24),
            const Text('Your workspace', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 13),
            GridView.count(
              crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 12, mainAxisSpacing: 12, childAspectRatio: 1.38,
              children: const [
                _FeatureTile(icon: Icons.chat_rounded, title: 'AI Chat', detail: 'Conversations', tint: Color(0xFF9B72FF)),
                _FeatureTile(icon: Icons.hub_rounded, title: 'AI Engine', detail: 'Models & providers', tint: Color(0xFF51C9FF)),
                _FeatureTile(icon: Icons.description_rounded, title: 'File Center', detail: 'Documents & images', tint: Color(0xFFFFB86B)),
                _FeatureTile(icon: Icons.memory_rounded, title: 'Personal Memory', detail: 'Your saved context', tint: Color(0xFF66D9B0)),
              ],
            ),
            const SizedBox(height: 18),
            if (_loading) const Center(child: Padding(
              padding: EdgeInsets.all(20), child: CircularProgressIndicator(),
            )),
            if (_error != null) GlassContainer(child: Row(children: [
              const Icon(Icons.info_outline, color: Color(0xFFFFB86B)),
              const SizedBox(width: 10),
              Expanded(child: Text(_error!, style: const TextStyle(color: AppColors.textSecondary))),
            ])),
            const SizedBox(height: 10),
            const Text('Quick tip', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 7),
            const Text('Connect an enabled provider and model in AI Engine before starting your first AI conversation.',
              style: TextStyle(color: AppColors.textSecondary, height: 1.45)),
          ],
        ),
      ),
    );
  }
}

class _FeatureTile extends StatelessWidget {
  const _FeatureTile({required this.icon, required this.title, required this.detail, required this.tint});
  final IconData icon;
  final String title;
  final String detail;
  final Color tint;

  @override
  Widget build(BuildContext context) => GlassContainer(
    padding: const EdgeInsets.all(15),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
      Icon(icon, color: tint, size: 26),
      const SizedBox(height: 13),
      Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
      const SizedBox(height: 4),
      Text(detail, style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
    ]),
  );
}
