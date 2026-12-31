import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../memory/memory_screen.dart';
import '../subscription/subscription_screen.dart';
import '../voice/voice_assistant_screen.dart';

/// Complete Profile, Privacy, Notifications, Sessions & Support Hub (Screens 82–101).
class ProfileHubScreen extends StatelessWidget {
  const ProfileHubScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
      children: [
        const Text('Profile & Vault', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: -0.3)),
        const SizedBox(height: 14),
        Card(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
            side: BorderSide(color: AppColors.champagne.withValues(alpha: 0.36)),
          ),
          child: ListTile(
            contentPadding: const EdgeInsets.all(14),
            leading: Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: AppColors.brandGradient,
                border: Border.all(color: AppColors.champagne.withValues(alpha: 0.55)),
              ),
              child: const Icon(Icons.person_rounded, color: Colors.white),
            ),
            title: Text(app.session?.fullName ?? 'Account', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            subtitle: Text('${app.session?.email ?? ''}\nPlan: ${app.entitlements?.planName ?? 'Free'}'),
            isThreeLine: true,
            trailing: IconButton(
              tooltip: 'Edit Profile',
              icon: const Icon(Icons.edit_rounded, color: AppColors.champagne),
              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const EditProfileScreen())),
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Column(
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.dark_mode_rounded, color: AppColors.champagne),
                title: const Text('Obsidian Dark Mode'),
                value: app.themeMode == ThemeMode.dark,
                onChanged: (dark) => app.setThemeMode(dark ? ThemeMode.dark : ThemeMode.light),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.translate_rounded, color: AppColors.accent),
                title: const Text('App & Voice Language'),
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
                title: const Text('Subscription, Invoices & Refunds'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.notifications_rounded, color: AppColors.accent),
                title: const Text('Notifications & Preferences'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsCenterScreen())),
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
                leading: const Icon(Icons.mic_rounded, color: AppColors.accent),
                title: const Text('Voice Assistant Settings'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const VoiceAssistantScreen())),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.security_rounded, color: AppColors.accent),
                title: const Text('Account Security & Sessions'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SessionsSecurityScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.privacy_tip_rounded, color: AppColors.accent),
                title: const Text('Privacy Dashboard, Export & Deletion'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PrivacyDashboardScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.support_agent_rounded, color: AppColors.accent),
                title: const Text('Help, FAQ & Support Tickets'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SupportCenterScreen())),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.info_outline_rounded, color: AppColors.info),
                title: const Text('About & Licences'),
                subtitle: const Text('AI Controller v1.0.0 — Privacy-First Personal AI'),
                onTap: () => showAboutDialog(
                  context: context,
                  applicationName: 'AI Controller',
                  applicationVersion: '1.0.0',
                  children: const [Text('Privacy-first personal AI assistant with local consent-based agents.')],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(foregroundColor: AppColors.error, side: const BorderSide(color: AppColors.error)),
          onPressed: () async {
            final ok = await showNeonConfirmDialog(
              context,
              title: 'Sign Out?',
              message: 'Revokes your current session and clears cached sensitive tokens on this device.',
              confirmLabel: 'Sign Out',
              destructive: true,
            );
            if (ok && context.mounted) {
              await app.logout();
            }
          },
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sign Out'),
        ),
      ],
    );
  }
}

