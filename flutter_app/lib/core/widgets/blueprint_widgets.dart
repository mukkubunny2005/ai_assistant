import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';
import 'luxury_widgets.dart';

/// Luxury Obsidian Atelier hero banner using original generated art with editable native overlays.
class NeonHeroBanner extends StatelessWidget {
  final String imageAsset;
  final String badge;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final double height;

  const NeonHeroBanner({
    super.key,
    required this.imageAsset,
    required this.badge,
    required this.title,
    required this.subtitle,
    this.trailing,
    this.height = 180,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: AppColors.champagne.withValues(alpha: 0.34), width: 1.1),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withValues(alpha: 0.24),
            blurRadius: 28,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.asset(
            imageAsset,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => const DecoratedBox(
              decoration: BoxDecoration(gradient: AppColors.brandGradient),
            ),
          ),
          const DecoratedBox(
            decoration: BoxDecoration(gradient: AppColors.heroScrim),
          ),
          // Subtle diagonal champagne sheen along top edge
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    Colors.transparent,
                    AppColors.champagne.withValues(alpha: 0.7),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                LuxuryBadge(label: badge),
                const SizedBox(height: 10),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.3,
                              height: 1.15,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            subtitle,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.8),
                              fontSize: 12.5,
                              height: 1.35,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (trailing != null) ...[
                      const SizedBox(width: 12),
                      trailing!,
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Reusable empty state using the generated luxury empty state illustration.
class NeonEmptyState extends StatelessWidget {
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  const NeonEmptyState({
    super.key,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                border: Border.all(color: AppColors.champagne.withValues(alpha: 0.35)),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.primary.withValues(alpha: 0.22),
                    blurRadius: 24,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              clipBehavior: Clip.antiAlias,
              child: Image.asset(
                'assets/images/empty_state.jpg',
                width: 132,
                height: 132,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox(
                  width: 132,
                  height: 132,
                  child: Icon(Icons.inbox_rounded, size: 54, color: AppColors.champagne),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              message,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall,
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              LuxuryGradientButton(label: actionLabel!, onPressed: onAction),
            ],
          ],
        ),
      ),
    );
  }
}

/// Reusable luxury loading skeleton.
class NeonSkeletonList extends StatelessWidget {
  final int count;

  const NeonSkeletonList({super.key, this.count = 3});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final baseColor = isDark ? AppColors.surfaceElevated : AppColors.lightSurfaceElevated;
    return ListView.separated(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: count,
      separatorBuilder: (_, _) => const SizedBox(height: 12),
      itemBuilder: (_, _) => Container(
        height: 82,
        decoration: BoxDecoration(
          color: baseColor.withValues(alpha: 0.72),
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: AppColors.accent.withValues(alpha: 0.14)),
        ),
      ),
    );
  }
}

/// Reusable system state views.
class SystemStateScreen extends StatelessWidget {
  final IconData icon;
  final String title;
  final String message;
  final String? correlationId;
  final Color accentColor;
  final String? primaryLabel;
  final VoidCallback? onPrimary;

  const SystemStateScreen({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.correlationId,
    this.accentColor = AppColors.champagne,
    this.primaryLabel,
    this.onPrimary,
  });

  factory SystemStateScreen.offline({VoidCallback? onRetry}) => SystemStateScreen(
        icon: Icons.wifi_off_rounded,
        title: 'Offline / No Internet',
        message: 'Check your network connection. Cached preferences remain safe on your device.',
        accentColor: AppColors.warning,
        primaryLabel: 'Retry Connection',
        onPrimary: onRetry,
      );

  factory SystemStateScreen.maintenance({required String message, VoidCallback? onRetry}) =>
      SystemStateScreen(
        icon: Icons.build_circle_outlined,
        title: 'Maintenance Mode',
        message: message,
        accentColor: AppColors.warning,
        primaryLabel: 'Check Again',
        onPrimary: onRetry,
      );

  factory SystemStateScreen.forceUpdate({required String minVersion}) => SystemStateScreen(
        icon: Icons.system_update_rounded,
        title: 'Update Required',
        message: 'Please update AI Controller to version $minVersion or newer to continue securely.',
        accentColor: AppColors.info,
      );

  factory SystemStateScreen.permissionDenied({required String feature, VoidCallback? onOpenSettings}) =>
      SystemStateScreen(
        icon: Icons.shield_outlined,
        title: 'Permission Denied',
        message: '$feature needs an explicit Android OS permission. Enable it anytime in system settings.',
        accentColor: AppColors.error,
        primaryLabel: 'Open OS Settings',
        onPrimary: onOpenSettings,
      );

  factory SystemStateScreen.planRestricted({required String requiredPlan, VoidCallback? onUpgrade}) =>
      SystemStateScreen(
        icon: Icons.workspace_premium_rounded,
        title: 'Feature Unavailable for Plan',
        message: 'Upgrade to $requiredPlan to unlock this capability. Core AI Chat remains available.',
        accentColor: AppColors.champagne,
        primaryLabel: 'View Plans',
        onPrimary: onUpgrade,
      );

  factory SystemStateScreen.rateLimited({String? retryAfter}) => SystemStateScreen(
        icon: Icons.speed_rounded,
        title: 'Service Unavailable / Rate Limited',
        message: retryAfter != null
            ? 'Too many requests. Please try again after $retryAfter.'
            : 'Please wait a moment before retrying your request.',
        accentColor: AppColors.warning,
      );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 74,
              height: 74,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: accentColor.withValues(alpha: 0.14),
                border: Border.all(color: accentColor.withValues(alpha: 0.48)),
              ),
              child: Icon(icon, size: 34, color: accentColor),
            ),
            const SizedBox(height: 18),
            Text(title, textAlign: TextAlign.center, style: theme.textTheme.titleLarge),
            const SizedBox(height: 8),
            Text(message, textAlign: TextAlign.center, style: theme.textTheme.bodyMedium),
            if (correlationId != null) ...[
              const SizedBox(height: 10),
              SelectableText(
                'Ref: $correlationId',
                style: theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace'),
              ),
            ],
            if (primaryLabel != null && onPrimary != null) ...[
              const SizedBox(height: 20),
              LuxuryGradientButton(label: primaryLabel!, onPressed: onPrimary),
            ],
          ],
        ),
      ),
    );
  }
}

Future<bool> showNeonConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirm',
  bool destructive = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        ElevatedButton(
          style: destructive
              ? ElevatedButton.styleFrom(backgroundColor: AppColors.error, foregroundColor: Colors.white)
              : null,
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return result == true;
}
