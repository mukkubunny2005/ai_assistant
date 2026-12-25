import 'package:material_ui/material_ui.dart';

class SplashOrbit extends StatelessWidget {
  final Animation<double> rotation;
  final double size;

  const SplashOrbit({
    super.key,
    required this.rotation,
    required this.size,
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
        width: size,
        height: size,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) => const SizedBox.shrink(),
      ),
    );
  }
}