/// Screen 87: Edit Profile.
class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  late TextEditingController _nameCtrl;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController(text: context.read<AppStateProvider>().session?.fullName ?? '');
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Edit Profile')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _saving
                    ? null
                      : () async {
                        setState(() => _saving = true);
                        final app = context.read<AppStateProvider>();
                        final messenger = ScaffoldMessenger.of(context);
                        final navigator = Navigator.of(context);
                        await app.apiClient.patch('/me', {'full_name': _nameCtrl.text.trim()}, token: app.accessToken);
                        if (!mounted) return;
                        messenger.showSnackBar(const SnackBar(content: Text('Profile updated.')));
                        navigator.pop();
                      },
                child: const Text('Save Changes'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Screens 82–85: Notifications Inbox, Details, Preferences & Push Explanation.
class NotificationsCenterScreen extends StatefulWidget {
  const NotificationsCenterScreen({super.key});

  @override
  State<NotificationsCenterScreen> createState() => _NotificationsCenterScreenState();
}

class _NotificationsCenterScreenState extends State<NotificationsCenterScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _billing = true;
  bool _product = true;
  bool _promo = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final list = await app.apiClient.get('/notifications', token: app.accessToken);
      final prefs = await app.apiClient.get('/notification-preferences', token: app.accessToken) as Map<String, dynamic>;
      _items = (list as List<dynamic>).whereType<Map<String, dynamic>>().toList();
      _billing = prefs['billing_enabled'] == true;
      _product = prefs['product_enabled'] == true;
      _promo = prefs['promotional_enabled'] == true;
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _savePrefs() async {
    final app = context.read<AppStateProvider>();
    await app.apiClient.patch(
      '/notification-preferences',
      {'essential_enabled': true, 'billing_enabled': _billing, 'product_enabled': _product, 'promotional_enabled': _promo},
      token: app.accessToken,
    );
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Preferences updated.')));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                Card(
                  child: Column(
                    children: [
                      const SwitchListTile(value: true, onChanged: null, title: Text('Essential Security & Service'), subtitle: Text('Always enabled')),
                      SwitchListTile(value: _billing, onChanged: (v) { setState(() => _billing = v); _savePrefs(); }, title: const Text('Billing & Receipts')),
                      SwitchListTile(value: _product, onChanged: (v) { setState(() => _product = v); _savePrefs(); }, title: const Text('Product Updates')),
                      SwitchListTile(value: _promo, onChanged: (v) { setState(() => _promo = v); _savePrefs(); }, title: const Text('Optional Promotional Notices')),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () => openAppSettings(),
                  icon: const Icon(Icons.notifications_active_outlined),
                  label: const Text('Android Push Permission Settings'),
                ),
                const SizedBox(height: 16),
                if (_items.isEmpty)
                  const NeonEmptyState(title: 'Inbox is clear', message: 'Service and billing notices appear here.')
                else
                  for (final n in _items)
                    Card(
                      child: ListTile(
                        leading: const Icon(Icons.notifications_rounded, color: AppColors.accent),
                        title: Text(n['title']?.toString() ?? 'Notice'),
                        subtitle: Text(n['message']?.toString() ?? ''),
                      ),
                    ),
              ],
            ),
    );
  }
}

/// Screens 88–90: Account Security & Active Sessions.
class SessionsSecurityScreen extends StatefulWidget {
  const SessionsSecurityScreen({super.key});

  @override
  State<SessionsSecurityScreen> createState() => _SessionsSecurityScreenState();
}

class _SessionsSecurityScreenState extends State<SessionsSecurityScreen> {
  List<Map<String, dynamic>> _sessions = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final raw = await app.apiClient.get('/auth/sessions', token: app.accessToken);
      _sessions = (raw as List<dynamic>).whereType<Map<String, dynamic>>().toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Security & Sessions')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                if (_sessions.isEmpty)
                  const NeonEmptyState(title: 'No tracked sessions', message: 'Active sign-ins appear here for revocation control.')
                else
                  for (final s in _sessions)
                    Card(
                      child: ListTile(
                        leading: const Icon(Icons.devices_rounded, color: AppColors.accent),
                        title: Text(s['device_label']?.toString() ?? 'Session'),
                        subtitle: Text('${s['platform']} • ${s['last_seen_at']}'),
                        trailing: TextButton(
                          onPressed: () async {
                            await context.read<AppStateProvider>().apiClient.delete('/auth/sessions/${s['id']}', token: context.read<AppStateProvider>().accessToken);
                            _load();
                          },
                          child: const Text('Revoke'),
                        ),
                      ),
                    ),
              ],
            ),
    );
  }
}

