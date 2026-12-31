import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// Ice Blue + Silver AI Assistant Splash Screen matching the approved mascot reference.
/// Supports both Dark and Light themes, battery-efficient animations, and safe startup fallback.
class SplashScreen extends StatefulWidget {
  final Future<void> Function()? onInitialize;
  final VoidCallback? onReady;
  final Duration minimumDuration;

  const SplashScreen({
    super.key,
    this.onInitialize,
    this.onReady,
    this.minimumDuration = const Duration(milliseconds: 1200),
  });

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with TickerProviderStateMixin {
  late final AnimationController _entranceController;
  late final AnimationController _spinController;
  late final Animation<double> _fadeAnimation;
  late final Animation<double> _scaleAnimation;

  bool _hasError = false;
  bool _dispatchedReady = false;

  @override
  void initState() {
    super.initState();

    _entranceController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 850),
    );
    _fadeAnimation = CurvedAnimation(
      parent: _entranceController,
      curve: Curves.easeOutCubic,
    );
    _scaleAnimation = Tween<double>(begin: 0.94, end: 1.0).animate(
      CurvedAnimation(parent: _entranceController, curve: Curves.easeOutCubic),
    );

    // Single lightweight controller drives the dual-arc ring loader and gentle float sheen.
    _spinController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    )..repeat();

    _entranceController.forward();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _runBootstrap();
    });
  }

  void _completeSplash() {
    if (!mounted || _dispatchedReady) return;
    _dispatchedReady = true;
    widget.onReady?.call();
  }

  Future<void> _runBootstrap() async {
    if (!mounted) return;
    setState(() => _hasError = false);

    final start = DateTime.now();
    try {
      if (widget.onInitialize != null) {
        await widget.onInitialize!().timeout(const Duration(seconds: 5));
      }
      final elapsed = DateTime.now().difference(start);
      if (elapsed < widget.minimumDuration) {
        await Future<void>.delayed(widget.minimumDuration - elapsed);
      }
      _completeSplash();
    } catch (_) {
      if (!mounted) return;
      setState(() => _hasError = true);
    }
  }

  @override
  void dispose() {
    _entranceController.dispose();
    _spinController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bgAsset = isDark
        ? 'assets/images/splash_mascot_dark.jpg'
        : 'assets/images/splash_mascot_light.jpg';
    final fallbackBg = isDark ? const Color(0xFF020B1F) : const Color(0xFFF4FAFF);
    final taglineColor = isDark ? const Color(0xFFDCE8F7) : const Color(0xFF475569);
    final lineColor = isDark ? const Color(0xFF64748B) : const Color(0xFF94A3B8);

    return Scaffold(
      backgroundColor: fallbackBg,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Full-bleed mascot, corner ribbons, halo ring & holographic floor pedestal
          FadeTransition(
            opacity: _fadeAnimation,
            child: ScaleTransition(
              scale: _scaleAnimation,
              child: Image.asset(
                bgAsset,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: isDark
                          ? const [Color(0xFF020B1F), Color(0xFF04183D), Color(0xFF020B1F)]
                          : const [Color(0xFFF4FAFF), Color(0xFFE0F2FE), Color(0xFFF8FBFF)],
                    ),
                  ),
                ),
              ),
            ),
          ),

          // Soft lower-area legibility scrim keeping the mascot crystal-clear
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                stops: const [0.0, 0.56, 0.78, 1.0],
                colors: isDark
                    ? const [
                        Color(0x00020B1F),
                        Color(0x00020B1F),
                        Color(0x88020B1F),
                        Color(0xCC020B1F),
                      ]
                    : const [
                        Color(0x00F4FAFF),
                        Color(0x00F4FAFF),
                        Color(0x70F4FAFF),
                        Color(0xB8F4FAFF),
                      ],
              ),
            ),
          ),

          // Native crisp editable title, tagline & dual-arc rotating loader
          SafeArea(
            child: FadeTransition(
              opacity: _fadeAnimation,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 26),
                    child: Column(
                      children: [
                        // Keep the upper ~61% unobstructed for the floating AI mascot & pedestal
                        SizedBox(height: constraints.maxHeight * 0.61),

                        // "AI Assistant" wordmark with curved ice-blue swoosh & 4-point star
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: _AiAssistantWordmark(isDark: isDark),
                        ),
                        const SizedBox(height: 12),

                        // Hairline-flanked tagline
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Expanded(
                              child: Container(
                                height: 0.9,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [Colors.transparent, lineColor],
                                  ),
                                ),
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              child: Text(
                                'Your Intelligent Personal Assistant',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontStyle: FontStyle.italic,
                                  fontWeight: FontWeight.w500,
                                  letterSpacing: 0.25,
                                  color: taglineColor,
                                ),
                              ),
                            ),
                            Expanded(
                              child: Container(
                                height: 0.9,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [lineColor, Colors.transparent],
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),

                        const Spacer(),

                        // Minimal rotating dual-arc ring (half silver, half glowing ice-blue)
                        if (!_hasError)
                          AnimatedBuilder(
                            animation: _spinController,
                            builder: (_, _) => CustomPaint(
                              size: const Size(52, 52),
                              painter: _DualArcSpinnerPainter(
                                angle: _spinController.value * math.pi * 2,
                                isDark: isDark,
                              ),
                            ),
                          )
                        else
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'Startup check failed. Tap Retry.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                  color: isDark ? Colors.white : const Color(0xFF0F172A),
                                ),
                              ),
                              const SizedBox(height: 8),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  TextButton(
                                    onPressed: _runBootstrap,
                                    style: TextButton.styleFrom(
                                      foregroundColor: const Color(0xFF38BDF8),
                                    ),
                                    child: const Text('Retry',
                                        style: TextStyle(fontWeight: FontWeight.w700)),
                                  ),
                                  const SizedBox(width: 8),
                                  TextButton(
                                    onPressed: _completeSplash,
                                    style: TextButton.styleFrom(
                                      foregroundColor: taglineColor,
                                    ),
                                    child: const Text('Continue',
                                        style: TextStyle(fontWeight: FontWeight.w700)),
                                  ),
                                ],
                              ),
                            ],
                          ),

                        SizedBox(height: (constraints.maxHeight * 0.08).clamp(24.0, 64.0)),
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AiAssistantWordmark extends StatelessWidget {
  final bool isDark;

  const _AiAssistantWordmark({required this.isDark});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      header: true,
      label: 'AI Assistant',
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              ShaderMask(
                shaderCallback: (bounds) => LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: isDark
                      ? const [Color(0xFF67E8F9), Color(0xFF0EA5E9), Color(0xFF38BDF8)]
                      : const [Color(0xFF0284C7), Color(0xFF0EA5E9), Color(0xFF38BDF8)],
                ).createShader(bounds),
                child: const Text(
                  'AI ',
                  style: TextStyle(
                    fontSize: 44,
                    fontWeight: FontWeight.w900,
                    fontStyle: FontStyle.italic,
                    letterSpacing: -0.5,
                    color: Colors.white,
                  ),
                ),
              ),
              ShaderMask(
                shaderCallback: (bounds) => LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: isDark
                      ? const [Color(0xFFFFFFFF), Color(0xFFCBD5E1)]
                      : const [Color(0xFF0F172A), Color(0xFF334155)],
                ).createShader(bounds),
                child: const Text(
                  'Assistant',
                  style: TextStyle(
                    fontSize: 41,
                    fontWeight: FontWeight.w700,
                    fontStyle: FontStyle.italic,
                    letterSpacing: -0.4,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ),
          // Delicate curved ice-blue swoosh + 4-point star sparkle over the 't'
          Positioned(
            top: -8,
            right: -12,
            child: CustomPaint(
              size: const Size(118, 28),
              painter: _SparkleSwooshPainter(isDark: isDark),
            ),
          ),
        ],
      ),
    );
  }
}

