import 'package:material_ui/material_ui.dart';

import '../../core/auth/auth_session.dart';
import '../../core/theme/app_colors.dart';
import '../chat/chat_screen.dart';
import '../engine/engine_screen.dart';
import 'dashboard_screen.dart';
import 'files_screen.dart';
import 'settings_screen.dart';
import '../auth/login_screen.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;

  final _pages = const [
    DashboardScreen(),
    ChatScreen(),
    EngineScreen(),
    FilesScreen(),
    SettingsScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(index: _index, children: _pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (value) => setState(() => _index = value),
        backgroundColor: const Color(0xFF100C25),
        indicatorColor: AppColors.primary.withValues(alpha: .28),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.grid_view_rounded), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline_rounded), label: 'Chat'),
          NavigationDestination(icon: Icon(Icons.hub_outlined), label: 'AI Engine'),
          NavigationDestination(icon: Icon(Icons.folder_open_rounded), label: 'Files'),
          NavigationDestination(icon: Icon(Icons.tune_rounded), label: 'Settings'),
        ],
      ),
    );
  }
}
