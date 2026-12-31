import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/providers/app_state_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/blueprint_widgets.dart';
import '../../core/widgets/luxury_widgets.dart';

/// Language Selection & Timestamped Terms/Privacy Consent.
class LanguageAndConsentScreen extends StatefulWidget {
  final VoidCallback onAccepted;

  const LanguageAndConsentScreen({super.key, required this.onAccepted});

  @override
  State<LanguageAndConsentScreen> createState() => _LanguageAndConsentScreenState();
}

class _LanguageAndConsentScreenState extends State<LanguageAndConsentScreen> {
  String _selectedLang = 'en-US';
  bool _termsAccepted = false;
  bool _analyticsOptIn = false;

  @override
  void initState() {
    super.initState();
    _selectedLang = context.read<AppStateProvider>().preferredLocale;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const langs = [
      ('en-US', 'English', 'Default interface & voice assistant'),
      ('te-IN', 'తెలుగు (Telugu)', 'Regional voice & assistant support'),
      ('hi-IN', 'हिन्दी (Hindi)', 'Regional voice & assistant support'),
    ];

    return Scaffold(
      body: LuxuryAuroraBackdrop(
        child: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(22),
            children: [
              const NeonHeroBanner(
                imageAsset: 'assets/images/onboarding_privacy.jpg',
                badge: 'Privacy Vault',
                title: 'Language & Consent',
                subtitle: 'Zero device permissions are requested just because the app launched.',
                height: 168,
              ),
              const SizedBox(height: 22),
              Text('Preferred Language', style: theme.textTheme.titleMedium),
              const SizedBox(height: 10),
              for (final lang in langs) ...[
                LuxuryGlassCard(
                  goldAccent: _selectedLang == lang.$1,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  onTap: () {
                    setState(() => _selectedLang = lang.$1);
                    context.read<AppStateProvider>().setPreferredLocale(lang.$1);
                  },
                  child: Row(
                    children: [
                      Icon(
                        _selectedLang == lang.$1
                            ? Icons.check_circle_rounded
                            : Icons.radio_button_unchecked_rounded,
                        color: _selectedLang == lang.$1 ? AppColors.champagne : AppColors.textMuted,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(lang.$2, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                            Text(lang.$3, style: theme.textTheme.bodySmall),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
              ],
              const SizedBox(height: 14),
              Text('Policy Agreement (v1.0)', style: theme.textTheme.titleMedium),
              const SizedBox(height: 10),
              LuxuryGlassCard(
                padding: EdgeInsets.zero,
                child: Column(
                  children: [
                    CheckboxListTile(
                      value: _termsAccepted,
                      activeColor: AppColors.champagne,
                      checkColor: AppColors.background,
                      onChanged: (v) => setState(() => _termsAccepted = v ?? false),
                      title: const Text('Accept Terms & Privacy Policy (Required)',
                          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                      subtitle: const Text(
                        'Admin can never view private chats, files, filenames, OTPs, or device screens.',
                      ),
                    ),
                    const Divider(height: 1),
                    CheckboxListTile(
                      value: _analyticsOptIn,
                      activeColor: AppColors.primary,
                      onChanged: (v) => setState(() => _analyticsOptIn = v ?? false),
                      title: const Text('Optional: Anonymous Service Diagnostics',
                          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                      subtitle: const Text('Never includes chats, prompts, or file data.'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              LuxuryGradientButton(
                label: 'Continue to Sign In',
                icon: Icons.verified_user_rounded,
                gold: _termsAccepted,
                onPressed: _termsAccepted
                    ? () async {
                        final app = context.read<AppStateProvider>();
                        await app.completeConsent(analyticsOptIn: _analyticsOptIn);
                        widget.onAccepted();
                      }
                    : null,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
