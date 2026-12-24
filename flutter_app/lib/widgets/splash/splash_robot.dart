import 'package:material_ui/material_ui.dart';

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
      builder: (context, child) => Transform.translate(
        offset: Offset(0, floating.value),
        child: child,
      ),
      child: Image.asset(
        'assets/images/ai_assistant_hero.webp',
        width: 250,
        height: 250,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) => Image.asset(
          'assets/images/robot.png',
          width: 190,
          height: 230,
          fit: BoxFit.contain,
        ),
      ),
    );
  }
}
