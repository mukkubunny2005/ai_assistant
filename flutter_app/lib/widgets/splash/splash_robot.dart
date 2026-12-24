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
      ),
    );
  }
}
