import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../core/auth/auth_session.dart';
import '../auth/login_screen.dart';
import '../home/home_shell.dart';
import '../../widgets/splash/splash_background.dart';
import '../../widgets/splash/splash_orbit.dart';
import '../../widgets/splash/splash_robot.dart';
import '../../widgets/splash/splash_loading.dart';
import '../../widgets/splash/splash_title.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  late final AnimationController _entranceController;
  late final AnimationController _orbitController;
  late final AnimationController _robotController;

  late final Animation<double> _fadeAnimation;
  late final Animation<double> _scaleAnimation;
  late final Animation<double> _robotAnimation;
  Timer? _navigationTimer;

  @override
  void initState() {
    super.initState();

    _entranceController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    );
    _fadeAnimation = CurvedAnimation(
      parent: _entranceController,
      curve: Curves.easeIn,
    );
    _scaleAnimation = Tween<double>(begin: 0.94, end: 1).animate(
      CurvedAnimation(parent: _entranceController, curve: Curves.easeOutCubic),
    );

    _orbitController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 22),
    )..repeat();

    _robotController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 3200),
    )..repeat(reverse: true);
    _robotAnimation = Tween<double>(begin: -6, end: 6).animate(
      CurvedAnimation(parent: _robotController, curve: Curves.easeInOut),
    );

    _entranceController.forward();
    _navigationTimer = Timer(const Duration(milliseconds: 2600), _continue);
  }

  void _continue() {
    if (!mounted) return;
    final destination = AuthSession.instance.isAuthenticated
        ? const HomeShell()
        : const LoginScreen();

    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        pageBuilder: (_, animation, secondaryAnimation) => destination,
        transitionsBuilder: (_, animation, secondaryAnimation, child) =>
            FadeTransition(opacity: animation, child: child),
        transitionDuration: const Duration(milliseconds: 450),
      ),
    );
  }

  @override
  void dispose() {
    _navigationTimer?.cancel();
    _entranceController.dispose();
    _orbitController.dispose();
    _robotController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF090719),
      body: Stack(
        fit: StackFit.expand,
        children: [
          const SplashBackground(),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final visualSize = math.min(
                  constraints.maxWidth * 0.82,
                  constraints.maxHeight * 0.48,
                ).clamp(190.0, 330.0).toDouble();

                return FadeTransition(
                  opacity: _fadeAnimation,
                  child: ScaleTransition(
                    scale: _scaleAnimation,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        const Positioned(
                          top: 42,
                          left: 18,
                          right: 18,
                          child: SplashTitle(),
                        ),
                        Center(
                          child: SizedBox(
                            width: visualSize,
                            height: visualSize,
                            child: Stack(
                              alignment: Alignment.center,
                              children: [
                                SplashOrbit(
                                  rotation: _orbitController,
                                  size: visualSize,
                                ),
                                SplashRobot(
                                  floating: _robotAnimation,
                                  size: visualSize * 0.76,
                                ),
                              ],
                            ),
                          ),
                        ),
                        const Positioned(
                          bottom: 38,
                          left: 16,
                          right: 16,
                          child: Center(child: SplashLoading()),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
