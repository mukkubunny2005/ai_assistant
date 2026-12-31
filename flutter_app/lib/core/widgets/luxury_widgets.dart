import 'dart:math' as math;
import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

/// Calm obsidian aurora backdrop with liquid amethyst and champagne-gold light pools.
class LuxuryAuroraBackdrop extends StatelessWidget {
  final Widget child;

  const LuxuryAuroraBackdrop({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: isDark ? AppColors.background : AppColors.lightBackground,
        gradient: isDark
            ? const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF0A0618), Color(0xFF06040D), Color(0xFF100820)],
              )
            : const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFFFAF8FF), Color(0xFFF3EEFD), Color(0xFFFDFBF6)],
              ),
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (isDark) ...[
            Positioned(
              top: -90,
              left: -80,
              child: _GlowPool(
                size: 280,
                color: AppColors.primary.withValues(alpha: 0.22),
              ),
            ),
            Positioned(
              top: 120,
              right: -110,
              child: _GlowPool(
                size: 260,
                color: AppColors.champagne.withValues(alpha: 0.11),
              ),
            ),
            Positioned(
              bottom: -100,
              left: 40,
              child: _GlowPool(
                size: 300,
                color: AppColors.secondary.withValues(alpha: 0.18),
              ),
            ),
          ] else ...[
            Positioned(
              top: -80,
              right: -70,
              child: _GlowPool(
                size: 260,
                color: const Color(0xFFC8B6FF).withValues(alpha: 0.35),
              ),
            ),
            Positioned(
              bottom: -90,
              left: -70,
              child: _GlowPool(
                size: 240,
                color: const Color(0xFFF6E2B3).withValues(alpha: 0.35),
              ),
            ),
          ],
          child,
        ],
      ),
    );
  }
}

class _GlowPool extends StatelessWidget {
  final double size;
  final Color color;

  const _GlowPool({required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(
            colors: [color, color.withValues(alpha: 0)],
          ),
        ),
      ),
    );
  }
}

/// Sculptural 60fps floating obsidian-amethyst-champagne crystal orb.
class LuxuryOrbVisualizer extends StatelessWidget {
  final double progress;
  final double size;

  const LuxuryOrbVisualizer({
    super.key,
    required this.progress,
    this.size = 220,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _LuxuryOrbPainter(progress: progress),
      ),
    );
  }
}

class _LuxuryOrbPainter extends CustomPainter {
  final double progress;

  const _LuxuryOrbPainter({required this.progress});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.shortestSide * 0.28;
    final angle = progress * math.pi * 2;
    final floatY = math.sin(angle * 2) * 5;
    final orbCenter = center.translate(0, floatY);

