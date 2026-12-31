import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../../core/widgets/luxury_widgets.dart';
import '../controller/phone_controller_screen.dart';
import '../subscription/subscription_screen.dart';

/// Agents Hub (Screens 50–63): Catalogue, Details, Consent Explanation,
/// OS Permission Handoff, Activation Confirmation, Running/Stop, History,
/// Permission Revoke, Plan Expired State & Battery-Aware Agent Settings.
class AgentsHubScreen extends StatefulWidget {
  const AgentsHubScreen({super.key});

  @override
  State<AgentsHubScreen> createState() => _AgentsHubScreenState();
}

class _AgentsHubScreenState extends State<AgentsHubScreen> {
  List<Map<String, dynamic>> _agents = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final raw = await app.apiClient.get('/agents', token: app.accessToken);
      if (mounted) {
        setState(() {
          _agents = (raw as List<dynamic>).whereType<Map<String, dynamic>>().toList();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final canControl = app.entitlements?.canUsePhoneControl ?? false;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
        children: [
          const NeonHeroBanner(
            imageAsset: 'assets/images/luxury_agents_hero.jpg',
            badge: 'On-Device Agents',
            title: 'Consent-Based Local Agents',
            subtitle: 'Dormant when idle, explicit permissions, instant stop control.',
            height: 186,
          ),
          if (!canControl) ...[
            const SizedBox(height: 14),
            Card(
              color: AppColors.warning.withValues(alpha: 0.14),
              child: ListTile(
                leading: const Icon(Icons.lock_clock_rounded, color: AppColors.warning),
                title: const Text('Plan Restricted / Control Paused'),
                subtitle: const Text(
                  'Normal AI Chat remains available. Upgrade to Pro or Premium to run device-control agents.',
                ),
                trailing: TextButton(
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionScreen())),
                  child: const Text('Plans'),
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: LuxuryGradientButton(
                  label: 'Device Controller',
                  icon: Icons.smartphone_rounded,
                  gold: true,
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PhoneControllerScreen())),
                ),
              ),
              const SizedBox(width: 10),
              IconButton.filledTonal(
                tooltip: 'Agent History',
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AgentHistoryScreen())),
                icon: const Icon(Icons.history_rounded),
              ),
              const SizedBox(width: 6),
              IconButton.filledTonal(
                tooltip: 'Agent Settings',
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AgentSettingsScreen())),
                icon: const Icon(Icons.tune_rounded),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (_loading)
            const NeonSkeletonList(count: 3)
          else if (_error != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    Text(_error!, style: const TextStyle(color: AppColors.error)),
                    const SizedBox(height: 8),
                    ElevatedButton(onPressed: _load, child: const Text('Retry')),
                  ],
                ),
              ),
            )
          else if (_agents.isEmpty)
            const NeonEmptyState(
              title: 'No agents configured',
              message: 'Agents published by the Super Admin will appear here.',
            )
          else
            for (final agent in _agents) ...[
              Card(
                child: ListTile(
                  contentPadding: const EdgeInsets.all(14),
                  leading: CircleAvatar(
                    backgroundColor: (agent['plan_allowed'] == true ? AppColors.primary : Colors.grey).withValues(alpha: 0.2),
                    child: Icon(
                      agent['consent_granted'] == true ? Icons.verified_user_rounded : Icons.smart_toy_rounded,
                      color: agent['plan_allowed'] == true ? AppColors.accent : Colors.grey,
                    ),
                  ),
                  title: Text(agent['name']?.toString() ?? 'Agent', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(agent['description']?.toString() ?? ''),
                  ),
                  trailing: Chip(
                    label: Text((agent['min_plan_slug']?.toString() ?? 'pro').toUpperCase(), style: const TextStyle(fontSize: 10)),
                  ),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => AgentDetailScreen(agent: agent, onUpdated: _load)),
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
        ],
      ),
    );
  }
}

/// Screens 51–58, 60–61: Agent Details, Consent, Permission Handoff, Confirm, Progress & Stop.
class AgentDetailScreen extends StatefulWidget {
  final Map<String, dynamic> agent;
  final VoidCallback onUpdated;

  const AgentDetailScreen({super.key, required this.agent, required this.onUpdated});

