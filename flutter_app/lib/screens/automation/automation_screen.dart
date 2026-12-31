import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';

class AutomationScreen extends StatefulWidget {
  const AutomationScreen({super.key});

  @override
  State<AutomationScreen> createState() => _AutomationScreenState();
}

class _AutomationScreenState extends State<AutomationScreen> {
  final _taskCtrl = TextEditingController();
  String? _status;

  @override
  void dispose() {
    _taskCtrl.dispose();
    super.dispose();
  }

  Future<void> _addTask() async {
    final text = _taskCtrl.text.trim();
    if (text.isEmpty) return;
    await context.read<AppStateProvider>().createTask(text);
    _taskCtrl.clear();
  }

  Future<void> _createRuleDialog() async {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    String actionType = 'summarize_tasks';

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('New Automation Rule'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Rule Name')),
              const SizedBox(height: 10),
              TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Description')),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: actionType,
                decoration: const InputDecoration(labelText: 'Safe Action'),
                items: const [
                  DropdownMenuItem(value: 'summarize_tasks', child: Text('Summarize Tasks')),
                  DropdownMenuItem(value: 'notify', child: Text('Send Notification')),
                  DropdownMenuItem(value: 'health_check', child: Text('Health Check')),
                ],
                onChanged: (v) {
                  if (v != null) setDialogState(() => actionType = v);
                },
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty) return;
                try {
                  await context.read<AppStateProvider>().createAutomation(
                        name: nameCtrl.text.trim(),
                        description: descCtrl.text.trim(),
                        actionType: actionType,
                      );
                  if (ctx.mounted) Navigator.pop(ctx);
                } catch (e) {
                  if (mounted) setState(() => _status = e.toString());
                  if (ctx.mounted) Navigator.pop(ctx);
                }
              },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    return Scaffold(
      appBar: AppBar(title: const Text('Tasks & Automations')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _createRuleDialog,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New Rule'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (_status != null) ...[
            Text(_status!, style: const TextStyle(color: AppColors.error)),
            const SizedBox(height: 10),
          ],
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _taskCtrl,
                  decoration: const InputDecoration(hintText: 'Add a task...'),
                  onSubmitted: (_) => _addTask(),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(onPressed: _addTask, child: const Text('Add')),
            ],
          ),
          const SizedBox(height: 18),
          const Text('Tasks', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          const SizedBox(height: 8),
          if (app.tasks.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No tasks yet.'),
              ),
            )
          else
            ...app.tasks.map(
              (t) => Card(
                child: ListTile(
                  leading: Icon(
                    t.status == 'completed' ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                    color: t.status == 'completed' ? AppColors.success : AppColors.accent,
                  ),
                  title: Text(t.title),
                  subtitle: Text('Status: ${t.status} • Priority: ${t.priority}'),
                  trailing: t.status == 'completed'
                      ? null
                      : TextButton(
                          onPressed: () => app.completeTask(t.id),
                          child: const Text('Complete'),
                        ),
                ),
              ),
            ),
          const SizedBox(height: 22),
          const Text('Authorized Automations', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          const SizedBox(height: 4),
          Text(
            'Runs only on demand with explicit authorization (no background battery-draining daemon).',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
          if (app.automations.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No automation rules yet. Tap New Rule to create one.'),
              ),
            )
          else
            ...app.automations.map(
              (r) => Card(
                child: ListTile(
                  leading: const Icon(Icons.bolt_rounded, color: AppColors.cyan),
                  title: Text(r.name),
                  subtitle: Text('${r.actionType} • ${r.isAuthorized ? 'Authorized' : 'Needs confirmation'}'),
                  trailing: ElevatedButton(
                    onPressed: () async {
                      try {
                        await app.authorizeAndRunAutomation(r.id);
                        if (mounted) setState(() => _status = 'Executed "${r.name}".');
                      } catch (e) {
                        if (mounted) setState(() => _status = e.toString());
                      }
                    },
                    child: const Text('Run'),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