    // Outer radiant aura
    final auraPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          AppColors.primary.withValues(alpha: 0.38),
          AppColors.champagne.withValues(alpha: 0.08),
          Colors.transparent,
        ],
        stops: const [0.0, 0.52, 1.0],
      ).createShader(Rect.fromCircle(center: orbCenter, radius: size.shortestSide * 0.52));
    canvas.drawCircle(orbCenter, size.shortestSide * 0.52, auraPaint);

    // Tilted metallic orbital rings
    for (var i = 0; i < 3; i++) {
      canvas.save();
      canvas.translate(center.dx, center.dy);
      final tilt = (i == 0 ? 0.32 : i == 1 ? -0.45 : 1.05) + math.sin(angle + i) * 0.08;
      canvas.rotate(tilt);
      final rx = radius * (1.42 + i * 0.16);
      final ry = radius * (0.48 + i * 0.07);
      final rect = Rect.fromCenter(center: Offset.zero, width: rx * 2, height: ry * 2);
      final ringPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = i == 0 ? 1.4 : 0.9
        ..shader = SweepGradient(
          transform: GradientRotation(angle * (i.isEven ? 1 : -1)),
          colors: i == 1
              ? [
                  AppColors.champagne.withValues(alpha: 0.85),
                  AppColors.champagne.withValues(alpha: 0.1),
                  AppColors.accent.withValues(alpha: 0.65),
                  AppColors.champagne.withValues(alpha: 0.85),
                ]
              : [
                  AppColors.accent.withValues(alpha: 0.72),
                  Colors.transparent,
                  AppColors.primary.withValues(alpha: 0.68),
                  AppColors.accent.withValues(alpha: 0.72),
                ],
        ).createShader(rect);
      canvas.drawOval(rect, ringPaint);

      // Orbiting satellite gem
      final satTheta = angle * (i + 1) + i * 1.9;
      final satPos = Offset(math.cos(satTheta) * rx, math.sin(satTheta) * ry);
      final gemColor = i == 1 ? AppColors.champagne : AppColors.accent;
      canvas.drawCircle(
        satPos,
        i == 1 ? 5.2 : 3.8,
        Paint()..color = gemColor.withValues(alpha: 0.35),
      );
      canvas.drawCircle(satPos, i == 1 ? 2.6 : 1.9, Paint()..color = Colors.white);
      canvas.restore();
    }

    // Smoked-glass amethyst sphere
    final orbRect = Rect.fromCircle(center: orbCenter, radius: radius);
    final spherePaint = Paint()
      ..shader = RadialGradient(
        center: const Alignment(-0.32, -0.38),
        radius: 1.05,
        colors: [
          const Color(0xFFE7DCFF),
          const Color(0xFF9D4EDD),
          const Color(0xFF3E1075),
          const Color(0xFF0C071A),
        ],
        stops: const [0.0, 0.28, 0.72, 1.0],
      ).createShader(orbRect);
    canvas.drawCircle(orbCenter, radius, spherePaint);

    // Subtle internal caustic crescent
    final causticRect = Rect.fromCircle(
      center: orbCenter.translate(radius * 0.16, radius * 0.24),
      radius: radius * 0.72,
    );
    final causticPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          AppColors.champagne.withValues(alpha: 0.34),
          AppColors.champagne.withValues(alpha: 0.0),
        ],
      ).createShader(causticRect);
    canvas.drawCircle(causticRect.center, radius * 0.72, causticPaint);

    // Specular rim border
    final rimPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Colors.white.withValues(alpha: 0.8),
          AppColors.accent.withValues(alpha: 0.22),
          AppColors.champagne.withValues(alpha: 0.65),
        ],
      ).createShader(orbRect);
    canvas.drawCircle(orbCenter, radius, rimPaint);

    // Sharp top-left gloss highlight
    final glossOffset = orbCenter.translate(-radius * 0.32, -radius * 0.35);
    canvas.drawOval(
      Rect.fromCenter(center: glossOffset, width: radius * 0.42, height: radius * 0.22),
      Paint()
        ..color = Colors.white.withValues(alpha: 0.55)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5),
    );
  }

  @override
  bool shouldRepaint(covariant _LuxuryOrbPainter oldDelegate) =>
      oldDelegate.progress != progress;
}

/// Frosted glass card with champagne/amethyst specular hairline border.
class LuxuryGlassCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final VoidCallback? onTap;
  final bool goldAccent;

  const LuxuryGlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.radius = 22,
    this.onTap,
    this.goldAccent = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final borderColor = goldAccent
        ? AppColors.champagne.withValues(alpha: isDark ? 0.38 : 0.55)
        : (isDark ? AppColors.accent.withValues(alpha: 0.16) : AppColors.lightBorder);
    final fillColor = isDark
        ? AppColors.surfaceCard.withValues(alpha: 0.86)
        : AppColors.lightSurface.withValues(alpha: 0.94);

    final inner = Material(
      type: MaterialType.transparency,
      borderRadius: BorderRadius.circular(radius),
      clipBehavior: Clip.antiAlias,
      child: onTap == null
          ? Padding(padding: padding, child: child)
          : InkWell(
              borderRadius: BorderRadius.circular(radius),
              onTap: onTap,
              child: Padding(padding: padding, child: child),
            ),
    );

    return Container(
      decoration: BoxDecoration(
        color: fillColor,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor),
        boxShadow: [
          BoxShadow(
            color: (goldAccent ? AppColors.champagne : AppColors.primary)
                .withValues(alpha: isDark ? 0.11 : 0.08),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: inner,
    );
  }
}