  @override
  State<AgentDetailScreen> createState() => _AgentDetailScreenState();
}

class _AgentDetailScreenState extends State<AgentDetailScreen> {
  String? _activeTaskId;
  String _statusMessage = 'Dormant — zero background polling active.';
  bool _running = false;

  Future<void> _grantConsentAndRun() async {
    final app = context.read<AppStateProvider>();
    final confirmed = await showNeonConfirmDialog(
      context,
      title: 'Confirm Agent Activation',
      message: 'Scope: ${widget.agent['purpose']}\n\n'
          'No SMS, OTP, PIN, call logs, or private messages are ever accessed. '
          'You can stop this task immediately at any time.',
      confirmLabel: 'Consent & Activate',
    );
    if (!confirmed || !mounted) return;

    setState(() => _running = true);
    try {
      await app.apiClient.post(
        '/agents/${widget.agent['id']}/consents',
        {
          'scope_summary': widget.agent['purpose']?.toString() ?? 'Explicit user activation',
          'granted': true,
        },
        token: app.accessToken,
      );
      final task = await app.apiClient.post(
        '/agents/tasks',
        {
          'agent_id': widget.agent['id'],
          'action_category': (widget.agent['slug']?.toString() ?? 'local_task'),
          'confirmed': true,
        },
        token: app.accessToken,
      );
      setState(() {
        _activeTaskId = (task as Map<String, dynamic>)['id']?.toString();
        _statusMessage = 'Agent running locally (confirmed by user). Tap Stop to halt & release resources.';
      });
      widget.onUpdated();
    } catch (e) {
      setState(() {
        _running = false;
        _statusMessage = 'Blocked: $e';
      });
    }
  }

  Future<void> _stopTask() async {
    final confirm = await showNeonConfirmDialog(
      context,
      title: 'Stop Running Agent?',
      message: 'Immediately stops the active task and releases local device resources.',
      confirmLabel: 'Stop & Release',
      destructive: true,
    );
    if (!confirm || !mounted) return;
    final app = context.read<AppStateProvider>();
    if (_activeTaskId != null) {
      try {
        await app.apiClient.post('/agents/tasks/$_activeTaskId/stop', {}, token: app.accessToken);
      } catch (_) {}
    }
    setState(() {
      _running = false;
      _activeTaskId = null;
      _statusMessage = 'Stopped and resources released.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final perms = (widget.agent['required_permissions'] as List<dynamic>? ?? []).map((e) => e.toString()).toList();
    final allowed = widget.agent['plan_allowed'] == true;
    return Scaffold(
      appBar: AppBar(title: Text(widget.agent['name']?.toString() ?? 'Agent Details')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Purpose & Exact Scope', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(widget.agent['purpose']?.toString() ?? ''),
                  const SizedBox(height: 12),
                  const Text('Required Android Permissions', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, children: perms.map((p) => Chip(label: Text(p))).toList()),
                  const SizedBox(height: 12),
                  const Text('Stop Behavior', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text(widget.agent['stop_behavior']?.toString() ?? ''),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            color: (_running ? AppColors.success : AppColors.primary).withValues(alpha: 0.14),
            child: ListTile(
              leading: Icon(_running ? Icons.play_circle_fill_rounded : Icons.pause_circle_outline_rounded, color: _running ? AppColors.success : AppColors.accent),
              title: Text(_running ? 'Agent Active' : 'Agent Dormant'),
              subtitle: Text(_statusMessage),
            ),
          ),
          const SizedBox(height: 16),
          if (!allowed)
            SystemStateScreen.planRestricted(
              requiredPlan: (widget.agent['min_plan_slug']?.toString() ?? 'Pro').toUpperCase(),
              onUpgrade: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionScreen())),
            )
          else if (_running)
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: AppColors.error),
              onPressed: _stopTask,
              icon: const Icon(Icons.stop_circle_rounded),
              label: const Text('Stop & Release Resources'),
            )
          else ...[
            ElevatedButton.icon(
              onPressed: _grantConsentAndRun,
              icon: const Icon(Icons.verified_user_rounded),
              label: const Text('Review Consent & Activate'),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => openAppSettings(),
              icon: const Icon(Icons.settings_applications_rounded),
              label: const Text('Manage OS Permissions'),
            ),
          ],
        ],
      ),
    );
  }
}

