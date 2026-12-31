import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../../core/navigation/app_navigation.dart';
import '../../core/theme/app_colors.dart';

/// Futuristic glassmorphic bottom navigation bar with Neon Purple & Blue gradient
/// active indicator, horizontal scrolling for all 10 destinations, and zero drawer.
class PrimaryBottomNavBar extends StatefulWidget {
  final int currentIndex;
  final ValueChanged<int> onSelect;

  const PrimaryBottomNavBar({
    super.key,
    required this.currentIndex,
    required this.onSelect,
  });

  @override
  State<PrimaryBottomNavBar> createState() => _PrimaryBottomNavBarState();
}

class _PrimaryBottomNavBarState extends State<PrimaryBottomNavBar> {
  final ScrollController _scrollController = ScrollController();
  final List<GlobalKey> _itemKeys = List.generate(
    kPrimaryDestinations.length,
    (_) => GlobalKey(),
  );

  static const _activeGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF9333EA), Color(0xFF6366F1), Color(0xFF3B82F6)],
  );

  @override
  void didUpdateWidget(covariant PrimaryBottomNavBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.currentIndex != widget.currentIndex) {
      _scrollSelectedIntoView(widget.currentIndex);
    }
  }

  void _scrollSelectedIntoView(int index) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || index < 0 || index >= _itemKeys.length) return;
      final ctx = _itemKeys[index].currentContext;
      if (ctx == null) return;
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeOutCubic,
        alignment: 0.5,
      );
    });
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final barBg = isDark
        ? const Color(0xCC0D0920)
        : const Color(0xE6FFFFFF);
    final borderColor = isDark
        ? const Color(0xFF7C3AED).withValues(alpha: 0.38)
        : const Color(0xFFC4B5FD).withValues(alpha: 0.72);

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
            child: Container(
              height: 70,
              decoration: BoxDecoration(
                color: barBg,
                borderRadius: BorderRadius.circular(26),
                border: Border.all(color: borderColor, width: 1.1),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF6D28D9).withValues(alpha: isDark ? 0.32 : 0.14),
                    blurRadius: 26,
                    offset: const Offset(0, 10),
                  ),
                  BoxShadow(
                    color: const Color(0xFF2563EB).withValues(alpha: isDark ? 0.16 : 0.08),
                    blurRadius: 18,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  // Stretch evenly on tablets; smoothly scroll on compact phones so every tap target stays comfortable.
                  final minItemWidth = 74.0;
                  final fitsWithoutScroll =
                      constraints.maxWidth >= kPrimaryDestinations.length * minItemWidth;

                  final items = List.generate(kPrimaryDestinations.length, (i) {
                    final meta = kPrimaryDestinations[i];
                    final selected = i == widget.currentIndex;
                    final tile = _NavDestinationTile(
                      key: _itemKeys[i],
                      meta: meta,
                      selected: selected,
                      isDark: isDark,
                      gradient: _activeGradient,
                      onTap: () => widget.onSelect(i),
                    );
                    return fitsWithoutScroll
                        ? Expanded(child: tile)
                        : SizedBox(width: minItemWidth, child: tile);
                  });

                  if (fitsWithoutScroll) {
                    return Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                      child: Row(children: items),
                    );
                  }

                  return SingleChildScrollView(
                    controller: _scrollController,
                    scrollDirection: Axis.horizontal,
                    physics: const BouncingScrollPhysics(),
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                    child: Row(children: items),
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _NavDestinationTile extends StatelessWidget {
  final NavDestinationMeta meta;
  final bool selected;
  final bool isDark;
  final LinearGradient gradient;
  final VoidCallback onTap;

  const _NavDestinationTile({
    super.key,
    required this.meta,
    required this.selected,
    required this.isDark,
    required this.gradient,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final inactiveColor = isDark ? AppColors.textMuted : AppColors.lightTextSecondary;
    final activeFg = Colors.white;

    return Semantics(
      button: true,
      selected: selected,
      label: '${meta.label}, ${meta.description}',
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 240),
            curve: Curves.easeOutCubic,
            margin: const EdgeInsets.symmetric(horizontal: 2),
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
            decoration: BoxDecoration(
              gradient: selected ? gradient : null,
              borderRadius: BorderRadius.circular(18),
              border: selected
                  ? Border.all(
                      color: Colors.white.withValues(alpha: 0.28),
                      width: 0.9,
                    )
                  : null,
              boxShadow: selected
                  ? [
                      BoxShadow(
                        color: const Color(0xFF9333EA).withValues(alpha: 0.48),
                        blurRadius: 14,
                        offset: const Offset(0, 4),
                      ),
                    ]
                  : null,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  selected ? meta.activeIcon : meta.icon,
                  size: 20,
                  color: selected ? activeFg : inactiveColor,
                ),
                const SizedBox(height: 3),
                Text(
                  meta.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    letterSpacing: selected ? 0.2 : 0,
                    color: selected ? activeFg : inactiveColor,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
