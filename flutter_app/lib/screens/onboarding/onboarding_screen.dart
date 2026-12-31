import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/luxury_widgets.dart';

class OnboardingScreen extends StatefulWidget {
  final VoidCallback onComplete;

  const OnboardingScreen({super.key, required this.onComplete});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  static const _pages = [
    _OnboardingData(
      imageAsset: 'assets/images/onboarding_chat.jpg',
      title: 'Meet AI Controller',
      subtitle:
          'Your private AI concierge for intelligent chat, voice conversations, documents, and local automation — routed through real configured providers.',
      badge: 'Multi-Provider AI',
      disclosure: 'Supports English, Telugu (తెలుగు), Hindi, and multilingual conversations.',
    ),
    _OnboardingData(
      imageAsset: 'assets/images/onboarding_privacy.jpg',
      title: 'Zero-Exposure Privacy',
      subtitle:
          'Encrypted server-side credentials, zero provider keys stored on your phone, and strict isolation — Admin never views your chats, files, or OTPs.',
      badge: 'Security First',
      disclosure: 'Only aggregate counts and system health are visible in the Admin console.',
    ),
    _OnboardingData(
      imageAsset: 'assets/images/onboarding_agents.jpg',
      title: 'Consent-Based Agents',
      subtitle:
          'Launch apps, adjust Android settings, toggle flashlight, or open the dialer through verified native Kotlin actions with explicit approval.',
      badge: 'Explicit Permissions',
      disclosure: 'Agents stay dormant when idle and release immediately when you tap Stop.',
    ),
    _OnboardingData(
      imageAsset: 'assets/images/onboarding_tools.jpg',
      title: 'Studio Tools & Files',
      subtitle:
          'Analyze PDF, DOCX, PPTX, XLSX, and images via the Android system picker — temporary files auto-delete cleanly after retention.',
      badge: 'Backend Enforced',
      disclosure: 'Core AI chat stays accessible even if a paid subscription expires.',
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _next() {
    if (_index < _pages.length - 1) {
      _controller.nextPage(
        duration: const Duration(milliseconds: 360),
        curve: Curves.easeOutCubic,
      );
    } else {
      widget.onComplete();
    }
  }

  @override
  Widget build(BuildContext context) {
    final isLast = _index == _pages.length - 1;
    final theme = Theme.of(context);
    return Scaffold(
      body: LuxuryAuroraBackdrop(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: AppColors.brandGradient,
                            border: Border.all(color: AppColors.champagne.withValues(alpha: 0.5)),
                          ),
                          child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 16),
                        ),
                        const SizedBox(width: 10),
                        Text(
                          'AI CONTROLLER',
                          style: theme.textTheme.labelLarge?.copyWith(
                            letterSpacing: 2.6,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                      ],
                    ),
                    TextButton(
                      onPressed: widget.onComplete,
                      style: TextButton.styleFrom(foregroundColor: AppColors.champagne),
                      child: const Text('Skip', style: TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ],
                ),
                Expanded(
                  child: PageView.builder(
                    controller: _controller,
                    itemCount: _pages.length,
                    onPageChanged: (i) => setState(() => _index = i),
                    itemBuilder: (_, i) => _OnboardingCard(data: _pages[i]),
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List.generate(
                    _pages.length,
                    (i) => AnimatedContainer(
                      duration: const Duration(milliseconds: 260),
                      margin: const EdgeInsets.symmetric(horizontal: 4),
                      width: i == _index ? 30 : 8,
                      height: 6,
                      decoration: BoxDecoration(
                        gradient: i == _index ? AppColors.goldGradient : null,
                        color: i == _index ? null : AppColors.accent.withValues(alpha: 0.28),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 22),
                SizedBox(
                  width: double.infinity,
                  child: LuxuryGradientButton(
                    label: isLast ? 'Get Started' : 'Continue',
                    icon: isLast ? Icons.arrow_forward_rounded : null,
                    gold: isLast,
                    onPressed: _next,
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

class _OnboardingData {
  final String imageAsset;
  final String title;
  final String subtitle;
  final String badge;
  final String disclosure;

  const _OnboardingData({
    required this.imageAsset,
    required this.title,
    required this.subtitle,
    required this.badge,
    required this.disclosure,
  });
}

class _OnboardingCard extends StatelessWidget {
  final _OnboardingData data;

  const _OnboardingCard({required this.data});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 224,
              height: 224,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(36),
                border: Border.all(
                  color: AppColors.champagne.withValues(alpha: 0.48),
                  width: 1.4,
                ),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.primary.withValues(alpha: 0.34),
                    blurRadius: 36,
                    offset: const Offset(0, 14),
                  ),
                ],
              ),
              clipBehavior: Clip.antiAlias,
              child: Image.asset(
                data.imageAsset,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const LuxuryOrbVisualizer(progress: 0.25, size: 180),
              ),
            ),
            const SizedBox(height: 28),
            LuxuryBadge(label: data.badge),
            const SizedBox(height: 16),
            Text(
              data.title,
              textAlign: TextAlign.center,
              style: theme.textTheme.headlineSmall,
            ),
            const SizedBox(height: 10),
            Text(
              data.subtitle,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 20),
            LuxuryGlassCard(
              padding: const EdgeInsets.all(14),
              radius: 18,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.shield_outlined, size: 18, color: AppColors.champagne),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(data.disclosure, style: theme.textTheme.bodySmall),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
