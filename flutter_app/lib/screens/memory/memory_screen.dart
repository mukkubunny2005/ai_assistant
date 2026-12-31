import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';

class MemoryScreen extends StatelessWidget {
  const MemoryScreen({super.key});

  Future<void> _addMemoryDialog(BuildContext context) async {
    final keyCtrl = TextEditingController();
    final contentCtrl = TextEditingController();
    final categoryCtrl = TextEditingController(text: 'preference');
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Personal Memory'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: keyCtrl, decoration: const InputDecoration(labelText: 'Memory Key (e.g. language)')),
            const SizedBox(height: 10),
            TextField(controller: contentCtrl, minLines: 2, maxLines: 4, decoration: const InputDecoration(labelText: 'Remembered Fact')),
            const SizedBox(height: 10),
            TextField(controller: categoryCtrl, decoration: const InputDecoration(labelText: 'Category')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              if (keyCtrl.text.trim().isEmpty || contentCtrl.text.trim().isEmpty) return;
              await context.read<AppStateProvider>().upsertMemory(
                    key: keyCtrl.text.trim(),
                    content: contentCtrl.text.trim(),
                    category: categoryCtrl.text.trim(),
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
    return Scaffold(
      appBar: AppBar(title: const Text('Personal AI Memory')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _addMemoryDialog(context),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add Memory'),
      ),
      body: RefreshIndicator(
        onRefresh: app.refreshMemories,
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(
              'Isolated strictly to your user account. Limit: ${app.memories.length}/${app.entitlements?.maxMemories ?? 25}.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 14),
            if (app.memories.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(20),
                  child: Text('No personal memories saved yet.'),
                ),
              )
            else
              ...app.memories.map(
                (m) => Card(
                  child: ListTile(
                    leading: const Icon(Icons.psychology_rounded, color: AppColors.accent),
                    title: Text(m.memoryKey, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${m.content}\nCategory: ${m.category}'),
                    isThreeLine: true,
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline_rounded, color: AppColors.error),
                      onPressed: () => app.deleteMemory(m.id),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