class _SparkleSwooshPainter extends CustomPainter {
  final bool isDark;

  const _SparkleSwooshPainter({required this.isDark});

  @override
  void paint(Canvas canvas, Size size) {
    final arcPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round
      ..shader = LinearGradient(
        colors: [
          Colors.transparent,
          (isDark ? const Color(0xFF7DD3FC) : const Color(0xFF0EA5E9)).withValues(alpha: 0.9),
          isDark ? const Color(0xFFE0F2FE) : const Color(0xFF38BDF8),
        ],
      ).createShader(Offset.zero & size);

    final path = Path()
      ..moveTo(4, size.height * 0.85)
      ..quadraticBezierTo(size.width * 0.56, 2, size.width - 14, size.height * 0.55);
    canvas.drawPath(path, arcPaint);

    // Minimal 4-point sparkle star
    final center = Offset(size.width - 11, size.height * 0.55);
    const outer = 9.0;
    const inner = 2.4;
    final star = Path();
    for (var i = 0; i < 8; i++) {
      final r = i.isEven ? outer : inner;
      final theta = (i * math.pi / 4) - math.pi / 2;
      final pt = Offset(center.dx + math.cos(theta) * r, center.dy + math.sin(theta) * r);
      if (i == 0) {
        star.moveTo(pt.dx, pt.dy);
      } else {
        star.lineTo(pt.dx, pt.dy);
      }
    }
    star.close();
    canvas.drawPath(
      star,
      Paint()..color = isDark ? const Color(0xFFE0F2FE) : const Color(0xFF0284C7),
    );
  }

  @override
  bool shouldRepaint(covariant _SparkleSwooshPainter oldDelegate) =>
      oldDelegate.isDark != isDark;
}

class _DualArcSpinnerPainter extends CustomPainter {
  final double angle;
  final bool isDark;

  const _DualArcSpinnerPainter({required this.angle, required this.isDark});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.shortestSide - 6) / 2;
    final rect = Rect.fromCircle(center: center, radius: radius);

    // Soft outer halo behind the glowing ice-blue arc
    canvas.drawArc(
      rect,
      angle,
      math.pi * 0.92,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6
        ..strokeCap = StrokeCap.round
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5)
        ..color = (isDark ? const Color(0xFF38BDF8) : const Color(0xFF0EA5E9))
            .withValues(alpha: 0.45),
    );

    // Glowing ice-blue arc
    canvas.drawArc(
      rect,
      angle,
      math.pi * 0.92,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.2
        ..strokeCap = StrokeCap.round
        ..color = isDark ? const Color(0xFF38BDF8) : const Color(0xFF0284C7),
    );

    // Opposite metallic silver arc
    canvas.drawArc(
      rect,
      angle + math.pi * 1.05,
      math.pi * 0.85,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.6
        ..strokeCap = StrokeCap.round
        ..color = isDark ? const Color(0xFFE2E8F0) : const Color(0xFF94A3B8),
    );
  }

  @override
  bool shouldRepaint(covariant _DualArcSpinnerPainter oldDelegate) =>
      oldDelegate.angle != angle || oldDelegate.isDark != isDark;
}
