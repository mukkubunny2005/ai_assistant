import 'dart:async';
import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Full-bleed futuristic Splash / Entry Screen showcasing `splash_entry_hero.jpg`
/// with editable native typography, frosted glass status pill, and non-blocking launch.
class SplashScreen extends StatefulWidget {
  final Future<void> Function()? onInitialize;
  final VoidCallback? onReady;
  final Duration minimumDuration;

  const SplashScreen({
    super.key,
    this.onInitialize,
    this.onReady,
    this.minimumDuration = const Duration(milliseconds: 1400),
  });

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  late final AnimationController _entranceController;
  late final AnimationController _ambientController;

  late final Animation<double> _fadeAnimation;
  late final Animation<double> _slideAnimation;

  String _statusMessage = 'Initializing AI Controller...';
  bool _hasError = false;
  bool _dispatchedReady = false;

  @override
  void initState() {
    super.initState();

    _entranceController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );
    _fadeAnimation = CurvedAnimation(
      parent: _entranceController,
      curve: Curves.easeOutCubic,
    );
    _slideAnimation = Tween<double>(begin: 18, end: 0).animate(
      CurvedAnimation(parent: _entranceController, curve: Curves.easeOutCubic),
    );
    _ambientController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 7),
    )..repeat(reverse: true);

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
    setState(() {
      _hasError = false;
      _statusMessage = 'Initializing AI Controller...';
    });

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
      setState(() {
        _hasError = true;
        _statusMessage = 'Startup check failed. Tap Retry.';
      });
    }
  }

  @override
  void dispose() {
    _entranceController.dispose();
    _ambientController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF050312),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Full-bleed generated hero art with gentle breathing zoom
          AnimatedBuilder(
            animation: _ambientController,
            builder: (_, child) {
              final scale = 1.0 + (_ambientController.value * 0.045);
              return Transform.scale(scale: scale, child: child);
            },
            child: Image.asset(
              'assets/images/splash_entry_hero.jpg',
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => const LuxuryAuroraBackdrop(
                child: Center(
                  child: LuxuryOrbVisualizer(progress: 0.25, size: 220),
                ),
              ),
            ),
          ),

          // Subtle top & bottom cosmic vignettes keeping the center core crystal-clear
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                stops: [0.0, 0.28, 0.68, 1.0],
                colors: [
                  Color(0xB8050312),
                  Color(0x22050312),
                  Color(0x26050312),
                  Color(0xDD050312),
                ],
              ),
            ),
          ),

          // Editable native UI overlays
          SafeArea(
            child: AnimatedBuilder(
              animation: _entranceController,
              builder: (_, child) => Opacity(
                opacity: _fadeAnimation.value,
                child: Transform.translate(
                  offset: Offset(0, _slideAnimation.value),
                  child: child,
                ),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Column(
                  children: [
                    const SizedBox(height: 36),
                    // Top badge
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      decoration: BoxDecoration(
                        color: const Color(0xFF140D2E).withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: const Color(0xFF60A5FA).withValues(alpha: 0.45),
                        ),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.auto_awesome_rounded, size: 13, color: Color(0xFF38BDF8)),
                          SizedBox(width: 6),
                          Text(
                            'PERSONAL AI PLATFORM',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.8,
                              color: Color(0xFFE0E7FF),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    // Brand headline
                    ShaderMask(
                      shaderCallback: (bounds) => const LinearGradient(
                        colors: [Color(0xFFFFFFFF), Color(0xFFC4B5FD), Color(0xFF60A5FA)],
                      ).createShader(bounds),
                      child: const Text(
                        'AI CONTROLLER',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 32,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 5.0,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'INTELLIGENCE  •  PRIVACY  •  CONTROL',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 2.6,
                        color: const Color(0xFFC4B5FD).withValues(alpha: 0.88),
                      ),
                    ),

                    // Leave center completely clear so the crystal AI core shines
                    const Spacer(),

                    // Bottom frosted glass status capsule
                    ClipRRect(
                      borderRadius: BorderRadius.circular(24),
                      child: BackdropFilter(
                        filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                        child: Container(
                          width: double.infinity,
                          constraints: const BoxConstraints(maxWidth: 360),
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0E0922).withValues(alpha: 0.72),
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(
                              color: (_hasError ? AppColors.error : const Color(0xFF8B5CF6))
                                  .withValues(alpha: 0.45),
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF7C3AED).withValues(alpha: 0.25),
                                blurRadius: 24,
                                offset: const Offset(0, 8),
                              ),
                            ],
                          ),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (_hasError)
                                    const Icon(Icons.error_outline_rounded,
                                        size: 18, color: AppColors.error)
                                  else
                                    const SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        valueColor: AlwaysStoppedAnimation<Color>(
                                          Color(0xFF60A5FA),
                                        ),
                                      ),
                                    ),
                                  const SizedBox(width: 12),
                                  Flexible(
                                    child: Text(
                                      _statusMessage,
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w600,
                                        letterSpacing: 0.25,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              if (!_hasError) ...[
                                const SizedBox(height: 12),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(999),
                                  child: AnimatedBuilder(
                                    animation: _ambientController,
                                    builder: (_, _) => LinearProgressIndicator(
                                      value: null,
                                      minHeight: 3,
                                      backgroundColor: Colors.white.withValues(alpha: 0.12),
                                      valueColor: AlwaysStoppedAnimation<Color>(
                                        Color.lerp(
                                              const Color(0xFF9333EA),
                                              const Color(0xFF38BDF8),
                                              _ambientController.value,
                                            ) ??
                                            const Color(0xFF9333EA),
                                      ),
                                    ),
                                  ),
                                ),
                              ] else ...[
                                const SizedBox(height: 12),
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    TextButton(
                                      onPressed: _runBootstrap,
                                      style: TextButton.styleFrom(
                                        foregroundColor: const Color(0xFF38BDF8),
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 14, vertical: 6),
                                      ),
                                      child: const Text('Retry',
                                          style: TextStyle(fontWeight: FontWeight.w700)),
                                    ),
                                    const SizedBox(width: 8),
                                    TextButton(
                                      onPressed: _completeSplash,
                                      style: TextButton.styleFrom(
                                        foregroundColor: const Color(0xFFC4B5FD),
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 14, vertical: 6),
                                      ),
                                      child: const Text('Continue',
                                          style: TextStyle(fontWeight: FontWeight.w700)),
                                    ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 36),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
