import 'package:material_ui/material_ui.dart';

class SplashLoading extends StatelessWidget {
  const SplashLoading({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: 24,
        vertical: 17,
      ),
      decoration: BoxDecoration(
        color: const Color(0x33251A48),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: const Color(0x665F4AA8),
          width: 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 19,
            height: 19,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              valueColor: AlwaysStoppedAnimation<Color>(
                Color(0xFFB99AFF),
              ),
            ),
          ),
          const SizedBox(width: 14),
          Text(
            'Initializing AI...',
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.85),
              fontSize: 13,
              letterSpacing: 0.7,
            ),
          ),
        ],
      ),
    );
  }
}
