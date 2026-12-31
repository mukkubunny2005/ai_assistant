import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_app/core/models/domain_models.dart';
import 'package:flutter_app/core/services/phone_control_service.dart';
import 'package:flutter_app/core/widgets/blueprint_widgets.dart';
import 'package:flutter_app/screens/onboarding/onboarding_screen.dart';
import 'package:flutter_app/screens/splash/splash_screen.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('SplashScreen', () {
    testWidgets('displays AI Assistant branding and triggers onReady after init', (tester) async {
      bool initialized = false;
      bool ready = false;

      await tester.pumpWidget(
        MaterialApp(
          home: SplashScreen(
            minimumDuration: const Duration(milliseconds: 50),
            onInitialize: () async {
              initialized = true;
            },
            onReady: () {
              ready = true;
            },
          ),
        ),
      );

      expect(find.text('AI '), findsOneWidget);
      expect(find.text('Assistant'), findsOneWidget);
      expect(find.text('Your Intelligent Personal Assistant'), findsOneWidget);

      await tester.pump(const Duration(milliseconds: 120));
      expect(initialized, isTrue);
      expect(ready, isTrue);
    });

    testWidgets('shows Retry button when initialization fails', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: SplashScreen(
            minimumDuration: Duration.zero,
            onInitialize: () async {
              throw Exception('network down');
            },
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Retry'), findsOneWidget);
    });
  });

  group('OnboardingScreen', () {
    testWidgets('discloses screen-reading transparency and allows Skip', (tester) async {
      bool skipped = false;
      await tester.pumpWidget(
        MaterialApp(
          home: OnboardingScreen(onComplete: () => skipped = true),
        ),
      );

      expect(find.text('Meet AI Controller'), findsOneWidget);
      await tester.tap(find.text('Skip'));
      await tester.pump();
      expect(skipped, isTrue);
    });
  });

  group('PhoneControlService.parseCommandIntent', () {
    test('parses supported intents safely', () {
      final wifi = PhoneControlService.parseCommandIntent('open wifi settings');
      expect(wifi?['actionType'], 'openSettings');
      expect(wifi?['args']['settingKey'], 'wifi');

      final torch = PhoneControlService.parseCommandIntent('flashlight on');
      expect(torch?['actionType'], 'setFlashlight');
      expect(torch?['args']['enabled'], true);

      final app = PhoneControlService.parseCommandIntent('open camera');
      expect(app?['actionType'], 'openApp');
      expect(app?['args']['target'], 'camera');

      final dial = PhoneControlService.parseCommandIntent('dial 9876543210');
      expect(dial?['actionType'], 'dialNumber');
      expect(dial?['args']['phoneNumber'], '9876543210');

      expect(PhoneControlService.parseCommandIntent('run shell rm -rf'), isNull);
    });
  });

  group('Entitlements model', () {
    test('disables phone_control on downgraded free plan', () {
      final ent = Entitlements.fromJson({
        'user': {'id': 'u1', 'email': 'u1@example.com', 'role': 'user', 'account_status': 'active'},
        'plan': {'slug': 'free', 'name': 'Free'},
        'subscription_status': 'active',
        'is_trial': false,
        'is_downgraded_to_free': true,
        'trial_seconds_remaining': 0,
        'limits': {'daily_ai_requests_limit': 25, 'monthly_ai_requests_limit': 300, 'max_memories': 25},
        'usage': {'daily_ai_used': 2, 'monthly_ai_used': 10},
        'effective_features': {'ai_chat': true, 'phone_control': false},
        'app_controls': {'maintenance_mode': false, 'emergency_ai_stop': false, 'announcement_active': false},
      });

      expect(ent.hasFeature('ai_chat'), isTrue);
      expect(ent.canUsePhoneControl, isFalse);
      expect(ent.isDowngradedToFree, isTrue);
    });
  });

  group('Blueprint Widgets & States', () {
    testWidgets('renders NeonEmptyState and SystemStateScreen variants cleanly', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Column(
              children: [
                const NeonEmptyState(
                  title: 'Nothing here',
                  message: 'Create your first item.',
                ),
                SystemStateScreen.offline(),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Nothing here'), findsOneWidget);
      expect(find.text('Offline / No Internet'), findsOneWidget);
    });
  });
}
