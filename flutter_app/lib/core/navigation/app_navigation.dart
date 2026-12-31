import 'package:material_ui/material_ui.dart';

/// Exact 10 primary navigation destinations in required order (no duplicates, no drawer).
enum AppDestination {
  dashboard,
  home,
  chat,
  aiAgents,
  aiEngine,
  tasks,
  files,
  voice,
  settings,
  profile,
}

class NavDestinationMeta {
  final AppDestination destination;
  final String label;
  final IconData icon;
  final IconData activeIcon;
  final String description;

  const NavDestinationMeta({
    required this.destination,
    required this.label,
    required this.icon,
    required this.activeIcon,
    required this.description,
  });
}

/// Single source of truth for all 10 primary navigation items.
const List<NavDestinationMeta> kPrimaryDestinations = [
  NavDestinationMeta(
    destination: AppDestination.dashboard,
    label: 'Dashboard',
    icon: Icons.grid_view_outlined,
    activeIcon: Icons.grid_view_rounded,
    description: 'Main overview and AI activity',
  ),
  NavDestinationMeta(
    destination: AppDestination.home,
    label: 'Home',
    icon: Icons.home_outlined,
    activeIcon: Icons.home_rounded,
    description: 'AI Assistant welcome screen and quick actions',
  ),
  NavDestinationMeta(
    destination: AppDestination.chat,
    label: 'Chat',
    icon: Icons.chat_bubble_outline_rounded,
    activeIcon: Icons.chat_bubble_rounded,
    description: 'AI conversations and chat history',
  ),
  NavDestinationMeta(
    destination: AppDestination.aiAgents,
    label: 'AI Agents',
    icon: Icons.smart_toy_outlined,
    activeIcon: Icons.smart_toy_rounded,
    description: 'AI agents and agent management',
  ),
  NavDestinationMeta(
    destination: AppDestination.aiEngine,
    label: 'AI Engine',
    icon: Icons.memory_outlined,
    activeIcon: Icons.memory_rounded,
    description: 'AI providers, models and API configuration',
  ),
  NavDestinationMeta(
    destination: AppDestination.tasks,
    label: 'Tasks',
    icon: Icons.check_box_outlined,
    activeIcon: Icons.check_box_rounded,
    description: 'Tasks and automation management',
  ),
  NavDestinationMeta(
    destination: AppDestination.files,
    label: 'Files',
    icon: Icons.folder_outlined,
    activeIcon: Icons.folder_rounded,
    description: 'Uploaded files and document analysis',
  ),
  NavDestinationMeta(
    destination: AppDestination.voice,
    label: 'Voice',
    icon: Icons.mic_none_rounded,
    activeIcon: Icons.mic_rounded,
    description: 'Voice assistant interface',
  ),
  NavDestinationMeta(
    destination: AppDestination.settings,
    label: 'Settings',
    icon: Icons.settings_outlined,
    activeIcon: Icons.settings_rounded,
    description: 'App settings and preferences',
  ),
  NavDestinationMeta(
    destination: AppDestination.profile,
    label: 'Profile',
    icon: Icons.person_outline_rounded,
    activeIcon: Icons.person_rounded,
    description: 'User account and subscription information',
  ),
];

/// Manages selected primary destination and Android back-button history stack.
class NavigationController extends ChangeNotifier {
  final List<int> _backStack = [0];

  int get currentIndex => _backStack.last;

  AppDestination get currentDestination => kPrimaryDestinations[currentIndex].destination;

  bool get canPop => _backStack.length > 1;

  List<int> get historySnapshot => List.unmodifiable(_backStack);

  void selectIndex(int index) {
    if (index < 0 || index >= kPrimaryDestinations.length) return;
    if (index == currentIndex) return;
    _backStack.add(index);
    // Cap history cleanly so navigation memory stays bounded.
    if (_backStack.length > 32) {
      _backStack.removeAt(0);
    }
    notifyListeners();
  }

  void selectDestination(AppDestination destination) {
    final idx = kPrimaryDestinations.indexWhere((d) => d.destination == destination);
    if (idx != -1) selectIndex(idx);
  }

  /// Pops back to the previous primary destination; returns true if handled.
  bool pop() {
    if (_backStack.length <= 1) return false;
    _backStack.removeLast();
    notifyListeners();
    return true;
  }

  void reset({int initialIndex = 0}) {
    _backStack
      ..clear()
      ..add(initialIndex.clamp(0, kPrimaryDestinations.length - 1));
    notifyListeners();
  }
}
