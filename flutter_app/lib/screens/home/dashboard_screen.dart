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
    final planName = plan is Map ? (plan['name']?.toString() ?? 'Free plan') : 'Free plan';
    return Scaffold(
      backgroundColor: const Color(0xFF080719),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _load,
          color: AppColors.accent,
          backgroundColor: const Color(0xFF17112F),
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 26),
                sliver: SliverList(delegate: SliverChildListDelegate([
                  Row(children: [
                    Container(
                      width: 42, height: 42,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14),
                        gradient: const LinearGradient(colors: [Color(0xFF9B36FF), Color(0xFF4D5CFF)]),
                      ),
                      child: const Icon(Icons.auto_awesome_rounded, color: Colors.white),
                    ),
                    const SizedBox(width: 12),
                    const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('AI Assistant', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: -.4)),
                      Text('Your personal AI workspace', style: TextStyle(color: AppColors.textSecondary, fontSize: 11)),
                    ])),
                    _RoundAction(icon: Icons.notifications_none_rounded, onTap: () {}),
                    const SizedBox(width: 9),
                    _RoundAction(icon: Icons.refresh_rounded, onTap: _load),
                  ]),
                  const SizedBox(height: 25),
                  Container(
                    height: 220,
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(28),
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft, end: Alignment.bottomRight,
                        colors: [Color(0xFF5420A7), Color(0xFF21145D), Color(0xFF101C48)],
                      ),
                      border: Border.all(color: const Color(0xFF9C62FF).withValues(alpha: .48)),
                      boxShadow: [BoxShadow(color: const Color(0xFF7C35FF).withValues(alpha: .22), blurRadius: 30, offset: const Offset(0, 12))],
                    ),
                    child: Stack(children: [
                      Positioned(right: -22, top: -18, child: Container(
                        width: 190, height: 190,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: const Color(0xFF9C5CFF).withValues(alpha: .13)),
                      )),
                      Positioned(right: 0, bottom: -10, width: 178, height: 178,
                        child: Image.asset('assets/images/robot.png', fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => const Icon(Icons.smart_toy_rounded, size: 112, color: Color(0xFFBBA2FF)))),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(21, 22, 12, 18),
                        child: SizedBox(width: 205, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                            decoration: BoxDecoration(color: Colors.white.withValues(alpha: .12), borderRadius: BorderRadius.circular(30)),
                            child: const Row(mainAxisSize: MainAxisSize.min, children: [
                              Icon(Icons.bolt_rounded, size: 14, color: Color(0xFFFFD66B)),
                              SizedBox(width: 5),
                              Text('YOUR AI WORKSPACE', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: 1)),
                            ]),
                          ),
                          const Spacer(),
                          const Text('Hello there!\nWhat can I help\nyou create today?', style: TextStyle(fontSize: 22, height: 1.12, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 9),
                          const Text('Chat, explore models and work with files.', style: TextStyle(fontSize: 11, color: Color(0xFFD9D0FF), height: 1.35)),
                          const Spacer(),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(color: const Color(0xFF9C43FF), borderRadius: BorderRadius.circular(22)),
                            child: const Row(mainAxisSize: MainAxisSize.min, children: [
                              Text('Start exploring', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                              SizedBox(width: 6), Icon(Icons.arrow_forward_rounded, size: 14),
                            ]),
                          ),
                        ])),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 24),
                  Row(children: [
                    const Expanded(child: Text('Your workspace', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
                    Text('Explore features', style: TextStyle(color: AppColors.accent, fontSize: 11, fontWeight: FontWeight.w600)),
                  ]),
                  const SizedBox(height: 13),
                  GridView.count(
                    crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 12, mainAxisSpacing: 12, childAspectRatio: 1.42,
                    children: const [
                      _FeatureTile(icon: Icons.chat_bubble_rounded, title: 'AI Chat', detail: 'Ask anything', tint: Color(0xFFB58AFF), glow: Color(0xFF743BFF)),
                      _FeatureTile(icon: Icons.hub_rounded, title: 'AI Engine', detail: 'Models & providers', tint: Color(0xFF65D8FF), glow: Color(0xFF168BFF)),
                      _FeatureTile(icon: Icons.folder_copy_rounded, title: 'File Center', detail: 'PDFs, images & more', tint: Color(0xFFFFC477), glow: Color(0xFFFF963D)),
                      _FeatureTile(icon: Icons.graphic_eq_rounded, title: 'Voice Assistant', detail: 'Voice experience', tint: Color(0xFF78E4C4), glow: Color(0xFF16B88A)),
                    ],
                  ),
                  const SizedBox(height: 21),
                  Row(children: [
                    const Expanded(child: Text('Your plan', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
                    if (_loading) const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                  ]),
                  const SizedBox(height: 11),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: const Color(0xFF17112F),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFF7545C8).withValues(alpha: .4)),
                    ),
                    child: Row(children: [
                      Container(width: 43, height: 43, decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14), color: const Color(0xFF8A4DFF).withValues(alpha: .18)),
                        child: const Icon(Icons.workspace_premium_rounded, color: Color(0xFFFFD36E))),
                      const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(_loading ? 'Checking your plan…' : planName, style: const TextStyle(fontWeight: FontWeight.w800)),
                        const SizedBox(height: 3),
                        Text(_error ?? 'Plan and feature access', style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
                      ])),
                      const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
                    ]),
                  ),
                  const SizedBox(height: 18),
                  const Text('Quick tip', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  const SizedBox(height: 6),
                  const Text('Connect an enabled provider and model in AI Engine before starting your first AI conversation.',
                    style: TextStyle(color: AppColors.textSecondary, height: 1.45, fontSize: 12)),
                ])),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RoundAction extends StatelessWidget {
  const _RoundAction({required this.icon, required this.onTap});
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: const Color(0xFF19132F),
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: Color(0xFF35245D))),
    child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(14),
      child: SizedBox(width: 42, height: 42, child: Icon(icon, size: 20, color: const Color(0xFFD8C7FF)))),
  );
}

class _FeatureTile extends StatelessWidget {
  const _FeatureTile({required this.icon, required this.title, required this.detail, required this.tint, required this.glow});
  final IconData icon;
  final String title;
  final String detail;
  final Color tint;
  final Color glow;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(15),
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(21),
      color: const Color(0xFF15102B),
      border: Border.all(color: glow.withValues(alpha: .32)),
      boxShadow: [BoxShadow(color: glow.withValues(alpha: .07), blurRadius: 18)],
    ),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
      Container(width: 39, height: 39, decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(13), color: glow.withValues(alpha: .16)),
        child: Icon(icon, color: tint, size: 21)),
      const SizedBox(height: 12),
      Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
      const SizedBox(height: 4),
      Text(detail, style: const TextStyle(color: AppColors.textSecondary, fontSize: 10)),
    ]),
  );
}
