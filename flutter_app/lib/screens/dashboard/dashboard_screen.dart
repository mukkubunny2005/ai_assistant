import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/navigation/app_navigation.dart';
import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Primary Destination 1: Dashboard — live overview and AI activity from real app state.
class DashboardScreen extends StatelessWidget {
  final ValueChanged<AppDestination> onNavigate;

  const DashboardScreen({super.key, required this.onNavigate});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final theme = Theme.of(context);
    final ent = app.entitlements;
    final completedTasks = app.tasks.where((t) => t.status == 'completed').length;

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
                    Text('Dashboard', style: theme.textTheme.headlineSmall),
                    const SizedBox(height: 2),
                    Text(
                      'Live AI overview & system activity',
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: (app.backendOnline ? AppColors.success : AppColors.warning)
                      .withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: (app.backendOnline ? AppColors.success : AppColors.warning)
                        .withValues(alpha: 0.45),
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.circle,
                      size: 8,
                      color: app.backendOnline ? AppColors.success : AppColors.warning,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      app.backendOnline ? 'Online' : 'Offline',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: app.backendOnline ? AppColors.success : AppColors.warning,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.5,
            children: [
              _ActivityTile(
                icon: Icons.chat_bubble_outline_rounded,
                label: 'Conversations',
                value: '${app.conversations.length}',
                accent: const Color(0xFF9333EA),
                onTap: () => onNavigate(AppDestination.chat),
              ),
              _ActivityTile(
                icon: Icons.memory_rounded,
                label: 'Enabled Models',
                value: '${app.availableModelsForPlan.length}',
                accent: const Color(0xFF3B82F6),
                onTap: () => onNavigate(AppDestination.aiEngine),
              ),
              _ActivityTile(
                icon: Icons.check_box_outlined,
                label: 'Tasks Done',
                value: '$completedTasks / ${app.tasks.length}',
                accent: AppColors.cyan,
                onTap: () => onNavigate(AppDestination.tasks),
              ),
              _ActivityTile(
                icon: Icons.folder_outlined,
                label: 'Uploaded Files',
                value: '${app.files.length}',
                accent: AppColors.champagne,
                onTap: () => onNavigate(AppDestination.files),
              ),
            ],
          ),
          const SizedBox(height: 16),
          LuxuryGlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Account Entitlement',
                  style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                Text(
                  'Plan: ${ent?.planName ?? 'Free'} • Status: ${ent?.subscriptionStatus ?? 'active'}',
                  style: theme.textTheme.bodyMedium,
                ),
                const SizedBox(height: 4),
                Text(
                  'Requests today: ${ent?.dailyUsed ?? 0} / ${ent?.dailyLimit ?? 0}',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 4),
                Text(
                  'Automations: ${app.automations.length} • AI Memories: ${app.memories.length}',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'Recent AI Activity',
            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          if (app.conversations.isEmpty)
            LuxuryGlassCard(
              onTap: () => onNavigate(AppDestination.chat),
              child: const Text('No AI activity recorded yet. Tap to open Chat.'),
            )
          else
            ...app.conversations.take(5).map(
                  (c) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: LuxuryGlassCard(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      onTap: () => onNavigate(AppDestination.chat),
                      child: Row(
                        children: [
                          const Icon(Icons.forum_outlined, size: 18, color: AppColors.accent),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(c.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w700)),
                                Text(
                                  c.lastMessageAt.toLocal().toString().split('.').first,
                                  style: theme.textTheme.bodySmall,
                                ),
                              ],
                            ),
                          ),
                          const Icon(Icons.chevron_right_rounded, color: AppColors.textMuted),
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

class _ActivityTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final Color accent;
  final VoidCallback onTap;

  const _ActivityTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.accent,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return LuxuryGlassCard(
      padding: const EdgeInsets.all(14),
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Icon(icon, color: accent, size: 20),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall),
            ],
          ),
        ],
      ),
    );
  }
}
