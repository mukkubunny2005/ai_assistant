import 'package:material_ui/material_ui.dart';

import 'screens/splash/splash_screen.dart';

void main() {
  runApp(const AIControllerApp());
}

class AIControllerApp extends StatelessWidget {
  const AIControllerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'AI Controller',
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF080719),
        useMaterial3: true,
      ),
      home: const SplashScreen(),
    );
  }
}
