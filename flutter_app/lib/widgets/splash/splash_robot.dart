import 'package:material_ui/material_ui.dart';

class SplashRobot extends StatelessWidget {
  final Animation<double> floating;
  final double size;

  const SplashRobot({
    super.key,
    required this.floating,
    required this.size,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: floating,
      builder: (context, child) => Transform.translate(
        offset: Offset(0, floating.value),
        child: child,
      ),
      child: Image.asset(
        'assets/images/robot.png',
        width: size,
        height: size,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) => Icon(
          Icons.smart_toy_rounded,
          size: size * 0.72,
          color: const Color(0xFFB99AFF),
        ),
      ),
    );
  }
}
