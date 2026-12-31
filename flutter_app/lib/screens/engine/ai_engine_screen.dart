import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/config/app_config.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Primary Destination 5: AI Engine — real backend providers, models & API endpoint config.
/// Provider secret API keys are NEVER stored or displayed on the mobile device.
class AiEngineScreen extends StatelessWidget {
  const AiEngineScreen({super.key});

  Future<void> _openApiConfigDialog(BuildContext context) async {
    await showDialog<void>(
      context: context,
      builder: (_) => const _EngineServerDialog(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final theme = Theme.of(context);
    final availableModels = app.availableModelsForPlan;

    return RefreshIndicator(
      color: AppColors.primary,
      onRefresh: app.hydrateWorkspace,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('AI Engine', style: theme.textTheme.headlineSmall),
                    Text(
                      'Providers, active models & API connection',
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Refresh Engine',
                onPressed: app.hydrateWorkspace,
                icon: const Icon(Icons.refresh_rounded, color: AppColors.accent),
              ),
            ],
          ),
          const SizedBox(height: 16),
          LuxuryGlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      app.backendOnline ? Icons.cloud_done_rounded : Icons.cloud_off_rounded,
                      color: app.backendOnline ? AppColors.success : AppColors.warning,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('API Endpoint', style: TextStyle(fontWeight: FontWeight.w800)),
                          Text(app.apiBaseUrl, style: theme.textTheme.bodySmall),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () => _openApiConfigDialog(context),
                      child: const Text('Configure'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'Provider API keys remain encrypted on the backend and are never stored on this device.',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Text(
            'Configured Providers (${app.providers.length})',
            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          if (app.providers.isEmpty)
            const LuxuryGlassCard(
              child: Text('No global AI providers configured yet by the Super Admin.'),
            )
          else
            ...app.providers.map(
              (p) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: LuxuryGlassCard(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  child: Row(
                    children: [
                      const Icon(Icons.hub_outlined, color: AppColors.accent),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(p.displayName, style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text(
                              '${p.providerType.toUpperCase()} • ${p.connectionStatus}',
                              style: theme.textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      LuxuryBadge(
                        label: p.isEnabled ? 'Enabled' : 'Disabled',
                        color: p.isEnabled ? AppColors.success : AppColors.warning,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          const SizedBox(height: 18),
          Text(
            'Available Models (${availableModels.length})',
            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          if (availableModels.isEmpty)
            const LuxuryGlassCard(
              child: Text('No enabled models assigned to your current plan yet.'),
            )
          else
            ...availableModels.map(
              (m) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: LuxuryGlassCard(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  child: Row(
                    children: [
                      const Icon(Icons.memory_rounded, color: Color(0xFF3B82F6)),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(m.displayName, style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text(
                              m.modelIdentifier,
                              style: theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace'),
                            ),
                          ],
                        ),
                      ),
                      LuxuryBadge(
                        label: m.isDefault ? 'Default' : 'Active',
                        color: m.isDefault ? AppColors.champagne : const Color(0xFF3B82F6),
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
}

class _EngineServerDialog extends StatefulWidget {
  const _EngineServerDialog();

  @override
  State<_EngineServerDialog> createState() => _EngineServerDialogState();
}

class _EngineServerDialogState extends State<_EngineServerDialog> {
  late final TextEditingController _apiCtrl;
  late final TextEditingController _sbUrlCtrl;
  late final TextEditingController _sbAnonCtrl;

  @override
  void initState() {
    super.initState();
    final app = context.read<AppStateProvider>();
    _apiCtrl = TextEditingController(text: app.apiBaseUrl);
    _sbUrlCtrl = TextEditingController(text: app.supabaseUrl);
    _sbAnonCtrl = TextEditingController(text: app.supabaseAnonKey);
  }

  @override
  void dispose() {
    _apiCtrl.dispose();
    _sbUrlCtrl.dispose();
    _sbAnonCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppStateProvider>();
    return AlertDialog(
      title: const Text('API Connection'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(controller: _apiCtrl, decoration: const InputDecoration(labelText: 'FastAPI Base URL')),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                ActionChip(label: const Text('USB / PC'), onPressed: () => _apiCtrl.text = AppConfig.localhostApiBaseUrl),
                ActionChip(label: const Text('Emulator'), onPressed: () => _apiCtrl.text = AppConfig.emulatorApiBaseUrl),
                ActionChip(label: const Text('Wi-Fi Phone'), onPressed: () => _apiCtrl.text = AppConfig.lanApiBaseUrl),
              ],
            ),
            const SizedBox(height: 10),
            TextField(controller: _sbUrlCtrl, decoration: const InputDecoration(labelText: 'Supabase URL')),
            const SizedBox(height: 10),
            TextField(controller: _sbAnonCtrl, decoration: const InputDecoration(labelText: 'Supabase Public Anon Key')),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ElevatedButton(
          onPressed: () async {
            await app.saveServerConfig(
              newApiBaseUrl: _apiCtrl.text,
              newSupabaseUrl: _sbUrlCtrl.text,
              newSupabaseAnonKey: _sbAnonCtrl.text,
            );
            if (context.mounted) Navigator.pop(context);
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}
