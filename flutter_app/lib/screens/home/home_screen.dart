import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../../core/widgets/luxury_widgets.dart';
import '../automation/automation_screen.dart';
import '../memory/memory_screen.dart';
import '../profile/profile_hub_screen.dart';
import '../search/global_search_screen.dart';
import '../subscription/subscription_screen.dart';
import '../voice/voice_assistant_screen.dart';

/// Luxury Obsidian Atelier Home Dashboard — fixes swapped Phone Control/Files tab routing.
class HomeScreen extends StatelessWidget {
  final ValueChanged<int> onOpenTab;

  const HomeScreen({super.key, required this.onOpenTab});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();
    final theme = Theme.of(context);
    final ent = app.entitlements;
    final name = app.session?.fullName?.trim().isNotEmpty == true
        ? app.session!.fullName!.trim()
        : (app.session?.email.split('@').first ?? 'Guest');

    final dailyUsed = ent?.dailyUsed ?? 0;
    final dailyLimit = (ent?.dailyLimit ?? 25).clamp(1, 1000000);
    final ratio = (dailyUsed / dailyLimit).clamp(0.0, 1.0);

    return RefreshIndicator(
      color: AppColors.champagne,
      onRefresh: app.hydrateWorkspace,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
        children: [
          Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: AppColors.brandGradient,
                  border: Border.all(color: AppColors.champagne.withValues(alpha: 0.55), width: 1.3),
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primary.withValues(alpha: 0.35),
                      blurRadius: 16,
                    ),
                  ],
                ),
                child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Welcome back, $name',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        Container(
                          width: 7,
                          height: 7,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: app.backendOnline ? AppColors.success : AppColors.warning,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '${ent?.planName ?? 'Free'} Atelier • ${app.availableModelsForPlan.length} model(s)',
                          style: theme.textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              _HeaderIconButton(
                tooltip: 'Search',
                icon: Icons.search_rounded,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const GlobalSearchScreen()),
                ),
              ),
              const SizedBox(width: 6),
              _HeaderIconButton(
                tooltip: 'Notifications',
                icon: Icons.notifications_outlined,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const NotificationsCenterScreen()),
                ),
              ),
              const SizedBox(width: 6),
              _HeaderIconButton(
                tooltip: 'Voice',
                icon: Icons.mic_rounded,
                gold: true,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const VoiceAssistantScreen()),
                ),
              ),
            ],
          ),
          if (ent != null && ent.announcementActive && (ent.announcementTitle?.isNotEmpty ?? false)) ...[
            const SizedBox(height: 16),
            LuxuryGlassCard(
              goldAccent: true,
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  const Icon(Icons.campaign_rounded, color: AppColors.champagne),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(ent.announcementTitle!, style: const TextStyle(fontWeight: FontWeight.w800)),
                        if ((ent.announcementBody ?? '').isNotEmpty)
                          Text(ent.announcementBody!, style: theme.textTheme.bodySmall),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 18),
          NeonHeroBanner(
            imageAsset: 'assets/images/luxury_home_hero.jpg',
            badge: ent != null ? '${ent.planName} Plan' : 'Obsidian Atelier',
            title: 'Private AI Concierge',
            subtitle: 'Encrypted cloud routing with consent-based on-device agents.',
            height: 204,
            trailing: LuxuryGradientButton(
              label: 'Chat',
              icon: Icons.chat_rounded,
              gold: true,
              onPressed: () => onOpenTab(1),
            ),
          ),
          const SizedBox(height: 14),
          LuxuryGlassCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('DAILY AI ALLOWANCE',
                        style: theme.textTheme.labelSmall?.copyWith(
                          letterSpacing: 1.4,
                          fontWeight: FontWeight.w800,
                          color: AppColors.champagne,
                        )),
                    Text(
                      '$dailyUsed / $dailyLimit requests',
                      style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: LinearProgressIndicator(
                    value: ratio,
                    minHeight: 7,
                    backgroundColor: AppColors.accent.withValues(alpha: 0.14),
                    valueColor: const AlwaysStoppedAnimation<Color>(AppColors.champagne),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 22),
          Text('ATELIER ACTIONS',
              style: theme.textTheme.labelSmall?.copyWith(
                letterSpacing: 1.8,
                fontWeight: FontWeight.w800,
                color: AppColors.textMuted,
              )),
          const SizedBox(height: 12),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.38,
            children: [
              _QuickActionCard(
                icon: Icons.smartphone_rounded,
                title: 'Phone Control',
                subtitle: ent?.canUsePhoneControl == true ? 'Android ready' : 'Pro / Trial tier',
                accent: AppColors.champagne,
                onTap: () => onOpenTab(3), // Agents tab
              ),
              _QuickActionCard(
                icon: Icons.upload_file_rounded,
                title: 'Analyze Files',
                subtitle: '${app.files.length} uploaded',
                accent: AppColors.accent,
                onTap: () => onOpenTab(2), // Tools tab
              ),
              _QuickActionCard(
                icon: Icons.bolt_rounded,
                title: 'Automations',
                subtitle: '${app.automations.length} active rules',
                accent: AppColors.primary,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const AutomationScreen()),
                ),
              ),
              _QuickActionCard(
                icon: Icons.psychology_rounded,
                title: 'AI Memory',
                subtitle: '${app.memories.length} stored notes',
                accent: AppColors.cyan,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const MemoryScreen()),
                ),
              ),
              _QuickActionCard(
                icon: Icons.workspace_premium_rounded,
                title: 'Membership',
                subtitle: ent?.isTrial == true ? 'Trial Active' : (ent?.planName ?? 'Free'),
                accent: AppColors.champagne,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const SubscriptionScreen()),
                ),
              ),
              _QuickActionCard(
                icon: Icons.record_voice_over_rounded,
                title: 'Voice Studio',
                subtitle: app.preferredLocale,
                accent: AppColors.accent,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const VoiceAssistantScreen()),
                ),
              ),
            ],
          ),
          const SizedBox(height: 22),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('RECENT SESSIONS',
                  style: theme.textTheme.labelSmall?.copyWith(
                    letterSpacing: 1.8,
                    fontWeight: FontWeight.w800,
                    color: AppColors.textMuted,
                  )),
              TextButton(
                onPressed: () => onOpenTab(1),
                style: TextButton.styleFrom(foregroundColor: AppColors.champagne),
                child: const Text('Open Chat'),
              ),
            ],
          ),
          if (app.conversations.isEmpty)
            LuxuryGlassCard(
              onTap: () => onOpenTab(1),
              child: const Row(
                children: [
                  Icon(Icons.auto_awesome_rounded, color: AppColors.champagne),
                  SizedBox(width: 12),
                  Expanded(
                    child: Text('Start your first private conversation with your configured AI model.'),
                  ),
                  Icon(Icons.arrow_forward_ios_rounded, size: 14, color: AppColors.textMuted),
                ],
              ),
            )
          else
            ...app.conversations.take(4).map(
                  (c) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: LuxuryGlassCard(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      onTap: () => onOpenTab(1),
                      child: Row(
                        children: [
                          Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: AppColors.primary.withValues(alpha: 0.2),
                            ),
                            child: const Icon(Icons.forum_outlined, size: 18, color: AppColors.accent),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(c.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w700)),
                                Text(
                                  'Updated ${c.lastMessageAt.toLocal().toString().split('.').first}',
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

class _HeaderIconButton extends StatelessWidget {
  final String tooltip;
  final IconData icon;
  final VoidCallback onTap;
  final bool gold;

  const _HeaderIconButton({
    required this.tooltip,
    required this.icon,
    required this.onTap,
    this.gold = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            color: isDark ? AppColors.surfaceElevated : AppColors.lightSurface,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: gold
                  ? AppColors.champagne.withValues(alpha: 0.48)
                  : (isDark ? AppColors.accent.withValues(alpha: 0.18) : AppColors.lightBorder),
            ),
          ),
          child: Icon(
            icon,
            size: 19,
            color: gold ? AppColors.champagne : (isDark ? AppColors.accent : AppColors.primary),
          ),
        ),
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color accent;
  final VoidCallback onTap;

  const _QuickActionCard({
    required this.icon,
    required this.title,
    required this.subtitle,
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
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              color: accent.withValues(alpha: 0.16),
              border: Border.all(color: accent.withValues(alpha: 0.35)),
            ),
            child: Icon(icon, color: accent, size: 19),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
              Text(
                subtitle,
                style: Theme.of(context).textTheme.bodySmall,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ],
      ),
    );
  }
}
