import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Luxury Obsidian Atelier Splash Screen — feather-light 60fps custom-painted crystal orb
/// with guaranteed non-blocking navigation so startup can never get stuck.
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
  late final AnimationController _orbController;

  late final Animation<double> _fadeAnimation;
  late final Animation<double> _scaleAnimation;

  String _statusMessage = 'Initializing AI Controller...';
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
      curve: Curves.easeOut,
    );
    _scaleAnimation = Tween<double>(begin: 0.9, end: 1.0).animate(
      CurvedAnimation(parent: _entranceController, curve: Curves.easeOutCubic),
    );
    _orbController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 12),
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
    _orbController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: LuxuryAuroraBackdrop(
        child: SafeArea(
          child: FadeTransition(
            opacity: _fadeAnimation,
            child: ScaleTransition(
              scale: _scaleAnimation,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 28),
                child: Column(
                  children: [
                    const SizedBox(height: 54),
                    const LuxuryBadge(label: 'Private AI Atelier'),
                    const SizedBox(height: 16),
                    ShaderMask(
                      shaderCallback: (bounds) => const LinearGradient(
                        colors: [Color(0xFFFFFFFF), Color(0xFFE5C787), Color(0xFFC8B6FF)],
                      ).createShader(bounds),
                      child: const Text(
                        'AI CONTROLLER',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 30,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 5.5,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'INTELLIGENCE • PRIVACY • PRECISION',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 2.8,
                        color: AppColors.textMuted.withValues(alpha: 0.9),
                      ),
                    ),
                    Expanded(
                      child: Center(
                        child: AnimatedBuilder(
                          animation: _orbController,
                          builder: (_, _) {
                            final pulse = 1.0 + 0.03 * (_orbController.value < 0.5
                                ? _orbController.value * 2
                                : (1.0 - _orbController.value) * 2);
                            return Transform.scale(
                              scale: pulse,
                              child: Container(
                                width: 256,
                                height: 256,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: AppColors.champagne.withValues(alpha: 0.48),
                                    width: 1.4,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: AppColors.primary.withValues(alpha: 0.42),
                                      blurRadius: 48,
                                      spreadRadius: 4,
                                    ),
                                    BoxShadow(
                                      color: AppColors.champagne.withValues(alpha: 0.16),
                                      blurRadius: 28,
                                    ),
                                  ],
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: Image.asset(
                                  'assets/images/luxury_splash_orb.jpg',
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, _, _) => LuxuryOrbVisualizer(
                                    progress: _orbController.value,
                                    size: 248,
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
                      decoration: BoxDecoration(
                        color: AppColors.backgroundSecondary.withValues(alpha: 0.8),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: (_hasError ? AppColors.error : AppColors.champagne)
                              .withValues(alpha: 0.36),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_hasError)
                            const Icon(Icons.error_outline_rounded, size: 18, color: AppColors.error)
                          else
                            const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                valueColor: AlwaysStoppedAnimation<Color>(AppColors.champagne),
                              ),
                            ),
                          const SizedBox(width: 12),
                          Flexible(
                            child: Text(
                              _statusMessage,
                              style: const TextStyle(
                                color: AppColors.textPrimary,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                letterSpacing: 0.3,
                              ),
                            ),
                          ),
                          if (_hasError) ...[
                            const SizedBox(width: 10),
                            TextButton(
                              onPressed: _runBootstrap,
                              style: TextButton.styleFrom(
                                foregroundColor: AppColors.champagne,
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              child: const Text('Retry'),
                            ),
                            TextButton(
                              onPressed: _completeSplash,
                              style: TextButton.styleFrom(
                                foregroundColor: AppColors.accent,
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              child: const Text('Continue'),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 46),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
