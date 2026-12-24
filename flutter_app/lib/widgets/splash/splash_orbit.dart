import 'package:material_ui/material_ui.dart';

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
          angle: rotation.value,
          child: child,
        );
      },
      child: Image.asset(
        'assets/images/ai_orbit.png',
        width: 310,
        height: 310,
        fit: BoxFit.contain,
      ),
    );
  }
}
