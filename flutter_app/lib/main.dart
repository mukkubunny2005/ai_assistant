import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'core/providers/app_state_provider.dart';
import 'core/theme/app_theme.dart';
import 'screens/auth/auth_screen.dart';
import 'screens/onboarding/consent_screen.dart';
import 'screens/onboarding/onboarding_screen.dart';
import 'screens/shell/main_shell.dart';
import 'screens/splash/splash_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppStateProvider(),
      child: const AIControllerApp(),
    ),
  );
}

class AIControllerApp extends StatefulWidget {
  const AIControllerApp({super.key});

  @override
  State<AIControllerApp> createState() => _AIControllerAppState();
}

class _AIControllerAppState extends State<AIControllerApp> {
  bool _splashDone = false;

  void _markSplashDone() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !_splashDone) {
        setState(() => _splashDone = true);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppStateProvider>();

    final Widget home;
    if (!_splashDone) {
      home = SplashScreen(
        key: const ValueKey('splash'),
        onInitialize: app.initialize,
        onReady: _markSplashDone,
      );
    } else if (!app.onboardingCompleted) {
      home = OnboardingScreen(
        key: const ValueKey('onboarding'),
        onComplete: () => app.completeOnboarding(),
      );
    } else if (!app.consentCompleted) {
      home = LanguageAndConsentScreen(
        key: const ValueKey('consent'),
        onAccepted: () {
          // AppStateProvider.completeConsent already triggers notifyListeners().
        },
      );
    } else if (!app.isAuthenticated) {
      home = const AuthScreen(key: ValueKey('auth'));
    } else {
      home = const MainShell(key: ValueKey('shell'));
    }

    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'AI Controller',
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: app.themeMode,
      home: AnimatedSwitcher(
        duration: const Duration(milliseconds: 350),
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        child: home,
      ),
    );
  }
}
