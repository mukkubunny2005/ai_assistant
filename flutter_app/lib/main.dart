import 'package:material_ui/material_ui.dart';

import 'core/theme/app_theme.dart';
import 'core/auth/auth_session.dart';
import 'screens/splash/splash_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AuthSession.instance.restore();
  runApp(const AIControllerApp());
}

class AIControllerApp extends StatelessWidget {
  const AIControllerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'AI Assistant',
      theme: AppTheme.darkTheme,
      home: const SplashScreen(),
    );
  }
}
