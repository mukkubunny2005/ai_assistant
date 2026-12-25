import 'package:material_ui/material_ui.dart';

import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/glass_container.dart';
import '../../data/assistant_repository.dart';

class EngineScreen extends StatefulWidget {
  const EngineScreen({super.key});

  @override
  State<EngineScreen> createState() => _EngineScreenState();
}

class _EngineScreenState extends State<EngineScreen> {
  final _repo = AssistantRepository();
  bool _loading = true;
  String? _error;
  List<dynamic> _providers = [];
  List<dynamic> _models = [];
  List<dynamic> _credentials = [];

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final values = await Future.wait([_repo.providers(), _repo.models(), _repo.credentials()]);
      if (!mounted) return;
      setState(() {
        _providers = values[0]; _models = values[1]; _credentials = values[2];
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Engine', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded))],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(18), children: [
          const Text('Your connected intelligence', style: TextStyle(fontSize: 23, fontWeight: FontWeight.w800)),
          const SizedBox(height: 7),
          const Text('Providers, model access and credential status from your backend.',
            style: TextStyle(color: AppColors.textSecondary)),
          const SizedBox(height: 20),
          Row(children: [
            Expanded(child: _Metric(label: 'Providers', value: _providers.length.toString(), icon: Icons.hub_outlined)),
            const SizedBox(width: 10),
            Expanded(child: _Metric(label: 'Models', value: _models.length.toString(), icon: Icons.memory_rounded)),
            const SizedBox(width: 10),
            Expanded(child: _Metric(label: 'Keys', value: _credentials.length.toString(), icon: Icons.key_rounded)),
          ]),
          const SizedBox(height: 24),
          if (_loading) const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
          if (_error != null) GlassContainer(child: Text(_error!, style: const TextStyle(color: Color(0xFFFFB86B)))),
          const Text('Providers', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          if (!_loading && _providers.isEmpty && _error == null)
            const _EmptyState(text: 'No providers are connected to this account yet.'),
          ..._providers.map((item) {
            final p = item is Map ? item : const {};
            return _DataTile(
              icon: Icons.hub_rounded,
              title: p['display_name']?.toString() ?? 'AI Provider',
              subtitle: '${p['provider_type'] ?? 'provider'} • ${p['connection_status'] ?? 'unknown'}',
              status: p['is_enabled'] == true ? 'Enabled' : 'Disabled',
            );
          }),
          const SizedBox(height: 20),
          const Text('Models', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          if (!_loading && _models.isEmpty && _error == null)
            const _EmptyState(text: 'No models are available yet. Add a provider and configure a model in the control center.'),
          ..._models.map((item) {
            final m = item is Map ? item : const {};
            return _DataTile(
              icon: Icons.memory_rounded,
              title: m['display_name']?.toString() ?? m['model_identifier']?.toString() ?? 'AI Model',
              subtitle: '${m['model_identifier'] ?? ''} • ${m['source'] ?? 'model'}',
              status: m['is_enabled'] == true ? 'Enabled' : 'Disabled',
            );
          }),
          const SizedBox(height: 20),
          const Text('API credentials', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          if (!_loading && _credentials.isEmpty && _error == null)
            const _EmptyState(text: 'No API credentials found. Secret values are never returned to the app.'),
          ..._credentials.map((item) {
            final c = item is Map ? item : const {};
            return _DataTile(
              icon: Icons.key_rounded,
              title: c['label']?.toString() ?? 'API credential',
              subtitle: '${c['key_prefix'] ?? ''}••••${c['key_last4'] ?? ''}',
              status: c['validation_status']?.toString() ?? 'Unknown',
            );
          }),
        ]),
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric({required this.label, required this.value, required this.icon});
  final String label, value; final IconData icon;
  @override
  Widget build(BuildContext context) => GlassContainer(
    padding: const EdgeInsets.symmetric(vertical: 15, horizontal: 10),
    child: Column(children: [
      Icon(icon, color: AppColors.accent),
      const SizedBox(height: 9),
      Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
      Text(label, style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
    ]),
  );
}

class _DataTile extends StatelessWidget {
  const _DataTile({required this.icon, required this.title, required this.subtitle, required this.status});
  final IconData icon; final String title, subtitle, status;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 9),
    child: GlassContainer(
      padding: const EdgeInsets.all(14),
      child: Row(children: [
        Container(width: 42, height: 42, decoration: BoxDecoration(
          color: AppColors.primary.withValues(alpha: .18), borderRadius: BorderRadius.circular(13)),
          child: Icon(icon, color: AppColors.accent)),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 3),
          Text(subtitle, style: const TextStyle(color: AppColors.textSecondary, fontSize: 11)),
        ])),
        Text(status, style: const TextStyle(color: AppColors.accent, fontSize: 11, fontWeight: FontWeight.w700)),
      ]),
    ),
  );
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: GlassContainer(child: Text(text, style: const TextStyle(color: AppColors.textSecondary))),
  );
}
