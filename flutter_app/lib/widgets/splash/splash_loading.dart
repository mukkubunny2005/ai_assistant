import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';

class SplashLoading extends StatelessWidget {
  final String message;
  final bool hasError;
  final VoidCallback? onRetry;

  const SplashLoading({
    super.key,
    this.message = 'Initializing AI Controller...',
    this.hasError = false,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 15),
      decoration: BoxDecoration(
        color: AppColors.backgroundSecondary.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: (hasError ? AppColors.error : AppColors.accent)
              .withValues(alpha: 0.45),
          width: 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (hasError)
            const Icon(Icons.error_outline_rounded,
                size: 19, color: AppColors.error)
          else
            const SizedBox(
              width: 19,
              height: 19,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(AppColors.accent),
              ),
            ),
          const SizedBox(width: 14),
          Flexible(
            child: Text(
              message,
              style: TextStyle(
                color: AppColors.textPrimary.withValues(alpha: 0.9),
                fontSize: 13,
                letterSpacing: 0.4,
              ),
            ),
          ),
          if (hasError && onRetry != null) ...[
            const SizedBox(width: 12),
            TextButton(
              onPressed: onRetry,
              style: TextButton.styleFrom(
                foregroundColor: AppColors.cyan,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: const Text('Retry'),
            ),
          ],
        ],
      ),
    );
  }
}