/// Screen 59: Agent Activity History (safe summaries only).
class AgentHistoryScreen extends StatefulWidget {
  const AgentHistoryScreen({super.key});

  @override
  State<AgentHistoryScreen> createState() => _AgentHistoryScreenState();
}

class _AgentHistoryScreenState extends State<AgentHistoryScreen> {
  List<Map<String, dynamic>> _tasks = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final raw = await app.apiClient.get('/agents/tasks', token: app.accessToken);
      setState(() => _tasks = (raw as List<dynamic>).whereType<Map<String, dynamic>>().toList());
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Agent Activity History')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : _tasks.isEmpty
              ? const NeonEmptyState(
                  title: 'No agent runs yet',
                  message: 'Safe task lifecycle summaries appear here — never message or screen contents.',
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(20),
                  itemCount: _tasks.length,
                  itemBuilder: (_, i) {
                    final t = _tasks[i];
                    return Card(
                      child: ListTile(
                        leading: const Icon(Icons.check_circle_outline_rounded, color: AppColors.accent),
                        title: Text(t['action_category']?.toString() ?? 'Action'),
                        subtitle: Text('Status: ${t['status']} • ${t['created_at']}'),
                      ),
                    );
                  },
                ),
    );
  }
}

/// Screen 63: Battery-Aware Agent Settings.
class AgentSettingsScreen extends StatefulWidget {
  const AgentSettingsScreen({super.key});

  @override
  State<AgentSettingsScreen> createState() => _AgentSettingsScreenState();
}

class _AgentSettingsScreenState extends State<AgentSettingsScreen> {
  bool _batteryAware = true;
  int _timeout = 120;
  bool _notifyDone = true;
  bool _notifyConfirm = true;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppStateProvider>();
    try {
      final res = await app.apiClient.get('/agents/preferences', token: app.accessToken) as Map<String, dynamic>;
      _batteryAware = res['battery_aware_mode'] == true;
      _timeout = (res['max_task_timeout_seconds'] as num?)?.toInt() ?? 120;
      _notifyDone = res['notify_on_complete'] == true;
      _notifyConfirm = res['notify_on_confirmation'] == true;
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _save() async {
    final app = context.read<AppStateProvider>();
    await app.apiClient.patch(
      '/agents/preferences',
      {
        'battery_aware_mode': _batteryAware,
        'max_task_timeout_seconds': _timeout,
        'notify_on_complete': _notifyDone,
        'notify_on_confirmation': _notifyConfirm,
      },
      token: app.accessToken,
    );
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Agent preferences saved.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Agent Settings')),
      body: _loading
          ? const Padding(padding: EdgeInsets.all(20), child: NeonSkeletonList())
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                SwitchListTile(
                  value: _batteryAware,
                  onChanged: (v) => setState(() => _batteryAware = v),
                  title: const Text('Battery-Aware Dormant Mode'),
                  subtitle: const Text('Release resources immediately after every task finishes.'),
                ),
                SwitchListTile(
                  value: _notifyConfirm,
                  onChanged: (v) => setState(() => _notifyConfirm = v),
                  title: const Text('Notify on Confirmation Required'),
                ),
                SwitchListTile(
                  value: _notifyDone,
                  onChanged: (v) => setState(() => _notifyDone = v),
                  title: const Text('Notify on Task Completion'),
                ),
                ListTile(
                  title: const Text('Task Timeout (seconds)'),
                  subtitle: Text('$_timeout s'),
                  trailing: DropdownButton<int>(
                    value: _timeout,
                    items: const [
                      DropdownMenuItem(value: 30, child: Text('30 s')),
                      DropdownMenuItem(value: 60, child: Text('60 s')),
                      DropdownMenuItem(value: 120, child: Text('120 s')),
                      DropdownMenuItem(value: 300, child: Text('300 s')),
                    ],
                    onChanged: (v) => setState(() => _timeout = v ?? 120),
                  ),
                ),
                const SizedBox(height: 16),
                ElevatedButton(onPressed: _save, child: const Text('Save Preferences')),
              ],
            ),
    );
  }
}
