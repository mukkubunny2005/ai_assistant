import 'package:material_ui/material_ui.dart';

import '../../core/auth/auth_session.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/glass_container.dart';
import '../auth/login_screen.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Settings', style: TextStyle(fontWeight: FontWeight.w800))),
    body: ListView(padding: const EdgeInsets.all(18), children: [
      GlassContainer(child: Row(children: [
        const CircleAvatar(radius: 25, backgroundColor: AppColors.primary,
          child: Icon(Icons.person_rounded, color: Colors.white)),
        const SizedBox(width: 13),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Signed in account', style: TextStyle(fontWeight: FontWeight.w700)),
          Text(AuthSession.instance.userEmail ?? 'Account email',
            style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
        ])),
      ])),
      const SizedBox(height: 18),
      _SettingTile(icon: Icons.shield_outlined, title: 'Privacy & security',
        subtitle: 'API credentials remain on the backend.'),
      _SettingTile(icon: Icons.workspace_premium_outlined, title: 'Subscription',
        subtitle: 'Plan and entitlement information is managed by the backend.'),
      _SettingTile(icon: Icons.memory_outlined, title: 'Personal memory',
        subtitle: 'Memory data is isolated to your account.'),
      const SizedBox(height: 18),
      OutlinedButton.icon(
        onPressed: () async {
          await AuthSession.instance.clear();
          if (!context.mounted) return;
          Navigator.of(context).pushAndRemoveUntil(
            MaterialPageRoute(builder: (_) => const LoginScreen()),
            (route) => false,
          );
        },
        icon: const Icon(Icons.logout_rounded),
        label: const Text('Sign out'),
        style: OutlinedButton.styleFrom(
          foregroundColor: const Color(0xFFFF9AA8),
          side: const BorderSide(color: Color(0x66FF9AA8)),
          padding: const EdgeInsets.symmetric(vertical: 15),
        ),
      ),
    ]),
  );
}

class _SettingTile extends StatelessWidget {
  const _SettingTile({required this.icon, required this.title, required this.subtitle});
  final IconData icon; final String title, subtitle;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: GlassContainer(child: Row(children: [
      Icon(icon, color: AppColors.accent),
      const SizedBox(width: 13),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(subtitle, style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
      ])),
      const Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
    ])),
  );
}
