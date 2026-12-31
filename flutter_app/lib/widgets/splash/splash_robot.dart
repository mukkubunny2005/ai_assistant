import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';

class SplashRobot extends StatelessWidget {
  final Animation<double> floating;

  const SplashRobot({
    super.key,
    required this.floating,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: floating,
      builder: (context, child) {
        return Transform.translate(
          offset: Offset(0, floating.value),
          child: child,
        );
      },
      child: Image.asset(
        'assets/images/robot.png',
        width: 190,
        height: 230,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) {
          return Container(
            width: 136,
            height: 136,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.backgroundSecondary.withValues(alpha: 0.9),
              border: Border.all(
                color: AppColors.accent.withValues(alpha: 0.6),
                width: 1.5,
              ),
              boxShadow: [
                BoxShadow(
                  color: AppColors.primary.withValues(alpha: 0.45),
                  blurRadius: 30,
                  spreadRadius: 4,
                ),
              ],
            ),
            child: const Icon(
              Icons.smart_toy_rounded,
              size: 64,
              color: AppColors.accent,
            ),
          );
        },
      ),
    );
  }
}