/// Screens 91, 94, 100–101: Privacy Dashboard, Export My Data & Delete Account.
class PrivacyDashboardScreen extends StatelessWidget {
  const PrivacyDashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppStateProvider>();
    return Scaffold(
      appBar: AppBar(title: const Text('Privacy Dashboard')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Card(
            child: ListTile(
              leading: Icon(Icons.verified_user_rounded, color: AppColors.success),
              title: Text('Strict Admin Isolation Active'),
              subtitle: Text('Admin cannot access your chats, files, filenames, memories, OTPs, or device screens.'),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.download_rounded, color: AppColors.accent),
                  title: const Text('Export My Data'),
                  subtitle: const Text('Request a downloadable copy of your account data'),
                  onTap: () async {
                    await app.apiClient.post('/data-export-requests', {}, token: app.accessToken);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Data export request recorded.')));
                    }
                  },
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.delete_forever_rounded, color: AppColors.error),
                  title: const Text('Delete Account'),
                  subtitle: const Text('Permanent request — requires confirmation'),
                  onTap: () async {
                    final ok = await showNeonConfirmDialog(
                      context,
                      title: 'Request Account Deletion?',
                      message: 'This creates a permanent account deletion request. Core data will be purged after verification.',
                      confirmLabel: 'Request Deletion',
                      destructive: true,
                    );
                    if (ok && context.mounted) {
                      await app.apiClient.post('/account-deletion-requests', {}, token: app.accessToken);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Account deletion request submitted.')));
                      }
                    }
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Screens 95–98: Help, Searchable FAQ & Support Tickets.
class SupportCenterScreen extends StatefulWidget {
  const SupportCenterScreen({super.key});

  @override
  State<SupportCenterScreen> createState() => _SupportCenterScreenState();
}

class _SupportCenterScreenState extends State<SupportCenterScreen> {
  final _subjCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  List<Map<String, dynamic>> _faqs = [];
  List<Map<String, dynamic>> _tickets = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _subjCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final f = await app.apiClient.get('/faq');
      final t = await app.apiClient.get('/support/tickets', token: app.accessToken);
      _faqs = (f as List<dynamic>).whereType<Map<String, dynamic>>().toList();
      _tickets = (t as List<dynamic>).whereType<Map<String, dynamic>>().toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _submitTicket() async {
    if (_subjCtrl.text.trim().length < 3 || _descCtrl.text.trim().length < 5) return;
    final app = context.read<AppStateProvider>();
    await app.apiClient.post(
      '/support/tickets',
      {'category': 'general', 'subject': _subjCtrl.text.trim(), 'description': _descCtrl.text.trim()},
      token: app.accessToken,
    );
    _subjCtrl.clear();
    _descCtrl.clear();
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Support ticket submitted.')));
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Help & Support')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                const Text('Create Support Ticket', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                TextField(controller: _subjCtrl, decoration: const InputDecoration(labelText: 'Subject')),
                const SizedBox(height: 10),
                TextField(controller: _descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Describe the issue')),
                const SizedBox(height: 10),
                ElevatedButton(onPressed: _submitTicket, child: const Text('Submit Ticket')),
                const SizedBox(height: 20),
                const Text('My Tickets', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                if (_tickets.isEmpty)
                  const Text('No tickets submitted yet.')
                else
                  for (final t in _tickets)
                    Card(child: ListTile(title: Text(t['subject']?.toString() ?? ''), subtitle: Text('${t['ticket_number']} • ${t['status']}'))),
                const SizedBox(height: 20),
                const Text('FAQ & Troubleshooting', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                for (final faq in _faqs)
                  Card(
                    child: ExpansionTile(
                      title: Text(faq['title']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                      children: [Padding(padding: const EdgeInsets.all(14), child: Text(faq['content_markdown']?.toString() ?? ''))],
                    ),
                  ),
              ],
            ),
    );
  }
}
