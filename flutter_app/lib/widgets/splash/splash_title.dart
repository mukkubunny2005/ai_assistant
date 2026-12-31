import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';

class SplashTitle extends StatelessWidget {
  const SplashTitle({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Text(
          'AI CONTROLLER',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: AppColors.textPrimary,
            fontSize: 29,
            fontWeight: FontWeight.w800,
            letterSpacing: 3.6,
          ),
        ),
        const SizedBox(height: 10),
        Text(
          'Your Personal AI Assistant Ecosystem',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: AppColors.textSecondary.withValues(alpha: 0.85),
            fontSize: 13,
            letterSpacing: 0.9,
          ),
        ),
      ],
    );
  }
}