/// Jewel-toned luxury primary CTA button.
class LuxuryGradientButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final bool loading;
  final bool gold;

  const LuxuryGradientButton({
    super.key,
    required this.label,
    this.icon,
    this.onPressed,
    this.loading = false,
    this.gold = false,
  });

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !loading;
    final fg = gold ? const Color(0xFF1A1205) : Colors.white;
    return AnimatedOpacity(
      duration: const Duration(milliseconds: 180),
      opacity: enabled ? 1 : 0.55,
      child: Container(
        decoration: BoxDecoration(
          gradient: gold ? AppColors.goldGradient : AppColors.brandGradient,
          borderRadius: BorderRadius.circular(18),
          boxShadow: enabled
              ? [
                  BoxShadow(
                    color: (gold ? AppColors.champagne : AppColors.primary)
                        .withValues(alpha: 0.34),
                    blurRadius: 20,
                    offset: const Offset(0, 8),
                  ),
                ]
              : null,
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: enabled ? onPressed : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 15),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (loading)
                    SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: fg),
                    )
                  else ...[
                    if (icon != null) ...[
                      Icon(icon, size: 18, color: fg),
                      const SizedBox(width: 8),
                    ],
                    Text(
                      label,
                      style: TextStyle(
                        color: fg,
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.25,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Floating frosted-glass pill navigation dock for the 5 blueprint tabs.
class LuxuryFloatingDock extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onSelect;

  const LuxuryFloatingDock({
    super.key,
    required this.currentIndex,
    required this.onSelect,
  });

  static const _items = [
    (Icons.home_outlined, Icons.home_rounded, 'Home'),
    (Icons.chat_bubble_outline_rounded, Icons.chat_bubble_rounded, 'Chat'),
    (Icons.auto_fix_high_outlined, Icons.auto_fix_high_rounded, 'Tools'),
    (Icons.smart_toy_outlined, Icons.smart_toy_rounded, 'Agents'),
    (Icons.person_outline_rounded, Icons.person_rounded, 'Profile'),
  ];

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(28),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
            child: Container(
              height: 66,
              padding: const EdgeInsets.symmetric(horizontal: 6),
              decoration: BoxDecoration(
                color: isDark
                    ? const Color(0xD8120C24)
                    : const Color(0xEBFFFFFF),
                borderRadius: BorderRadius.circular(28),
                border: Border.all(
                  color: isDark
                      ? AppColors.champagne.withValues(alpha: 0.22)
                      : AppColors.lightBorder,
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: isDark ? 0.5 : 0.08),
                    blurRadius: 28,
                    offset: const Offset(0, 12),
                  ),
                ],
              ),
              child: Row(
                children: List.generate(_items.length, (i) {
                  final selected = i == currentIndex;
                  final item = _items[i];
                  return Expanded(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(22),
                      onTap: () => onSelect(i),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        curve: Curves.easeOutCubic,
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 6),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(22),
                          gradient: selected
                              ? LinearGradient(
                                  colors: [
                                    AppColors.primary.withValues(alpha: isDark ? 0.34 : 0.16),
                                    AppColors.champagne.withValues(alpha: isDark ? 0.14 : 0.1),
                                  ],
                                )
                              : null,
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(
                              selected ? item.$2 : item.$1,
                              size: 21,
                              color: selected
                                  ? (isDark ? AppColors.champagne : AppColors.primary)
                                  : (isDark ? AppColors.textMuted : AppColors.lightTextSecondary),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              item.$3,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                                letterSpacing: selected ? 0.25 : 0,
                                color: selected
                                    ? (isDark ? AppColors.textPrimary : AppColors.lightTextPrimary)
                                    : (isDark ? AppColors.textMuted : AppColors.lightTextSecondary),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                }),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Small uppercase metallic label pill.
class LuxuryBadge extends StatelessWidget {
  final String label;
  final Color? color;

  const LuxuryBadge({super.key, required this.label, this.color});

  @override
  Widget build(BuildContext context) {
    final c = color ?? AppColors.champagne;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: c.withValues(alpha: 0.42)),
      ),
      child: Text(
        label.toUpperCase(),
        style: TextStyle(
          color: c,
          fontSize: 9.5,
          fontWeight: FontWeight.w800,
          letterSpacing: 1.2,
        ),
      ),
    );
  }
}
