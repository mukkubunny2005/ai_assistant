import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/config/app_config.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../automation/automation_screen.dart';
import '../memory/memory_screen.dart';
import '../subscription/subscription_screen.dart';
import '../voice/voice_assistant_screen.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  Future<void> _editServerDialog(BuildContext context) async {
    final app = context.read<AppStateProvider>();
    final apiCtrl = TextEditingController(text: app.apiBaseUrl);
    final sbUrlCtrl = TextEditingController(text: app.supabaseUrl);
    final sbAnonCtrl = TextEditingController(text: app.supabaseAnonKey);

    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Server Connection'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: apiCtrl, decoration: const InputDecoration(labelText: 'FastAPI Base URL')),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  ActionChip(
                    label: const Text('PC / Web'),
                    onPressed: () => apiCtrl.text = AppConfig.localhostApiBaseUrl,
                  ),
                  ActionChip(
                    label: const Text('Emulator'),
                    onPressed: () => apiCtrl.text = AppConfig.emulatorApiBaseUrl,
                  ),
                  ActionChip(
                    label: const Text('Wi-Fi Phone'),
                    onPressed: () => apiCtrl.text = AppConfig.lanApiBaseUrl,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(controller: sbUrlCtrl, decoration: const InputDecoration(labelText: 'Supabase URL')),
              const SizedBox(height: 10),
              TextField(controller: sbAnonCtrl, decoration: const InputDecoration(labelText: 'Supabase Public Anon Key')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await app.saveServerConfig(
                newApiBaseUrl: apiCtrl.text,
                newSupabaseUrl: sbUrlCtrl.text,
                newSupabaseAnonKey: sbAnonCtrl.text,
              );
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text('Settings & Account', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        Card(
          child: ListTile(
            leading: const CircleAvatar(
              backgroundColor: AppColors.primary,
              child: Icon(Icons.person_rounded, color: Colors.white),
            ),
            title: Text(app.session?.fullName ?? 'Account'),
            subtitle: Text('${app.session?.email ?? ''}\nPlan: ${app.entitlements?.planName ?? 'Free'}'),
            isThreeLine: true,
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.dark_mode_rounded, color: AppColors.accent),
                title: const Text('Dark Mode (Neon Purple)'),
                value: app.themeMode == ThemeMode.dark,
                onChanged: (dark) => app.setThemeMode(dark ? ThemeMode.dark : ThemeMode.light),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.translate_rounded, color: AppColors.accent),
                title: const Text('Voice & Assistant Language'),
                subtitle: Text(app.preferredLocale),
                trailing: DropdownButton<String>(
                  value: app.preferredLocale,
                  underline: const SizedBox.shrink(),
                  items: const [
                    DropdownMenuItem(value: 'en-US', child: Text('English')),
                    DropdownMenuItem(value: 'te-IN', child: Text('Telugu (తెలుగు)')),
                    DropdownMenuItem(value: 'hi-IN', child: Text('Hindi')),
                  ],
                  onChanged: (val) {
                    if (val != null) app.setPreferredLocale(val);
                  },
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.workspace_premium_rounded, color: AppColors.accent),
                title: const Text('Subscription & Feature Permissions'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.psychology_rounded, color: AppColors.accent),
                title: const Text('Personal AI Memory'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MemoryScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.bolt_rounded, color: AppColors.accent),
                title: const Text('AI Automations & Tasks'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AutomationScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.mic_rounded, color: AppColors.accent),
                title: const Text('Voice Assistant'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const VoiceAssistantScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.settings_ethernet_rounded, color: AppColors.cyan),
                title: const Text('Backend & Supabase Connection'),
                subtitle: Text(app.apiBaseUrl),
                onTap: () => _editServerDialog(context),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            foregroundColor: AppColors.error,
            side: const BorderSide(color: AppColors.error),
            padding: const EdgeInsets.symmetric(vertical: 14),
          ),
          onPressed: () => app.logout(),
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sign Out'),
        ),
      ],
    );
  }
}
