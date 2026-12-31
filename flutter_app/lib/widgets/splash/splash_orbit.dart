import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';

class SplashOrbit extends StatelessWidget {
  final Animation<double> rotation;

  const SplashOrbit({
    super.key,
    required this.rotation,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: rotation,
      builder: (context, child) {
        return Transform.rotate(
          angle: rotation.value * 2 * math.pi,
          child: child,
        );
      },
      child: Image.asset(
        'assets/images/ai_orbit.png',
        width: 310,
        height: 310,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) {
          return Container(
            width: 280,
            height: 280,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: AppColors.accent.withValues(alpha: 0.5),
                width: 2,
              ),
              gradient: SweepGradient(
                colors: [
                  AppColors.primary.withValues(alpha: 0.05),
                  AppColors.cyan.withValues(alpha: 0.4),
                  AppColors.primary.withValues(alpha: 0.65),
                  AppColors.primary.withValues(alpha: 0.05),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
